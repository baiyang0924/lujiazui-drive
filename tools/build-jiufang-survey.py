"""Compare independent map footprints, canopy and native raster cells around Jinyang 9.
Run after build-jinyang.py. A ceded public native SinoLC subset is included for offline rebuilds.
"""
from collections import Counter
import json
from math import atan, cos, degrees, hypot, pi, radians, sinh
from pathlib import Path

import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.features import geometry_mask, geometry_window
from shapely.geometry import LineString, Point, Polygon, mapping, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public/data'
OUT = PUBLIC / 'jiufang-survey'
RAW = ROOT / 'data/raw/jinyang'
OUT.mkdir(exist_ok=True)
world = json.loads((PUBLIC/'jinyang/world.json').read_text('utf8'))
estate = next(p for p in world['districtGeometry']['estates'] if p['id']=='w303188808')
outline = Polygon(estate['footprint'])
scale = 111320*cos(radians(31.2405))
def lonlat(p):
    return (121.498+p[0]/scale,31.2405-p[1]/110540)
def local(lon,lat):
    return ((lon-121.498)*scale,(31.2405-lat)*110540)
def polygon(record):
    return Polygon(record['footprint'],record.get('holes',[])).buffer(0)
records = [(b,polygon(b)) for b in world['buildings'] if outline.covers(Point(b['position']))]
# Overture already reconciled some OSM objects before extracting the city's tiles.
# Go back to the original Shanghai .shp, rather than counting two downstream copies as corroboration.
source_cut=json.loads((OUT/'east-asia-footprints.geojson').read_text('utf8'))
raw_roofs={}
for record in source_cut['features']:
    rings=[[local(*p) for p in r] for r in record['geometry']['coordinates']]
    g=Polygon(rings[0],rings[1:]).buffer(0)
    if outline.intersects(g):
        raw_roofs[record['properties']['sourceOrdinal']]=g
raw_local=ROOT/'data/raw/jiufang/sino-jiufang.tif'
native=OUT/'sino-jiufang.tif'
if not native.exists():
    native.write_bytes(raw_local.read_bytes())
classes=rasterio.open(native)
chm=rasterio.open(RAW/'canopy-local.tif')
cnbh=rasterio.open(RAW/'cnbh-local.tif')
transforms={s.name:Transformer.from_crs(4326,s.crs,always_xy=True) for s in [classes,chm,cnbh]}
def sample(ds,poly):
    convert=transforms[ds.name].transform
    coords=lambda r:[convert(*lonlat(p)) for p in r.coords]
    feature=mapping(Polygon(coords(poly.exterior),[coords(r) for r in poly.interiors]))
    window=geometry_window(ds,[feature])
    array=ds.read(1,window=window)
    mask=geometry_mask([feature],out_shape=array.shape,transform=ds.window_transform(window),invert=True)
    return array[mask]
def line_direction(way):
    r=next(v for v in world['roads'] if v['id']==way)
    line=LineString(r['points'])
    pts=line.intersection(outline.boundary)
    choices=[pts] if pts.geom_type=='Point' else list(pts.geoms)
    p=max(choices,key=lambda v:v.x)
    d=line.project(p)
    cands=[line.interpolate(max(0,min(line.length,d+i))) for i in (-2,2)]
    nxt=next(pt for pt in cands if outline.contains(pt))
    dx,dz=nxt.x-p.x,nxt.y-p.y
    return [round(p.x,2),round(p.y,2)],[round(dx/hypot(dx,dz),6),round(dz/hypot(dx,dz),6)]
sources={
    'boundary':'https://www.openstreetmap.org/way/303188808',
    'district':'https://www.pudong.gov.cn/zwgk/ywjy-jyjzdgz/2025/105/340085.html',
    'municipalBoundary':'https://www.shanghai.gov.cn/cmsres/44/44333bb663124c05a5484fe2d4682546/cc370e3ba2ac544d4264b1cd95078004.pdf#page=15',
    'geo':'https://doi.org/10.5281/zenodo.8174931',
    'sino':'https://doi.org/10.5281/zenodo.7709370',
    'canopy':'https://registry.opendata.aws/meta-forest-monitoring/',
    'height':'https://zenodo.org/records/7064268',
    'gateAlbum':'https://www.taiwu.com/xiaoqu/E00113983.html',
    'southGate':'https://poi.mapbar.com/shanghai/MAPISETAYPZWQATMZPSEC'}
gates=[]
for key,way,width in [('757','w759951872',7),('785','w759951873',4.4)]:
    p,direction=line_direction(way)
    gates.append(dict(id=key,p=p,inward=direction,width=width,roadId=way,source=sources['gateAlbum'],
        roadSource='https://www.openstreetmap.org/way/'+way[1:],
        precision='门的外观有具名照片；位置按金杨路服务道路与用地交点配准，门柱位置、朝向及宽度未经现场测量。'))
built=unary_union([g for b,g in records])
streets=unary_union([LineString(r['points']).buffer(r['width']/2) for r in world['roads'] if not r.get('bridge')])
rows=[]
for b,g in records:
    cov=sample(classes,g)
    canopy=sample(chm,g)
    height=sample(cnbh,g)
    valid_height=height[(height>=3)&(height<=350)]
    candidates=[]
    for key,v in raw_roofs.items():
        if not g.intersects(v):continue
        inter=g.intersection(v).area
        candidates.append((round(inter/g.union(v).area,3),key))
    best=max(candidates,default=(0,None))
    roof=float(np.mean(cov==6)) if len(cov) else 0
    crown=float(np.mean((canopy>=4)&(canopy<=55))) if len(canopy) else 0
    row=dict(id=b['id'],geometrySource=b.get('geometrySource'),heightSource=b.get('heightSource'),
             area=round(g.area,1),roofShare=round(roof,3),canopyShare=round(crown,3),
             trafficShare=round(float(np.mean(cov==1)),3) if len(cov) else None,
             heightCellCount=len(valid_height),heightMedian=round(float(np.median(valid_height)),1) if len(valid_height) else None,
             status='单项轮廓，遥感分区仅作旁证',action='保留登记轮廓')
    if best[1] is not None:
        row.update(sourceOrdinal=best[1],sourceIoU=best[0])
    if best[0]>=.20 and b['geometrySource']=='OpenStreetMap':
        row.update(peerId=best[1],peerIoU=best[0],status='OSM 与东亚原始卫星轮廓指向同一屋顶，边线有差异')
    elif crown>=.6:
        row['status']='树冠遮挡，建筑边缘待核'
    elif roof<.45:
        row['status']='栅格分类与矢量轮廓不一致，待核'
    if b.get('heightSource')=='levels' and b.get('levels') and len(valid_height)>=3 and len(valid_height)>=.65*len(height):
        h=round(float(np.median(valid_height)),1)
        row['patch']=dict(height=h,heightPixels=len(valid_height),heightSource='CNBH 2020')
        row['heightSource']='CNBH 2020'
        row['levels']=b['levels']
        row['previousHeight']=b['height']
        row['action']='保留 OSM 实录楼层；原固定楼层换算高度改用轮廓内有效10米像元中位数'
    rows.append(row)
by_id={v['id']:v for v in rows}
by_geom={b['id']:g for b,g in records}
info={b['id']:b for b,g in records}
def stable(prefix):
    return next(k for k in by_id if k.startswith(prefix))
def ring(g):
    return [[round(x,2),round(z,2)] for x,z in list(g.exterior.coords)[:-1]]
def position(g):
    return [round(n,2) for n in g.representative_point().coords[0]]
def shape_patch(g):
    return dict(footprint=ring(g),holes=[],position=position(g))
# The oblique view shows a single pitched roof and its balconies, not parallel freestanding
# buildings. Roof-shaped objects with high raster occupancy can still be duplicate detections.
duplicates={'jy-532c0464':'jy-832741d5','jy-4c01f1b8':'jy-dc21320b',
            'jy-a68c2e03':'jy-77a8f9b7','jy-c4089487':'jy-8acf37eb'}
removals=[]
for duplicate,roof in duplicates.items():
    bad,good=stable(duplicate),stable(roof)
    by_id[bad].update(status='影像核见同一红顶住宅的阳台立面被重复提取',action='移除重复体块和相应碰撞',related=good)
    by_id[good]['status']='2025年4月影像核见独立坡顶住宅'
    removals.append(bad)
# Two straight roof ridges were split into a tiny and a larger source polygon. Connect the
# source vertices only, so copyrighted imagery is neither digitized nor bundled.
for fragment,roof in [('jy-aca0f8f8','jy-d03f0f20'),('jy-a0f77961','jy-7f7e0d98')]:
    small,main=stable(fragment),stable(roof)
    merged=by_geom[small].union(by_geom[main]).convex_hull
    patch=shape_patch(merged)
    by_id[main].update(patch=patch,area=round(merged.area,1),status='同一片红坡顶，两个开源源轮廓合并',action='修复连续楼体',related=small)
    by_id[small].update(status='附属于同一屋脊，旧体块为端部碎片',action='并入连续屋顶，移除独立建筑及其碰撞',related=main)
    removals.append(small)
# No valid 10 m roof-height sample and no distinct roof in 2025. The old solid five-metre
# barrier was standing on an exposed shop-side apron. Keep the original data in the audit.
skinny=stable('jy-9bb61a75')
by_id[skinny].update(status='2025年影像中无可分辨独立屋面，位置在临街铺装边缘',action='撤回15.6平方米窄条的实心体块及碰撞；原始记录保留')
removals.append(skinny)
for prefix in ['jy-a64237f0','jy-eca31ff7','jy-7d1ac423']:
    rec=by_id[stable(prefix)]
    rec.update(patch={'type':'yes','height':3.8,'heightSource':'院内小型附属设施估高，未测'},
               status='近地铺面或低矮附属设施，树影和像幅不足以区分',action='撤回按整宗住宅用地推定的高住宅体块，保留小占地估计')
sources['orthophotoMetadata']='https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/9/5341836'
sources['orthophotoViewer']='https://www.arcgis.com/apps/mapviewer/index.html?basemap=satellite&center=121.577,31.255&level=18'
# 1416057 is the red-roof slab between rows. Nearby 133103 projects onto the balcony
# face of an existing slab and must not become a new building.
unmatched=[dict(sourceOrdinal=133103,area=round(raw_roofs[133103].area,1),status='阳台立面重复检测，已保留实际的主屋顶',action='拒绝新增')]
g=raw_roofs[1416057]
cells=sample(cnbh,g)
vals=cells[(cells>=3)&(cells<=350)]
# Trim the estimated road shoulder so the restored building does not block existing accessible lanes.
carved=g.difference(streets.buffer(.12))
parts=[carved] if carved.geom_type=='Polygon' else [v for v in carved.geoms if v.geom_type=='Polygon']
gplay=max(parts,key=lambda v:v.area)
restored=dict(id='shi-jiufang-1416057',name='',type='apartments',estate='金杨九街坊',geometrySource='doi:10.5281/zenodo.8174931',
    height=round(float(np.median(vals)),1),heightPixels=len(vals),heightSource='CNBH 2020 局部有效像元（4/9）',**shape_patch(gplay))
restored['heightSource']=f'CNBH 2020 局部有效像元（{len(vals)}/{len(cells)}）'
additions=[restored]
rows.append(dict(id=restored['id'],geometrySource=restored['geometrySource'],heightSource=restored['heightSource'],
    area=round(gplay.area,1),upstreamArea=round(g.area,1),sourceOrdinal=1416057,roofShare=round(float(np.mean(sample(classes,g)==6)),3),
    canopyShare=round(float(np.mean(sample(chm,g)>=4)),3),heightCellCount=len(vals),heightMedian=restored['height'],
    status='东亚原始轮廓、2025年影像和有效高度像元共同指向独立坡顶住宅',action='补回原始轮廓，并沿现有道路净空裁切'))
# The 2025 public orthophoto lets us independently check the separating lines behind
# the school playing field and along selected estate/service-road interfaces. Geometry
# comes from OSM's existing parcel vertices, clipped well away from all mapped openings.
selections=[(17,0,.23,.93,'sports','学校操场的连续网状围界'),
            (16,17,.15,.78,'estate','西北侧平行道路与住区之间的连续分隔'),
            (14,13,.14,.85,'estate','北侧沿公共铺装的分隔'),
            (13,12,.17,.88,'estate','北侧沿公共铺装的分隔'),
            (12,11,.12,.85,'estate','北侧沿公共铺装的分隔'),
            (11,10,.11,.86,'estate','北侧沿公共铺装的分隔')]
blocked=unary_union([streets.buffer(.80),built.buffer(.26),*[Point(v['p']).buffer(13) for v in gates]])
walls=[]
for a,b,t0,t1,kind,label in selections:
    edge=LineString([estate['footprint'][a],estate['footprint'][b]])
    baseline=LineString([edge.interpolate(t0,normalized=True),edge.interpolate(t1,normalized=True)])
    # At several shared boundaries the parcel polygon runs along the service-road center.
    # Follow its estate-side kerb, never the vehicle centerline. Discard the segment if
    # neither the boundary nor any plausible shoulder yields a useful continuous length.
    setback=0
    allowed=baseline.difference(blocked)
    if allowed.length<.55*baseline.length:
        for dist_m in (1.25,2.5,3.75,5.0,6.25):
            choices=[baseline.offset_curve(v) for v in (dist_m,-dist_m)]
            interior=next((v for v in choices if outline.covers(v.interpolate(.5,normalized=True))),None)
            if interior is None:continue
            candidate=interior.difference(blocked)
            if candidate.length>allowed.length:
                allowed,setback=candidate,dist_m
            if allowed.length>=.66*baseline.length:break
    lines=[allowed] if allowed.geom_type=='LineString' else [v for v in allowed.geoms if v.geom_type=='LineString']
    for i,line in enumerate(lines):
        if line.length<4:continue
        walls.append(dict(id=f'edge-{a}-{b}-{i}',kind=kind,label=label,p=[[round(v,2) for v in p] for p in line.coords],
            length=round(line.length,1),insetM=setback,height=3.1 if kind=='sports' else 1.64,source=sources['boundary'],
            precision='2025年0.31米影像目视比对现有地块边线，线位按OSM，墙体高度及形式估计'))
xmin,zmin,xmax,zmax=outline.bounds
bbox=[*lonlat((xmin,zmax)),*lonlat((xmax,zmin))]
out=dict(id=estate['id'],name=estate['name'],ring=estate['footprint'],gates=gates,addresses=['685','757','785'],
         bbox=bbox,areaM2=round(outline.area,1),perimeterM=round(outline.length,1),buildings=[r for r in rows if r['id'] not in removals],walls=walls,
         wallLengthM=round(sum(v['length'] for v in walls),1),unmodeledPerimeterM=round(outline.length-sum(v['length'] for v in walls),1),
         removals=removals,removedAudit=[r for r in rows if r['id'] in removals],additions=additions,unmatched=unmatched,sources=sources,sourceYears={'height':2020,'sino':2020,'gateAlbum':2025},
         method='以世界坐标的建筑代表点归属用地；单独保留屋顶类别、树冠、高度像元和两份矢量匹配。')
(OUT/'survey.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),'utf8')
print('Active footprints:',len(out['buildings']),'removed:',len(removals),'restored:',len(additions),
      'OSM/independent overlapping roofs:',sum('peerId' in r for r in rows),'wall segments:',len(walls),'wall metres:',out['wallLengthM'])

