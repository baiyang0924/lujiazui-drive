import * as THREE from '../../vendor/three.module.js';

const assetRoot = new URL('../../data/dongchang-fronts/', import.meta.url);
const groupName = '东昌路 · 东昌新村实拍沿街立面';

function line(a, b) {
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  return {
    length,
    point(t,stand=0) {return [a[0]+dx*t-dz*stand/length,a[1]+dz*t+dx*stand/length];},
    project(p) {return ((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(length*length);}
  };
}

// Texture changes operate on adjacent intervals of a single physical wall.
// One building contributes one selectable mesh even when its file is split for older GPUs.
class Wall {
  constructor() {
    this.positions=[]; this.uv=[]; this.indices=[]; this.groups=[]; this.materials=[];
  }
  quad(corners, uv, material) {
    const first=this.positions.length/3, offset=this.indices.length;
    this.positions.push(...corners.flat()); this.uv.push(...uv.flat());
    this.indices.push(first,first+1,first+2,first,first+2,first+3);
    let id=this.materials.indexOf(material);
    if(id<0){id=this.materials.length;this.materials.push(material);}
    this.groups.push([offset,6,id]);
  }
  face(a,b,base,top,u0,u1,v0,v1,material) {
    this.quad([[a[0],base,a[1]],[b[0],base,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]],
      [[u0,v0],[u1,v0],[u1,v1],[u0,v1]],material);
  }
  roof(a,b,c,d,y,material) {
    this.quad([a,b,c,d].map(([x,z])=>[x,y,z]),[[0,0],[0,1],[1,1],[1,0]],material);
  }
  mesh() {
    if(!this.indices.length)return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));g.setIndex(this.indices);
    for(const [start,count,material] of this.groups)g.addGroup(start,count,material);
    g.computeVertexNormals();g.computeBoundingSphere();
    return new THREE.Mesh(g,this.materials);
  }
}

function register(group, wall, name, building, record, catalog, frames) {
  const mesh=wall.mesh();if(!mesh)return;
  mesh.name=name;
  mesh.userData={building:building.id,photoFront:'dongchang-'+building.id,
    source:{...record,author:catalog.author,license:catalog.license,licenseUrl:catalog.licenseUrl,
      url:record.url,details:'/data/dongchang-fronts/credits.html'},
    frames, date:catalog.date};
  group.add(mesh);
}

function clip(a,b,c,d){
  const lo=Math.max(a,c), hi=Math.min(b,d);
  return hi-lo>0.0001?[lo,hi]:null;
}

function addSection(group, section, buildings, materials, catalog, records) {
  const front=line(section.west,section.east), samples=catalog.upper[section.key];
  const ranges=section.blocks.flatMap(id=>{
    const building=buildings.get(id);if(!building)return [];
    // The surveyed four-corner apartment footprints list their south edge from
    // vertex 2 to 3. Read the endpoints from world data so CNBH height and map
    // geometry survive separately from the photographic fit.
    const high=line(building.footprint[3],building.footprint[2]);
    const start=front.project(high.point(0)),end=front.project(high.point(1));
    return [{building,start,end,high}];
  }).sort((a,b)=>a.start-b.start);
  if(!ranges.length)return;
  for(let i=0;i<ranges.length;i++){
    const {building,start,end,high}=ranges[i], wall=new Wall();
    // Store canopies and the two photographed shutter units continue through
    // some gaps between the taller apartment blocks. Only the shops fill these
    // intervals. The two passageways separating the three rows stay open.
    const from=i===0?0:(ranges[i-1].end+start)/2;
    const to=i===ranges.length-1?1:(end+ranges[i+1].start)/2;
    const midpoint=(from+to)/2;
    const closest=section.anchors.reduce((best,mark)=>
      Math.abs(mark.fraction-midpoint)<Math.abs(best.fraction-midpoint)?mark:best);
    const reference=records.get(closest.frame);
    const upperStart=section.key==='middle'?5.55:section.top;
    for(const tile of section.tiles){
      const cropped=clip(from,to,tile.start,tile.end);
      if(!cropped)continue;
      const [lo,hi]=cropped, tileU=t=>(t-tile.start)/(tile.end-tile.start);
      wall.face(front.point(lo,.57),front.point(hi,.57),.12,upperStart,tileU(lo),tileU(hi),0,
        (upperStart-.12)/(section.top-.12),materials.get(tile.file));
    }
    const photographed=clip(start,end,0,1);
    if(photographed){
      const [lo,hi]=photographed, a=(lo-start)/(end-start), b=(hi-start)/(end-start);
      const period=samples.periodMeters;
      wall.face(high.point(a,.2),high.point(b,.2),upperStart-.016,building.height-.32,
        lo*front.length/period,hi*front.length/period,0,1,materials.get(samples.file));
    }
    const roofY=section.key==='middle'?3.85:section.top-.12;
    wall.roof(front.point(from,.70),front.point(to,.70),front.point(to,-.6),front.point(from,-.6),roofY,materials.get('coping'));
    for(const [a,b] of [[from,start],[end,to]]){
      const gap=clip(a,b,0,1);if(!gap)continue;
      const [l,r]=gap;
      wall.roof(front.point(l,.58),front.point(r,.58),front.point(r,-2.1),front.point(l,-2.1),roofY+.08,materials.get('coping'));
    }
    for(const t of [from,to]){
      if(t!==0&&t!==1)continue;
      wall.face(front.point(t,.57),front.point(t,-1.65),.12,roofY,0,1,0,1,materials.get('reveal'));
    }
    register(group,wall,section.title+' · 沿街门面与住宅',building,reference,catalog,section.frames);
  }
  if(section.key!=='middle')return;
  const beds=new Wall();
  for(const [a,b] of [[.018,.273],[.326,.603],[.677,.98]]){
    const outerA=front.point(a,2.01),outerB=front.point(b,2.01),innerA=front.point(a,1.26),innerB=front.point(b,1.26);
    beds.face(outerA,outerB,.10,.33,0,1,0,1,materials.get('reveal'));
    beds.face(outerA,outerB,.33,.94,0,(b-a)*front.length/3.5,0,1,materials.get('planter.webp'));
    beds.roof(outerA,outerB,innerB,innerA,.94,materials.get('leaves'));
    beds.face(innerA,outerA,.12,.94,0,1,0,1,materials.get('leaves'));
    beds.face(outerB,innerB,.12,.94,0,1,0,1,materials.get('leaves'));
  }
  const hedge=beds.mesh();hedge.name='东昌路门前种植槽';group.add(hedge);
}

export async function addDongchangFronts(scene,world) {
  const old=scene.getObjectByName(groupName);if(old)return old;
  const response=await fetch(new URL('index.json',assetRoot));
  if(!response.ok)throw Error('未能打开东昌路实拍立面清单');
  const catalog=await response.json(),loader=new THREE.TextureLoader();
  const buildings=new Map(world.buildings.map(b=>[b.id,b]));
  for(const [id,entry] of Object.entries(catalog.estimatedHeights??{})){
    const building=buildings.get(id);
    if(building?.heightSource==='estimate'){
      building.height=entry.meters;
      building.heightSource='同排相邻住宅的 CNBH 2020 高度推估';
    }
  }
  const records=new Map(catalog.sources.map(s=>[s.frame,s]));
  const files=new Set(['planter.webp',catalog.courtyard.file,catalog.courtyard.plaster]);
  const repeat=new Set(['planter.webp']);
  for(const section of catalog.sections){
    const upper=catalog.upper[section.key];
    if(upper.file){files.add(upper.file);repeat.add(upper.file);}
    for(const tile of section.tiles)files.add(tile.file);
  }
  const materials=new Map();
  await Promise.all([...files].map(async file=>{
    const map=await loader.loadAsync(new URL(file,assetRoot).href);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    if(repeat.has(file))map.wrapT=THREE.RepeatWrapping;
    if(repeat.has(file))map.wrapS=THREE.RepeatWrapping;
    materials.set(file,new THREE.MeshBasicMaterial({map,fog:true,side:THREE.DoubleSide}));
  }));
  for(const [name,color] of [['coping',0x8c8981],['reveal',0xada99c],['leaves',0x4c593b]]){
    materials.set(name,new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide}));
  }
  const group=new THREE.Group();group.name=groupName;
  for(const section of catalog.sections)addSection(group,section,buildings,materials,catalog,records);
  const garden=catalog.courtyard,building=buildings.get(garden.building);
  if(building){
    const wall=new Wall(),front=line(building.footprint[3],building.footprint[2]);
    const plaster=materials.get(garden.plaster),photo=materials.get(garden.file);
    const base=building.height*garden.bottomFraction,top=building.height*garden.topFraction;
    wall.face(front.point(0,.17),front.point(1,.17),.09,base,0,1,0,1,plaster);
    wall.face(front.point(garden.start,.22),front.point(garden.end,.22),building.height*garden.bottomFraction,
      building.height*garden.topFraction,0,1,0,1,photo);
    wall.face(front.point(garden.end,.22),front.point(1,.22),base,top, .765,1,0,1,photo);
    wall.face(front.point(0,.17),front.point(1,.17),top,building.height,0,1,0,1,plaster);
    const flank=line(building.footprint[0],building.footprint[3]);
    wall.face(flank.point(0,.18),flank.point(1,.18),.10,building.height,0,1,0,1,plaster);
    register(group,wall,'浦城路花园后住宅 · 四层实际窗与空调',building,records.get(garden.frame),catalog,[garden.frame]);
  }
  scene.add(group);
  return group;
}

