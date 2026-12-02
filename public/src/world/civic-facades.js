import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam} from './geometry.js';

const folder=new URL('../../data/city-models/',import.meta.url);
const textures=new Map();
function imageTexture(name,repeat=false) {
  if(!textures.has(name)) {
    const texture=new THREE.TextureLoader().load(new URL(name,folder).href);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=8;
    if(repeat) {
      texture.flipY=false; // The source meshes retain the original FlightGear glTF UV coordinates.
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    }
    textures.set(name,texture);
  }
  return textures.get(name);
}

const skins=new Map([
  ['shanghai-ifc.png',{image:'ifc-curtain-wall.webp',mask:'uv.x < .596 || (uv.y > .14 && uv.y < .55)',metal:.40,rough:.28}],
  ['shanghai-bank-of-china-tower.png',{image:'boc-curtain-wall.webp',mask:'uv.y > .055',metal:.20,rough:.39,
    sample:`float axis=abs(dot(civicPosition.xz-vec2(91.27,2.58),vec2(.937,-.35)));
      float stoneEdge=84.+56.*min(1.,axis/27.);
      if(civicPosition.y<stoneEdge)
        atlasUv=vec2(faceX/38.,.532+.381*fract(-civicPosition.y/77.));
      else if(uv.y>.528 && civicPosition.y<159.)
        atlasUv=vec2(faceX/66.,.08+.413*fract(-civicPosition.y/97.));`}],
  ['shanghai-pudong-customs-building.png',{image:'customs-stone-windows.webp',mask:'uv.x < .475 || (uv.x < .81 && uv.y > .15) || uv.y > .52',metal:.09,rough:.52,
    sample:`if(uv.x<.485) atlasUv=vec2(.004+.478*fract(faceX/17.6),-civicPosition.y/96.);
      else if(uv.x<.834) atlasUv=vec2(.497+.321*fract(faceX/14.5),-civicPosition.y/87.);
      else atlasUv=vec2(.841+.15*fract(faceX/7.5),-civicPosition.y/53.);`}]
]);

export function installPhotographicEnvelope(material){
  const source=skins.get(material.name);
  if(!source || !material.map)return false;
  const atlas=imageTexture(source.image,true);
  material.map.anisotropy=8;
  material.metalness=source.metal;material.roughness=source.rough;material.envMapIntensity=.86;
  material.customProgramCacheKey=()=>source.image;
  material.onBeforeCompile=shader=>{
    shader.uniforms.civicAtlas={value:atlas};
    const vary='varying float facadeSide; varying vec3 civicPosition; varying vec2 facadeTangent;';
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+vary);
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfacadeSide=1.-smoothstep(.55,.92,abs(normal.y));civicPosition=position;facadeTangent=vec2(normal.z,-normal.x);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D civicAtlas; '+vary);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 uv=fract(vMapUv);
      float activeRegion=(${source.mask}) ? facadeSide : 0.;
      vec2 atlasUv=vMapUv;
      float faceX=dot(civicPosition.xz,facadeTangent/max(length(facadeTangent),.001));
      ${source.sample||''}
      vec3 photo=texture2D(civicAtlas,atlasUv).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,photo,activeRegion);`);
  };
  return true;
}

function arcPoint(x,z,r,a,y){return [x+r*Math.sin(a),y,z+r*Math.cos(a)];}
function courtLandscape(x,z,scene,stone,obstacles){
  const ground=new THREE.Mesh(new THREE.CircleGeometry(17.45,72),new THREE.MeshStandardMaterial({color:'#afaeaa',roughness:.81}));
  ground.rotation.x=-Math.PI/2;ground.position.set(x,.166,z);ground.name='国金前庭 · 底层灰石铺地';
  ground.material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 pavingPoint;');
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npavingPoint=position.xy;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 pavingPoint;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 tile=pavingPoint/vec2(1.18,.58);tile.x+=mod(floor(tile.y),2.)*.5;
      vec2 edge=abs(fract(tile+.5)-.5)/max(fwidth(tile),vec2(.0001));
      float seam=1.-smoothstep(.08,.65,min(edge.x,edge.y));
      float tone=fract(sin(dot(floor(tile),vec2(12.9898,78.233)))*43758.54);
      diffuseColor.rgb*=.90+.11*tone-.095*seam;`);
  };
  scene.add(ground);
  const leaves=new GeometryBatch();
  const rad=Math.PI/180, ringRadius=10.85;
  for(let pair=0;pair<5;pair++){
    const bearing=(.61+pair*2*Math.PI/5), tangent=[Math.cos(bearing),-Math.sin(bearing)];
    const center=arcPoint(x,z,ringRadius,bearing,0);
    const pt=(s,d,h)=>[center[0]+s*tangent[0]-d*tangent[1],h,center[2]+s*tangent[1]+d*tangent[0]];
    const outline=[];
    for(const sign of [-1,1]){
      for(let i=0;i<=12;i++){
        const a=(sign===1?-.5:.5)*Math.PI+i*Math.PI/12;
        outline.push(pt(sign*2.12+1.04*Math.cos(a),1.04*Math.sin(a),.20));
      }
    }
    const inner=outline.map(p=>[center[0]+(p[0]-center[0])*.86,.48,center[2]+(p[2]-center[2])*.57]);
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length,a=outline[i],b=outline[j],ah=[a[0],.52,a[2]],bh=[b[0],.52,b[2]];
      stone.quad(a,b,bh,ah,'#819087');stone.quad(ah,bh,inner[j],inner[i],'#a38968');
      stone.triangle([center[0],.46,center[2]],inner[j],inner[i],'#514e3e');
    }
    obstacles.push({source:'ifc-forecourt',height:.52,footprint:outline.map(p=>[p[0],p[2]])});
    for(const side of [-1,1]){
      const tree=pt(2.12*side,0,.43), h=6.0+.32*Math.sin(pair*7+side);
      const stem=[tree[0],h-2.3,tree[2]];
      beam(stone,tree,stem,.155,'#685e50',9,.095);
      for(let k=0;k<4;k++){
        const a=(k*90+19*pair+13*side)*rad;
        beam(stone,stem,[tree[0]+Math.sin(a)*1.05,h-.53,tree[2]+Math.cos(a)*1.05],.094,'#645d4d',6,.035);
      }
      for(let k=0;k<3;k++){
        const a=k*Math.PI/3+pair*.32+side*.21;
        const half=2.52,fx=Math.cos(a)*half,fz=Math.sin(a)*half;
        const y=h-1.46;
        leaves.quad([tree[0]-fx,y,tree[2]-fz],[tree[0]+fx,y,tree[2]+fz],
          [tree[0]+fx,y+3.65,tree[2]+fz],[tree[0]-fx,y+3.65,tree[2]-fz],'#ffffff');
      }
    }
  }
  leaves.finish(scene,new THREE.MeshBasicMaterial({map:imageTexture('pudong-ilex.webp'),alphaTest:.43,
    side:THREE.DoubleSide,color:'#e3e9d9'}),'国金前庭 · 十株铁冬青');
}

function cylinderEntrance(world,scene,stone){
  const site=world.pois.find(p=>p.id==='w255624910');if(!site)return;
  const [x,z]=site.position;
  const glass=new GeometryBatch();
  const obstacles=(world.landmarkObstacles??[]).filter(item=>item.source!=='ifc-forecourt');
  world.landmarkObstacles=obstacles;
  courtLandscape(x,z,scene,stone,obstacles);
  const v=(r,a,h)=>arcPoint(x,z,r,a,h);
  const base=.22,radius=5,roof=13.22,segments=72;
  for(let i=0;i<segments;i++){
    const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
    beam(stone,v(5.04,a,.2),v(5.04,b,.2),.048,'#a7aaa5',4);
    const f=v(radius,a,base),g=v(radius,b,base),q=v(radius,b,roof),p=v(radius,a,roof);
    // Leave the plaza-facing entry through the shell open under the transom.
    const door=i>=39&&i<45;
    glass.quad(door?v(radius,a,2.8):f,door?v(radius,b,2.8):g,q,p,'#d3ebe3');
    if(!door)obstacles.push({source:'ifc-forecourt',height:roof,footprint:[v(4.94,a,0),v(5.03,a,0),v(5.03,b,0),v(4.94,b,0)].map(t=>[t[0],t[2]])});
    glass.triangle([x,roof,z],p,q,'#d8ebe6');
    beam(stone,v(radius,a,roof),v(radius,b,roof),.057,'#c4d0ca',6);
    if(i%6===0) {
      beam(stone,v(radius,a,base),v(radius,a,roof),.022,'#b0c3bd',5);
      glass.quad(v(4.68,a,.3),v(radius,a,.3),v(radius,a,roof-.08),v(4.68,a,roof-.08),'#9cb7af');
      beam(stone,v(.8,a,roof-.08),v(radius,a,roof-.08),.023,'#afc2bb',5);
    }
  }
  const sky=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,envMapIntensity:.96,
    transparent:true,opacity:.23,roughness:.10,metalness:.32,depthWrite:false});
  const shell=glass.finish(scene,sky,'Apple 浦东 · 十二片弯曲结构玻璃');
  shell.renderOrder=2;

  // Make the descent visible inside the cylinder without modifying the city-wide street level.
  const well=new THREE.Mesh(new THREE.CircleGeometry(4.94,72),new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{center:{value:new THREE.Vector2(x,z)}},
    vertexShader:`varying vec3 surfacePoint;
      void main(){vec4 w=modelMatrix*vec4(position,1.);surfacePoint=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform vec2 center;varying vec3 surfacePoint;
      void main(){vec3 ray=normalize(surfacePoint-cameraPosition);vec2 p=surfacePoint.xz-center;
        vec3 col=vec3(.085,.13,.145);
        if(ray.y<-.01){
          for(int n=0;n<24;n++){float k=float(n);float depth=(k+.6)*.16;
            vec2 q=p+ray.xz*depth/max(-ray.y,.01);float radius=length(q);
            float angle=mod(atan(q.y,q.x)-.38+6.28318,6.28318);
            if(radius>1.12 && radius<4.18 && angle>=k*.226 && angle<(k+1.)*.226){
              float edge=clamp((angle-k*.226)*radius*12.,0.,1.);
              col=mix(vec3(.51,.61,.60),mix(vec3(.18,.28,.29),vec3(.27,.35,.35),k/24.),edge);break;}
          }
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  well.rotation.x=-Math.PI/2;well.position.set(x,.203,z);well.name='Apple 浦东 · 地下玻璃旋梯';scene.add(well);

  const emblem=new THREE.Mesh(new THREE.PlaneGeometry(2.68,2.90),new THREE.MeshBasicMaterial({
    map:imageTexture('pudong-glass-emblem.webp'),side:THREE.DoubleSide,alphaTest:.35,color:'#fcfaf4'}));
  emblem.position.set(x,9.05,z);emblem.rotation.y=Math.atan2(-.57,-.82);
  emblem.name='Apple 浦东 · 悬挂标志';scene.add(emblem);
  for(const offset of [-.62,.62]){
    const a=emblem.rotation.y;const xx=x+offset*Math.cos(a),zz=z-offset*Math.sin(a);
    beam(stone,[xx,10.2,zz],[xx,roof,zz],.015,'#adbbb7',4);
  }
}

function arcade(scene,world,stone){
  const mall=world.buildings.find(b=>b.id==='w526005642');if(!mall)return;
  // The concave OSM frontage runs between the two tower bases. Other sides retain their own facades.
  const south=[-107.94,186.69], north=[-48.75,163.62];
  const nearest=([x,z])=>mall.footprint.reduce((best,v,i,a)=>Math.hypot(v[0]-x,v[1]-z)<Math.hypot(a[best][0]-x,a[best][1]-z)?i:best,0);
  const first=nearest(south), last=nearest(north);const ring=mall.footprint;
  const walk=dir=>{
    const out=[ring[first]];let k=first;
    while(k!==last && out.length<=ring.length){k=(k+dir+ring.length)%ring.length;out.push(ring[k]);}
    return out;
  };
  const forward=walk(1),reverse=walk(-1);const path=forward.length<reverse.length?forward:reverse;
  if(path.length<3 || path.length>12)return;
  const area=new GeometryBatch(),lower=new GeometryBatch(),lip=new GeometryBatch();
  const len=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const span=path.reduce((sum,p,i)=>i?sum+len(p,path[i-1]):sum,0);let along=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],width=len(a,b),dx=(b[0]-a[0])/width,dz=(b[1]-a[1])/width;
    const loc=(s,y,off)=>[a[0]+dx*s+dz*off,y,a[1]+dz*s-dx*off];
    const low=3.2,high=mall.height-.28;
    const left=1-along/span,right=1-(along+width)/span;
    for(const [s,y,u,v] of [[0,low,left,0],[width,low,right,0],[width,high,right,1],[0,low,left,0],[width,high,right,1],[0,high,left,1]]){
      area.vertex(loc(s,y,.53),'#ffffff',u,v);
    }
    lower.quad(loc(0,.16,.33),loc(width,.16,.33),loc(width,low,.33),loc(0,low,.33),'#869a96');
    const columns=Math.max(1,Math.round(width/4.2));
    for(let k=0;k<columns;k++){
      const pos=k*width/columns;
      beam(stone,loc(pos,.15,.48),loc(pos,low,.48),.11,'#c4c9c5',8);
    }
    const beamCount=Math.max(1,Math.round(width/4.8));
    for(let k=0;k<beamCount;k++){
      const s=k*width/beamCount;
      beam(stone,loc(s,low+.3,.64),loc(s+width/beamCount*.5,low+4.6,.64),.115,'#c7cac2',6);
      beam(stone,loc(s+width/beamCount*.5,low+4.6,.64),loc(s+width/beamCount,low+.3,.64),.115,'#c7cac2',6);
    }
    lip.quad(loc(0,high,.48),loc(width,high,.48),loc(width,high,1.25),loc(0,high,1.25),'#c3c6c1');
    along+=width;
  }
  const face=new THREE.MeshStandardMaterial({map:imageTexture('ifc-arcade-front.webp'),side:THREE.DoubleSide,roughness:.64,metalness:.14});
  area.finish(scene,face,'国金中心 · 两塔之间的弧形玻璃门厅');
  lower.finish(scene,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,metalness:.38,roughness:.28}),'国金中心 · 门厅下部橱窗');
  lip.finish(scene,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,metalness:.25,roughness:.5}),'国金中心 · 门厅檐口');
}

export function buildIfcForecourt(world,scene,stone){
  cylinderEntrance(world,scene,stone);
  arcade(scene,world,stone);
}
