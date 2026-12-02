"""Derive additional public bridges and their connected stairs from the same OSM snapshot."""
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]
osm=ET.parse(root/'data/raw/lujiazui.osm')
nodes={n.get('id'):[round((float(n.get('lon'))-121.498)*111320*math.cos(math.radians(31.2405)),2),round((31.2405-float(n.get('lat')))*110540,2)] for n in osm.findall('node')}
ways={'w'+w.get('id'):([e.get('ref') for e in w.findall('nd')],{t.get('k'):t.get('v') for t in w.findall('tag')}) for w in osm.findall('way')}
base=json.loads((root/'public/data/street-details.json').read_text(encoding='utf8'))
original={w['id'] for w in base['walkways']}
types={'footway','pedestrian','cycleway','path'}
decks={key for key,(refs,t) in ways.items() if t.get('highway') in types and (t.get('bridge')=='yes' or t.get('layer')=='1') and not t.get('indoor') and any(abs(nodes[n][0])<952 and abs(nodes[n][1])<830 for n in refs)}
joints=defaultdict(set)
for key in decks:
    for n in ways[key][0]:joints[n].add(key)
# Connected deck components share elevation at common nodes. Heights outside the measured ring are engineering estimates.
heights={}; later=set(decks)
while later:
    component={later.pop()};stack=list(component)
    while stack:
        k=stack.pop()
        for n in ways[k][0]:
            for a in joints[n]&later:
                component.add(a);later.remove(a);stack.append(a)
    if component&original:height=7.2
    elif 'w328910842' in component:height=7.2
    elif any(ways[k][1].get('highway')=='cycleway' for k in component):height=1.65
    elif 'w166332796' in component:height=6.2
    elif any(k.startswith(('w160074','w448072','w306811')) for k in component):height=4.4
    else:height=2.8
    heights.update(dict.fromkeys(component,height))
heightsAt={n:max(heights[k] for k in ws) for n,ws in joints.items()}
ground_nodes={n for k,(refs,t) in ways.items() if t.get('highway') in types and k not in decks and t.get('tunnel')!='yes' and t.get('location')!='underground' and t.get('layer','0')=='0' for n in refs}
paths=[]
def add(key,refs,y,width,kind,canopy=False):
    paths.append({'id':key,'kind':kind,'width':width,'canopy':canopy,'points':[[*nodes[n],round(h,3)] for n,h in zip(refs,y)]})
for key in sorted(decks-original):
    refs,t=ways[key]
    if key in ('w448100603','w448100604'):continue # Included in the dedicated Oriental Pearl entrance-plaza mesh.
    canopy=key in ('w328910842','w520629580')
    width=6 if canopy else 3.3 if t.get('highway')=='cycleway' else 3.6
    add(key,refs,[heights[key]]*len(refs),width,'deck',canopy)
    if heights[key]<=2.8:
        # The bank paths meet these short crossings at real shared OSM nodes.
        p=paths[-1]['points'];expanded=[p[0]]
        for a,b in zip(p,p[1:]):
            dist=math.dist(a[:2],b[:2]);count=max(1,math.ceil(dist/1.8))
            for i in range(1,count+1):expanded.append([round(a[j]+(b[j]-a[j])*i/count,2) for j in range(3)])
        cumulative=[0]
        for a,b in zip(expanded,expanded[1:]):cumulative.append(cumulative[-1]+math.dist(a[:2],b[:2]))
        for point,distance in zip(expanded,cumulative):
            if refs[0] in ground_nodes:point[2]=min(point[2],round(distance*.13,3))
            if refs[-1] in ground_nodes:point[2]=min(point[2],round((cumulative[-1]-distance)*.13,3))
        paths[-1]['points']=expanded
for key,(refs,t) in ways.items():
    if key in original or t.get('highway')!='steps' or not any(n in joints for n in refs):continue
    cuts=sorted({0,len(refs)-1,*[i for i,n in enumerate(refs) if n in joints]})
    for a,b in zip(cuts,cuts[1:]):
        chain=refs[a:b+1];dist=[0]
        for u,v in zip(chain,chain[1:]):dist.append(dist[-1]+math.dist(nodes[u],nodes[v]))
        if not dist[-1]:continue
        h0,h1=heightsAt.get(chain[0],0),heightsAt.get(chain[-1],0)
        add(key,chain,[h0+(h1-h0)*d/dist[-1] for d in dist],3,'stairs')
out={'source':'© OpenStreetMap contributors · ODbL 1.0','walkways':paths}
(root/'public/data/skywalks.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(paths),'additional bridge / stair segments')
