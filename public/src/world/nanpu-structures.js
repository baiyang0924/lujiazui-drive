import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam,box} from './geometry.js';

const base=new URL('../../data/bridge-structures/',import.meta.url);
export const dragonCoordinates=[121.4646640,31.2263977];
const BASIN_WIDTH=13.6;
function imageTexture(file,color=true,repaint){
  const texture=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(new URL(file,base).href,repaint);
  if(color)texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=8;return texture;
}
function boxRing(x,y,z,depth,width,chamfer){
  const d=depth/2,w=width/2,c=Math.min(chamfer,d*.4,w*.4);
  return [[-d+c,-w],[d-c,-w],[d,-w+c],[d,w-c],[d-c,w],[-d+c,w],[-d,w-c],[-d,-w+c]].map(([a,b])=>[x+a,y,z+b]);
}
function pier(batch,x,side,deck){
  // 横桥向折线：墩脚向外展开到桥面，在上横梁处收回，顶段平行。
  const sections=[
    [0,12.1,8.7,4.9],[3,12.55,8.5,4.9],[deck-7.4,18.3,8.2,5.1],[deck-.5,18.5,8.0,5.15],
    [99,13.65,6.8,4.65],[107.25,13.6,6.8,4.65],[147.8,13.6,6.7,4.72],[150,13.6,6.85,4.82]
  ];
  const loops=sections.map(([h,d,w,b])=>boxRing(x,h,side*d,w,b,.30));
  for(let n=1;n<loops.length;n++)for(let i=0;i<8;i++){
    const j=(i+1)%8,l=loops[n-1],r=loops[n],w=Math.hypot(l[i][0]-l[j][0],l[i][2]-l[j][2]);
    batch.quad(l[i],l[j],r[j],r[i],i%2?'#cbd1cc':'#e4e4d5',w/3.3,(r[i][1]-l[i][1])/13.5,l[i][1]/13.5);
  }
  const cap=loops.at(-1);
  for(let i=1;i<cap.length-1;i++)batch.triangle(cap[0],cap[i],cap[i+1],'#b8bcb9');
}
function inscription(root,material,x,face){
  const w=18.1,h=5.8,bottom=99.92,xf=x+face*3.45;
  // 每个方向独立正面，避免从另一端行驶时看到反写题字。
  const side=-face;
  const points=[[xf,bottom,-side*w/2],[xf,bottom,side*w/2],[xf,bottom+h,side*w/2],[xf,bottom+h,-side*w/2]];
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,material);mesh.name='南浦大桥 · 实拍题字';root.add(mesh);
}
function cable(batch,hardware,from,to,radius=.145){
  const run=Math.hypot(from[0]-to[0],from[2]-to[2]),length=Math.hypot(run,from[1]-to[1]),n=Math.max(1,Math.ceil(run/42));
  function at(t){
    const sag=run*.0021*4*t*(1-t);
    return [from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t-sag,from[2]+(to[2]-from[2])*t];
  }
  for(let i=0;i<n;i++)beam(batch,at(i/n),at((i+1)/n),radius,'#8f9998',7);
  beam(hardware,at(0),at(1.05/length),radius*1.57,'#707874',8);
  beam(hardware,at(1-1.23/length),to,radius*1.65,'#879295',8);
  beam(hardware,at(1-1.65/length),at(1-1.22/length),radius*1.38,'#aeb6ae',7);
}
function deckEdge(site){
  const {center,axis,deck=49}=site.anchor;
  const project=p=>{const x=p[0]-center[0],z=p[1]-center[1];return [x*axis[0]+z*axis[1],-x*axis[1]+z*axis[0],p[2]];};
  const lines=[];
  for(const road of site.roads??[]){
    if(road.name!=='南浦大桥')continue;
    for(let i=1;i<road.p.length;i++){
      const a=project(road.p[i-1]),b=project(road.p[i]);
      if(Math.min(a[2],b[2])>deck-12&&Math.abs(a[1])<23&&Math.abs(b[1])<23&&Math.abs(a[0]-b[0])>.015)
        lines.push({a,b,half:road.width/2});
    }
  }
  return (x,side)=>{
    let best=null,score=Infinity;
    for(const {a,b,half} of lines){
      if(x<Math.min(a[0],b[0])||x>Math.max(a[0],b[0]))continue;
      const t=(x-a[0])/(b[0]-a[0]),d=a[1]+t*(b[1]-a[1]);
      if(side*d<=0||Math.abs(d-side*6.5)>score)continue;
      score=Math.abs(d-side*6.5);best=[x,a[2]+t*(b[2]-a[2]),d+side*half];
    }
    return best??[x,deck,side*13.45];
  };
}
function edgeGirders(batch,steel,edge,span){
  const extent=span/2+195,step=3.78;
  for(const side of [-1,1]){
    const at=(x,offset,h)=>{const p=edge(x,side);return [x,p[1]+h,p[2]+offset*side];};
    for(let x=-extent;x<extent;x+=step){
      const end=Math.min(extent,x+step);
      // 机动车护栏外的悬臂检修通道和红色外缘钢梁来自桥下实拍。
      batch.quad(at(x,-.04,.03),at(end,-.04,.03),at(end,1.34,.03),at(x,1.34,.03),'#b5b5a8');
      batch.quad(at(x,1.34,.03),at(end,1.34,.03),at(end,1.34,-.40),at(x,1.34,-.40),'#86776b');
      batch.quad(at(x,1.18,-.40),at(end,1.18,-.40),at(end,.94,-2.16),at(x,.94,-2.16),'#7e473e');
      batch.quad(at(x,1.18,-.40),at(x,.94,-2.16),at(x,-.07,-1.87),at(x,-.07,-.40),'#9b5c4a');
      beam(steel,at(x,1.17,0),at(x,1.17,1.14),.049,'#567790',5);
      for(const h of [.29,.60,1.12])beam(steel,at(x,1.17,h),at(end,1.17,h),h>1?.047:.025,'#517a94',5);
    }
  }
}
function nanpu(root,site){
  const {center,axis,span=423,deck=49}=site.anchor;
  root.position.set(center[0],0,center[1]);
  root.rotation.y=-Math.atan2(axis[1],axis[0]);
  const concrete=new GeometryBatch(),wires=new GeometryBatch(),steel=new GeometryBatch(),accents=new GeometryBatch();
  const edge=deckEdge(site),girders=new GeometryBatch();edgeGirders(girders,steel,edge,span);
  const label=new THREE.MeshBasicMaterial({map:imageTexture('nanpu-inscription.webp',true,root.userData.repaint),transparent:true,alphaTest:.17,depthWrite:false,side:THREE.DoubleSide});
  for(const sign of [-1,1]){
    const x=sign*span/2;
    for(const rail of [-1,1]){
      pier(concrete,x,rail,deck);
      const columnCenter=rail*BASIN_WIDTH;
      for(const direction of [-1,1]){
        // 河跨中部留出合龙区。边跨与主跨锚距不同，两端均随桥轴布置。
        const riverSide=direction===-sign;
        const furthest=riverSide?span/2-5.1:194.8;
        for(let k=1;k<=22;k++){
          const along=5.5+(furthest-5.5)*k/22;
          const h=107.9+(k-1)*1.867;
          const top=[x+direction*3.43,h,columnCenter];
          const foot=edge(x+direction*along,rail),bottom=[foot[0],foot[1]+.17,foot[2]+rail*.47];
          box(steel,bottom[0],foot[1]+.025,bottom[2],1.04,.17,.56,'#727b79');
          cable(wires,steel,top,bottom,.137);
        }
      }
      cable(wires,steel,[x,deck+55.55,columnCenter],[x,deck+.3,columnCenter],.17);
      // 航空警示灯、避雷针和锚固区压顶均可在 2020、2025 年原片中辨认。
      for(const j of [-1,1]){
        beam(steel,[x+j*2.5,150,columnCenter+rail*1.52],[x+j*2.5,152.4,columnCenter+rail*1.52],.035,'#707b78',5,.015);
      }
      box(accents,x,150.05,columnCenter-.5,.32,.25,.32,'#cd695b');
      box(steel,x,149.93,columnCenter+.7,1.52,.18,1.05,'#859492');
    }
    const bottomBeam=deck-13.6;
    box(concrete,x,bottomBeam,0,8.0,8,35.4,'#d8d9c9');
    box(concrete,x,99,0,6.84,8.25,27.4,'#eee9d7');
    for(const face of [-1,1])inscription(root,label,x,face);
  }
  // 题字和每条斜索两端锚头均可在真实行车视角独立辨认。
  const tile=imageTexture('nanpu-concrete.webp',true,root.userData.repaint);tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  concrete.finish(root,new THREE.MeshStandardMaterial({map:tile,vertexColors:true,roughness:.76,side:THREE.DoubleSide,
    emissiveMap:tile,emissive:0xd3d6ca,emissiveIntensity:.24}),'南浦大桥 · 双折线 H 形混凝土主塔与横梁');
  wires.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.6,metalness:.16}),'南浦大桥 · 两个索面 176 根斜索及 4 根垂直索');
  steel.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.55,metalness:.22}),'南浦大桥 · 锚头、护套与塔顶钢件');
  girders.finish(root,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),'南浦大桥 · 外侧锚固钢梁与检修通道');
  accents.finish(root,new THREE.MeshBasicMaterial({vertexColors:true}),'南浦大桥 · 塔顶警示灯');
  root.userData.structure={heights:[150,150],span,cableCount:180,deck};
}

function columnCap(batch,site,root,level){
  const lanes=[];
  for(const road of site.roads??[]){
    if(Number(road.layer)!==level)continue;
    let nearest=null;
    for(let i=1;i<road.p.length;i++){
      const a=road.p[i-1],b=road.p[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.01)continue;
      const xx=a[0]-root.position.x,zz=a[1]-root.position.z,t=Math.min(1,Math.max(0,-(xx*dx+zz*dz)/(len*len)));
      const px=xx+t*dx,pz=zz+t*dz,d=Math.hypot(px,pz);
      if(d>12||nearest&&nearest.d<=d)continue;
      nearest={d,px,pz,dx:dx/len,dz:dz/len,y:a[2]+t*(b[2]-a[2]),half:road.width/2};
    }
    if(nearest)lanes.push(nearest);
  }
  lanes.sort((a,b)=>a.d-b.d);if(!lanes.length)return;
  const first=lanes[0],nx=-first.dz,nz=first.dx;
  const sameDirection=lanes.filter(q=>Math.abs(q.dx*first.dx+q.dz*first.dz)>.72).slice(0,2);
  const ends=sameDirection.map(q=>q.px*nx+q.pz*nz);
  const left=Math.min(-2.7,...ends.map((n,i)=>n-sameDirection[i].half*.80));
  const right=Math.max(2.7,...ends.map((n,i)=>n+sameDirection[i].half*.80));
  const top=level===4?32.10:first.y-1.15,base=top-1.35;
  const p=(across,along,y)=>[across*nx+along*first.dx,y,across*nz+along*first.dz];
  for(const side of [-1,1]){
    const a=left+.75,b=right-.75,z=side*1.7;
    batch.quad(p(left,z,top),p(right,z,top),p(b,z,base),p(a,z,base),'#c9c8ba');
  }
  for(const e of [left,right]){
    const inner=e===left?e+.75:e-.75;
    batch.quad(p(e,-1.7,top),p(e,1.7,top),p(inner,1.7,base),p(inner,-1.7,base),'#babbb0');
  }
  batch.quad(p(left+.75,1.7,base),p(right-.75,1.7,base),p(right-.75,-1.7,base),p(left+.75,-1.7,base),'#b9bab0');
  batch.quad(p(left,-1.7,top),p(right,-1.7,top),p(right,1.7,top),p(left,1.7,top),'#ceccba');
}
function dragon(root,site){
  const [lon,lat]=dragonCoordinates;
  const [x,z]=site.origin?.length===2?[(lon-site.origin[0])*111320*Math.cos(site.origin[1]*Math.PI/180),
    (site.origin[1]-lat)*110540]:site.anchor.center;
  root.position.set(x,0,z);
  const concrete=new GeometryBatch(),metal=new GeometryBatch();
  columnCap(concrete,site,root,3);columnCap(concrete,site,root,4);
  for(const [y,bottom,top,h,color] of [[.02,3.35,3.35,.28,'#726e64'],[.30,3.20,3.08,.63,'#807762'],[.93,2.78,2.60,.22,'#a4a59b']])
    beam(concrete,[0,y,0],[0,y+h,0],bottom,color,72,top);
  const texture=imageTexture('dragon-metal.webp',true,root.userData.repaint),bump=imageTexture('dragon-relief.webp',false,root.userData.repaint);
  const skin=new THREE.CylinderGeometry(2.4,2.47,30.77,96,191,true);
  const material=new THREE.MeshStandardMaterial({map:texture,metalness:.25,roughness:.42,bumpMap:bump,bumpScale:.085,
    emissiveMap:texture,emissive:0xffffff,emissiveIntensity:.19,side:THREE.DoubleSide});
  const relief=new THREE.Mesh(skin,material);relief.name='龙腾万里·日月同辉 · 实拍浮雕曲面';
  relief.position.y=1.13+30.77/2;root.add(relief);
  // 实际移动顶点并重算法线，使侧面和阴影也呈现浮雕起伏。
  // 首屏使用同一纹样的 GPU 位移，读到离线低频模型后与 CPU 曲面无缝接替。
  material.displacementMap=bump;material.displacementScale=.14;
  if(typeof document!=='undefined')fetch(new URL('dragon-profile.bin',base)).then(r=>{
    if(!r.ok)throw Error('龙柱浮雕 profile HTTP '+r.status);return r.arrayBuffer();
  }).then(buffer=>{
    const h=new Uint8Array(buffer);if(h.length!==96*192||!relief.parent)return;
    const pos=skin.attributes.position,uv=skin.attributes.uv;
    for(let i=0;i<pos.count;i++){
      const a=pos.getX(i),b=pos.getZ(i),r=Math.hypot(a,b),u=uv.getX(i),v=uv.getY(i);
      const sy=Math.min(191,Math.round((1-v)*191)),sx=Math.round(u*96)%96;
      const rad=(r+.14*h[sy*96+sx]/255)/r;
      pos.setXYZ(i,a*rad,pos.getY(i),b*rad);
    }
    pos.needsUpdate=true;skin.computeVertexNormals();skin.computeBoundingSphere();material.displacementMap=null;material.needsUpdate=true;root.userData.repaint?.();
  }).catch(()=>{ /* GPU 位移与浮雕贴图继续呈现同一纹样。 */ });
  for(const y of [1.13,31.74])beam(metal,[0,y,0],[0,y+.18,0],2.58,'#a5a79e',72,2.57);
  concrete.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84,side:THREE.DoubleSide}),'龙柱基座、顶梁与中部帽梁');
  metal.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.46}),'龙柱上下端钢环');
  root.userData.structure={height:32,diameter:5,osm:'n8543246318',coordinates:dragonCoordinates};
}
export function buildBridgeStructures(scene,site){
  if(!['nanpu','yanan'].includes(site?.id)||!site.anchor)return null;
  const root=new THREE.Group();root.name=site.id==='nanpu'?'南浦大桥 · 主塔及斜拉索':'延安东路立交 · 盘龙柱';
  root.userData.repaint=scene.userData.repaint;
  if(site.id==='nanpu')nanpu(root,site);else dragon(root,site);
  root.traverse(mesh=>{if(mesh.isMesh){mesh.receiveShadow=true;mesh.castShadow=true;}});
  scene.add(root);return root;
}
