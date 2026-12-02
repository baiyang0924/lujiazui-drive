"""重建立面图库与街区属性。运行 --fetch 下载已署名的原始文件。需要 Pillow 和 numpy。"""
import argparse
import json
import math
import re
import shutil
import urllib.request
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
cache = root / 'data/raw/facades'
dest = root / 'public/data/facades'
cache.mkdir(exist_ok=True, parents=True)
dest.mkdir(exist_ok=True, parents=True)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--fetch', action='store_true')
fetch = parser.parse_args().fetch
pack = 'buildings-apartments-shopfronts-shutters'
glass_ids = ['Facade001','Facade005','Facade018A','Facade019A','Facade020A']
windows = {'balcony-light':'apartments1','balcony-sand':'apartments9','balcony-tall':'apartments6',
           'balcony-brick':'apartments8','balcony-green':'apartments4','masonry-grid':'building_office7',
           'concrete-ribbon':'building_office3','blue-ribbon':'building_modern2','ribbon-silver':'building_office9',
           'institutional':'building_office5','service':'building_office13','garage':'building_garage',
           'retail-glazing':'shop_front12','stone-panel':'building_modern_side','blank-plaster':'building_front2'}

def download(name,url):
    target = cache / name
    if fetch and not target.exists():
        request = urllib.request.Request(url,headers={'User-Agent':'LujiazuiDrive/0.3 open data texture preparation'})
        with urllib.request.urlopen(request,timeout=100) as res, target.with_suffix('.partial').open('wb') as out:
            shutil.copyfileobj(res,out)
        target.with_suffix('.partial').replace(target)
    return target

def webp(image,key,limit=2048,quality=90):
    image=image.convert('RGB')
    image.thumbnail((limit,limit),Image.Resampling.LANCZOS)
    image.save(dest / (key+'.webp'),quality=quality,method=6)

with ZipFile(download(pack+'.zip','https://opengameart.org/sites/default/files/'+pack+'.zip')) as z:
    for key,name in windows.items():
        image=Image.open(BytesIO(z.read(pack+'/'+name+'.png')))
        webp(image,key)

for name in glass_ids:
    with ZipFile(download(name+'.zip','https://ambientcg.com/get?file='+name+'_2K-JPG.zip')) as z:
        def channel(s):
            return Image.open(BytesIO(z.read(next(n for n in z.namelist() if n.endswith('_'+s+'.jpg'))))).copy()
        webp(channel('Color'),name)
        webp(channel('NormalGL'),name+'-normal',1024,94)
        grey=channel('Roughness').convert('L').resize((1024,1024),Image.Resampling.LANCZOS)
        metallic=channel('Metalness').convert('L').resize(grey.size,Image.Resampling.LANCZOS) if any(n.endswith('_Metalness.jpg') for n in z.namelist()) else Image.new('L',grey.size,115)
        webp(Image.merge('RGB',(Image.new('L',grey.size,255),grey,metallic)),name+'-surface',1024,94)

# 汤臣一品原照来自画面正对滨江立面的观察方向。取楼身的阳台重复单元和塔冠单元。
subject='https://commons.wikimedia.org/wiki/File:Shanghai,_China,_December_2015_-_040.JPG'
if fetch and not (cache/'tomson-040.jpg').exists():
    from urllib.parse import urlencode
    query={'action':'query','titles':'File:Shanghai, China, December 2015 - 040.JPG','prop':'imageinfo','iiprop':'url','iiurlwidth':1920,'format':'json'}
    record=json.load(urllib.request.urlopen('https://commons.wikimedia.org/w/api.php?'+urlencode(query)))
    download('tomson-040.jpg',next(iter(record['query']['pages'].values()))['imageinfo'][0]['thumburl'])
image=Image.open(cache/'tomson-040.jpg')
def sample(key,corners,size):
    # 参照图以 750×1000 读取像素，逆透视映射到指定分辨率。
    src=np.array(corners)*[image.width/750,image.height/1000]
    uv=[(0,0),(size[0],0),(size[0],size[1]),(0,size[1])]
    rows=[];values=[]
    for (x,y),(u,v) in zip(uv,src):
        rows.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]])
        values.extend([u,v])
    coeffs=np.linalg.solve(rows,values)
    corrected=image.transform(size,Image.Transform.PERSPECTIVE,coeffs,Image.Resampling.BICUBIC)
    webp(corrected,key,quality=96)
sample('tomson-balcony',[(111,675),(181,676),(180,749),(109,749)],(190,198))
sample('tomson-crown',[(111,554),(190,555),(185,634),(110,633)],(210,210))

world=json.loads((root/'public/data/world.json').read_text(encoding='utf8'))
osm=ET.parse(root/'data/raw/lujiazui.osm').getroot()
def measure(node):
    return (round((float(node.get('lon'))-121.498)*111320*math.cos(math.radians(31.2405)),2),
            round((31.2405-float(node.get('lat')))*110540,2))
nodes={n.get('id'):measure(n) for n in osm.findall('node')}
def tags(e):
    return {el.get('k'):el.get('v') for el in e.findall('tag')}
elements={e.tag[0]+e.get('id'):e for e in osm if e.tag in ['way','relation']}
estates=[]
for way in osm.findall('way'):
    t=tags(way)
    if t.get('landuse')=='residential' and t.get('name'):
        estates.append((t['name'],[nodes[ref.get('ref')] for ref in way.findall('nd') if ref.get('ref') in nodes]))
def inside(p,ring):
    x,y=p
    return sum((b[1]>y)!=(a[1]>y) and x<(a[0]-b[0])*(y-b[1])/(a[1]-b[1])+b[0] for a,b in zip(ring,ring[1:]+ring[:1]))%2
records={}
for b in world['buildings']+world['buildingParts']:
    bid=b['id'];key=bid.split('-')[0].replace('part','w')
    t=tags(elements[key]) if key in elements else {}
    hints={}
    estate=next((n for n,ring in estates if inside(b['position'],ring)),None)
    if estate:hints['estate']=estate
    if t.get('building:levels','').isdigit():hints['levels']=int(t['building:levels'])
    if t.get('building:material'):hints['material']=t['building:material']
    if re.fullmatch(r'#[\da-fA-F]{6}',t.get('building:colour','')):hints['colour']=t['building:colour']
    if hints:records[bid]=hints
(dest/'buildings.json').write_text(json.dumps(records,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(records),'个建筑轮廓或构件取得开放街图属性')
