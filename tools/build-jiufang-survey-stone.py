"""Adapt Poly Haven's CC0 sandstone block material to the colour and scale of gate 785."""
from io import BytesIO
from pathlib import Path
from PIL import Image,ImageEnhance,ImageOps
import requests
folder=Path(__file__).resolve().parents[1]/'public/data/jiufang-survey'
meta=requests.get('https://api.polyhaven.com/files/white_sandstone_bricks_03',timeout=20).json()
for key,name in [('Diffuse','stone-color'),('nor_gl','stone-normal'),('Rough','stone-rough')]:
    resp=requests.get(meta[key]['1k']['jpg']['url'],timeout=45)
    resp.raise_for_status()
    img=Image.open(BytesIO(resp.content))
    if key=='Diffuse':
        img=ImageOps.colorize(ImageOps.grayscale(img),(50,49,41),(223,222,207))
        img=ImageEnhance.Contrast(img).enhance(1.12)
    img.save(folder/(name+'.webp'),quality=93,method=6)


# 配准西侧细粒石材及 785 弄黄墙颗粒保留原生分辨率，统一亮度后由着色器还原现场色调。
import numpy as np
for asset,prefix in [('granite_tile_03','ashlar'),('yellow_plaster','render')]:
    meta=requests.get('https://api.polyhaven.com/files/'+asset,timeout=20).json()
    for key,suffix in [('Diffuse','color'),('nor_gl','normal')]:
        resp=requests.get(meta[key]['2k']['jpg']['url'],timeout=45)
        resp.raise_for_status()
        img=Image.open(BytesIO(resp.content)).convert('RGB')
        if key=='Diffuse':
            grey=np.asarray(ImageOps.grayscale(img),dtype=np.float32)
            contrast,mean=(.81,218) if prefix=='ashlar' else (1.18,236)
            img=Image.fromarray(np.uint8(np.clip((grey-np.median(grey))*contrast+mean,0,255))).convert('RGB')
        img.save(folder/(prefix+'-'+suffix+'.webp'),quality=93,method=5)

# 从本地已许可的九街坊绿篱近照取一簇叶片。保留叶片原色及边缘，不附带街景网页照片。
leaf=Image.open(folder.parent/'jiufang-retail/hedge-leaf.webp').convert('RGB').crop((100,0,357,174))
rgb=np.asarray(leaf,dtype=float)
y,x=np.mgrid[-1:1:complex(leaf.height),-1:1:complex(leaf.width)]
ell=.96-((x*.96)**2+(y*1.05)**2)
bright=rgb[...,1]-.35*rgb[...,0]-.29*rgb[...,2]
alpha=np.uint8(255*np.clip((bright-12)/14,0,1)*np.clip(ell*6+(bright-26)/24,0,1))
leaf.putalpha(Image.fromarray(alpha))
leaf.save(folder/'hedge-sprig.webp',quality=94,method=6)
