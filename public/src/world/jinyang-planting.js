import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon} from './geometry.js';

const directory=new URL('../../data/median-gardens/',import.meta.url);
function finish(group,batch,file,name){
  const map=new THREE.TextureLoader().load(new URL(file+'.webp',directory).href);
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
  const m=batch.finish(group,new THREE.MeshLambertMaterial({map,vertexColors:true,side:THREE.DoubleSide}),name);
  if(m){m.receiveShadow=true;m.castShadow=true;}
}
function cap(batch,ring,holes,y,tint,repeat,height){
  const start=batch.xyz.length;
  polygon(batch,ring,holes,y,tint);
  for(let i=start;i<batch.xyz.length;i+=3){
    const x=batch.xyz[i],z=batch.xyz[i+2];
    if(height)batch.xyz[i+1]=height(x,z);
    batch.uv[i/3*2]=x/repeat;batch.uv[i/3*2+1]=-z/repeat;
  }
}
// 将石缘与叶面分开。环外法向量按孔洞翻转，狭窄尖角处限制退距。
function inset(ring,hole,inward){
  const area=ring.reduce((sum,[x,z],i)=>{const [u,v]=ring[(i+1)%ring.length];return sum+x*v-u*z;},0);
  const side=Math.sign(area)*(hole?-1:1);
  return ring.map((p,i)=>{
    const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
    const l=Math.hypot(p[0]-a[0],p[1]-a[1])||1,r=Math.hypot(b[0]-p[0],b[1]-p[1])||1;
    const nx=-(p[1]-a[1])/l-(b[1]-p[1])/r,nz=(p[0]-a[0])/l+(b[0]-p[0])/r;
    const scale=side*inward/Math.max(.7,Math.hypot(nx,nz));
    return [p[0]+nx*scale,p[1]+nz*scale];
  });
}
export function addJinyangPlanting(group,world,beds){
  const stone=new GeometryBatch(),soil=new GeometryBatch(),sides=new GeometryBatch(),tops=new GeometryBatch(),low=new GeometryBatch(),sprigs=new GeometryBatch();
  world.landmarkObstacles??=[];
  for(const [i,bed] of beds.entries()){
    const hedge=bed.kind==='hedge',height=hedge?.64+(i%6)*.035:.29+(i%4)*.022;
    const rim=.23+(i%3)*.012, h=(x,z)=>height+(hedge?.048:.016)*Math.sin(x*1.37+z*.62);
    const loops=[bed.footprint,...bed.holes],crowns=loops.map((r,j)=>inset(r,j>0,hedge?.40:.24));
    cap(soil,bed.footprint,bed.holes,rim,'#94836d',1.6);
    cap(hedge?tops:low,crowns[0],crowns.slice(1),height,hedge?'#c7ccad':'#c3cbaa',hedge?1.55:2.9,h);
    for(const [j,ring] of loops.entries()){
      const crown=crowns[j],lip=inset(ring,j>0,.13);
      for(let k=0;k<ring.length;k++){
        const n=(k+1)%ring.length,a=ring[k],b=ring[n],u=crown[k],v=crown[n];
        const p=(q,y)=>[q[0],y,q[1]],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        stone.quad(p(a,.025),p(b,.025),p(b,rim+.016),p(a,rim+.016),'#c2bbb0',len/1.1,.45);
        stone.quad(p(a,rim+.016),p(b,rim+.016),p(lip[n],rim+.016),p(lip[k],rim+.016),'#eee4ce',len/1.1,.16);
        const midA=(rim+h(...u))*.5,midB=(rim+h(...v))*.5;
        sides.quad(p(lip[k],rim),p(lip[n],rim),p(lip[n],midB),p(lip[k],midA),'#c2bfa1',len/1.7,.4);
        sides.quad(p(lip[k],midA),p(lip[n],midB),p(v,h(...v)),p(u,h(...u)),'#dde2bc',len/1.7,.45);
        if(hedge){
          const count=Math.max(1,Math.round(len/.26));
          const ux=(v[0]-u[0])/Math.max(.01,len),uz=(v[1]-u[1])/Math.max(.01,len);
          for(let m=0;m<count;m++){
            const t=(m+.5)/count,phase=m*4.11+k*8.73,drift=.06*Math.cos(phase);
            const x=u[0]+t*(v[0]-u[0])+uz*drift,z=u[1]+t*(v[1]-u[1])-ux*drift;
            const y=h(x,z)-.06+.035*Math.sin(phase),span=.095+.035*Math.cos(phase*.42);
            sprigs.quad([x-ux*span,y-.11,z-uz*span],[x+ux*span,y-.11,z+uz*span],
              [x+ux*span+.06*uz,y+.07,z+uz*span-.06*ux],[x-ux*span+.05*uz,y+.095,z-uz*span-.05*ux],'#dae0bd');
          }
        }
      }
    }
    world.landmarkObstacles.push({id:'jinyang-bed-'+i,footprint:bed.footprint,holes:bed.holes,height:height+.05});
  }
  finish(group,stone,'../jinqiao-malls/court-granite','路旁种植带 · 花岗石立缘');
  finish(group,soil,'groundcover','路旁种植带 · 栽植层');
  finish(group,sides,'../jiufang-retail/hedge-leaf','路旁种植带 · 叶丛侧面');
  finish(group,tops,'../jiufang-retail/hedge-leaf','路旁种植带 · 灌木冠面');
  finish(group,low,'groundcover','路旁种植带 · 低地被');
  const tex=new THREE.TextureLoader().load(new URL('../jiufang-survey/hedge-sprig.webp',directory).href);
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
  const foliage=sprigs.finish(group,new THREE.MeshLambertMaterial({map:tex,vertexColors:true,
    side:THREE.DoubleSide,alphaTest:.45}),'沿街绿篱 · 实拍叶缘');
  if(foliage)foliage.receiveShadow=true;
}
