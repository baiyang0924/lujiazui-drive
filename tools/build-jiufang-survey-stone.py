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

