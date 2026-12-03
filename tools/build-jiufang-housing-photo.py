"""Rectify the photographed southwest eave of w759951876. Requires Pillow and NumPy."""
import argparse
import json
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / 'public/data/jiufang-facades'
note = json.loads((OUT / 'housing-photo.json').read_bytes())
args = argparse.ArgumentParser()
args.add_argument('--directory', type=Path, default=Path(tempfile.gettempdir())/'roadfix', help='directory containing the two original KartaView frames')
args.add_argument('--fetch', action='store_true', help='download the original frame to temporary storage')
opt = args.parse_args()
sources={'eave':('1227614037','eaveOriginal'),'roof':('1227309061','original')}
for name,(photo_id,original) in sources.items():
    photo=opt.directory/(photo_id+'.jpg')
    if not photo.exists() and opt.fetch:
        photo.parent.mkdir(exist_ok=True,parents=True)
        req=urllib.request.Request(note[original], headers={'User-Agent':'JiufangStreetSurvey/1.0'})
        with urllib.request.urlopen(req,timeout=35) as response:
            photo.write_bytes(response.read())
    im=Image.open(photo).convert('RGB')
    if im.size!=(4032,3024):
        raise ValueError('Use the original 4032 × 3024 frames for these pixel coordinates.')
    dst = [(0,0),(80,0),(80,24),(0,24)]
    matrix=[];rhs=[]
    for (u,v),(x,y) in zip(dst,note['quads'][name]):
        matrix.extend([[u,v,1,0,0,0,-x*u,-x*v],[0,0,0,u,v,1,-y*u,-y*v]])
        rhs.extend([x,y])
    coeffs=np.linalg.solve(matrix,rhs)
    crop=im.transform((80,24),Image.Transform.PERSPECTIVE,coeffs,Image.Resampling.BICUBIC)
    if name=='roof':
        # The July image was taken under clouds. Match exposure and white balance to
        # the illuminated version of the same roof in the August cross-check frame.
        bright=np.asarray(crop,dtype=float)*[1.80,1.80,1.62]
        crop=Image.fromarray(np.clip(bright,0,255).astype(np.uint8))
    crop.save(OUT/('housing-876-'+name+'.webp'),quality=96,method=6)
