"""Build continuous street, pavement and paint polygons from the released OSM extraction. Requires Shapely 2."""
import json
import math
import re
import xml.etree.ElementTree as ET
from collections import defaultdict, Counter
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely import get_parts

root=Path(__file__).resolve().parents[1]
def read(name):
    return json.loads((root/'public/data'/name).read_text(encoding='utf8'))
w=read('world.json')
grades={e['id'] for e in read('grade-roads.json')['ways']}
details=read('street-details.json')
bridges={e['id'] for e in details['walkways']+read('skywalks.json')['walkways']}
raw=ET.parse(root/'data/raw/lujiazui.osm')
def tags(e):
    return {t.get('k'):t.get('v') for t in e.findall('tag')}
ways={'w'+e.get('id'):(tags(e),[n.get('ref') for n in e.findall('nd')]) for e in raw.findall('way')}
nodes={e.get('id'):((float(e.get('lon'))-121.498)*111320*math.cos(math.radians(31.2405)),(31.2405-float(e.get('lat')))*110540) for e in raw.findall('node')}
limits=w['meta']['bounds']
aoi=box(limits['minX'],limits['minZ'],limits['maxX'],limits['maxZ'])
walk={'footway','pedestrian','steps','cycleway','path','bridleway'}
lines=[]
degrees=defaultdict(set)
radius=defaultdict(float)
materials=defaultdict(list)
outlines=[]
counts=Counter()
for r in w['roads']:
    key=re.match(r'w\d+',r['id']).group()
    if key in grades or key in bridges or r.get('bridge'):continue
    t=ways[key][0]
    line=LineString(r['points']); width=r['width']; road=r['type'] not in walk
    if road:
        kind='avenue' if r['name']=='世纪大道' else 'ring' if r['name']=='陆家嘴环路' else 'east' if r['name']=='陆家嘴东路' else 'ring' if r['name']=='陆家嘴环岛' else 'asphalt_04'
        if kind in ('east','ring') and line.distance(Point(606.76,178.08))<13 and line.length<115:kind='junction'
        if t.get('surface') in ('concrete','paving_stones'):kind='pavement_03'
        for a,b in zip(r['points'],r['points'][1:]):
            for p,q in [(tuple(a),tuple(b)),(tuple(b),tuple(a))]:
                degrees[p].add(q);radius[p]=max(radius[p],width*.5)
        counts['drivableSegments']+=1
    else:
        kind='path-asphalt' if t.get('surface')=='asphalt' else 'footway'
    if t.get('surface'):counts['surfaceTagged']+=1
    if t.get('lanes'):counts['lanesTagged']+=1
    foot=line.buffer(width/2,quad_segs=4)
    materials[kind].append(foot)
    if road and width>=7 and t.get('sidewalk') not in ('none','no','separate') and r['type'] not in ('motorway','motorway_link','trunk_link'):
        outlines.append(line.buffer(width/2+2.4,quad_segs=4))
    lines.append((r,t,line,width,road,kind))
# A physical intersection is defined by three distinct outgoing road edges, even when OSM splits a street at the node.
junctions={p:radius[p]+1.1 for p,n in degrees.items() if len(n)>=3}
mask=unary_union([Point(p).buffer(rad,quad_segs=6) for p,rad in junctions.items()])
driving=unary_union([g for kind,gs in materials.items() if kind not in ('footway','path-asphalt') for g in gs])
buildings=unary_union([Polygon(b['footprint'],b.get('holes',[])).buffer(0) for b in w['buildings']+read('building-audit.json')['buildings'] if b.get('footprint')])
water=unary_union([Polygon(r).buffer(0) for a in w['water'] for r in a['polygons']])
footways=unary_union(materials['footway']+materials['path-asphalt'])
sidewalk=unary_union(outlines).difference(driving).difference(buildings).difference(water)
parks=unary_union([Polygon(p['footprint'],p.get('holes',[])).buffer(0) for p in w['parks']])
lots=[]
for t,refs in ways.values():
    if len(refs)<4 or refs[0]!=refs[-1] or not all(r in nodes for r in refs):continue
    mapped=t.get('landuse') in ('residential','commercial','retail','industrial') or t.get('amenity')=='parking' or t.get('highway')=='pedestrian' and t.get('area')=='yes'
    if mapped:
        lots.append(Polygon([nodes[r] for r in refs]).buffer(0))
lot=unary_union(lots).intersection(aoi).difference(unary_union([driving,sidewalk,footways,buildings,water,parks]))
def polylist(g):
    if g.geom_type=='Polygon':yield g
    elif hasattr(g,'geoms'):
        for p in g.geoms:yield from polylist(p)
def coords(r):return [[round(x,2),round(z,2)] for x,z in list(r.coords)[:-1]]
surfaces={}
def polygons(key,g):
    g=g.intersection(aoi)
    if g.is_empty:return
    # Divide long multipolygons into small cells before triangulation in Three.js.
    result=[]
    x0,z0,x1,z1=g.bounds
    for x in range(math.floor(x0/160),math.ceil(x1/160)):
        for z in range(math.floor(z0/160),math.ceil(z1/160)):
            for part in polylist(g.intersection(box(x*160,z*160,(x+1)*160,(z+1)*160))):
                if part.area>.07:
                    result.append([coords(part.exterior),*[coords(hole) for hole in part.interiors]])
    surfaces[key]=result

covered=Polygon()
for key in ['junction','avenue','east','ring','pavement_03','asphalt_04']:
    area=unary_union(materials[key])
    polygons(key,area.difference(covered))
    covered=covered.union(area)
polygons('path-asphalt',unary_union(materials['path-asphalt']).difference(unary_union([driving,water])))
# Paired photo evidence on the north side of Dongchang Road, from the Pucheng Road corner to the map edge.
shop_walk=LineString([(761.5,697),(790,686),(826,671),(875,652),(927,633),(952,623)]).buffer(6,cap_style='flat').difference(unary_union([driving,water,buildings]))
polygons('dongchang-paving',shop_walk)
polygons('footway',unary_union([sidewalk,*materials['footway']]).difference(unary_union([driving,water,shop_walk,unary_union(materials['path-asphalt'])])))
polygons('courtyard',lot.difference(shop_walk))
# Store exposed curb boundaries only, with openings at mapped pedestrian crossings.
cuts=unary_union([Point(f['p']).buffer(3.2) for f in details['fixtures'] if f['kind']=='crossing'])
curb=sidewalk.boundary.intersection(driving.boundary.buffer(.04)).difference(cuts).intersection(aoi)
def linear(g):
    if g.geom_type=='LineString':yield g
    elif hasattr(g,'geoms'):
        for part in g.geoms:yield from linear(part)
def points(l):return [[round(x,2),round(z,2)] for x,z in l.coords]
curbs=[points(s) for s in linear(curb) if s.length>.4]
paint=[]
for r,t,line,width,road,kind in lines:
    if not road or width<7:continue
    lanes=int(t['lanes']) if t.get('lanes','').isdigit() else max(1,round(width/3.5))
    one=t.get('oneway') in ('yes','-1','1') or t.get('junction')=='roundabout'
    offsets=[(-width/2+.28,'edge'),(width/2-.28,'edge')]
    for n in range(1,lanes):
        offset=width*(n/lanes-.5)
        offsets.append((offset,'yellow' if not one and n==lanes//2 else 'dash'))
    for offset,style in offsets:
        trace=line.offset_curve(offset,quad_segs=4) if abs(offset)>.005 else line
        for s in linear(trace.difference(mask).intersection(aoi)):
            if s.length>.6:paint.append([style,points(s)])
out=dict(source='© OpenStreetMap contributors · ODbL 1.0',counts=dict(counts,junctions=len(junctions),mappedParcels=len(lots)),
    surfaces=surfaces,curbs=curbs,paint=paint,roadMaterial={r['id']:kind for r,t,line,width,road,kind in lines if road})
(root/'public/data/road-surfaces/geometry.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(out['counts'],{k:len(v) for k,v in surfaces.items()},len(curbs),len(paint))
