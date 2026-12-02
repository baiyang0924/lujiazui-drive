"""Build georeferenced Jinyang street furniture and rectify openly licensed photographs.
Run from the project with Python, Pillow, NumPy, OpenCV and Shapely. --fetch retrieves the
selected originals/previews from Wikimedia Commons and official KartaView photo records.
"""
import argparse
import html
import json
import math
import os
import re
import tempfile
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict

import cv2
import numpy as np
from PIL import Image, ImageOps, ImageDraw
from shapely.geometry import Point,Polygon,LineString
from shapely.ops import unary_union

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"public/data/jinyang-places"
CACHE=Path(os.environ.get("JINYANG_PLACES_CACHE",Path(tempfile.gettempdir())/"lf-jinyang-places"))
CACHE.mkdir(parents=True,exist_ok=True);OUT.mkdir(parents=True,exist_ok=True)
OX,OY=121.498,31.2405
EAST=111320*math.cos(math.radians(OY));NORTH=110540
def xy(lon,lat):return [round((lon-OX)*EAST,3),round((OY-lat)*NORTH,3)]
def wgs(x,z):return OX+x/EAST,OY-z/NORTH
def dg(angle):return round(angle%360,2)
def bearing(a,b):return dg(math.degrees(math.atan2(b[0]-a[0],a[1]-b[1])))
def clean(s):return html.unescape(re.sub(r"<[^>]+>","",str(s))).strip()
def write(name,data): (OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=1),encoding="utf8")
def download(url):
    req=urllib.request.Request(urllib.parse.quote(url,safe=":/%()?&=#,+;"),headers={"User-Agent":"JinyangDistrictModel/1.0 (open attribution)"})
    with urllib.request.urlopen(req,timeout=30) as stream:return stream.read()
def ensure(file,url):
    if not file.exists():file.write_bytes(download(url))
    return file
def api(params):
    return "https://commons.wikimedia.org/w/api.php?"+urllib.parse.urlencode({"action":"query","format":"json",**params})

EXITS=[
    (1,"3100353631","198116506","170936000",35),
    (2,"3100353131","198116504","170936015",215),
    (3,"3100353132","198116499","170936008",215),
    (4,"3100341940","198116496","170936011",35),
]
# Roof outlines surveyed in Overture's 2026-11-18.0 release. Match to OSM entrance nodes.
HOODS=[
 ("ea498b55-c567-4194-9edc-12086d98e9ef",[[7629.66,-2088.54],[7624.56,-2092.09],[7617.41,-2080.94],[7622.0,-2077.39]]),
 ("f54e0514-9920-4a26-8c09-a0d9e8641705",[[7596.98,-2042.92],[7592.39,-2046.47],[7582.69,-2035.82],[7587.28,-2031.77]]),
 ("976373db-a85c-4295-9fd4-4b4a4e6f2116",[[7544.91,-2084.48],[7539.29,-2089.55],[7526.52,-2074.35],[7532.14,-2069.28]]),
 ("11f73ce0-f17c-4869-9859-a868c2071446",[[7572.48,-2131.63],[7564.31,-2118.95],[7568.39,-2116.42],[7576.56,-2129.09]])]
# Fitted poses are independent of the unmodified EXIF positions in views.json.
# Seven roof/sign image control points at 540x405 yield the game cameras below.
CAMERAS=[
 (7624.119,-2100.018,-3.33160,.00535,56.48,7.6),
 (7575.943,-2032.660,1.37673,.06157,68.54,6.9),
 (7531.129,-2062.753,-.05982,.11583,75.18,8.2),
 (7572.941,-2140.076,-3.22197,-.01538,57.69,7.9)]
# Source coordinates are measured on normalized 540 px wide, correctly oriented Wikimedia photographs.
STATION_SIGNS=[
    [(213,125),(325,101),(325,119),(213,143)],
    [(205,96),(313,115),(313,131),(206,114)],
    [(218,115),(328,82),(328,101),(218,132)],
    [(222,132),(326,111),(326,129),(222,147)],
]
STATION_PYLONS=[
    [(359,194),(402,194),(402,342),(359,342)],
    [(423,108),(500,108),(500,357),(423,357)],
    [(131,170),(184,169),(184,348),(128,348)],
    [(459,132),(519,132),(519,345),(459,345)],
]
# The large advertisement on the side bay varies by entrance. Crop the recorded wall, not the street beyond.
STATION_SIDES=[
    [(237,161),(328,147),(328,205),(236,214)],
    [(258,155),(296,143),(296,172),(262,178)],
    [(354,123),(406,148),(406,182),(354,177)],
    [(361,162),(399,176),(398,198),(360,197)],
]
# The outside wall is a different photographed advertisement to the one seen inside the stairs.
# Order corners from the rear of the hood to the near end, matching the unwrapped wall UV.
OUTER_SIDES=[
    [(473,185),(422,151),(422,203),(473,197)],
    [(115,179),(177,118),(177,177),(115,193)],
    [(441,171),(364,112),(364,177),(441,184)],
    [(439,184),(356,139),(356,201),(439,195)],
]
KARTA=[
  ("1227308905","jinyang-mall","金杨第一商城 · 枣庄路转角","商场下方金色珠宝店面、街角雨篷与行道树在同一画面，拍摄日期见下。"),
  ("1227308801","jinyang-mall-door","金杨第一商城 · 入口","门楣留有“金杨第一商城 入口”字样，左侧为当年的咖啡店。"),
  ("1227308749","jinyang-mall-arc","金杨第一商城 · 拱窗铺面","白色楼上的拱形窗位于黑色店招上方。"),
  ("1227308657","jinyang-post","金杨邮政 · 临街门面","绿色金色邮政招牌、邮筒和临街广告箱出现在同一帧。"),
  ("1227308625","jinyang-fashion-gate","金杨服饰城 · 院门","门柱可辨“金杨服饰城”，上方为酒店拱形招牌；影像摄于 2019 年。"),
  ("1227308041","jinyang-jinzhi-gate","金芝苑 · 枣庄路出入口","按拍摄坐标、道路朝向和 OSM 金芝苑边界与内部车道定位。"),
  ("1227308969","jinyang-crossing","枣庄路与金杨路 · 过街","斑马线、分道柱、转角门面和行道树的实拍。"),
  ("1227310041","jinyang-bus-terminal","金杨路金口路 · 首末站候车廊","浅绿色候车廊前留有电子发车屏、白底线路表与分道等候栏。屏幕和时刻表为 2019 年拍摄记录。"),
]
CAFE_REFERENCE=("1227613305",None,"金杨第一商城 · 咖啡店正面","另一条采集轨迹的现场照片避开了停在店前的货车，用于咖啡店正面纹理。")
def rectified(im,quad,size,reference=540):
    a=np.float32(quad)*(im.width/reference)
    b=np.float32([[0,0],[size[0]-1,0],[size[0]-1,size[1]-1],[0,size[1]-1]])
    mat=cv2.getPerspectiveTransform(a,b)
    return Image.fromarray(cv2.warpPerspective(np.array(im),mat,size,flags=cv2.INTER_CUBIC))
def crop(out,im,quad,size,reference=540):
    tile=rectified(im,quad,size,reference)
    tile.save(OUT/(out+".webp"),quality=91,method=6)
def round_sign(out,im,quad,reference=540):
    tile=rectified(im,quad,(128,128),reference).convert("RGBA")
    alpha=Image.new("L",tile.size);ImageDraw.Draw(alpha).ellipse((2,2,125,125),fill=255);tile.putalpha(alpha)
    tile.save(OUT/(out+".webp"),quality=93,method=6)
def local_image(file):
    with Image.open(file) as im:return ImageOps.exif_transpose(im).convert("RGB")
def save_view(im,id):
    v=im.copy();v.thumbnail((1600,1250),Image.Resampling.LANCZOS);v.save(OUT/(id+".webp"),quality=88,method=6)
    return dict(url="/data/jinyang-places/"+id+".webp",width=v.width,height=v.height)
def map_data():
    x=ET.parse(ROOT/"data/raw/jinyang/jinyang.osm").getroot()
    nodes={n.get("id"):n for n in x.findall("node")}
    ways={w.get("id"):w for w in x.findall("way")}
    def geom(w):return [xy(float(nodes[n.get("ref")].get("lon")),float(nodes[n.get("ref")].get("lat"))) for n in w.findall("nd")]
    tags=lambda el:{t.get("k"):t.get("v") for t in el.findall("tag")}
    locations=lambda n:xy(float(n.get("lon")),float(n.get("lat")))
    def wayref(w):return "https://www.openstreetmap.org/way/"+w
    world=json.loads((ROOT/"public/data/jinyang/world.json").read_bytes())
    surface=world["districtGeometry"]["surfaces"]
    roadsUnion=unary_union([Polygon(s["footprint"],s["holes"])for kind in ("road","roadLocal","cycle")for s in surface.get(kind,[])])
    roads={k:(LineString(geom(w)),tags(w)) for k,w in ways.items() if tags(w).get("highway") in ["primary","secondary","tertiary","residential","unclassified","living_street"]}
    stations=[]
    for n,idn,*_ in EXITS:
        pt=locations(nodes[idn]);angle=math.radians(EXITS[n-1][-1]);uid,roof=HOODS[n-1]
        front=sorted(roof,key=lambda q:q[0]*math.sin(angle)-q[1]*math.cos(angle),reverse=True)
        mid=lambda pair:[(pair[0][i]+pair[1][i])/2 for i in (0,1)]
        tip,tail=mid(front[:2]),mid(front[2:]);direction=bearing(tail,tip);length=math.dist(tip,tail)
        width=(math.dist(front[0],front[1])+math.dist(front[2],front[3]))/2
        origin=[round(tip[i]+(tail[i]-tip[i])*.64/length,3) for i in (0,1)]
        pose=dict(zip(("x","z","heading","tilt","fov","pixelRmsAt540"),CAMERAS[n-1]))
        pose["angleUnit"]="radians";pose["fovUnit"]="degrees"
        a=math.pi-math.radians(direction);c,s=math.cos(a),math.sin(a)
        project=lambda x,z:[origin[0]+x*c+z*s,origin[1]+z*c-x*s]
        unproject=lambda x,z:[round((x-origin[0])*c-(z-origin[1])*s,3),round((z-origin[1])*c+(x-origin[0])*s,3)]
        rect=Polygon([project(x,z)for x,z in [(-7.7,-length-1),(7.7,-length-1),(7.7,10.5),(-7.7,10.5)]])
        remainder=rect.difference(roadsUnion)
        containing=max((g for g in getattr(remainder,"geoms",[remainder])if g.geom_type=="Polygon"),key=lambda g:g.area)
        apron=[unproject(x,z) for x,z in list(containing.exterior.coords)[:-1]]
        stations.append(dict(number=n,osm="n"+idn,p=pt,roofId=uid,roofFootprint=roof,roofOrigin=origin,roofLength=round(length,2),apron=apron,viewpoint=pose,
                             roofWidth=round(width,2),frontBearing=direction,source="https://www.openstreetmap.org/node/"+idn))
    stops=[]
    for idn,n in nodes.items():
        t=tags(n);p=locations(n)
        if t.get("highway")!="bus_stop" or t.get("name") not in {"金桥路张杨路","金桥路地铁站","金杨路金桥路","金杨路枣庄路","枣庄路金杨路","金杨路金口路","金桥路金杨路","张杨路金桥路","张杨北路金桥路"}:continue
        road=min(roads.values(),key=lambda v:Point(p).distance(v[0]))[0]
        to=road.interpolate(road.project(Point(p)));direction=bearing(p,to.coords[0])
        routes=[]
        for rel in x.findall("relation"):
            rt=tags(rel)
            if rt.get("route")!="bus" or not rt.get("ref"):continue
            if any(m.get("type")=="node" and m.get("ref")==idn for m in rel.findall("member")):
                routes.append({"ref":rt["ref"],"to":rt.get("to",""),"osm":"r"+rel.get("id")})
        stops.append(dict(osm="n"+idn,name=t["name"],p=p,frontBearing=direction,shelter=t.get("shelter")=="yes",routes=routes,source="https://www.openstreetmap.org/node/"+idn))
    mall=geom(ways["851967887"])[:-1]
    return dict(exits=stations,stops=stops,mall={"osm":"w851967887","p":mall,"height":20.1,
       "heightSource":"CNBH-10m (2020), local CNBH raster; independent footprint sampling returned 20.28 m from 50 cells; district raster pipeline returned 20.1 m","source":wayref("851967887")}),nodes,ways
def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--fetch",action="store_true");options=parser.parse_args()
    data,nodes,ways=map_data()
    wfile=CACHE/"commons.json"
    if not wfile.exists() and options.fetch:
        records=json.loads(download(api(dict(generator="categorymembers",gcmtitle="Category:Jinqiao Road Station",gcmtype="file",gcmlimit=100,prop="imageinfo",iiprop="url|extmetadata|size",iiurlwidth=1280))))["query"]["pages"]
        wfile.write_text(json.dumps(records,ensure_ascii=False),encoding="utf8")
    commons=json.loads(wfile.read_bytes())
    photos=[];credits=[];captures={}
    for index,(_,node,new,old,front) in enumerate(EXITS):
        for key in [new,old]:
            rec=commons[key];info=rec["imageinfo"][0];ext=info["extmetadata"];src=info["descriptionurl"]
            file=CACHE/(key+"-preview.jpg")
            if options.fetch and not file.exists():
                try:ensure(file,info["thumburl"])
                except OSError:ensure(file,info["thumburl"].split("?")[0].replace("thumb.wikimedia.org","upload.wikimedia.org"))
            image=local_image(file)
            credit=dict(id=key,author=clean(ext["Artist"]["value"]),license=ext["LicenseShortName"]["value"],licenseUrl=ext["LicenseUrl"]["value"],
                date=clean(ext["DateTimeOriginal"]["value"])[:10],source=src,original=info["url"],download=info["thumburl"],title=rec["title"][5:])
            credits.append(credit)
            if key=="170936000":
                crop("line-6-direction",image,[(69,115),(103,138),(104,170),(67,156)],(288,144))
            if key=="198116506":
                round_sign("metro-mark",image,[(368.9,73),(384.4,73),(385.9,107.4),(370.4,107.4)])
            if key=="198116504":
                crop("exit-2-boundary",image,[(452,185),(510,182),(510,224),(452,224)],(256,160))
                crop("exit-2-wall-sign",image,[(433,186),(447,186),(447,211),(433,211)],(96,148))
                # The live crown extends beyond the frame. Keep a feathered patch within photographed foliage.
                scl=image.width/540
                leaves=np.array(image.crop(tuple(round(v*scl)for v in (357,5,540,172))).resize((432,350)))
                yy,xx=np.ogrid[:350,:432];ellipse=((xx-214)/213)**2+((yy-177)/172)**2
                alpha=np.clip((1-ellipse)*9,0,1)
                rgb=leaves.astype(float)
                blue=(rgb[:,:,2]>rgb[:,:,1]*1.17)&(rgb[:,:,2]>rgb[:,:,0]*1.25)
                alpha[blue]=0
                out=Image.fromarray(leaves).convert("RGBA");out.putalpha(Image.fromarray((alpha*255).astype(np.uint8)))
                out.save(OUT/"exit-2-canopy.webp",quality=89,method=6)
            if key==old:
                crop("totem-"+str(index+1),image,STATION_PYLONS[index],(160,560));continue
            crop("fascia-"+str(index+1),image,STATION_SIGNS[index],(640,82))
            crop("side-"+str(index+1),image,STATION_SIDES[index],(320,216))
            crop("outer-side-"+str(index+1),image,OUTER_SIDES[index],(512,192))
            lon,lat=float(ext["GPSLongitude"]["value"]),float(ext["GPSLatitude"]["value"]);x,z=xy(lon,lat)
            pid="jinyang-exit-"+str(index+1)
            photos.append({**credit,**save_view(image,pid),"id":pid,"kind":"photo","name":"金桥路站 "+str(index+1)+" 号口","lon":lon,"lat":lat,"x":x,"z":z,
                          "heading":bearing([x,z],data["exits"][index]["p"]),"headingSource":"摄影 GPS 指向对应 OSM 出入口","caption":"2026 年拍摄的 "+str(index+1)+" 号口。站名栏、波形金属顶、扶手与墙体可与模型对照。"})
    records={}
    for file in CACHE.glob("*.json"):
        if re.fullmatch(r"\d+-\d+\.json",file.name):
            records.update({d["id"]:d for d in json.loads(file.read_bytes())["result"]["data"]})
    for key,pid,name,caption in [*KARTA,CAFE_REFERENCE]:
        if key not in records and options.fetch:records[key]=json.loads(download("https://api.kartaview.org/2.0/photo/"+key))["result"]["data"]
        p=records[key];src="https://kartaview.org/details/"+p["sequenceId"]+"/"+p["sequenceIndex"]
        file=next((CACHE/(key+v) for v in [".jpg","-large.jpg","-preview.jpg"] if (CACHE/(key+v)).exists()),None)
        if options.fetch and (not file or file.name.endswith("-preview.jpg")):
            try:file=ensure(CACHE/(key+".jpg"),p["imageProcUrl"])
            except OSError:file=ensure(CACHE/(key+"-large.jpg"),p["imageLthUrl"])
        im=local_image(file);captures[key]=im
        lon,lat=float(p["lng"]),float(p["lat"]);x,z=xy(lon,lat)
        credit=dict(id=key,author="© Grab and KartaView Contributors",license="CC BY-SA 4.0",licenseUrl="https://creativecommons.org/licenses/by-sa/4.0/",
                    date=p["shotDate"][:10],source=src,original=p["imageProcUrl"],download=p["imageLthUrl"],title=name)
        if pid is None:
            credits.append({**credit,"derivative":"store-cafe.webp","note":caption})
            continue
        credits.append(credit);photos.append({**credit,**save_view(im,pid),"id":pid,"kind":"photo","name":name,"lon":lon,"lat":lat,"x":x,"z":z,"heading":None,
            "travelHeading":float(p["heading"]),"caption":caption,"sequence":int(p["sequenceId"]),"sequenceIndex":int(p["sequenceIndex"])})
    # Only this side-facing frame has an independently identifiable, surveyed platform facade to aim at.
    terminal={"id":"jy-383c9d08-7b56-45a4-81fb-db4efa0e8a93","osm":"n4923299043","name":"金杨路金口路首末站",
              "roof":[[7376.93,-1212.08],[7381.52,-1208.53],[7397.86,-1229.31],[7392.75,-1233.37]],
              "photo":"jinyang-bus-terminal","height":3.7,"heightSource":"候车廊顶高由实拍人高、候车栏杆与柱跨估算"}
    terminal["p"]=[(terminal["roof"][1][i]+terminal["roof"][2][i])/2 for i in (0,1)]
    bus=next(p for p in photos if p["id"]==terminal["photo"]);bus["heading"]=bearing([bus["x"],bus["z"]],terminal["p"])
    bus["headingSource"]="摄像坐标指向已配准的 Overture 候车廊前沿，方位为近似值"
    data["terminal"]=terminal
    for item in photos:item["headingDegrees"]=item["heading"]
    write("sources.json",credits);write("views.json",{"headingUnit":"degrees","points":photos})
    write("furniture.json",data)
    derive_stores(captures,data,photos,ways,nodes)
    print(len(photos),"photos,",len(data["stops"]),"OSM stop platforms, four registered metro exits")
def derive_stores(images,data,photos,ways,nodes):
    # Coordinates were measured on 720x540 side-facing source photos. Correct each distinct shop panel individually.
    facades=[
      ("store-jewelry","1227308905",[(284,147),(704,117),(701,306),(287,298)],(1024,420)),
      ("store-cafe","1227613305",[(72,222),(264,222),(264,345),(72,345)],(608,384)),
      ("store-entry","1227308801",[(407,169),(548,168),(548,300),(407,298)],(512,432)),
      ("store-polo","1227308749",[(262,129),(509,129),(510,316),(263,315)],(704,512)),
      ("store-post","1227308657",[(241,166),(548,148),(548,313),(241,312)],(768,400)),
      ("store-corner","1227308969",[(314,223),(466,201),(467,303),(316,292)],(672,304)),
      ("store-arch","1227308749",[(503,30),(609,28),(611,178),(504,179)],(300,432)),
      ("fashion-pillar","1227308625",[(300,162),(327,160),(327,264),(299,263)],(144,512)),
      ("gate-brick","1227308041",[(57,204),(76,204),(87,216),(44,215)],(128,128)),
      ("portal-stone",None,[(239,216),(269,214),(269,241),(239,246)],(128,128)),
      ("bus-led","1227310041",[(270,234),(339,234),(339,274),(270,274)],(320,188)),
      ("bus-timetable","1227310041",[(364,247),(408,247),(408,319),(364,319)],(224,350)),
      ("bus-poster","1227310041",[(165,245),(200,245),(200,313),(165,313)],(144,272)),
      ("bus-tiles","1227310041",[(184,316),(226,316),(226,352),(184,352)],(128,120)),
    ]
    for name,key,q,size in facades:
        if key is None:
            im=local_image(CACHE/"198116499-preview.jpg");crop(name,im,q,size);continue
        crop(name,images[key],q,size,800 if name.startswith("bus-") else 720)
    for name,box in [("gate-cycle",(102.2,222.3,119.9,239)),("gate-car",(130.0,223.0,147.3,239.0))]:
        l,t,r,b=box;round_sign(name,images["1227308041"],[(l,t),(r,t),(r,b),(l,b)],720)
    im=images["1227308625"].resize((1440,1080),Image.Resampling.LANCZOS).convert("RGBA")
    arr=np.array(im);yy,xx=np.ogrid[:1080,:1440];px=xx/2;py=yy/2
    arc=87+.0035*(px-450)**2
    # Isolate dark steel/green characters in the photographed arch. The building behind is outside this mask.
    mask=(px>297)&(px<602)&(py>arc-15)&(py<arc+22)
    rgb=arr[:,:,:3].astype(float);dark=(rgb[:,:,1]<127)&(rgb[:,:,1]>rgb[:,:,0]*.98)
    arr[:,:,3]=np.uint8(mask&dark)*255
    Image.fromarray(arr).crop((586,130,1214,345)).save(OUT/"fashion-arch.webp",quality=93,method=6)
    def photosite(id):return next(p for p in photos if p["id"]==id)
    def right_of_camera(p,m):
        a=math.radians(p["travelHeading"]+90)
        return [round(p["x"]+math.sin(a)*m,3),round(p["z"]-math.cos(a)*m,3)]
    fashion=photosite("jinyang-fashion-gate");house=photosite("jinyang-jinzhi-gate")
    poly=Polygon(data["mall"]["p"]);road=LineString(data["mall"]["p"][4:]+[data["mall"]["p"][0]])
    data["mall"]["upperFootprint"]=[[round(x,3),round(z,3)] for x,z in list(poly.buffer(-7.5,join_style=2).exterior.coords)[:-1]]
    data["mall"]["commercialEdge"]=list(map(list,road.coords))
    data["mall"]["frontages"]=[
     [36,58,"corner"],[58,76,"jewelry"],[76,87,"cafe"],[87,92.5,"entry"],
     [92.5,104,"polo"],[109,126.47,"post"]]
    # Match the captured residential driveway to the intersection of its mapped street and estate boundary.
    def points(w):return [xy(float(nodes[n.get("ref")].get("lon")),float(nodes[n.get("ref")].get("lat"))) for n in ways[w].findall("nd")]
    cross=LineString(points("759951868")).intersection(Polygon(points("981904324")).boundary)
    expected=Point(right_of_camera(house,24))
    candidates=[g for g in getattr(cross,"geoms",[cross]) if g.geom_type=="Point"]
    housePt=min(candidates,key=lambda q:q.distance(expected)) if candidates else expected
    data["gates"]=[
       {"kind":"fashion","name":"金杨服饰城","p":right_of_camera(fashion,19),"frontBearing":dg(fashion["travelHeading"]-90),
        "locationEvidence":"2019侧摄与路缘、商场位置配准，非测量定位","photo":"jinyang-fashion-gate"},
       {"kind":"residential","name":"金芝苑","p":list(housePt.coords[0]),"frontBearing":dg(house["travelHeading"]-90),
        "locationEvidence":"OSM w759951868 车道和 w981904324 金芝苑边界及实拍对照","photo":"jinyang-jinzhi-gate"}]
    write("furniture.json",data)
if __name__=="__main__":
    main()
