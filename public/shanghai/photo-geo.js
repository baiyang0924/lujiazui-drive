const rad=Math.PI/180
const compass=['北','东北','东','东南','南','西南','西','西北']
export const compassName=a=>compass[Math.round((a%360+360)/45)%8]
export function photoOffset(from,to) {
  const dl=(to[0]-from[0])*rad,dp=(to[1]-from[1])*rad
  const a=from[1]*rad,b=to[1]*rad
  const h=Math.sin(dp/2)**2+Math.cos(a)*Math.cos(b)*Math.sin(dl/2)**2
  const bearing=(Math.atan2(Math.sin(dl)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl))/rad+360)%360
  return {meters:2*6371008.8*Math.asin(Math.min(1,Math.sqrt(h))),bearing,direction:compassName(bearing)}
}
function ringMetrics(ring){
  const [x0,y0]=ring[0];let a=0,x=0,y=0
  for(let i=1;i<ring.length;i++){
    const u=ring[i-1][0]-x0,v=ring[i-1][1]-y0,w=ring[i][0]-x0,t=ring[i][1]-y0
    const cross=u*t-w*v;a+=cross;x+=(u+w)*cross;y+=(v+t)*cross
  }
  return {area:Math.abs(a),point:a?[x0+x/(3*a),y0+y/(3*a)]:ring[0]}
}
function cutsAt(rings,y) {
  const cuts=[]
  for(const ring of rings)for(let i=1;i<ring.length;i++){
    const [x1,y1]=ring[i-1],[x2,y2]=ring[i]
    if((y1>y)!==(y2>y))cuts.push(x1+(y-y1)*(x2-x1)/(y2-y1))
  }
  return cuts.sort((a,b)=>a-b)
}
export function footprintReference(geometry) {
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
  const rings=polygons.reduce((best,p)=>ringMetrics(p[0]).area>ringMetrics(best[0]).area?p:best)
  const {point}=ringMetrics(rings[0])
  const cuts=cutsAt(rings,point[1])
  let width=0,mid=point
  for(let i=1;i<cuts.length;i+=2){
    const a=cuts[i-1],b=cuts[i]
    if(a<=point[0]&&b>=point[0])return point
    if(b-a>width){width=b-a;mid=[(a+b)/2,point[1]]}
  }
  return mid
}
export function nearby(points,center,limit) {
  return points.filter(p=>Number.isFinite(p.lon)&&Number.isFinite(p.lat))
    .map(p=>({...p,...photoOffset(center,[p.lon,p.lat])}))
    .filter(p=>p.meters<=limit).sort((a,b)=>a.meters-b.meters)
}
export function baiduMarker(center,name) {
  const url=new URL('https://api.map.baidu.com/marker')
  url.search=new URLSearchParams({location:center[1].toFixed(7)+','+center[0].toFixed(7),coord_type:'wgs84',
    title:name,content:'上海建筑地图选中的楼栋位置',output:'html',src:'lujiazui-drive'})
  return url.href
}
function publicImage(value) {
  try{const u=new URL(value);return u.protocol==='https:'&&/^(cdn\.kartaview\.org|storage\d+\.openstreetcam\.org)$/.test(u.hostname)?u.href:null}
  catch{return null}
}
export function kartaPoint(p) {
  if(p.visibility!=='public'||p.status!=='active'||!/^\d+$/.test(p.id)||!/^\d+$/.test(p.sequenceId)||!/^\d+$/.test(p.sequenceIndex))return null
  if(!['SPHERE','PLANE'].includes(p.projection))return null
  const fov=Number(p.fieldOfView)
  const sphere=p.projection==='SPHERE'&&(!fov||fov>=350)
  const variants=(sphere?[p.imageLthUrl,p.imageProcUrl,p.fileurlLTh,p.fileurlProc]:[p.imageProcUrl,p.imageLthUrl,p.fileurlProc,p.fileurlLTh]).map(publicImage).filter(Boolean)
  if(!variants.length||p.lat==null||p.lng==null)return null
  const author=p.user?.username||p.sequence?.username
  return {id:'kv-'+p.id,kind:sphere?'sphere':'photo',online:true,lon:Number(p.lng),lat:Number(p.lat),
    heading:p.heading!=null&&p.heading!==''?Number(p.heading):null,name:'KartaView 机位 '+p.id,
    date:p.shotDate?.slice(0,10)||'日期未记录',author:'© Grab and KartaView Contributors'+(author?' · '+author:''),
    license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',
    url:variants[0],variants:[...new Set(variants)],source:'https://kartaview.org/details/'+p.sequenceId+'/'+p.sequenceIndex}
}
export async function searchKarta(center,signal) {
  const url=new URL('https://api.kartaview.org/2.0/photo/')
  url.search=new URLSearchParams({lat:center[1].toFixed(7),lng:center[0].toFixed(7),zoomLevel:'18',
    radius:'500',itemsPerPage:'150',join:'sequence',orderBy:'distance',orderDirection:'asc'})
  const r=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!r.ok)throw new Error('KartaView 服务返回 HTTP '+r.status)
  const j=await r.json()
  if(j.status?.apiCode!==600||!Array.isArray(j.result?.data))throw new Error('KartaView 未返回可用的查询结果')
  return nearby(j.result.data.map(kartaPoint).filter(Boolean),center,500)
}
