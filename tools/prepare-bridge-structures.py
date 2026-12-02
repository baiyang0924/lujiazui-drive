"""离线处理两处高架专题的开放署名照片与雕刻材质。依赖 Pillow、NumPy。"""
from pathlib import Path
import html,json,re
import numpy as np
from PIL import Image,ImageFilter,ImageOps

ROOT=Path(__file__).resolve().parents[1]
raw=ROOT/'data/raw/bridges'
out=ROOT/'public/data/bridge-structures'
out.mkdir(exist_ok=True)
sites={s:json.loads((raw/(s+'-commons.json')).read_text(encoding='utf8'))['query']['pages'] for s in ['nanpu','yanan']}
selections={
 'nanpu':[
 ('87403325','nanpu-towers','两座 H 形桥塔与题字','从浦西侧沿主跨望向浦东，可比较前、后桥塔和靠近上横梁交叉的两排斜索。'),
 ('74050080','nanpu-spiral','浦西螺旋引桥','夜景清楚显示车道怎样盘绕到主桥高度，远处是两座桥塔。'),
 ('84579158','nanpu-aerial','黄浦江上方的主跨','俯视主桥、浦西引桥与河岸，观察两座桥塔在黄浦江两端的位置。')],
 'yanan':[
 ('120797202','yanan-dragon','立交中心的盘龙柱','桥下视角可看见龙纹装饰，并能分辨横向桥面、上层匝道及地面。'),
 ('73698081','yanan-ramp','桥下单向引道与桥墩','从成都路、延安路路口附近看架空桥面。照片附带的位置约在龙柱东北 35 米。'),
 ('53510773','yanan-wide','延中绿地旁的立交全景','从立交东南侧外望，可对照绿地、地面道路与高架匝道之间的层次。')]}
clean=lambda s:' '.join(html.unescape(re.sub(r'<[^>]*>',' ',s)).split())
photos={}
for site,items in selections.items():
 photos[site]=[]
 for id,stem,title,caption in items:
  v=sites[site][id];info=v['imageinfo'][0];meta=info['extmetadata'];m=lambda k:clean(meta.get(k,{}).get('value',''))
  file=raw/(id+'-large.jpg')
  if not file.exists():file=raw/(id+'.jpg')
  image=ImageOps.exif_transpose(Image.open(file)).convert('RGB');image.thumbnail((1600,1150),Image.Resampling.LANCZOS)
  image.save(out/(stem+'.webp'),quality=88,method=6)
  camera=[float(m('GPSLongitude')),float(m('GPSLatitude'))] if m('GPSLongitude') and m('GPSLatitude') else None
  row={'id':id,'title':title,'caption':caption,'url':'/data/bridge-structures/'+stem+'.webp','author':m('Artist'),'date':m('DateTimeOriginal'),
       'license':m('LicenseShortName'),'licenseUrl':m('LicenseUrl'),'source':info.get('descriptionurl') or 'https://commons.wikimedia.org/?curid='+id,
       'camera':camera,'originalTitle':v['title'],'width':image.width,'height':image.height}
  photos[site].append(row)
(out/'photos.json').write_text(json.dumps(photos,ensure_ascii=False,indent=2),encoding='utf8')

def large(id):
 path=raw/(id+'-large.jpg')
 if not path.exists():path=raw/(id+'.jpg')
 return Image.open(path).convert('RGB')
tower=large('87403325');s=tower.width/680
ink=tower.crop(tuple(round(v*s) for v in (488.0,155.5,535.0,172.5)))
pix=np.asarray(ink,dtype=float);r,g,b=pix.transpose(2,0,1)
red=np.minimum((r-g-17)*12,(r-g-.86*(g-b)-9)*12)
ink.putalpha(Image.fromarray(np.clip(red,0,255).astype('uint8')))
bb=ink.getchannel('A').getbbox()
ink=ink.crop(bb);ink.save(out/'nanpu-inscription.webp',quality=97,method=6)
# 保留构件肌理的明暗变化。照片中的斜拉索不重复烧入混凝土贴图。
concrete=tower.crop(tuple(round(v*s) for v in (473.5,44.0,477.7,115.0))).convert('L')
concrete=ImageOps.autocontrast(concrete,cutoff=4).resize((56,384))
field=np.asarray(concrete,dtype=float)
field=(field-np.median(field))*.09+215
tile=np.hstack((field,field[:,::-1]));tile=np.vstack((tile,tile[::-1]))
Image.fromarray(np.clip(tile,0,255).astype('uint8')).save(out/'nanpu-concrete.webp',quality=90,method=6)

dragon=large('120797202');im=np.asarray(dragon,dtype=float);scale=dragon.width/680
# 正面的三段实拍由横桥和道路遮挡分开，分别展开成圆面局部。
# 未拍到的背面延展已知纹样；纹饰凸起与明暗图共享同一组 UV。
W,H=768,1536
u=np.linspace(0,1,W,endpoint=False)[None,:]
# 单段图层通过周期连续的采样定位，避免缝处露出资料照片里的路牌或穿越的桥面。
def band(rows,c0,c1,rad,ytop,ybottom,phase=0):
 t=np.linspace(0,1,rows)[:,None];curve=np.sin(4*np.pi*(u+phase)+.18*np.sin(2*np.pi*u))
 x=((c0+(c1-c0)*t+rad*curve)*scale).astype(int);y=((ytop+(ybottom-ytop)*t)*scale).astype(int)
 return im[y,x]
atlas=np.vstack([band(240,357,356,15,111,130,.05),band(400,349,345,25,160.3,205.5,.035),
                 band(298,349,345,25,160.3,205.5,.45),band(320,349,345,24,160.3,205.5,.16),
                 band(278,353,350,12,307,368,.15)])
lum=atlas@np.array([.28,.55,.17])
# 黑部在原照中对应金属浮雕，银底上的现场光影强弱只作较轻的材质调制。
region=np.empty_like(lum)
for a,b,lo,hi in [(0,240,53,165),(240,640,43,174),(640,938,43,174),(938,1258,43,174),(1258,1536,29,99)]:
 region[a:b]=np.clip((hi-lum[a:b])/(hi-lo),0,1)
relief=Image.fromarray((region*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.9))
height=np.asarray(relief,dtype=float)/255
metal=np.array([195,201,201])[None,None,:]*(1-height[:,:,None])+np.array([105,82,60])[None,None,:]*height[:,:,None]
detail=(lum-np.asarray(Image.fromarray(np.clip(lum,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(4))))*.32
metal+=detail[:,:,None]
Image.fromarray(np.clip(metal,0,255).astype('uint8')).save(out/'dragon-metal.webp',quality=92,method=6)
relief.save(out/'dragon-relief.webp',quality=95,method=6)
# 低频径向位移用于实际轮廓，细部同时由高分辨率浮雕图参与光照。
reduced=relief.resize((96,192),Image.Resampling.BILINEAR)
(out/'dragon-profile.bin').write_bytes(reduced.tobytes())

def link(url,t):return '<a href="'+html.escape(url,quote=True)+'">'+html.escape(t)+'</a>'
credits=['<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{max-width:780px;margin:24px auto;padding:0 16px;overflow-wrap:anywhere;font:16px/1.65 system-ui,sans-serif}h1{font-size:clamp(24px,5vw,32px);line-height:1.3}li{margin:.45em 0}a{color:#215b49}</style><title>高架专题素材署名</title><body><h1>高架专题实拍与模型依据</h1>']
for site in ['nanpu','yanan']:
 credits.append('<h2>'+('南浦大桥' if site=='nanpu' else '延安东路立交')+'</h2><ul>')
 for p in photos[site]:
  credits.append('<li>'+html.escape(p['title'])+'，摄影 '+html.escape(p['author'])+'，'+html.escape(p['date'])+'。'+link(p['source'],p['originalTitle'])+' · '+link(p['licenseUrl'],p['license'])+'。陈列图已缩放并转码为 WebP。</li>')
 credits.append('</ul>')
credits+=['<p>nanpu-inscription.webp 和 nanpu-concrete.webp 取自 kallerna 摄影 Nanpu Bridge 2，CC BY-SA 4.0，分别提取实拍题字颜色及混凝土纹理。dragon-metal.webp、dragon-relief.webp 与 dragon-profile.bin 取自中日韩越的汉字摄影的盘龙柱，CC BY-SA 4.0。作者所摄柱身可见部位经过圆柱重投影、色彩处理与浮雕近似，无法看到的背面及遮挡处使用已拍纹饰延展。上述派生素材沿用各自原图许可。</p>',
'<p>主桥双塔高 150 米、主跨 423 米及 180 根斜拉索有施工资料支持，柱形和局部装饰依据实拍重建。龙柱实物位于 OSM 节点 8543246318，作者赵志荣口述直径 5 米、高 32 米。龙纹真迹由赵志荣创作，作品名《龙腾万里·日月同辉》。</p>',
'<p>'+link('https://ptmc.tongji.edu.cn/yyljs/article/pdf/200201005','邱式忠《斜拉桥施工中的临时固结技术》')+' · '+link('https://www.cnssce.org/50/201308/1188.html','上海市土木工程学会')+' · '+link('https://www.shda.gov.cn/dawh/csjy/202509/t20250919_75916.html','上海市档案馆')+' · '+link('https://www.shobserver.cn/wx/detail.do?id=4610','赵志荣访谈')+' · '+link('https://www.openstreetmap.org/node/8543246318','龙柱 OSM 实物点')+'</p></body></html>']
(out/'credits.html').write_text('\n'.join(credits),encoding='utf8')
print('six photographs, inscription',ink.size,'relief',relief.size)
