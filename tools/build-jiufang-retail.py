"""将金杨路实拍的对应门窗、店招和楼面做透视校正。联网重建用 --fetch。"""
import argparse
import json
import math
import os
import tempfile
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/jiufang-retail'
CACHE = Path(os.environ.get('JIUFANG_RETAIL_CACHE', Path(tempfile.gettempdir()) / 'lf-retail'))
OUT.mkdir(exist_ok=True)
CACHE.mkdir(exist_ok=True)
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'
AUTHOR = '© Grab and KartaView Contributors'
SHOP = 'https://you.ctrip.com/food/2/418801.html'
ALDI = 'https://www.aldi.cn/ourshops/physicalstore/'
MARKET = 'https://sghexport.shobserver.com/html/toutiao/2021/09/02/527309.html'
ALDI_PIC = 'https://tshta048-cms-bucket-resources-test-1314323913.cos.ap-shanghai.myqcloud.com/P63009/79c8ef92-1bd3-49fc-abf2-087a2b9459d8.jpg'
TRADE = 'https://sww.sh.gov.cn/cmsres/ae/ae6658e3f1e646d5b6b5ac8c248309cc/6c5492862a5bd2d562a54410489fd0f2.pdf#page=165'
# 角点在 1120 像素宽的归一化原片上，分别对应展开面左上、右上、右下、左下。
PATCHES = {
 'plane-leaves':('1227487909',[(42,0),(356,0),(356,245),(42,245)],(662,512)),
 'plane-bark':('1227487909',[(744,406),(766,405),(765,480),(744,480)],(129,364)),
 'small-leaves':('1227488093',[(43,330),(242,314),(238,465),(45,472)],(356,300)),
 'hedge-leaf':('1227488093',[(93,560),(284,558),(283,609),(93,611)],(600,174)),
 'brick-end':('1227488229',[(251,328),(319,345),(319,363),(251,349)],(364,128)),
 'kfc-side':('1227488261',[(58,323),(151,344),(151,414),(58,395)],(840,300)),
 'service-link':('1227488229',[(324,356),(452,357),(455,512),(323,519)],(554,665)),
 'kfc-poster':('1227488229',[(207,443),(230,442),(230,482),(207,484)],(172,276)),
 'kfc-offer':('1227488093',[(793,474),(824,473),(824,523),(792,525)],(180,290)),
 'kfc-badge':('1227488229',[(237.8,429.8),(248.9,428.8),(249.2,450),(236.1,449.5)],(80,110)),
 'kfc-sash':('1227488229',[(286,420),(309.8,417),(310,518),(286,520)],(112,380)),
 'kfc-door':('1227488093',[(653,487),(670,487),(670,522),(653,522)],(110,224)),
 'north-gable':('1227488181',[(241,45),(344,116),(348,296),(248,292)],(520,880)),
 'north-window':('1227488181',[(198,18),(247,46),(247,108),(199,86)],(192,258)),
 'north-plaster':('1227488181',[(252,97),(299,120),(299,153),(251,148)],(212,184)),
 'sidewalk':('1227488229',[(367,561),(440,559),(459,578),(345,579)],(396,304)),
 'kfc-glass':('1227488093',[(643,474),(735,473),(735,525),(642,526)],(560,304)),
 'kfc-steps':('1227488229',[(236,526),(279,524),(282,534),(236,538)],(304,70)),
 'reflection':('1227309453',[(0,105),(1119,105),(1119,511),(0,511)],(1360,428)),
 'south-upper':('1227561377',[(368,56),(781,77),(762,346),(377,346)],(1320,900)),
 'south-left':('1227561377',[(277,79),(366,77),(372,344),(283,344)],(415,1000)),
 'south-return':('1227488181',[(600,71),(648,66),(648,301),(607,305)],(266,910)),
 'nanxiang':('1227488137',[(780,377),(923,374),(924,516),(781,515)],(625,570)),
 'wonton':('1227488261',[(455,378),(530,376),(530,521),(455,520)],(320,565)),
 'realty':('1227488261',[(530,376),(680,376),(682,524),(530,523)],(620,565)),
 'computer':('1227488229',[(838,377),(930,376),(931,522),(839,521)],(355,545)),
 'games':('1227488229',[(933,375),(1025,374),(1028,512),(934,520)],(396,570)),
 'leather':('1227488365',[(659,399),(740,398),(745,521),(658,521)],(360,520)),
 'pair':('1227488365',[(743,397),(892,395),(894,520),(744,522)],(555,525)),
 # 商城旧片的拱窗四角来自720宽预览，这里转换为统一的1120宽参考系。
 'market-wall':('1227308749',[(501*1120/720,30*1120/720),(609*1120/720,27*1120/720),(613*1120/720,215*1120/720),(503*1120/720,215*1120/720)],(440,700)),
}

# 把红色门楣两端、转角、沿街铺间两侧、隔离栏和屋檐投影回原片。
# 地图标记仍使用原始经纬度，下面仅补偿随车相机位置与光学视角的拟合误差。
# 依次为相机相对原经纬度的 X/Z 偏移、相机高度、朝向、仰角、水平视场。
PHOTO_POSES = {
 '1227488093':(2.897,-4.425,2.58,115.95,.63,66.16),
 '1227488229':(2.078,-7.332,2.83,132.69,-.09,76.78),
 '1227561377':(-1.015,-3.038,2.68,136.75,-.08,74.07),
}

def download(url):
 req=urllib.request.Request(url,headers={'User-Agent':'JinyangStreetReconstruction/1.0 (public imagery)'})
 with urllib.request.urlopen(req,timeout=35) as f:return f.read()

def save_json(name,obj):
 (OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=1)+'\n',encoding='utf8')

def actual_photo(key,fetch):
 loc=CACHE/(key+'-hi.jpg')
 meta=CACHE/(key+'-meta.json')
 if not meta.exists():
  if not fetch:raise FileNotFoundError(f'{meta} 缺失，请加 --fetch')
  meta.write_bytes(download('https://api.kartaview.org/2.0/photo/'+key+'?join=sequence'))
 row=json.loads(meta.read_bytes())['result']['data']
 if not loc.exists():
  if not fetch:raise FileNotFoundError(f'{loc} 缺失，请加 --fetch')
  loc.write_bytes(download(row['imageProcUrl']))
 return ImageOps.exif_transpose(Image.open(loc)).convert('RGB'),row

def rgb_font(name,size):
 return ImageFont.truetype(str(Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'/name),size)

def signs():
 # 独立绘制照片中清晰可辨的字样，活动气球和临时宣传展架未封进门头。
 for key,w,h,text,font,size,ink in [
   ('aldi-header',1536,230,'ALDI  奥乐齐','msyhbd.ttc',151,'#f8faf9'),
   ('kfc-header',1024,230,'KFC','timesbi.ttf',190,'#fffdf4'),
   ('kfc-chinese',570,160,'肯德基','msyhbd.ttc',122,'#eeeee8'),
   ('market-name',768,245,'金杨市集','simkai.ttf',142,'#dedccf'),
   ('market-food',378,176,'美食','simkai.ttf',108,'#d9d6ca'),
   ('market-snacks',378,176,'小吃','simkai.ttf',108,'#d9d6ca'),
   ('aldi-lightbox',270,285,'ALDI','arialbd.ttf',67,'white')]:
  art=Image.new('RGBA',(w,h));d=ImageDraw.Draw(art)
  if key=='aldi-lightbox':
   d.rounded_rectangle((8,8,w-8,h-8),radius=14,fill='#082660',outline='#e6ac33',width=10);d.rounded_rectangle((19,19,w-19,h-19),radius=10,outline='#c23f27',width=7)
   for q in range(4):d.polygon([(55+q*29,140),(109+q*29,43),(129+q*29,43),(79+q*29,140)],fill='#85cce5')
   d.text((w*.5,185),text,anchor='mm',font=rgb_font(font,size),fill=ink);d.text((w*.5,237),'奥乐齐',anchor='mm',font=rgb_font('msyhbd.ttc',35),fill=ink)
  elif key=='aldi-header':
   for q in range(4):d.polygon([(15+q*22,151),(90+q*22,46),(106+q*22,46),(36+q*22,151)],fill='#b4e9ff')
   d.text((192,112),text,anchor='lm',font=rgb_font(font,size),fill=ink,stroke_width=1,stroke_fill='#e9edef')
   d.text((1315,131),'超市',anchor='mm',font=rgb_font('msyh.ttc',59),fill=ink)
  else:
   if key.startswith('market-'):d.rounded_rectangle((1,1,w-2,h-2),radius=4,fill='#352f2c',outline='#595049',width=6)
   d.text((w*.5+2,h*.49+3),text,font=rgb_font(font,size),anchor='mm',fill='#302c29')
   d.text((w*.5,h*.49),text,font=rgb_font(font,size),anchor='mm',fill=ink)
  art.save(OUT/(key+'.webp'),lossless=True,method=5)

def shop_interior():
 # 门头证实的暖光侧墙、深色吊顶、纵深通道和货架，独立绘制成窗后视差底图。
 import random
 rng=random.Random(608)
 w,h=1440,740
 img=Image.new('RGB',(w,h),'#211e1d')
 d=ImageDraw.Draw(img)
 vp=np.array([w*.53,h*.40])
 def project(x,y,depth):
  return (vp[0]+x*675/depth,vp[1]-(y-1.65)*675/depth)
 def face(points,col):d.polygon([project(*q) for q in points],fill=col)
 def beam3(a,b,color,width=1):d.line((project(*a),project(*b)),fill=color,width=width)
 def box3(x,y,z,dx,dy,dz,clr):
  x2,y2,z2=x+dx,y+dy,z+dz
  rgb=np.array(clr);mix=lambda n:tuple(map(int,np.clip(rgb*n,0,255)))
  face([(x,y,z),(x2,y,z),(x2,y2,z),(x,y2,z)],mix(.88))
  sx=x if x>0 else x2
  face([(sx,y,z),(sx,y,z2),(sx,y2,z2),(sx,y2,z)],mix(.99))
  face([(x,y2,z),(x2,y2,z),(x2,y2,z2),(x,y2,z2)],mix(1.13))
 for iz in reversed(range(2,19)):
  for ix in range(-9,9):
   c=rng.randrange(116,146);face([(ix,0,iz),(ix+1-.009,0,iz),(ix+1-.009,0,iz+1-.009),(ix,0,iz+1-.009)],(c+25,c+9,c-12))
 face([(-5,0,17),(5,0,17),(5,3.7,17),(-5,3.7,17)],'#93694b')
 for side in (-1,1):
  x=side*3.65
  face([(x,0,2),(x,0,18),(x,3.8,18),(x,3.8,2)],'#945b3c')
  for j in range(14):
   y=.19*j
   beam3((x,y,2),(x,y,18),'#a77957',2)
   for k in range(3,18):beam3((x,y,k+(j%2)*.27),(x,y+.19,k+(j%2)*.27),'#865e46',1)
 for z in [16,14,12,10,8,6,4,2.7]:
  beam3((-4,3.58,z),(4,3.58,z),'#45413c',6)
  for x in [-2.65,1.9]:beam3((x,3.49,z),(x+.67,3.49,z),'#f6cf8c',3)
 for x in [-3.5,-1.4,.8,2.96]:beam3((x,3.76,2),(x,3.76,18),'#383633',5)
 palette=[(178,49,31),(210,169,70),(171,149,94),(79,104,77),(190,184,153),(152,90,56),(46,82,83),(204,135,60)]
 for z in reversed(np.arange(3.15,13.3,.82)):
  for side in [-1,1]:
   x=-3.08 if side<0 else 2.11
   for i in range(4):
    y=.20+.49*i
    box3(x,y,z,.93,.046,.77,(102,91,73))
    for j in range(4):
     for k in range(2):
      px=x+j*.225+.045;pz=z+.06+k*.34;dy=rng.uniform(.22,.39)
      col=rng.choice(palette)
      box3(px,y+.055,pz,.164,dy,.20,col)
      beam3((px+.016,y+.122,pz-.002),(px+.146,y+.122,pz-.002),'#ddd3b8',2)
   box3(x+.02,.02,z,.045,2.06,.045,(81,73,63))
 for side in [-1,1]:
  for z in [2.8,3.55,4.4]:
   x=side*1.42
   box3(x-.19,.79,z,.39,.06,.34,(115,100,75));box3(x-.018,.03,z+.03,.04,.76,.04,(88,89,87))
 arr=np.asarray(img).astype(float)
 yy,xx=np.mgrid[:h,:w]
 shade=np.clip(1-.18*((xx-w*.5)/(w*.55))**2-.08*((yy-h*.53)/(h*.52))**2,.70,1)
 noise=np.random.default_rng(608).normal(0,2.0,(h,w,1))
 arr=arr*shade[:,:,None]+noise
 Image.fromarray(np.uint8(np.clip(arr,0,255))).save(OUT/'aldi-interior.webp',quality=92,method=6)

def main():
 args=argparse.ArgumentParser();args.add_argument('--fetch',action='store_true');opts=args.parse_args()
 images={};records={};assets=[]
 for name,(key,corners,size) in PATCHES.items():
  if key not in records:images[key],records[key]=actual_photo(key,opts.fetch)
  im=images[key]
  original=np.float32(corners)*(im.width/1120)
  dest=np.float32([(0,0),(size[0]-1,0),(size[0]-1,size[1]-1),(0,size[1]-1)])
  tile=Image.fromarray(cv2.warpPerspective(np.asarray(im),cv2.getPerspectiveTransform(original,dest),size,flags=cv2.INTER_CUBIC))
  if name=='kfc-badge':
   # 只保留实拍圆牌，正面红牌上的头像使用同店小圆牌中可辨的本体。
   rgba=tile.convert('RGBA');alpha=Image.new('L',tile.size)
   ImageDraw.Draw(alpha).ellipse((0,5,tile.width-1,tile.height-4),fill=255);rgba.putalpha(alpha);tile=rgba
  elif name in ('plane-leaves','small-leaves'):
   rgb=np.asarray(tile).astype(float);hh,ww=rgb.shape[:2];yy,xx=np.mgrid[:hh,:ww]
   cx,cy=ww*.50,hh*.49;nx=(xx-cx)/(ww*.50);ny=(yy-cy)/(hh*.515)
   radius=np.sqrt(nx**2+ny**2);angle=np.arctan2(ny,nx)
   edge=1+.055*np.sin(5*angle)+.044*np.cos(9*angle)+.031*np.sin(17*angle)
   green=rgb[:,:,1]-rgb[:,:,0];blue=rgb[:,:,1]-rgb[:,:,2]
   foliage=np.clip((green+2)/11,0,1)*np.clip((blue-3)/18,0,1)
   alpha=np.clip((edge-radius)*5.1,0,1)*foliage
   rgb=np.clip((rgb-8)*1.06+4,0,255)
   tile=Image.fromarray(rgb.astype('uint8')).convert('RGBA');tile.putalpha(Image.fromarray(np.uint8(255*alpha)))
  elif name=='sidewalk':
   # 摄影斜视会把大尺度阴影挤进纹理，只保留本址路砖的细粒，另按街沿排砖。
   grain=np.array(tile.convert('L')).astype('float32')
   grain-=cv2.GaussianBlur(grain,(0,0),5.5)
   grain=np.clip(grain,-10,10)*.73
   grain=cv2.resize(grain,(768,768),interpolation=cv2.INTER_CUBIC)
   yy,xx=np.mgrid[:768,:768];by=yy//64;ux=(xx+by%2*64)%128;uy=yy%64
   noise=np.random.default_rng(524).normal(0,1.4,(768,768))
   per=np.random.default_rng(608).uniform(-6,6,(12,6))[by,((xx+by%2*64)//128)%6]
   joint=np.minimum.reduce((ux,127-ux,uy,63-uy))
   depth=np.where(joint==0,-18,np.where(joint==1,-8,np.where(joint==2,3,0)))
   value=np.clip(148+grain+noise+per+depth,0,255)
   tile=Image.fromarray(np.uint8(np.stack((value+1,value,value-3),axis=-1)))
  elif name=='reflection':
   tile=ImageOps.mirror(tile).filter(ImageFilter.GaussianBlur(2.5))
  tile.save(OUT/(name+'.webp'),quality=94,method=6)
  assets.append({'file':name+'.webp','photoId':key,'cornersAtWidth1120':corners})
 signs()
 shop_interior()
 records_out=[]; points=[]
 names={'1227488229':('jiufang-kfc-photo','肯德基金杨店 · 砖柱转角'),'1227488093':('jiufang-kfc-front','肯德基金杨店 · 金杨路正面'),'1227561377':('jiufang-retail-photo','金杨路底商与住宅 · 南翔小笼至中原地产')}
 for key,r in records.items():
  src=dict(id=key,source='https://kartaview.org/details/'+r['sequenceId']+'/'+r['sequenceIndex'],original=r['imageProcUrl'],date=r['shotDate'][:10],author=AUTHOR,license='CC BY-SA 4.0',licenseUrl=LICENSE)
  records_out.append(src)
  if key in names:
   card,title=names[key];im=images[key].copy();im.thumbnail((1920,1440),Image.Resampling.LANCZOS);im.save(OUT/(card+'.webp'),quality=89,method=6)
   lon,lat=float(r['lng']),float(r['lat'])
   x=(lon-121.498)*111320*math.cos(math.radians(31.2405));z=(31.2405-lat)*110540
   dx,dz,eye,heading,pitch,hfov=PHOTO_POSES[key]
   pose={'x':round(x+dx,3),'z':round(z+dz,3),'level':0,'eyeY':eye,'headingDegrees':heading,'pitchDegrees':pitch,'hfovDegrees':hfov}
   points.append({**src,'id':card,'kind':'photo','name':title,'title':title,'url':'/data/jiufang-retail/'+card+'.webp','width':im.width,'height':im.height,'lon':lon,'lat':lat,'x':round(x,3),'z':round(z,3),'headingDegrees':pose['headingDegrees'],'comparison':pose,'sequence':int(r['sequenceId']),'sequenceIndex':int(r['sequenceIndex']),'caption':'原片保留拍摄年的树木、招牌与道路。地面机位按实拍视线估配。'})
 save_json('sources.json',{'photos':records_out,'textures':assets,'online':{'kfcAddress':TRADE,'kfcCustomerPhotos':SHOP,'mallAldi':ALDI,'mallAldiPhoto':ALDI_PIC,'market':MARKET},'notes':'金杨路实拍与门牌匹配，非原图的门头与遮挡处模型均为估配。'})
 save_json('views.json',{'headingUnit':'degrees','points':points})
 print(len(assets),'处实拍透视提取，',len(records_out),'帧，',len(points),'个对照机位')

if __name__=='__main__':
 main()
