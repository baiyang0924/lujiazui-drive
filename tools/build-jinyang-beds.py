"""从已有地类网格、道路和园地边界提取路旁种植带，单位为米。"""
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / 'public/data'
def read(name):
    return json.loads((ROOT/name).read_bytes())

x0, z0, xmax, zmax = 6975, -2200, 7900, -1280
shape = (zmax-z0+1, xmax-x0+1)
def blank():
    return np.zeros(shape, np.uint8)

def draw(mask, ring, value):
    points = np.rint(np.array(ring)-[x0,z0]).astype(np.int32)
    cv2.fillPoly(mask, [points], value)

world = read('jinyang/world.json')
survey = read('jiufang-survey/survey.json')
grid = read('jiufang-ground/grid.json')
cover = np.array(Image.open(ROOT/'jiufang-ground/ground.png'))
green = blank()
y, x = grid['north']-z0, grid['west']-x0
green[y:y+cover.shape[0],x:x+cover.shape[1]] = ((cover[:,:,0]>155)&(cover[:,:,3]>192)).astype(np.uint8)
for park in world['parks']:
    if park.get('kind') in ['grass','garden','meadow']:
        draw(green,park['footprint'],1)
        for hole in park.get('holes',[]): draw(green,hole,0)

# 航片能补足两座商场一侧缺少地类栅格的街面。排除已知高树冠，避免把悬空枝叶变成路障。
aerial = read('aerial-ground/index.json')
low_green = blank()
for tile in aerial['tiles']:
    if tile['level'] != 18: continue
    west,north,east,south = tile['bounds']
    left,right = max(x0,int(np.ceil(west))),min(xmax+1,int(np.ceil(east)))
    top,bottom = max(z0,int(np.ceil(north))),min(zmax+1,int(np.ceil(south)))
    if left>=right or top>=bottom:continue
    xyz=np.array(Image.open(ROOT/'aerial-ground'/tile['file']).convert('RGB'))
    xs,zs=np.meshgrid(np.arange(left,right),np.arange(top,bottom))
    px=(xs-west)*aerial['pixels']/(east-west)+aerial['border']-.5
    pz=(zs-north)*aerial['pixels']/(south-north)+aerial['border']-.5
    rgb=cv2.remap(xyz,px.astype('f'),pz.astype('f'),cv2.INTER_LINEAR).astype(float)
    r,g,b=rgb.transpose(2,0,1)
    low_green[top-z0:bottom-z0,left-x0:right-x0]=((g>r*1.09)&(g>b*1.16)&(g>43)&(g-r>5))
for tx,tz,h,w in read('jinyang/canopy.json')['trees']:
    cv2.circle(low_green,(round(tx-x0),round(tz-z0)),max(2,round(w*.42)),0,-1)
green |= low_green

paths = blank()
for kind, rows in world['districtGeometry']['surfaces'].items():
    edits = survey.get('surfaceChanges',{}).get(kind,{})
    patches = edits.get('replaced',{})
    polygons = [new for i,p in enumerate(rows) for new in patches.get(str(i),[p])] + edits.get('add',[])
    for p in polygons:
        cell = blank()
        draw(cell,p['footprint'],1)
        for hole in p['holes']: draw(cell,hole,0)
        paths |= cell
for r in world['roads']+survey['accessRoads']:
    if r.get('bridge') or r.get('layer',0)>0: continue
    line=np.rint(np.array(r['points'])-[x0,z0]).astype(np.int32)
    cv2.polylines(paths,[line],False,1,max(2,round(r['width'])))
edge_dist = cv2.distanceTransform(1-paths,cv2.DIST_L2,5)
green &= ((edge_dist>=1.5)&(edge_dist<14)).astype(np.uint8)
footprints=json.loads(subprocess.check_output(['node','tools/splat-footprints.mjs','--planting'],cwd=ROOT.parents[1]))
for ring in footprints:draw(green,ring,0)
for w in world['water']:
    for ring in w['polygons']:draw(green,ring,0)
# 留出入口的步行空间，尤其是底图容易误分成树荫的支巷。
for gate in survey['gates']:
    cv2.circle(green,tuple(np.rint(np.array(gate['p'])-[x0,z0]).astype(int)),9,0,-1)
green=cv2.morphologyEx(green,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3)))
contours,hierarchy=cv2.findContours(green,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
def world_ring(c):
    ring=cv2.approxPolyDP(c,.78,True).reshape(-1,2)+[x0,z0]
    if len(ring)<3:return ring.tolist()
    # 栅格锯齿的拐角各圆整至多半米，不改变可通行的路面边界。
    refined=[]
    for i,p in enumerate(ring):
        for neighbor in [ring[i-1],ring[(i+1)%len(ring)]]:
            delta=neighbor-p
            refined.append((p+delta*min(.22,.5/max(.01,np.linalg.norm(delta)))).round(2).tolist())
    return refined
beds=[]
for i,c in enumerate(contours):
    if hierarchy[0,i,3]!=-1 or cv2.contourArea(c)<18:continue
    ring=world_ring(c)
    if len(ring)<3:continue
    holes=[]; child=hierarchy[0,i,2]
    while child>=0:
        hole=world_ring(contours[child])
        if len(hole)>2:holes.append(hole)
        child=hierarchy[0,child,0]
    width,height=cv2.minAreaRect(c)[1]
    # 狭长地块设低矮绿篱，其余沿街绿地保留低地被，高度为估算。
    typical_width=2*cv2.contourArea(c)/max(1,cv2.arcLength(c,True))
    shrub=typical_width<5 and max(width,height)>2.3*max(1,min(width,height)) and max(width,height)>10
    beds.append(dict(footprint=ring,holes=holes,kind='hedge' if shrub else 'groundcover'))
out=ROOT/'jinyang/roadside-beds.json'
out.write_bytes((json.dumps(beds,separators=(',',':'))+'\n').encode('utf8'))
print(len(beds),sum(b['kind']=='hedge' for b in beds))
