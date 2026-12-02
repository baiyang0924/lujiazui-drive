"""Rectify ground samples visible at Jinqiao Road metro exit 4 and the Zaozhuang/Jinyang crossing."""
import json
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'public/data/jinyang-pavement'
PHOTOS = json.loads((ROOT / 'public/data/jinyang-places/views.json').read_text(encoding='utf-8'))
CACHE = Path(tempfile.gettempdir()) / 'lf-jinyang-places'
SAMPLES = [
    ('station-pavers', 'jinyang-exit-4', 'station4-full.jpg',
     [[695, 534], [855, 566], [803, 677], [584, 618]], '金桥路站四号口 · 错缝灰砖'),
    ('zaozhuang-asphalt', 'jinyang-crossing', '1227308969.jpg',
     [[502, 572], [754, 582], [875, 677], [406, 662]], '枣庄路与金杨路 · 斑马线旁沥青'),
]
TARGET.mkdir(parents=True,exist_ok=True)
CACHE.mkdir(parents=True,exist_ok=True)
catalog=[]
for name, photo, file, quad, label in SAMPLES:
    record = next(p for p in PHOTOS['points'] if p['id']==photo)
    path = CACHE / file
    if not path.exists():
        request=Request(record['original'],headers={'User-Agent':'ShanghaiStreetModel/0.5'})
        with urlopen(request,timeout=60) as response:
            path.write_bytes(response.read())
    frame = np.asarray(ImageOps.exif_transpose(Image.open(path)).convert('RGB'))
    src = np.float32(quad) * (frame.shape[1]/920)
    transform = cv2.getPerspectiveTransform(src,np.float32([[0,0],[767,0],[767,767],[0,767]]))
    tile = cv2.warpPerspective(frame,transform,(768,768),flags=cv2.INTER_LANCZOS4)
    # Preserve joint lines and aggregate. Remove broad exposure falloff before mirrored tiling.
    base = cv2.GaussianBlur(tile.astype('float32'),(0,0),90)
    tile = np.clip(tile.astype('float32') - (base-np.median(base,axis=(0,1)))*.86,0,255).astype('uint8')
    paired=np.concatenate((tile,tile[:,::-1]),axis=1)
    seamless=np.concatenate((paired,paired[::-1]),axis=0)
    Image.fromarray(seamless).resize((1024,1024),Image.Resampling.LANCZOS).save(TARGET/(name+'.webp'),quality=90,method=6)
    catalog.append(dict(id=name,label=label,photo=photo,quadAtWidth920=quad,repeatMeters=3.4,
                        **{k:record[k] for k in ('author','license','licenseUrl','source','date','original')}))
(TARGET/'sources.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding='utf-8')
