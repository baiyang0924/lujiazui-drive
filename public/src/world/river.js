import * as T from '../../vendor/three.module.js';
import {Water} from '../../vendor/three-Water.js';
import {GeometryBatch,box,beam,polygon,inside} from './geometry.js';
import {buildBund} from './bund.js';
import {makePhotoBank} from './bund-photo.js';

const level=-2.4;
const bothSides={side:T.DoubleSide,vertexColors:true};
function normalMap(){
  // 周期波群可平铺而无接缝。高频毛细波与低频风浪在上游 Water 的四个采样尺度中叠加。
  const n=256,buffer=new Uint8Array(n*n*4);let s=314159;
  function rand(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;}
  const waves=Array.from({length:28},(_,i)=>{
    const k=Math.ceil(2+i*.37),angle=-.64+(rand()-.5)*2;
    return {a:Math.round(Math.cos(angle)*k),b:Math.round(Math.sin(angle)*k),p:rand()*Math.PI*2,v:.10+rand()*.12};
  });
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let dx=0,dy=0;for(const q of waves){const slope=Math.cos((q.a*x+q.b*y)*Math.PI*2/n+q.p)*q.v;
      const mag=Math.hypot(q.a,q.b)||1;dx+=q.a*slope/mag;dy+=q.b*slope/mag;}
    const h=Math.hypot(dx,dy,1),i=(y*n+x)*4;
    buffer[i]=Math.round(127.5*(1+dx/h));buffer[i+1]=Math.round(127.5*(1+dy/h));buffer[i+2]=Math.round(127.5*(1+1/h));buffer[i+3]=255;
  }
  const tex=new T.DataTexture(buffer,n,n);tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.anisotropy=8;tex.needsUpdate=true;return tex;
}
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
    bank.quad(point(0,-.04,level),point(length,-.04,level),point(length,-.04,level+.51),point(0,-.04,level+.51),'#666b58');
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
      polygon(bank,ring,[],-.15,'#a1a197');for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i];bank.quad([a[0],level,a[1]],[b[0],level,b[1]],[b[0],-.15,b[1]],[a[0],-.15,a[1]],'#858a7f');}
    }else for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);bank.origin((a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(dx,dz));box(bank,0,-.6,0,2.4,.5,len,'#a2a398');bank.origin(0,0);}
  }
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
function ferry(scene,path,index){
  const group=new T.Group(),body=new GeometryBatch();group.name='沿映射航线往返的示意渡船';
  const shape=[[-3.3,-15],[3.3,-15],[4.5,-10],[4.5,9],[3.7,13],[1,16.1],[-1,16.1],[-3.7,13],[-4.5,9],[-4.5,-10]];
  for(let i=0;i<shape.length;i++){
    const p=shape[i],q=shape[(i+1)%shape.length];
    body.quad([p[0]*.84,-.55,p[1]*.96],[q[0]*.84,-.55,q[1]*.96],[q[0],1.08,q[1]],[p[0],1.08,p[1]],'#374b55');
    body.quad([p[0],1.08,p[1]],[q[0],1.08,q[1]],[q[0],1.50,q[1]],[p[0],1.50,p[1]],'#d4c6a4');
  }
  polygon(body,shape,[],1.5,'#bbc0b3');
  for(const [y,d,w,h] of [[1.5,22,7.4,2.6],[4.1,15,6.1,2.1]]){
    box(body,0,y,-1,w,h,d,'#dedfd5');box(body,0,y+h,-1,w+.54,.16,d+.48,'#748c89');
    for(let i=-Math.floor(d/3);i<=Math.floor(d/3);i++){
      const z=i*1.34-1;if(Math.abs(z+1)>d*.5-1)continue;
      for(const side of [-1,1])box(body,side*(w/2+.012),y+.73,z,.033,1.14,1.05,'#4c646a');
    }
    box(body,0,y+.82,d/2-.98,w*.82,.93,.05,'#526b73');
  }
  beam(body,[0,6.2,1],[0,8.6,1],.105,'#8c938b');box(body,0,6.35,-4,1.6,.58,1.9,'#91a9a9');
  body.finish(group,new T.MeshPhongMaterial({...bothSides,shininess:20}),'渡船船体与双层客舱');
  // 尾流采用透明渐消纹理，只在船后逐渐向两侧散开。
  const cv=document.createElement('canvas');cv.width=256;cv.height=256;const c=cv.getContext('2d');
  for(let i=0;i<2600;i++){const n=(Math.sin(i*34.73+1)*22819)%1,t=Math.abs((i*.618034)%1),branch=i%2?1:-1;const x=128+branch*(15+83*t)+n*(5+14*t);c.fillStyle='rgba(221,229,216,'+((1-t)*.36)+')';c.fillRect(x,t*256,2+4*t,1.4);}
  const map=new T.CanvasTexture(cv),foam=new T.Mesh(new T.PlaneGeometry(24,47),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide}));
  foam.rotation.x=-Math.PI/2;foam.position.set(0,.05,-35);group.add(foam);scene.add(group);
  const curve=new T.CurvePath();for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i];curve.add(new T.LineCurve3(new T.Vector3(a[0],0,a[1]),new T.Vector3(b[0],0,b[1])));}
  const len=curve.getLength();let traveled=len*(index?.52:.37);
  return dt=>{traveled=(traveled+dt*3.7)%(2*len);const reverse=traveled>len,t=reverse?2-traveled/len:traveled/len;
    // 避开岸边的泊位端点和陆上登船线，船只在水上航段展示。
    const u=.075+t*.85,p=curve.getPointAt(u),dir=curve.getTangentAt(u);
    group.position.set(p.x,level+.10,p.z);group.rotation.y=Math.atan2(dir.x,dir.z)+(reverse?Math.PI:0);};
}
export async function buildRiver(scene,world){
  const response=await fetch(new URL('../../data/riverfront.json',import.meta.url));if(!response.ok)throw Error('黄浦江沿岸数据未能加载');
  const data=await response.json();shoreGround(scene,data);buildBund(scene,data);quay(scene,data);
  const water=new Water(waterGeometry(data.river),{textureWidth:1024,textureHeight:1024,waterNormals:normalMap(),
    sunDirection:new T.Vector3(-.58,.70,-.41).normalize(),sunColor:0xffefd3,waterColor:0x839187,distortionScale:1.05,fog:true});
  water.name='黄浦江实时倒影';water.rotation.x=-Math.PI/2;water.position.y=level;
  water.material.uniforms.size.value=9;
  // 河水悬沙导致水体散射。低角度仍保留浦西楼体和天空的真实反射。
  water.material.fragmentShader=water.material.fragmentShader.replace('vec3 outgoingLight = albedo;',
    'float waveTint=clamp(dot(surfaceNormal,normalize(vec3(-.26,.70,-.48))),0.,1.);vec3 body=waterColor*(.58+.35*waveTint);vec3 outgoingLight=mix(body,albedo,.52)+vec3(.007,.006,.002);');
  scene.add(water);
  const boats=data.ferries.slice(0,2).map((p,i)=>ferry(scene,p.points,i));boats.forEach(step=>step(0));
  const photoBank=makePhotoBank(scene);
  return {update(dt,camera){water.material.uniforms.time.value+=dt*.27;for(const step of boats)step(dt);if(camera)photoBank(camera);}};
}
