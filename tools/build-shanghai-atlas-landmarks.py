"""Link Shanghai's four independently modelled landmarks to real Overture entities by polygon overlap."""
import gzip
import importlib.util
import json
import math
from pathlib import Path
from shapely.geometry import Polygon, shape
from shapely.ops import transform
from mapbox_vector_tile.Mapbox import vector_tile_pb2 as mvt
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"public/shanghai/data"
spec=importlib.util.spec_from_file_location("builder",Path(__file__).with_name("build-shanghai-atlas.py"))
builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)

def main():
    world=json.loads((ROOT/"public/data/world.json").read_bytes())
    origin=world["meta"]["origin"]
    index=json.loads((DATA/"index.json").read_text())
    horizontal=111320*math.cos(math.radians(origin["lat"]));vertical=110540
    landmarks=[]
    for item in world["landmarks"]:
        x,z=item["position"]
        home=Polygon(item["footprint"],item.get("holes",[])).buffer(0)
        lon=origin["lon"]+x/horizontal;lat=origin["lat"]-z/vertical
        landmarks.append({"name":item["name"],"type":item["type"],"height":item["height"],"center":[lon,lat],"polygon":home,"ids":{}})
    for ref,(num,off,size) in index["index"].items():
        theme,z,x,y=ref.split("/")
        if theme!="buildings" or z!="14":continue
        x=int(x);y=int(y)
        west,south=builder.ll(x,y+1,14);east,north=builder.ll(x+1,y,14)
        if not any(west-.003<r["center"][0]<east+.003 and south-.003<r["center"][1]<north+.003 for r in landmarks):continue
        data=(DATA/"packs"/index["packs"][num]).read_bytes()
        tile=mvt.tile();tile.ParseFromString(gzip.decompress(data[off:off+size]))
        for layer in tile.layers:
            def project(a,b):
                xx=x+np.array(a)/layer.extent;yy=y+np.array(b)/layer.extent
                return ((xx/(2**14)*360-180-origin["lon"])*horizontal,(origin["lat"]-np.degrees(np.arctan(np.sinh(np.pi*(1-2*yy/2**14)))))*vertical)
            vals=[v.ListFields()[0][1] for v in layer.values]
            for f in layer.features:
                tags={layer.keys[k]:vals[v] for k,v in zip(f.tags[::2],f.tags[1::2])}
                geometry=builder.geometry(f.geometry)
                if not geometry:continue
                candidate=transform(project,shape(geometry)).buffer(0)
                if candidate.is_empty or candidate.area<=2:continue
                for r in landmarks:
                    p=r["polygon"]
                    if not candidate.intersects(p):continue
                    overlap=candidate.intersection(p).area
                    named=bool(tags.get("@name")) and (tags["@name"] in r["name"] or r["name"] in tags["@name"])
                    if not (named or overlap/candidate.union(p).area>.52 or
                           (overlap/candidate.area>.72 and tags.get("height",0)>45)):continue
                    if tags.get("height",0)<45 and candidate.area>p.area*1.8:continue
                    r["ids"][tags["id"]]=layer.name
    for r in landmarks:
        del r["polygon"]
        components=list(r["ids"].items())
        r["buildingIds"]=[k for k,v in components if v=="building"]
        r["partIds"]=[k for k,v in components if v=="building_part"]
        del r["ids"]
        print(r["type"],len(r["buildingIds"]),len(r["partIds"]))
    (DATA/"landmark-links.json").write_text(json.dumps(landmarks,ensure_ascii=False,indent=2),encoding="utf8")
if __name__=="__main__":main()
