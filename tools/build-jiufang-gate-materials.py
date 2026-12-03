"""自绘757弄的材质样片。仅看实物相册核对文字与颜色，不采集原照片的像素。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/raw/jiufang-gate-materials'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(757)
size = 512

def rock(name, base, roughness):
    shape = (size, size)
    fine = rng.normal(0, roughness, shape)
    grains = rng.random(shape)
    fine += np.where(grains < .12, -23, np.where(grains > .86, 17, 0))
    specks = Image.fromarray(rng.integers(0, 255, (110, 110), dtype=np.uint8))
    fine += (np.asarray(specks.resize(shape, Image.Resampling.BICUBIC)).astype(float)-128)*.16
    pixels = np.clip(np.array(base) + fine[:,:,None], 0, 255).astype('uint8')
    Image.fromarray(pixels).save(OUT / (name+'.jpg'), quality=91)

rock('granite', [151,150,145], 13)
rock('booth-stone', [172,170,166], 7)
rock('footway', [166,160,149], 7)
rock('asphalt', [108,104,98], 12)
rock('kerb', [187,176,156], 9)

fontdir = Path('C:/Windows/Fonts')
def font(size, bold=False):
    return ImageFont.truetype(str(fontdir / ('msyhbd.ttc' if bold else 'msyh.ttc')), size)

def caption(draw, center, text, points, color, bold=False):
    draw.text(center, text, fill=color, font=font(points, bold), anchor='mm')

def save(name, im):
    im.convert('RGB').save(OUT / (name+'.png'))

im = Image.new('RGB',(1536,210),'#dfdfd8')
d = ImageDraw.Draw(im)
for i in range(4):
    d.rectangle((384*i+2,3,384*i+381,206),outline='#929794',width=4)
for i,text in enumerate(['3 号—95 号','757 弄','785 弄','1 号—70 号']):
    caption(d,(384*i+190,63 if i in (0,3) else 100),text,55 if i in (0,3) else 68,'#262b2b',i in (1,2))
for i,direction in [(0,-1),(3,1)]:
    x=i*384+190
    line=[(x-100*direction,139),(x+48*direction,139),(x+48*direction,122),(x+100*direction,150),(x+48*direction,178),(x+48*direction,161),(x-100*direction,161),(x-100*direction,139)]
    d.line(line,fill='#626768',width=3)
save('address',im)

im=Image.new('RGB',(384,600),'#62bcc2')
d=ImageDraw.Draw(im)
for y in range(600):
    d.line((0,y,384,y),fill=(47+int(26*y/600),160+int(27*y/600),173+int(19*y/600)))
d.rounded_rectangle((20,46,364,270),radius=40,fill='#287f8a')
caption(d,(192,116),'预 防',76,'#efe9c7',True)
caption(d,(192,209),'电信诈骗',67,'#f1f1df',True)
for y,text in [(355,'不轻信 · 不透露'),(408,'不转账')]:
    caption(d,(192,y),text,28,'#235f69',True)
for x in [75,154,233]:
    d.rounded_rectangle((x,481,x+58,532),radius=7,fill='#37818c')
save('notice',im)
im=Image.new('RGB',(320,320),'#aa3b33');d=ImageDraw.Draw(im)
d.ellipse((9,9,311,311),outline='#efe2ce',width=4)
for y,t in [(83,'友情提示'),(159,'共享单车禁止'),(222,'进入本小区')]:
    caption(d,(160,y),t,42 if y==83 else 39,'#fbf2df',True)
save('bicycles',im)
im=Image.new('RGB',(320,424),'#e2e1d8');d=ImageDraw.Draw(im)
d.rectangle((5,6,315,48),fill='#273e61')
caption(d,(160,26),'小区车辆出入须知',24,'#fffaf5',True)
for y in range(90,359,28):
    for x in range(31,277,9):
        if rng.random()>.10:
            d.rectangle((x,y,x+int(rng.integers(3,8)),y+4),fill='#777b77')
d.rectangle((7,382,313,419),fill='#394d71')
save('parking-notice',im)
