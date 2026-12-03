"""Replace the surveyed neighbourhood in the offline Shanghai MVT cache (zoom 11–14).
The original Overture packs remain the reproducible input. Only affected compressed tiles
are overridden. pip install shapely mapbox-vector-tile.
"""
import gzip
import hashlib
import json
import math
import subprocess
from pathlib import Path

from mapbox_vector_tile import encode
from mapbox_vector_tile.Mapbox import vector_tile_pb2 as mvt
from shapely.geometry import Polygon, box, mapping
from shapely.ops import unary_union

ROOT=Path(__file__).resolve().parents[1]
ATLAS=ROOT/"public/shanghai/data"
DIST=ROOT/"public/data"
OUT=ATLAS/"jiufang"
EAST=111320*math.cos(math.radians(31.2405))
COURT="jy-a05438d7-2fd6-457b-abce-180e956508ad"


def read(path):
    return json.loads(path.read_bytes())


def xy(lon,lat):
    return (lon-121.498)*EAST,(31.2405-lat)*110540


def grid(x,z,zoom):
    lon=x/EAST+121.498;lat=31.2405-z/110540
    n=2**zoom
    return (lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)*n/2


def local_ring(ring,zoom,tx,ty,extent):
    n=2**zoom
    def cv(pt):
        x,y=pt
        lon=(tx+x/extent)/n*360-180
        lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(ty+y/extent)/n))))
        return xy(lon,lat)
    return [cv(p) for p in ring]


def rings(feature):
    coords=feature.geometry
    x=y=i=0;out=[]
    while i<len(coords):
        command=coords[i];i+=1;kind=command&7
        if kind==7:continue
        if kind not in (1,2):return []
        for _ in range(command>>3):
            a,b=coords[i:i+2];i+=2
            x+=(a>>1)^-(a&1);y+=(b>>1)^-(b&1)
            if kind==1:out.append([])
            out[-1].append((x,y))
    return [r for r in out if len(r)>=3]


def get_props(layer,feature):
    return {layer.keys[k]:layer.values[v].ListFields()[0][1] for k,v in zip(feature.tags[::2],feature.tags[1::2])}


def atlas_build(index,z,tx,ty,zones,court,homes,removed_ids):
    key=f"buildings/{z}/{tx}/{ty}"
    rec=index["index"].get(key)
    if not rec:raise ValueError("Expected original city coverage in "+key)
    n,start,size=rec
    with (ATLAS/"packs"/index["packs"][n]).open("rb") as f:
        f.seek(start);raw=gzip.decompress(f.read(size))
    tile=mvt.tile();tile.ParseFromString(raw)
    def unit(p):
        a,b=grid(*p,z)
        return ((a-tx)*4096,(b-ty)*4096)
    site=unary_union([Polygon([unit(p) for p in zone.exterior.coords]) for zone in zones])
    court_local=Polygon([unit(p) for p in court.exterior.coords])
    xmin,ymin,xmax,ymax=site.union(court_local).bounds
    cleared={};replacement=[]
    for layer in tile.layers:
        if layer.name not in ("building","building_part"):continue
        if layer.extent!=4096:raise ValueError("Unexpected source tile extent")
        to_drop=[]
        for i,f in enumerate(layer.features):
            pts=rings(f)
            if not pts:continue
            x,y=zip(*pts[0])
            if max(x)<xmin-2 or min(x)>xmax+2 or max(y)<ymin-2 or min(y)>ymax+2:continue
            prop=get_props(layer,f)
            known=prop.get("id") in removed_ids or prop.get("building_id") in removed_ids
            # Original generalized zooms omit GERS; spatial overlap also catches OSM footprints
            # superseded by a better surveyed outline. Keep unrelated adjacent buildings.
            if not known:
                for ring in pts:
                    p=Polygon(ring)
                    if not p.is_valid:p=p.buffer(0)
                    if p.area and (p.intersection(site).area>p.area*.5 or
                            p.intersection(court_local).area>min(p.area,court_local.area)*.72 and
                            .42< p.area/court_local.area <2.4):
                        known=True;break
            if known:to_drop.append(i)
        for i in reversed(to_drop):del layer.features[i]
        cleared[layer.name]=len(to_drop)
    clip=box(-8,-8,4104,4104)
    for b,attr in homes:
        # Mapbox Y increases south. Quantize the already-projected rings directly.
        poly=Polygon([unit(p) for p in b["footprint"]],[[unit(p) for p in h]for h in b.get("holes",[])]).intersection(clip)
        if poly.is_empty or poly.area<=.6 or poly.geom_type not in ("Polygon","MultiPolygon"):continue
        fid=int.from_bytes(hashlib.sha256(b["id"].encode()).digest()[:6],"big")
        replacement.append(dict(id=fid,geometry=mapping(poly),properties=attr))
    encoded=mvt.tile();encoded.ParseFromString(encode({"name":"building","features":replacement},default_options={"y_coord_down":True,"extents":4096}))
    old=next(l for l in tile.layers if l.name=="building");new=encoded.layers[0]
    keys={v:i for i,v in enumerate(old.keys)};values={v.SerializeToString():i for i,v in enumerate(old.values)}
    kt=[];vt=[]
    for k in new.keys:
        if k not in keys:keys[k]=len(old.keys);old.keys.append(k)
        kt.append(keys[k])
    for val in new.values:
        frozen=val.SerializeToString()
        if frozen not in values:values[frozen]=len(old.values);old.values.add().CopyFrom(val)
        vt.append(values[frozen])
    for f in new.features:
        copied=old.features.add();copied.CopyFrom(f);del copied.tags[:]
        for k,v in zip(f.tags[::2],f.tags[1::2]):copied.tags.extend((kt[k],vt[v]))
    name=f"{z}-{tx}-{ty}.pbf.gz"
    (OUT/name).write_bytes(gzip.compress(tile.SerializeToString(),compresslevel=9,mtime=0))
    return key,name,dict(replaced=cleared,inserted=len(new.features))

def verify_tiles(tiles,homes,estate,removed_ids):
    expected={b["id"]:b for b,_ in homes}
    pieces={k:[] for k in expected}
    for key,name in tiles.items():
        z,tx,ty=map(int,key.split("/")[1:])
        tile=mvt.tile()
        tile.ParseFromString(gzip.decompress((OUT/name).read_bytes()))
        for layer in tile.layers:
            if layer.name not in ("building","building_part"):continue
            for feature in layer.features:
                props=get_props(layer,feature)
                id=props.get("id")
                if id in removed_ids or props.get("building_id") in removed_ids:
                    raise ValueError(f"Obsolete building in {key}: {id}")
                polys=[Polygon(local_ring(r,z,tx,ty,layer.extent)).buffer(0) for r in rings(feature)]
                if props.get("district_id") in ("jiufang","jinyang-retail","jinqiao-malls"):
                    if id not in expected or abs(expected[id]["height"]-props["height"])>.001:
                        raise ValueError(f"Unknown building or height in {key}: {id}")
                    if z==14:pieces[id].extend(polys)
                elif any(p.area>0 and p.intersection(estate).area>p.area*.5 for p in polys):
                    raise ValueError(f"Unreplaced city feature in {key}: {id}")
    worst=0
    for id,b in expected.items():
        if not pieces[id]:raise ValueError(f"Missing surveyed footprint: {id}")
        error=unary_union(pieces[id]).hausdorff_distance(Polygon(b["footprint"],b.get("holes",[])))
        if error>.65:raise ValueError(f"Native tile geometry mismatch: {id}, {error:.3f} metres")
        worst=max(worst,error)
    return round(worst,3)


def main():
    index=read(ATLAS/"index.json")
    survey=read(DIST/"jiufang-survey/survey.json")
    facades={b["id"]:b for b in read(DIST/"jiufang-facades/facades.json")["buildings"]}
    world={b["id"]:b for b in read(DIST/"jinyang/world.json")["buildings"]}
    # 与步行场景复用相同的底商轮廓和住宅檐高，避免两张地图给出不同的答案。
    export_retail = """
import fs from 'node:fs';
import {prepareJiufangRetail} from './public/src/world/jiufang-retail.js';
import {prepareJinqiaoMalls,jinqiaoMallRetiredIds} from './public/src/world/jinqiao-mall-sites.js';
import {prepareCornerBlock} from './public/src/world/jiufang-corner-block.js';
const world=JSON.parse(fs.readFileSync('public/data/jinyang/world.json','utf8'));
const ids=new Set(prepareJiufangRetail(world));
const mallIds=new Set(prepareJinqiaoMalls(world));
const corner=prepareCornerBlock(world);
console.log(JSON.stringify({retail:world.buildings.filter(b=>ids.has(b.id)),corner:[corner.block,corner.podium],malls:world.buildings.filter(b=>mallIds.has(b.id)),retired:jinqiaoMallRetiredIds}));
"""
    street=json.loads(subprocess.check_output(["node","--input-type=module","-e",export_retail],cwd=ROOT))
    retail=street["retail"]+street["corner"]
    corner_ids={b["id"] for b in street["corner"]}
    court=Polygon(world[COURT]["footprint"]);estate=Polygon(survey["ring"])
    world.update({b["id"]:b for b in survey.get("additions",[])})
    malls={b["id"] for b in street["malls"]}
    homes=[]
    surveyed=[{**world[row["id"]],**row.get("patch",{})} for row in survey["buildings"]]
    retail_ids={b["id"] for b in retail}
    for b in surveyed+retail+street["malls"]:
        if b["id"] in survey["removals"]:raise ValueError("Inactive id remained in survey")
        label=b.get("name") or ("金杨九街坊住宅" if b["type"]=="apartments" else "九街坊未命名建筑")
        attr={"id":b["id"],"@name":label,"district_id":"jiufang","height":b["height"],"method":"district",
              "@geometry_source":b.get("geometrySource",""),"@height_basis":b["heightSource"],
              "class":"residential" if b["type"]=="apartments" else b["type"]}
        if b["id"] in retail_ids:
            attr.update(district_id="jinyang-retail",walk_facade="金杨路524号及相邻商铺的街面核对")
            if b["id"] in corner_ids:
                attr.update(walk_facade="金杨路枣庄路转角的住宅与弧形店铺",walk_view="jiufang-roadfix-mall-crossing")
            if not b.get("name"):attr["@name"]="金杨路沿街住宅" if b["type"]=="apartments" else "金杨路沿街商铺"
        if b["id"] in malls:
            entry="jinqiao-jiujin" if "久金" in b["name"] else "jinqiao-lifehub"
            attr.update(district_id="jinqiao-malls",walk_view=entry,walk_facade="对应商场实拍与场地方楼号示意图，证据按楼面区分")
            if b.get("minHeight"):attr["min_height"]=b["minHeight"]
        if b.get("gers"):attr["gers"]=b["gers"]
        if b.get("levels"):attr["num_floors"]=b["levels"]
        desc=facades.get(b["id"])
        if desc:attr.update(roof_color=f"#{desc['roofColor']:06x}",walk_facade=desc["modelLabel"])
        homes.append((b,attr))
    removed_ids={id.removeprefix("jy-") for id in [*survey["removals"],*street["retired"],COURT]}
    zones=[estate,*[Polygon(b["footprint"]) for b in retail+street["malls"]],
           *[Polygon(world[id]["footprint"]) for id in street["retired"] if id in world]]
    scope=unary_union(zones)
    region=scope.union(court);xmin,ymin,xmax,ymax=region.bounds
    OUT.mkdir(exist_ok=True)
    tiles={};inventory={}
    for z in range(11,15):
        a,b=grid(xmin,ymin,z);c,d=grid(xmax,ymax,z)
        # Include the native tile's small geometry buffer when an outline crosses its border.
        for x in range(math.floor(a-8/4096),math.floor(c+8/4096)+1):
            for y in range(math.floor(b-8/4096),math.floor(d+8/4096)+1):
                key,name,summary=atlas_build(index,z,x,y,zones,court,homes,removed_ids)
                tiles[key]=name;inventory[key]=summary
    deviation=verify_tiles(tiles,homes,scope,removed_ids)
    result=dict(tiles=tiles,overview=inventory,footprints=len(surveyed),retailFootprints=len(retail),nativeMaxDeviationMeters=deviation,
                removed=survey["removals"],mallFootprints=len(malls),retiredMallIds=street["retired"],schoolCorrection=COURT,
                sources=["../../../data/jiufang-survey/survey.json","../../../data/jiufang-facades/facades.json","../../../src/world/jiufang-retail.js","../../../src/world/jiufang-corner-block.js","../../../src/world/jinqiao-mall-sites.js"])
    (OUT/"index.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    print(len(homes),"surveyed footprints",inventory)


if __name__=="__main__":
    main()
