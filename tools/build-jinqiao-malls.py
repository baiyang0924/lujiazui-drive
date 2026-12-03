"""Rectify the original, licensed Jinqiao photographs. Run with Python/Pillow/OpenCV/requests."""
import argparse
import json
from pathlib import Path
from urllib.parse import quote

import cv2
import numpy as np
import requests
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/data/jinqiao-malls'
COMMONS = 'https://commons.wikimedia.org/wiki/File:金橋國際廣場.jpg'
FILE = 'https://upload.wikimedia.org/wikipedia/commons/1/1a/' + quote('金橋國際廣場.jpg')
# Each quadrilateral is clockwise from the upper-left in an upright reference preview.
# Output sizes follow native sampling. Repeated masonry grain is independent from photographs.
CUTS = {
    'court-mauve-wall': ('cc', [[449.087, 272.953], [468.779, 270.218], [468.232, 332.029], [450.181, 329.841]]),
    'court-ad-planter': ('cc', [[464.95, 344.61], [544.265, 338.046], [544.265, 356.097], [464.95, 358.285]]),
    'court-white-fascia': ('cc', [[246.697, 298.115], [379.071, 305.226], [379.071, 317.26], [247.244, 313.431]]),
    'court-white-fascia-side': ('cc', [[187.074, 311.243], [245.603, 297.568], [245.603, 313.978], [187.074, 323.824]]),
    'court-coat-ad': ('cc', [[194.185, 324.918], [239.039, 316.713], [239.039, 357.191], [194.185, 359.379]]),
    'court-shop-racks': ('cc', [[258.184, 317.807], [301.397, 318.354], [301.397, 351.174], [258.184, 352.268]]),
    'court-shop-denim': ('cc', [[327.653, 318.354], [341.328, 318.354], [341.328, 342.422], [327.653, 342.969]]),
    'court-shop-right': ('cc', [[354.456, 318.354], [377.43, 318.354], [377.43, 333.123], [354.456, 334.764]]),
    'court-bay-left': ('cc', [[278.423, 223.723], [298.115, 230.287], [298.115, 298.662], [278.97, 295.927]]),
    'court-bay-right': ('cc', [[301.944, 231.381], [319.995, 235.757], [319.995, 298.115], [302.491, 298.115]]),
    'court-upper-colonnade': ('cc', [[324.371, 263.654], [392.199, 271.859], [392.199, 292.645], [324.371, 284.987]]),
    'court-oppo': ('cc', [[410.797, 298.115], [423.925, 298.662], [423.925, 319.448], [410.797, 319.995]]),
    'court-boot-decal': ('cc', [[239.039, 326.559], [249.432, 324.371], [253.261, 335.858], [243.415, 339.14]]),
    'court-stage-display': ('cc', [[132.921, 297.568], [142.22, 298.115], [145.502, 344.61], [134.562, 346.251]]),
    'court-stage-edge': ('cc', [[3.282, 364.849], [53.606, 356.644], [53.606, 373.054], [2.735, 381.259]]),
    'court-side-led': ('cc', [[125.263, 187.074], [134.015, 174.493], [142.22, 225.364], [130.733, 235.757]]),
    'court-tent-fabric': ('cc', [(4,182),(55,196),(62,237),(4,232)]),
    'clock-lower-display': ('cc', [(209,240),(274,248),(274,298),(210,295)]),
    'clock-gallery': ('cc', [(281,226),(322,233),(323,299),(279,298)]),
    'clock-gallery-shop': ('cc', [(188,324),(216,319),(217,350),(189,355)]),
    'court-cycling-ad': ('cc', [(471,283),(546,275),(546,341),(469,347)]),
    'lifehub-6-band': ('327798535', [(945,238),(1043,238),(1044,260),(945,260)]),
    'clock-face': ('cc', [(157,87),(207,110),(208,159),(158,143)]),
    'clock-led': ('cc', [(212,175),(257,188),(257,231),(211,221)]),
    'clock-poster': ('cc', [(172,165),(187,172),(188,194),(172,189)]),
    'clock-blue-shop': ('cc', [(305,265),(318,265),(318,290),(305,291)]),
    'clock-portrait': ('cc', [(245,263),(256,265),(257,291),(244,290)]),
    'clock-retail': ('cc', [(264,317),(318,316),(318,334),(264,335)]),
    'clock-retail-right': ('cc', [(337,316),(375,315),(375,338),(337,339)]),
    'court-bricks': ('cc', [(288,505),(451,447),(540,518),(341,611)]),
    'court-granite': ('cc', [(64,449),(142,415),(214,428),(122,480)]),
    'jiujin-window': ('327805597', [(1032,103),(1107,86),(1111,133),(1036,151)]),
    'jiujin-upper': ('327805597', [(1025,66),(1105,47),(1108,86),(1031,105)]),
    'jiujin-crown': ('327805597', [(1034,34),(1059,29),(1062,53),(1037,58)]),
    'lifehub-2-street': ('327798535', [(945,310),(1022,292),(1022,345),(945,362)]),
    'lifehub-3-street': ('327805577', [(959,312),(1058,287),(1059,357),(959,374)])
}
FRAMES = {'327805597': ('1298871','2127','2018-09-21'), '327798535': ('1298855','2040','2018-09-26'),
          '327805577': ('1298871','2120','2018-09-21')}


def get_originals(cache):
    headers = {'User-Agent': 'Mozilla/5.0 JinqiaoBuildingTextures offline reference compilation'}
    sources = {}
    images = {}
    for key in ('cc', *FRAMES):
        commons = key == 'cc'
        path = cache / ('cc-2.jpg' if commons else key + '-hi.jpg')
        if commons:
            source, original, date, author = COMMONS, FILE, '2026-10-17', '日期20220626'
            license_name, license_url = 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'
        else:
            seq, index, date = FRAMES[key]
            api = f'https://api.kartaview.org/2.0/photo/{key}'
            source = f'https://kartaview.org/details/{seq}/{index}/track-info'
            author = 'VincentWaylens · © Grab and KartaView Contributors'
            license_name, license_url = 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'
            original = api
        if not path.is_file():
            url = original
            if not commons:
                request = requests.get(original, timeout=30)
                request.raise_for_status()
                url = request.json()['result']['data']['imageProcUrl']
            request = requests.get(url, headers=headers, timeout=45)
            request.raise_for_status()
            path.write_bytes(request.content)
        images[key] = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
        sources[key] = dict(author=author, date=date, source=source, original=original, license=license_name,
                            licenseUrl=license_url, nativeSize=list(images[key].size))
    return images, sources


def observed_paving(original):
    # Back-project the photograph onto the horizontal plane. Moving people, tent supports
    # and distant paving with insufficient source sampling are excluded from the mask.
    x0,z0,x1,z1 = 7320.,-2005.,7338.,-1987.
    size=1536
    xs,zs=np.meshgrid(x0+(np.arange(size)+.5)*(x1-x0)/size,z0+(np.arange(size)+.5)*(z1-z0)/size)
    xs-=7335.11093
    zs+=1997.12618
    y=.224-1.68
    a,b=np.deg2rad([267.4,-5.])
    vx,vy,vz=np.sin(a)*np.cos(b),np.sin(b),-np.cos(a)*np.cos(b)
    longitudinal=xs*vx+y*vy+zs*vz
    px=xs*np.cos(a)+zs*np.sin(a)
    py=-xs*np.sin(a)*np.sin(b)+y*np.cos(b)+zs*np.cos(a)*np.sin(b)
    f=500/np.tan(np.deg2rad(42.))
    u=500+f*px/np.maximum(longitudinal,.01)
    v=666.6667-f*py/np.maximum(longitudinal,.01)
    mask=np.zeros((1334,1000),np.uint8)
    cv2.fillPoly(mask,[np.array([(0,752),(103,735),(205,737),(357,738),(527,703),(626,686),(996,683),
                                (999,1329),(0,1329)],dtype='int32')],255)
    cv2.fillPoly(mask,[np.array([(0,681),(47,682),(97,812),(79,849),(17,867),(0,864)],dtype='int32')],0)
    cv2.fillPoly(mask,[np.array([(600,684),(625,676),(665,679),(670,700),(599,704)],dtype='int32')],0)
    # Use a native-size sample grid. Fade out over ~5 reference pixels at observed edges.
    feather=cv2.GaussianBlur(mask,(41,41),9.)
    alpha=cv2.remap(feather,u.astype('float32'),v.astype('float32'),cv2.INTER_LINEAR)
    scale=original.width/1000
    image=cv2.remap(np.asarray(original),(u*scale).astype('float32'),(v*scale).astype('float32'),cv2.INTER_CUBIC)
    out=Image.fromarray(image).convert('RGBA');out.putalpha(Image.fromarray(alpha));out.save(DEST/'court-floor-photo.webp',quality=95,method=6)
    return dict(source='cc',width=size,height=size,worldBounds=[x0,z0,x1,z1],projection='horizontal plane at 0.224 m',
                quad=[[0,round(683*scale)],[original.width-1,round(683*scale)],
                      [original.width-1,original.height-1],[0,original.height-1]])


def build(cache):
    cache.mkdir(parents=True, exist_ok=True)
    DEST.mkdir(parents=True, exist_ok=True)
    images, sources = get_originals(cache)
    atlas = {}
    for name, (key, points) in CUTS.items():
        im = images[key]
        p = np.array(points, dtype=np.float32) * im.width / (547 if key == 'cc' else 1200)
        width = round(max(np.linalg.norm(p[0]-p[1]), np.linalg.norm(p[2]-p[3])))
        height = round(max(np.linalg.norm(p[0]-p[3]), np.linalg.norm(p[1]-p[2])))
        dst = np.float32([[0,0],[width-1,0],[width-1,height-1],[0,height-1]])
        warped = cv2.warpPerspective(np.array(im), cv2.getPerspectiveTransform(p,dst), (width,height),
                                     flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
        Image.fromarray(warped).save(DEST/(name+'.webp'), quality=96, method=6)
        atlas[name] = dict(source=key, width=width, height=height, quad=p.round().astype(int).tolist())
    atlas['court-floor-photo'] = observed_paving(images['cc'])
    points = []
    for key, title, lon, lat, heading, caption in [
        ('cc', '金桥国际 · 七座钟楼广场', 121.575067, 31.258567, 256.25693, '2026年10月内街同机位。地面铺装、钟面、绿色展架和屏幕均取自这张原图。'),
        ('327805597', '久金广场 · 高架上的楼冠实拍', 121.576764, 31.258657, 114, '2018年9月车载视角。可看楼冠的石饰、竖窗和中间逐级升起的檐口。')]:
        im = images[key]
        im.thumbnail((2304,3072), Image.Resampling.LANCZOS)
        image_id = 'jinqiao-mall-' + key
        im.save(DEST/(image_id+'.webp'), quality=91, method=5)
        points.append({**sources[key], 'id':image_id,'url':'/data/jinqiao-malls/'+image_id+'.webp',
                      'name':title,'title':title,'width':im.width,'height':im.height,'kind':'photo',
                      'lon':lon,'lat':lat,'x':round((lon-121.498)*111320*np.cos(np.deg2rad(31.2405)),3),
                      'z':round((31.2405-lat)*110540,3),'heading':heading,'headingDegrees':heading,
                      'headingSource':'相机 EXIF' if key=='cc' else 'KartaView 行车航向',
                      'caption':caption})
    points[0]['comparison'] = dict(x=7335.111,z=-1997.126,eyeY=1.68,headingDegrees=267.4,pitchDegrees=-5.0,
                                   hfovDegrees=84.0,source='原照片 GPS 机位、钟塔双面与门楣消失方向校准；相机 EXIF 航向另存。')
    for name, data in [('views', {'headingUnit':'degrees','points':points}),
                       ('sources', {'sources':sources,'textures':atlas})]:
        (DEST/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path.home()/'.cache/jinqiao-malls')
    build(parser.parse_args().cache)
