export const profiles = {
  pearl: {short:'东方明珠', hint:'找两颗玫红色大球和三根斜撑。走到塔边的街道，抬头就能看见球体。'},
  shanghai: {short:'上海中心', hint:'寻找最高的那栋楼。玻璃塔身从底部向上旋转，越往上越细。'},
  swfc: {short:'环球金融中心', hint:'看楼顶的梯形开口。换一个路口观察，开口在天际线上尤其醒目。'},
  jinmao: {short:'金茂大厦', hint:'沿天际线找层层收进的八角塔身，顶部有一根细长的尖塔。'}
};
export const categories = {mall:'商场',shop:'商店',food:'餐饮',bank:'银行',school:'学校',hospital:'医疗',hotel:'酒店',museum:'博物馆',park:'公园',cinema:'影院',office:'办公',attraction:'景点',other:'其他'};
export const filters = ['all','mall','school','hospital','food','hotel','bank','none'];
export function dist(a,b) {return Math.hypot(a[0]-b[0],a[1]-b[1]);}
export function project(p,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.max(0, Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
  return [a[0]+t*dx,a[1]+t*dz];
}
export function nearestRoad(p, roads) {
  let best=null, distance=Infinity;
  for(const road of roads) for(let i=1;i<road.points.length;i++) {
    const q=project(p,road.points[i-1],road.points[i]), d=dist(p,q);
    if(d<distance){best={road,point:q,index:i};distance=d;}
  }
  return best && {...best,distance};
}
export function headingName(p,q) {
  const i=Math.round(Math.atan2(q[0]-p[0],p[1]-q[1])/(Math.PI/4));
  return ['北','东北','东','东南','南','西南','西','西北'][(i+8)%8];
}
export function boundaryDistance(p,ring) {
  if(!ring?.length)return Infinity;
  return Math.min(...ring.map((a,i)=>dist(p,project(p,a,ring[(i+1)%ring.length]))));
}
export function targetFor(landmark,roads) {
  // 让终点落在临街一侧。楼心和东方明珠的支座都不适合当作可达的终点。
  const candidates=(landmark.footprint?.length?landmark.footprint:[landmark.position])
    .map(p=>nearestRoad(p,roads)).filter(Boolean);
  candidates.sort((a,b)=>a.distance-b.distance || dist(a.point,landmark.position)-dist(b.point,landmark.position));
  return candidates[0];
}
export function routePointReached(p,target) {return dist(p,target)<=22;}
export function glyph(type) {
  const canvas=document.createElement('canvas');canvas.width=68;canvas.height=92;
  const g=canvas.getContext('2d');g.scale(2,2);g.strokeStyle='#deefc7';g.fillStyle='#adc998';g.lineWidth=1.4;g.lineJoin='round';
  function line(...xy){g.beginPath();g.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)g.lineTo(xy[i],xy[i+1]);g.stroke();}
  function orb(x,y,r){g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill();g.stroke();}
  if(type==='pearl'){
    line(17,1,17,40);line(8,43,15,28,15,13);line(26,43,19,28,19,13);orb(17,29,5);orb(17,14,3.4);orb(17,7,1.3);
  }else if(type==='shanghai'){
    line(8,42,9,32,12,18,15,4,22,2,23,17,25,42,8,42);line(10,39,15,29,21,18,22,6);line(13,42,19,31,23,24);
  }else if(type==='swfc'){
    line(7,42,11,5,22,5,27,42,7,42);line(12,8,21,8,19,14,14,14,12,8);line(11,16,24,41);line(22,16,11,41);
  }else{
    line(6,42,7,32,10,32,10,25,12,25,12,19,14,19,14,13,16,13,17,2,18,13,20,13,20,19,22,19,22,25,24,25,24,32,27,32,28,42,6,42);
    for(let y=23;y<42;y+=4)line(13,y,22,y);
  }
  line(3,43,31,43);return canvas;
}
