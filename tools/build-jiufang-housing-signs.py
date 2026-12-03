"""重绘九街坊两个住宅入口旁可以从发布方照片中辨认的商招，商业原图仅供线上核对。"""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'public/data/jiufang-facades'
fontdir = Path('C:/Windows/Fonts')
faces = [('梦珍', '形象设计', '#252728', '#eee9de'), ('', '', '#959a99', '#fff'),
         ('东方眼镜公司', '', '#a62e21', '#ffe5c3'), ('', '', '#525047', '#fff'),
         ('养和堂', '', '#9a3022', '#f8eada')]
im = Image.new('RGB', (1024, 320 * len(faces)))
pen = ImageDraw.Draw(im)
for i, (name, small, background, ink) in enumerate(faces):
    y = i * 160
    pen.rectangle((0, y, 1023, y+159), fill=background)
    pen.line((0,y+2,1023,y+2),fill='#9d9d92',width=2)
    pen.line((0,y+158,1023,y+158),fill='#514e45',width=4)
    if name:
        font = ImageFont.truetype(str(fontdir / 'simkai.ttf'), 109)
        cx = 330 if small else 512
        pen.text((cx+3,y+84),name,font=font,anchor='mm',fill='#3f3630',stroke_width=1)
        pen.text((cx,y+80),name,font=font,anchor='mm',fill=ink,stroke_width=1)
        if small:
            textfont=ImageFont.truetype(str(fontdir / 'msyh.ttc'),56)
            pen.text((683,y+87),small,font=textfont,anchor='mm',fill=ink)
# The lower five cells depict the visible layout behind the glass. Shelf stock and
# reflections are illustrative. No manufacturer's or publisher's photo pixels are used.
colors=['#858774','#b6a38a','#8d9b8d','#a88b75','#c0ad87','#7c8275','#afb6a1']
for i in range(5):
    y=(i+5)*160
    brush=Random(685+i*37)
    lit=i in (1,2,4)
    base=(53,58,48) if lit else (52,59,57)
    for h in range(160):
        f=(1-h/170)*11
        pen.line((0,y+h,1023,y+h), fill=tuple(int(v+f) for v in base))
    for bay in range(5):
        x=bay*207
        pen.rectangle((x+7,y+8,x+185,y+15), fill='#a59e86' if lit else '#737e75')
        if i==0:
            pen.rectangle((x+20,y+32,x+90,y+106),fill='#959f99',outline='#b9b7a5',width=3)
            pen.rectangle((x+23,y+76,x+87,y+106),fill='#748078')
            pen.rectangle((x+109,y+86,x+154,y+120),fill='#535650')
            pen.rectangle((x+104,y+119,x+160,y+127),fill='#383c39')
        elif lit:
            for level in [42,68,94,119]:
                for k in range(14):
                    px=x+12+k*12+brush.randint(0,2)
                    h=brush.randint(5,14)
                    pen.rectangle((px,y+level-h,px+brush.randint(3,9),y+level),fill=brush.choice(colors))
                pen.line((x+9,y+level+1,x+185,y+level+1),fill='#878779',width=2)
        else:
            pen.rectangle((x+20,y+36,x+159,y+120),fill='#666d63',outline='#818578',width=2)
        if i in (0,1):
            pen.rectangle((x+118,y+74,x+166,y+85),fill='#ad704a' if i==0 else '#a05b49')
            for k in range(7):pen.line((x+122+k*6,y+77,x+125+k*6,y+79),fill='#d3bda2',width=1)
    # Glazing mixes an uneven veil of warm sky and tree reflections over the view in.
    pane=Image.new('RGBA',(1024,160));g=ImageDraw.Draw(pane)
    for _ in range(1050):
        x=brush.randrange(1024);v=brush.randrange(150);r=brush.randrange(1,7)
        if v<35 or (x+v)%183<50:
            g.ellipse((x,v,x+r,v+r),fill=(93,111,95,brush.randrange(8,35)))
    im.paste(pane,(0,y),pane)
im.save(out / 'housing-shop-signs.webp',quality=94,method=6)
