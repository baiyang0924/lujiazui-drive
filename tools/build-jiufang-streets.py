"""Build the Jiufang street evidence from KartaView and the bundled OSM-based Jinyang geometry.
Python requires Pillow, NumPy, OpenCV and Shapely. Set JIUFANG_STREET_CACHE to reuse original frames.
"""
from pathlib import Path
import html
import json
import math
import os
import urllib.request
from collections import defaultdict
import cv2
import numpy as np
from PIL import Image
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data/jiufang-streets'
CACHE = Path(os.environ.get('JIUFANG_STREET_CACHE', ROOT / 'data/raw/jiufang-streets'))
SCALE = 111320 * math.cos(math.radians(31.2405))
AUTHOR = '© Grab and KartaView Contributors'
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'
NORTH, SOUTH = 'w373900041','w372796436'
# Corners measured on frames normalized to 1200 pixels wide. Each sign is only projected on its observed front.
PATCHES = {
 'minxing': ('282145287',[(758,35),(1008,46),(1027,190),(770,188)]),
 'north-message': ('282145287',[(566,88),(727,85),(736,174),(568,178)]),
 'yanggao-side': ('327661759',[(825,156),(917,161),(927,238),(833,237)]),
 'ramp-40': ('327661759',[(944,176),(975,177),(984,255),(952,255)]),
 'jinxiu': ('282219783',[(697,213),(794,213),(796,278),(698,277)]),
 'south-message': ('282219783',[(573,217),(670,217),(671,270),(573,270)]),
 'south-yellow': ('282219783',[(798,216),(854,216),(855,282),(798,281)]),
 'yanggao-exit': ('282219783',[(926,217),(1009,220),(1013,281),(929,279)]),
 'exit-yellow': ('282219783',[(1014,220),(1090,222),(1094,282),(1016,280)]),
 'speed-80': ('282219785',[(337,95),(405,95),(405,162),(337,162)]),
 'metal-panel': ('327661759',[(160,229),(262,258),(257,400),(149,418)]),
 'barrier-concrete': ('327661759',[(72,431),(195,420),(194,485),(72,509)]),
 'deck-asphalt': ('327661759',[(438,480),(510,480),(518,516),(363,516)]),
 'junction-diagram':('282219631',[(558,35),(712,38),(719,213),(560,214)]),
 'wuzhou':('282219631',[(759,99),(966,107),(977,236),(766,233)]),
 'lane-1':('282219827',[(367,93),(489,92),(486,203),(363,205)]),
 'lane-2':('282219827',[(502,92),(624,91),(625,201),(501,203)]),
 'lane-3':('282219827',[(640,93),(757,94),(763,202),(642,201)]),
 'airport':('282219827',[(810,77),(959,85),(971,207),(816,204)]),
 'yanggao-lanes':('282219823',[(788,245),(934,247),(938,298),(791,299)]),
}
# The bus name boards are distinct. The three timetable cabinets have separate faces too.
def busbox(rect):
    x1,y1,x2,y2=rect
    return [[(395+x/3.196)*1200/980,(198+y/3.196)*1200/980] for x,y in [(x1,y1),(x2,y1),(x2,y2),(x1,y2)]]
for n,rect in enumerate([(53,217,129,326),(255,222,330,330),(476,220,551,331)],1):
    PATCHES['stop-head-'+str(n)]=('1227309617',busbox(rect))
for n,rect in enumerate([(111,390,169,575),(313,391,363,574),(529,391,555,576)],1):
    PATCHES['stop-map-'+str(n)]=('1227309617',busbox(rect))
PATCHES['street-pavers']=('1227309481',[[x*1200/950,y*1200/950] for x,y in [(646,459),(733,482),(680,514),(590,487)]])
def normalized_box(corners):
    return [[x*1200/950,y*1200/950] for x,y in corners]
PATCHES['terminal-asphalt']=('1227309681',normalized_box([(290,600),(451,600),(480,689),(214,689)]))
PATCHES['terminal-paint']=('1227309681',normalized_box([(232,491),(887,491),(887,524),(189,524)]))
def groundbox(corners):
    return [[x*1200/980,y*1200/980] for x,y in corners]
PATCHES['terminal-paint-cross']=('1227309649',groundbox([(652,509),(878,509),(878,539),(642,539)]))
PATCHES['terminal-paint-end']=('1227309585',groundbox([(8,459),(222,458),(222,475),(8,476)]))
PATCHES['annex-plaster']=('1227309537',groundbox([(44,183),(158,185),(158,238),(43,239)]))
PATCHES['annex-vent']=('1227309537',groundbox([(104,252),(167,251),(167,274),(103,274)]))
# Paired widths of one fixed board in two frames. The distance remaining at frame 2 is
# baseline * width1 / (width2-width1). Intersect independent passes with the correct carriageway.
SIGNS = [
 dict(id='wuzhou',road=SOUTH,name='中环东南向 · 五洲大道与内环高架路预告',charts=[('282219615','282219631',126,210)],
      sides=[-6.7,7.08],panels=[('junction-diagram',-1.9,6.05,3.45,3.95),('wuzhou',3.18,5.68,4.79,3.05)]),
 dict(id='minxing',road=NORTH,name='中环西北向 · 民星路、周家嘴路预告',charts=[('282145283','282145287',92,165),('319774791','319774793',70,122)],
      sides=[-6.68,7.05],panels=[('north-message',-1.40,6.05,3.34,1.83),('minxing',3.45,5.87,5.12,2.99)]),
 dict(id='yanggao-side',road=SOUTH,name='中环东南向 · 杨高中路匝道预告',charts=[('282219731','282219735',91,170),('327661757','327661759',52,94)],
      sides=[7.40],panels=[('yanggao-side',5.82,5.60,2.40,2.00),('ramp-40',7.34,5.20,.85,1.96)]),
 dict(id='jinxiu',road=SOUTH,name='中环金桥立交 · 锦绣东路与杨高中路分流',charts=[('282219783','282219785',97,199),('327661785','327661787',70,158)],
      sides=[-6.67,6.84,15.35],panels=[('south-message',-1.74,6.14,3.44,1.94),('jinxiu',2.56,5.94,3.50,2.35),('south-yellow',5.36,5.86,1.95,2.36),
      ('yanggao-exit',10.41,5.99,2.97,2.24),('exit-yellow',13.45,5.94,2.75,2.21),('speed-80',-6.71,4.83,1.08,1.08)]),
 dict(id='airport',road=SOUTH,name='金桥立交 · 浦东机场方向分车道指示',charts=[('282219823','282219827',68,121)],
      sides=[-6.7,6.7,18.7],panels=[('lane-1',-3.90,6.03,3.37,3.00),('lane-2',-.28,6.03,3.37,3.00),('lane-3',3.38,6.03,3.34,3.00),
      ('airport',8.88,6.01,4.25,3.49),('yanggao-lanes',14.19,6.05,6.03,2.58)])
]
# Position on frame in 1200 px coordinates (poster centre), camera sampled over two frames.
# The near-lane relative offset records which lane the dashboard occupied.
VIEWS = [
 ('wuzhou-preview','282219631','五洲大道与内环高架 · 路线预告','wuzhou','wuzhou',870,166,-3.3),
 ('minxing-approach','282145283','民星路方向 · 门架前方','minxing','minxing',730,239,-3.7),
 ('minxing-board','282145287','民星路与周家嘴路 · 指路牌','minxing','minxing',891,111,-3.7),
 ('yanggao-approach','282219731','杨高中路 · 匝道预告','yanggao-side','yanggao-side',870,270,-3.3),
 ('yanggao-ramp','327661759','杨高中路 · 40 匝道牌','yanggao-side','yanggao-side',874,198,-3.5),
 ('jinxiu-fork','282219783','锦绣东路 · 分流龙门架','jinxiu','jinxiu',747,247,-3.35),
 ('jinxiu-80','282219785','锦绣东路出口预告 · 80 限速','jinxiu','speed-80',371,129,-3.35),
 ('airport-lanes','282219827','金桥立交 · 浦东机场与杨高中路分车道','airport','lane-2',561,148,-1.5),
]
def data(name): return json.loads((ROOT/name).read_bytes())
def write(path,payload): path.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
def fetch(url,path):
    if not path.exists():
        req=urllib.request.Request(url,headers={'User-Agent':'ShanghaiCityWalk/1.0 (historical open street photos)'})
        with urllib.request.urlopen(req,timeout=45) as r: payload=r.read()
        if not payload: raise ValueError('Empty source '+url)
        path.write_bytes(payload)
    return path
def xy(lon,lat): return np.array([(float(lon)-121.498)*SCALE,(31.2405-float(lat))*110540])
def lonlat(x,z): return [121.498+x/SCALE,31.2405-z/110540]
def rounded(p):return [round(float(x),3) for x in p]
def getphoto(a):
    meta=fetch('https://api.kartaview.org/2.0/photo/'+a+'?join=sequence',CACHE/(a+'.json'))
    row=json.loads(meta.read_bytes())['result']['data']
    original=fetch(row['imageProcUrl'],CACHE/(a+'-hi.jpg'))
    return row,original
def info(r):
    return dict(photoId=str(r['id']),sequence=r['sequenceId'],frame=r['sequenceIndex'],date=r['shotDate'][:10],
                author=AUTHOR+' · 供稿账户 '+str(r['sequence']['userId']),license='CC BY-SA 4.0',licenseUrl=LICENSE,
                source='https://kartaview.org/details/'+str(r['sequenceId'])+'/'+str(r['sequenceIndex']),
                original=r['imageProcUrl'],url='https://api.kartaview.org/2.0/photo/'+str(r['id']),
                gps=[float(r['lng']),float(r['lat'])],gpsAccuracy=float(r['gpsAccuracy']))
def strip(r,ids,photos):
    ln=LineString([p[:2] for p in r['p']])
    measures=[]
    for a,b,w0,w1 in ids:
        p,q=[xy(photos[i][0]['lng'],photos[i][0]['lat']) for i in (a,b)]
        left,right=ln.project(Point(p)),ln.project(Point(q))
        measures.append(right+(right-left)*w0/(w1-w0))
    return ln,sum(measures)/len(measures),measures
def elevation(r,s):
    lens=[0.0]
    for a,b in zip(r['p'],r['p'][1:]):lens.append(lens[-1]+math.dist(a[:2],b[:2]))
    return float(np.interp(s,lens,[p[2] for p in r['p']]))
def pose(ln,r,s,side=0):
    a,b=[np.array(ln.interpolate(max(0,min(ln.length,v))).coords[0]) for v in (s-.5,s+.5)]
    direction=b-a;direction/=np.linalg.norm(direction)
    pos=np.array(ln.interpolate(s).coords[0])+side*np.array([-direction[1],direction[0]])
    return pos,elevation(r,s),direction
def ring(p):return [rounded(coord) for coord in list(p.coords)[:-1]]
def polys(g):
    if g.geom_type=='Polygon' and g.area>.5: yield g
    elif hasattr(g,'geoms'):
        for q in g.geoms:yield from polys(q)

def credits(records):
    rows=[]
    for row in sorted(records,key=lambda r:(str(r['sequence']),int(r['frame']))):
        rows.append('<tr><td><a href="{}">{} / {}</a></td><td>{}</td><td>{}</td></tr>'.format(
            html.escape(row['source'],quote=True),row['sequence'],row['frame'],row['date'],html.escape(row['author'])))
    (OUT/'credits.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>金杨九街坊道路、金桥立交与金杨路公交实拍署名</title><style>
body{margin:2em auto;max-width:64rem;padding:0 1rem;color:#192c32;font:16px/1.6 system-ui,sans-serif}a{color:#075766}table{border-collapse:collapse}th,td{border-bottom:1px solid #ccd5d2;text-align:left;padding:.38em .65em}h1{line-height:1.25}@media(max-width:550px){th,td{padding:.3em .25em;font-size:14px}}
</style><main><h1>金杨九街坊道路、金桥立交与金杨路公交实拍</h1>
<p>行车和步行照片来自 KartaView。© Grab and KartaView Contributors，作者账户见各帧。保留原平台处理过的隐私模糊。照片的缩放、牌面与材质的局部裁剪、平面校正和遮罩衍生图像均按 <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> 提供。<a href="https://kartaview.org/terms">平台条款</a></p>
<p>车道轴线、站点和道路几何 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors · ODbL 1.0</a>。门架里程、屏障分段、灯杆柱距和地面设施尺寸依据历史照片估算。时刻表和方向指示保留原片年代。</p>
<p>两条高架道路为 <a href="https://www.openstreetmap.org/way/373900041">中环西北行</a>、<a href="https://www.openstreetmap.org/way/372796436">中环东南行</a>。<a href="https://www.openstreetmap.org/node/4923299043">金杨路金口路首末站</a>位于九街坊以西。其余沿街公交牌的位置和线路来自 OSM。</p>
<p>公交站后小屋背面使用现有 <a href="../jinyang/credits.html">Overture 与东亚建筑轮廓图层</a>；单株树的位置和尺度参考站前照片，树冠共用 <a href="../city-models/credits.html">浦东街树样本</a>。在 <a href="sources.json">逐帧来源清单</a> 可查看原始图像链接、API 来源字段、原始经纬度、裁切四角和参与门架定位的帧对。<a href="views.json">机位清单</a>含重建机位参数。<a href="../../?view=compare&amp;point=jiufang-minxing-board">打开同机位对照</a>。</p>
<h2>原作者与照片</h2><table><thead><tr><th>序列 / 帧</th><th>拍摄日</th><th>署名</th></tr></thead><tbody>'''+''.join(rows)+'''</tbody></table></main></html>''',encoding='utf-8')
def ground(world,estate):
    roads=[r for r in world['roads'] if not r.get('bridge') and r['name']=='金杨路']
    sides=[]
    for r in roads:
        line=LineString(r['points']).intersection(estate.buffer(38))
        if line.length>5:sides.append(line.buffer(r['width']/2+4.2))
    mask=unary_union(sides)
    walk=[]
    for key in ('walk','walkLocal'):
        for a in world['districtGeometry']['surfaces'][key]:
            g=Polygon(a['footprint'],a['holes']).intersection(mask)
            walk.extend(dict(footprint=ring(p.exterior),holes=[ring(h) for h in p.interiors]) for p in polys(g))
    # Each platform's orientation and clear pedestrian approach use its actual OSM node and closest road centre.
    stops=[]
    for f in data('public/data/jinyang-places/furniture.json')['stops']:
        if f['name'] not in ('金杨路金桥路','金杨路枣庄路') or estate.distance(Point(f['p']))>32:continue
        p=Point(f['p']);r=min(roads,key=lambda r:LineString(r['points']).distance(p));ln=LineString(r['points'])
        s=ln.project(p);a,b=[np.array(ln.interpolate(v).coords[0]) for v in (max(0,s-.5),min(ln.length,s+.5))]
        d=(b-a)/np.linalg.norm(b-a)
        stops.append(dict(osm=f['osm'],name=f['name'],p=f['p'],axis=rounded(d),road=r['id'],source=f['source'],
                          routes=f['routes'],note='站名牌在既有金杨图层。图面与等候范围据站点和道路推算；未取得本站站亭外形照片。'))
    street=next(r for r in world['roads'] if r['id']=='w1213091944')
    start=np.array(street['points'][-1]);dir=np.array(street['points'][-2])-start;dir/=np.linalg.norm(dir)
    bollards=[rounded(start+dir*d+6.48*np.array([dir[1],-dir[0]])) for d in (9.2,11.25,13.3,15.35,17.4,19.45,21.5,23.55)]
    terminal=data('public/data/jinyang-places/furniture.json')['terminal'];b,c=np.array(terminal['roof'][1:3]);across=c-b;across/=np.linalg.norm(across)
    inward=np.array([across[1],-across[0]])
    start=c+1.38*across-.22*inward
    right=np.array([-inward[1],inward[0]])
    annexId='jy-e3070cb3-217e-4d0b-9d39-f23495b61efc'
    existing=next(g for g in world['buildings'] if g['id']==annexId)
    def localCoords(q):return [np.dot(np.array(q)-start,right),np.dot(np.array(q)-start,inward)]
    def globalRing(poly):return [rounded(start+s*right+t*inward) for s,t in list(poly.exterior.coords)[:-1]]
    rear=Polygon([localCoords(p) for p in existing['footprint']]).intersection(Polygon([(-40,11.9),(40,11.9),(40,40),(-40,40)]))
    parts=[(Polygon([(-3.0,4.55),(6.0,4.55),(6.0,12.3),(-3.0,12.3)]),6.34),
           (Polygon([(6.0,6.45),(8.65,6.45),(8.65,13.6),(6.0,13.6)]),5.46),(rear,existing['height'])]
    annex=dict(id=annexId,footprint=globalRing(unary_union([p for p,h in parts])),
               parts=[dict(footprint=globalRing(p),height=h) for p,h in parts],photo='1227309537',
               note='临街白屋与退进小翼按 2019 年站前停车道、围栏、屋顶和墙上百叶配准。后部沿用 Overture。')
    return dict(walk=walk,stops=stops,roadIds=[r['id'] for r in roads if LineString(r['points']).distance(estate)<35],
                bollards=bollards,terminal=dict(start=rounded(start),inward=rounded(inward),spacing=1.03,osm=terminal['osm'],annex=annex))
def main():
    CACHE.mkdir(exist_ok=True,parents=True);OUT.mkdir(exist_ok=True,parents=True)
    world=data('public/data/jinyang/world.json');decks={r['id']:r for r in world['districtGeometry']['decks']}
    estate=Polygon(next(e['footprint'] for e in world['districtGeometry']['estates'] if e['id']=='w303188808'))
    ids={v[0] for v in PATCHES.values()}|{v[1] for v in VIEWS}|{'1227309649','1227308969'}
    for sign in SIGNS:
        for a,b,_,_ in sign['charts']:ids.update([a,b])
    photos={a:getphoto(a) for a in sorted(ids)}
    for name,(key,box) in PATCHES.items():
        im=Image.open(photos[key][1]).convert('RGB');quad=np.float32(box)*(im.width/1200)
        width=round((np.linalg.norm(quad[0]-quad[1])+np.linalg.norm(quad[2]-quad[3]))/2)
        height=round((np.linalg.norm(quad[1]-quad[2])+np.linalg.norm(quad[3]-quad[0]))/2)
        target=np.float32([[0,0],[width-1,0],[width-1,height-1],[0,height-1]])
        patch=Image.fromarray(cv2.warpPerspective(np.array(im),cv2.getPerspectiveTransform(quad,target),(width,height),flags=cv2.INTER_CUBIC))
        if name=='speed-80':
            from PIL import ImageDraw
            alpha=Image.new('L',patch.size);ImageDraw.Draw(alpha).ellipse([1,1,width-2,height-2],fill=255)
            patch.putalpha(alpha)
        if name.startswith('terminal-paint'):
            # Preserve the photographed shapes of the two exposed yellow characters and discard the road.
            rgb=np.array(patch).astype(np.float32)
            warm=np.minimum((rgb[:,:,0]-rgb[:,:,2]-16)/22,(rgb[:,:,1]-rgb[:,:,2]-6)/10)
            patch.putalpha(Image.fromarray((np.clip(warm,0,1)*255).astype(np.uint8)))
        if name=='annex-plaster':
            # Remove the broad cast shadow before repeating the same white plaster across a wall.
            rgb=np.array(patch).astype(np.float32)
            grain=rgb-cv2.GaussianBlur(rgb,(0,0),18)
            patch=Image.fromarray(np.uint8(np.clip(grain+[197,197,196],0,255)))
        patch.save(OUT/(name+'.webp'),quality=94,method=6)
    installed=[];lookup={}
    for g in SIGNS:
        r=decks[g['road']];ln,s,samples=strip(r,g['charts'],photos);p,y,d=pose(ln,r,s)
        site=dict(id=g['id'],road=g['road'],name=g['name'],center=rounded(p),height=round(y,3),axis=rounded(d),
                  sides=g['sides'],panels=g['panels'],station=round(s,2),passEstimates=rounded(samples))
        installed.append(site);lookup[g['id']]=(site,ln,r)
    pictures=[]
    for slug,id,name,group,face,u,v,lane in VIEWS:
        row,picture=photos[id];raw=xy(row['lng'],row['lat']);site,ln,r=lookup[group]
        s=ln.project(Point(raw));cam,y,axis=pose(ln,r,s,lane)
        screen=next(k for k in site['panels'] if k[0]==face);side,ymin,width,height=screen[1:]
        dx,dz=site['axis'];target=np.array(site['center'])+np.array([-dz,dx])*side
        vx,vz=target-cam;distance=math.hypot(vx,vz);heightDelta=site['height']+ymin+height/2-y-1.68
        # Fit focal length to the actual board's measured pixel width and this frame's on-deck baseline.
        observedWidth={'wuzhou-preview':210,'minxing-approach':145,'minxing-board':257,'yanggao-approach':91,'yanggao-ramp':99,'jinxiu-fork':97,'jinxiu-80':67,'airport-lanes':121}[slug]
        focal=max(550,min(1450,observedWidth*distance/width));hfov=math.degrees(2*math.atan(600/focal))
        heading=math.degrees(math.atan2(vx,-vz)-math.atan2(u-600,focal))%360
        pitch=math.degrees(math.atan2(heightDelta,distance)+math.atan2(v-337.5,focal))
        im=Image.open(picture).convert('RGB');im.thumbnail((2400,1600));im.save(OUT/(slug+'.webp'),quality=88)
        lon,lat=lonlat(*cam)
        cp=dict(x=round(cam[0],3),z=round(cam[1],3),eyeY=round(y+1.68,3),level=round(y,3),
                headingDegrees=round(heading,3),pitchDegrees=round(pitch,3),hfovDegrees=round(hfov,3))
        record=info(row)
        pictures.append(dict(id='jiufang-'+slug,name=name,kind='photo',date=record['date'],width=im.width,height=im.height,
                             x=cp['x'],z=cp['z'],lon=lon,lat=lat,originalGps=record['gps'],originalGpsAccuracy=record['gpsAccuracy'],
                             carriagewayId=r['id'],direction='northwest' if r['id']==NORTH else 'southeast',
                             url='/data/jiufang-streets/'+slug+'.webp',source=record['source'],original=record['original'],author=record['author'],
                             license=record['license'],licenseUrl=LICENSE,headingDegrees=cp['headingDegrees'],comparison=cp,caption=site['name']+'。2018 年行车记录仪定向照片；由带同一牌面的连续帧与道路轴线估计位置、镜头和桥面高度。'))
    groundData=ground(world,estate)
    terminal=groundData['terminal'];axis=np.array(terminal['inward']);right=np.array([-axis[1],axis[0]])
    target=np.array(terminal['start'])+(terminal['spacing']-.24)*right-.045*axis
    for slug,photo,title,u,v in [('terminal-poles','1227309617','金杨路金口路 · 三根公交站牌',489,285),
                                ('terminal-canopy','1227309649','金杨路金口路 · 候车廊与太阳能站牌',775,278)]:
        row,path=photos[photo];record=info(row);hfov=65;focal=490/math.tan(math.radians(hfov/2))
        distance=12.8;cam=target-distance*axis-(u-490)*distance/focal*right
        pitch=math.degrees(math.atan2(2.55-1.68,distance)+math.atan2(v-367.5,focal))
        heading=math.degrees(math.atan2(axis[0],-axis[1]))%360;lon,lat=lonlat(*cam)
        cp=dict(x=round(cam[0],3),z=round(cam[1],3),eyeY=1.68,level=0,headingDegrees=round(heading,3),
                pitchDegrees=round(pitch,3),hfovDegrees=hfov)
        im=Image.open(path);im.thumbnail((2048,1536));im.save(OUT/(slug+'.webp'),quality=88)
        pictures.append(dict(id='jiufang-'+slug,name=title,kind='photo',date=record['date'],width=im.width,height=im.height,x=cp['x'],z=cp['z'],
                             lon=lon,lat=lat,originalGps=record['gps'],originalGpsAccuracy=record['gpsAccuracy'],url='/data/jiufang-streets/'+slug+'.webp',
                             source=record['source'],original=record['original'],author=record['author'],license=record['license'],licenseUrl=LICENSE,
                             headingDegrees=cp['headingDegrees'],comparison=cp,caption='2019 年 7 月 18 日。三组独立公交线路牌、时刻表箱及太阳能板位于候车廊端部，线路文字保留拍摄年代。'))
    write(OUT/'streets.json',dict(gantries=installed,ground=groundData))
    write(OUT/'views.json',dict(headingUnit='degrees',points=pictures))
    write(OUT/'sources.json',dict(photos=[info(photos[k][0]) for k in sorted(photos)],patches={k:dict(photo=v[0],cornersAt1200=v[1]) for k,v in PATCHES.items()},
        alignment=[dict(id=g['id'],framePairs=g['charts']) for g in SIGNS],carriagewaySource='https://www.openstreetmap.org/way/372796436'))
    credits([info(photos[k][0]) for k in sorted(photos)])
    print('Gantries',[(x['id'],x['center'],x['height'],x['passEstimates']) for x in installed]);print('Views',len(pictures),'sidewalk polygons',len(groundData['walk']),'OSM bus platforms',len(groundData['stops']))
if __name__=='__main__':main()
