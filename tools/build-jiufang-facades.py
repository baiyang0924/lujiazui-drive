"""Generate residential roof planes and evidence attributes for Jinyang Jiujiefang.
Run from anywhere with Python 3 and Shapely 2. Map coordinates are east and south, in metres.
"""
import json
import math
import statistics
import xml.etree.ElementTree as ET
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import split

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "public/data/jiufang-facades"
WORLD = ROOT / "public/data/jinyang/world.json"
EAST = 111320 * math.cos(math.radians(31.2405))
SOURCES = {
    "757": "https://minioread.taiwu.com/property/estate/estateFile/2025-5-8/九街坊757门_1746669333254.jpg",
    "785": "https://minioread.taiwu.com/property/estate/estateFile/2025-5-8/金杨路785弄门_1746669357824.jpg",
    "album": "https://www.taiwu.com/xiaoqu/E00113983.html",
    "osm": "https://www.openstreetmap.org/way/303188808",
    "copernicus": "https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a",
    "ortho2025": "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/9/5341836",
}
FRONTAGES = {
    "w759951875":"757","jy-d03f0f20-0764-484a-8b86-2331f1ac5e22":"757",
    "w742851914":"785","w742851915":"785",
}


def get_estate():
    tree = ET.parse(ROOT / "data/raw/jinyang/jinyang.osm")
    nodes = {n.get("id"): n for n in tree.findall("node")}
    refs = tree.find("way[@id='303188808']").findall("nd")
    return Polygon([((float(nodes[r.get("ref")].get("lon"))-121.498)*EAST,
                     (31.2405-float(nodes[r.get("ref")].get("lat")))*110540) for r in refs])


def oriented_axes(poly):
    pts = list(poly.minimum_rotated_rectangle.exterior.coords)
    pairs = [(b[0]-a[0], b[1]-a[1]) for a,b in zip(pts,pts[1:])]
    du,dv = max(pairs,key=lambda vec: math.hypot(*vec))
    size = math.hypot(du,dv)
    return du/size,dv/size


def make_roof(poly):
    dx,dz = oriented_axes(poly)
    nx,nz = -dz,dx
    distances = [x*nx+z*nz for x,z in poly.exterior.coords]
    ridge = (min(distances)+max(distances))/2
    half = (max(distances)-min(distances))/2
    c = poly.centroid
    centerline = c.x*dx+c.y*dz
    line = LineString([(dx*(centerline+i)+nx*ridge,dz*(centerline+i)+nz*ridge) for i in (-250,250)])
    def height(x,z):
        return round(max(0,1-abs((x*nx+z*nz)-ridge)/half),3)
    patches = []
    for part in split(poly,line).geoms:
        if part.geom_type != "Polygon" or part.area < .05: continue
        ring = list(part.exterior.coords)[:-1]
        if len(ring)>=3:
            patches.append([[round(x,2),round(z,2),height(x,z)] for x,z in ring])
    return [round(dx,5),round(dz,5)], patches


def roof_colour(id,scenes):
    samples=[v["buildings"][id] for v in scenes.values() if id in v["buildings"]]
    if len(samples)==3:
        rg=[(rgb[0]-rgb[1])/max(1,rgb[0]) for _,rgb in samples]
        if min(rg)>.07:
            # Multidate redness of 10 m mixed pixels only supports a coarse material colour.
            warm=statistics.median(rg)
            color = 0xb57969 if warm>.32 else 0xa48879 if warm>.20 else 0x9a8d82
            return color,"Sentinel-2 三期 10 米内部像元都有暖调；材质与色值属近似",samples[0][0]
    return 0x8f8278,"参照门口照片与小区屋顶总体色调估配",0


def build():
    world = json.loads(WORLD.read_bytes())
    survey = json.loads((ROOT/"public/data/jiufang-survey/survey.json").read_bytes())
    removed = set(survey.get("removals",[]))
    patches = {r["id"]:r["patch"] for r in survey["buildings"] if r.get("patch")}
    inventory = [{**b,**patches.get(b["id"],{})} for b in world["buildings"] if b["id"] not in removed]
    inventory.extend(survey.get("additions",[]))
    estate = get_estate()
    scenes = json.loads((TARGET/"roof-observations.json").read_bytes())
    matches_path=TARGET/"gate-matches.json"
    matches=json.loads(matches_path.read_bytes()) if matches_path.exists() else {}
    rows=[]
    for b in inventory:
        poly=orient(Polygon(b["footprint"], b.get("holes") or []),sign=1)
        if b["type"]!="apartments" or poly.area<200 or estate.intersection(poly).area<poly.area*.5:continue
        if len(poly.interiors):raise ValueError("Handle a newly mapped courtyard before filling its roof: "+b["id"])
        axis,planes=make_roof(poly)
        levels=b.get("levels") or max(3,min(7,round((b["height"]-1.4)/3.15)))
        floor_source="OSM 明记层数" if b.get("levels") else "既有楼高与本小区已标层高推算"
        color,roof_source,npixels=roof_colour(b["id"],scenes)
        if b["id"]=="shi-jiufang-1416057":
            color=0x9d604f
            roof_source="2025-04-18 WV03 正射影像目视确认完整棕红色屋顶；色值、坡度估配"
        edge=round(poly.distance(estate.exterior),1)
        match=matches.get(b["id"])
        evidence="占地与排布来自地理数据。米黄外墙、分格阳台及空调机参照同小区门口住宅，未找到该栋可配准的近照。"
        frontage=FRONTAGES.get(b["id"])
        if frontage:
            evidence=f"{frontage}弄通道旁的条形住宅。2025-04-18 正射影像可辨连续坡屋面与朝金杨路一侧的重复凸出阳台。阳台窗扇、室外机与配色沿用同小区住宅样式。"
        if match:
            evidence=match["evidence"]
            if match.get("floorCount"):
                levels=match["floorCount"]
                floor_source="门口原片可辨的窗排和底商层；上部细节有遮挡"
        rows.append(dict(id=b["id"],position=b["position"],axis=axis,roofPlanes=planes,
            roofRise=round(min(2.45,max(1.05,b["height"]*.082)),2),roofColor=color,roofEvidence=roof_source,roofPixelCount=npixels,
            height=b["height"],floorCount=levels,floorSource=floor_source,heightSource=b["heightSource"],
            extentSource=b.get("geometrySource"),distanceToBoundary=edge,
            sourceIds=[match["gate"]] if match else ["ortho2025",frontage] if frontage else ["757","785"],
            frontageGate=frontage,modelEvidence="gate-photo-match" if match else "ortho-frontage" if frontage else "estate-typology",
            modelLabel=match["label"] if match else "正射可见阳台排布 · 窗体估配" if frontage else "同小区住宅样式估配",evidence=evidence,
            photoMatch=match,doorNumber=None))
    views=[dict(id="jiufang-shop",name="757弄内 · 小严杂货店",hint="看杂货店的红底招牌、上方圆弧凸窗和屋檐小山花。",
                x=7563,z=-1537.6,heading=round(math.atan2(7539.59-7563,-1537.6+1522.46),5),tilt=-.20,fov=54,cleanView=True),
           dict(id="jiufang-balconies",name="785弄 · 门后阳台",hint="看门墙背后的封闭阳台、金属窗笼和空调机。",
                x=7779.81,z=-1763.78,heading=5.98365,tilt=-.16,fov=54,cleanView=True)]
    data=dict(estateId="w303188808",sources=SOURCES,buildings=rows,views=views,coordinates="project metres, x east / z south",
              roofSampleDates=[v["date"][:10] for v in scenes.values()])
    (TARGET/"facades.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    print(f"{len(rows)} residence footprints; {sum(bool(b['photoMatch']) for b in rows)} gate photograph matches")


if __name__=="__main__":
    build()
