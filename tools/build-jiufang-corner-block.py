"""从两次独立街拍提取金杨路、枣庄路转角同一幢楼的可见构件。"""
import json
import runpy
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

BASE = Path(__file__).resolve().parents[1]
COMMON = runpy.run_path(str(BASE / 'tools/build-jiufang-roadfix.py'))
OUT = BASE / 'public/data/jiufang-corner'
rect = COMMON['rect']
august = '1227614037'
july = '1227309105'

# 1250 像素宽参考系，点序为左上、右上、右下、左下。
# 仅截取连续的实物表面。外墙前的树、电线、天空均不进入窗墙贴图。
PANELS = {
    'stucco': (august, [(146,261),(184,249),(184,294),(146,304)]),
    'cream-joint': (august, [(317.5,266),(342,257.6),(342,304),(317.5,305)]),
    'blue-enclosure': (august, [(266.8,266.7),(304.9,275.5),(304.7,310.2),(266.8,302.6)]),
    'blue-enclosure-lower': (august, [(266.8,312.3),(304.6,318.0),(304.8,353.6),(267.0,348.3)]),
    'room-window': (august, [(212.4,263.4),(243.1,270.3),(242.9,292.5),(212.2,285.6)]),
    'room-window-july': (july, [(570.4,244.4),(591.9,250.4),(592.2,270.5),(570.2,265.0)]),
    'condenser': (august, [(245.6,280.6),(255.7,283.0),(255.3,294.9),(245.6,292.2)]),
    'pink-coping': (august, [(267.7,250.4),(300.8,259.3),(300.5,267.7),(267.5,259.5)]),
    'shop-slats': (july, [(739.5,419),(755.1,418.8),(755.1,444.3),(739.5,443.8)]),
    'shop-blue-tile': (august, rect(212.8,493.2,240.5,517.4)),
    'shop-window': (july, rect(667.0,451.8,706.9,472.5)),
    'shop-window-august': (august, rect(254.2,492.6,287.5,518.5)),
    'shop-hla': ('1227309145', rect(1131.6,414.5,1179.6,435.8)),
    'shop-hailan': (july, rect(657,415.3,729.5,439.4)),
    'shop-red': (july, rect(854.9,417.5,894.5,442)),
    'shop-red-side': (july, rect(870.6,438.0,886.6,447.5)),
    'corner-foliage': (august, rect(510,298,654,430)),
}

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    COMMON['CACHE'].mkdir(parents=True, exist_ok=True)
    frames = {}
    for pid in sorted({v[0] for v in PANELS.values()}):
        row, path = COMMON['source'](pid)
        url = f"https://kartaview.org/details/{row['sequenceId']}/{row['sequenceIndex']}"
        frames[pid] = dict(source=url, original=row['imageProcUrl'], date=row['shotDate'][:10],
                           author='© Grab and KartaView Contributors · 供稿账户 '+str(row['sequence']['userId']),
                           gps=[float(row['lng']),float(row['lat'])])
    assets = {}
    for key, (pid, points) in PANELS.items():
        im = Image.open(COMMON['CACHE'] / (pid+'.jpg')).convert('RGB')
        corners = np.float32(points)*(im.width/1250)
        w = round(np.linalg.norm(corners[1]-corners[0]))
        h = round(np.linalg.norm(corners[3]-corners[0]))
        matrix = cv2.getPerspectiveTransform(corners,np.float32(rect(0,0,w-1,h-1)))
        rgb = cv2.warpPerspective(np.array(im),matrix,(w,h),flags=cv2.INTER_CUBIC)
        patch = Image.fromarray(rgb)
        if key in ('shop-hla','shop-hailan'):
            # 金色立体字周围的百叶、树和空隙保留透明，底层为单独取样的实际百叶板。
            r,g,b = rgb.astype(float).transpose(2,0,1)
            alpha = np.clip((r-g-3)/8,0,1)*np.clip((r-b-22)/16,0,1)*np.clip((g-b-11)/13,0,1)
            patch.putalpha(Image.fromarray(np.uint8(alpha*255)))
        elif key=='corner-foliage':
            # 转角树冠本身的叶色、树梢缝隙和阴影。剔除树后露出的白墙、蓝天和蓝色窗下板。
            r,g,b = rgb.astype(float).transpose(2,0,1)
            green=np.clip((g-b-4)/12,0,1)*np.clip((g-r+4)/9,0,1)
            h,w=green.shape
            y,x=np.mgrid[-1:1:complex(h),-1:1:complex(w)]
            texture=cv2.resize(np.random.default_rng(4037).uniform(-1,1,(21,23)).astype('float32'),(w,h),interpolation=cv2.INTER_CUBIC)
            edge=np.clip((.98-x*x-y*y+.12*np.cos(7*np.arctan2(y,x))+.17*texture)*7,0,1)
            patch.putalpha(Image.fromarray(np.uint8(255*green*edge)))
        elif key in ('shop-blue-tile','shop-slats','shop-window','shop-window-august','shop-red','shop-red-side'):
            # 相机自动曝光基于天空，提亮底商暗部以还原在檐下行走时的观感。
            patch = Image.fromarray(np.uint8(np.clip((rgb/255.)**.83*255,0,255)))
        patch.save(OUT / (key+'.webp'),quality=96,method=6)
        assets[key] = {'frame':pid, 'sourceQuad1250':points}
    meta = dict(building='jy-18f1fa79-20b6-4683-9974-537c2e06cdf3',
        location='金杨路与枣庄路交叉口，金杨第一商城对角的浅色住宅与弧形底商',
        license='CC BY-SA 4.0', licenseUrl=COMMON['LICENSE'], frames=frames, assets=assets,
        surveyed='两次街拍及屋顶平面用于区分该楼与第一商城，沿街凸窗、粉色压顶、楼顶四柱构架、深蓝色开间与弧形百叶底商均可见。店铺品牌呈现拍摄年代。背街墙体和遮挡区为轮廓近似。')
    (OUT/'sources.json').write_text(json.dumps(meta,ensure_ascii=False,indent=1),encoding='utf8')
    sources = ''.join(f'<li><a href="{v["source"]}">{v["date"]} · {f}</a>，{v["author"]}</li>' for f,v in frames.items())
    (OUT/'credits.html').write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>金杨路枣庄路转角住宅现场照片</title><h1>浅色转角住宅与沿街店面</h1><p>'+meta['surveyed']+'</p><p>立面材质经局部透视校正，店面局部校正曝光，金字分色去除遮挡。'
        +'<a href="'+COMMON['LICENSE']+'">源照片及其衍生纹理采用 CC BY-SA 4.0</a>。</p><ul>'+sources+'</ul><p><a href="sources.json">各材质的原片、裁切四角与署名</a></p></html>',encoding='utf8')

if __name__ == '__main__':
    main()
