"""金杨树冠顶纹采用现有上海正射影像，叶缘取自项目已署名的浦东铁冬青照片。"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT=Path(__file__).resolve().parents[1]/'public/data'
OUT=ROOT/'jinyang'
AERIAL=ROOT/'aerial-ground'
index=json.loads((AERIAL/'index.json').read_bytes())
trees=json.loads((OUT/'canopy.json').read_bytes())['trees']
SLOT,COLS=32,64
samples={}
for tile in index['tiles']:
    x,z,e,s=tile['bounds']
    if tile['level']==18 and e>6500 and x<8700:
        samples[(round(x/(e-x)),round(z/(s-z)))]=(tile['bounds'],np.asarray(Image.open(AERIAL/tile['file']).convert('RGB')))
width,depth=tuple(u*index['pixels'] for u in index['levels']['18'])
axis=np.linspace(-.5,.5,SLOT-4,dtype=np.float32)
vx,vz=np.meshgrid(axis,axis)
center=vx*vx+vz*vz<.22
fallback=np.asarray(Image.open(ROOT/'city-models/pudong-ilex.webp').convert('RGB').crop((230,175,450,395)).resize((SLOT-4,SLOT-4)),dtype='float32')

def capture(x,z,w):
    key=(int(x//width),int(z//depth))
    if key not in samples:return None
    (a,b,e,s),img=samples[key]
    # 在含两像素重叠边缘的原生图块上取样，金杨中心区的地面采样率约 0.5 至 0.6 米。
    u=np.clip(np.rint(index['border']+(x+vx*w-a)/(e-a)*index['pixels']).astype(int),0,img.shape[1]-1)
    v=np.clip(np.rint(index['border']+(z+vz*w-b)/(s-b)*index['pixels']).astype(int),0,img.shape[0]-1)
    rgb=img[v,u].astype('float32')
    r,g,b=rgb.transpose(2,0,1)
    ok=(g>r+3)&(g>b+5)&(g>32)&(g<185)&(r>16)&(g<r*2.0+8)
    return rgb,ok,float(np.mean(ok[center]))

def fill(rgb,ok):
    # 遮挡处只借用本树纹理内相邻的植被像素。挡住枝叶的墙面、道路和车身颜色予以排除。
    rgb=rgb.copy()
    for _ in range(SLOT):
        if ok.all():break
        edge=np.pad(ok.astype(np.float32),1)
        pixels=np.pad(rgb*ok[...,None],((1,1),(1,1),(0,0)),mode='constant')
        weights=np.zeros_like(ok,dtype='float32');total=np.zeros_like(rgb)
        for a,b in [(0,1),(2,1),(1,0),(1,2),(0,0),(2,2),(0,2),(2,0)]:
            weights+=edge[a:a+ok.shape[0],b:b+ok.shape[1]]
            total+=pixels[a:a+ok.shape[0],b:b+ok.shape[1]]
        new=(~ok)&(weights>0)
        rgb[new]=total[new]/weights[new,None]
        ok=ok|new
    return rgb

atlas=Image.new('RGB',(SLOT*COLS,SLOT*((len(trees)+COLS-1)//COLS)))
direct=local=other=0
for i,(x,z,h,w) in enumerate(trees):
    base=capture(x,z,w)
    if base and base[2]>=.42: direct+=1
    else:
        best=base
        for dx,dz in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)]:
            sample=capture(x+dx*w*.35,z+dz*w*.35,w)
            if sample and (not best or sample[2]>best[2]):best=sample
        base=best
        if base and base[2]>=.16:local+=1
        else:other+=1;base=None
    rgb=fill(base[0],base[1]) if base else np.clip((fallback-fallback.mean(axis=(0,1)))*.40+[72,89,56],0,255)
    # 2026 年正射已经保留日照与树冠阴影；不再乘一遍漫反射光照。
    tile=np.pad(np.uint8(np.clip(rgb,0,255)),((2,2),(2,2),(0,0)),mode='edge')
    atlas.paste(Image.fromarray(tile),(i%COLS*SLOT,i//COLS*SLOT))
atlas.save(OUT/'canopy-tops.webp',quality=90,method=5)

source=Image.open(ROOT/'city-models/pudong-ilex.webp').convert('RGBA')
rgba=np.asarray(source).copy(); rgb=rgba[:,:,:3].astype(float)
luma=rgb@np.array([.24,.63,.13])
# 原始铁冬青照片的中位亮度只有 32，阴影里拍下的树冠需与街面日照和头顶影像匹配。
lit=np.clip((luma-29)*1.31,-33,117)
hue=np.clip(rgb-rgb.mean(axis=2,keepdims=True),-20,30)*.35
rgba[:,:,:3]=np.uint8(np.clip(np.array([69,90,54])+lit[:,:,None]+hue,0,255))
# 去除原树照片下沿被画框裁切的直线，断面过渡留实际叶簇。
v,u=np.mgrid[0:1:complex(source.height),-1:1:complex(source.width)]
bottom=np.clip((1-v-.045-.047*np.cos(u*7+1)+(luma-38)*.0005)/.085,0,1)
rgba[:,:,3]=np.uint8(rgba[:,:,3]*bottom)
Image.fromarray(rgba).save(OUT/'canopy-foliage.webp',quality=92,method=5)
detail=ImageOps.grayscale(source.crop((232,130,488,386)))
grey=np.asarray(detail,dtype=float)
filtered=np.asarray(detail.filter(ImageFilter.GaussianBlur(4.0)),dtype=float)
detail=Image.fromarray(np.uint8(np.clip(128+(grey-filtered)*1.6,5,250)))
detail.save(OUT/'canopy-leaf-detail.webp',quality=91,method=5)
print('树冠本址、近旁、摄影补色',direct,local,other)
