"""Draw the downloadable audit solely from licensed map features and SinoLC-1 categories."""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import rasterio

root=Path(__file__).resolve().parents[1]
out=root/'public/data/jiufang-survey'
survey=json.loads((out/'survey.json').read_text('utf8'))
world=json.loads((root/'public/data/jinyang/world.json').read_text('utf8'))
src={b['id']:b for b in world['buildings']+survey['additions']}
xmin,zmin,xmax,zmax=7261,-1900,7870,-1394
scale=111320*math.cos(math.radians(31.2405))
k=1.43
W,H=1040,865
grid=np.zeros((H,W,3),dtype=np.uint8)
grid[:]=[245,245,237]
px=np.arange(W);py=np.arange(H)
wx=xmin+(px-50)/k;wz=zmin+(py-70)/k
with rasterio.open(out/'sino-jiufang.tif') as source:
    image=source.read(1);t=source.transform
    i=np.floor((121.498+wx/scale-t.c)/t.a).astype(int)
    j=np.floor((31.2405-wz/110540-t.f)/t.e).astype(int)
    ix=(i>=0)&(i<source.width);jy=(j>=0)&(j<source.height)
    lut=np.full((256,3),[235,234,216],dtype=np.uint8)
    lut[1]=[208,210,202];lut[2]=[193,210,182];lut[6]=[230,224,211];lut[11]=[161,198,202]
    grid[np.ix_(jy,ix)]=lut[image[np.ix_(j[jy],i[ix])]]
im=Image.fromarray(grid);d=ImageDraw.Draw(im);fontname='C:/Windows/Fonts/msyh.ttc'
def pt(p):
    return (50+(p[0]-xmin)*k,70+(p[1]-zmin)*k)
def font(size):
    try:return ImageFont.truetype(fontname,size)
    except OSError:return ImageFont.load_default(size)
def stroke(points,col,width,close=False):
    d.line([pt(p)for p in (points+[points[0]] if close else points)],fill=col,width=width)
for road in world['roads']+survey['accessRoads']:
    if road.get('bridge'):continue
    stroke(road['points'],'#f8f5ec',max(2,round(road['width']*k*.83)))
for b in survey['buildings']:
    p=(b.get('patch')or src[b['id']]).get('footprint',src[b['id']]['footprint'])
    coords=[pt(q)for q in p];d.polygon(coords,fill='#b8b8a2',outline='#727c6e')
    if b['id'].startswith('shi-'):d.polygon(coords,fill='#eaa04f',outline='#a3631b')
    if b.get('patch',{}).get('footprint'):stroke(p,'#ab7e2a',3,True)
for row in survey['removedAudit']:
    stroke(src[row['id']]['footprint'],'#ad3953',3,True)
stroke(survey['ring'],'#4c6776',2,True)
for wall in survey['walls']:stroke(wall['p'],'#007b6c',6)
for gate in survey['gates']:
    x,y=pt(gate['p']);d.ellipse((x-6,y-6,x+6,y+6),fill='#1a3a48',outline='white',width=2)
    d.text((x+11,y-14),gate['id']+'弄',font=font(20),fill='#1d3442',stroke_width=2,stroke_fill='#faf9f2')
d.rectangle((0,0,W,55),fill='#f8f7f1');d.text((29,8),'金杨九街坊　建筑与围界核查图',font=font(28),fill='#233b3a')
d.text((W-109,11),'北 ↑',font=font(24),fill='#2e4c50')
d.rectangle((0,H-78,W,H),fill='#f8f7f1')
legend=[('#b8b8a2','保留'),('#ad3953','撤回单独体块'),('#ab7e2a','合并碎片'),('#eaa04f','补回漏楼'),('#007b6c','有形围界'),('#4c6776','登记边界')]
for i,(c,t) in enumerate(legend):
    x=28+i*162;d.rectangle((x,H-64,x+13,H-50),fill=c);d.text((x+20,H-71),t,font=font(18),fill='#30423e')
d.text((28,H-35),'底层为 SinoLC-1 地表类别。建筑线来自 OpenStreetMap 与东亚建筑原始轮廓；墙高、门柱位置按资料估计。',font=font(16),fill='#4d5952')
im.save(out/'audit-map.webp',quality=94,method=6)

