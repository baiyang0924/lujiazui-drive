"""Compare local footprints with Overture's released building tiles. Requires pmtiles, mapbox-vector-tile, shapely."""
import gzip
import json
import math
import urllib.request as http
from collections import defaultdict, Counter
from functools import lru_cache
from pathlib import Path

import mapbox_vector_tile
from pmtiles.reader import Reader
from shapely.geometry import Polygon, MultiPolygon, LineString, box, shape
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree
import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import Window
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
release = "2026-11-18.0"
url = f"https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/{release}/buildings.pmtiles"
world = json.loads((ROOT / "public/data/world.json").read_text(encoding="utf8"))
west, south, east, north = world["meta"]["bbox"]
lat, lon = world["meta"]["origin"].values()
dx = 111320 * math.cos(math.radians(lat))
dz = 110540
z = 14
count = 2**z

@lru_cache(64)
def read_range(offset, length):
    request = http.Request(url + "?offset=" + str(offset), headers={"Range": f"bytes={offset}-{offset+length-1}"})
    with http.urlopen(request, timeout=45) as response:
        if response.status != 206:
            raise ValueError("Server did not honor byte range")
        return response.read(length)

def tile(lon, lat):
    return (int((lon+180)/360*count), int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*count))

reader = Reader(read_range)
x0,y0 = tile(west,north)
x1,y1 = tile(east,south)
shapes = defaultdict(list)
properties = {}
for x in range(x0, x1+1):
    for y in range(y0, y1+1):
        tile_data = reader.get(z,x,y)
        if not tile_data:
            continue
        layer = mapbox_vector_tile.decode(gzip.decompress(tile_data), default_options={"y_coord_down": True})["building"]
        size = layer["extent"]
        def local(px, py, pz=None):
            lng=(x+px/size)/count*360-180
            phi=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+py/size)/count))))
            return (lng-lon)*dx,(lat-phi)*dz
        for f in layer["features"]:
            p=f["properties"]
            if p.get("is_underground") or f["geometry"]["type"] not in ("MultiPolygon","Polygon"):
                continue
            geom=transform(local,shape(f["geometry"])).buffer(0)
            key=p["id"]
            shapes[key].append(geom)
            properties[key]=p

bounds=world["meta"]["bounds"]
aoi=box(bounds["minX"],bounds["minZ"],bounds["maxX"],bounds["maxZ"])
def footprint(b):
    return Polygon(b["footprint"],b.get("holes") or []).buffer(0)
existing=[footprint(b) for b in world["buildings"]+world["buildingParts"]+world["landmarks"] if b.get("footprint")]
tree=STRtree(existing)
water=unary_union([Polygon(r).buffer(0) for w in world["water"] for r in w["polygons"]])
streets=unary_union([LineString(r["points"]).buffer(r["width"]*.43) for r in world["roads"] if not r.get("bridge") and r["width"]>=6])
surface_paths=unary_union([LineString(r["points"]).buffer(min(r["width"]*.42,1.5)) for r in world["roads"] if not r.get("bridge") and r["width"]<6])
project=Transformer.from_crs(4326,32651,always_xy=True)
raster=rasterio.open(ROOT/"data/raw/cnbh-aoi.tif")
def supported_height(geom):
    rings=[geom.exterior,*geom.interiors]
    coords=[[project.transform(lon+x/dx,lat-z/dz) for x,z in ring.coords] for ring in rings]
    indices=[raster.index(x,y) for x,y in coords[0]]
    rows,cols=zip(*indices)
    win=Window(min(cols),min(rows),max(cols)-min(cols)+1,max(rows)-min(rows)+1)
    pixels=raster.read(1,window=win)
    mask=geometry_mask([{"type":"Polygon","coordinates":coords}],out_shape=pixels.shape,transform=raster.window_transform(win),invert=True)
    height=pixels[mask]
    good=height[(height>=3)&(height<=650)]
    if good.size>=2 and good.size>=height.size*.65:
        return round(float(np.median(good)),1), int(good.size)
    return None
added,stats,unconfirmed=[],Counter(),[]
def ring(coords):
    return [[round(x,2),round(z,2)] for x,z in list(coords)[:-1]]
for key, parts in shapes.items():
    geom=unary_union(parts)
    if not aoi.contains(geom.representative_point()):
        continue
    p=properties[key]
    stats["catalog"]+=1
    near=[existing[i] for i in tree.query(geom.buffer(3))]
    if near and geom.intersection(unary_union(near).buffer(2)).area>geom.area*.25:
        stats["matchedOrOverlap"]+=1
        continue
    if geom.geom_type!="Polygon" or geom.area<20 or not aoi.contains(geom) or geom.intersection(water).area>geom.area*.08 or geom.intersection(streets).area>geom.area*.12 or any(geom.distance(b)<1.2 for b in near):
        stats["uncertain"]+=1
        continue
    observation=supported_height(geom)
    if not observation or geom.intersection(surface_paths).area>geom.area*.04:
        stats["outlineOnly"]+=1
        unconfirmed.append(dict(id=key,footprint=ring(geom.exterior.coords)))
        continue
    height,pixels=observation
    center=geom.representative_point()
    added.append(dict(id="ov-"+key,name=p.get("@name",""),type=p.get("class") or p.get("subtype") or "yes",
        position=[round(center.x,2),round(center.y,2)],footprint=ring(geom.exterior.coords),
        holes=[ring(h.coords) for h in geom.interiors],height=height,
        heightSource="CNBH 2020",heightPixels=pixels,
        geometrySource=p.get("@geometry_source","Overture"),gers=key))
    stats["added"]+=1
out=dict(release=release,source=url,license="ODbL-1.0",audit=stats,buildings=added,candidateOutlines=unconfirmed)
(ROOT/"public/data/building-audit.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":")),encoding="utf8")
print(dict(stats),Counter(b["geometrySource"] for b in added))
