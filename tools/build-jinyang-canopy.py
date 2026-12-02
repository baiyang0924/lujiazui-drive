"""Read just the local ~4 km² of the 1.19 m Meta/WRI CHM v2 COG."""
import collections
import io
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
import requests
from PIL import Image, ImageFilter
from pyproj import Transformer
from rasterio.windows import Window

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

root=Path(__file__).resolve().parents[1]
raw=root/'data/raw/jinyang'
public=root/'public/data/jinyang'
world=json.loads((public/'world.json').read_text(encoding='utf8'))
west,south,east,north=world['meta']['bbox']
project=Transformer.from_crs(4326,3857,always_xy=True)
inverse=Transformer.from_crs(3857,4326,always_xy=True)
z=10
def key(lon,lat):
    x=int((lon+180)/360*2**z)
    y=int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(z-1))
    return ''.join(str(((x>>i)&1)+2*((y>>i)&1)) for i in reversed(range(z)))
quad=key(west,south)
assert quad==key(east,north)
url='https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/'+quad+'.tif'
def read_range(start,end):
    r=requests.get(url+'?part='+str(start),headers={'Range':f'bytes={start}-{end}'},timeout=40)
    r.raise_for_status()
    if r.status_code!=206 or len(r.content)!=end-start+1:raise OSError('Incomplete source range')
    return r.content
clip=raw/'canopy-local.tif'
if not clip.exists():
    header=read_range(0,65535)
    Image.MAX_IMAGE_PIXELS=None
    im=Image.open(io.BytesIO(header))
    _,_,_,x0,y0,_=im.tag_v2[33922];dx,dy,_=im.tag_v2[33550]
    bw,bh=im.tag_v2[322],im.tag_v2[323];offsets,sizes=im.tag_v2[324],im.tag_v2[325]
    xmin,ymin=project.transform(west,south);xmax,ymax=project.transform(east,north)
    x1,x2=math.floor((xmin-x0)/dx),math.ceil((xmax-x0)/dx)
    y1,y2=math.floor((y0-ymax)/dy),math.ceil((y0-ymin)/dy)
    indices=[r*math.ceil(im.width/bw)+c for r in range(y1//bh,(y2-1)//bh+1) for c in range(x1//bw,(x2-1)//bw+1)]
    sparse=raw/'canopy-ranges.tmp'
    with sparse.open('wb') as f,ThreadPoolExecutor(6) as pool:
        f.write(header)
        for i,b in zip(indices,pool.map(lambda i:read_range(offsets[i],offsets[i]+sizes[i]-1),indices)):
            f.seek(offsets[i]);f.write(b)
    with rasterio.open(sparse) as ds:
        w=Window(x1,y1,x2-x1,y2-y1);img=ds.read(1,window=w)
        with rasterio.open(clip,'w',driver='GTiff',height=img.shape[0],width=img.shape[1],count=1,
                           dtype=img.dtype,compress='deflate',crs=ds.crs,transform=ds.window_transform(w)) as output:output.write(img,1)
    sparse.unlink()
with rasterio.open(clip) as ds:
    a=ds.read(1); a[a>55]=0
    dark=Image.fromarray(np.uint8((a>2)*255)).resize((768,768),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.68))
    dark.save(public/'canopy-ground.webp',quality=90)
    smooth=Image.fromarray(np.minimum(a.astype('uint16')*4,255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.4))
    canopy=np.asarray(smooth).astype('float32')/4
    row,col=np.where((canopy==np.asarray(smooth.filter(ImageFilter.MaxFilter(9))).astype('float32')/4)&(canopy>=4.2))
    ordered=sorted(zip(row,col),key=lambda rc:-canopy[rc])
    buildings=unary_union([Polygon(b['footprint'],b['holes']).buffer(.7) for b in world['buildings']])
    asphalt=unary_union([LineString(r['points']).buffer(r['width']/2+.5) for r in world['roads'] if not r['bridge']])
    water=unary_union([Polygon(b['polygons'][0],b['holes']) for b in world['water']])
    unavailable=unary_union([buildings,asphalt,water])
    cells=collections.defaultdict(list);trees=[];scale=111320*math.cos(math.radians(31.2405))
    for i,j in ordered:
        x,y=ds.xy(i,j);lon,lat=inverse.transform(x,y)
        x,z=(lon-121.498)*scale,(31.2405-lat)*110540
        h=round(float(canopy[i,j]),1)
        if not(west<lon<east and south<lat<north) or unavailable.contains(Point(x,z)):continue
        cx,cz=math.floor(x/8),math.floor(z/8)
        if any(math.hypot(q[0]-x,q[1]-z)<max(4.5,min(h*.57,10)) for u in range(cx-2,cx+3) for v in range(cz-2,cz+3) for q in cells[u,v]):continue
        # Local crown span from the half-height contour across both raster axes.
        spans=[]
        for di,dj in [(0,1),(1,0)]:
            span=0
            for sign in [-1,1]:
                for d in range(1,13):
                    ii=i+di*d*sign;jj=j+dj*d*sign
                    if not(0<=ii<a.shape[0] and 0<=jj<a.shape[1]) or canopy[ii,jj]<h*.56:break
                    span+=1
            spans.append(span)
        width=min(h*1.4,max(2.7,(sum(spans)/2+1)*1.02))
        q=[round(x,1),round(z,1),h,round(width,1)]
        cells[cx,cz].append(q);trees.append(q)
(public/'canopy.json').write_text(json.dumps({'source':url,'license':'CC BY 4.0','trees':trees},separators=(',',':')),encoding='utf8')
print(len(trees),'canopy peaks')


