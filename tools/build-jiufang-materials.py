"""Prepare window/paint details from the project's redistributable CC0 photo samples.
Shop lettering and ceramic tiles are drawn from scratch, without commercial photograph pixels.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
src=ROOT/"public/data/facades"
out=ROOT/"public/data/jiufang-facades"
r=np.random.default_rng(757)
out.mkdir(exist_ok=True)
def save(im,name): im.convert("RGB").save(out/(name+".webp"),quality=91,method=6)
def crop(im,rect,width):
    f=im.width/width
    return im.crop(tuple(round(c*f) for c in rect))
# Original CC0 author Scouser. The cropped panes keep variations in real curtains/interiors.
a=Image.open(src/"balcony-light.webp").convert("RGB")
b=Image.open(src/"blank-plaster.webp").convert("RGB")
atlas=Image.new("RGB",(1024,512))
for i,rect in enumerate([(10,236,95,280),(371,315,459,357),(197,391,283,434),(630,237,711,280),(198,82,282,126),(371,82,459,126),(12,389,95,434),(270,75,388,190)]):
    patch=crop(b if i==7 else a,rect,720).resize((256,256),Image.Resampling.LANCZOS)
    # Temper the neutral cast while preserving the visibly distinct curtains and window dividers.
    arr=np.asarray(patch).astype(float)
    arr=np.clip(arr*np.array([.9,.95,.94]),0,255).astype("uint8")
    atlas.paste(Image.fromarray(arr),(i%4*256,i//4*256))
save(atlas,"windows")
base=crop(b,(395,54,512,300),720).resize((256,512),Image.Resampling.LANCZOS).convert("L")
base=ImageOps.autocontrast(base,2)
gray=np.asarray(base).astype(float)
gray=np.clip(211+gray*.16+r.normal(0,1.2,gray.shape),0,255).astype("uint8")
swatch=Image.fromarray(gray);plaster=Image.new('L',(512,1024))
for y in range(2):
    for x in range(2):
        piece=ImageOps.mirror(swatch) if x else swatch
        plaster.paste(ImageOps.flip(piece) if y else piece,(x*256,y*512))
save(plaster,"stucco")
width=512
yy,xx=np.indices((width,width))
row=yy//64;u=(xx+(row%2)*16)%32;v=yy%64
curves=np.cos((u-7)/32*2*np.pi)
value=209+18*curves-27*(v<4)-11*(u<2)-7*(v/64)+r.normal(0,2,(width,width))
save(Image.fromarray(np.clip(value,0,255).astype("uint8")),"roof")
# A newly typeset version of the legible shop name. Its present-day operation is unknown.
font=next((p for p in [Path("C:/Windows/Fonts/msyhbd.ttc"),Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc")] if p.exists()),None)
if not font:raise SystemExit("A CJK font is needed to render the store name.")
im=Image.new('RGB',(1024,182),'#973322');d=ImageDraw.Draw(im)
for y in range(182):
    d.line((0,y,1024,y),fill=(163+round(10*y/180),35+round(10*y/180),32+round(6*y/180)))
d.rectangle((8,8,1015,174),outline='#daa362',width=3)
d.text((34,89),"小严杂货店",font=ImageFont.truetype(str(font),113),fill='#edca68',anchor='lm',stroke_width=1,stroke_fill='#f9de91')
d.text((648,94),"烟酒专卖",font=ImageFont.truetype(str(font),70),fill='#ffe18d',anchor='lm')
save(im,"shop-sign")
