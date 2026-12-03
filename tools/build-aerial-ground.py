"""裁切上海 2026 年公开正射影像，在原始地理网格上保留像素与游戏米制坐标的对应。"""
import io
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/aerial-ground'
SERVICE = 'https://map4.shanghai-map.net/arcgis/rest/services/shyx2026/MapServer'
EAST = 111320 * math.cos(math.radians(31.2405))
NORTH = 110540
SIZE = 1024
BORDER = 2
# 两区使用公开服务在当地实际提供的最高网格 18 级。连接两区的走廊用 16 级。
CITY_SERVICE = 'https://tiles.maps.eox.at/wms'
REGIONS = {
    13: [(-63500, -75300, 71400, 65400)],
    16: [(-3200, -4400, 10200, 2950)],
    18: [(-1250, -1120, 1240, 1040), (6650, -2690, 8450, -670)],
}


def make_tiles(lods):
    tiles = []
    for level, boxes in REGIONS.items():
        step = lods[level]
        width, depth = SIZE * step * EAST, SIZE * step * NORTH
        cells = set()
        for x0, z0, x1, z1 in boxes:
            for col in range(math.floor(x0 / width), math.ceil(x1 / width)):
                for row in range(math.floor(z0 / depth), math.ceil(z1 / depth)):
                    cells.add((col, row))
        for col, row in sorted(cells):
            x, z = col * width, row * depth
            west, north = 121.498 + col * SIZE * step, 31.2405 - row * SIZE * step
            bbox = [west - BORDER*step, north - (SIZE+BORDER)*step,
                    west + (SIZE+BORDER)*step, north + BORDER*step]
            prefix = 'sentinel-2025' if level == 13 else '2026'
            tiles.append((f'{prefix}-{level}-{col}-{row}.jpg', level, [round(v, 5) for v in [x,z,x+width,z+depth]], bbox))
    return tiles


def acquire(tile):
    name, level, bounds, bbox = tile
    path = OUT / name
    size = SIZE + 2 * BORDER
    if not path.exists():
        params = dict(bbox=','.join(f'{v:.12f}' for v in bbox), bboxSR=4490, imageSR=4490,
                      size=f'{size},{size}', format='jpg', f='image', adjustAspectRatio='false')
        url=SERVICE+'/export'
        if level==13:
            url=CITY_SERVICE
            params=dict(service='WMS',request='GetMap',version='1.1.1',layers='s2cloudless-2025',
                        srs='EPSG:4326',styles='',bbox=params['bbox'],width=size,height=size,format='image/jpeg')
        for attempt in range(4):
            try:
                response = requests.get(url, params=params, timeout=75)
                response.raise_for_status()
                picture = Image.open(io.BytesIO(response.content))
                if picture.size != (size, size) or picture.format != 'JPEG':
                    raise ValueError(f'影像尺寸或类型异常 {name}')
                picture.load()
                temp = path.with_suffix('.part')
                temp.write_bytes(response.content)
                temp.replace(path)
                break
            except (OSError, ValueError, requests.RequestException):
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
    return dict(file=name, level=level, bounds=bounds)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    service = requests.get(SERVICE, params={'f':'json'}, timeout=30).json()
    assert service['spatialReference']['wkid'] == 4490
    lods = {v['level']:v['resolution'] for v in service['tileInfo']['lods']}
    tiles = make_tiles(lods)
    with ThreadPoolExecutor(3) as pool:
        entries = list(pool.map(acquire, tiles))
    # 整个市域用一张缩略图先铺底，飞离两个精建街区和高空远眺时同样连续。
    city=[t for t in entries if t['level']==13]
    ex=[min(t['bounds'][0] for t in city),min(t['bounds'][1] for t in city),
        max(t['bounds'][2] for t in city),max(t['bounds'][3] for t in city)]
    overview=Image.new('RGB',(SIZE,SIZE))
    for t in city:
        a,b,e,s=t['bounds']
        x,x1=[round((v-ex[0])*SIZE/(ex[2]-ex[0])) for v in (a,e)]
        y,y1=[round((v-ex[1])*SIZE/(ex[3]-ex[1])) for v in (b,s)]
        with Image.open(OUT/t['file']) as photo:
            crop=photo.crop((BORDER,BORDER,SIZE+BORDER,SIZE+BORDER))
            overview.paste(crop.resize((x1-x,y1-y),Image.Resampling.LANCZOS),(x,y))
    # 缩略图也沿用相同的两个像素边缘，坐标与细图一致。
    padded=overview.resize((SIZE+2*BORDER,SIZE+2*BORDER),Image.Resampling.BICUBIC,
                           box=None)
    padded.paste(overview,(BORDER,BORDER))
    thumb='sentinel-2025-overview.jpg'
    padded.save(OUT/thumb,quality=92)
    entries.append(dict(file=thumb,level=9,bounds=ex))
    index = dict(year=2026, crs='EPSG:4490', source=SERVICE, attribution='引自天地图·上海 · shanghai.tianditu.gov.cn',
                 site='https://shanghai.tianditu.gov.cn/theme-image/', rights='https://shanghai.tianditu.gov.cn/map/views/about.html?type=3',
                 satellite=dict(year=2025,level=13,source=CITY_SERVICE,site='https://cloudless.eox.at/',
                                rights='https://cloudless.eox.at/license-non-commercial',license='CC BY-NC-SA 4.0'),
                 pixels=SIZE, border=BORDER, levels={l:[lods[l]*EAST,lods[l]*NORTH] for l in REGIONS}, tiles=entries)
    (OUT/'index.json').write_text(json.dumps(index,ensure_ascii=False,indent=1)+'\n',encoding='utf8')
    print(len(entries),'张影像',sum((OUT/t['file']).stat().st_size for t in entries),'字节')
