import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon} from './geometry.js';

export const cornerBlockId='jy-18f1fa79-20b6-4683-9974-537c2e06cdf3';
export const cornerPodiumId=cornerBlockId+'-curved-shops';

// 弧形底商沿街一侧在屋顶图和两次独立实拍中均可辨认，北面与住宅共用后墙。
const shopFront=[[7434.7,-1366.8],[7438.09,-1364.35],[7443.06,-1361.27],[7447.85,-1359.04],
  [7453.85,-1357.67],[7459.32,-1357.67],[7464.63,-1358.53],[7469.6,-1360.07],
  [7474.05,-1362.47],[7478.16,-1365.89],[7482.10,-1370.69],[7487.24,-1377.54],
  [7495.63,-1388.67],[7503.85,-1399.63]];
const cream='#eee9dc',trim='#eae4d6',white='#ffffff';
const cache=new Map();

export function prepareCornerBlock(world){
  const block=world.buildings.find(b=>b.id===cornerBlockId);
  if(!block)return null;
  if(!block.name)block.name='金杨路枣庄路转角住宅';
  if(block.type==='yes')block.type='residential';
  let podium=world.buildings.find(b=>b.id===cornerPodiumId);
  if(!podium){
    podium={id:cornerPodiumId,name:'枣庄路口弧形街铺',type:'retail',position:[7465.8,-1364.3],height:4.94,holes:[],
      footprint:[...shopFront,...block.footprint.slice(5),[7437.64,-1370.28]],
      heightSource:'两次实拍的店面入口、百叶楣板与相邻住宅楼层比例估配',
      geometrySource:'KartaView 3389917/120 与 3389277/81 及 2025-04-18 屋顶影像配准'};
    world.buildings.push(podium);
  }
  return {block,podium};
}

function material(name){
  if(cache.has(name))return cache.get(name);
  const map=new THREE.TextureLoader().load(new URL('../../data/jiufang-corner/'+name+'.webp',import.meta.url).href);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;map.colorSpace=THREE.SRGBColorSpace;
  const m=new THREE.MeshLambertMaterial({vertexColors:true,map,side:THREE.DoubleSide,
    alphaTest:name==='shop-hla'||name==='shop-hailan'?.20:0});
  cache.set(name,m);return m;
}

function edge(a,b){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(s,y,out=0)=>[a[0]+dx*s-dz*out,y,a[1]+dz*s+dx*out];
  return {p,len};
}
function face(batch,p,x0,x1,y0,y1,depth,color=white,u=1,v=1){
  batch.quad(p(x0,y0,depth),p(x1,y0,depth),p(x1,y1,depth),p(x0,y1,depth),color,u,v);
}
// 局部平面返回檐底、侧壁、檐口和顶面，凸窗与主墙之间的 recess 在斜向步行时仍然可见。
function projection(batch,p,x0,x1,y0,y1,inner,outer,color){
  const a=p(x0,y0,inner),b=p(x1,y0,inner),c=p(x1,y0,outer),d=p(x0,y0,outer);
  const up=q=>[q[0],y1,q[2]];
  batch.quad(a,b,c,d,color);batch.quad(up(a),up(d),up(c),up(b),color);
  batch.quad(c,b,up(b),up(c),color);batch.quad(a,d,up(d),up(a),color);
  batch.quad(d,c,up(c),up(d),color);
}
function apartmentBays(art,solid,p,left,w,index,peaked,top){
  const x=f=>left+f*w;
  const pane=(name,l,r,y0,y1,z)=>face(art(name),p,x(l),x(r),y0,y1,z);
  // 每个单元前方可见大片山墙、内凹小窗、凸出的封阳台及其间的空调机位。
  const floor=(top-4.94)/4, out=index%2?.82:1.18;
  projection(solid,p,x(.015),x(.27),4.94,top+.38,-.055,.69,cream);
  pane(index%4===0?'cream-joint':'stucco',.018,.268,4.96,top+.34,.701);
  projection(solid,p,x(.32),x(.62),4.94,top-.17,-.05,.15,'#dfdacc');
  projection(solid,p,x(.635),x(.991),4.94,top-.18,-.04,out,cream);
  for(let k=0;k<4;k++){
    const y=4.94+k*floor;
    pane(index%3===0?'room-window-july':'room-window',.335,.548,y+floor*.32,y+floor*.89,.163);
    projection(solid,p,x(.33),x(.55),y+floor*.30,y+floor*.34,.14,.24,trim);
    const panels=k===3||((k+index)%3===1)?'blue-enclosure':'blue-enclosure-lower';
    pane(panels,.648,.982,y+.20,y+floor-.12,out+.014);
    projection(solid,p,x(.628),x(.998),y+.04,y+.18,.20,out+.12,trim);
    if((k+index)%4!==1){
      const l=x(.555),r=Math.min(x(.645),l+.80);
      projection(solid,p,l,r,y+floor*.30,y+floor*.52,.20,.53,'#a8aaa1');
      face(art('condenser'),p,l,r,y+floor*.30,y+floor*.52,.542);
    }
  }
  const parapet=top+.31+(peaked?.18:0);
  projection(solid,p,x(.622),x(.998),top-.58,parapet,-.04,out+.045,cream);
  pane('pink-coping',.652,.978,top-.51,parapet-.07,out+.063);
  projection(solid,p,x(.007),x(.036),top+.32,top+.49,-.035,.75,trim);
  if(!peaked)return;
  // 原片中高低相间的四柱开敞构架，有天空可穿过的洞口。
  const h=parapet+1.35;
  for(const u of [.636,.972])for(const depth of [-.50,out-.12]){
    const wPost=.18;
    projection(solid,p,x(u)-wPost/2,x(u)+wPost/2,parapet,h,depth-wPost/2,depth+wPost/2,trim);
  }
  for(const z of [-.50,out-.12])projection(solid,p,x(.634),x(.974),h-.33,h-.15,z-.05,z+.05,'#c4bbae');
  for(const u of [.636,.972])projection(solid,p,x(u)-.055,x(u)+.055,h-.33,h-.15,-.5,out-.12,'#d2c8b9');
}
function storefront(art,solid,p,len,station){
  const h=4.94;
  // 牌楣颜色与分界沿弧形门面连续，金色字分布在正面的两个平面上。
  const end=station+len;
  const seam=s=>Math.max(0,Math.min(len,s-station)),c=seam(51.6),redEnd=seam(64.3);
  const divisions=Math.max(1,Math.round(len/3.5));
  const bluePiers=[[6.8,9.2],[16.5,19.3],[25.0,27.0],[32.7,35.0],[40.6,43.35],[47.2,49.0]];
  const cuts=[0,len,...Array.from({length:divisions-1},(_,i)=>len*(i+1)/divisions),
    ...bluePiers.flat().filter(s=>s>station&&s<end).map(s=>s-station)].sort((a,b)=>a-b);
  for(let k=1;k<cuts.length;k++){
    const l=cuts[k-1],r=cuts[k],s=(r+l)/2+station;
    if(r-l<.003)continue;
    const blue=s<51.6,solidPier=bluePiers.some(([first,last])=>s>=first&&s<=last);
    face(art(solidPier?'shop-blue-tile':s%7<3.5?'shop-window':'shop-window-august'),p,l,r,.13,2.76,.01);
    projection(solid,p,l,l+.085,.12,2.8,0,.09,blue?'#263445':'#595450');
  }
  if(c>.02)face(art('shop-slats'),p,0,c,2.79,h-.15,.035,white,c/.68);
  if(redEnd-c>.02)face(art('shop-red-side'),p,c,redEnd,2.79,h-.15,.035,white,(redEnd-c)/2.7);
  if(len-redEnd>.02)face(solid,p,redEnd,len,2.79,h-.15,.035,'#90918a');
  projection(solid,p,0,len,h-.14,h+.025,.0,.16,'#e9e5da');
  projection(solid,p,0,len,2.68,2.79,.0,.16,'#c9c7ba');
  function lettering(name,s,width,y0,y1){
    const l=Math.max(station,s),r=Math.min(end,s+width);
    if(r-l<.001)return;
    const batch=art(name),u0=(l-s)/width,u1=(r-s)/width;
    const points=[p(l-station,y0,.074),p(r-station,y0,.074),p(r-station,y1,.074),p(l-station,y1,.074)];
    const uv=[[u0,0],[u1,0],[u1,1],[u0,1]];
    for(const j of [0,1,2,0,2,3])batch.vertex(points[j],white,...uv[j]);
  }
  lettering('shop-hailan',33.5,6.0,3.16,4.32);
  lettering('shop-hla',43.5,4.0,3.20,4.29);
  lettering('shop-red',54.4,4.2,3.03,4.43);
}

export function addCornerBlock(group,{block,podium}){
  const g=new THREE.Group();g.name='金杨路枣庄路转角住宅与店面 · 2019 两组街拍';group.add(g);
  const solid=new GeometryBatch(),batches=new Map();
  const art=name=>{if(!batches.has(name))batches.set(name,new GeometryBatch());return batches.get(name);};
  const ring=block.footprint,roof=17.68;
  polygon(solid,ring,[],roof, '#aca99f');
  polygon(solid,podium.footprint,[],podium.height,'#aaa99e');
  for(let i=0;i<ring.length;i++){
    const {p,len}=edge(ring[i],ring[(i+1)%ring.length]);
    const photographed=i<=4||i===9;
    const count=Math.max(1,Math.round(len/(i===2?9.1:8.6)));
    if(photographed){
      face(solid,p,0,len,podium.height,roof,-.03,'#e0dfd3');
      for(let j=0;j<count;j++)apartmentBays(art,solid,p,len*j/count,len/count,i+j,(i+j)%2===0,roof);
    }else{
      face(art('stucco'),p,0,len,podium.height,roof,0,white,len/8.2,1);
      projection(solid,p,0,len,roof-.13,roof+.24,-.04,.06,'#d7d4c7');
    }
  }
  let station=0;
  for(let i=0;i<podium.footprint.length;i++){
    const {p,len}=edge(podium.footprint[i],podium.footprint[(i+1)%podium.footprint.length]);
    if(i<shopFront.length-1){storefront(art,solid,p,len,station);station+=len;}
    else face(solid,p,0,len,.08,podium.height,0,'#cbcabd');
  }
  const options={vertexColors:true,side:THREE.DoubleSide};
  solid.finish(g,new THREE.MeshLambertMaterial(options),'转角住宅立面 · 实拍凸窗、空调机位与开敞柱冠');
  for(const [name,batch] of batches)batch.finish(g,material(name),'转角住宅立面 · '+name);
  for(const node of g.children){node.castShadow=node.receiveShadow=true;}
}
