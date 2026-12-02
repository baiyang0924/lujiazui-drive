"""从陆家嘴同版 OSM 提取公共地下交通与端点，沿连通图拟合可通行的纵断面。"""
from collections import defaultdict
import heapq
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
doc = ET.parse(ROOT / 'data/raw/lujiazui.osm').getroot()
world = json.loads((ROOT / 'public/data/world.json').read_text(encoding='utf8'))
nodes = {n.get('id'): n for n in doc.findall('node')}
def tags(element):
    return {t.get('k'): t.get('v') for t in element.findall('tag')}

def coordinates(node):
    return ((float(node.get('lon')) - 121.498)*111320*math.cos(math.radians(31.2405)),
            (31.2405-float(node.get('lat')))*110540)

def inside(x,z,ring):
    hit=False
    for a,b in zip(ring,ring[1:]+ring[:1]):
        if (a[1]>z)!=(b[1]>z) and x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]:
            hit=not hit
    return hit

river = max((ring for area in world['water'] for ring in area['polygons']), key=len)
# 仅保留直接衔接有顶隧道的敞开引道。街面汇入同名道路时结束。
approaches = set('49219225 1298040494 71316407 71316421 71316424 71316426 71316429 71316432 71316437 71316443 71316453 71316455 71316462 71316465 289722808 51296826 10689649'.split())
station = set('553692644 553692645 553692646 553692647 553692649 553692650 553692651'.split())
closed = {'51296825','10689649'}
public_names = {'人民路隧道','新建路隧道','延安东路隧道','陆家嘴环路地道','银城中路地道','银城中路出口','浦东大道地道','外滩隧道'}
position, anchors, adjacent, endways = {}, {}, defaultdict(list), defaultdict(set)
records = []
for w in doc.findall('way'):
    wid,t = w.get('id'),tags(w)
    walk = wid in station
    if not (walk or wid in approaches or wid in closed or (t.get('name') in public_names and t.get('tunnel')=='yes')):
        continue
    refs=[k.get('ref') for k in w.findall('nd')]
    if not any(abs(coordinates(nodes[n])[0])<1050 and abs(coordinates(nodes[n])[1])<930 for n in refs):
        continue
    kind = 'passage' if walk else ('approach' if wid in approaches else 'bore')
    lanes = int(t.get('lanes', 2))
    width = 4.0 if walk else lanes*3.35+1.3
    layer = abs(int(t.get('layer',-1)))
    name = '陆家嘴站地下通道' if walk else ('银城中路应急通道' if wid in closed else t['name'])
    record = dict(id='w'+wid,name=name,kind=kind,width=round(width,2),lanes=0 if walk else lanes,mode='walk' if walk else 'drive',level=-layer)
    if wid in closed: record['closed']=True
    chain = [refs[0]]
    for i,(a,b) in enumerate(zip(refs,refs[1:])):
        pa,pb = coordinates(nodes[a]),coordinates(nodes[b])
        position[a],position[b]=pa,pb
        steps=max(1,math.ceil(math.dist(pa,pb)/7.5))
        prev=a
        for step in range(1,steps+1):
            key=b if step==steps else f'{wid}:{i}:{step}'
            p=tuple(x+(y-x)*step/steps for x,y in zip(pa,pb))
            position[key]=p
            length=math.dist(position[prev],p)
            slope=.20 if walk else .063
            adjacent[prev].append((key,length*slope))
            adjacent[key].append((prev,length*slope))
            prev=key; chain.append(key)
    for key in chain:
        x,z=position[key]
        desired=4 if walk else (24 if inside(x,z,river) else layer*6.65)
        # 进口匝道与主线不同 layer 共用节点时，用较深主线的标高。
        anchors[key]=max(anchors.get(key,0),desired)
    for key in [refs[0],refs[-1]]: endways[key].add(wid)
    # 地铁出入口 OSM 节点是能从地面进入的端点，通道本身不涉及检票区及站台。
    exits=[]
    if walk:
        for key in chain:
            if key in nodes and tags(nodes[key]).get('railway')=='subway_entrance':
                exits.append([key,tags(nodes[key]).get('ref','')])
    records.append((record,chain,exits))

for record,chain,exits in records:
    if record['kind']=='approach':
        joins = [key for key in [chain[0],chain[-1]] if len(endways[key])==1]
        for key in joins: anchors[key]=0
        if len(joins)==1:
            path=chain if chain[0]==joins[0] else chain[::-1]
            total=sum(math.dist(position[a],position[b]) for a,b in zip(path,path[1:]))
            distance=0
            for a,b in zip(path,path[1:]):
                distance+=math.dist(position[a],position[b])
                anchors[b]=min(anchors[b],6.65*distance/total)
    for key,n in exits: anchors[key]=0

# 浦东大道西行主线的匝道由 -2 层接至银城中路北行 -1 层。端点也是两条主线的节点。
for record,chain,_ in records:
    if record['id']!='w436828155': continue
    lengths=[0.]
    for a,b in zip(chain,chain[1:]): lengths.append(lengths[-1]+math.dist(position[a],position[b]))
    for key,along in zip(chain,lengths): anchors[key]=13.30-6.65*along/lengths[-1]

queue=[(d,key) for key,d in anchors.items()]
heapq.heapify(queue)
while queue:
    depth,key=heapq.heappop(queue)
    if anchors[key]!=depth: continue
    for neighbor,rise in adjacent[key]:
        if depth+rise<anchors[neighbor]:
            anchors[neighbor]=depth+rise
            heapq.heappush(queue,(anchors[neighbor],neighbor))

for record,chain,_ in records:
    if record['kind']!='approach': continue
    lengths=[0.]
    for a,b in zip(chain,chain[1:]): lengths.append(lengths[-1]+math.dist(position[a],position[b]))
    start,end=anchors[chain[0]],anchors[chain[-1]]
    # 东泰路东侧实拍显示地面交叉口和斑马线位于下沉段之前。
    flat=49.0 if record['id']=='w71316437' else 0
    for key,along in zip(chain,lengths): anchors[key]=start+(end-start)*max(0,along-flat)/(lengths[-1]-flat)

ways=[]
for record,chain,exits in records:
    p=[[round(position[key][0],2),round(position[key][1],2),round(-anchors[key],3) or 0] for key in chain]
    # 保留一圈上下文。不跨过地图之外连结两段折线。
    parts=[];current=[]
    for a,b in zip(p,p[1:]):
        if any(abs(q[0])<1002 and abs(q[1])<881 for q in [a,b]):
            if not current: current.append(a)
            current.append(b)
        elif current: parts.append(current);current=[]
    if current: parts.append(current)
    for idx,part in enumerate(parts):
        row={**record,'points':part}
        if exits: row['entrances']=[[*[round(c,2) for c in position[key]],n] for key,n in exits]
        ways.append(row)
result={'source':'© OpenStreetMap contributors, ODbL 1.0','profile':'工程近似高程，中心线、分层、隧道端点与地铁出入口来自 OSM','ways':ways}
# 2、3 号口在同一座五层建筑内。地面足道与建筑外墙共用的 OSM 节点即外门。
raw={w.get('id'):[n.get('ref') for n in w.findall('nd')] for w in doc.findall('way')}
wall=set(raw['160165834'])
result['doorways']=[]
for wid in ('553692652','553692653'):
    path=raw[wid]
    at=lambda key:[round(v,2) for v in coordinates(nodes[key])]
    result['doorways'].append({'building':'w160165834','way':'w'+wid,
        'door':at(next(n for n in path if n in wall)),'path':[at(n) for n in path]})
(ROOT/'public/data/grade-roads.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(ways),'ways',sum(len(w['points']) for w in ways),'vertices')
