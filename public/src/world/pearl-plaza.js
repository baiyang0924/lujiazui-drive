import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch, beam, polygon} from './geometry.js';
import {facadeImage} from './facade-library.js';

const cx=-260.59, cz=-154.06, rad=Math.PI/180;
const left=11, right=56, outer=91, inner=71, top=4.2, stairCount=26;
const floorLevel=.16;
const surveyFloor=new Map([
  ['w1211163027',5.3],['w1211163026',5.3],['w166125926',4.4],
  ['w1211163028',4.1],['w965004729',3.9],['w965004728',4.2]
]);

// Perimeter of OSM pedestrian area 40040197. Its tower-facing edge continues into the upper terrace.
const plazaOutline=[[-248.2,-90.4],[-237.3,-41.7],[-232.9,-22.4],[-199.9,-35.0],[-186.6,-42.2],
  [-181.7,-45.7],[-180.1,-47.3],[-161.9,-65.2],[-145.3,-87.6],[-176.3,-103.0],[-207.5,-118.8],
  [-212.6,-111.7],[-220.5,-103.8],[-224.8,-100.8],[-229.1,-97.8],[-238.2,-93.4]];
const displays=[
  [-235.43,-28.75],[-226.33,-31.64],[-217.39,-35.32],[-208.03,-40.02],[-198.92,-44.53],[-190.84,-48.09],
  [-174.84,-58.53],[-166.45,-67.84],[-157.92,-79.49]
];
const polar=(angle,r,height)=>[cx+Math.sin(angle*rad)*r,height,cz+Math.cos(angle*rad)*r];
const up=(p,y)=>[p[0],y,p[2]];
const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
function stairLevel(r) {
  return top*Math.max(0,Math.min(stairCount,Math.ceil((outer-r)/(outer-inner)*stairCount)))/stairCount;
}

export function pearlPlazaFloor(x,z) {
  if (x<cx || x>cx+90 || z<cz || z>cz+96) return 0;
  const angle=Math.atan2(x-cx,z-cz)/rad, r=Math.hypot(x-cx,z-cz);
  return angle>=left && angle<=right && r>=44 && r<outer ? stairLevel(r) : 0;
}

function band(batch,r0,r1,y0,y1,a0,a1,color,divisions=16) {
  for(let k=0;k<divisions;k++){
    const a=a0+(a1-a0)*k/divisions,b=a0+(a1-a0)*(k+1)/divisions;
    batch.quad(polar(a,r0,y0),polar(b,r0,y0),polar(b,r1,y1),polar(a,r1,y1),color);
  }
}

function steps(stone) {
  polygon(stone,plazaOutline,[],floorLevel,'#b9ad9e');
  const pavers=['#b7aba0','#c7b9a8','#bcb0a0','#b9aa98','#c4b6a6'];
  for(let i=0;i<22;i++){
    const r=92+i*1.7;
    // Both ends follow the radial edges of the mapped plaza. Stop short of the retail arc.
    for(let j=0;j<44;j++){
      const a=left+(right-left)*j/44,b=a+(right-left)/44;
      band(stone,r,r+1.65,floorLevel+.012,floorLevel+.012,a+.025,b-.025,pavers[(i*13+j*7)%5],1);
    }
  }
  for(let i=0;i<stairCount;i++){
    const near=outer-i*(outer-inner)/stairCount, far=near-(outer-inner)/stairCount;
    const y=floorLevel+(i+1)*top/stairCount;
    band(stone,near,near,y-top/stairCount,y,left,right,'#8d887f');
    band(stone,near,far,y,y,left,right,i%4===1?'#bcb7aa':'#c9c2b5');
    band(stone,near,near-.095,y+.008,y+.008,left,right,'#e4ddcd');
  }
  for(let i=0;i<9;i++){
    const a=left+(right-left)*i/9;
    band(stone,44,inner,top+floorLevel,top+floorLevel,a,a+5,pavers[i%5],6);
  }
  for(const a of [left,right]){
    stone.quad(polar(a,44,floorLevel),polar(a,44,floorLevel+top),polar(a,inner,floorLevel+top),polar(a,inner,floorLevel),'#a9a497');
    stone.triangle(polar(a,inner,floorLevel),polar(a,inner,floorLevel+top),polar(a,outer,floorLevel),'#ada89b');
  }
  // Paired stone chutes frame the planted central strips in the daytime photographs.
  for(const a of [23,44]){
    band(stone,outer,inner,.34,top+.42,a-1.55,a+1.55,'#627f43',6);
    band(stone,outer-.4,inner+.3,.43,top+.48,a-.48,a+.48,'#799047',3);
    for(const edge of [a-1.65,a+1.65]){
      band(stone,outer+.4,inner,.24,top+.29,edge-.31,edge+.31,'#d7d9d3',2);
      for(const margin of [-.36,.36]) beam(stone,polar(edge+margin,outer+.3,.29),polar(edge+margin,inner,top+.39),.105,'#e7e5da',6);
    }
  }
}

function frontageStrip(batch,a,b,y0,y1,u0,u1,v0,v1,tint) {
  const p=[a[0],y0,a[1]],q=[b[0],y0,b[1]],r=[b[0],y1,b[1]],s=[a[0],y1,a[1]];
  for(const [point,u,v] of [[p,u0,v0],[q,u1,v0],[r,u1,v1],[p,u0,v0],[r,u1,v1],[s,u0,v1]]){
    batch.vertex(point,tint,u,v);
  }
}

function lowRetail(building,h,solid,windows,cladding) {
  const ring=building.footprint,center=building.position;
  const kart=building.id==='w965004728';
  const inset=ring.map(p=>p.map((v,i)=>v+(center[i]-v)*.037));
  const widths=inset.map((p,i)=>Math.hypot(p[0]-inset[(i+1)%ring.length][0],p[1]-inset[(i+1)%ring.length][1]));
  const perimeter=widths.reduce((sum,w)=>sum+w,0);
  if(perimeter<=0)return;
  // Close the texture around the whole plan, so successive vertices of an arc do not each start another window.
  const repeats=Math.max(1,Math.round(perimeter/8)), stoneRepeats=Math.max(1,Math.round(perimeter/11));
  const curvedWing=['w1211163026','w1211163027'].includes(building.id);
  let station=0;
  polygon(solid,ring,building.holes,h,kart?'#696d6b':'#bfbbb0');
  for(let i=0;i<ring.length;i++){
    const j=(i+1)%ring.length,p=ring[i],q=ring[j];
    const face=(u,v,height)=>[u,height,v];
    const lower=p=>face(...p,.19), upper=p=>face(...p,h-.55);
    const rx=(p[0]+q[0])/2-cx,rz=(p[1]+q[1])/2-cz;
    const radial=(rx*(q[0]-p[0])+rz*(q[1]-p[1]))/(Math.hypot(rx,rz)*Math.hypot(q[0]-p[0],q[1]-p[1])||1);
    const endWall=curvedWing && Math.abs(radial)>.79;
    const start=station/perimeter, end=(station+widths[i])/perimeter;
    const windowTop=Math.min(h-.55,3.72);
    if(!endWall){
      frontageStrip(windows,inset[i],inset[j],.19,windowTop,start*repeats,end*repeats,.025,.98,kart?'#dce2de':'#ffffff');
    }
    const sill=endWall?.19:windowTop;
    if(sill<h-.55){
      frontageStrip(cladding,inset[i],inset[j],sill,h-.55,start*stoneRepeats,end*stoneRepeats,.21,.21+(h-.55-sill)/9,'#dadbd6');
    }
    frontageStrip(cladding,p,q,h-.55,h,start*stoneRepeats,end*stoneRepeats,.36,.42,'#e1e1da');
    solid.quad(upper(p),upper(q),upper(inset[j]),upper(inset[i]),'#9c9f99');
    const count=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/3.8);
    for(let k=0;k<count;k++){
      const foot=mix(lower(inset[i]),lower(inset[j]),k/count);
      beam(solid,foot,up(foot,h-.5),.085,'#c2c8c0',4);
    }
    if(kart) {
      const a=face(...p,h+.79),b=face(...q,h+.79);
      beam(solid,a,b,.067,'#aaaead',5);
      beam(solid,up(a,h),a,.065,'#9aa29e',5);
    }
    station+=widths[i];
  }
}

function roofFrame(stone,glazing,pennants) {
  // The shallow elliptical canopy above the red welcome lettering is open on all sides.
  const center=polar(33.5,58.5,0);
  const bearing=33.5*rad, X=Math.cos(bearing),Z=-Math.sin(bearing);
  const point=(s,d,h)=>[center[0]+X*s-Z*d,h,center[2]+Z*s+X*d];
  const rx=23.5,rz=9.3;
  const height=(s,d)=>14.0+1.05*(1-(s/rx)**2)-.35*(d/rz)**2;
  const ell=(scale,k)=>{const a=2*Math.PI*k/64,s=scale*rx*Math.cos(a),d=scale*rz*Math.sin(a);return point(s,d,height(s,d));};
  for(let k=0;k<64;k++){
    const a=ell(1,k),b=ell(1,k+1);
    beam(stone,a,b,.19,'#d7d9d2',6);
    beam(stone,up(a,a[1]-.72),up(b,b[1]-.72),.09,'#9da7a6',5);
    beam(stone,up(a,a[1]-.74),b,.055,'#aeb5b2',4);
    glazing.triangle(point(0,0,height(0,0)),a,b,'#dbe7df');
  }
  const section=frac=>{
    const s=rx*frac,d=rz*Math.sqrt(1-frac*frac);
    const a=point(s,-d,height(s,-d)),b=point(s,d,height(s,d));
    beam(stone,a,b,.11,'#b5bebb',5);
    beam(stone,up(a,a[1]-.8),up(b,b[1]-.8),.1,'#a8b1ad',5);
    for(let i=0;i<8;i++){
      const a1=mix(a,b,i/8),b1=mix(a,b,(i+1)/8);
      beam(stone,i%2?a1:up(a1,a1[1]-.79),i%2?up(b1,b1[1]-.79):b1,.05,'#b8c0b9',4);
    }
  };
  for(let k=-8;k<=8;k++)section(k/9);
  for(const d of [-.75,-.4,0,.4,.75]){
    const depth=rz*d,half=rx*Math.sqrt(1-d*d);
    beam(stone,point(-half,depth,height(-half,depth)),point(half,depth,height(half,depth)),.095,'#b9c3ba',5);
  }
  for(const s of [-16.5,16.5]){
    for(const d of [-3.7,3.7])beam(stone,point(s,d,top),point(s,d,height(s,d)-.4),.48,'#ddd9c8',12,.36);
  }
  for(let k=0;k<5;k++){
    const s=(k-2)*8.0,d=5.9,y=height(s,d)-.55;
    const leftTop=point(s-1.13,d,y),rightTop=point(s+1.13,d,y);
    const leftFoot=point(s-1.08,d+.36,y-3.1),rightFoot=point(s+1.18,d+.28,y-3.04);
    const a=k/5,b=(k+1)/5;
    for(const [p,u,v] of [[leftFoot,a,0],[rightFoot,b,0],[rightTop,b,1],[leftFoot,a,0],[rightTop,b,1],[leftTop,a,1]]){
      pennants.vertex(p,'#ffffff',u,v);
    }
  }
  const letters={width:17.8,height:2.65,center:point(0,10.35,top+.26+1.325),rotation:bearing};
  band(stone,67.2,68.6,top+.2,top+.2,25.2,41.8,'#655e54',10);
  // Staggered horizontal slats of the planted wall behind the freestanding sign.
  for(let k=0;k<13;k++){
    const y=top+.19+k*.21;
    band(stone,63.2,63.2,y,y+.20,left+3,right-3,k%2?'#9e9d8e':'#b6b2a5',14);
  }
  band(stone,58.5,63.1,top+2.96,top+2.96,left+3,right-3,'#546c42');
  return letters;
}

function fabric(scene,pennants) {
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=196;
  const c=canvas.getContext('2d');c.fillStyle='#ab342f';c.fillRect(0,0,640,196);
  c.fillStyle='#cf6e46';c.fillRect(0,166,640,6);
  c.fillStyle='#edbe69';c.textAlign='center';c.textBaseline='middle';c.font='bold 90px KaiTi,STKaiti,serif';
  [...'东方明珠塔'].forEach((letter,k)=>c.fillText(letter,64+128*k,91));
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  pennants.finish(scene,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,map:texture,roughness:.92}),'雨篷下的垂幅');
}

function garden(scene){
  const crowns=[];
  for(let i=0;i<57;i++){
    const a=14+i*.69, r=60.5+1.85*Math.sin(i*9.19);
    crowns.push([polar(a,r,7.41+.28*Math.cos(i*1.73)),1.16+.31*Math.cos(i*4.3),.92+.24*Math.sin(i*8.69)]);
  }
  for(const a of [23,44]){
    for(let k=0;k<32;k++){
      const r=inner+.38+k*.59, u=a+.91*Math.sin(k*6.97);
      crowns.push([polar(u,r,.54+top*(outer-r)/(outer-inner)),.49+.08*Math.cos(k*7.3),.16]);
    }
  }
  const material=new THREE.MeshStandardMaterial({roughness:.94,flatShading:true});
  const mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),material,crowns.length);
  const helper=new THREE.Object3D(),color=new THREE.Color();
  crowns.forEach(([p,s,h],i)=>{
    helper.position.set(...p);helper.scale.set(s,h,s*.85);helper.rotation.y=i*1.46;helper.updateMatrix();
    mesh.setMatrixAt(i,helper.matrix);
    mesh.setColorAt(i,color.set(i<57?['#44633a','#536d42','#698346','#456047'][i%4]:['#7c923e','#71863a','#929653'][i%3]));
  });
  mesh.name='城市广场花池与坡面绿化';scene.add(mesh);
}

function entranceDisplays(stone,ads) {
  for(const [x,z] of displays){
    const a=Math.atan2(x-cx,z-cz), dx=Math.cos(a), dz=-Math.sin(a);
    const point=(s,d,y)=>[x+dx*s-dz*d,y,z+dz*s+dx*d];
    const corners=[[-1.42,-.94],[1.42,-.94],[1.42,.94],[-1.42,.94]];
    for(const [i,c] of corners.entries()){
      const q=corners[(i+1)%4];
      const foot=point(...c,5.2),head=point(...c,15.7);
      beam(stone,up(foot,.15),head,.09,'#b3b9b8',6);
      for(const y of [.55,2.8])beam(stone,point(...c,y),point(...q,y+2.3),.055,'#8d999b',4);
      ads.quad(foot,point(...q,5.2),point(...q,15.45),up(foot,15.45),'#ffffff');
      beam(stone,head,point(...q,15.7),.095,'#849092',5);
    }
    beam(stone,point(-1.5,0,15.93),point(1.5,0,15.93),.065,'#a0a6a4',6);
  }
}

function welcomeSign(scene,sign) {
  const canvas=document.createElement('canvas'); canvas.width=1024;canvas.height=196;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#d3231d';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='900 176px "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  ctx.fillText('上海欢迎您',512,97);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const shape=new THREE.PlaneGeometry(sign.width,sign.height);
  const letters=new THREE.Mesh(shape,new THREE.MeshStandardMaterial({map:texture,alphaTest:.35,side:THREE.DoubleSide,roughness:.67}));
  letters.name='城市广场 · 上海欢迎您';
  letters.rotation.y=sign.rotation; letters.position.set(...sign.center);scene.add(letters);
}

export function buildPearlPlaza(world,scene,solid,resolved) {
  const glass=new GeometryBatch(),cladding=new GeometryBatch(),ads=new GeometryBatch(),glazing=new GeometryBatch(),pennants=new GeometryBatch();
  solid.origin(0,0);
  for(const b of world.buildings){
    const height=surveyFloor.get(b.id);
    if(!height)continue;
    lowRetail(b,height,solid,glass,cladding);
    b.height=height; b.heightSource='广场照片估算'; resolved.add(b.id);
  }
  steps(solid);
  welcomeSign(scene,roofFrame(solid,glazing,pennants));
  fabric(scene,pennants);
  garden(scene);
  entranceDisplays(solid,ads);
  const options={side:THREE.DoubleSide,vertexColors:true};
  glass.finish(scene,new THREE.MeshStandardMaterial({...options,map:facadeImage('retail-glazing'),metalness:.13,roughness:.40,envMapIntensity:.72}),'广场低层橱窗');
  cladding.finish(scene,new THREE.MeshStandardMaterial({...options,map:facadeImage('stone-panel'),metalness:.03,roughness:.78}),'广场商业翼石材与檐面');
  glazing.finish(scene,new THREE.MeshStandardMaterial({...options,transparent:true,opacity:.26,depthWrite:false,roughness:.32}),'广场雨篷玻璃');
  const texture=new THREE.TextureLoader().load('/data/city-models/plaza-display.webp');
  texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=8;
  ads.finish(scene,new THREE.MeshStandardMaterial({...options,map:texture,roughness:.74}),'天桥旁的广场展示柱');
  world.plazaFloor=pearlPlazaFloor;
}
