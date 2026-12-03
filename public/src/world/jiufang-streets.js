import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam,polygon} from './geometry.js';

const base=new URL('../../data/jiufang-streets/',import.meta.url);
const north='w373900041',south='w372796436';
export const terminalAnnexId='jy-e3070cb3-217e-4d0b-9d39-f23495b61efc';
const grey='#788080',frame='#64706d',white='#ffffff';
const lambert=options=>new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,...options});

export function hasJiufangScreen(road,x){
  return (road===south||road===north)&&x>=7160&&x<=8175;
}

function shieldType(road,x,left){
  if(left){
    if(x>7932||(x>7310&&x<7347))return 'fins';
    return 'opaque';
  }
  if(road===south&&x<7480)return 'open';
  return 'window';
}

function mapTexture(path,repeat=false){
  const map=new THREE.TextureLoader().load(new URL(path,base).href);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  if(repeat)map.wrapS=map.wrapT=THREE.RepeatWrapping;
  return map;
}

function screens(parent,decks){
  const metal=new GeometryBatch(),rails=new GeometryBatch(),acrylic=new GeometryBatch(),fins=new GeometryBatch();
  const asphalt=new GeometryBatch(),concrete=new GeometryBatch(),paint=new GeometryBatch();
  for(const deck of decks){
    if(deck.id!==north&&deck.id!==south)continue;
    let chain=0;
    const normals=deck.p.map((p,i)=>{
      const a=deck.p[Math.max(0,i-1)],b=deck.p[Math.min(deck.p.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;return [-dz/len,dx/len];
    });
    for(let i=1;i<deck.p.length;i++){
      const a=deck.p[i-1],b=deck.p[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      const x=(a[0]+b[0])/2;
      if(!hasJiufangScreen(deck.id,x)){chain+=len;continue;}
      function point(t,l,y){
        const n0=normals[i-1],n1=normals[i];
        return [a[0]+dx*t+l*(n0[0]+(n1[0]-n0[0])*t),a[2]+(b[2]-a[2])*t+.09+y,a[1]+dz*t+l*(n0[1]+(n1[1]-n0[1])*t)];
      }
      const half=deck.width/2;
      asphalt.quad(point(0,-half,.009),point(0,half,.009),point(1,half,.009),point(1,-half,.009),white,deck.width/3.5,len/3.5,chain/3.5);
      for(const sign of [-1,1]){
        const type=shieldType(deck.id,x,sign<0);
        const p=(t,y,offset=0)=>point(t,(half+offset-.075)*sign,y);
        concrete.quad(p(0,.021,-.32),p(1,.021,-.32),p(1,.913,.055),p(0,.913,.055),white,len/2.7,1);
        paint.quad(p(0,.035,-.58),p(1,.035,-.58),p(1,.035,-.71),p(0,.035,-.71),'#d6d4c8');
        if(sign===1){
          // The cantilever poles stand just outside the parapet with the lamps extending towards the lanes.
          for(let d=(35-chain%35)%35;d<len;d+=35){
            const t=d/len,base=p(t,.82,.23),shoulder=p(t,7.96,.21),bend=p(t,8.47,-.20),tip=p(t,8.73,-1.59);
            beam(rails,base,shoulder,.067,'#828a86',7,.042);beam(rails,shoulder,bend,.043,'#828a86',6);
            beam(rails,bend,tip,.043,'#828a86',6);beam(rails,tip,p(t,8.74,-2.18),.087,'#636963',6);
          }
        }
        if(type==='open')continue;
        if(type==='fins'){
          for(let d=(.9-chain%.9)%.9;d<len;d+=.9){
            const t=d/len,e=Math.min(1,(d+.15)/len);
            fins.quad(p(t,.90),p(e,.90),p(e,1.60),p(t,1.60),'#3e5a50');
          }
          continue;
        }
        const solid=(bottom,top)=>{
          const q=[p(0,bottom),p(1,bottom),p(1,top),p(0,top)];
          const u=chain/2.25,v=bottom/1.80,du=len/2.25,dv=(top-bottom)/1.80;
          for(const n of [0,1,2,0,2,3])metal.vertex(q[n],white,u+(n===1||n===2?du:0),v+(n>1?dv:0));
        };
        if(type==='opaque')solid(.91,3.88);
        else{
          solid(.91,1.52);solid(2.60,3.50);
          acrylic.quad(p(0,1.52),p(1,1.52),p(1,2.6),p(0,2.6),'#c6d4ce');
          beam(rails,p(0,1.52),p(1,1.52),.035,frame,5);beam(rails,p(0,2.60),p(1,2.60),.035,frame,5);
        }
        const height=type==='opaque'?3.89:3.52;
        beam(rails,p(0,height),p(1,height),.048,grey,5);
        for(let d=(2.45-chain%2.45)%2.45;d<len;d+=2.45){
          beam(rails,p(d/len,.87,-.035),p(d/len,height,-.035),.054,'#8b9792',5);
        }
      }
      chain+=len;
    }
  }
  metal.finish(parent,lambert({map:mapTexture('metal-panel.webp',true)}),'中环 · 本段实拍金属吸声板');
  asphalt.finish(parent,lambert({map:mapTexture('deck-asphalt.webp',true)}),'中环 · 本段沥青铺面');
  concrete.finish(parent,lambert({map:mapTexture('barrier-concrete.webp',true)}),'中环 · 混凝土防撞墙迎车面');
  paint.finish(parent,lambert(),'中环 · 实线边缘线');
  acrylic.finish(parent,new THREE.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.26,depthWrite:false,side:THREE.DoubleSide,shininess:42}),'中环 · 声屏障透明观察带');
  rails.finish(parent,lambert(),'中环 · 屏框与立柱');
  fins.finish(parent,lambert(),'中环 · 中央隔离带防眩板');
}

function worldFrame(center,axis,baseY){
  const [dx,dz]=axis,[x,z]=center;
  return (side,y,along=0)=>[x-dz*side+dx*along,baseY+y,z+dx*side+dz*along];
}
function board(p,materials,key,side,bottom,width,height,along=-.35){
  if(!materials.has(key))materials.set(key,new GeometryBatch());
  const batch=materials.get(key),l=side-width/2,r=side+width/2;
  batch.quad(p(l,bottom,along),p(r,bottom,along),p(r,bottom+height,along),p(l,bottom+height,along),white);
}
function gantry(parent,g,materials,steel){
  const p=worldFrame(g.center,g.axis,g.height+.09);
  const support=(a,b,r=.09,c=grey)=>beam(steel,p(...a),p(...b),r,c,8);
  if(g.sides.length===1){
    support([7.4,0,0],[7.4,7.95,0],.115);
    for(const y of [5.77,7.46])support([4.61,y,0],[7.5,y,0],.052);
  }else{
    for(const s of g.sides)support([s,0,0],[s,7.65,0],.16);
    const from=g.sides[0],to=g.sides.at(-1);
    for(const h of [6.06,7.51])for(const along of [-.11,.28])support([from,h,along],[to,h,along],.073);
    const count=Math.ceil((to-from)/1.08);
    for(let i=0;i<count;i++){
      const left=from+(to-from)*i/count,right=from+(to-from)*(i+1)/count;
      support([left,i%2?7.51:6.06,.01],[right,i%2?6.06:7.51,.01],.041);
      if(i%3===0)support([left,6.06,-.11],[left,7.51,-.11],.041);
    }
    if(['minxing','jinxiu','airport'].includes(g.id)){
      const offsets=g.id==='minxing'?[-4.76,-4.07,-1.52,-.82,2.35,5.68]:[-5.1,-4.14,-1.05,-.11,3.05,7.65,10.8,13.9];
      for(const s of offsets.filter(s=>s<to)){
        for(const t of [-.22,.22])support([s+t,5.00,-.14],[s+t,6.05,-.14],.021,frame);
        steel.quad(p(s-.31,4.81,-.19),p(s+.31,4.81,-.19),p(s+.31,5.43,-.19),p(s-.31,5.43,-.19),'#292e2f');
      }
    }
  }
  for(const [key,s,y,w,h] of g.panels){
    board(p,materials,key,s,y,w,h);
    if(key==='speed-80')continue;
    steel.quad(p(s+w/2,y,-.28),p(s-w/2,y,-.28),p(s-w/2,y+h,-.28),p(s+w/2,y+h,-.28),'#878b83');
    for(const t of [.16,.77])support([s-w/2+.07,y+t*h,-.24],[s+w/2-.07,y+t*h,-.24],.035);
  }
}

function mappedSidewalk(parent,data){
  const blocks=new GeometryBatch();
  for(const patch of data.walk){
    const start=blocks.uv.length;polygon(blocks,patch.footprint,patch.holes,.158,white);
    for(let i=start;i<blocks.uv.length;i+=2){
      const n=i/2*3;blocks.uv[i]=blocks.xyz[n]/1.62;blocks.uv[i+1]=-blocks.xyz[n+2]/1.08;
    }
  }
  blocks.finish(parent,lambert({map:mapTexture('street-pavers.webp',true)}),'金杨路 · 九街坊沿街人行道');
}

function terminalAnnex(parent,annex,p,steel,materials,world){
  const building=world.buildings.find(b=>b.id===annex.id);
  if(!building)return;
  // Collision is built after both historical building parts and the roadside furniture are installed.
  building.footprint=annex.footprint;
  const walls=new GeometryBatch();
  for(const [n,part] of annex.parts.entries()){
    const ring=part.footprint,h=part.height;
    polygon(steel,ring,[],h+.03,n<2?'#8b9bab':'#b8b8ad');
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const at=(point,y)=>[point[0],y,point[1]];
      walls.quad(at(a,.01),at(b,.01),at(b,h),at(a,h),white,len/2.64,h/1.6);
      beam(steel,at(a,h-.09),at(b,h-.09),.088,'#aeb2b0',5);
    }
  }
  walls.finish(parent,new THREE.MeshBasicMaterial({map:mapTexture('annex-plaster.webp',true),vertexColors:true,side:THREE.DoubleSide}),'金杨路金口路 · 2019 年站后白屋');
  board(p,materials,'annex-vent',3.36,3.50,1.46,.56,4.53);
  beam(steel,p(5.74,.16,4.50),p(5.74,6.03,4.50),.049,'#c0c2c0',6);
  const centre=p(-2.68,0,2.65);
  const hasTree=world.districtGeometry.canopy?.some(([x,z])=>Math.hypot(x-centre[0],z-centre[2])<2.1);
  if(!hasTree){
    const crown=new GeometryBatch();
    beam(steel,p(-2.69,.06,2.66),p(-2.63,4.43,2.68),.153,'#5c5447',8,.10);
    for(let i=0;i<3;i++){
      const dx=2.68*Math.cos(i*Math.PI/3+.23),dz=2.68*Math.sin(i*Math.PI/3+.23),[x,,z]=centre;
      crown.quad([x-dx,2.32,z-dz],[x+dx,2.32,z+dz],[x+dx,9.15,z+dz],[x-dx,9.15,z-dz],white);
    }
    crown.finish(parent,lambert({map:mapTexture('../city-models/pudong-ilex.webp'),alphaTest:.43}),'金杨路金口路 · 候车廊东端树冠');
  }
}

function groundFurniture(parent,data,materials,steel,world){
  // The several tinted rings are visible in the 2019 frame of the Zaozhuang crossing.
  for(const [x,z] of data.bollards){
    for(const [low,high,c] of [[.12,.43,'#a8a59c'],[.43,.56,'#9c3336'],[.56,.74,'#e0dacc'],[.74,.86,'#a03d3e'],[.86,1.02,'#dcd6cb']]){
      beam(steel,[x,low,z],[x,high,z],.056,c,8);
    }
  }
  if(!data.terminal)return;
  const b=data.terminal,p=worldFrame(b.start,b.inward,.145);
  terminalAnnex(parent,b.annex,p,steel,materials,world);
  const asphalt=new GeometryBatch(),markings=new GeometryBatch(),pavers=new GeometryBatch();
  const flat=(batch,left,right,back,front,y,color,u=1,v=1)=>batch.quad(p(left,y,front),p(right,y,front),p(right,y,back),p(left,y,back),color,u,v);
  // The two bays and three distinct marks below come from the 2019 photos across the road.
  flat(asphalt,-27.8,13.8,-2.60,-12.1,.023,white,18,4.5);
  flat(pavers,-27.8,13.8,.45,-2.60,.105,white,23,2.6);
  steel.quad(p(-27.8,.02,-2.62),p(13.8,.02,-2.62),p(13.8,.105,-2.62),p(-27.8,.105,-2.62),'#97958b');
  flat(markings,-27.8,13.8,-7.89,-8.04,.034,'#e7e2dc');
  for(let s=-24;s<13.8;s+=6.2)flat(markings,s,Math.min(s+2.65,13.8),-5.16,-5.32,.034,'#e9e5dd');
  for(const [name,left,right] of [['terminal-paint',-10.6,-4.65],['terminal-paint-cross',-2.89,-.83],['terminal-paint-end',-.28,2.0]]){
    const paint=new GeometryBatch();
    for(const offset of [-3.98,-6.68])flat(paint,left,right,offset+.51,offset-.51,.039,white);
    paint.finish(parent,lambert({map:mapTexture(name+'.webp'),alphaTest:.25}),'金杨路金口路 · 原片可见的黄色路面文字');
  }
  asphalt.finish(parent,lambert({map:mapTexture('terminal-asphalt.webp',true)}),'金杨路金口路 · 站前双候车道');
  pavers.finish(parent,lambert({map:mapTexture('street-pavers.webp',true)}),'金杨路金口路 · 站台缘石与铺地');
  markings.finish(parent,lambert(),'金杨路金口路 · 候车道分隔线');
  // The short fence and low shelter are visible between the terminal and its eastern neighbour.
  for(let s=-.33;s<=12.6;s+=.21){
    const top=2.78+.12*(Math.round((s+.33)/.21)%8===0);
    beam(steel,p(s,.14,.69),p(s,top,.69),.021,'#343937',5,.014);
  }
  for(const y of [.29,2.48])beam(steel,p(-.33,y,.69),p(12.6,y,.69),.032,'#414741',6);
  steel.quad(p(4.1,1.96,1.12),p(11.7,1.96,1.12),p(11.7,2.17,2.98),p(4.1,2.17,2.98),'#414e4b');
  for(const s of [4.12,7.95,11.68])beam(steel,p(s,.03,1.18),p(s,1.97,1.18),.036,'#4c5350',6);
  for(const [s,t] of [[1.20,-10.33],[1.41,-11.06],[2.07,-10.59]]){
    for(const [low,high,color] of [[.025,.39,'#9b3737'],[.39,.54,'#d6d5c9'],[.54,.79,'#9b3737']])
      beam(steel,p(s,low,t),p(s,high,t),.054,color,8);
  }
  for(let i=0;i<3;i++){
    const n=i*b.spacing;
    beam(steel,p(n,0),p(n,3.52),.059,'#525b56',8);
    const left=n-.33;
    steel.quad(p(left,.81),p(n+.20,.81),p(n+.20,1.91),p(left,1.91),'#55605c');
    board(p,materials,'stop-map-'+(i+1),n-.055,.84,.48,1.04,-.08);
    steel.quad(p(n-.50,2.12),p(n+.02,2.12),p(n+.02,2.69),p(n-.50,2.69),'#515b55');
    board(p,materials,'stop-head-'+(i+1),n-.24,2.12,.51,.58,-.045);
    steel.quad(p(n-.37,3.42,.04),p(n+.37,3.42,.04),p(n+.37,3.63,.46),p(n-.37,3.63,.46),'#353f47');
    for(const s of [-.36,0,.36])beam(steel,p(n+s,3.42,.04),p(n+s,3.63,.46),.013,'#c5c7bd',5);
    steel.quad(p(n-.17,2.93,.02),p(n+.16,2.93,.02),p(n+.16,3.18,.02),p(n-.17,3.18,.02),'#d0c6a1');
  }
}

export async function addJiufangStreets(parent,world){
  const response=await fetch(new URL('streets.json',base));if(!response.ok)throw Error('金杨九街坊道路资料未能读取');
  const data=await response.json(),group=new THREE.Group();group.name='金杨九街坊 · 道路与公交实拍';
  const steel=new GeometryBatch(),materials=new Map();
  screens(group,world.districtGeometry.decks);mappedSidewalk(group,data.ground);
  data.gantries.forEach(g=>gantry(group,g,materials,steel));groundFurniture(group,data.ground,materials,steel,world);
  steel.finish(group,lambert(),'金桥路中环 · 门架桁架、道路和公交设施');
  for(const [key,batch] of materials){
    const material=new THREE.MeshBasicMaterial({map:mapTexture(key+'.webp'),vertexColors:true,toneMapped:false,side:THREE.FrontSide,alphaTest:key==='speed-80'?.4:0});
    batch.finish(group,material,'实拍牌面 · '+key);
  }
  parent.add(group);return group;
}
