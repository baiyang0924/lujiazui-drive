"""Project each visible Jinqiao roof from Shanghai's existing 2026 tiles. Requires Pillow, NumPy, OpenCV and Node."""
from pathlib import Path
import json
import math
import subprocess
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
RAW=ROOT/'public/data/aerial-ground'
DEST=ROOT/'public/data/jinqiao-malls'
INDEX=json.loads((RAW/'index.json').read_bytes())
# Survey sheet coordinates are in metres with three / five display pixels per metre.
SHEETS={'N':(7115,-2190,3),'S':(7000,-1895,3),'J':(7425,-1975,5)}
# image -> ground offset (metres). Trace only the visible upper surface, inside the roof parapet.
# A disjoint low roof behind a high one can have several masks.
ROOFS={
 'w275404650':('N',[-3.3,10.3], [
   [(119,137),(209,39),(284,88),(403,181),(432,217),(359,291),(321,327),(298,370),(224,280),(175,208)]]),
 'w275404651':('N',[-2.4,9.1], [
   [(437,333),(487,254),(674,381),(643,427),(615,458)]]),
 'w275404653':('N',[-3.7,11.2], [
   [(679,508),(717,428),(851,516),(868,531),(939,565),(893,643),(811,600),(745,548)]]),
 'w275404652':('N',[-2.1,8.9], [
   [(326,428),(399,355),(455,397),(433,432),(420,442),(449,470),(420,510),(403,531),(355,492)]]),
 'w275404655':('N',[-2.0,9.1], [
   [(428,581),(469,526),(531,569),(554,544),(601,578),(584,605),(708,694),(692,725),
    (594,813),(541,760),(494,700),(456,643)]]),
 'jy-ca0b2456-13b1-46fb-b830-36e37d783ee6':('N',[-1.1,4.9],[
   [(727,668),(742,647),(812,696),(792,721)]]),
 'jinqiao-lifehub-6-tower':('N',[1.2,24.7],[
   [(616,797),(717,714),(781,774),(672,864)]]),
 'w275404656':('N',[-1.0,8.6],[
   [(722,735),(741,719),(750,728),(766,713),(798,748),(786,759)],
   [(613,859),(617,848),(630,862),(625,871)]]),
 'w275404657':('S',[-1.2,3.7],[
   [(827,178),(950,86),(960,101),(841,197)]]),
 'w275404658':('S',[-1.2,3.7],[
   [(700,278),(804,201),(816,220),(711,297)]]),
 'w275404740':('S',[-1.2,3.7],[
   [(557,398),(672,308),(686,325),(570,414)]]),
 'w275404741':('S',[-1.7,7.8],[
   [(62,531),(89,498),(150,536),(156,510),(222,526),(263,520),(321,502),(446,406),
    (465,398),(500,435),(365,546),(295,590),(244,629),(229,607),(170,605),(116,577)]]),
 'jinqiao-jiujin-podium':('J',[-2.1,11.9],[
   [(199,423),(291,316),(351,253),(410,219),(439,208),(362,297),(345,345),(339,407),(325,454),(298,461),(255,438)],
   [(205,430),(249,449),(306,477),(334,477),(389,525),(367,563),(324,539)],
   [(808,392),(892,313),(913,247),(980,260),(950,418),(912,407)]]),
 'jinqiao-jiujin-tower':('J',[-4.8,30.5],[
   [(357,343),(491,212),(556,180),(613,177),(773,230),(752,328),(665,310),(610,291),(594,260),(542,280),(541,326),(448,415)]])
}
# an elevated roof light, service housing, planted patch, or equipment bank (visible parallelograms).
FEATURES={
 'w275404650':[('metal-roof',[(213,142),(280,88),(375,167),(319,225)],1.3),
               ('plant',[(298,249),(327,223),(346,243),(319,269)],1.35)],
 'w275404651':[('garden',[(446,323),(462,304),(512,340),(497,358)],.25),
               ('plant',[(538,343),(555,321),(610,360),(592,383)],1.55),
               ('garden',[(595,411),(613,391),(642,412),(628,433)],.3)],
 'w275404652':[('plant',[(370,412),(397,378),(417,394),(392,426)],1.1)],
 'w275404653':[('garden',[(690,491),(709,460),(750,484),(730,512)],.29),
               ('plant',[(760,506),(776,485),(820,512),(807,533)],1.2),
               ('garden',[(833,602),(844,583),(887,609),(875,626)],.32)],
 'w275404655':[('barrel',[(553,758),(573,733),(604,754),(584,780)],2.15),
               ('plant',[(474,567),(489,550),(507,567),(494,580)],.95),
               ('plant',[(606,679),(625,656),(652,675),(634,701)],1.1)],
 'jinqiao-lifehub-6-tower':[('duct',[(663,816),(687,795),(690,798),(666,821)],.92),
                ('duct',[(670,825),(695,803),(700,805),(674,829)],.9),
                ('plant',[(675,781),(691,768),(700,779),(683,792)],1.45)],
 'w275404741':[('barrel',[(233,520),(316,503),(373,550),(241,627)],1.8),
               ('metal-roof',[(145,539),(170,533),(204,547),(183,582)],1.0)],
 'jinqiao-jiujin-podium':[('plant',[(299,364),(324,342),(333,352),(311,383)],1.35)],
 'jinqiao-jiujin-tower':[('plant',[(417,333),(444,303),(456,312),(427,344)],1.2),
                        ('plant',[(457,292),(500,247),(511,254),(467,302)],1.1),
                        ('plant',[(631,219),(689,232),(686,248),(628,235)],1.5),
                        ('plant',[(703,234),(749,246),(746,264),(699,251)],1.45)]
}

def world_buildings():
    js="""import fs from 'node:fs';import {prepareJinqiaoMalls} from './public/src/world/jinqiao-malls.js';
const w=JSON.parse(fs.readFileSync('public/data/jinyang/world.json'));const ids=prepareJinqiaoMalls(w);
console.log(JSON.stringify(w.buildings.filter(b=>ids.includes(b.id))));"""
    return {b['id']:b for b in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT))}

def build():
    by_id=world_buildings()
    cached={}
    width,height=1024,1024
    atlas=Image.new('RGBA',(width,height))
    x_next=y_next=row_height=0
    info={}
    for key,(sheet,shift,masks) in ROOFS.items():
        b=by_id[key]; ps=np.asarray(b['footprint']); lo=np.floor(ps.min(0)-1.2);hi=np.ceil(ps.max(0)+1.2)
        sx,sz=INDEX['levels']['18']
        w,h=math.ceil((hi[0]-lo[0])/sx),math.ceil((hi[1]-lo[1])/sz)
        if x_next+w+4>width:
            x_next=0;y_next+=row_height+4;row_height=0
        assert y_next+h+4<=height
        x0,y0=x_next+2,y_next+2;x_next+=w+4;row_height=max(row_height,h)
        u,v=np.meshgrid(lo[0]+(hi[0]-lo[0])*(np.arange(w)+.5)/w,
                        lo[1]+(hi[1]-lo[1])*(np.arange(h)+.5)/h)
        u-=shift[0];v-=shift[1]
        rect=np.zeros((h,w,3),dtype=np.uint8)
        for tile in INDEX['tiles']:
            if tile['level']!=18:continue
            west,north,east,south=tile['bounds']
            sel=(u>=west)&(u<east)&(v>=north)&(v<south)
            if not np.any(sel):continue
            name=tile['file']
            if name not in cached: cached[name]=np.asarray(Image.open(RAW/name).convert('RGB'))
            pixels,border=INDEX['pixels'],INDEX['border']
            uu=(u-west)*pixels/(east-west)+border-.5
            vv=(v-north)*pixels/(south-north)+border-.5
            sample=cv2.remap(cached[name],uu.astype('float32'),vv.astype('float32'),cv2.INTER_LINEAR)
            rect[sel]=sample[sel]
        picture=Image.fromarray(rect).convert('RGBA');mask=Image.new('L',(w,h))
        ox,oz,scale=SHEETS[sheet]
        def from_sheet(p):return [round(ox+p[0]/scale+shift[0],3),round(oz+p[1]/scale+shift[1],3)]
        draw=ImageDraw.Draw(mask)
        for ring in masks:
            coords=[from_sheet(q) for q in ring]
            draw.polygon([((x-lo[0])*w/(hi[0]-lo[0]),(z-lo[1])*h/(hi[1]-lo[1])) for x,z in coords],fill=255)
        picture.putalpha(mask);atlas.paste(picture,(x0,y0))
        features=[[kind,[from_sheet(q) for q in ring],height] for kind,ring,height in FEATURES.get(key,[])]
        info[key]={'bounds':[*lo.astype(int).tolist(),*hi.astype(int).tolist()],
                   'pixels':[x0,y0,w,h],'shift':shift,'details':features}
    atlas.save(DEST/'roof-atlas.webp',quality=94,method=6)
    data=json.dumps({'source':INDEX['source'],'year':INDEX['year'],'attribution':INDEX['attribution'],
                     'size':[width,height],'roofs':info},ensure_ascii=False,indent=1)
    (ROOT/'public/src/world/jinqiao-roof-data.js').write_text('// Generated by tools/build-jinqiao-roofs.py\nexport default '+data+';\n',encoding='utf8')

if __name__=='__main__':build()
