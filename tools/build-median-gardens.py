"""依据本地 OSM 种植岛/树列与 2019 KartaView 连拍重建行道绿化。依赖 Shapely 2、Pillow、NumPy。"""
import json,math,xml.etree.ElementTree as ET
from pathlib import Path
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

root=Path(__file__).resolve().parents[1]
data=root/'public/data'
out=data/'median-gardens'
out.mkdir(exist_ok=True)
read=lambda path:json.loads(path.read_text(encoding='utf8'))
osm=ET.parse(root/'data/raw/lujiazui.osm').getroot()
xy=lambda n:((float(n.get('lon'))-121.498)*111320*math.cos(math.radians(31.2405)),(31.2405-float(n.get('lat')))*110540)
tags=lambda n:{t.get('k'):t.get('v') for t in n.findall('tag')}
nodes={n.get('id'):xy(n) for n in osm.findall('node')}
ways={w.get('id'):([nodes[i.get('ref')] for i in w.findall('nd')],tags(w)) for w in osm.findall('way')}
world=read(data/'world.json');surface=read(data/'road-surfaces/geometry.json');details=read(data/'street-details.json')
m=world['meta']['bounds'];area=box(m['minX'],m['minZ'],m['maxX'],m['maxZ'])
driving=unary_union([Polygon(p[0],p[1:]).buffer(0) for k,polys in surface['surfaces'].items()
                     if k in ('junction','avenue','east','ring','pavement_03','asphalt_04') for p in polys])
walks=unary_union([LineString(r['points']).buffer(r['width']/2+.18,cap_style=2) for r in world['roads']
                   if r['type'] in ('footway','path','pedestrian','steps','cycleway') and not r.get('bridge') and (r.get('layer') or 0)==0])
cross=unary_union([Point(f['p']).buffer(2.4) for f in details['fixtures'] if f['kind']=='crossing'])
grades=read(data/'grade-roads.json')
ramps=unary_union([LineString([p[:2] for p in w['points']]).buffer(w['width']/2+.3) for w in grades['ways'] if w['kind']=='approach'])
roads=unary_union([driving,walks,cross,ramps])
buffered_roads=roads.buffer(.13)
rounded=lambda p:[round(x,2) for x in p]
def parts(geom):
    if geom.is_empty:return []
    if geom.geom_type=='LineString':return [geom]
    if hasattr(geom,'geoms'):return [v for g in geom.geoms for v in parts(g)]
    return []
def cross_z(line,x):
    p=line.intersection(LineString([(x,-1400),(x,1400)]));return p.y if p.geom_type=='Point' else None

# 从道路两侧中心线径向取横断面，西段受实测草地轮廓约束。
def line_for(ids):
    p=[v for wid in ids for v in ways[wid][0]]
    return LineString(sorted(set(p)))
mapped=Polygon(ways['194474148'][0]).buffer(0)
zones=[
 ('century',range(176,556,3),'194474148',['1196008693','40779706','1108460994'],['1232879430','40784645']),
 ('east',range(628,753,3),None,['666886087'],['1192417709'])
]
beds=[]
for name,xs,grass,northids,southids in zones:
    n=line_for(northids);s=line_for(southids);sections=[]
    def end():
        if len(sections)>=3:beds.append({'name':name,'grass':'w'+grass if grass else None,'roads':['w'+k for k in northids+southids],'sections':sections.copy()})
        sections.clear()
    for x in xs:
        nz,sz=cross_z(n,x),cross_z(s,x)
        if nz is None or sz is None:end();continue
        cz=(nz+sz)/2
        dz=((cross_z(n,x+1)-cross_z(n,x-1))+(cross_z(s,x+1)-cross_z(s,x-1)))/4
        leng=math.hypot(1,dz);nx,nz=-dz/leng,1/leng
        wide=30 if grass else 2.0
        cut=LineString([(x-nx*wide,cz-nz*wide),(x+nx*wide,cz+nz*wide)])
        if grass:cut=cut.intersection(mapped)
        pieces=parts(cut.difference(buffered_roads))
        if not pieces:end();continue
        band=max(pieces,key=lambda line:line.length)
        if band.length<.8:end();continue
        aa,bb=band.coords[0],band.coords[-1];center=band.interpolate(.5,normalized=True)
        if sections and math.hypot(center.x-sections[-1][0],center.y-sections[-1][1])>5.5:end()
        # 实拍显示路缘贴着车道。量出实际种植面与双向沥青边界间的内侧路肩，
        # 仅在两方向已有车道之间扩展；保留所有标记的穿行口。
        cx,cz=center.coords[0];half=band.length/2
        across=LineString([(cx-40*nx,cz-40*nz),(cx+40*nx,cz+40*nz)])
        intervals=[]
        for cut in parts(across.intersection(driving)):
            offsets=[(p[0]-cx)*nx+(p[1]-cz)*nz for p in cut.coords]
            intervals.append((min(offsets),max(offsets)))
        north=min([-v-half for _,v in intervals if v<=-half+.2],default=0)
        south=min([v-half for v,_ in intervals if v>=half-.2],default=0)
        sections.append([*rounded(center.coords[0]),round(nx,4),round(nz,4),round(band.length,2),
                         round(max(0,min(5.7,north)),2),round(max(0,min(5.7,south)),2)])
    end()
rowdata=[]
for wid,(coords,t) in ways.items():
    typ='row' if t.get('natural')=='tree_row' else 'hedge' if t.get('barrier')=='hedge' else 'rail' if wid in ('436659365','436659367') else None
    if typ is None:continue
    for part in parts(LineString(coords).intersection(area)):
        rowdata.append({'id':'w'+wid,'type':typ,'points':[rounded(p) for p in part.coords]})
# OSM 逐棵标注优先，普通树列中的其他树依已绘出的列线匀布，株距为示意。
tree_nodes=[f['p'] for f in details['fixtures'] if f['kind']=='tree']
occupied=[];sites=[]
def add(p,source,style):
    if any(math.dist(p,q)<4.9 for q in occupied):return
    if roads.distance(Point(p))<.3:return
    occupied.append(p);sites.append([*rounded(p),source,style])
for bed in beds:
    sec=bed['sections'];line=LineString([p[:2] for p in sec])
    # 连拍 1227592797–3637 中能辨认出具有斜木撑的分叉树；地块东侧为低篱及金属格栅。
    for step in range(6,math.floor(line.length),9):
        p=line.interpolate(step);width=min(sec,key=lambda q:math.hypot(p.x-q[0],p.y-q[1]))[4]
        if 180<p.x<390 and width>3.6:add(p.coords[0],'w194474148','brace')
for row in rowdata:
    if row['type']!='row':continue
    line=LineString(row['points'])
    for p in tree_nodes:
        if line.distance(Point(p))<2.4:add(p,row['id'],'row')
    n=max(1,round(line.length/8))
    for j in range(n):add(line.interpolate((j+.5)/n,normalized=True).coords[0],row['id'],'row')
record={'source':'© OpenStreetMap contributors, ODbL 1.0','beds':beds,'mapped':rowdata,'trees':sites}
(out/'geometry.json').write_text(json.dumps(record,ensure_ascii=False,separators=(',',':')),encoding='utf8')

# 使用原图坐标校正植物叶面和石质路缘，裁片仅含植被或石材。
catalog=read(data/'streetview/index.json')['points']
refs={}
def photograph(name,point,rect):
    item=next(k for k in catalog if k['id']=='kv-'+point)
    im=Image.open(root/'public'/item['url'].lstrip('/'))
    scale=im.width/827;im=im.crop(tuple(round(v*scale) for v in rect)).convert('RGB')
    # 镜像延展使纹理边界连续，保留 2019 年当地叶片颜色及层次。
    tile=Image.new('RGB',(im.width*2,im.height));tile.paste(im);tile.paste(im.transpose(Image.Transpose.FLIP_LEFT_RIGHT),(im.width,0))
    if name in ('groundcover','hedge-top'):
        # 侧拍顶面是透视压缩的长条。用不同位置的真实叶片交错拼接，
        # 为横向平铺补足相同像素密度，使近处叶片保留正常长宽。
        pixels=np.asarray(tile);h,w=pixels.shape[:2]
        patch=np.empty((192,1024,3),dtype='uint8')
        for y in range(192):
            row=y//h;v=y%h if row%2==0 else h-1-y%h
            u=(np.arange(1024)+317*row)%w
            sample=pixels[v,u].astype(float)
            if row and y%h<6:
                prior=(np.arange(1024)+317*(row-1))%w
                blend=y%h/6
                sample=sample*blend+pixels[v,prior]*(1-blend)
            patch[y]=sample
        tile=Image.fromarray(patch)
    tile.thumbnail((1536,256),Image.Resampling.LANCZOS);tile.save(out/(name+'.webp'),quality=92,method=6)
    refs[name]={k:item[k] for k in ('id','source','author','license','date','licenseUrl')}
    refs[name]['edit']='裁取、镜像延展及 WebP 转码'
photograph('hedge-dark','1227590565',(104,447,512,480))
photograph('hedge-top','1227590565',(109,425,533,438))
photograph('groundcover','1227593277',(90,394,602,406))
photograph('granite-curb','1227593277',(45,413,652,422))
item=next(p for p in catalog if p['id']=='kv-1227593277')
im=Image.open(root/'public'/item['url'].lstrip('/')).convert('RGB')
scale=im.width/827
left,top,right,bottom=518,102,758,318
region=im.crop(tuple(round(v*scale) for v in (left,top,right,bottom)))
line=[(565,148),(585,135),(602,143),(611,168),(624,148),(642,140),(653,154),(650,173),(662,185),(684,162),(705,134),(726,115),(752,107),(757,127),(746,148),(732,165),(721,178),(708,196),(697,221),(681,242),(659,268),(646,292),(642,317),(628,317),(628,289),(615,276),(602,267),(589,250),(581,235),(575,215),(572,197),(564,184)]
mask=Image.new('L',region.size);ImageDraw.Draw(mask).polygon([((x-left)*scale,(y-top)*scale) for x,y in line],fill=255)
rgb=np.asarray(region,dtype=float);r,g,b=rgb.transpose(2,0,1)
excess=np.minimum(g-r*.98,g-b*1.08)
alpha=np.minimum(np.asarray(mask),np.clip((excess+1)*20,0,255)).astype('uint8')
region.putalpha(Image.fromarray(alpha).filter(ImageFilter.MedianFilter(3)))
region.thumbnail((720,660),Image.Resampling.LANCZOS);region.save(out/'supported-crown.webp',quality=93,method=6)
refs['supported-crown']={**refs['groundcover'],'edit':'从原画面的一棵行道树提取枝叶轮廓，保留透明度，排除背景'}
item=next(p for p in catalog if p['id']=='kv-1227590565')
im=Image.open(root/'public'/item['url'].lstrip('/')).convert('RGB')
scale=im.width/827
rect=(30,299,104,367)
region=im.crop(tuple(round(i*scale) for i in rect))
poly=[(30,352),(31,333),(41,322),(47,310),(51,303),(65,304),(68,318),(75,324),(87,318),(98,320),(103,335),(91,345),(75,353),(70,365),(53,367)]
mask=Image.new('L',region.size);ImageDraw.Draw(mask).polygon([((x-rect[0])*scale,(y-rect[1])*scale) for x,y in poly],fill=255)
r,g,b=np.asarray(region,dtype=float).transpose(2,0,1)
green=np.minimum(g-r-8,g-b-18)
red=np.minimum(r-g*1.45,r-b*1.32)
alpha=np.minimum(np.asarray(mask),np.clip(np.maximum(red,green)*17,0,255)).astype('uint8')
region.putalpha(Image.fromarray(alpha).filter(ImageFilter.MedianFilter(3)))
region.save(out/'flowering-vine.webp',quality=94,method=6)
refs['flowering-vine']={**refs['hedge-dark'],'edit':'从同帧提取格栅上的花与枝叶，扣除背景'}
(out/'sources.json').write_text(json.dumps(refs,ensure_ascii=False,indent=2),encoding='utf8')
print('beds',[(b['name'],len(b['sections']),b['sections'][0][:2],b['sections'][-1][:2]) for b in beds],'tree rows',sum(r['type']=='row' for r in rowdata),'trees',len(sites))
