"""Sample the original 10 m heights at native grid cell centers within the final footprints."""
import collections
import io
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image
import json
import math
import os
import tempfile
from pathlib import Path
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window
from rasterio.features import geometry_mask

root=Path(__file__).resolve().parents[1]
folder=root/'data/raw/jinyang'
source=Path(os.environ.get('SHANGHAI_ATLAS_CACHE',Path(tempfile.gettempdir())/'lf-shanghai'))/'city-cnbh.tif'
clip=folder/'cnbh-local.tif'
world_path=root/'public/data/jinyang/world.json'
world=json.loads(world_path.read_text(encoding='utf8'))
project=Transformer.from_crs(4326,32651,always_xy=True)
def local(p):return project.transform(121.498+p[0]/(111320*math.cos(math.radians(31.2405))),31.2405-p[1]/110540)
def source_window():
    if source.exists():return source
    url='https://zenodo.org/records/7064268/files/CNBH10m_X121Y31.tif'
    def block(start,end):
        r=requests.get(url+'?block='+str(start),headers={'Range':f'bytes={start}-{end}'},timeout=60)
        r.raise_for_status()
        if r.status_code!=206 or len(r.content)!=end-start+1:raise IOError('Incomplete CNBH range response')
        return r.content
    header=block(0,180000)
    Image.MAX_IMAGE_PIXELS=None
    im=Image.open(io.BytesIO(header))
    _,_,_,x0,y0,_=im.tag_v2[33922];dx,dy,_=im.tag_v2[33550]
    bw,bh=im.tag_v2[322],im.tag_v2[323];offsets,sizes=im.tag_v2[324],im.tag_v2[325]
    w,s,e,n=world['meta']['bbox']
    corners=[project.transform(x,y) for x in (w,e) for y in (s,n)]
    cc=[math.floor((x-x0)/dx/bw)for x,y in corners];rr=[math.floor((y0-y)/dy/bh)for x,y in corners]
    tiles=[i*math.ceil(im.width/bw)+j for i in range(min(rr),max(rr)+1)for j in range(min(cc),max(cc)+1)]
    sparse=folder/'height-ranges.tmp'
    with sparse.open('wb')as f,ThreadPoolExecutor(4)as pool:
        f.write(header)
        for i,data in zip(tiles,pool.map(lambda i:block(offsets[i],offsets[i]+sizes[i]-1),tiles)):
            f.seek(offsets[i]);f.write(data)
    return sparse
if not clip.exists():
    available=source_window()
    w,s,e,n=world['meta']['bbox']
    with rasterio.open(available) as ds:
        ij=[ds.index(*project.transform(x,y)) for x in (w,e) for y in (s,n)]
        yy,xx=zip(*ij);win=Window(min(xx)-1,min(yy)-1,max(xx)-min(xx)+3,max(yy)-min(yy)+3);a=ds.read(1,window=win)
        with rasterio.open(clip,'w',driver='GTiff',height=a.shape[0],width=a.shape[1],count=1,dtype=a.dtype,
                           compress='deflate',crs=ds.crs,transform=ds.window_transform(win)) as out:out.write(a,1)
    if available.name=='height-ranges.tmp':available.unlink()
samples=0
with rasterio.open(clip) as ds:
    for b in world['buildings']:
        if b['heightSource'] not in ('CNBH 2020','estimate'):continue
        loops=[[local(p)for p in r]for r in [b['footprint'],*b['holes']]]
        ij=[ds.index(x,y)for x,y in loops[0]];rr,cc=zip(*ij)
        win=Window(min(cc),min(rr),max(cc)-min(cc)+1,max(rr)-min(rr)+1)
        a=ds.read(1,window=win)
        mask=geometry_mask([{'type':'Polygon','coordinates':loops}],out_shape=a.shape,transform=ds.window_transform(win),invert=True)
        vals=a[mask&(a>=3)&(a<=350)]
        if vals.size<3 or vals.size<mask.sum()*.65:continue
        b.update(height=round(float(np.median(vals)),1),heightSource='CNBH 2020',heightPixels=int(vals.size))
        samples+=1
world['meta']['heights']=dict(collections.Counter(b['heightSource'] for b in world['buildings']))
world['meta']['nativeHeightSamples']=samples
world_path.write_text(json.dumps(world,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('Native raster statistics for',samples,'footprints;',world['meta']['heights'])
