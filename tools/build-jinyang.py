"""Build the Jinyang district from OSM and the project's offline Overture/CNBH tiles.
Requires Shapely 2, mapbox-vector-tile, requests, rasterio, Pillow, pyproj, numpy and Node with tools/maps dependencies.
"""
import collections
import gzip
import json
import math
import re
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import mapbox_vector_tile
from shapely import make_valid
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import transform, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data/raw/jinyang'
OUT = ROOT / 'public/data/jinyang'
ATLAS = ROOT / 'public/shanghai/data'
PUBLIC_MAP = 'https://api.openstreetmap.org/api/0.6/map?bbox=121.5680,31.2465,121.5872,31.2650'
RAW.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
if not (RAW/'jinyang.osm').exists():
    req = urllib.request.Request(PUBLIC_MAP, headers={'User-Agent':'JinyangGeography/1.0 (offline map)'})
    with urllib.request.urlopen(req, timeout=90) as response:
        (RAW/'jinyang.osm').write_bytes(response.read())
subprocess.run(['node',str(ROOT/'tools/build-jinyang-base.mjs')],check=True)
world = json.loads((RAW/'base.json').read_text(encoding='utf8'))
osm = ET.parse(RAW/'jinyang.osm')
meta = world['meta']
bounds = meta['bounds']
area = box(bounds['minX'],bounds['minZ'],bounds['maxX'],bounds['maxZ'])
scale = 111320*math.cos(math.radians(31.2405))
def project(lon,lat):
    return (lon-121.498)*scale,(31.2405-lat)*110540
def tags(element): return {n.get('k'):n.get('v') for n in element.findall('tag')}
def rounded(p): return [round(a,2) for a in p]
def ring(coords): return [rounded(p) for p in list(coords)[:-1]]
def polygons(geom):
    if geom.geom_type=='Polygon' and geom.area>1: yield geom
    elif hasattr(geom,'geoms'):
        for part in geom.geoms: yield from polygons(part)
def pack(poly):
    return dict(footprint=ring(poly.exterior.coords),holes=[ring(r.coords) for r in poly.interiors])
def limit(poly):return make_valid(poly).intersection(area)
def resh(obj):return Polygon(obj['footprint'],obj.get('holes',[])).buffer(0)
def num(s):
    m=re.match(r'[-+]?\d+([.,]\d+)?',str(s or ''))
    return float(m.group().replace(',','.')) if m else None

nodes = {n.get('id'): project(float(n.get('lon')),float(n.get('lat'))) for n in osm.findall('node')}
ways = {w.get('id'):(tags(w),[n.get('ref') for n in w.findall('nd')]) for w in osm.findall('way')}
def rt(road):return ways[road['id'].split('-')[0][1:]][0]
def xyrefs(refs):return [nodes[n] for n in refs]
motor = {'trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','residential','unclassified','living_street','service'}
sidewalks = {'primary','secondary','tertiary','unclassified','residential'}
cyclefoot = {'pedestrian','footway','cycleway','steps','path','track'}
data = dict(surfaces={}, estates=[], fixtures=[],railings=[],decks=[],trees=[])
estates, greens = [], []
for wid,(t,refs) in ways.items():
    if refs[0]!=refs[-1] or len(refs)<4:continue
    use=t.get('landuse') or t.get('leisure') or t.get('natural')
    if use not in ('residential','commercial','school','meadow','pitch','playground','grass','garden','park','industrial'):continue
    for geom in polygons(limit(Polygon(xyrefs(refs)))):
        if use in ('residential','commercial','industrial') or t.get('amenity') in ('school','kindergarten'):
            estates.append((geom,t.get('name',''),use,'w'+wid))
            data['estates'].append(dict(id='w'+wid,name=t.get('name',''),kind=use,**pack(geom)))
        if use in ('meadow','pitch','playground') and not any(p['id']=='w'+wid for p in world['parks']):
            world['parks'].append(dict(id='w'+wid,name=t.get('name',''),kind=use,**pack(geom)))
        elif use in ('garden','park','grass'):
            for p in world['parks']:
                if p['id']=='w'+wid:p['kind']=use
estate_tree=STRtree([v[0] for v in estates])
def estate_at(p):
    values=[estates[i] for i in estate_tree.query(p,predicate='intersects')]
    return min(values, key=lambda v:v[0].area) if values else None

# The source has non-street paths and steps which the original CBD importer omits.
for wid,(t,refs) in ways.items():
    if t.get('highway') not in ('steps','track','path') or t.get('tunnel')=='yes':continue
    geom=LineString(xyrefs(refs)).intersection(area)
    parts=geom.geoms if hasattr(geom,'geoms') else [geom]
    for i,g in enumerate(parts):
        if g.geom_type=='LineString' and g.length>.5:
            world['roads'].append(dict(id='w'+wid+(f'-{i}' if i else ''),name=t.get('name',''),type=t['highway'],width=num(t.get('width')) or 2.1,bridge=t.get('bridge')=='yes',points=[rounded(p) for p in g.coords]))
rd_lines=[]; paint_masks=[]; walk_mats=[]; cycle_mats=[]; sidewalks_geom=[]; ground_nodes=set()
bridges={}; end_heights=collections.defaultdict(list)
for r in world['roads']:
    t=rt(r);h=r['type'];r['oneway']=t.get('oneway') in ('yes','1','-1')
    lanes=num(t.get('lanes'))
    if lanes:r['lanes']=int(lanes)
    r['layer']=max(0,int(num(t.get('layer')) or 0))
    if 'turn:lanes' in t:r['turnLanes']=t['turn:lanes']
    if 'access' in t:r['access']=t['access']
    explicit=num(t.get('width'));std=r['width']
    if h.endswith('_link') and not lanes:std=4.9 if r['oneway'] else 7.4
    if h in ('trunk','primary','secondary') and r['oneway'] and not lanes:std={'trunk':13.4,'primary':9.8,'secondary':8.7}[h]
    if t.get('service') in ('driveway','parking_aisle'):std=3.5
    r['width']=round(explicit if explicit and .55<explicit<65 else std,2)
    base=r['id'].split('-')[0][1:];refs=ways[base][1]
    line=LineString(r['points']);roadbed=line.buffer(r['width']/2,cap_style=2,join_style=1)
    if r['bridge']:
        if base not in bridges:
            full=LineString(xyrefs(refs))
            high=r['type'].startswith(('trunk','motorway')) and (r['name']=='中环路' or r['layer']>=2 or h.endswith('_link'))
            profile=(4.7+(max(1,r['layer'])-1)*4.9) if high else 2.5
            if high and r['name']=='中环路':profile=max(10.0,profile)
            bridges[base]=(full,refs,r,profile)
            for n in (refs[0],refs[-1]):end_heights[n].append(profile)
        # Bridge footprints are open below the elevated roads.
        continue
    ground_nodes.update(refs)
    if h in motor:
        rd_lines.append(roadbed);paint_masks.append(roadbed)
        if h in sidewalks and t.get('sidewalk') not in ('no','none','separate'):
            sw=2.8 if h in ('primary','secondary') else (1.45 if h=='residential' else 2.1)
            sidewalks_geom.append(line.buffer(r['width']/2+sw,cap_style=2,join_style=1))
    elif h=='cycleway':cycle_mats.append(roadbed)
    else:walk_mats.append(roadbed)
# Generate deck elevations on original segments, then interpolate each clipped piece.
# Layer is a stacking order. Deck elevations are modeled, not an OSM surveyed height.
node_y={n:0 if n in ground_nodes else sum(v)/len(v) for n,v in end_heights.items()}
for r in world['roads']:
    if not r['bridge']:continue
    base=r['id'].split('-')[0][1:];full,refs,record,target=bridges[base]
    y0,y1=node_y[refs[0]],node_y[refs[-1]]
    scale_len=full.length
    def height(d):
        # A short river crossing needs a gentle camber even if both abutments are ground nodes.
        linear=y0+(y1-y0)*d/scale_len
        clearance=min(target,y0+.055*d,y1+.055*(scale_len-d))
        y=max(0,linear,clearance)
        # The station photos show a single-level span in the northwest approach. Layer 5 is the
        # vertical order at Jinqiao Interchange, farther southeast, not a constant 24 m bridge.
        px,pz=full.interpolate(d).coords[0]
        dist_station=math.hypot(px-7547,pz+2005)
        blend=min(1,max(0,(dist_station-95)/515))
        blend=blend*blend*(3-2*blend)
        return min(y,10.0+14.3*blend)
    parts=r['points'];pts=[]
    for a,b in zip(parts,parts[1:]):
        dist=math.dist(a,b); count=max(1,math.ceil(dist/7))
        for i in range(count):
            p=(a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count)
            pts.append(rounded([*p,height(full.project(Point(p)))]))
    p=parts[-1];pts.append(rounded([*p,height(full.project(Point(p)))]))
    data['decks'].append(dict(id=r['id'],name=r['name'],type=r['type'],layer=r['layer'],lanes=r.get('lanes'),width=r['width'],oneway=r['oneway'],p=pts))

roads_geom=unary_union(paint_masks).intersection(area)
water=unary_union([Polygon(w['polygons'][0],w['holes']).buffer(0) for w in world['water']])
original_poly=[resh(b) for b in world['buildings']]
osm_tree=STRtree(original_poly)
index=json.loads((ATLAS/'index.json').read_text(encoding='utf8'))
n=16384
def txy(lon,lat):return int((lon+180)/360*n),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*n/2)
w,s,e,north=meta['bbox']; xa,ya=txy(w,north);xb,yb=txy(e,s);footprints=collections.defaultdict(list);attributes={}
for x in range(xa,xb+1):
    for y in range(ya,yb+1):
        tile=index['index'].get(f'buildings/14/{x}/{y}')
        if not tile:continue
        i,start,size=tile
        with (ATLAS/'packs'/index['packs'][i]).open('rb') as f:f.seek(start);bits=f.read(size)
        layer=mapbox_vector_tile.decode(gzip.decompress(bits),default_options={'y_coord_down':True}).get('building')
        if not layer:continue
        extent=layer['extent']
        def tile_point(u,v):
            lon=(x+u/extent)/n*360-180
            lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+v/extent)/n))))
            return project(lon,lat)
        for f in layer['features']:
            p=f['properties']; geom=transform(tile_point,shape(f['geometry'])).buffer(0)
            if not geom.intersects(area):continue
            key=p['id'];footprints[key].append(geom)
            if key not in attributes or p.get('height') and not attributes[key].get('height'):attributes[key]=p
additions=[];matches={}
for key,parts in footprints.items():
    p=attributes[key]
    for j,g in enumerate(polygons(limit(unary_union(parts)))):
        if g.area<8:continue
        hits=osm_tree.query(g,predicate='intersects'); overlaps=[]
        for i in hits:
            a=original_poly[i];inter=g.intersection(a).area
            if inter>.5:overlaps.append((inter,i))
        shares_osm=sum(z[0] for z in overlaps)/g.area
        for inter,i in overlaps:
            union_area=g.area+original_poly[i].area-inter;iou=inter/union_area
            if iou>.52 and p.get('height') and (i not in matches or matches[i][0]<iou):
                matches[i]=(iou,p)
        if shares_osm>.13 or any(inter/original_poly[i].area>.26 for inter,i in overlaps):continue
        if roads_geom.intersection(g).area/g.area>.15 or water.intersection(g).area/g.area>.12:continue
        if overlaps:
            g=g.difference(unary_union([original_poly[i] for _,i in overlaps]))
        for k,geom in enumerate(polygons(g)):
            if geom.area<12:continue
            center=geom.representative_point()
            additions.append(dict(id='jy-'+key+(f'-{j}-{k}' if j or k else ''),name=p.get('@name',''),type=p.get('class','yes'),position=rounded(center.coords[0]),height=0,heightSource='estimate',geometrySource=p.get('@geometry_source','Overture'),gers=key,**pack(geom)))
            if p.get('height'):
                additions[-1].update(height=round(p['height'],1),heightSource={'cnbh':'CNBH 2020','record':'Overture height','floors':'Overture levels'}[p['method']])
for i,(_,p) in matches.items():
    b=world['buildings'][i]
    if b['heightSource']=='estimate':b.update(height=round(p['height'],1),heightSource={'cnbh':'CNBH 2020','record':'Overture height','floors':'Overture levels'}[p['method']])
# Overture detects each metro entrance canopy as a building. Preserve the measured outlines for the
# station component while leaving its sheltered stairs open in building collision and ordinary facades.
hood_numbers={'jy-ea498b55-c567-4194-9edc-12086d98e9ef':1,'jy-f54e0514-9920-4a26-8c09-a0d9e8641705':2,
              'jy-976373db-a85c-4295-9fd4-4b4a4e6f2116':3,'jy-11f73ce0-f17c-4869-9859-a868c2071446':4}
data['exitHoods']=[dict(id=b['id'],number=hood_numbers[b['id']],p=b['footprint']) for b in additions if b['id'] in hood_numbers]
additions=[b for b in additions if b['id'] not in hood_numbers]
world['buildings'].extend(additions)
for b in world['buildings']:
    t=ways.get(b['id'].split('-')[0][1:],({},[]))[0] if b['id'].startswith('w') else {}
    if b['id'].startswith(('w','r')):b['geometrySource']='OpenStreetMap'
    if b['type']=='yes' and t.get('shop'):b['type']='retail'
    if t.get('amenity') in ('school','kindergarten','hospital'):b['type']=t['amenity']
    parcel=estate_at(resh(b).representative_point())
    if parcel:
        _,name,kind,pid=parcel
        if kind=='residential' and b['type'] in ('yes','residential','apartments') and resh(b).area>60:
            b['type']='apartments'; b['estate']=name or pid
    if b['height']<=0 or b['heightSource']=='estimate':
        # Unknown roofs carry a labeled typological estimate, independent of remote measurements.
        b['height']=min(17,max(3.3, 15 if b['type']=='apartments' else (5 if resh(b).area<145 else 8.4)))
    if b['id']=='w851967887' and b['heightSource']=='estimate':
        b['height']=11.4;b['heightSource']='商场公开楼层（3层）'
    if b['id']=='jy-383c9d08-7b56-45a4-81fb-db4efa0e8a93':
        b.update(name='金杨路金口路首末站候车廊',type='transportation',height=3.7,heightSource='photo estimate',
                 heightPhoto='jinyang-bus-terminal',heightSourceUrl='https://kartaview.org/details/3389277/114')
    if num(t.get('building:levels')):b['levels']=int(num(t['building:levels']))
    if t.get('roof:shape'):b['roofShape']=t['roof:shape']
    if t.get('roof:colour'):b['roofColour']=t['roof:colour']
    if t.get('building:colour'):b['wallColour']=t['building:colour']
obstacles=unary_union([resh(b) for b in world['buildings']])
# Keep contiguous asphalt through junctions, with sidewalk and cycleway paving outside the carriageway.
walk=unary_union(walk_mats+sidewalks_geom).difference(unary_union([roads_geom,water,obstacles])).intersection(area)
cycle=unary_union(cycle_mats).difference(unary_union([roads_geom,water,obstacles])).intersection(area)
reference_roads=[r for r in world['roads'] if r['name'] in ('枣庄路','张杨路','张杨北路','金杨路') and not r['bridge']]
local_streets=unary_union([LineString(r['points']).buffer(r['width']/2+4.2) for r in reference_roads])
dry_walk=walk.difference(cycle)
for name,geom in [('road',roads_geom.difference(local_streets)),('roadLocal',roads_geom.intersection(local_streets)),('cycle',cycle),
                  ('walk',dry_walk.difference(local_streets)),('walkLocal',dry_walk.intersection(local_streets))]:
    data['surfaces'][name]=[pack(p.simplify(.06,preserve_topology=True)) for p in polygons(geom)]
for node in osm.findall('node'):
    t=tags(node);p=nodes[node.get('id')];kind=t.get('highway')
    if not area.covers(Point(p)):continue
    if kind in ('crossing','traffic_signals'):data['fixtures'].append(dict(id='n'+node.get('id'),kind=kind,p=rounded(p)))
    if t.get('natural')=='tree':data['trees'].append(rounded(p))
meta.update(id='jinyang',label='金桥路站—金杨第一商城',overtureRelease=index['release'],heights=dict(collections.Counter(b['heightSource'] for b in world['buildings'])),overtureAdded=len(additions))
meta['geometrySources']={'doi:10.5281/zenodo.8174931':{'name':'Qian Shi 等，东亚建筑轮廓（2023）','url':'https://doi.org/10.5281/zenodo.8174931','license':'CC BY 4.0'},
                         'OpenStreetMap':{'name':'© OpenStreetMap contributors','url':'https://www.openstreetmap.org/copyright','license':'ODbL 1.0'}}
world['districtGeometry']=data
(OUT/'world.json').write_text(json.dumps(world,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('buildings',len(world['buildings']),'added',len(additions),'roads',len(world['roads']),'bridge parts',len(data['decks']),'heights',meta['heights'])
subprocess.run([sys.executable,str(ROOT/'tools/build-jinyang-heights.py')],check=True)
subprocess.run([sys.executable,str(ROOT/'tools/build-jinyang-canopy.py')],check=True)
