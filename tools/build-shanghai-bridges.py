"""Prepare the Nanpu Bridge and Yan'an Interchange driving geometry from OpenStreetMap."""
import heapq
import json
import math
import urllib.request as http
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

from shapely.geometry import LineString, box

root=Path(__file__).resolve().parents[1]
raw=root/'data/raw/bridges'
out=root/'public/data/shanghai-bridges'
raw.mkdir(parents=True,exist_ok=True);out.mkdir(parents=True,exist_ok=True)
sizes={'nanpu':([121.479,31.195,121.528,31.218],[121.50097,31.20750],[-930,-650,1510,670]),
       'yanan':([121.457,31.212,121.488,31.244],[121.464664,31.2263977],[-675,-650,675,650])}
special={
 '48687098':(8,15),'1234244931':(15,23),'289657150':(23,34),'48686923':(34,47.3),
 '742396768':(47.3,47.3),'968332517':(47.3,35.5),'742396770':(35.5,12),
 '742396771':(12,32),'968332506':(32,47.3),'742396769':(47.3,47.3),'48687101':(47.3,34),
 '48687100':(34,22),'148734996':(22,16),'39752628':(16,5)}
def rounded(p):return [round(v,2) for v in p]
def clip_ordered(points,limits):
    # Clip each original segment separately. A spiral crosses itself in plan at distinct elevations.
    # Intersecting the entire 3D LineString with a polygon would node those crossings and mix Z coordinates.
    segments=[]
    for a,b in zip(points,points[1:]):
        dx,dz=b[0]-a[0],b[1]-a[1];lo,hi=0.,1.
        for p,q in [(-dx,a[0]-limits[0]),(dx,limits[2]-a[0]),(-dz,a[1]-limits[1]),(dz,limits[3]-a[1])]:
            if p==0:
                if q<0:lo=2;break
            elif p<0:lo=max(lo,q/p)
            else:hi=min(hi,q/p)
        if hi-lo<=1e-8:continue
        left,right=([a[j]+t*(b[j]-a[j]) for j in range(3)] for t in (lo,hi))
        if not segments or math.dist(segments[-1][-1],left)>.035:segments.append([left])
        segments[-1].append(right)
    return segments

def prepare(key,sourcebox,origin,limits):
    source='https://api.openstreetmap.org/api/0.6/map?bbox='+','.join(map(str,sourcebox))
    filename=raw/(key+'.osm')
    if not filename.exists():
        req=http.Request(source,headers={'User-Agent':'LujiazuiLearning/1.0 (local geography)'})
        with http.urlopen(req,timeout=90) as f:filename.write_bytes(f.read())
    osm=ET.parse(filename)
    scale=111320*math.cos(math.radians(origin[1]))
    nodes={n.get('id'):((float(n.get('lon'))-origin[0])*scale,(origin[1]-float(n.get('lat')))*110540) for n in osm.findall('node')}
    clip=box(*limits); ways={};anchors=defaultdict(list);ground=set();hard=defaultdict(list)
    for w in osm.findall('way'):
        t={e.get('k'):e.get('v') for e in w.findall('tag')};highway=t.get('highway','')
        if highway not in ('trunk','trunk_link','motorway','motorway_link','primary','primary_link','secondary','secondary_link'):continue
        refs=[n.get('ref') for n in w.findall('nd')]
        if not t.get('bridge') or t.get('bridge')=='no':
            if not t.get('tunnel') and t.get('layer','0')=='0':ground.update((refs[0],refs[-1]))
            continue
        k=w.get('id');points=[nodes[n] for n in refs];line=LineString(points)
        if not line.intersects(clip):continue
        layer=max(1,int(t.get('layer',1)));name=t.get('name','')
        main=k in ('742396768','742396769')
        try:lanes=int(t.get('lanes',3 if highway in ('trunk','motorway') else 1))
        except ValueError:lanes=2
        width=lanes*3.55+1.15
        if main:width=14.1
        ways[k]={'refs':refs,'points':points,'name':name,'width':width,'layer':layer,'lanes':lanes,'main':main,'type':highway}
        for n in (refs[0],refs[-1]):anchors[n].append(layer*5.9+1.1)
        if key=='nanpu' and k in special:
            for n,y in zip((refs[0],refs[-1]),special[k]):hard[n].append(y)
    node_y={n:sum(a)/len(a) for n,a in anchors.items()}
    for n in ground&node_y.keys():node_y[n]=.46
    for n,a in hard.items():node_y[n]=sum(a)/len(a)
    baseline=node_y.copy()
    def upper_deck(x,z,y):
        radius=math.hypot(x,z)
        # The sculptor records a 32 m column at the physical junction node, below the top box girder.
        f=min(1,max(0,(radius-22)/460))
        blend=1-f*f*(3-2*f)
        return y+(33.25-y)*blend
    upper={k for k,w in ways.items() if key=='yanan' and w['name']=='南北高架路' and w['layer']>=3}
    for k in upper:
        for n in (ways[k]['refs'][0],ways[k]['refs'][-1]):node_y[n]=upper_deck(*nodes[n],baseline[n])
    result=[];graph=defaultdict(list);model={}
    for k,w in ways.items():
        p,refs=w['points'],w['refs'];line=LineString(p);dist=[0.]
        for a,b in zip(p,p[1:]):dist.append(dist[-1]+math.dist(a,b))
        if dist[-1]<.2:continue
        y0,y1=node_y[refs[0]],node_y[refs[-1]]
        def at(d):
            f=min(1,max(0,d/dist[-1]))
            y=y0+(y1-y0)*f
            if w['main']:y+=1.7*math.sin(math.pi*f)
            pt=line.interpolate(d)
            if k in upper:
                original=baseline[refs[0]]*(1-f)+baseline[refs[-1]]*f
                y=upper_deck(pt.x,pt.y,original)
            return [pt.x,pt.y,y]
        # Densify curves for railings, centred deck markings and a continuous vertical profile.
        samples=[]
        for i,(start,end) in enumerate(zip(dist,dist[1:])):
            count=max(1,math.ceil((end-start)/10))
            samples.extend(at(start+(end-start)*j/count) for j in range(count))
        samples.append(at(dist[-1]))
        model[k]=samples
        # Clip the drawing, including the height coordinate, at the geographic extent of this site.
        for part in clip_ordered(samples,limits):
            if len(part)<2:continue
            coords=[rounded(p) for p in part]
            result.append(dict(id=k,layer=w['layer'],name=w['name'],width=round(w['width'],2),lanes=w['lanes'],main=w['main'],p=coords))
        if w['name']=='延安高架路':graph[refs[0]].append((refs[-1],dist[-1],k))
    if key=='nanpu':
        routeids=['48687098','1234244931','289657150','48686923','742396768','968332517','742396770']
        forward=model['742396768'];back=model['742396769'][::-1]
        start=[(forward[0][i]+back[0][i])*.5 for i in range(2)];end=[(forward[-1][i]+back[-1][i])*.5 for i in range(2)]
        l=math.dist(start,end); axis=[(end[i]-start[i])/l for i in range(2)]
        anchor=dict(center=rounded([(start[i]+end[i])*.5 for i in range(2)]),axis=axis,span=423,deck=49)
    else:
        pairs=[]
        # Continuity between real OSM nodes selects the eastbound mainline across this interchange.
        for start in graph:
            queue=[(0,start,[])];seen=set()
            while queue:
                d,current,path=heapq.heappop(queue)
                if current in seen:continue
                seen.add(current)
                if path:
                    pts=[point[:2] for k in path for point in model[k]]
                    if pts[-1][0]>pts[0][0]:
                        visible=LineString(pts).intersection(clip)
                        pairs.append((visible.length,path))
                for nxt,length,k in graph.get(current,[]):
                    if nxt not in seen:heapq.heappush(queue,(d+length,nxt,path+[k]))
        routeids=max(pairs,key=lambda pair:pair[0])[1]
        anchor=dict(center=[0,0],axis=[1,0],span=0,deck=0)
    route=[]
    for k in routeids:
        samples=model[k]
        if route and math.dist(samples[0][:2],route[-1][:2])>.15:raise ValueError('Route discontinuity at '+k)
        route.extend(samples if not route else samples[1:])
    visible=max(clip_ordered(route,limits),key=lambda g:LineString(g).length)
    trace=LineString(visible);route=[rounded(p) for p in visible]
    return dict(id=key,name='南浦大桥' if key=='nanpu' else '延安东路立交',origin=origin,
        source=source,anchor=anchor,roads=result,route=route,routeWays=routeids,lengthM=round(trace.length))
sites=[prepare(key,*spec) for key,spec in sizes.items()]
(out/'network.json').write_text(json.dumps({'sites':sites,'license':'ODbL-1.0'},ensure_ascii=False,separators=(',',':')),encoding='utf8')
for s in sites:print(s['id'],len(s['roads']),s['lengthM'],s['routeWays'],s['anchor'])
