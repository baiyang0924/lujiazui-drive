"""Original material grain and sign lettering. Real photographs are built separately."""
from pathlib import Path
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DEST = Path(__file__).resolve().parents[1]/'public/data/jinqiao-malls'
FONT = Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
rng = np.random.default_rng(85)
S = 1024
y,x = np.mgrid[:S,:S]
# 4 x 8 ashlar courses, continuous through wrapped UV edges. Separate fine and coarse stone grain.
noise = rng.normal(0,3.6,(S,S)) + (np.asarray(Image.fromarray(rng.integers(90,160,(64,64),dtype='uint8')).resize((S,S),Image.Resampling.BICUBIC)).astype(float)-125)*.085
row = y//128
lineX = (x+(row%2)*128)%256
for name, base in [('ashlar',(217,207,189)),('light-cladding',(229,226,218))]:
    panel = rng.uniform(-4,4,(8,4))[row,((x+(row%2)*128)//256)%4]
    grout = np.where((y%128<2)|(lineX<2),-27,np.where((y%128==2)|(lineX==2),4,0))
    a = np.array(base)[None,None,:]+(noise+grout+panel)[:,:,None]
    Image.fromarray(np.uint8(np.clip(a,0,255))).save(DEST/(name+'.webp'),quality=91,method=6)
# Architectural text at native sign resolution. Transparent cutout lettering lets metal braces show through.
def font(size):
    for path in [FONT/'msyhbd.ttc',Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc')]:
        if path.exists():
            return ImageFont.truetype(str(path),size)
    raise RuntimeError('Microsoft YaHei or Noto Sans CJK font required')
def lettered(name,title,sub='',emblem=False):
    im=Image.new('RGBA',(2048,512));d=ImageDraw.Draw(im)
    left=360 if emblem else 0
    if emblem:
        d.arc((46,75,324,351),18,348,fill=(246,246,234,255),width=32)
        d.arc((90,118,280,302),18,345,fill=(235,237,227,255),width=22)
        d.polygon([(300,228),(331,219),(319,292),(260,372),(100,433),(232,336)],fill=(244,245,239,255))
    fill=(247,245,236,255)
    f=font(240 if sub else 210)
    width=d.textlength(title,font=f); start=(2048-left-width)/2+left
    if len(title)<=4 and sub:
        pitch=328
        start=left+(2048-left-(len(title)-1)*pitch-f.size)/2
        for j,c in enumerate(title): d.text((start+pitch*j,220),c,font=f,anchor='lm',fill=fill,stroke_width=2,stroke_fill='#d2d0c9')
    else:d.text((start,231 if sub else 256),title,font=f,anchor='lm',fill=fill)
    if sub:d.text((left+(2048-left)/2,403),sub,font=font(83),anchor='mm',fill=fill,stroke_width=1)
    im.save(DEST/(name+'.webp'),lossless=True,method=6)
lettered('jiujin-sign','久金广场','J I U   J I N   P L A Z A',True)
lettered('lifehub-sign','金桥国际商业广场','L I F E   H U B   @   J I N Q I A O')
lettered('pizza-sign','Pizza Hut')
lettered('starbucks-sign','STARBUCKS')
