"""根据可核实的街景特征，把实体围墙与人行护栏分段配准至米制道路几何。"""
import json
from math import atan2, ceil
from pathlib import Path
from shapely.geometry import LineString, Point
from shapely.ops import substring

EVIDENCE = Path(__file__).resolve().parents[1] / 'public/data/jiufang-survey/barrier-evidence.json'

def registered_barriers(world):
    evidence = json.loads(EVIDENCE.read_text('utf8'))
    roads = {road['id']: road for road in world['roads']}
    def road(id):
        return LineString(roads[id]['points'])

    walls, rails, views = [], [], []
    def register(collection, id, kind, name, line, height, width, refs, **style):
        points = [[round(x, 2), round(z, 2)] for x,z in line.coords]
        record = dict(id=id, kind=kind, label=name, p=points, height=height, width=width,
                      length=round(LineString(points).length, 1), construction='street-observed',
                      source=evidence[refs[0]]['url'], evidence=refs, **style)
        record['precision'] = '款式、道路一侧及入口关系按街景辨认，距路缘距离、端点、间距与高度按开源地形估配，未实测。'
        collection.append(record)
        return LineString(points)

    def viewpoint(id, name, line, at, offset, ahead, hint):
        station = line.interpolate(at, normalized=True)
        # 机位位于可站立一侧，视线沿围栏斜向前方。
        step = line.project(station)
        before, after = line.interpolate(max(0,step-.15)), line.interpolate(min(line.length,step+.15))
        dx,dz = after.x-before.x, after.y-before.y
        norm = (dx*dx+dz*dz)**.5
        x,z = station.x-dz*offset/norm, station.y+dx*offset/norm
        look = line.interpolate(max(0,min(line.length, step+ahead)))
        views.append(dict(id=id, name=name, hint=hint, x=round(x,2), z=round(z,2),
                          heading=round(atan2(look.x-x,z-look.y),5), tilt=.035, fov=67, level=0, cleanView=True))

    outside,inside=road('w1174263096'),road('w759951873')
    def between(from_m,to_m):
        # 开源地块边界正好压在车道上。现场黑铁围栏位于两条路之间，靠近较窄的东侧院路。
        count=ceil((to_m-from_m)/4)
        pts=[]
        for i in range(count+1):
            p=outside.interpolate(from_m+(to_m-from_m)*i/count)
            q=inside.interpolate(inside.project(p))
            pts.append((p.x*.4+q.x*.6,p.y*.4+q.y*.6))
        return LineString(pts).simplify(.12)
    for id,from_m,to_m,refs in [
        ('west-south',76,181,['southwest','portal']),
        ('west-middle',190,385,['west','portal','hedge']),
        ('west-north',394,outside.length,['north','hedge','east-turn'])]:
        line=register(walls,id,'ashlar-grille','九街坊西北界 · 米色石柱黑铁栏',between(from_m,to_m),2.03,.36,refs,
                      hedgeSide=-1,exterior=True)
        if id=='west-middle':
            viewpoint('jiufang-west-wall','九街坊西侧 · 石柱铁栏',line,.38,2.95,7,'从院内沿石柱黑铁栏往北走，可在西侧门房穿到平行支路')
    # 北侧转角处实心墙脚抬高，上部只留较矮铁栏。
    p=walls[-1]['p'][-1]
    register(walls,'north-stone','high-plinth','九街坊北界 · 乌色矮栏与高石墙脚',
                  LineString([p,[7654.75,-1867.66],[7674.48,-1858.70],[7695.22,-1849.78]]),1.89,.38,['east-turn','north'],exterior=True)
    register(walls,'785-solid','yellow-render','785弄沿街 · 黄色抹面墙与深色勒脚',
                    LineString([[7797.74,-1788.79],[7807.41,-1798.15],[7836.72,-1826.59],[7848.95,-1837.54]]),
                    1.86,.32,['yellow-north','yellow-south'],exterior=True,hedgeSide=1)
    # 拍摄车道与人行道之间的侧向视角同时能看到围墙、停车监管牌与绿篱间的行人通道。
    views.append(dict(id='jiufang-yellow-wall',name='785弄沿金杨路 · 黄色围墙',
                      hint='从街侧辨认黄色墙身、深色压顶、路侧停车监管牌和人行通道',
                      x=7851.60,z=-1828.60,heading=-1.22,tilt=.015,fov=73,level=0,cleanView=True))
    # 两条单向车道的道路点顺序相反，正偏移各自落到外侧路缘。
    northbound,southbound=road('w11641426'),road('w39753246')
    def curb(center, a, b, setback):
        return substring(center,center.project(Point(a)),center.project(Point(b))).offset_curve(setback)
    register(rails,'jinqiao-green','green-flat','金桥国际沿张杨路 · 绿色平顶人行护栏',
        curb(southbound,[7447,-1947],[7352,-1861],7.31),.99,.09,['mall-green','mall-south'],curbPaint=True)
    westarch=register(rails,'jinqiao-arch','silver-arch','金桥国际路口 · 灰白弧顶人行护栏',
        curb(southbound,[7470.5,-1970.8],[7448,-1947.8],7.31),1.00,.10,['mall-arch','mall-green'],curbPaint=True)
    # 中央安全岛坡口的坐标是 [7497.08,-1962.79]，弧顶栏在横道及两端坡口前断开。
    eastarch=register(rails,'jiujin-arch','silver-arch','久金广场张杨路侧 · 斑马线西端护栏',
        curb(northbound,[7467.5,-1928.5],[7494,-1959.35],7.31),.99,.10,['jiujin'])
    register(rails,'jiujin-corner','silver-arch','久金广场金桥路侧 · 斑马线东端护栏',
        curb(northbound,[7500.5,-1966.6],[7506.5,-1973.3],7.31),.99,.10,['jiujin'])
    viewpoint('jinqiao-sidewalk-rail','金桥国际 · 张杨路人行护栏',westarch,.73,3.55,-10,
              '站在商场一侧的人行道，沿灰白弧顶护栏看向路口斑马线')
    # 原机位朝向商场和自行车停车带，步行视角可直观比较路缘铁栏的颜色和形状。
    source=evidence['mall-green']
    views.append(dict(id='jinqiao-green-rail',name='金桥国际 · 沿街绿色护栏',
                      hint='对照商场前的绿色钢栏、行道树与成排非机动车',
                      x=source['x'],z=source['z'],heading=-.524,tilt=.018,fov=72,level=0,cleanView=True))
    viewpoint('jiujin-sidewalk-rail','久金广场 · 过街护栏',eastarch,.64,3.55,9,
              '沿张杨路东南侧人行道走到斑马线开口')
    origin=Point(7530.83,-1412.82)
    near=min((LineString(r['points']) for r in roads.values() if r.get('name')=='金杨路'), key=origin.distance)
    # 统一朝东北的道路里程方向，以便在西北侧人行道布置护栏。
    if near.coords[-1][1]>near.coords[0][1]: near=LineString(list(near.coords)[::-1])
    s=near.project(origin)
    front=substring(near,max(0,s-9.5),s+3.4).offset_curve(-7.17)
    shop=register(rails,'jinyang-shop-bikes','green-arch','金杨路沿街铺面 · 非机动车停车处的绿色弧栏',
                  front,.87,.10,['shops'])
    viewpoint('jinyang-shop-rail','金杨路 · 街铺人行栏',shop,.62,-3.45,-5,'由商铺一侧观察绿色护栏和沿街停车开口')
    return walls,rails,views
