"""Rectify local CC BY-SA ground photographs and pack CC0 scanned street materials. Needs Pillow and numpy."""
import io
import json
import math
import urllib.request as http
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

root=Path(__file__).resolve().parents[1]
out=root/'public/data/road-surfaces'
out.mkdir(exist_ok=True)
photos={p['id']:p for p in json.loads((root/'public/data/streetview/index.json').read_text(encoding='utf8'))['points']}
sources={}
def load_photo(key):
    p=photos[key]
    return Image.open(root/'public'/p['url'].lstrip('/')).convert('RGB')

def tile(im, target=None):
    # Remove uneven illumination and restore a consistent material albedo, preserving aggregate and stone joints.
    base=np.asarray(im,dtype=float)
    smooth=np.asarray(im.filter(ImageFilter.GaussianBlur(im.width/8)),dtype=float)
    mean=np.median(smooth.reshape(-1,3),axis=0)
    arr=base-np.clip(smooth-mean,-30,30)
    if target is not None:
        arr=(arr-mean)@np.array([.30,.59,.11])[:,None] + np.array(target)
    # Blend opposite edges from overlapping source samples, retaining original texels through most of the tile.
    n=arr.shape[0]*3//4
    def wrap(a):
        length=a.shape[0]-n
        top=a[:n].copy()
        weight=(.5+.5*np.cos(np.pi*(np.arange(length)+.5)/length))[:,None,None]
        top[:length]=weight*a[n:]+(1-weight)*a[:length]
        return top
    return Image.fromarray(np.uint8(np.clip(wrap(wrap(arr).transpose(1,0,2)).transpose(1,0,2),0,255)))

for material,key,quad,meters in [
    ('dongchang-paving','kv-1228024941',(.27,.78,.18,.995,.47,.995,.49,.78),1.7),
    ('avenue','kv-1227593277',(.36,.78,.21,.98,.78,.98,.64,.78),3.5),
    ('east','kv-1227592897',(.32,.785,.17,.98,.77,.98,.65,.785),3.4),
    ('junction','kv-1227591597',(.40,.70,.24,.98,.64,.98,.55,.70),5.0),
    ('ring','kv-1227285257',(.45,.795,.33,.92,.74,.92,.62,.795),2.6)]:
    im=load_photo(key)
    corners=[v*(im.width if i%2==0 else im.height) for i,v in enumerate(quad)]
    # Invert a projective transform from the quadrilateral on the photographed road plane.
    target=[(0,0),(0,768),(768,768),(768,0)]
    equations=[]; values=[]
    for (x,y),(u,v) in zip(target,zip(corners[::2],corners[1::2])):
        equations.extend(([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]))
        values.extend((u,v))
    coefficients=np.linalg.solve(equations,values)
    rect=im.transform((768,768),Image.Transform.PERSPECTIVE,coefficients,Image.Resampling.BICUBIC)
    tile(rect).save(out/(material+'.webp'),quality=94,method=6)
    p=photos[key];sources[material]={k:p[k] for k in ('id','name','author','source','license','licenseUrl','date','lat','lon')}
    sources[material].update(quad=list(quad),repeatMeters=meters)
key='kv-1188117113'
im=load_photo(key)
# A clean patch to the left of the tripod. Project a metric ground plane back into the spherical image.
xx=np.linspace(-1.8,-.45,1024);zz=np.linspace(-1.48,-.13,1024)
x,z=np.meshgrid(xx,zz)
u=(np.arctan2(x,-z)/(2*np.pi)+.5)*im.width
v=(.5+np.arctan2(1.6,np.hypot(x,z))/np.pi)*im.height
a=np.asarray(im)
x0=u.astype(int);y0=v.astype(int);fx=(u-x0)[...,None];fy=(v-y0)[...,None]
pix=(1-fy)*((1-fx)*a[y0,x0]+fx*a[y0,(x0+1)%im.width])+fy*((1-fx)*a[y0+1,x0]+fx*a[y0+1,(x0+1)%im.width])
tile(Image.fromarray(np.uint8(pix)),(154,146,134)).save(out/'skywalk.webp',quality=94,method=6)
p=photos[key];sources['skywalk']={k:p[k] for k in ('id','name','author','source','license','licenseUrl','date','lat','lon')};sources['skywalk']['repeatMeters']=1.01

# Straight-on protected portion of the Century Avenue gallery, clear of roadside tree trunks.
im=load_photo('kv-1227593277')
im.crop(tuple(round(v*(im.width if i%2==0 else im.height)) for i,v in enumerate((.854,.374,.992,.445)))).save(out/'century-fascia.webp',quality=94,method=6)
p=photos['kv-1227593277'];sources['century-fascia']={k:p[k] for k in ('id','name','author','source','license','licenseUrl','date','lat','lon')}
def request(url):
    with http.urlopen(http.Request(url,headers={'User-Agent':'LujiazuiLearning/1.0 (architecture and wayfinding)'}),timeout=45) as r:
        return r.read()

def scan(asset):
    data=json.loads(request('https://api.polyhaven.com/files/'+asset))
    info=json.loads(request('https://api.polyhaven.com/info/'+asset))
    keys=['Diffuse','nor_gl','Rough']
    for name in keys:
        jpg=data[name]['2k']['jpg']['url']
        im=Image.open(io.BytesIO(request(jpg)))
        if name=='nor_gl':im=im.resize((1024,1024),Image.Resampling.LANCZOS)
        im.save(out/(asset+'-'+name+'.webp'),quality=96 if name=='nor_gl' else 92,method=6)
    return asset,dict(source='https://polyhaven.com/a/'+asset,authors=info['authors'],license='CC0',repeatMeters=info['dimensions'][0]/1000)
with ThreadPoolExecutor(2) as pool:
    sources.update(pool.map(scan,['asphalt_04','pavement_03']))
(out/'sources.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2),encoding='utf8')
