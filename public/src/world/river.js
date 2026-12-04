import * as T from '../../vendor/three.module.js';
import {shoreMask} from './aerial-ground.js';
import {createRiverWater} from './river-water.js';
import {createFerry} from './river-ferry.js';
import {GeometryBatch,box,beam,polygon,inside} from './geometry.js';
import {buildBund} from './bund.js';
import {makePhotoBank} from './bund-photo.js';

const level=-2.4;
const bothSides={side:T.DoubleSide,vertexColors:true};
function waterGeometry(groups){
  const positions=[];
  for(const [shell,...holes] of groups){
    const rings=[shell,...holes].map(r=>r.map(([x,z])=>new T.Vector2(x,-z)));
    const triangles=T.ShapeUtils.triangulateShape(rings[0],rings.slice(1)),vertices=rings.flat();
    for(const tri of triangles)for(const index of tri)positions.push(vertices[index].x,vertices[index].y,0);
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();return geometry;
}
function shoreGround(scene,data){
  const land=new GeometryBatch(),extent=13500;
  const outside=[[-extent,-extent],[extent,-extent],[extent,extent],[-extent,extent]];
  const waterBodies=[...data.river,...data.pools];
  polygon(land,outside,waterBodies.map(g=>g[0]),-.14,'#b5baa4');
  for(const [, ...holes] of waterBodies)for(const island of holes)polygon(land,island,[],0,'#adba99');
  for(const [ring,...holes] of data.parks)polygon(land,ring,holes,.012,'#879b77');
  for(const road of data.roads){for(let i=1;i<road.points.length;i++){
    const p=road.points[i-1],q=road.points[i],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);if(!len)continue;
    const ox=-dz/len*road.width*.5,oz=dx/len*road.width*.5;
    land.quad([p[0]+ox,.03,p[1]+oz],[q[0]+ox,.03,q[1]+oz],[q[0]-ox,.03,q[1]-oz],[p[0]-ox,.03,p[1]-oz],'#737b78');
  }}
  land.finish(scene,new T.MeshLambertMaterial(bothSides),'陆域、浦西公园与街道');
  if(data.pools.length){const pool=new T.Mesh(waterGeometry(data.pools),new T.MeshPhongMaterial({color:'#699699',shininess:35,side:T.DoubleSide}));pool.rotation.x=-Math.PI/2;pool.position.y=-.10;scene.add(pool);}
}
function quay(scene,data){
  const bank=new GeometryBatch(),rails=new GeometryBatch(),deck=new GeometryBatch(),furniture=new GeometryBatch();
  const dockFaces=new GeometryBatch(),awning=new GeometryBatch();
  const surface=new T.TextureLoader().load(new URL('../../vendor/textures/ground-surfaces.jpg',import.meta.url).href);
  surface.wrapS=surface.wrapT=T.RepeatWrapping;surface.anisotropy=8;
  let lengthSoFar=0;
  for(const [p,q] of data.headlands){
    const dx=q[0]-p[0],dz=q[1]-p[1],length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
    const mid=[(p[0]+q[0])/2,(p[1]+q[1])/2];
    const leftIntoWater=data.river.some(([outer,...holes])=>inside(mid[0]-uz*.25,mid[1]+ux*.25,outer)&&!holes.some(h=>inside(mid[0]-uz*.25,mid[1]+ux*.25,h)));
    const nx=leftIntoWater?uz:-uz,nz=leftIntoWater?-ux:ux;
    const point=(t,v,h)=>[p[0]+ux*t+nx*v,h,p[1]+uz*t+nz*v];
    bank.quad(point(0,0,-3.5),point(length,0,-3.5),point(length,0,.18),point(0,0,.18),'#797a6c',length/4,1);
    const wetHeight=t=>level+.36+.085*Math.sin((p[0]+ux*t)*.21+(p[1]+uz*t)*.19);
    bank.quad(point(0,-.04,level-.10),point(length,-.04,level-.10),point(length,-.04,wetHeight(length)),point(0,-.04,wetHeight(0)),'#515a4b');
    bank.quad(point(0,-.045,wetHeight(0)),point(length,-.045,wetHeight(length)),point(length,-.045,wetHeight(length)+.36),point(0,-.045,wetHeight(0)+.36),'#696b58');
    // 人行铺装与护栏集中在滨江公共岸段，码头区保留其实际栈桥和开放装卸口。
    const visitorBank=mid[0]>-740&&mid[0]<-530&&mid[1]>-460&&mid[1]<400;
    const bundSide=mid[0]<-830&&mid[0]>-1370&&mid[1]>-412&&mid[1]<840;
    if(!(visitorBank||bundSide))continue;
    if(data.piers.some(pier=>pier.points.some(([x,z])=>Math.hypot(x-mid[0],z-mid[1])<11)))continue;
    const width=visitorBank?5.0:8.5;
    deck.quad(point(0,0,.16),point(length,0,.16),point(length,width,.16),point(0,width,.16),'#c3b6a1',length/2.4,width/2.4);
    bank.quad(point(0,-.05,.22),point(length,-.05,.22),point(length,.42,.22),point(0,.42,.22),'#c7c6b9');
    const bays=Math.ceil(length/2.6);
    for(let i=0;i<bays;i++){
      const u=length*i/bays;
      beam(rails,point(u,.30,.17),point(u,.30,1.21),.043,'#b2b5ac',5);
      if(i%2===0)bank.quad(point(u,-.028,-2.4),point(u+.045,-.028,-2.4),point(u+.045,-.028,.14),point(u,-.028,.14),'#626b62');
    }
    for(const h of [.50,.77,1.19])beam(rails,point(0,.30,h),point(length,.30,h),h>1?.066:.026,h>1?'#9b8a70':'#b4b7af',7);
    const previous=lengthSoFar;lengthSoFar+=length;
    for(let station=Math.ceil((previous+.001)/34)*34;station<lengthSoFar;station+=34){
      const t=station-previous,at=point(t,width-.45,0);
      // 灯具在内侧；步行方向与码头栈桥不会被灯杆挡住。
      beam(furniture,[at[0],.12,at[2]],[at[0],4.2,at[2]],.085,'#525f63',8,.06);
      const tip=[at[0]-nx*.7,4.35,at[2]-nz*.7];beam(furniture,[at[0],4.05,at[2]],tip,.05,'#616c6d',6);
      box(furniture,tip[0],4.28,tip[2],.42,.10,.23,'#a3aa9f');
      if(station%68===0){const spot=point(t+1.7,width-.88,.22);furniture.origin(spot[0],spot[2],Math.atan2(-uz,ux));box(furniture,-.5,.16,0,.15,.30,.45,'#585f59');box(furniture,.5,.16,0,.15,.30,.45,'#585f59');for(let j=0;j<4;j++)box(furniture,0,.46,-.2+j*.13,1.76,.065,.10,'#927b60');furniture.origin(0,0);}
    }
  }
  for(const pier of data.piers){const ring=pier.points;if(ring.length>3&&ring[0][0]===ring.at(-1)[0]&&ring[0][1]===ring.at(-1)[1]){
      const pontoon=pier.id==='165246084'||pier.id==='160033700';
      const floor=pontoon?level+1.15:-.15;
      polygon(bank,ring,[],floor,pontoon?'#858379':'#a1a197');
      for(let i=1;i<ring.length;i++){
        const a=ring[i-1],b=ring[i],span=Math.hypot(b[0]-a[0],b[1]-a[1]);
        (pontoon?dockFaces:bank).quad([a[0],level-.12,a[1]],[b[0],level-.12,b[1]],[b[0],floor,b[1]],[a[0],floor,a[1]],pontoon?'#ffffff':'#858a7f',span/5.1,1);
      }
    }else for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);bank.origin((a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(dx,dz));box(bank,0,-.6,0,2.4,.5,len,'#a2a398');bank.origin(0,0);}
  }
  // Dongchang Road floating berth and its two mapped landside boarding gangways.
  // The curved blue cover reproduces the shape in WQL's 2017 terminal photograph.
  for(const [id,outer,inner,covered] of [['165246081',[64.87,942.48],[74.3,932.0],true],['165246085',[86.24,963.17],[96.12,953.22],false]]){
    if(!data.piers.some(p=>p.id===id))continue;
    const dx=inner[0]-outer[0],dz=inner[1]-outer[1],length=Math.hypot(dx,dz),nx=dz/length,nz=-dx/length;
    const point=(t,side,h=0)=>[outer[0]+dx*t+nx*side,level+1.16+(1.16)*t+h,outer[1]+dz*t+nz*side];
    bank.quad(point(0,-2),point(0,2),point(1,2),point(1,-2),'#7d8179');
    for(const side of [-2,2]){
      for(const h of [.49,.96])beam(rails,point(0,side,h),point(1,side,h),.045,'#a9aba0',6);
      for(let i=0;i<=5;i++)beam(rails,point(i/5,side),point(i/5,side,covered?2.45:.96),.05,'#a3a79b',6);
    }
    if(covered)for(let i=0;i<16;i++){
      const a=Math.PI*i/16,b=Math.PI*(i+1)/16;
      const edge=(t,r)=>point(t,2.15*Math.cos(r),2.42+.77*Math.sin(r));
      awning.quad(edge(0,a),edge(0,b),edge(1,b),edge(1,a),'#486c8e');
    }
  }
  const fenders=new T.TextureLoader().load(new URL('../../data/river-water/pontoon-fenders.webp',import.meta.url).href);
  fenders.colorSpace=T.SRGBColorSpace;fenders.wrapS=T.RepeatWrapping;fenders.anisotropy=8;
  dockFaces.finish(scene,new T.MeshLambertMaterial({map:fenders,side:T.DoubleSide}),'轮渡趸船水线与实拍系泊护舷');
  awning.finish(scene,new T.MeshPhongMaterial({...bothSides,shininess:18}),'东昌路渡口登船雨棚');
  bank.finish(scene,new T.MeshLambertMaterial(bothSides),'实测江岸、防汛墙与码头');
  rails.finish(scene,new T.MeshPhongMaterial({...bothSides,shininess:35}),'滨江栏杆');
  furniture.finish(scene,new T.MeshLambertMaterial(bothSides),'滨江步道设施');
  const paving=new T.MeshLambertMaterial(bothSides);paving.onBeforeCompile=shader=>{
    shader.uniforms.pavingDetail={value:surface};shader.fragmentShader='uniform sampler2D pavingDetail;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=.54+.83*texture2D(pavingDetail,vMapUv).g;');
    shader.vertexShader='varying vec2 shoreUv;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n shoreUv=uv;');
    shader.fragmentShader='varying vec2 shoreUv;\n'+shader.fragmentShader.replace('pavingDetail,vMapUv','pavingDetail,shoreUv');
  };
  deck.finish(scene,paving,'临江步道铺装');
}
function ferry(scene,path,index,knots){
  const group=createFerry();
  scene.add(group);
  const curve=new T.CurvePath();for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i];curve.add(new T.LineCurve3(new T.Vector3(a[0],0,a[1]),new T.Vector3(b[0],0,b[1])));}
  const len=curve.getLength();let traveled=len*(index?.52:.37);
  return dt=>{traveled=(traveled+dt*3.7)%(2*len);const reverse=traveled>len,t=reverse?2-traveled/len:traveled/len;
    // 避开岸边的泊位端点和陆上登船线，船只在水上航段展示。
    const u=.075+t*.85,p=curve.getPointAt(u),dir=curve.getTangentAt(u);
    group.position.set(p.x,level+.10,p.z);group.rotation.y=Math.atan2(dir.x,dir.z)+(reverse?Math.PI:0);
    for(let i=0;i<5;i++){
      const past=T.MathUtils.clamp(u+(reverse?1:-1)*(14.3+i*24)/len,.075,.925);
      const sample=curve.getPointAt(past);knots[index*5+i].set(sample.x,sample.z);
    }
  };
}
export async function buildRiver(scene,world){
  const response=await fetch(new URL('../../data/riverfront.json',import.meta.url));if(!response.ok)throw Error('黄浦江沿岸数据未能加载');
  const data=await response.json();shoreGround(scene,data);buildBund(scene,data);quay(scene,data);
  const {water,knots}=await createRiverWater(waterGeometry(data.river));
  water.position.y=level;scene.add(water);
  const boats=data.ferries.slice(0,2).map((p,i)=>ferry(scene,p.points,i,knots));
  boats.forEach(step=>step(0));
  const photoBank=makePhotoBank(scene);
  const shore=shoreMask(data.river);world.riverShore=shore;
  return {shore,rings:data.river,visible:()=>water.parent?.visible,update(dt,camera){water.material.uniforms.time.value+=dt;for(const step of boats)step(dt);if(camera)photoBank(camera);}};
}
