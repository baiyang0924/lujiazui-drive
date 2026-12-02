"""用 CNBH-10m 的 2020 年遥感估高补齐地图缺高建筑。需要 rasterio、pyproj、Pillow、numpy。"""
import io
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import Window
from PIL import Image
from pyproj import Transformer

root=Path(__file__).resolve().parents[1]
source='https://zenodo.org/records/7064268/files/CNBH10m_X121Y31.tif'
project=Transformer.from_crs(4326,32651,always_xy=True)
world=json.loads((root/'public/data/world.json').read_text(encoding='utf-8'))
def request_range(start,end):
    req=urllib.request.Request(source+'?block='+str(start),headers={'Range':f'bytes={start}-{end}'})
    with urllib.request.urlopen(req,timeout=40) as res:
        if res.status!=206 or not res.headers.get('Content-Range','').startswith(f'bytes {start}-'):
            raise ValueError('服务器未返回所需数据分块')
        return res.read(end-start+1)
def projected(p):
    return project.transform(121.498+p[0]/(111320*math.cos(math.radians(31.2405))),31.2405-p[1]/110540)
bounds=world['meta']['bbox']
corners=[project.transform(x,y) for x in (bounds[0],bounds[2]) for y in (bounds[1],bounds[3])]
# 整幅 2° GeoTIFF 很大。只读标签和目标区域相交的压缩块，原始文件仅留在本机。
Image.MAX_IMAGE_PIXELS=None
header=request_range(0,180000)
info=Image.open(io.BytesIO(header))
_,_,_,x0,y0,_=info.tag_v2[33922]
px,py,_=info.tag_v2[33550]
bw,bh=info.tag_v2[322],info.tag_v2[323]
offs,sizes=info.tag_v2[324],info.tag_v2[325]
indices={math.floor((y0-y)/py/bh)*math.ceil(info.width/bw)+math.floor((x-x0)/px/bw) for x,y in corners}
# 街区覆盖的块可能多于四个角块。
cols=math.ceil(info.width/bw)
blocks=[r*cols+c for r in range(min(i//cols for i in indices),max(i//cols for i in indices)+1)
        for c in range(min(i%cols for i in indices),max(i%cols for i in indices)+1)]
local=root/'data/raw/cnbh-aoi.tif'
local.parent.mkdir(parents=True,exist_ok=True)
with local.open('wb') as fp:
    fp.write(header)
    with ThreadPoolExecutor(4) as pool:
        for i,b in zip(blocks,pool.map(lambda i:request_range(offs[i],offs[i]+sizes[i]-1),blocks)):
            fp.seek(offs[i]);fp.write(b)
heights={}
parents={p['parentId'] for p in world['buildingParts']}
with rasterio.open(local) as ds:
    for building in world['buildings']:
        if building['heightSource']!='estimate' or building['id'] in parents:continue
        shell=[projected(p) for p in building['footprint']]
        extent=[ds.index(x,y) for x,y in shell]
        rows,cols_=zip(*extent)
        window=Window(min(cols_),min(rows),max(cols_)-min(cols_)+1,max(rows)-min(rows)+1)
        data=ds.read(1,window=window)
        coords=[shell]+[[projected(p) for p in hole] for hole in building['holes']]
        inside=geometry_mask([{'type':'Polygon','coordinates':coords}],out_shape=data.shape,transform=ds.window_transform(window),invert=True)
        valid=data[inside & (data>=3) & (data<=650)]
        if valid.size>=3:
            heights[building['id']]={'meters':round(float(np.median(valid)),1),'pixels':int(valid.size)}
out={'source':'CNBH-10m (2020), Wanben Wu, CC BY 4.0','url':'https://doi.org/10.5281/zenodo.7064268','heights':heights}
(root/'public/data/survey-heights.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8')
print(len(heights),'个缺少高度标签的建筑轮廓取得遥感估值')
