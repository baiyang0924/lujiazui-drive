import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import * as THREE from '../public/vendor/three.module.js';
import {addJinqiaoMalls,prepareJinqiaoMalls,jinqiaoMallViewpoints,jinqiaoMallRetiredIds} from '../public/src/world/jinqiao-malls.js';
import {lifeHubBuildings,jiujinId,jiujinTowerId,officeId} from '../public/src/world/jinqiao-mall-sites.js';
import {createCollisionMap,insideRing} from '../public/src/player/collision.js';

const root=new URL('../public/data/',import.meta.url),assets=new URL('jinqiao-malls/',root);
function district(){return JSON.parse(readFileSync(new URL('jinyang/world.json',root)));}

test('原始楼号、裙楼与上部独立，架空连廊下、人行广场和机位可以步行到达',()=>{
  const world=district(),replaced=prepareJinqiaoMalls(world);
  assert.deepEqual(prepareJinqiaoMalls(world),replaced);
  const byId=new Map(world.buildings.map(b=>[b.id,b]));
  assert.equal(byId.size,world.buildings.length);
  for(const [n,id,h] of lifeHubBuildings){assert.match(byId.get(id).name,new RegExp(n+'座'));assert.equal(byId.get(id).height,h);}
  for(const id of jinqiaoMallRetiredIds)assert.ok(!byId.has(id));
  assert.ok(byId.get(officeId).minHeight>10);
  assert.ok(byId.get(jiujinTowerId).minHeight===byId.get(jiujinId).height);
  const estate=world.districtGeometry.estates.find(e=>e.id==='w727187877');
  for(const corner of byId.get(jiujinId).footprint)assert.ok(insideRing(...corner,estate.footprint),corner.join(','));
  const collision=createCollisionMap(world);
  for(const {x,z,id} of jinqiaoMallViewpoints)assert.equal(collision.blocked(x,z),false,id);
  for(const bridge of world.jinqiaoMallBridges){
    const mid=bridge.reduce((a,p)=>[a[0]+p[0]/bridge.length,a[1]+p[1]/bridge.length],[0,0]);
    assert.equal(collision.blocked(...mid),false);
  }
  assert.ok(collision.blocked(...byId.get(jiujinId).position));
});

test('商场实拍成品、资产记录和场景逐一对应，同一地块只生成一组',t=>{
  t.mock.method(THREE.TextureLoader.prototype,'load',()=>new THREE.Texture());
  const world=district(),parent=new THREE.Group();prepareJinqiaoMalls(world);
  const group=addJinqiaoMalls(parent,world);assert.equal(addJinqiaoMalls(parent,world),group);
  const record=JSON.parse(readFileSync(new URL('sources.json',assets)));
  for(const [name,cut] of Object.entries(record.textures)){
    assert.ok(record.sources[cut.source].license);assert.equal(cut.quad.length,4);
    assert.ok(existsSync(new URL(name+'.webp',assets)));
    assert.ok(group.getObjectByName('金桥商业街 · '+name),name);
  }
  assert.equal(world.photoFronts.length,6);
  const album=JSON.parse(readFileSync(new URL('views.json',assets)));
  assert.equal(album.points.length,2);
  for(const point of album.points)assert.ok(existsSync(new URL(point.url.slice('/data/'.length),root)));
  for(const mesh of group.children)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(group.children.length<60);
});
test('2026 屋顶影像按各栋投影差值对齐，像素和构件仍落在本栋图块内',async()=>{
  const {default:data}=await import('../public/src/world/jinqiao-roof-data.js');
  assert.equal(data.year,2026);assert.equal(Object.keys(data.roofs).length,14);
  assert.match(data.attribution,/天地图·上海/);
  assert.ok(existsSync(new URL('roof-atlas.webp',assets)));
  const world=district();prepareJinqiaoMalls(world);
  const byId=new Map(world.buildings.map(b=>[b.id,b]));
  for(const [id,r] of Object.entries(data.roofs)){
    const [x,z,e,s]=r.bounds,[u,v,w,h]=r.pixels;
    assert.ok(u>0&&v>0&&u+w<data.size[0]&&v+h<data.size[1]);
    assert.ok(byId.get(id).footprint.every(([bx,bz])=>bx>=x&&bx<=e&&bz>=z&&bz<=s));
    assert.equal(r.shift.length,2);
  }
  assert.ok(data.roofs[jiujinTowerId].shift[1]>data.roofs[jiujinId].shift[1]);
  assert.ok(data.roofs[officeId].details.some(([kind])=>kind==='duct'));
  assert.ok(data.roofs.w275404653.details.some(([kind])=>kind==='garden'));
});

test('原片光轴上可认出方钟、波司登、棚面、包脚和二座一侧的自行车广告',t=>{
  t.mock.method(THREE.TextureLoader.prototype,'load',()=>new THREE.Texture());
  const world=district();prepareJinqiaoMalls(world);
  const group=addJinqiaoMalls(new THREE.Group(),world);
  const photo=JSON.parse(readFileSync(new URL('views.json',assets))).points[0];
  const pose=photo.comparison,r=Math.PI/180,aspect=photo.width/photo.height;
  const fov=2*Math.atan(Math.tan(pose.hfovDegrees*r/2)/aspect)/r;
  const camera=new THREE.PerspectiveCamera(fov,aspect,.1,200);
  camera.position.set(pose.x,pose.eyeY,pose.z);camera.rotation.set(pose.pitchDegrees*r,-pose.headingDegrees*r,0,'YXZ');
  camera.updateMatrixWorld(true);group.updateMatrixWorld(true);
  const checks=[
    [335,225,'clock-face'],[925,565,'court-cycling-ad'],[600,565,'court-white-fascia'],
    [500,615,'court-shop-racks'],[700,910,'court-floor-photo'],[120,419,'court-tent-fabric'],[449,605,'court-boot-decal']
  ];
  for(const [x,y,texture] of checks){
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x/500-1,1-y/(500/aspect)),camera);
    const first=ray.intersectObjects(group.children,false).find(hit=>!hit.object.name.endsWith(' · clear'));
    assert.equal(first?.object.name,'金桥商业街 · '+texture,JSON.stringify([x,y]));
  }
});