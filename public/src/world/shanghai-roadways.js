import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam} from './geometry.js';

function hNormal(p,i){
  const a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)];
  const dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz)||1;
  return [-dz/d,dx/d];
}

export function buildElevatedRoadways(scene,site){
  const deck=new GeometryBatch(),edge=new GeometryBatch(),paint=new GeometryBatch(),supports=new GeometryBatch();
  const pieces=[];
  for(const road of site.roads)for(let i=1;i<road.p.length;i++){
    const a=road.p[i-1],b=road.p[i];pieces.push({a,b,road});
  }
  function lowerLane(x,z,y,current){
    return pieces.some(({a,b,road})=>{
      const r=road.width/2+1.1;
      if(road.id===current||Math.max(a[2],b[2])>y-2||x<Math.min(a[0],b[0])-r||x>Math.max(a[0],b[0])+r||z<Math.min(a[1],b[1])-r||z>Math.max(a[1],b[1])+r)return false;
      const dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(a[0]+dx*t-x,a[1]+dz*t-z)<r;
    });
  }
  for(const road of site.roads){
    const pts=road.p,w=road.width/2,normals=pts.map((_,i)=>hNormal(pts,i));
    let along=0;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(len<.05)continue;
      function point(d,offset,h=0){
        const t=d/len,n=normals[i-1],m=normals[i];
        return [a[0]+(b[0]-a[0])*t+offset*(n[0]+(m[0]-n[0])*t),a[2]+(b[2]-a[2])*t+h,
          a[1]+(b[1]-a[1])*t+offset*(n[1]+(m[1]-n[1])*t)];
      }
      const roadTop=[point(0,-w),point(0,w),point(len,w),point(len,-w)];
      for(const [j,u,v] of [[0,0,along],[1,2*w,along],[2,2*w,along+len],[0,0,along],[2,2*w,along+len],[3,0,along+len]])
        deck.vertex(roadTop[j],'#ffffff',u/4.04,v/4.04);
      const thickness=road.main?2.2:1.12;
      for(const s of [-1,1]){
        edge.quad(point(0,w*s),point(len,w*s),point(len,w*s,-thickness),point(0,w*s,-thickness),road.main?'#685a56':'#a69e8d');
        edge.quad(point(0,w*s,.88),point(len,w*s,.88),point(len,w*s),point(0,w*s),'#c5c0ae');
        edge.quad(point(0,w*s,.88),point(0,(w-.27)*s,.88),point(len,(w-.27)*s,.88),point(len,w*s,.88),'#d4d0bd');
        edge.quad(point(0,(w-.27)*s,.88),point(0,(w-.56)*s),point(len,(w-.56)*s),point(len,(w-.27)*s,.88),'#a9a59b');
      }
      edge.quad(point(0,-w,-thickness),point(0,w,-thickness),point(len,w,-thickness),point(len,-w,-thickness),'#8b877c');
      for(let stripe=0;stripe<=road.lanes;stripe++){
        const outer=stripe===0||stripe===road.lanes;
        const offset=(stripe/road.lanes-.5)*(road.width-1.5);
        for(let d=0;d<len-.001;){
          const phase=(along+d)%9,to=outer?len:Math.min(len,d+Math.max(.001,(phase<4?4:9)-phase));
          if(outer||phase<4)paint.quad(point(d,offset-.095,.045),point(d,offset+.095,.045),point(to,offset+.095,.045),point(to,offset-.095,.045),'#f0ead8');
          d=to;
        }
      }
      if(!road.main)for(let d=(43-(along+9)%43)%43;d<len;d+=43){
        const top=point(d,0,-1.25);
        if(top[1]<2||Math.hypot(top[0]-site.anchor.center[0],top[2]-site.anchor.center[1])<9)continue;
        const offset=[0,w+1.1,-w-1.1].find(s=>{const p=point(d,s);return !lowerLane(p[0],p[2],top[1],road.id);});
        if(offset===undefined)continue;
        const t=point(d,offset,-2.2);
        beam(supports,[t[0],0,t[2]],t,road.lanes>=3?1.15:.76,'#bab7a8',8);
        beam(supports,t,point(d,-w*.66,-1.1),.83,'#b2afa2',6);
        beam(supports,t,point(d,w*.66,-1.1),.83,'#b2afa2',6);
      }
      along+=len;
    }
  }
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const tex=new THREE.TextureLoader().load(new URL('../../data/road-surfaces/asphalt_04-Diffuse.webp',import.meta.url).href,()=>scene.userData.repaint?.());
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  deck.finish(scene,new THREE.MeshLambertMaterial({map:tex,side:THREE.DoubleSide}),'高架车道面');
  edge.finish(scene,mat,'箱梁与护栏');supports.finish(scene,mat,'高架桥墩');paint.finish(scene,mat,'桥面标线');
}
