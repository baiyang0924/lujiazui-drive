"""检查正射影像之间的配准和学校跑道，在指定路径输出带十字的核查图（可选）。"""
import argparse
import json
import math
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

root=Path(__file__).resolve().parents[1]/'public/data/aerial-ground'
meta=json.loads((root/'index.json').read_bytes())
east=111320*math.cos(math.radians(31.2405))
checks=[(7376.6,-1477.4,'School track'),(7474.33,-1312.80,'Jinyang / Zaozhuang'),
        (7277.88,-1061.50,'Jinyang / Jinkou'),(7495.48,-2000.63,'Zhangyang / Jinqiao')]
def window(cx,cz,level,span=135,px=450):
    image=Image.new('RGB',(px,px))
    def xy(x,z):
        return round((x-cx+span/2)*px/span),round((z-cz+span/2)*px/span)
    for tile in meta['tiles']:
        if tile['level']!=level:continue
        x,z,e,s=tile['bounds']
        a,b=xy(x,z);c,d=xy(e,s)
        if c<0 or d<0 or a>=px or b>=px:continue
        with Image.open(root/tile['file']) as src:
            gutter=meta['border'];last=gutter+meta['pixels']
            tex=src.crop((gutter,gutter,last,last)).resize((c-a,d-b),Image.Resampling.BICUBIC)
            image.paste(tex,(a,b))
    return image

def track_fit(pic):
    arr=cv2.cvtColor(np.asarray(pic),cv2.COLOR_RGB2LAB).astype('float32')
    red=cv2.GaussianBlur(arr[:,:,1],(5,5),0)-128
    angles=np.linspace(-np.pi/2,np.pi/2,40)
    unit=np.linspace(-1,1,42)
    def sample(cx,cz,theta,straight,r):
        us=np.r_[straight+r*np.cos(angles),-straight-r*np.cos(angles),straight*unit,straight*unit]
        vs=np.r_[r*np.sin(angles),r*np.sin(angles),np.ones_like(unit)*r,-np.ones_like(unit)*r]
        a=math.radians(theta)
        xs=np.rint(225+(cx+us*math.cos(a)-vs*math.sin(a))/.3).astype(int)
        ys=np.rint(225+(cz+us*math.sin(a)+vs*math.cos(a))/.3).astype(int)
        return red[ys,xs]
    def score(v):
        *pos,r=v
        mid=np.minimum(21,np.maximum(0,sample(*pos,r)))
        border=.5*(np.maximum(0,sample(*pos,r+3.7))+np.maximum(0,sample(*pos,r-3.7)))
        return np.mean(mid-np.minimum(21,border)*.57)
    fit=[0,0,37,23.2,20.2]
    for step in [1.5,1,.5,.25]:
        for _ in range(4):
            for axis in [0,1,2,3,4]:
                options=[]
                for delta in [-2,-1,0,1,2]:
                    v=fit.copy();v[axis]+=delta*step;options.append((score(v),v))
                fit=max(options,key=lambda p:p[0])[1]
    return fit

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--image',type=Path);args=parser.parse_args()
    proof=Image.new('RGB',(900,900))
    for i,(cx,cz,name) in enumerate(checks):
        pic=window(cx,cz,18)
        low=window(cx,cz,16)
        # 两次独立导出的一粗一细图像，在相同世界坐标应能相关匹配。
        def gray(im):return cv2.GaussianBlur(cv2.cvtColor(np.asarray(im),cv2.COLOR_RGB2GRAY),(29,29),5.)
        response=cv2.matchTemplate(gray(pic),gray(low)[40:-40,40:-40],cv2.TM_CCOEFF_NORMED)
        _,corr,_,loc=cv2.minMaxLoc(response);delta=np.array(loc)-40
        assert corr>.85 and np.linalg.norm(delta)*.3<3.5,(name,corr,delta)
        print(name, 'level 16/18 relative offset (m)',np.round(delta*.3,2),'correlation',round(corr,3))
        if i==0:
            f=track_fit(pic)
            print('School track fit, world X/Z, degrees, half-straight, centreline radius:',[round(a,2) for a in [cx+f[0],cz+f[1],*f[2:]]])
        draw=ImageDraw.Draw(pic);draw.text((9,10),name,fill='white',stroke_width=2,stroke_fill='black')
        for x,z in [(0,1),(1,0)]:
            for sign in [-1,1]:
                draw.line([(225+sign*x*6,225+sign*z*6),(225+sign*x*17,225+sign*z*17)],fill=(0,255,255),width=2)
        proof.paste(pic,(450*(i%2),450*(i//2)))
    if args.image:proof.save(args.image,quality=92)
