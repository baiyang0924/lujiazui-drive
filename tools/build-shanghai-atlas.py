"""Build local Overture vector-tile packs. Run with --fetch to populate the offline cache."""
import argparse
import gzip
import json
import math
import os
import pickle
import tempfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from mapbox_vector_tile.Mapbox import vector_tile_pb2 as mvt
from pmtiles.tile import zxy_to_tileid
from rasterio.features import rasterize
from rasterio.warp import reproject, Resampling
from shapely.geometry import shape, mapping, box

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public/shanghai/data"
THEMES = {"base": (7, 13), "transportation": (7, 14), "buildings": (7, 14)}
KEEP = {
    "building": {"id","@name","@geometry_source","@height_source","height","min_height","num_floors","class","has_parts"},
    "building_part": {"id","building_id","@name","height","min_height","num_floors","@height_source","@geometry_source"},
    "segment": {"@name","class","subtype","level_rules","road_flags","rail_flags"},
    "water": {"@name","class","subtype"},
    "land_use": {"class","subtype"},
}
CACHE = Path(os.environ.get("SHANGHAI_ATLAS_CACHE", Path(tempfile.gettempdir())/"lf-shanghai"))

def transformed_file(theme,z,x,y):
    version = "transformed-structures-v2" if theme == "transportation" else "transformed"
    return CACHE/version/theme/str(z)/str(x)/(str(y)+".pbf.gz")

def road_structure(properties):
    flags=json.loads(properties.pop("road_flags","[]"))+json.loads(properties.pop("rail_flags","[]"))
    levels=json.loads(properties.pop("level_rules","[]"))
    def coverage(rules, matches):
        return sum(b-a for r in rules if matches(r) for a,b in [r.get("between",[0,1])])
    name=properties.get("@name","")
    if ("隧道" in name or coverage(flags,lambda r:"is_tunnel" in r["values"])>=.5 or
            coverage(levels,lambda r:r["value"]<0)>=.5):
        return "tunnel"
    if coverage(flags,lambda r:"is_bridge" in r["values"])>=.5:
        return "bridge"
    return None

@lru_cache(12)
def block(file):
    return Path(file).read_bytes()

@lru_cache(1)
def height_source():
    return rasterio.open(CACHE/"city-cnbh.tif")

def geometry(raw):
    x = y = i = 0
    rings = []
    while i < len(raw):
        cmd = raw[i]; i += 1
        kind, count = cmd & 7, cmd >> 3
        if kind == 7:
            continue
        if kind not in (1, 2):
            return None
        for _ in range(count):
            a, b = raw[i:i+2]; i += 2
            x += (a >> 1) ^ -(a & 1); y += (b >> 1) ^ -(b & 1)
            if kind == 1:
                rings.append([])
            rings[-1].append((x,y))
    polygons = []
    for ring in rings:
        if len(ring) < 3:
            continue
        ring.append(ring[0])
        area = sum(a*d-c*b for (a,b),(c,d) in zip(ring,ring[1:]))
        if area > 0 or not polygons:
            polygons.append([ring])
        elif area < 0:
            polygons[-1].append(ring)
    return {"type":"MultiPolygon","coordinates":polygons} if polygons else None

def heights(z, x, y, extent, candidates):
    if not candidates or not (CACHE/"city-cnbh.tif").exists():
        return {}
    # The 208 sample centers per z14 tile are approximately 10 m apart in Shanghai.
    size = 208
    shapes = [(g,i+1) for i,f in candidates if (g:=geometry(f.geometry))]
    if not shapes:
        return {}
    ids = rasterize(shapes, out_shape=(size,size), transform=Affine.scale(extent/size), dtype="int32")
    half = 20037508.342789244
    span = 2*half/(2**z)
    xmin, ymax = -half+x*span, half-y*span
    transform = Affine(span/size,0,xmin,0,-span/size,ymax)
    source = height_source()
    samples = np.zeros((size,size),dtype="float32")
    reproject(rasterio.band(source,1),samples,src_transform=source.transform,src_crs=source.crs,
              dst_transform=transform,dst_crs="EPSG:3857",resampling=Resampling.nearest,
              src_nodata=source.nodata,dst_nodata=0)
    usable = (ids>0)&(samples>=3)&(samples<=650)
    if not usable.any():
        return {}
    total = np.bincount(ids.ravel())
    group, vals = ids[usable], samples[usable]
    order = np.lexsort((vals,group))
    unique, starts, counts = np.unique(group[order],return_index=True,return_counts=True)
    mid = vals[order][starts+counts//2]
    return {int(k)-1:(round(float(h),1),int(n)) for k,h,n in zip(unique,mid,counts)
            if n>=3 and n>=.65*total[k]}

def process(task):
    theme,z,x,y,pos,n,start,file = task
    target = transformed_file(theme,z,x,y)
    note = target.with_suffix(".stats")
    if target.exists() and note.exists():
        return None
    tile = mvt.tile()
    tile.ParseFromString(gzip.decompress(block(file)[pos-start:pos-start+n]))
    output = mvt.tile()
    stats = Counter(); sources = set()
    for layer in tile.layers:
        name = layer.name
        if name not in KEEP:
            continue
        keys = list(layer.keys)
        vals = [v.ListFields()[0][1] for v in layer.values]
        fields = {i:k for i,k in enumerate(keys) if k in KEEP[name] or k=="is_underground"}
        out = output.layers.add(name=name,version=2,extent=layer.extent)
        key_index = {}; val_index = {}
        def add(tags, key, value):
            if key not in key_index:
                key_index[key]=len(out.keys);out.keys.append(key)
            pair=(type(value),value)
            if pair not in val_index:
                val_index[pair]=len(out.values);v=out.values.add()
                if isinstance(value,bool):v.bool_value=value
                elif isinstance(value,str):v.string_value=value
                elif isinstance(value,int):v.sint_value=value
                else:v.float_value=value
            tags.extend((key_index[key],val_index[pair]))
        props = []
        for f in layer.features:
            tags=f.tags
            props.append({fields[tags[i]]:vals[tags[i+1]] for i in range(0,len(tags),2) if tags[i] in fields})
        estimates = {}
        if name=="building" and z==14:
            unknown=[(i,f) for i,(f,p) in enumerate(zip(layer.features,props)) if not p.get("height") and not p.get("num_floors") and not p.get("is_underground")]
            estimates=heights(z,x,y,layer.extent,unknown)
        for i,(f,p) in enumerate(zip(layer.features,props)):
            if p.pop("is_underground",False):
                continue
            if name=="segment" and (f.type!=2 or p.get("subtype") not in ("road","rail")):
                continue
            if name=="segment" and (structure:=road_structure(p)):
                p["structure"]=structure
            if name=="land_use" and p.get("class") not in ("park","forest","cemetery","recreation_ground","nature_reserve","golf_course"):
                continue
            if name in ("building","building_part"):
                if f.type!=3:
                    continue
                height=p.get("height",0)
                if height and height>0:
                    method="record"
                elif p.get("num_floors",0)>0:
                    p["height"]=round(p["num_floors"]*3.1,1);method="floors"
                elif i in estimates:
                    p["height"],p["pixels"]=estimates[i];method="cnbh"
                else:
                    p.pop("height",None);method="unknown"
                p["method"]=method
                if z==14:
                    stats[name+":"+method]+=1
                    if p.get("@geometry_source"):sources.add(p["@geometry_source"])
            g=out.features.add();g.CopyFrom(f);g.ClearField("tags")
            for key,value in p.items():
                add(g.tags,key,value)
        if not out.features:
            del output.layers[-1]
    target.parent.mkdir(parents=True,exist_ok=True)
    payload=gzip.compress(output.SerializeToString(),compresslevel=6,mtime=0) if output.layers else b""
    target.write_bytes(payload)
    note.write_text(json.dumps([stats,sorted(sources)]))
    return None

def ll(x,y,z):
    n=2**z
    return (x/n*360-180,math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n)))))

def unify_neighbor_heights(jobs):
    """A buffered footprint can occur in adjoining tiles. Keep the estimate with the most valid pixels."""
    paths=[transformed_file(theme,z,x,y) for theme,z,x,y,*_ in jobs if theme=="buildings" and z==14]
    best={}
    def contents(path):
        tile=mvt.tile();buf=path.read_bytes()
        if buf:tile.ParseFromString(gzip.decompress(buf))
        return tile
    def fields(layer):
        return {k:i for i,k in enumerate(layer.keys)},[v.ListFields()[0][1] for v in layer.values]
    for path in paths:
        for layer in contents(path).layers:
            if layer.name!="building" or "pixels" not in layer.keys:continue
            key,val=fields(layer)
            for f in layer.features:
                tags=dict(zip(f.tags[::2],f.tags[1::2]))
                if key["pixels"] not in tags:continue
                fid=val[tags[key["id"]]]
                candidate=(val[tags[key["pixels"]]],round(val[tags[key["height"]]],1))
                if candidate>best.get(fid,(0,0)):best[fid]=candidate
    changed=0
    for path in paths:
        tile=contents(path);dirty=False
        counts,names=json.loads(path.with_suffix(".stats").read_text())
        for layer in tile.layers:
            if layer.name!="building":continue
            key,val=fields(layer)
            lookup={(type(v),v):i for i,v in enumerate(val)}
            def value_id(value):
                pair=(type(value),value)
                if pair not in lookup:
                    lookup[pair]=len(layer.values);v=layer.values.add()
                    if isinstance(value,int):v.sint_value=value
                    elif isinstance(value,str):v.string_value=value
                    else:v.float_value=value
                return lookup[pair]
            for f in layer.features:
                tags=dict(zip(f.tags[::2],f.tags[1::2]))
                method=val[tags[key["method"]]]
                if method not in ("unknown","cnbh"):continue
                winner=best.get(val[tags[key["id"]]])
                if not winner:continue
                n,h=winner
                if method=="cnbh" and val[tags[key["pixels"]]]==n and round(val[tags[key["height"]]],1)==h:continue
                for attr,value in (("pixels",n),("height",float(h)),("method","cnbh")):
                    if attr not in key:key[attr]=len(layer.keys);layer.keys.append(attr)
                    tags[key[attr]]=value_id(value)
                del f.tags[:]
                for k,v in tags.items():f.tags.extend((k,v))
                if method=="unknown":
                    counts["building:unknown"]-=1
                    counts["building:cnbh"]=counts.get("building:cnbh",0)+1
                dirty=True;changed+=1
        if dirty:
            path.write_bytes(gzip.compress(tile.SerializeToString(),compresslevel=6,mtime=0))
            path.with_suffix(".stats").write_text(json.dumps([counts,names]))
    print("unified neighboring height records",changed,flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch",action="store_true")
    parser.add_argument("--workers",type=int,default=min(6,os.cpu_count() or 1))
    args=parser.parse_args()
    if args.fetch:
        import runpy
        runpy.run_path(str(Path(__file__).with_name("build-shanghai-atlas-sources.py")),run_name="__main__")
    regions=json.loads((CACHE/"osm.json").read_text())
    blocks={(theme,off):(start,str(CACHE/"raw"/f"{theme}-{start}.bin")) for theme,start,_,keys in json.loads((CACHE/"blocks.json").read_text()) for off in keys}
    jobs=[]
    for theme in THEMES:
        for z,x,y,pos,n in pickle.loads((CACHE/(theme+"-tiles.pickle")).read_bytes()):
            jobs.append((theme,z,x,y,pos,n,*blocks[theme,pos]))
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for i,_ in enumerate(pool.map(process,jobs,chunksize=5)):
            if i%1000==0: print("tiles",i,"/",len(jobs),flush=True)
    unify_neighbor_heights(jobs)
    PUBLIC.mkdir(parents=True,exist_ok=True);(PUBLIC/"packs").mkdir(exist_ok=True)
    stats=Counter();sources=set();index={}; by_theme=Counter(); bundles=defaultdict(list)
    for theme,z,x,y,*_ in jobs:
        file=transformed_file(theme,z,x,y)
        if not file.stat().st_size:continue
        parent=min(z,10)
        bundles[(theme,z,x>>(z-parent),y>>(z-parent))].append((x,y,file))
        note,providers=json.loads(file.with_suffix(".stats").read_text());stats.update(note);sources.update(providers)
    packs=[]
    for (theme,z,px,py),items in sorted(bundles.items()):
        group=bytearray();part=0
        def flush():
            if group:
                name=f"{theme}-{z}-{px}-{py}-{part}.bin"
                (PUBLIC/"packs"/name).write_bytes(group);packs.append(name);by_theme[theme]+=len(group)
        for x,y,file in sorted(items,key=lambda r:zxy_to_tileid(z,r[0],r[1])):
            data=file.read_bytes()
            if len(group)+len(data)>1800000:
                flush();group=bytearray();part+=1
            index[f"{theme}/{z}/{x}/{y}"]=[len(packs),len(group),len(data)];group.extend(data)
        flush()
    meta={"release":"2026-11-18.0","themes":THEMES,"tiles":len(index),"packBytes":by_theme,"statistics":stats,
          "geometrySources":sorted(sources),"packs":packs,"index":index}
    (PUBLIC/"index.json").write_text(json.dumps(meta,separators=(",",":")),encoding="utf8")
    (PUBLIC/"boundary.geojson").write_text(json.dumps(regions,separators=(",",":")),encoding="utf8")
    limit=shape(regions["geometry"])
    mask=box(116,26,129,37).difference(limit)
    (PUBLIC/"mask.geojson").write_text(json.dumps({"type":"Feature","properties":{},"geometry":mapping(mask)},separators=(",",":")),encoding="utf8")
    print("ready",len(packs),len(index),dict(by_theme),dict(stats),sorted(sources),flush=True)

if __name__=="__main__":
    main()
