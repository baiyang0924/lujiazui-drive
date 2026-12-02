"""从同一份开放街图原图提取明珠环分层网络和带位置的街道设施。"""
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(__file__).resolve().parents[1]
osm = ET.parse(root / 'data/raw/lujiazui.osm').getroot()
nodes = {n.get('id'): n for n in osm.findall('node')}
def tags(obj):
    return {e.get('k'): e.get('v') for e in obj.findall('tag')}
def xy(node):
    return [round((float(node.get('lon'))-121.498)*111320*math.cos(math.radians(31.2405)),2),
            round((31.2405-float(node.get('lat')))*110540,2)]
ways = {w.get('id'): ([p.get('ref') for p in w.findall('nd')],tags(w)) for w in osm.findall('way')}
ring = '48876367'
deck = {ring}
joints = set(ways[ring][0])
while True:
    connected = {wid for wid,(refs,t) in ways.items() if t.get('bridge')=='yes'
                 and t.get('highway') in ('footway','pedestrian') and joints.intersection(refs)}
    if connected <= deck:
        break
    deck.update(connected)
    joints.update(ref for wid in deck for ref in ways[wid][0])
walks = []
for wid,(refs,t) in ways.items():
    is_deck = wid in deck
    if is_deck:
        parts = [refs]
    elif t.get('highway')=='steps' and joints.intersection(refs):
        # 有的楼梯在半途接入桥面，必须从接点向两端分别降至街面。
        cuts = sorted({0,len(refs)-1,*[i for i,r in enumerate(refs) if r in joints]})
        parts = [refs[a:b+1] for a,b in zip(cuts,cuts[1:])]
    else:
        continue
    for chain in parts:
        if not is_deck and chain[0] not in joints:
            chain = list(reversed(chain))
        points = [xy(nodes[ref]) for ref in chain]
        cum = [0.]
        for a,b in zip(points,points[1:]):
            cum.append(cum[-1]+math.dist(a,b))
        heights = [7.2 if is_deck or chain[-1] in joints else round(7.2*(1-s/cum[-1]),3) for s in cum]
        walks.append({'id':'w'+wid,'kind':'ring' if wid==ring else ('deck' if is_deck else 'stairs'),
                      'width':9.1 if wid==ring else (5.2 if is_deck else 3.0),
                      'points':[[*p,h] for p,h in zip(points,heights)]})
classified = [('highway','traffic_signals'),('highway','crossing'),('railway','subway_entrance'),
              ('amenity','bench'),('highway','bus_stop'),('natural','tree')]
fixtures=[]
for nid,node in nodes.items():
    t=tags(node)
    kind=next((v for k,v in classified if t.get(k)==v),None)
    if kind is None: continue
    p=xy(node)
    if abs(p[0])>951.78 or abs(p[1])>829.05: continue
    fixtures.append({'id':'n'+nid,'kind':kind,'p':p,'name':t.get('name',''),'ref':t.get('ref','')})
laneTags={}
for wid,(_,t) in ways.items():
    if not t.get('highway'): continue
    info={key:t[key] for key in ('oneway','lanes','turn:lanes','junction') if key in t}
    if info: laneTags['w'+wid]=info
out={'roadAttributes':laneTags,'source':'© OpenStreetMap contributors, ODbL 1.0','walkways':walks,'fixtures':fixtures}
(root/'public/data/street-details.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print(len(walks),'段桥面与楼梯',len(fixtures),'个街道节点')
