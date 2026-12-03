"""从已核对的金杨现场照片还原交通牌与材质，重建游戏内对照图与逐帧署名。
仅需 Python、Pillow、OpenCV、NumPy。JIUFANG_ROAD_CACHE 可指定高清原片缓存。
"""
import json
import math
import os
import tempfile
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/jiufang-roadfix'
CACHE = Path(os.environ.get('JIUFANG_ROAD_CACHE', Path(tempfile.gettempdir()) / 'roadfix'))
EAST = 111320 * math.cos(math.radians(31.2405))
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'

# 以 1250 像素宽的照片记录四角；每个牌面都有独立实物来源。
def rect(l, t, r, b):
    return [(l, t), (r, t), (r, b), (l, b)]

PATCHES = {
    'monitor-mall': ('1227614037', [(1128,442),(1168,442),(1168,494),(1128,494)]),
    'motor': ('1227559869', rect(373.4,532.2,393.7,552.5)),
    'cycle': ('1227559869', rect(373.5,552.2,393.6,572.5)),
    'name-jinyang': ('1227614237', rect(699.0,460,732.3,474.1)),
    'name-zaozhuang': ('1227614037', rect(603.1,486.0,631.0,496.4)),
    'jinkou-roadname': ('1227616821', rect(115.0,480.8,165.9,497.6)),
    'monitor-jinkou': ('1227616821', [(875.1,419),(914.8,418.5),(914.8,481.4),(875,481.5)]),
    'exception': ('1227616821', rect(875,482,914.6,496.5)),
    'toilet': ('1227616821', rect(812.4,401.7,857.8,421.0)),
    'bin': ('1227616689', [(681,650),(781,655),(780,724),(680,714)]),
    'poster': ('1227616689',[(696,512),(798,512),(796,601),(696,598)]),
    'paint': ('1227613885',[(130,887),(262,900),(219,912),(100,900)]),
    'asphalt': ('1227309145',rect(505,790,745,924)),
    'wall': ('1227616689', rect(383,511,414,538)),
    'pavers': ('1227616953', [(237,727),(329,706),(358,729),(262,751)]),
    'mall-pavers': ('1227613885', [(1040,608),(1122,615),(1093,630),(1004,620)]),
    'brick': ('1227617109',[(121,586),(162,583),(164,631),(122,632)]),
    'plane-foliage': ('1227613885',rect(571,14,847,220)),
    'park-hedge': ('1227617109',[(257,647),(378,646),(380,698),(253,701)]),
    'playset': ('1227617109',rect(551,403,839,565)),
}
# 原始 GPS 单独保留；机位对准路口，位置、镜头和角度为近似。
VIEWS = [
    ('mall-crossing','1227614037','第一商城路口 · 红绿灯与违停提示',7478.57,-1304.81,9.3,2.09,64.8,1.72),
    ('mall-signals','1227613885','第一商城人行口 · 斑马线与行人灯',7486.09,-1304.66,32,1.63,64.8,1.70),
    ('zaozhuang-rail','1227559869','枣庄路 · 白色拱形分隔栏与分流牌',7467.03,-1310.55,139.2,1.5,65.1,1.72),
    ('jinkou','1227616821','金杨路金口路 · 横道与公厕指向',7278.99,-1062.84,331.9,2.62,64.8,1.70),
    ('park','1227617109','金杨花园 · 人行道内侧绿栏杆',7232.10,-1046.65,346,1.0,65,1.72),
]
def download(url, path):
    if not path.exists():
        request = urllib.request.Request(url, headers={'User-Agent':'ShanghaiCityWalk/1.0 real street reference'})
        with urllib.request.urlopen(request, timeout=45) as response:
            path.write_bytes(response.read())
    return path

def source(pid):
    meta = download('https://api.kartaview.org/2.0/photo/'+pid+'?join=sequence', CACHE/(pid+'.json'))
    row = json.loads(meta.read_bytes())['result']['data']
    path = download(row['imageProcUrl'], CACHE/(pid+'.jpg'))
    return row,path

def write(name, obj):
    (OUT/name).write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding='utf8')

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    CACHE.mkdir(parents=True,exist_ok=True)
    ids = sorted({key for key,quad in PATCHES.values()} | {v[1] for v in VIEWS} |
                 {'1227309061','1227309105','1227309197','1227559341','1227616953','1227311081'})
    frames = {}
    for pid in ids:
        row,path = source(pid)
        frames[pid] = dict(author='© Grab and KartaView Contributors · 供稿账户 '+str(row['sequence']['userId']),
            id=pid,sequence=str(row['sequenceId']),frame=int(row['sequenceIndex']),date=row['shotDate'][:10],
            source='https://kartaview.org/details/'+str(row['sequenceId'])+'/'+str(row['sequenceIndex']),
            original=row['imageProcUrl'],gps=[float(row['lng']),float(row['lat'])],
            license='CC BY-SA 4.0',licenseUrl=LICENSE)
    for name,(pid,box) in PATCHES.items():
        im = Image.open(CACHE/(pid+'.jpg')).convert('RGB')
        quad = np.float32(box)*(im.width/1250)
        width = max(8, round((np.linalg.norm(quad[1]-quad[0])+np.linalg.norm(quad[2]-quad[3]))/2))
        height = max(8, round((np.linalg.norm(quad[3]-quad[0])+np.linalg.norm(quad[2]-quad[1]))/2))
        dst = np.float32(rect(0,0,width-1,height-1))
        patch = Image.fromarray(cv2.warpPerspective(np.array(im),cv2.getPerspectiveTransform(quad,dst),
                                                    (width,height),flags=cv2.INTER_CUBIC))
        if name in ('motor','cycle'):
            alpha = Image.new('L',patch.size);ImageDraw.Draw(alpha).ellipse((1,1,width-2,height-2),fill=255)
            patch.putalpha(alpha)
        if name=='playset':
            rgb=np.array(patch);hsv=cv2.cvtColor(rgb,cv2.COLOR_RGB2HSV)
            hue,sat,val=hsv[:,:,0],hsv[:,:,1],hsv[:,:,2]
            # 仅分出游具本身的红蓝黄塑料和漆面；树木、行人及拍摄背景不投影到模型。
            chosen=((hue<24)|(hue>155)|((hue>96)&(hue<151))) & (sat>56) & (val>63)
            mask=Image.fromarray(np.uint8(chosen)*255)
            patch.putalpha(mask)
        if name=='plane-foliage':
            rgb=np.array(patch).astype(float);h,w=rgb.shape[:2]
            y,x=np.mgrid[-1:1:complex(h),-1:1:complex(w)]
            green=np.clip((rgb[:,:,1]-rgb[:,:,2]-4)/12,0,1)*np.clip((rgb[:,:,1]-rgb[:,:,0]+4)/12,0,1)
            # 只保留树叶。排除树后色相偏青的亮色招牌，并在叶簇边缘留下自然缝隙。
            green*=np.clip((1.48*rgb[:,:,0]+11-rgb[:,:,1])/15,0,1)
            rng=np.random.default_rng(9207)
            detail=cv2.resize(rng.uniform(-1,1,(44,58)).astype('float32'),(w,h),interpolation=cv2.INTER_CUBIC)
            broad=cv2.resize(rng.uniform(-1,1,(9,11)).astype('float32'),(w,h),interpolation=cv2.INTER_CUBIC)
            edge=1.0-x*x-y*y-.22*np.sin(5*np.arctan2(y,x))-.19*broad
            taper=np.clip((edge-.27+detail*.35)*3,0,1)*np.clip((1-x*x-y*y)*6,0,1)
            patch.putalpha(Image.fromarray(np.uint8(255*green*taper)))
        if name in ('pavers','mall-pavers'):
            a=np.array(patch).astype(float);rec=a.mean(axis=(0,1))
            patch=Image.fromarray(np.uint8(np.clip((a-rec)*.84+np.minimum(rec+4,171),0,255)))
        if name=='paint':
            a=np.array(patch).astype(float)
            # 白色漆面脱粒取自真实标线，限幅避免把透视处压暗的沥青压进每一道斑马线。
            patch=Image.fromarray(np.uint8(np.clip(230+(a-a.mean(axis=(0,1)))*.62,180,250)))
        if name=='asphalt':
            a=np.array(patch).astype(float)
            # 消除近处的镜头暗角，保留拍摄地沥青的细颗粒，并匹配相接的旧路面曝光。
            fine=a-cv2.GaussianBlur(a,(0,0),13)
            patch=Image.fromarray(np.uint8(np.clip(fine*.39+[109,111,111],79,142)))
        patch.save(OUT/(name+'.webp'),quality=94,method=6)
    points=[]
    for key,pid,title,x,z,head,pitch,hfov,eye in VIEWS:
        ref=frames[pid];img=Image.open(CACHE/(pid+'.jpg')).convert('RGB');img.thumbnail((2048,1600))
        name='jiufang-roadfix-'+key;img.save(OUT/(key+'.webp'),quality=91,method=6)
        points.append(dict(id=name,name=title,kind='photo',date=ref['date'],width=img.width,height=img.height,
            x=x,z=z,lon=121.498+x/EAST,lat=31.2405-z/110540,originalGps=ref['gps'],
            url='/data/jiufang-roadfix/'+key+'.webp',source=ref['source'],original=ref['original'],author=ref['author'],
            license=ref['license'],licenseUrl=LICENSE,headingDegrees=head,
            comparison=dict(x=x,z=z,eyeY=eye,level=0,headingDegrees=head,pitchDegrees=pitch,hfovDegrees=hfov),
            caption=title+'。2019 年街面定向实拍；机位及立杆位置依据道路和画面估计。'))
    write('views.json',dict(points=points))
    write('sources.json',dict(photos=frames,materials={k:dict(photo=v[0],corners1250=v[1]) for k,v in PATCHES.items()}))

if __name__=='__main__':
    main()
