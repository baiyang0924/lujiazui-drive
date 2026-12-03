"""从 Poly Haven 的原始 HDR 天空保留高光，用于车漆、玻璃和街面照明。"""
import hashlib
from pathlib import Path

import cv2
import numpy as np
import requests
from PIL import Image

root=Path(__file__).resolve().parents[1]
asset='kloofendal_48d_partly_cloudy_puresky'
info=requests.get('https://api.polyhaven.com/files/'+asset,timeout=30).json()['hdri']['4k']['hdr']
raw=requests.get(info['url'],timeout=100).content
if hashlib.md5(raw).hexdigest()!=info['md5']:
    raise ValueError('HDRI 内容校验失败')
rgb=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_UNCHANGED)[:,:,::-1]
out=root/'public/vendor/textures'
# 金属的反射保留线性亮度；太阳的直射已由场景方向光单独计算。
env=cv2.resize(rgb,(512,256),interpolation=cv2.INTER_AREA)
env=np.clip(env,0,24)
rgba=np.concatenate((env,np.ones((256,512,1),np.float32)),axis=2)
np.ascontiguousarray(rgba[::-1],dtype='<f2').tofile(out/'daylight-rgba16.bin')
# 显示天空另用独立的 4K 曝光，避免把已压缩的白云再次当作反射光源。
exposed=rgb*.78
color=np.clip((exposed*(2.51*exposed+.03))/(exposed*(2.43*exposed+.59)+.14),0,1)
srgb=np.where(color<=.0031308,color*12.92,1.055*np.power(color,1/2.4)-.055)
Image.fromarray(np.rint(srgb*255).astype(np.uint8)).save(out/'day-sky.webp',quality=92,method=5)
