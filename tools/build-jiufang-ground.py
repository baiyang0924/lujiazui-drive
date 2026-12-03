"""把九街坊地类与树冠高度投影到同一座标网格，提供庭院铺地、树池和内部道路的取材范围。"""
from pathlib import Path
from math import cos, radians, floor, ceil
import json
import numpy as np
import rasterio
from pyproj import Transformer
from PIL import Image, ImageDraw, ImageFilter

ROOT=Path(__file__).resolve().parents[1]
source=ROOT/'public/data/jiufang-survey'
out=ROOT/'public/data/jiufang-ground'
out.mkdir(exist_ok=True)
survey=json.loads((source/'survey.json').read_text('utf-8'))
world=json.loads((ROOT/'public/data/jinyang/world.json').read_text('utf-8'))
ring=survey['ring']
west,north=[floor(min(p[i] for p in ring))-2 for i in [0,1]]
east,south=[ceil(max(p[i] for p in ring))+2 for i in [0,1]]
w,h=east-west,south-north
rows,cols=np.indices((h,w))
lon=121.498+(west+cols+.5)/(111320*cos(radians(31.2405)))
lat=31.2405-(north+rows+.5)/110540
def sample(path):
    with rasterio.open(path) as ds:
        x,y=Transformer.from_crs(4326,ds.crs,always_xy=True).transform(lon,lat)
        inv=~ds.transform
        i=np.floor(inv.d*x+inv.e*y+inv.f).astype(int)
        j=np.floor(inv.a*x+inv.b*y+inv.c).astype(int)
        valid=(i>=0)&(j>=0)&(i<ds.height)&(j<ds.width)
        values=np.zeros((h,w),dtype=np.uint8)
        values[valid]=ds.read(1)[i[valid],j[valid]]
        return values
def polygon(draw,points,value):
    draw.polygon([(x-west,z-north) for x,z in points],fill=value)
land=sample(source/'sino-jiufang.tif')
canopy=sample(ROOT/'data/raw/jinyang/canopy-local.tif')
trees=(canopy>=3)&(canopy<=55)
# 树荫不一定代表泥土，保留分类图清晰识别的交通面。
green=np.where(np.isin(land,[2,3,4]),232,np.where(trees&(land!=1),65,0)).astype('uint8')
traffic=np.where(land==1,255,0).astype('uint8')
shade=Image.new('L',(w,h)); draw=ImageDraw.Draw(shade)
removed=set(survey.get('removals',[]))
patches={b['id']:b['patch'] for b in survey['buildings'] if b.get('patch')}
for original in world['buildings']+survey.get('additions',[]):
    if original['id'] in removed:continue
    b={**original,**patches.get(original['id'],{})}
    polygon(draw,b['footprint'],255)
    for hole in b.get('holes',[]):polygon(draw,hole,0)
near=shade.filter(ImageFilter.GaussianBlur(1.4))
broad=shade.filter(ImageFilter.GaussianBlur(5))
dark=Image.blend(near,broad,.45)
area=Image.new('L',(w,h));polygon(ImageDraw.Draw(area),ring,255)
mask=Image.merge('RGBA',(Image.fromarray(green).filter(ImageFilter.GaussianBlur(.85)),Image.fromarray(traffic).filter(ImageFilter.GaussianBlur(.7)),dark,area))
mask.save(out/'ground.png',optimize=True)
(out/'grid.json').write_text(json.dumps(dict(west=west,east=east,north=north,south=south,metersPerPixel=1),indent=2)+'\n',encoding='utf-8')
print(w,h,'grid,',np.count_nonzero(np.asarray(area)),'parcel pixels')
