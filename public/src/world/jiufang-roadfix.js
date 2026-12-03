import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch, beam, box, polygon} from './geometry.js';

import {streetSurface} from './street-materials.js';

const base=new URL('../../data/jiufang-roadfix/',import.meta.url);
const white='#ffffff', tube='#acb2ae';
const materials=new Map();
function surface(name,repeat=false,cutout=false){
  if(!materials.has(name)){
    const file=name==='corner-foliage'?'../jiufang-corner/'+name:name;
    const map=new THREE.TextureLoader().load(new URL(file+'.webp',base).href);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    if(repeat)map.wrapS=map.wrapT=THREE.RepeatWrapping;
    const pavement=['asphalt','pavers','mall-pavers'].includes(name);
    materials.set(name,pavement?streetSurface(map,name!=='asphalt'):new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide,vertexColors:true,alphaTest:cutout?.28:0}));
  }
  return materials.get(name);
}
const solidMaterial=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
const signMaterials=new Map();
function signMaterial(id){
  if(!signMaterials.has(id)){
    const map=surface(id,false,['motor','cycle'].includes(id)).map;
    signMaterials.set(id,new THREE.MeshBasicMaterial({map,side:THREE.FrontSide,alphaTest:.3,toneMapped:false}));
  }
  return signMaterials.get(id);
}
function axis(degrees){
  const r=degrees*Math.PI/180;return [Math.sin(r),-Math.cos(r)];
}
function moved(p,d,along,side=0){
  return [p[0]+d[0]*along-d[1]*side,p[1]+d[1]*along+d[0]*side];
}
const at=(p,y)=>[p[0],y,p[1]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const unit=(a,b)=>[(b[0]-a[0])/dist(a,b),(b[1]-a[1])/dist(a,b)];
function flat(batch,points,y,color=white,scale=3.45){
  for(const i of [0,3,2,0,2,1]){
    const p=points[i];batch.vertex(at(p,y),color,p[0]/scale,p[1]/scale);
  }
}

// 枣庄路两条单向机动车道外各有非机动车道，金口路与金杨路则都是双向路。
// 先从 OSM 节点生成路口局部坐标，再按本地连拍中缘石、停线与过街方向布置。
// 字段依次是向外方位、横道中心至路口距离、缘石到缘石宽、标带纵深。
const mall={name:'金杨路枣庄路',center:[7474.33,-1312.80],arms:[
  [31.7,17.0,19.7,3.55],[129.2,12.6,25.3,3.95],[211.7,17.9,19.0,3.6],[309.2,12.9,26.4,3.9]
]};
const jinkou={name:'金杨路金口路',center:[7277.88,-1061.50],arms:[
  [56.8,14.1,20.1,3.7],[139.4,13.8,21.3,3.7],[242.8,16.2,21.6,3.8],[319.0,14.7,21.1,3.8]
]};
// 地面与高架完全分层。宽阔的主干道按实际两幅车道分别画，中间的安全岛保留。
// 锚点可在 OpenStreetMap 的路口中心、过街节点与相交的非机动车道上复核。
const otherBands=[
  // 张杨路金桥路：张杨路与张杨北路的四个已标记过街点。
  [[7497.08,-1962.79],140,16.5,5],[[7476.05,-1977.16],140,17.2,5],
  [[7533.68,-2052.15],140,20.2,5],[[7557.52,-2034.21],140,18.0,5],
  // 通过金桥路时为两个地面辅道；桥下有过街和天桥梯道，独立绘制各段。
  [[7491.7,-2032.0],200,12.0,4.8],[[7473.8,-1998.6],200,11.6,4.8],
  [[7569.0,-1998.2],200,11.2,4.7],[[7556.4,-1969.2],200,11.5,4.9],
  // 张杨路枣庄路：枣庄路两幅横道从两组 OSM 节点取中点。
  [mid([7104.38,-1609.22],[7110.55,-1614.09]),39,24,4.5],
  [mid([7061.11,-1640.93],[7067.19,-1645.89]),39,24,4.5],
  [[7103.5,-1628.3],129.1,16.6,4.8],[[7085.0,-1650.5],129.1,16.5,4.9],
  [[7090.1,-1605.5],129.1,16.8,4.9],[[7057.9,-1627.8],129.1,15.9,4.9],
  // 金杨路金桥路桥下：两侧独立辅道与金杨路东西进口。桥面不绘横道。
  [[7866.3,-1842.3],46,18.3,4.2],[[7912.2,-1880.2],54,17.1,4.1],
  [[7891.8,-1881.7],307,11.0,3.9],[[7889.8,-1848.4],307,11.2,4.0],
  [[7872.5,-1861.7],307,10.9,4.0],[[7910.5,-1866.8],307,10.5,3.8]
];
export function hasRoadfixCrossing(p){
  return otherBands.some(([a])=>dist(a,p)<13) || [mall,jinkou].some(s=>dist(s.center,p)<31);
}
// 不让预估路牌、车道箭头压在现场实拍路口的设施上。其余街段仍按通用系统生成。
export function hasRoadfixJunction(p){
  return [mall,jinkou].some(s=>dist(s.center,p)<38);
}
export function onPhotographedKfcStreet(name,x,z){
  if(name!=='金杨路')return false;
  // 开放街拍 3389481/809、812 覆盖 524 号店前的行道树和电力箱；那里并无通用路名牌。
  const d=axis(211.7),dx=x-mall.center[0],dz=z-mall.center[1];
  const along=dx*d[0]+dz*d[1],side=-dx*d[1]+dz*d[0];
  return along>=47&&along<=116&&Math.abs(side)<16;
}
function roadStrip(batch,p,d,first,last,left,right,y,color=white,scale=1){
  flat(batch,[moved(p,d,first,left),moved(p,d,last,left),moved(p,d,last,right),moved(p,d,first,right)],y,color,scale);
}
function crossing(batch,p,d,width,depth,phase=0){
  const count=Math.max(5,Math.round(width/.99)),space=width/count;
  for(let i=0;i<count;i++){
    const edge=-width/2+(i+.20)*space, variation=((i+phase)%5)*.004;
    roadStrip(batch,p,d,-depth/2+variation,depth/2,edge,edge+space*.48,.190,white,.57);
  }
}
function apron(surfaceBatch,paint,site){
  const perimeter=[];
  for(const [arm,[head,offset,width,depth]] of site.arms.entries()){
    const d=axis(head),p=moved(site.center,d,offset);
    const left=moved(p,d,5.5,-width/2),right=moved(p,d,5.5,width/2);
    perimeter.push(left,right);
    const [nextHead,nextOffset,nextWidth]=site.arms[(arm+1)%site.arms.length];
    const e=axis(nextHead),q=moved(site.center,e,nextOffset+5.5,-nextWidth/2);
    const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
    const t=cross([q[0]-right[0],q[1]-right[1]],e)/cross(d,e);
    const ctrl=moved(right,d,t);
    for(let j=1;j<8;j++){
      const v=j/8;
      perimeter.push(right.map((x,k)=>(1-v)**2*x+2*(1-v)*v*ctrl[k]+v*v*q[k]));
    }
    const taper=site===mall&&[129.2,309.2].includes(head)?2.9:3.7;
    roadStrip(paint,p,d,depth/2+1.7,depth/2+2.08,-width/2+.25,-.22,.190,white,.62);
    crossing(paint,p,d,width,depth);
    flat(surfaceBatch,[left,moved(p,d,17.0,-width/2+taper),moved(p,d,17.0,width/2-taper),right],.165);
  }
  const start=surfaceBatch.uv.length;
  polygon(surfaceBatch,perimeter,[],.165,white);
  for(let i=start;i<surfaceBatch.uv.length;i+=2){
    const j=i/2*3;surfaceBatch.uv[i]=surfaceBatch.xyz[j]/3.45;surfaceBatch.uv[i+1]=surfaceBatch.xyz[j+2]/3.45;
  }
  return perimeter;
}
function curbAndPavers(c,site,perimeter){
  const walk=named(c.detail,site===mall?'mall-pavers':'pavers'),g=c.metal;
  for(let arm=0;arm<4;arm++){
    const [head,off,width]=site.arms[arm],d=axis(head);
    // 每个角在两段直路之间圆滑回转。横道所在处压低缘石方便过街。
    const indices=Array.from({length:9},(_,k)=>(arm*9+1+k)%perimeter.length);
    const curb=indices.map(k=>perimeter[k]),broad=site===mall&&arm===0?9.8:3.65;
    for(let i=1;i<curb.length;i++){
      const a=curb[i-1],b=curb[i],oa=moved(a,unit(site.center,a),broad),ob=moved(b,unit(site.center,b),broad);
      flat(walk,[a,b,ob,oa],.218,white,1.82);
      g.quad(at(a,.153),at(b,.153),at(b,.218),at(a,.218),'#9d9e94');
    }
    const start=moved(site.center,d,off+5.5);
    for(const sign of [-1,1]){
      const inside=moved(start,d,0,sign*width/2);
      const path=[inside,moved(start,d,16,sign*(width/2-2.0)),moved(start,d,54,sign*(width/2-2.0))];
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],outside=sign*(site===mall&&arm===1&&sign<0?11.8:3.15);
        flat(walk,[a,b,moved(b,d,0,outside),moved(a,d,0,outside)],.215,white,1.82);
        g.quad(at(a,.12),at(b,.12),at(b,.215),at(a,.215),'#93978f');
      }
    }
  }
}
function bands(surfaceBatch,paint){
  for(const [pos,bearing,width,depth] of otherBands){
    // bearing 是横道上的通行方向；纵向条纹沿车行方向。
    const d=axis(bearing+90);
    roadStrip(surfaceBatch,pos,d,-depth/2-.45,depth/2+.45,-width/2-.15,width/2+.15,.164);
    crossing(paint,pos,d,width,depth,1);
  }
}
function named(map,key){if(!map.has(key))map.set(key,new GeometryBatch());return map.get(key);}
function panel(batch,o,front,w,h,color=white){
  // 面法向朝原片中来车的一侧；铭牌背面保留金属色。
  const [x,y,z]=o,[dx,dz]=front,rx=dz,rz=-dx;
  const p=(w,h)=>[x+rx*w,y+h,z+rz*w];
  batch.quad(p(-w/2,-h/2),p(w/2,-h/2),p(w/2,h/2),p(-w/2,h/2),color);
}
function sign(context,id,p,y,head,w,h){
  const {art,metal}=context,f=axis(head);
  const pos=moved(p,f,.072);
  panel(named(art,id),at(pos,y),f,w,h);
  const back=moved(p,f,.053);
  if(id==='motor'||id==='cycle')return;
  panel(metal,at(back,y),f,w+.026,h+.026,'#758180');
  panel(metal,at(moved(p,f,-.018),y),[-f[0],-f[1]],w+.026,h+.026,'#88918e');
}
function pole(batch,p,h,r=.073){
  beam(batch,at(p,.10),at(p,h),r,'#8d9089',10,r*.72);
  beam(batch,at(p,.13),at(p,.34),r*1.55,'#727a74',10,r*1.15);
}
function roadNames(c,p,roadFacing,otherFacing){
  // 3389917/120 中杆位在图宽 1250 的 x=633 处。两块牌从同一根杆向不同街向伸出。
  pole(c.metal,p,3.21,.055);
  sign(c,'name-jinyang',moved(p,axis(roadFacing),0,-.81),2.92,roadFacing,1.62,.45);
  sign(c,'name-zaozhuang',moved(p,axis(otherFacing),0,.68),2.38,otherFacing,1.36,.46);
}
function lens(batch,p,y,f,r,color){
  const [dx,dz]=f,rx=-dz,rz=dx;
  const o=at(moved(p,f,.156),y);
  for(let j=0;j<20;j++){
    const a=2*Math.PI*j/20,b=2*Math.PI*(j+1)/20;
    const q=t=>[o[0]+rx*r*Math.cos(t),y+r*Math.sin(t),o[2]+rz*r*Math.cos(t)];
    batch.triangle(o,q(a),q(b),color);
  }
}
function lightBox(c,p,y,head,phase,ped=false){
  const f=axis(head),g=c.metal,angle=Math.atan2(f[0],f[1]);
  g.origin(p[0],p[1],angle);
  const w=ped?.34:.428,h=ped?.76:1.16;
  box(g,0,y-h/2,0,w+.038,h+.05,.235,ped?'#35413f':'#b0b3ac');
  box(g,0,y-h/2,.074,w,h,.15,'#1b2325');
  const colors=ped?['red','green']:['red','amber','green'];
  for(const [i,col] of colors.entries()){
    const cy=y+(colors.length/2-.5-i)*(ped?.347:.35);
    // 只遮住上半圆的遮阳罩，行人也能侧面观察。
    const r=ped?.146:.155;
    for(let j=0;j<8;j++){
      const a=Math.PI*j/8,b=Math.PI*(j+1)/8;
      const q=(v,z)=>[r*Math.cos(v),cy+r*Math.sin(v),z];
      g.quad(q(a,.154),q(a,.154+.135*Math.sin(a)),q(b,.154+.135*Math.sin(b)),q(b,.154),'#28302e');
    }
    const key=phase+'-'+col+(ped?'-walk':'');
    const emit=named(c.leds,key);
    if(ped){
      // 国际通用的站立／行走人形按本路口照片的 LED 比例绘制。
      const tube=(x1,y1,x2,y2,radius)=>beam(emit,
        [p[0]-f[1]*x1+f[0]*.16,cy+y1,p[1]+f[0]*x1+f[1]*.16],
        [p[0]-f[1]*x2+f[0]*.16,cy+y2,p[1]+f[0]*x2+f[1]*.16],radius,white,7);
      tube(0,.059,0,.099,.025);
      if(col==='red'){
        tube(0,.038,0,-.034,.035);
        for(const s of [-1,1]){tube(s*.030,.032,s*.046,-.018,.014);tube(s*.020,-.03,s*.022,-.11,.017);}
      }else{
        tube(.005,.039,-.02,-.024,.022);tube(-.01,.023,.042,-.004,.012);tube(-.004,.023,-.059,-.003,.012);
        tube(-.015,-.024,.055,-.101,.016);tube(-.02,-.024,-.075,-.093,.016);
      }
    }else lens(emit,p,cy,f,.118,white);
  }
  g.origin(0,0);
}
function junctionSignals(c,site,legs){
  for(const spec of legs){
    const {arm,hardware,side,number,faces=1}=spec,[head,offset,width,depth]=site.arms[arm],d=axis(head);
    const row=moved(site.center,d,offset),p=moved(row,d,1.3,side*(width/2+.32));
    const phase=arm%2,heading=(head+180)%360;
    if(spec.lampPositions){
      // 由第 120 帧的杆基、斜撑折点和两枚灯箱中心共同约束，不随一般路口参数平移。
      const mast=[7496.06,-1328.82],[tip,elbow]=spec.lampPositions;
      pole(c.metal,mast,5.2,.125);
      beam(c.metal,at(mast,5.15),at(elbow,5.96),.080,'#87918c',9,.065);
      beam(c.metal,at(elbow,5.96),at(tip,5.89),.06,'#7c8983',8,.050);
      for(const lamp of spec.lampPositions)lightBox(c,lamp,5.89,heading,phase);
    }else if(hardware==='arm'){
      const shoulder=at(p,5.21),elbow=at(moved(p,d,0,-side*1.8),5.91);
      const end=moved(p,d,0,-side*(number===2?7.05:4.15));
      pole(c.metal,p,5.28,.125);beam(c.metal,shoulder,elbow,.095,'#818c89',9,.072);
      beam(c.metal,elbow,at(end,6.02),.073,'#89928d',8,.049);
      for(let n=0;n<number;n++)lightBox(c,moved(end,d,0,side*n*1.55),5.89,heading,phase);
    }else{
      pole(c.metal,p,4.32,.080);lightBox(c,p,3.78,heading,phase);
    }
    if(!faces)continue;
    // 横道两端行人灯相向，红绿与穿过的车流相反。近侧和远侧不共用一盏灯。
    for(const s of [-1,1]){
      const foot=moved(row,d,.30,s*(width/2+.65));
      pole(c.metal,foot,3.17,.057);
      lightBox(c,foot,2.54,head-s*90,1-phase,true);
      beam(c.metal,at(foot,3.12),at(foot,3.24),.059,'#b2a053',8);
    }
  }
}
function laneArrow(g,p,head,left,right,through){
  const d=axis(head);
  const shape=coords=>{
    const loop=coords.map(([s,t])=>moved(p,d,t,s));
    const offset=g.uv.length;polygon(g,loop,[],.191,'#eeeae2');
    for(let i=offset;i<g.uv.length;i+=2){const j=i/2*3;g.uv[i]=g.xyz[j];g.uv[i+1]=g.xyz[j+2];}
  };
  shape([[-.16,-2.3],[.16,-2.3],[.16,.64],[-.16,.64]]);
  if(through)shape([[-.43,.3],[0,2.10],[.45,.3]]);
  for(const direction of [-1,1]){
    if(!(direction<0?left:right))continue;
    shape([[0,-.12],[direction*.72,-.12],[direction*.72,-.53],[direction*1.45,.23],
      [direction*.72,1.07],[direction*.72,.59],[0,.59]]);
  }
}
function archedBarrier(g,a,b){
  const d=unit(a,b),n=Math.floor(dist(a,b)/2.42),step=dist(a,b)/n;
  function crown(t){return .78+.28*Math.sin(Math.PI*t);}
  for(let i=0;i<n;i++){
    const foot=moved(a,d,step*i),end=moved(a,d,step*(i+1));
    const ball=(t,h)=>at(moved(foot,d,t*step),h);
    const angle=Math.atan2(d[0],d[1]);
    g.origin(foot[0],foot[1],angle);
    box(g,0,.143,0,.35,.104,.44,'#323b39');box(g,0,.246,0,.17,.108,.23,'#505952');
    g.origin(0,0);
    beam(g,ball(0,.28),ball(0,.80),.035,'#819292',6);
    for(let j=0;j<8;j++)beam(g,ball(j/8,crown(j/8)),ball((j+1)/8,crown((j+1)/8)),.029,'#bcc5c4',6);
    beam(g,ball(0,.32),at(end,.32),.027,'#a6b2b0',6);
    for(let j=1;j<=13;j++){const t=j/14;beam(g,ball(t,.34),ball(t,crown(t)-.015),.012,'#9ba9a6',5);}
  }
}
function picketFence(c,points){
  const hedge=named(c.detail,'hedge'),brick=named(c.detail,'brick');
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=unit(a,b),len=dist(a,b),steps=Math.max(1,Math.round(len/2.90));
    for(let j=0;j<steps;j++){
      const p=moved(a,d,len*j/steps),end=moved(a,d,len*(j+1)/steps);
      brick.origin(p[0],p[1],Math.atan2(d[0],d[1]));box(brick,0,.15,0,.36,.87,.39,white);
      brick.origin(0,0);
      for(const h of [.41,.81])beam(c.metal,at(p,h),at(end,h),.026,'#38563f',5);
      for(let k=1;k<13;k++){
        const q=moved(p,d,k*len/steps/13);
        c.metal.origin(q[0],q[1],Math.atan2(d[0],d[1]));box(c.metal,0,.17,0,.054,.82,.053,'#29513b');c.metal.origin(0,0);
      }
      const q=(x,y,lat)=>at(moved(p,d,x,lat),y),l=len/steps;
      hedge.quad(q(0,.17,-.72),q(l,.17,-.72),q(l,.72,-.72),q(0,.72,-.72),white,l/1.55,.83);
      hedge.quad(q(0,.72,-.72),q(l,.72,-.72),q(l,.72,-.18),q(0,.72,-.18),white,l/1.55,.65);
      hedge.quad(q(l,.17,-.18),q(0,.17,-.18),q(0,.72,-.18),q(l,.72,-.18),white,l/1.55,.83);
    }
  }
}
function parkPlayground(c){
  // 公园街角照片里的红色筒滑梯、蓝色直滑梯与两座塔，和 OSM 金杨花园东侧的活动区域相配。
  const g=c.metal,center=[7224.0,-1076.2],d=axis(76);
  const pt=(x,y,s=0)=>at(moved(center,d,x,s),y);
  flat(g,[moved(center,d,-7,-4.5),moved(center,d,7,-4.5),moved(center,d,7,3.6),moved(center,d,-7,3.6)],.082,'#ba756a');
  for(const [x,z,y] of [[-1.45,0,1.46],[1.05,-.4,1.65]]){
    for(const u of [-.58,.58])for(const v of [-.61,.61])beam(g,pt(x+u,.09,z+v),pt(x+u,y+1.78,z+v),.059,'#343a94',7);
    const q=(u,v)=>pt(x+u,y,z+v);
    g.quad(q(-.68,-.72),q(.68,-.72),q(.68,.72),q(-.68,.72),'#dc8f32');
    const peak=pt(x,y+2.22,z);for(const [u,v,du,dv] of [[-.8,-.83,.8,-.83],[.8,-.83,.8,.83],[.8,.83,-.8,.83],[-.8,.83,-.8,-.83]])
      g.triangle(pt(x+u,y+1.63,z+v),pt(x+du,y+1.63,z+dv),peak,x<0?'#eabb38':'#d05067');
  }
  const tubePath=[[-1.86,1.75,0],[-2.36,1.66,.04],[-2.91,1.37,.19],[-3.39,.95,.31],[-3.88,.57,.34],[-4.34,.41,.35]];
  for(let i=1;i<tubePath.length;i++)beam(g,pt(...tubePath[i-1]),pt(...tubePath[i]),.352,i%2?'#da434b':'#e05960',12);
  const blue=[[1.65,1.62],[2.1,1.47],[2.62,1.08],[3.27,.56],[3.88,.34],[4.29,.35]];
  for(let i=1;i<blue.length;i++){
    const [x,y]=blue[i-1],[nx,ny]=blue[i];
    g.quad(pt(x,y,-.65),pt(nx,ny,-.65),pt(nx,ny,.02),pt(x,y,.02),'#485bb8');
    for(const s of [-.65,.02])g.quad(pt(x,y,s),pt(nx,ny,s),pt(nx,ny+.13,s),pt(x,y+.13,s),'#334ca3');
  }
  // 街道能看到的正面与真实照片相同，后方游具框架保留厚度。
  panel(named(c.art,'playset'),pt(-.12,2.13,.87),axis(166),8.5,4.52);
}
function planeTree(c,p,height,span,seed,foliage='plane-foliage'){
  const g=c.metal,crown=named(c.detail,foliage),bark=['#8c8875','#b2ab94','#b7ae96','#77765e'];
  const trunk=at(p,.22),fork=at(moved(p,axis(seed*17),.23),height*.37);
  beam(g,trunk,fork,.22,bark[0],10,.174);
  for(let j=0;j<26;j++){
    const az=j*2.31+seed,rad=.217-j*.0018,y=.25+j*.125;
    const q=(a,h)=>[p[0]+(fork[0]-p[0])*h/fork[1]+Math.cos(a)*rad,h,p[1]+(fork[2]-p[1])*h/fork[1]+Math.sin(a)*rad];
    g.quad(q(az,y),q(az+.49,y+.04),q(az+.44,y+.27),q(az-.12,y+.22),bark[1+j%3]);
  }
  function cluster(center,w,h,turn){
    for(let k=0;k<3;k++){
      const dir=axis(turn+k*60),v=[center[0],center[2]],l=moved(v,dir,-w/2),r=moved(v,dir,w/2);
      crown.quad(at(l,center[1]-h/2),at(r,center[1]-h/2),at(r,center[1]+h/2),at(l,center[1]+h/2),white);
    }
  }
  for(let j=0;j<4;j++){
    const d=axis(seed*39+j*88),limb=moved(p,d,span*(.15+.033*(j%3)));
    const bend=at(moved(p,d,.42,j%2?.19:-.11),height*(.40+.045*j));
    const limbHeight=height*(.53+.038*((j+1)%3));
    beam(g,fork,bend,.129,bark[j%4],8,.108);
    beam(g,bend,at(limb,limbHeight),.108,bark[j%4],8,.072);
    for(const t of [-1,1]){
      const tip=moved(limb,d,span*.16,t*span*.115);
      beam(g,at(limb,limbHeight),at(tip,height*.72),.067,bark[j%4],7,.022);
      cluster(at(tip,height*(.72+(j%3)*.036)),span*(.48+.047*j),height*(.45+.014*j),j*31+seed);
    }
  }
  cluster(at(p,height*.91),span*.73,height*.32,seed*21);
}
// 2025 屋顶图中的树冠中心与 2019-08-01 第 120 帧中的树干配准。
// 例如下列第 5、6、7 棵在该帧中的预测横坐标约 198、399、568（图宽 1250）。
const shopTrees=[
  [7433.81,-1359.39,8.7,8.3],[7442.37,-1352.88,8.8,8.5],
  [7451.96,-1347.91,9.1,8.7],[7460.52,-1343.29,8.8,8.6],[7469.26,-1341.75,9.1,8.1],
  [7475.93,-1346.20,8.4,7.0],[7483.64,-1353.05,11.7,10.6],[7489.12,-1359.90,10.0,8.8],
  [7496.48,-1370.35,10.5,9.6],[7499.91,-1379.08,10.5,8.6],[7505.21,-1387.98,9.8,8.8],
  [7510.35,-1396.72,10.2,8.6],[7516,-1407.16,9.8,8.3]];
export function hasShopTree(x,z){
  return shopTrees.some(([tx,tz])=>(x-tx)**2+(z-tz)**2<5.2**2);
}
function shopPlanting(c){
  shopTrees.forEach(([x,z,h,w],i)=>planeTree(c,[x,z],h,w,43+i,'corner-foliage'));
  const hedge=named(c.detail,'hedge');
  for(let i=1;i<shopTrees.length;i++){
    const a=shopTrees[i-1],b=shopTrees[i],d=unit(a,b),len=dist(a,b);
    // 树与店之间有低矮绿篱，临人行横道处留出照片中可见的铺装缺口。
    const t0=i===5||i===7?1.65:0,t1=len-(i===4||i===6?1.4:0);
    const p=(s,y,o)=>at(moved(a,d,s,o),y);
    hedge.quad(p(t0,.24,-2.45),p(t1,.24,-2.45),p(t1,.86,-2.45),p(t0,.86,-2.45),white,len/1.35,1.0);
    hedge.quad(p(t1,.24,-3.52),p(t0,.24,-3.52),p(t0,.86,-3.52),p(t1,.86,-3.52),white,len/1.35,1.0);
    hedge.quad(p(t0,.86,-2.45),p(t1,.86,-2.45),p(t1,.86,-3.52),p(t0,.86,-3.52),white,len/1.35,1.0);
    for(const t of [t0,t1])hedge.quad(p(t,.24,-3.52),p(t,.24,-2.45),p(t,.86,-2.45),p(t,.86,-3.52),white);
  }
}
function utilityCrossing(g,p){
  // 停车监管牌与电杆在同一位置。两次街拍均可见横担、绝缘子及跨过路口的线束。
  beam(g,at(p,.15),at(p,10.8),.185,'#99998d',10,.125);
  const across=axis(132),along=axis(221.9);
  for(const h of [9.70,10.22]){
    beam(g,at(moved(p,across,-.81),h),at(moved(p,across,.81),h),.055,'#6f726b',6);
    for(const s of [-.78,-.28,.29,.78])beam(g,at(moved(p,across,s),h),at(moved(p,across,s),h+.18),.060,'#8e9384',7,.049);
  }
  // 照片上方近处线束沿横担分开。以多段悬垂曲线连接至背后的下一跨。
  for(let line=0;line<6;line++){
    const start=moved(p,across,(line-2.5)*.072),length=46;
    const h=6.03+(line%2)*.19,sag=.26+line*.026;
    for(let i=0;i<12;i++){
      const q=t=>at(moved(start,along,length*t),h-4*sag*t*(1-t));
      beam(g,q(i/12),q((i+1)/12),line<2?.044:.027,'#303332',5);
    }
  }
  for(const [j,s] of [-.78,-.28,.29,.78].entries()){
    const start=moved(p,across,s),length=46,dir=axis(215.3+j*1.45);
    for(let i=0;i<12;i++){
      const q=t=>at(moved(start,dir,length*t),10.4-4*.39*t*(1-t));
      beam(g,q(i/12),q((i+1)/12),.011,'#535651',5);
    }
  }
  for(const off of [-.28,0,.24]){
    const start=moved(p,across,off),end=moved(start,axis(312),70);
    for(let i=0;i<12;i++){
      const q=t=>[start[0]*(1-t)+end[0]*t,5.48+3.4*t-4*.40*t*(1-t),start[1]*(1-t)+end[1]*t];
      beam(g,q(i/12),q((i+1)/12),.014,'#4c4e4a',5);
    }
  }
}
function wall(c,points){
  const shell=named(c.detail,'wall');
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=unit(a,b);
    shell.quad(at(a,.15),at(b,.15),at(b,2.62),at(a,2.62),white,dist(a,b)/2.6,1.0);
    for(let s=0;s<dist(a,b);s+=.29){
      const u=moved(a,d,s),v=moved(a,d,Math.min(s+.29,dist(a,b)));
      shell.quad(at(moved(u,d,0,-.16),2.63),at(moved(v,d,0,-.16),2.63),at(moved(v,d,0,.24),2.54),at(moved(u,d,0,.24),2.54),'#66675d');
    }
  }
}
// 点位按照片中的路口角、车道分界、路缘和既有公园轮廓配准。
function streetDetails(c){
  junctionSignals(c,mall,[{arm:0,hardware:'arm',side:1,number:2,lampPositions:[[7492.45,-1331.13],[7493.60,-1330.17]]},{arm:0,hardware:'post',side:-1,faces:0},{arm:1,hardware:'arm',side:1,number:2},
    {arm:2,hardware:'post',side:1},{arm:3,hardware:'arm',side:1,number:2}]);
  junctionSignals(c,jinkou,[{arm:3,hardware:'post',side:1},{arm:3,hardware:'post',side:-1,faces:0},
    {arm:0,hardware:'post',side:1},{arm:2,hardware:'post',side:1}]);
  const north=axis(31.7),northwest=axis(309.2);
  const warning=moved(mall.center,north,20.2,10.24);
  utilityCrossing(c.metal,warning);sign(c,'monitor-mall',warning,2.82,211.7, .85,1.16);
  for(const bearing of [309.2,129.2]){
    const d=axis(bearing),p=moved(mall.center,d,18.8,8.85);
    pole(c.metal,p,3.76);
    sign(c,'monitor-mall',p,2.96,bearing+180,.76,1.03);
    sign(c,'motor',p,1.82,bearing+180,.48,.48);sign(c,'cycle',p,1.32,bearing+180,.48,.48);
    archedBarrier(c.metal,moved(mall.center,d,23.2),moved(mall.center,d,bearing===309.2?95.9:88.6));
  }
  roadNames(c,[7485.68,-1346.15],121.7,219.2);
  // 在路口西南角同一根灯柱上可见“金杨路”，没有遮挡住的第二块路名板。
  const jinyangName=moved(mall.center,northwest,26,-11.9);
  pole(c.metal,jinyangName,3.05,.053);sign(c,'name-jinyang',jinyangName,2.62,129.2,1.89,.63);
  const kn=axis(319.0),kw=moved(jinkou.center,kn,17.4,10.92);
  pole(c.metal,kw,4.08,.092);
  sign(c,'monitor-jinkou',kw,2.78,139,.80,1.18);sign(c,'exception',kw,2.05,139,.80,.28);
  sign(c,'toilet',moved(kw,kn,0,-1.04),3.45,139,1.37,.57);
  const name=moved(jinkou.center,kn,18.5,-11.6);
  pole(c.metal,name,3.05,.057);sign(c,'jinkou-roadname',name,2.47,139,1.86,.61);
  const nstart=moved(jinkou.center,kn,20.6,12.9),na=moved(jinkou.center,kn,13.0,13.05);
  const corner=moved(jinkou.center,axis(9),18.0),nend=moved(jinkou.center,axis(56.8),43,-12.1);
  wall(c,[nstart,na,corner,nend]);sign(c,'poster',moved(jinkou.center,axis(56.8),21,-12.28),1.52,146.8,1.72,.98);
  const nw=moved(jinkou.center,kn,29.4);
  // 靠中线车道左转，外侧车道直行兼右转，对应从路口反向拍摄的两枚白箭头。
  laneArrow(c.paint,moved(nw,kn,0,-2.0),139,true,false,false);
  laneArrow(c.paint,moved(nw,kn,0,-5.1),139,false,true,true);
  picketFence(c,[[7247.27,-1082.45],[7251.74,-1065.84],[7235.07,-1051.81],[7216.17,-1044.45]]);
  parkPlayground(c);
  shopPlanting(c);
  for(const [along,h,sz] of [[10.4,9.4,5.5],[20.8,10.5,7.3],[29.4,9.8,6.7],[37.4,10.1,6.3]]){
    planeTree(c,moved(mall.center,axis(129.2),along,-14.5),h,sz,along);
  }
  for(const [along,h] of [[16,10.7],[27.4,9.1],[41.0,10.1]]){
    planeTree(c,moved(jinkou.center,axis(56.8),along,-11.1),h,7.0,along);
  }
  for(const p of [moved(mall.center,north,18.5,10.4),moved(jinkou.center,axis(56.8),15.7,-10.7)]){
    c.metal.origin(p[0],p[1]);box(c.metal,0,.16,0,.82,.79,.45,'#596560');box(c.metal,0,.96,0,.91,.075,.51,'#828985');c.metal.origin(0,0);
    sign(c,'bin',[p[0],p[1]+.18],.6,180,.76,.68);
  }
}
// 张杨路枣庄路信号机更新、金桥路口进口道改造有公开记录；非实拍灯头按相邻路口样式近似。
function zhangyangSignals(c){
  for(const [p,heading,phase] of [
    [[7067.19,-1645.89],309.2,1],[[7110.55,-1614.09],129.2,1],
    [[7108.91,-1622.50],39.0,0],[[7060.01,-1634.06],219.0,0],
    [[7557.52,-2034.21],40,0],[[7476.05,-1977.16],220,0],
    [[7552.99,-1976.73],110,1],[[7498.51,-2016.0],290,1]
  ]){
    const d=axis(heading),side=moved(p,d,2.5,heading===309.2?6.15:7.6);
    pole(c.metal,side,5.42,.105);const end=moved(side,d,0,-4.6);
    beam(c.metal,at(side,5.21),at(end,5.68),.076,tube,8,.051);
    lightBox(c,end,5.45,(heading+180)%360,phase);
  }
}
const lensColors={red:0xff2d25,amber:0xffc238,green:0x23e69a};
const dark=0x282c29;
function finishLights(group,batches){
  for(const [key,batch] of batches){
    const [phase,color,walk]=key.split('-'),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,toneMapped:false});
    const lamp=batch.finish(group,material,'金杨路口 · '+key+' 信号灯');
    if(!lamp)continue;
    lamp.onBeforeRender=()=>{
      // 配时仅供漫游，两方向各放行 17 秒，黄灯后全红 1 秒，和线上实时交通无关。
      const tick=(performance.now()/1000+(phase==='1'?21:0))%42;
      const active=walk?(tick<14?'green':'red'):(tick<17?'green':tick<20?'amber':'red');
      material.color.setHex(active===color?lensColors[color]:dark);
    };
  }
}
export function addJiufangRoadfix(group){
  const c={metal:new GeometryBatch(),paint:new GeometryBatch(),asphalt:new GeometryBatch(),art:new Map(),detail:new Map(),leds:new Map()};
  for(const site of [mall,jinkou])curbAndPavers(c,site,apron(c.asphalt,c.paint,site));
  bands(c.asphalt,c.paint);
  streetDetails(c);zhangyangSignals(c);
  c.asphalt.finish(group,surface('asphalt',true),'金杨街面 · 路口实际过街路面');
  c.paint.finish(group,surface('paint',true),'金杨街面 · 实景斑马线、停车线与路面箭头');
  c.metal.finish(group,solidMaterial,'金杨街面 · 信号灯杆、分道栏与花园人行道护栏');
  for(const [key,batch] of c.detail){
    let mat;
    if(key==='hedge')mat=surface('park-hedge',true);
    else if(key.endsWith('foliage'))mat=surface(key,false,true);
    else mat=surface(key,true);
    batch.finish(group,mat,'金口路 · '+key);
  }
  for(const [id,batch] of c.art)batch.finish(group,signMaterial(id),'金杨街面 · 实物牌面 '+id);
  finishLights(group,c.leds);
}
