"""Verify the packaged z14 atlas and count distinct building IDs within Shanghai's OSM city limit."""
import gzip
import json
import math
from collections import Counter
from pathlib import Path

from mapbox_vector_tile.Mapbox import vector_tile_pb2 as mvt
from shapely.geometry import Point, box, shape
from shapely.prepared import prep

ROOT=Path(__file__).resolve().parents[1]/"public/shanghai/data"
METHODS=["unknown","cnbh","floors","record"]

def lonlat(x,y,z=14):
    n=2**z
    return x/n*360-180,math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))

def point_of_surface(commands):
    # Only city-boundary tiles need point-in-polygon tests. Use the largest MVT exterior and respect courtyards.
    import importlib.util
    if not hasattr(point_of_surface,"geometry"):
        spec=importlib.util.spec_from_file_location("atlas_builder",Path(__file__).with_name("build-shanghai-atlas.py"))
        mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);point_of_surface.geometry=mod.geometry
    geometry=point_of_surface.geometry(commands)
    return shape(geometry).representative_point() if geometry else None

def count():
    index=json.loads((ROOT/"index.json").read_text())
    region=prep(shape(json.loads((ROOT/"boundary.geojson").read_text())["geometry"]))
    methods={};packs={};tiles=Counter()
    for ref,(pack,off,size) in index["index"].items():
        theme,z,x,y=ref.split("/")
        if theme!="buildings" or z!="14":continue
        x=int(x);y=int(y)
        if pack not in packs:
            packs={pack:(ROOT/"packs"/index["packs"][pack]).read_bytes()}
        tile=mvt.tile();tile.ParseFromString(gzip.decompress(packs[pack][off:off+size]))
        for layer in tile.layers:
            if layer.name!="building":continue
            # Tiles include a clip buffer; only count all features at once when that entire buffer sits inside the city.
            interior=region.contains(box(*lonlat(x-.1,y+1.1),*lonlat(x+1.1,y-.1)))
            keys=list(layer.keys);id_key=keys.index("id");method_key=keys.index("method")
            vals=[v.ListFields()[0][1] for v in layer.values]
            for feature in layer.features:
                props=dict(zip(feature.tags[::2],feature.tags[1::2]))
                fid=vals[props[id_key]];method=METHODS.index(vals[props[method_key]])
                if not interior and fid not in methods:
                    p=point_of_surface(feature.geometry)
                    if p is None or not region.covers(Point(*lonlat(x+p.x/layer.extent,y+p.y/layer.extent))):continue
                methods[fid]=max(method,methods.get(fid,0))
            tiles["interior" if interior else "border"]+=1
    values=Counter(methods.values())
    result={"release":index["release"],"uniqueBuildings":len(methods),"buildingsByHeight":{m:values[i] for i,m in enumerate(METHODS)},
            "rule":"z14 building GERS deduplication; one representative point of a clipped footprint inside OSM r913067; feature parts excluded. Adjacent copies use the best available method."}
    (ROOT/"coverage.json").write_text(json.dumps(result,indent=2),encoding="utf8")
    print(result,dict(tiles),flush=True)

if __name__=="__main__":
    count()
