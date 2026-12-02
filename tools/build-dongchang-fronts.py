"""Rectify the Dongchang Xincun shops from the December 2019 KartaView drive.

Requires Python, numpy, Pillow and opencv-python. Run from any working directory.
Image measurements below use a 400 x 300 reference view, before resampling the
2400 x 1800 source. They are annotations on the photographs, not geographic data.
"""
import json
import math
import argparse
import io
import html
import urllib.request
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/raw/dongchang"
DEST = ROOT / "public/data/dongchang-fronts"
AUTHOR = "© Grab and KartaView Contributors"
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"
SCALE = 4.0

# The y measurement is the threshold of the first-floor doors, in each photograph.
DOORS = {
    "east": [217,217,219,221,220,220,224,230,229,228,228,230],
    "middle": [190,185,183,188,189,191,190,192,193,194,194],
    "west": [211,212,213,214,215,214,214,214,215,215,215,214,215,215,
             216,215,215,215,215,215,218,216,214,214,215,217,214],
}
# Fractional minima on the same physical wall. Masks specify foreground objects
# only. Overlapping frames of that same position supply the replacement pixels.
REJECT = {
    59:[(0,0,13,250),(0,170,67,270),(135,176,195,260),(200,214,400,299)],
    60:[(247,0,298,270),(0,173,99,297),(118,191,184,292)],
    61:[(213,175,393,300)],62:[(99,0,161,225),(26,171,89,300),(184,195,254,305)],
    63:[(195,186,325,300),(0,185,54,280)],64:[(203,0,230,300),(310,0,380,290),(0,208,399,299)],
    65:[(94,0,155,300),(177,189,275,299)],66:[(0,0,31,284),(155,225,399,299)],
    67:[(85,162,127,270),(312,185,374,281)],68:[(303,0,372,285),(216,188,291,299)],
    69:[(191,166,241,250),(0,32,38,273)],70:[(360,0,400,288),(0,147,112,242)],
    71:[(160,0,246,285),(228,159,391,248),(0,154,110,222)],
    72:[(54,160,121,263),(187,198,315,290)],73:[(0,199,202,300)],
    74:[(42,0,151,296),(111,156,203,283),(200,196,277,295)],
    75:[(0,0,55,83),(252,0,281,300)],76:[(172,0,195,65),(304,0,399,218)],
    77:[(254,0,297,300),(0,205,72,299)],78:[(90,0,146,299),(18,154,57,258),(167,189,248,300)],
    79:[(0,0,68,298),(120,162,199,297),(286,160,339,255)],
    80:[(182,0,203,291),(293,0,348,290),(0,171,92,282)],81:[(0,0,173,300)],
    83:[(104,0,158,299),(268,175,400,300),(268,102,400,220)],
    84:[(311,0,395,300),(155,189,225,224)],85:[(216,187,309,224),(58,237,122,300)],
    86:[(41,0,86,300),(274,189,358,230)],87:[(231,0,282,292),(0,178,65,299)],
    88:[(289,0,359,297),(172,162,260,292)],89:[(279,164,356,300),(51,204,90,280)],
    90:[(187,187,226,299)],91:[(17,0,84,298),(333,167,399,240)],
    92:[(190,0,247,298),(0,198,111,295),(306,158,399,239)],
    93:[(362,0,400,294),(0,189,242,298),(260,150,348,230)],
    94:[(0,0,32,297),(191,184,395,297)],95:[(132,0,229,297),(15,181,150,300),(219,159,307,238)],
    96:[(203,153,353,299)],97:[(0,0,46,298),(195,152,283,240)],
    98:[(77,0,99,299),(211,0,277,299)],99:[(293,0,320,299),(4,146,35,250),(192,153,276,239)],
    100:[(97,0,151,300),(55,148,96,243),(174,160,250,240)],
    101:[(265,0,307,300),(131,150,166,248),(162,155,257,243)],
    102:[(138,0,164,300),(177,151,249,238),(241,203,336,299)],
    103:[(338,0,369,299),(174,153,260,235),(294,145,348,251),(216,204,282,298)],
    104:[(202,154,282,237),(157,207,236,298)],105:[(130,0,181,299),(229,153,307,236)],
    106:[(18,0,47,299),(260,148,351,234)],107:[(273,0,302,299),(111,177,184,300),(180,193,235,298),(348,162,400,229)],
    108:[(195,0,275,299),(148,147,188,243),(19,157,118,282)],109:[(105,0,141,299),(16,0,84,287),(266,159,338,246)],
}
# Interior bounds of complete, legible sign panels. Prefer one exposure across
# lettering. Below the lintel, additional viewpoints often see past a tree or bike.
SIGN = {
    59:[(94,11,269,185)],60:[(71,10,247,184)],61:[(51,10,229,175)],
    63:[(173,21,302,181)],65:[(151,31,300,195)],66:[(129,24,254,219)],
    67:[(84,20,239,187),(247,20,391,174)],68:[(2,28,221,186)],69:[(125,40,270,162)],
    70:[(209,40,337,183)],72:[(49,77,200,142),(274,81,393,135)],
    73:[(90,78,179,157),(180,76,253,135),(255,76,393,153)],
    75:[(40,78,112,145),(119,76,246,174)],76:[(82,79,160,144),(166,78,230,143)],
    77:[(55,79,223,147)],78:[(138,82,185,146)],79:[(45,82,150,143),(159,82,228,145)],
    81:[(253,86,349,162)],83:[(164,15,261,127)],84:[(122,16,317,187)],
    85:[(0,115,93,213),(95,6,223,202)],88:[(18,10,131,174)],
    89:[(192,6,364,113)],90:[(0,119,157,205),(155,12,253,169),(256,116,394,212)],
    93:[(104,12,368,119),(126,123,242,191)],94:[(33,25,182,140)],
    96:[(153,14,398,118)],97:[(148,108,259,156)],99:[(92,98,199,191)],
    101:[(81,15,242,141)],103:[(152,27,297,159),(8,19,149,175)],
    106:[(135,25,378,103)],107:[(10,23,259,102),(35,114,105,193)],
}

# Store extents are marked at a corner or shop jamb. Separate rows do not bridge
# the two photographed lanes or the western garden.
ROWS = [
    dict(key="east", title="东段 · 偶偶果园至岐山臊子面", frames=(59,70),
         left=(70,208), right=(59,273), depth=215, top=4.65,
         west=[884.65,649.77],east=[943.9,626.84], blocks=["w956369943","w956369944"],
         names=["偶偶果园","高记羊肉粉","1919","万事达图文","泉尔牛肉麺","堂屋糖水店","巴比馒头","居酒屋","中国移动","腾宣图文","东昌五金","藕香居","岐山臊子面"]),
    dict(key="middle", title="中段 · 张亮麻辣烫至千里香", frames=(71,81),
         left=(80,139),right=(71,236),depth=181,top=6.9,
         west=[827.66,665.51],east=[874.9,647.20],blocks=["w956369940"],
         names=["张亮麻辣烫","周师傅馅饼","桂林米粉","大鼓米线","佳佳米线","pokelab","鸟安","西安印象","阿萍洗衣","润居房产","千里香"]),
    dict(key="west",title="西段 · 百廷豪宅至全家",frames=(83,109),
         left=(108,97),right=(83,341),depth=210,top=4.45,
         west=[766.0,694.05],east=[822.1,672.45],blocks=["w956369947","w956369950"],
         names=["百廷豪宅","RAOYIN","黄山骨头汤","韩国料理","老大同","克丽缇娜","茶里","一点点","MY COFFEE","全家"]),
]

@lru_cache(3)
def features(n):
    image = cv2.resize(np.asarray(Image.open(RAW / f"{n}.jpg").convert("L")), (1000,750))
    mask = np.zeros_like(image)
    mask[:470] = 255
    points, descriptor = cv2.SIFT_create(4500).detectAndCompute(image,mask)
    return np.float32([p.pt for p in points]), descriptor

def registration(n):
    a,da = features(n)
    b,db = features(n+1)
    matches = cv2.BFMatcher(cv2.NORM_L2).knnMatch(db,da,k=2)
    good = [m for m,k in matches if m.distance < .76*k.distance]
    b0 = b[[m.queryIdx for m in good]]
    a0 = a[[m.trainIdx for m in good]]
    _, keep = cv2.estimateAffinePartial2D(b0,a0,method=cv2.RANSAC,ransacReprojThreshold=2.5,maxIters=4500)
    chosen = keep.ravel().astype(bool)
    shifts = (a0[chosen,0]-b0[chosen,0])*.4
    return float(np.median(shifts)),int(chosen.sum())

def annotation(row,n):
    start,end=row["frames"]
    return DOORS[row["key"]][n-start]

def mosaic(row):
    start,end=row["frames"]
    positions={start:0.0}
    evidence=[]
    for n in range(start,end):
        shift,count=registration(n)
        # After frame 108 the nearest SIFT cluster follows the curb / tree, not
        # the building. Its jamb is at x97 and x232 in the two source frames.
        if n==108:shift=97-232
        positions[n+1]=positions[n]+shift
        evidence.append({"pair":[n,n+1],"inliers":count,"shift":round(shift,2)})
    left=positions[row["left"][0]]+row["left"][1]
    right=positions[row["right"][0]]+row["right"][1]
    width=round((right-left)*SCALE)
    height=round(row["depth"]*SCALE)
    tiles=[]
    for tile_start in range(0,width,3600):
        tile_end=min(tile_start+3600,width)
        tx=np.arange(tile_start,tile_end,dtype=np.float32)/SCALE+left
        yy=np.arange(height,dtype=np.float32)[:,None]/SCALE-row["depth"]
        best=np.full((height,len(tx)),-1e6,dtype=np.float32)
        image=np.zeros((height,len(tx),3),np.uint8)
        for n,pos in positions.items():
            x=tx-pos
            if x[-1]<0 or x[0]>400:continue
            y=yy+annotation(row,n)
            valid=(x>=.5)&(x<399.5)&(y>=.4)&(y<299.5)
            score=np.broadcast_to(1-np.abs(x-200)/240,valid.shape).copy()
            for x0,y0,x1,y1 in REJECT.get(n,[]):
                # Avoid a harsh vertical seam when different photos have a
                # slightly different exposure or the facade plane is recessed.
                outside=np.maximum(np.maximum(x0-x,x-x1),np.maximum(y0-y,y-y1))
                score-=np.clip(1-outside/3,0,1)*2
            for x0,y0,x1,y1 in SIGN.get(n,[]):
                margin=np.minimum(np.minimum(x-x0,x1-x),np.minimum(y-y0,y1-y))
                score+=np.clip(margin/4,0,1)*3
            score[~valid]=-1e6
            choose=score>best
            if not choose.any():continue
            im=np.asarray(Image.open(RAW/f"{n}.jpg").convert("RGB"))
            mx,my=np.broadcast_arrays(x[None,:]*6,y*6)
            mapped=cv2.remap(im,np.ascontiguousarray(mx),np.ascontiguousarray(my),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
            image[choose]=mapped[choose];best[choose]=score[choose]
        if (best<-1e4).any():
            # Only the image border may need extending for the few top pixels
            # lying above the recorded field. All shop content remains observed.
            for col in np.flatnonzero(np.any(best<-1e4,axis=0)):
                valid_y=np.flatnonzero(best[:,col]>-1e4)
                if len(valid_y):image[:valid_y[0],col]=image[valid_y[0],col]
        if row["key"]=="west":
            # The tea counter sits behind the storefront plane. A wall-plane
            # stitch duplicates its counter as the car passes. Warp one clear
            # view of the counter to the shop jambs beneath the registered sign.
            a=round((positions[89]+193-left)*SCALE)
            b=round((positions[89]+364-left)*SCALE)
            y0=round((row["depth"]+115-annotation(row,89))*SCALE)
            y1=min(height,round((row["depth"]+213-annotation(row,89))*SCALE))
            lo,hi=max(tile_start,a),min(tile_end,b)
            if hi>lo:
                window=scaled_crop(90,(253,116,396,213)).resize((b-a,y1-y0),Image.Resampling.LANCZOS)
                image[y0:y1,lo-tile_start:hi-tile_start]=np.asarray(window)[:,lo-a:hi-a]
        name=f"{row['key']}-{len(tiles)+1}.webp"
        Image.fromarray(image).save(DEST/name,quality=93,method=5)
        tiles.append(dict(file=name,start=round(tile_start/width,7),end=round(tile_end/width,7),width=tile_end-tile_start,height=height))
    marks={
        "east":[(59,180,"岐山臊子面"),(63,239,"中国移动"),(69,192,"高记羊肉粉")],
        "middle":[(73,164,"阿萍洗衣"),(77,140,"大鼓米线"),(81,311,"张亮麻辣烫")],
        "west":[(83,170,"全家"),(89,280,"一点点"),(96,270,"老大同"),(107,140,"百廷豪宅")],
    }
    anchors=[]
    for frame,x,n in marks[row["key"]]:
        t=(positions[frame]+x-left)/(right-left)
        loc=[round(a+t*(b-a),2) for a,b in zip(row["west"],row["east"])]
        anchors.append(dict(name=n,frame=frame,referenceX=x,fraction=round(t,5),position=loc))
    return tiles,evidence,round(width/SCALE,2),anchors


def scaled_crop(frame,box):
    image=Image.open(RAW/f"{frame}.jpg").convert("RGB")
    return image.crop(tuple(round(v*6) for v in box))

def make_apartment_atlas(key):
    # Each material spans four different storeys. Only actual windows, balcony
    # fronts and condensers from this particular run of apartments are sampled.
    # Bollards, tree trunks, sky and ground-floor signage are excluded up here.
    # Each tuple is a photo number, a crop, and its width and height within a bay.
    samples = {
      "east":[(69,(49,1,144,29),.84,.51),(66,(238,1,315,23),.72,.54),
              (68,(80,1,159,27),.79,.51),(69,(244,1,318,30),.77,.56),
              (69,(337,1,387,27),.65,.54),(65,(176,1,249,22),.75,.45)],
      "middle":[(73,(141,1,207,48),.94,.74),(73,(213,1,260,48),.78,.73),
                (73,(263,1,323,51),.92,.77),(73,(325,1,374,50),.88,.75),
                (72,(238,3,287,51),.83,.73),(77,(57,2,117,48),.84,.73)],
      "west":[(97,(105,1,150,44),.76,.59),(97,(185,11,222,45),.70,.53),
              (97,(103,3,144,43),.78,.55),(97,(161,15,186,46),.68,.53),
              (97,(125,1,151,44),.66,.57),(97,(190,17,222,45),.72,.51)]
    }[key]
    width,bay,height=2016,336,368
    colors={"east":(218,207,181),"middle":(214,206,183),"west":(214,202,174)}
    base=colors[key]
    panel=Image.new("RGB",(width,height*4),base)
    from PIL import ImageDraw
    brush=ImageDraw.Draw(panel)
    for floor in range(4):
        oy=floor*height
        brush.rectangle((0,oy+height-19,width,oy+height-14),fill=tuple(c-14 for c in base))
        brush.rectangle((0,oy+height-13,width,oy+height-9),fill=tuple(min(255,c+8) for c in base))
        for k in range(6):
            n,crop,w,h=samples[(k+(floor%3)*2)%len(samples)]
            photo=scaled_crop(n,crop)
            window=photo.resize((round(bay*w),round(height*h)),Image.Resampling.LANCZOS)
            x=k*bay+(bay-window.width)//2;y=oy+round(height*(.13 if key=="middle" else .15))
            brush.rectangle((x-3,y-3,x+window.width+3,y+window.height+2),fill=tuple(c-19 for c in base))
            panel.paste(window,(x,y))
            brush.rectangle((x-6,y+window.height+2,x+window.width+6,y+window.height+7),fill=tuple(c-21 for c in base))
            brush.line((k*bay+1,oy+5,k*bay+1,oy+height-22),fill=tuple(c-10 for c in base),width=2)
    if key=="west":
        # A single open balcony with laundry appears above Old Datong. Use the
        # recorded balcony as an occasional whole unit, not on every floor.
        detail=scaled_crop(97,(67,1,248,86)).resize((606,304),Image.Resampling.LANCZOS)
        panel.paste(detail,(700,2*height+24))
    return panel

def upper_textures(catalog):
    for key,file in [("east","east-windows.webp"),("middle","middle-windows.webp"),("west","west-balconies.webp")]:
        make_apartment_atlas(key).save(DEST/file,quality=94)
    # Two different recordings of the courtyard-facing building. The eaves and
    # four rows of windows remain vertically registered and are not looped.
    photo=np.asarray(Image.open(RAW/"111.jpg").convert("RGB"))
    source=np.float32([[145,21],[307,21],[307,111],[145,116]])*6
    target=np.float32([[0,0],[1023,0],[1023,599],[0,599]])
    fixed=cv2.warpPerspective(photo,cv2.getPerspectiveTransform(source,target),(1024,600))
    Image.fromarray(fixed).save(DEST/"garden-apartments.webp",quality=94)
    # Ground level and blank west gable are visible beside Pucheng Rd in frame 115.
    scaled_crop(115,(175,152,187,170)).save(DEST/"garden-plaster.webp",quality=93)
    hedge=scaled_crop(73,(268,157,371,184))
    hedge.save(DEST/"planter.webp",quality=92)
    catalog["upper"]={
        "east":{"file":"east-windows.webp","periodMeters":17.3,"frames":[65,66,68,69],
                "method":"上部只拍到部分玻璃与防盗窗，按本段照片提取窗格，在本段较高楼层推覆。"},
        "middle":{"file":"middle-windows.webp","periodMeters":17.6,"frames":[72,73,77],
                  "method":"底层沿街门窗与一部分二楼为连续实拍。更高楼层按本排住宅实拍的窗、空调与防盗栏采样推覆。"},
        "west":{"file":"west-balconies.webp","periodMeters":16.3,"frames":[97],
                "method":"百廷至全家一段取老大同旁住宅的实拍封闭窗和开敞晾衣阳台，楼上排列按同段样本推覆。"},
    }
    catalog["courtyard"]={"building":"w956369946","file":"garden-apartments.webp","plaster":"garden-plaster.webp",
                          "frame":111,"start":0.0,"end":0.81,"bottomFraction":.26,"topFraction":.975,
                          "method":"根据浦城路街角、花园和邻栋遮挡识别住宅南面，可见的四层窗与空调直接配准，东端遮挡处由同面最近一排窗延续。"}

def source_records(download):
    manifest=RAW/"source.json"
    if manifest.exists():
        records=json.loads(manifest.read_text(encoding="utf-8-sig"))
    else:
        published=json.loads((DEST/"index.json").read_text(encoding="utf-8"))["sources"]
        records={str(a["frame"]):dict(id=a["id"],lng=a["lon"],lat=a["lat"],shotDate=a["date"],
                    imageProcUrl=a["original"]) for a in published}
    for n in range(59,116):
        f=RAW/f"{n}.jpg"
        if f.exists():continue
        if not download:raise SystemExit(f"Missing {f.name}. Run the builder with --fetch to acquire the credited KartaView source.")
        RAW.mkdir(parents=True,exist_ok=True)
        req=urllib.request.Request(records[str(n)]["imageProcUrl"],headers={"User-Agent":"DongchangFacadeStudy/1.0"})
        with urllib.request.urlopen(req,timeout=50) as response:
            src=Image.open(io.BytesIO(response.read())).convert("RGB")
        if src.width*3!=src.height*4 or src.width<2400:
            raise ValueError(f"Unexpected source dimensions for frame {n}: {src.size}")
        src.resize((2400,1800),Image.Resampling.LANCZOS).save(f,quality=96)
    return records

def credits(catalog):
    source_rows="".join(
        f'<tr><td>{s["frame"]}</td><td>{s["lon"]:.6f}, {s["lat"]:.6f}</td>'
        f'<td><a href="{html.escape(s["url"],quote=True)}">拍摄记录</a> · '
        f'<a href="{html.escape(s["original"],quote=True)}">原图</a></td></tr>'
        for s in catalog["sources"])
    content=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>东昌路沿街实拍与署名</title>
<style>body{{max-width:54rem;margin:3rem auto;padding:0 1rem;font:16px/1.65 system-ui;color:#203230;background:#f4f5ef}}h1,h2{{line-height:1.25}}a{{color:#165d50}}table{{border-collapse:collapse}}td,th{{padding:.25rem 1rem .25rem 0;text-align:left;border-bottom:1px solid #d7ddd7}}</style>
<main><h1>东昌路沿街实拍</h1><p>2019 年 12 月 23 日，KartaView 采集序列 3392481。原始影像署名
<strong>© Grab and KartaView Contributors</strong>。本页的店面拼图、窗格、庭院住宅、花坛和纹理派生文件均以
<a href="{LICENSE}">CC BY-SA 4.0</a> 提供。<a href="https://kartaview.org/terms">平台条款</a></p>
<p>三段店面按真实顺序配准到住宅的临街南面，底商拼接长度约 175 米。高楼间的随车定位有误差。
东侧两处巷口及西侧花园保留开口。上层住宅中，底商照片实际拍到的窗与空调先按照片呈现；
其余楼层由同一段实拍窗样推覆。院内住宅另用第 111 帧的四层窗面。少量单帧遮挡和旧店招保留在画面中。</p>
<h2>拍摄记录</h2><p>下表给出采集者原始经纬度。图像经过局部配准、遮挡筛选、门窗透视校正、裁切及 WebP 转码。
第 82 帧主要为前景车辆，用于核对经过次序。<a href="index.json">配准清单与各段来源</a> · 
<a href="https://www.openstreetmap.org/copyright">建筑轮廓 © OpenStreetMap contributors</a></p>
<table><thead><tr><th>帧号</th><th>经度、纬度</th><th>影像</th></tr></thead><tbody>{source_rows}</tbody></table></main></html>"""
    (DEST/"credits.html").write_text(content,encoding="utf-8")

def run():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch",action="store_true",help="download missing, credited source photographs")
    args=parser.parse_args()
    cv2.setNumThreads(4)
    DEST.mkdir(parents=True,exist_ok=True)
    sources=source_records(args.fetch)
    catalog={"date":"2019-12-23","author":AUTHOR,"license":"CC BY-SA 4.0","licenseUrl":LICENSE,"sections":[],"sources":[]}
    for row in ROWS:
        tiles,pairs,reference_width,anchors=mosaic(row)
        data={k:v for k,v in row.items() if k not in {"left","right","depth","frames"}}
        data.update(tiles=tiles,frames=list(range(row["frames"][0],row["frames"][1]+1)),pairs=pairs,referenceWidth=reference_width,
                    anchors=anchors,meters=round(math.dist(row["west"],row["east"]),2))
        catalog["sections"].append(data)
        print(row["key"],reference_width,len(tiles),flush=True)
    for n in range(59,116):
        raw=sources[str(n)]
        catalog["sources"].append(dict(frame=n,id=raw["id"],original=raw["imageProcUrl"],
            url="https://kartaview.org/details/3392481/"+str(n),lon=float(raw["lng"]),lat=float(raw["lat"]),date=raw["shotDate"][:10]))
    upper_textures(catalog)
    catalog["estimatedHeights"]={"w956369944":{"neighbor":"w956369943","meters":21.6},
                                 "w956369947":{"neighbor":"w956369950","meters":20.5}}
    credits(catalog)
    (DEST/"index.json").write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

if __name__=="__main__":
    run()

