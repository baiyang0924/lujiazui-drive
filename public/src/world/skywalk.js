import {GeometryBatch, beam} from './geometry.js';
import {bridgeFloorMaterial,centuryFasciaMaterial} from './road-surface.js';
import * as THREE from '../../vendor/three.module.js';

export function walkSegments(walkways=[]){
  const segments=[];
  for(const way of walkways){
    let along=0;
    const points=way.points,closed=way.kind==='ring';
    const normals=points.map((p,i)=>{
      const a=points[i-1]||(closed?points.at(-2):p),b=points[i+1]||(closed?points[1]:p);
      const pre=Math.hypot(p[0]-a[0],p[1]-a[1]),post=Math.hypot(b[0]-p[0],b[1]-p[1]);
      const nx1=(a[1]-p[1])/(pre||1),nz1=(p[0]-a[0])/(pre||1);
      const nx2=(p[1]-b[1])/(post||1),nz2=(b[0]-p[0])/(post||1);
      const factor=1/Math.max(.65,1+nx1*nx2+nz1*nz2);
      return [(nx1+nx2)*factor,(nz1+nz2)*factor];
    });
    for(let i=1;i<way.points.length;i++){
      const a=way.points[i-1],b=way.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      segments.push({a,b,dx:dx/len,dz:dz/len,len,along,way,n0:normals[i-1],n1:normals[i]});along+=len;
    }
  }
  return segments;
}

// 路下和桥上使用独立的步行平面，经过同一个坐标也不会把地面人物吸到桥上。
export function walkSurface(segments,x,z,previous=0){
  let height=previous<.25?0:null,best=Infinity;
  for(const s of segments){
    const radius=s.way.width/2-.27;
    if(x<Math.min(s.a[0],s.b[0])-radius||x>Math.max(s.a[0],s.b[0])+radius||
        z<Math.min(s.a[1],s.b[1])-radius||z>Math.max(s.a[1],s.b[1])+radius)continue;
    const u=Math.max(0,Math.min(s.len,(x-s.a[0])*s.dx+(z-s.a[1])*s.dz));
    const d=Math.hypot(s.a[0]+u*s.dx-x,s.a[1]+u*s.dz-z);
    const interpolated=s.a[2]+(s.b[2]-s.a[2])*u/s.len;
    const y=interpolated<1e-7?0:interpolated;
    if(d<=radius && Math.abs(previous-y)<.32 && d<best){height=y;best=d;}
  }
  return height;
}

export function buildSkywalk(scene,world){
  const solid=new GeometryBatch(),metal=new GeometryBatch(),glazing=new GeometryBatch(),fascia=new GeometryBatch(),ringDeck=new GeometryBatch(),otherDeck=new GeometryBatch(),segments=walkSegments(world.walkways);
  const junctions=world.walkways.flatMap(w=>w.kind==='ring'?[]:[w.points[0],w.points.at(-1)]).filter(p=>p[2]>6);
  const supportSites=[];
  for(const s of segments){
    const {a,b,len,dx,dz,way}=s,w=way.width/2,steps=way.kind==='stairs',deep=steps?.33:1.12;
    const point=(u,side,offset=0)=>{
      const t=u/len, nx=s.n0[0]*(1-t)+s.n1[0]*t,nz=s.n0[1]*(1-t)+s.n1[1]*t;
      return [a[0]+dx*u+nx*side,a[2]+(b[2]-a[2])*t+offset,a[1]+dz*u+nz*side];
    };
    const sections=steps?Math.max(1,Math.ceil(Math.abs(a[2]-b[2])/.155)):Math.ceil(len/1.65);
    // 两道闭合箱梁和底面的收分在桥下视角同样可见。
    for(let i=0;i<sections;i++){
      const l=len*i/sections,r=len*(i+1)/sections;
      const topA=point(l,-w),topB=point(l,w),topC=point(r,w),topD=point(r,-w);
      if(steps){
        const oldY=topC[1];topC[1]=topD[1]=topA[1];
        solid.quad(topD,topC,[topC[0],oldY,topC[2]],[topD[0],oldY,topD[2]],'#9a9c99');
      }
      if(steps)solid.quad(topA,topB,topC,topD,'#b4b4ae');
      else{
        const deck=way.kind==='ring'?ringDeck:otherDeck;
        const shift=(s.along+l)/1.01,span=(r-l)/1.01;
        deck.vertex(topA,'#ffffff',0,shift);deck.vertex(topB,'#ffffff',2*w/1.01,shift);deck.vertex(topC,'#ffffff',2*w/1.01,shift+span);
        deck.vertex(topA,'#ffffff',0,shift);deck.vertex(topC,'#ffffff',2*w/1.01,shift+span);deck.vertex(topD,'#ffffff',0,shift+span);
      }
      for(const side of [-1,1]){
        const edge=side*w,inner=side*(w-.64);
        solid.quad(point(l,edge),point(r,edge),point(r,edge,-.28),point(l,edge,-.28),'#e5e3d9');
        solid.quad(point(l,edge,-.28),point(r,edge,-.28),point(r,inner,-deep),point(l,inner,-deep),'#aeb9bd');
      }
      solid.quad(point(l,-w+.64,-deep),point(l,w-.64,-deep),point(r,w-.64,-deep),point(r,-w+.64,-deep),'#b6c3c7');
    }
    if(way.canopy){
      for(const side of [-1,1]){
        const edge=side*(w+.02),u=s.along/6,v=(s.along+len)/6;
        const A=point(0,edge,-.35),B=point(len,edge,-.35),C=point(len,edge,1.14),D=point(0,edge,1.14);
        for(const [p,x,y] of [[A,u,0],[B,v,0],[C,v,1],[A,u,0],[C,v,1],[D,u,1]])fascia.vertex(p,'#ffffff',x,y);
      }
      const bays=Math.max(1,Math.round(len/5.2));
      for(let i=0;i<bays;i++){
        const l=i*len/bays,r=(i+1)*len/bays;
        for(const side of [-1,1]){
          const edge=side*(w-.13),inner=side*.16;
          glazing.quad(point(l,edge,2.98),point(l,inner,3.58),point(r,inner,3.58),point(r,edge,2.98),'#bccfc8');
          beam(metal,point(l,edge),point(l,edge,3.0),.052,'#9ba9a8',6);
          beam(metal,point(l,edge,2.98),point(l,inner,3.58),.055,'#839696',6);
          beam(metal,point(l,edge,2.98),point(r,edge,2.98),.055,'#97a5a1',6);
        }
      }
    }
    const railBays=Math.max(1,Math.round(len/2.15));
    for(let i=0;i<railBays;i++){
      const l=i*len/railBays,r=(i+1)*len/railBays;
      for(const k of [-1,1]){
        const edge=k*(w-.12),mid=point((l+r)/2,edge);
        if(!steps && junctions.some(p=>Math.hypot(p[0]-mid[0],p[1]-mid[2])<4.9))continue;
        beam(metal,point(l,edge),point(l,edge,1.18),.047,'#b4bcb9',6);
        for(const h of [.28,.49,.70,.91,1.18])beam(metal,point(l,edge,h),point(r,edge,h),h>1?.073:.022,h>1?'#9f785a':'#c5ced0',5);
      }
    }
    if(!steps){
      for(let u=(27-s.along%27)%27;u<len;u+=27){
        if(a[2]<3.5)continue;
        const p=point(u,0),foot=[p[0],.15,p[2]];
        if(supportSites.some(q=>Math.hypot(q[0]-p[0],q[2]-p[2])<6))continue;
        supportSites.push(p);beam(solid,foot,point(u,0,-2.6),.72,'#c4c4bd',16,.8);
        for(const k of [-1,1])beam(solid,point(u,0,-3.25),point(u,k*w*.64,-.94),.52,'#c9c9c3',10,.65);
      }
    }
  }
  fascia.finish(scene,centuryFasciaMaterial(),'世纪大道 · 连廊护壁实拍');
  glazing.finish(scene,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.36,roughness:.24,metalness:.16,depthWrite:false}),'世纪大道 · 连廊玻璃雨棚');
  otherDeck.finish(scene,bridgeFloorMaterial(false),'人行桥 · 石面铺装');
  ringDeck.finish(scene,bridgeFloorMaterial(),'明珠环 · 桥面实拍铺装');
  const concrete=solid.finish(scene,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.73}),'明珠环桥面、楼梯与箱梁');
  const rails=metal.finish(scene,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.32}),'明珠环两侧栏杆');
  for(const m of [concrete,rails])if(m){m.receiveShadow=true;m.castShadow=true;}
}
