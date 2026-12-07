import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,box,beam} from './geometry.js';
import {addFieldBarriers} from './jiufang-barriers.js';
import {gatePoint} from './jiufang-gate.js';
import {addGate685,add757Approach,add785Booth,addLattice785,addWave757,addWestCourtyardFence} from './jiufang-housing-gates.js';

// Apply the same audited records to the model, minimap and collision input.
export function applyJiufangSurvey(world,survey){
  if(survey.surfaceChanges && !world.jiufangSurfacePatch){
    const surfaces=world.districtGeometry.surfaces;
    for(const [kind,update] of Object.entries(survey.surfaceChanges)){
      surfaces[kind]=surfaces[kind].flatMap((p,i)=>update.replaced?.[i]??[p]).concat(update.add||[]);
    }
    world.jiufangSurfacePatch=true;
  }
  if(survey.accessRoads?.length){
    const ids=new Set(world.roads.map(road=>road.id));
    for(const road of survey.accessRoads)if(!ids.has(road.id)){world.roads.push(road);ids.add(road.id);}
  }
  if(survey.removals?.length){
    const removed=new Set(survey.removals);
    world.buildings=world.buildings.filter(b=>!removed.has(b.id));
  }
  const changes=new Map(survey.buildings.filter(row=>row.patch).map(row=>[row.id,row.patch]));
  for(const b of world.buildings)if(changes.has(b.id))Object.assign(b,changes.get(b.id));
  if(survey.additions?.length){
    const ids=new Set(world.buildings.map(b=>b.id));
    for(const b of survey.additions)if(!ids.has(b.id)){world.buildings.push(b);ids.add(b.id);}
  }
}

function paintedTexture(width,height,draw){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');draw(ctx,width,height);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}
function lettering(text){
  return paintedTexture(1536,220,(ctx,w,h)=>{
    ctx.font='bold 150px KaiTi, STKaiti, "Microsoft YaHei", serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor='rgba(24,22,13,.9)';ctx.shadowOffsetX=4;ctx.shadowOffsetY=6;ctx.shadowBlur=3;
    ctx.strokeStyle='#8e652d';ctx.lineWidth=4;ctx.strokeText(text,w/2,h/2);
    const gold=ctx.createLinearGradient(0,30,2,205);gold.addColorStop(0,'#ffef9d');gold.addColorStop(.44,'#ffc854');gold.addColorStop(.64,'#e8b350');gold.addColorStop(1,'#ac772e');
    ctx.fillStyle=gold;ctx.fillText(text,w/2,h/2);
  });
}
function bikeArrow(){
  return paintedTexture(384,384,(ctx,w,h)=>{
    ctx.translate(w/2,h/2);ctx.fillStyle='#34638e';ctx.strokeStyle='#e4ebec';ctx.lineWidth=6;
    ctx.beginPath();ctx.arc(0,0,182,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.lineWidth=8;ctx.lineJoin='round';const path=points=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();};
    for(const x of [-66,62]){ctx.beginPath();ctx.arc(x,-32,31,0,2*Math.PI);ctx.stroke();}
    path([[-66,-32],[-36,-80],[-6,-32],[-66,-32]]);path([[-6,-32],[28,-76],[62,-32]]);path([[-47,-90],[-18,-90]]);path([[37,-68],[23,-98],[48,-98]]);
    ctx.lineWidth=15;path([[39,42],[-48,114],[-42,72]]);path([[-48,114],[-5,108]]);
  });
}
function noticeBoard(){
  return paintedTexture(384,470,(ctx,w,h)=>{
    ctx.fillStyle='#426a5f';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#b8cbc2';ctx.fillRect(9,9,133,447);ctx.fillStyle='#e6e4cd';ctx.fillRect(18,25,115,342);
    ctx.fillStyle='#7193a1';ctx.fillRect(21,31,108,57);
    ctx.fillStyle='#677977';for(let i=0;i<13;i++)ctx.fillRect(26,106+i*17,58+(i*19)%49,3);
    ctx.fillStyle='#789a94';ctx.fillRect(155,10,219,444);ctx.fillStyle='#3c6d60';ctx.fillRect(161,16,207,431);
    ctx.fillStyle='#ecf0e4';ctx.font='bold 30px Microsoft YaHei,sans-serif';ctx.fillText('出入口',195,102);
    ctx.font='23px Microsoft YaHei,sans-serif';ctx.fillText('非机动车',177,149);
    ctx.fillStyle='#acbfb1';for(let i=0;i<6;i++)ctx.fillRect(178,195+i*18,60+i*13,3);
    ctx.fillStyle='#268d79';ctx.fillRect(163,330,206,53);
  });
}
function referenceTree(group,batch){
  const ends=[];
  const dark='#585246',brown='#655d4e';
  const branch=(a,b,base,tip,col=dark)=>beam(batch,a,b,base,col,9,tip);
  const root=[3.82,.02,-1.66],fork=[3.84,2.12,-1.76],elbow=[3.75,3.48,-1.83];
  branch(root,fork,.21,.18);branch(fork,elbow,.18,.12);
  for(const [x,y,z,dir] of [[2.38,4.49,-1.81,-1],[5.08,4.18,-1.16,1],[3.32,5.2,-2.49,-1],[4.34,5.28,-2.20,1]]){
    const joint=[x,y,z],end=[x+dir*.79,y+1.22,z-.22];branch(y<4.4?fork:elbow,joint,.12,.073,brown);branch(joint,end,.073,.026);
    ends.push(end);
    const twig=[x+dir*.16,y+.98,z+.62];branch(joint,twig,.045,.009);ends.push(twig);
  }
  const tex=new THREE.TextureLoader().load(new URL('../../data/city-models/pudong-ilex.webp',import.meta.url).href);
  tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshLambertMaterial({map:tex,alphaTest:.5,side:THREE.DoubleSide,color:'#c3c4a9'});
  for(const [i,p] of ends.entries()){
    const plane=new THREE.Mesh(new THREE.PlaneGeometry(2.9,2.8),mat);plane.position.set(p[0],p[1]+.45,p[2]);plane.rotation.y=i*.77;group.add(plane);
  }
}
function coverTexture(light){
  return paintedTexture(512,512,(ctx,w,h)=>{
    ctx.translate(w/2,h/2);const radius=245;
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.clip();
    ctx.fillStyle=light?'#98948a':'#656764';ctx.fillRect(-256,-256,512,512);
    ctx.strokeStyle=light?'#6b6b63':'#4f5353';ctx.lineWidth=5;
    for(const r of [180,214,236,242]){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();}
    ctx.save();ctx.rotate(.7);ctx.lineWidth=3;
    for(let x=-190;x<210;x+=18)for(let y=-190;y<210;y+=18)if(Math.hypot(x,y)<200){
      ctx.strokeStyle=light?'#858579':'#505454';ctx.strokeRect(x,y,9,5);
    }
    ctx.restore();
    for(let i=0;i<6;i++){
      const x=206*Math.cos(i*Math.PI/3),y=206*Math.sin(i*Math.PI/3);
      ctx.fillStyle='#454640';ctx.fillRect(x-8,y-3,16,6);
    }
    ctx.lineWidth=5;ctx.strokeStyle=light?'#64645c':'#474d4c';ctx.strokeRect(-33,-17,66,34);
  });
}
function plaque(group,texture,x,y,z,w,h,options={}){
  const mat=new THREE.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.1,side:THREE.DoubleSide,...options});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);m.position.set(x,y,z);group.add(m);return m;
}
function build785(parent,world,gate){
  const group=new THREE.Group();group.name='金杨路785弄 · 金字石墙与自行车通道';
  group.position.set(gate.p[0],.14,gate.p[1]);group.rotation.y=Math.atan2(-gate.inward[0],-gate.inward[1]);
  parent.add(group);
  const model=new GeometryBatch(),glass=new GeometryBatch();
  const barrier=(id,right,depth,inside,width,height)=>{
    const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>gatePoint(gate,right+a*width/2,inside+b*depth/2));
    world.landmarkObstacles.push({id:'jiufang-785-'+id,height:height+.14,footprint});
  };
  const mineral=['#a49e87','#ada593','#b7ad99','#b2ae9b','#c2b8a2','#928a77','#918d7c','#b7b29d','#c3bcaf'];
  let seed=785;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  // The name wall stands on the right; each irregular split-face stone has its own shallow relief.
  const left=1.55,right=7.35;
  box(model,(left+right)/2,0,-.72,right-left,1.94,.38,'#767768');
  const loadStone=(name,color)=>{
    const tex=new THREE.TextureLoader().load(new URL('../../data/jiufang-survey/stone-'+name+'.webp',import.meta.url).href);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(3.52,1.21);tex.anisotropy=8;
    if(color)tex.colorSpace=THREE.SRGBColorSpace;
    return tex;
  };
  const stone=new THREE.MeshStandardMaterial({map:loadStone('color',true),normalMap:loadStone('normal',false),normalScale:new THREE.Vector2(1.3,1.3),roughnessMap:loadStone('rough',false)});
  const face=new THREE.Mesh(new THREE.PlaneGeometry(right-left,1.93),stone);
  face.name='785弄门牌 · 白砂石实拍漫反射、凹凸与粗糙度';face.position.set((left+right)/2,.97,-.505);face.receiveShadow=true;group.add(face);
  box(model,4.45,1.92,-.70,5.92,.10,.46,'#bcb59f');
  plaque(group,lettering('金杨路785弄'),4.55,1.26,-.459,4.45,.69);
  barrier('name-wall',4.45,.46,.70,5.88,2.02);
  box(model,4.43,0,-.12,5.23,.20,.72,'#888776');
  for(let j=0;j<26;j++)box(model,1.91+j*.204,0,.229,.195,.205,.10,mineral[(j*7)%mineral.length]);
  box(model,4.43,.18,-.13,5.02,.035,.50,'#605846');
  for(let j=0;j<720;j++){
    const x=1.96+random()*4.93,z=.06-random()*.41,h=.24+random()*.14,r=.024+random()*.031;
    const color=j%5===0?'#ae8498':j%7===0?'#cfacba':['#596e47','#667953','#4b6648','#76815b'][j%4];
    model.triangle([x-r,h-.04,z],[x+r,h-.05,z+.012],[x,h+.025,z-.01],color);
    model.triangle([x,h-.045,z-r],[x+.008,h+.025,z],[x,h-.038,z+r],color);
  }
  barrier('flower-bed',4.43,.72,.12,5.23,.35);
  referenceTree(group,model);
  // Narrow stainless supports and glazing flank a genuine passage. There is no invisible gate slab.
  for(const [i,x] of [-3.4,-1.77,-.37].entries()){
    box(model,x,0,.70,.16,2.25,.17,'#67706e');box(model,x,0,-.83,.10,2.37,.12,'#78807c');
    box(model,x-.03,.08,.64,.035,2.02,.12,'#b9bcb6');
    barrier('post-'+i,x,.17,-.70,.16,2.25);
  }
  box(model,-1.88,2.15,.68,3.3,.14,.19,'#717974');
  box(model,-1.88,2.33,-.82,3.3,.12,.15,'#757c78');
  for(const x of [-3.56,-2.75,-1.91,-1.04,-.18])
    beam(model,[x,2.20,.99],[x,2.44,-1.17],.036,'#78827d',6);
  glass.quad([-3.61,2.21,1.03],[-.14,2.21,1.03],[-.14,2.46,-1.21],[-3.61,2.46,-1.21],'#b0cac4');
  for(const x of [-3.35,-1.78]){
    glass.quad([x,.20,.6],[x,.20,-.77],[x,1.35,-.77],[x,1.35,.60],'#acb9b4');
    barrier('rail-'+x,x,1.37,.085,.09,1.35);
    beam(model,[x,1.33,.67],[x,1.33,-.86],.030,'#bac1bb',8);
  }
  box(model,-.28,.22,.98,.52,1.24,.075,'#495857');box(model,-.28,.29,1.023,.43,.92,.025,'#aabdba');
  plaque(group,noticeBoard(),-.28,.82,1.043,.47,1.02);
  beam(model,[-.43,0,.99],[-.43,2.25,.99],.035,'#7b807a',8);
  plaque(group,bikeArrow(),-.43,1.999,1.041,.64,.64);
  barrier('notice',-.28,.11,-.99,.53,1.46);
  // Only the fraction extending across the photographed lane has the black/yellow speed hump.
  for(let i=0;i<10;i++){
    const x=.04+i*.16;
    box(model,x,.003,-.90,.159,.044,.22,i%2?'#cbac57':'#4a4d46');
  }
  const asphalt=new THREE.TextureLoader().load(new URL('../../data/jinyang-pavement/zaozhuang-asphalt.webp',import.meta.url).href);
  asphalt.colorSpace=THREE.SRGBColorSpace;asphalt.wrapS=asphalt.wrapT=THREE.RepeatWrapping;asphalt.repeat.set(3.12,3.24);asphalt.anisotropy=4;
  const road=new THREE.Mesh(new THREE.PlaneGeometry(10.6,11),new THREE.MeshLambertMaterial({map:asphalt,color:'#c5c3b9'}));
  road.rotation.x=-Math.PI/2;road.position.set(1.68,.031,.83);road.receiveShadow=true;group.add(road);
  for(const [x,z,d,light] of [[.30,2.83,.66,false],[2.46,2.58,.63,true]]){
    const cover=plaque(group,coverTexture(light),x,.035,z,d,d);
    cover.rotation.x=-Math.PI/2;
  }
  const finish=model.finish(group,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.86}), '写有金杨路785弄的石墙、门柱、花池与减速带');
  finish.castShadow=true;finish.receiveShadow=true;
  glass.finish(group,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.31,depthWrite:false,roughness:.24,metalness:.19}),'自行车道的透明雨棚与侧栏');
  return group;
}
function fenceFabric(){
  const map=paintedTexture(128,128,(ctx,w,h)=>{
    ctx.clearRect(0,0,w,h);ctx.strokeStyle='#576f5a';ctx.lineWidth=4;
    for(const shift of [-128,0,128]){
      ctx.beginPath();ctx.moveTo(shift,0);ctx.lineTo(shift+128,128);
      ctx.moveTo(shift+128,0);ctx.lineTo(shift,128);ctx.stroke();
    }
  });
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({map,transparent:false,alphaTest:.30,vertexColors:true,side:THREE.DoubleSide,roughness:.84});
}
function addDividers(scene,world,walls){
  if(!walls?.length)return;
  const solid=new GeometryBatch(),net=new GeometryBatch(),shrubs=new GeometryBatch();
  for(const wall of walls){
    const [a,b]=[wall.p[0],wall.p.at(-1)],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<.1)continue;
    const angle=Math.atan2(-dz,dx),sports=wall.kind==='sports',h=wall.height;
    const color=sports?'#537262':'#56635b',base=sports?.17:.44,spacing=sports?3.05:2.67;
    solid.origin(a[0],a[1],angle);net.origin(a[0],a[1],angle);
    if(wall.kind==='west-courtyard'){
      addWestCourtyardFence(solid,len,h);
    }else if(wall.kind==='wave757'){
      shrubs.origin(a[0],a[1],angle);
      addWave757(solid,shrubs,len,h);
    }else if(wall.kind==='lattice785'){
      addLattice785(solid,len,h);
    }else{
    box(solid,len/2,.07,0,len,base,.27,sports?'#828779':'#a69f89');
    box(solid,len/2,base+.07,0,len,.07,.30,sports?'#818a7a':'#b8b09b');
    const bays=Math.ceil(len/spacing);
    for(let i=0;i<=bays;i++){
      const x=len*i/bays;
      box(solid,x,base+.12,0,sports?.064:.083,h-base,.078,color);
      if(!sports&&i%3===0){
        box(solid,x,.07,0,.23,h+.04,.29,'#a39f8f');
        box(solid,x,h+.11,0,.30,.065,.35,'#b3afa0');
      }
    }
    box(solid,len/2,h+.09,0,len,.047,.06,color);
    if(sports)net.quad([0,base+.14,0],[len,base+.14,0],[len,h+.1,0],[0,h+.1,0],'#ffffff',len/.20,(h-base)/.20);
    else{
      box(solid,len/2,base+.27,0,len,.033,.045,color);
      const bars=Math.ceil(len/.135);
      for(let i=1;i<bars;i++)box(solid,i*len/bars,base+.14,0,.024,h-base-.05,.033,color);
    }
    }
    const thick=.14,rx=-dz/len*thick,rz=dx/len*thick;
    world.landmarkObstacles.push({id:'jiufang-wall-'+wall.id,height:h+.17,
      footprint:[[a[0]+rx,a[1]+rz],[b[0]+rx,b[1]+rz],[b[0]-rx,b[1]-rz],[a[0]-rx,a[1]-rz]]});
  }
  const mesh=solid.finish(scene,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.91}),'九街坊校界及居住区边路的基座、栏杆与柱');
  if(mesh){mesh.castShadow=true;mesh.receiveShadow=true;}
  if(shrubs.xyz.length){
    const leaves=new THREE.TextureLoader().load(new URL('../../data/jiufang-retail/hedge-leaf.webp',import.meta.url).href);
    leaves.colorSpace=THREE.SRGBColorSpace;leaves.wrapS=leaves.wrapT=THREE.RepeatWrapping;leaves.anisotropy=8;
    const hedge=shrubs.finish(scene,new THREE.MeshLambertMaterial({map:leaves,vertexColors:true,side:THREE.DoubleSide}),'757弄 · 石缘种植槽和修剪绿篱');
    hedge.castShadow=hedge.receiveShadow=true;
  }
  net.finish(scene,fenceFabric(),'学校运动场边绿色围网');
}
export function addJiufangBoundary(scene,world,survey){
  world.landmarkObstacles??=[];
  addDividers(scene,world,survey.walls.filter(w=>w.construction!=='street-observed'));
  addFieldBarriers(scene,world,survey);
  const gate685=survey.gates.find(v=>v.id==='685');
  if(gate685)addGate685(scene,world,gate685);
  const gate757=survey.gates.find(v=>v.id==='757');
  if(gate757)add757Approach(scene,world,gate757);
  const gate=survey.gates.find(v=>v.id==='785');
  if(gate){
    add785Booth(scene,world,gate);
    return build785(scene,world,gate);
  }
}
