"""在上海航片上匹配建筑檐口，将足够清晰的本址屋顶排进纹理图集。"""
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

root=Path(__file__).resolve().parents[1]/'public/data'
src=root/'aerial-ground'
out=root/'jinyang-rooftops'
out.mkdir(exist_ok=True)
meta=json.loads((src/'index.json').read_bytes())
world=json.loads((root/'jinyang/world.json').read_bytes())
origin=(6400,-2950)
gsd=.55
image=np.zeros((4700,4200,3),np.uint8)
def pixels(points):
    return (np.asarray(points)-origin)/gsd

# 先在地面米制网格重采样。源航片的经向、纬向像元大小不同。
for t in meta['tiles']:
    if t['level']!=18:continue
    x,z,e,s=t['bounds']
    (a,b),(c,d)=np.rint(pixels([(x,z),(e,s)])).astype(int)
    if c<=0 or d<=0 or a>=image.shape[1] or b>=image.shape[0]:continue
    tile=np.asarray(Image.open(src/t['file']).crop((2,2,1026,1026)))
    tile=cv2.resize(tile,(c-a,d-b),interpolation=cv2.INTER_LINEAR)
    l,h=max(0,a),min(image.shape[1],c)
    top,base=max(0,b),min(image.shape[0],d)
    image[top:base,l:h]=tile[top-b:base-b,l-a:h-a]

lab=cv2.cvtColor(cv2.GaussianBlur(image,(3,3),.7),cv2.COLOR_RGB2LAB).astype(np.float32)
known=json.loads((root/'jiufang-facades/facades.json').read_bytes())
skip={b['id'] for b in known['buildings']+known.get('commercial',[])}
matches=[]
for b in world['buildings']:
    if b['id'] in skip or b['height']>105:continue
    poly=pixels(b['footprint']);low=np.floor(poly.min(axis=0)).astype(int)-3;high=np.ceil(poly.max(axis=0)).astype(int)+4
    sx,sy=high-low
    if min(sx,sy)<12 or max(sx,sy)>350 or np.any(low<32) or np.any(high>np.array(image.shape[:2][::-1])-32):continue
    local=np.rint(poly-low).astype(np.int32)
    footprint=np.zeros((sy,sx),np.uint8)
    cv2.fillPoly(footprint,[local],255)
    for hole in b.get('holes',[]):
        cv2.fillPoly(footprint,[np.rint(pixels(hole)-low).astype(np.int32)],0)
    inner=cv2.erode(footprint,np.ones((7,7),np.uint8)).astype(bool)
    if inner.sum()<45:continue
    # 沿每条长边两侧取样。优先选择多数檐口同时改变颜色的平移，限制匹配到邻楼。
    mids=[];norms=[]
    for a,p in zip(poly,np.roll(poly,-1,axis=0)):
        side=p-a;length=np.linalg.norm(side)
        if length<6:continue
        normal=np.array([-side[1],side[0]])/length
        for t in np.arange(2,length-1,3):
            mids.append(a+side*(t/length));norms.append(normal)
    if len(mids)<12:continue
    mids=np.array(mids);norms=np.array(norms)
    pa=np.rint(mids+2*norms).astype(int);pb=np.rint(mids-2*norms).astype(int)
    radius=min(18,max(6,round(b['height']*.27/gsd)))
    axis=np.arange(-radius,radius+1,2)
    ux,uy=np.meshgrid(axis,axis);dx=ux.ravel()[:,None];dy=uy.ravel()[:,None]
    diff=np.linalg.norm(lab[pa[:,1]+dy,pa[:,0]+dx]-lab[pb[:,1]+dy,pb[:,0]+dx],axis=2)
    coverage=(diff>17).mean(axis=1)
    scores=np.minimum(diff,65).mean(axis=1)+coverage*12-.34*np.hypot(dx[:,0],dy[:,0])
    order=np.argsort(-scores);winner=order[0]
    if scores[winner]<30 or coverage[winner]<.55:continue
    dx,dy=int(dx[winner,0]),int(dy[winner,0])
    l,t=low+[dx,dy];patch=image[t:t+sy,l:l+sx]
    colors=patch[inner].astype(float)
    red,green,blue=colors.T
    leaf=(green>red*1.08)&(green>blue*1.13)
    if leaf.mean()>.17 or np.mean(colors.max(axis=1)<30)>.24:continue
    matches.append((b['id'],patch.copy(),low,dx,dy,round(float(coverage[winner]),2)))

# 原始取样尺度一致，保留每栋的 UV 范围。边缘像素有余量，倾斜看屋顶时不串到邻楼。
pageSize=2048
pages=[];records={};canvas=None;x=y=row=0
for ident,patch,low,dx,dy,score in sorted(matches,key=lambda a:-a[1].shape[0]):
    h,w=patch.shape[:2]
    if x+w+4>pageSize:x=0;y+=row;row=0
    if canvas is None or y+h+4>pageSize:
        canvas=Image.new('RGB',(pageSize,pageSize));pages.append(canvas);x=y=row=0
    canvas.paste(Image.fromarray(np.pad(patch,((2,2),(2,2),(0,0)),mode='edge')),(x,y))
    worldmin=(low*gsd+origin).round(3)
    records[ident]=[len(pages)-1,x+2,y+2,*worldmin.tolist(),dx,dy,score]
    x+=w+4;row=max(row,h+4)
for i,page in enumerate(pages):page.save(out/f'roofs-{i}.webp',quality=92,method=5)
index=dict(year=meta['year'],metresPerPixel=gsd,pageSize=pageSize,buildings=records,
           source='../aerial-ground/index.json',attribution=meta['attribution'],
           evidence='基于本址航片的檐口颜色交界与树冠筛除。屋顶取样位置是局部匹配估计，未做现场测量。')
(out/'index.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
print(len(records),'处候选屋面，',len(pages),'张图集')
