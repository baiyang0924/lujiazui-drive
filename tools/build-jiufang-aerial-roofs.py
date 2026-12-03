"""将已逐栋核对的上海 2026 正射影像映射到原屋面。需要 Pillow、NumPy 与 OpenCV。"""
import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
SOURCE = DATA / 'aerial-ground'
OUT = DATA / 'jiufang-roofs'
PITCH = .55
PAD = 4
ATLAS = 1024


def read(file):
    return json.loads(file.read_bytes())


def write(file, data):
    file.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')


class Ortho:
    def __init__(self, index):
        self.index = index
        self.cache = {}

    def sample(self, x, z):
        result = np.zeros((*x.shape, 3), np.uint8)
        loaded = []
        for tile in self.index['tiles']:
            a, b, c, d = tile['bounds']
            if tile['level'] != 18 or x.min() > c or x.max() < a or z.min() > d or z.max() < b:
                continue
            used = (x >= a) & (x < c) & (z >= b) & (z < d)
            if not used.any():
                continue
            name = tile['file']
            if name not in self.cache:
                self.cache[name] = np.asarray(Image.open(SOURCE / name).convert('RGB'))
            image = self.cache[name]
            sx, sz = self.index['levels']['18']
            edge = self.index['border'] - .5
            rgb = cv2.remap(image, ((x-a)/sx+edge).astype('float32'),
                            ((z-b)/sz+edge).astype('float32'), cv2.INTER_LINEAR)
            result[used] = rgb[used]
            loaded.append(name)
        if not loaded:
            raise ValueError('屋面所在位置没有 18 级影像')
        return result, loaded


def crop(building, alignment, ortho):
    rings = [np.asarray(ring, dtype='float64')[:, :2] for ring in building['roofPlanes']]
    points = np.concatenate(rings)
    center = (points.min(axis=0) + points.max(axis=0)) / 2
    direction = np.asarray(building['axis'], dtype='float64')
    direction *= 1 if direction[0] >= 0 else -1
    axes = np.array([direction, [-direction[1], direction[0]]])
    rings = [(ring-center) @ axes.T for ring in rings]
    local = np.concatenate(rings)
    origin = np.floor(local.min(axis=0) / PITCH) * PITCH - PAD * PITCH
    w, h = np.ceil((local.max(axis=0)-origin) / PITCH).astype(int) + PAD
    u, v = np.meshgrid(origin[0]+(np.arange(w)+.5)*PITCH, origin[1]+(np.arange(h)+.5)*PITCH)
    su, sv = alignment['scale']
    du, dv = alignment['offset']
    # 原始图像的方位完整保留。楼高、原始轮廓偏差合并体现在本栋现场核对的局部校正。
    xy = center + (u*su + du)[:, :, None]*axes[0] + (v*sv + dv)[:, :, None]*axes[1]
    rgb, files = ortho.sample(xy[:, :, 0], xy[:, :, 1])
    roof = np.zeros((h, w), np.uint8)
    for ring in rings:
        cv2.fillPoly(roof, [np.rint((ring-origin)/PITCH-.5).astype('int32')], 255)
    inside = cv2.distanceTransform(roof, cv2.DIST_L2, 5)
    r, g, b = np.moveaxis(rgb.astype('float32'), 2, 0)
    # 颜色只用来保守地排除阴影与树冠。瓦面附近中性的屋脊和顶窗保持原来的颜色。
    tree = ((g-r > np.maximum(15, .16*g)) & (g-b > 7)) | ((b-r > 19) & (g-r > 15))
    unavailable = tree | (np.maximum.reduce([r, g, b]) < 23)
    usable = cv2.distanceTransform((~unavailable).astype(np.uint8), cv2.DIST_L2, 5)
    alpha = np.clip((inside-.4)/1.4, 0, 1) * np.clip(usable/1.25, 0, 1)
    if alignment['tone'] == 'clay':
        seeds = ((r > g*1.015) & (r > b*1.02) & (roof != 0)).astype(np.uint8)
        gap = cv2.distanceTransform(1-seeds, cv2.DIST_L2, 5)
        alpha *= np.clip((4.2-gap)/1.8, 0, 1)
    else:
        # 这三栋灰褐色屋面逐栋量取了可见檐线，白色墙面与树影须另行去除。
        brightness = (r+g+b)/3
        alpha *= np.clip((153-brightness)/23, 0, 1)
    retained = round(float(alpha.sum() / (roof != 0).sum()), 3)
    rgba = np.dstack([rgb, (alpha*255).round().astype('uint8')])
    samples = rgb[alpha > .65]
    median = np.rint(np.median(samples, axis=0)).astype('uint8') if samples.size else [100, 95, 88]
    tint = sum(int(channel) << shift for channel,shift in zip(median, (16,8,0)))
    record = dict(tint=tint, center=center.round(3).tolist(), axis=direction.round(6).tolist(),
                  origin=origin.round(5).tolist(), retained=retained, source=files,
                  offset=alignment['offset'], scale=alignment['scale'])
    return rgba, record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inspect', type=Path, help='输出掩膜核对图')
    args = parser.parse_args()
    buildings = read(DATA/'jiufang-facades/facades.json')['buildings']
    aligns = read(ROOT/'tools/jiufang-roof-alignment.json')
    index = read(SOURCE/'index.json')
    ortho = Ortho(index)
    atlas = Image.new('RGBA', (ATLAS, ATLAS))
    entries, withheld, preview = {}, {}, []
    x = y = line_height = 0
    for i, building in enumerate(buildings):
        key = building['id']
        alignment = aligns[key]
        if 'omit' in alignment:
            withheld[key] = alignment['omit']
            continue
        rgba, record = crop(building, alignment, ortho)
        if record['retained'] < .50:
            withheld[key] = '遮挡和中性区域掩膜后，有效屋面不足一半。'
            continue
        image = Image.fromarray(rgba)
        if x+image.width > ATLAS:
            x = 0
            y += line_height
            line_height = 0
        if y+image.height > ATLAS:
            raise ValueError('屋面图集溢出')
        atlas.paste(image, (x,y))
        record['rect'] = [x, y, image.width, image.height]
        entries[key] = record
        preview.append((i, key, image))
        x += image.width
        line_height = max(line_height, image.height)
    OUT.mkdir(exist_ok=True)
    atlas.save(OUT/'roofs.webp', lossless=True, method=6)
    write(OUT/'index.json', dict(year=index['year'], source=index['source'], site=index['site'],
          rights=index['rights'], attribution=index['attribution'], nativeMeters=index['levels']['18'],
          atlas=[ATLAS, ATLAS], pitch=PITCH, buildings=entries, withheld=withheld))
    if args.inspect:
        grid = Image.new('RGB', (720, math.ceil(len(preview)/4)*76), '#242627')
        draw = ImageDraw.Draw(grid)
        for j, (i, key, roof) in enumerate(preview):
            px, py = (j%4)*180, (j//4)*76
            roof.thumbnail((176,52))
            grid.paste(roof, (px,py), roof)
            draw.text((px, py+51), str(i)+' '+key[:12], fill='white')
        grid.save(args.inspect)
    print(len(entries), '张逐栋屋面，', len(withheld), '栋未采用影像。')


if __name__ == '__main__':
    main()
