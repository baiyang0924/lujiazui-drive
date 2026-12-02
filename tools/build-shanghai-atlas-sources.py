"""Download only official source ranges needed for the Shanghai atlas. Run via build-shanghai-atlas.py --fetch."""
import gzip
import io
import json
import math
import os
import pickle
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import rasterio
from PIL import Image
from pmtiles.tile import deserialize_directory, deserialize_header, find_tile, zxy_to_tileid
from pyproj import Transformer
from shapely.geometry import LineString, box, mapping, shape
from shapely.ops import polygonize, transform, unary_union
from shapely.prepared import prep

ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/"public/shanghai/data"
CACHE=Path(os.environ.get("SHANGHAI_ATLAS_CACHE",Path(tempfile.gettempdir())/"lf-shanghai"))
RELEASE="2026-11-18.0"
S3="https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/"+RELEASE+"/"
CNBH="https://zenodo.org/records/7064268/files/CNBH10m_X121Y31.tif"
OSM="https://api.openstreetmap.org/api/0.6/"
THEMES={"buildings":14,"transportation":14,"base":13}

def response(url,span=None):
    headers={"User-Agent":"LujiazuiOfflineAtlas/1.0"}
    if span:
        start,size=span;end=start+size-1
        headers["Range"]=f"bytes={start}-{end}"
        url+=f"?offset={start}&bytes={size}"
    for attempt in range(4):
        try:
            req=urllib.request.Request(url,headers=headers)
            with urllib.request.urlopen(req,timeout=60) as stream:
                if not span:return stream.read()
                if stream.status!=206 or not stream.headers.get("Content-Range","").startswith(f"bytes {start}-{end}/"):
                    raise OSError("Unexpected Content-Range")
                data=stream.read(size+1)
                if len(data)!=size:raise OSError("Truncated source range")
                return data
        except OSError:
            if attempt==3:raise
            time.sleep(attempt+1)

def save_range(url,start,size,file):
    if not file.exists() or file.stat().st_size!=size:
        part=file.with_suffix(".partial")
        part.write_bytes(response(url,(start,size)))
        part.replace(file)
    return file

def administrative_area():
    xmlfile=CACHE/"city-relation.xml"
    if not xmlfile.exists():xmlfile.write_bytes(response(OSM+"relation/913067/full"))
    xml=ET.fromstring(xmlfile.read_bytes())
    city=xml.find("relation[@id='913067']")
    role={m.get("ref"):m.get("role") for m in city.findall("member") if m.get("type")=="way"}
    points={n.get("id"):(float(n.get("lon")),float(n.get("lat"))) for n in xml.findall("node")}
    rings=[(role[w.get("id")],LineString([points[n.get("ref")] for n in w.findall("nd")]))
           for w in xml.findall("way") if w.get("id") in role]
    def surface(inner):
        return unary_union(list(polygonize([line for k,line in rings if (k=="inner")==inner])))
    region=surface(False).difference(surface(True)).simplify(.000025,preserve_topology=True)
    if region.is_empty or not region.is_valid:raise ValueError("Invalid Shanghai administrative boundary")
    (CACHE/"osm.json").write_text(json.dumps({"type":"Feature","properties":{"name":"上海市","osm_id":"r913067"},
                                              "geometry":mapping(region)},separators=(",",":")))
    lookup={r.get("id"):r for r in xml.findall("relation")}
    districts=[]
    for m in city.findall("member[@role='subarea']"):
        rid=m.get("ref");rel=lookup.get(rid)
        if rel is None:rel=ET.fromstring(response(OSM+"relation/"+rid)).find("relation")
        tags={t.get("k"):t.get("v") for t in rel.findall("tag")}
        nodes={n.get("role"):n.get("ref") for n in rel.findall("member[@type='node']")}
        districts.append({"id":rid,"name":tags.get("name:zh-Hans",tags.get("name:zh",tags["name"])),
                          "node":nodes.get("admin_centre") or nodes["label"],"code":tags.get("ref:adcode",tags.get("ref",""))})
    nodeids=",".join(d["node"] for d in districts)
    centers={n.get("id"):[float(n.get("lon")),float(n.get("lat"))] for n in ET.fromstring(response(OSM+"nodes?nodes="+nodeids)).findall("node")}
    for d in districts:d["center"]=centers[d["node"]]
    (PUBLIC/"districts.json").write_text(json.dumps(districts,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    return region

def xy(lon,lat,z):
    n=2**z
    return int((lon+180)*n/360),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*n/2)

def ll(x,y,z):
    n=2**z
    return x/n*360-180,math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))

def tile_inventory(theme,region):
    cached=CACHE/(theme+"-tiles.pickle")
    if cached.exists():return pickle.loads(cached.read_bytes())
    url=S3+theme+".pmtiles"
    header=deserialize_header(response(url,(0,127)))
    @lru_cache()
    def directory(off,n):
        return deserialize_directory(response(url,(off,n)))
    root=directory(header["root_offset"],header["root_length"])
    prepared=prep(region)
    west,south,east,north=region.bounds
    result=[]
    for z in range(7,THEMES[theme]+1):
        left,top=xy(west,north,z);right,bottom=xy(east,south,z)
        for x in range(left,right+1):
            for y in range(top,bottom+1):
                if not prepared.intersects(box(*ll(x,y+1,z),*ll(x+1,y,z))):continue
                tid=zxy_to_tileid(z,x,y);entries=root
                for _ in range(4):
                    entry=find_tile(entries,tid)
                    if entry is None:break
                    if entry.run_length:
                        result.append((z,x,y,header["tile_data_offset"]+entry.offset,entry.length))
                        break
                    entries=directory(header["leaf_directory_offset"]+entry.offset,entry.length)
    cached.write_bytes(pickle.dumps(result))
    return result

def grouped_ranges(rows,max_gap):
    run=[]
    for start,length in sorted(set(rows)):
        if run and (start-sum(run[-1])>max_gap or start+length-run[0][0]>4*1024**2):
            yield run;run=[]
        run.append((start,length))
    if run:yield run

def vectors(region):
    raw=CACHE/"raw";raw.mkdir(exist_ok=True)
    tasks=[]
    for theme in THEMES:
        entries=tile_inventory(theme,region)
        tasks.extend((theme,run) for run in grouped_ranges(((e[3],e[4]) for e in entries),48*1024))
    def download(item):
        theme,group=item;start=group[0][0];size=sum(group[-1])-start
        save_range(S3+theme+".pmtiles",start,size,raw/f"{theme}-{start}.bin")
        return [theme,start,size,[entry[0] for entry in group]]
    with ThreadPoolExecutor(max_workers=8) as pool:
        blocks=list(pool.map(download,tasks))
    (CACHE/"blocks.json").write_text(json.dumps(blocks))

def height_raster(region):
    result=CACHE/"city-cnbh.tif"
    if result.exists():return
    raster=CACHE/"raster";raster.mkdir(exist_ok=True)
    header=save_range(CNBH,0,180001,CACHE/"cnbh-header").read_bytes()
    # The official 2020 Shanghai-region TIFF has >400 million cells; inspect only its IFD here.
    Image.MAX_IMAGE_PIXELS=None
    with Image.open(io.BytesIO(header)) as im:
        t=im.tag_v2;offs,sizes=t[324],t[325]
        x0,y0=t[33922][3:5];sx,sy=t[33550][:2];bw,bh=t[322],t[323]
        columns=math.ceil(im.width/bw)
    footprint=prep(transform(Transformer.from_crs(4326,32651,always_xy=True).transform,region))
    required=[]
    for i,(start,length) in enumerate(zip(offs,sizes)):
        x=x0+i%columns*bw*sx;y=y0-i//columns*bh*sy
        if footprint.intersects(box(x-50,y-bh*sy-50,x+bw*sx+50,y+50)):required.append((start,length))
    groups=list(grouped_ranges(required,65536))
    def download(g):
        start=g[0][0];end=sum(g[-1])
        return start,save_range(CNBH,start,end-start,raster/str(start))
    required=set(required)
    sparse=CACHE/"city-cnbh-source.tif";temp=CACHE/"city-cnbh-converting.tif"
    with sparse.open("wb") as f,ThreadPoolExecutor(max_workers=6) as pool:
        f.write(header)
        for start,part in pool.map(download,groups):
            f.seek(start);f.write(part.read_bytes())
        f.truncate(offs[-1]+sizes[-1])
    with rasterio.open(sparse) as source:
        profile=source.profile.copy();profile.update(compress="deflate",sparse_ok=True,nodata=0)
        with rasterio.open(temp,"w",**profile) as output:
            for i,(_,window) in enumerate(source.block_windows(1)):
                if (offs[i],sizes[i]) in required:
                    output.write(source.read(1,window=window),1,window=window)
    temp.replace(result)
    sparse.unlink()

def main():
    PUBLIC.mkdir(parents=True,exist_ok=True);CACHE.mkdir(parents=True,exist_ok=True)
    region=administrative_area();vectors(region);height_raster(region)

if __name__=="__main__":
    main()
