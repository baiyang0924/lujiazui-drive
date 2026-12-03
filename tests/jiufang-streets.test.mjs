import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../public/vendor/three.module.js';
import {addJiufangStreets,hasJiufangScreen} from '../public/src/world/jiufang-streets.js';

const root=new URL('../public/data/',import.meta.url);
const local=path=>readFile(new URL(path,root));
const json=async path=>JSON.parse(await local(path));
const dir='jiufang-streets/';
const [world,streets,photos,sources]=await Promise.all(['jinyang/world.json',dir+'streets.json',dir+'views.json',dir+'sources.json'].map(json));
const images=new Map(sources.photos.map(p=>[p.photoId,p]));

function closest(deck,x,z){
  let nearest={lateral:Infinity};
  for(let i=1;i<deck.p.length;i++){
    const a=deck.p[i-1],b=deck.p[i],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
    const lateral=Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
    if(lateral<nearest.lateral)nearest={lateral,level:a[2]+(b[2]-a[2])*t,axis:[dx/Math.hypot(dx,dz),dz/Math.hypot(dx,dz)]};
  }
  return nearest;
}

test('五组拍到的门架沿实际行车方向布置，跨次拍摄误差可追查',()=>{
  assert.equal(streets.gantries.length,5);
  for(const g of streets.gantries){
    const deck=world.districtGeometry.decks.find(d=>d.id===g.road);
    const match=closest(deck,...g.center);
    assert.ok(match.lateral<.005&&Math.abs(match.level-g.height)<.005);
    assert.ok(match.axis[0]*g.axis[0]+match.axis[1]*g.axis[1]>.995);
    assert.ok(hasJiufangScreen(g.road,g.center[0]));
    const pairs=sources.alignment.find(s=>s.id===g.id).framePairs;
    assert.equal(g.passEstimates.length,pairs.length);
    for(const [id1,id2,w1,w2] of pairs){
      const a=images.get(id1),b=images.get(id2);
      assert.equal(a.sequence,b.sequence);assert.equal(+a.frame+1,+b.frame);assert.ok(w2>w1*1.4);
    }
    if(pairs.length===2){
      assert.notEqual(images.get(pairs[0][0]).date,images.get(pairs[1][0]).date);
      assert.ok(Math.abs(g.passEstimates[1]-g.passEstimates[0])<18);
    }
  }
  assert.ok(!hasJiufangScreen('w373900041',7000)&&!hasJiufangScreen('其他路',7600));
});

test('高架照片机位位于本段桥面，地面两帧定位在站亭前且保留原始坐标和署名',async()=>{
  const high=photos.points.filter(p=>p.comparison.level>0),ground=photos.points.filter(p=>p.comparison.level===0);
  assert.equal(high.length,8);assert.equal(ground.length,2);
  for(const p of photos.points){
    const c=p.comparison;
    assert.ok(['x','z','eyeY','level','pitchDegrees','headingDegrees','hfovDegrees'].every(k=>Number.isFinite(c[k])));
    assert.ok(p.kind==='photo'&&p.headingDegrees===c.headingDegrees&&p.x===c.x&&p.z===c.z);
    assert.ok(Math.abs(c.eyeY-c.level-1.68)<.002&&c.hfovDegrees>40&&c.hfovDegrees<105);
    const bytes=await local(p.url.replace('/data/',''));assert.equal(bytes.toString('ascii',8,12),'WEBP');
    const record=sources.photos.find(r=>r.source===p.source);
    assert.deepEqual(record.gps,p.originalGps);assert.equal(record.author,p.author);assert.equal(p.license,'CC BY-SA 4.0');
    assert.ok(p.width>=2048&&p.height>=1200);
    if(c.level>0){
      const deck=world.districtGeometry.decks.find(d=>d.id===p.carriagewayId),match=closest(deck,p.x,p.z);
      assert.ok(hasJiufangScreen(deck.id,c.x)&&match.lateral<deck.width/2&&Math.abs(match.level-c.level)<.09);
      assert.equal(p.direction,match.axis[0]>0?'southeast':'northwest');
    }else{
      const {start,inward}=streets.ground.terminal;
      assert.ok((c.x-start[0])*inward[0]+(c.z-start[1])*inward[1]<-11);
    }
  }
  assert.equal(streets.ground.bollards.length,8);assert.equal(streets.ground.stops.length,4);
  assert.equal(new Set(streets.ground.stops.map(s=>s.osm)).size,4);
  assert.ok(streets.ground.walk.length>=10);
});

test('全部实拍材质都有裁切原始坐标、原作者和本地文件，实景构件能加入实际街区',async t=>{
  const credits=(await local(dir+'credits.html')).toString();
  for(const [name,patch] of Object.entries(sources.patches)){
    const reference=images.get(patch.photo);assert.ok(reference&&credits.includes(reference.source));
    assert.ok(patch.cornersAt1200.length===4&&patch.cornersAt1200.flat().every(Number.isFinite));
    assert.equal((await local(dir+name+'.webp')).toString('ascii',8,12),'WEBP');
  }
  const loaded=new Set();
  t.mock.method(THREE.TextureLoader.prototype,'load',path=>{loaded.add(new URL(path).pathname.split('/').at(-1));return new THREE.Texture();});
  t.mock.method(globalThis,'fetch',async url=>new Response(await readFile(url)));
  const scene=new THREE.Group(),group=await addJiufangStreets(scene,world);
  assert.ok(scene.children.includes(group));
  for(const g of streets.gantries)for(const [name] of g.panels){
    assert.ok(group.getObjectByName('实拍牌面 · '+name));
  }
  assert.ok(group.children.every(mesh=>mesh.geometry?.attributes.position?.array.every(Number.isFinite)));
  assert.ok(group.getObjectByName('金杨路金口路 · 站前双候车道')&&group.getObjectByName('中环 · 实线边缘线'));
  const annex=streets.ground.terminal.annex;
  assert.equal(annex.parts.length,3);
  assert.deepEqual(world.buildings.find(b=>b.id===annex.id).footprint,annex.footprint);
  if(group.getObjectByName('金杨路金口路 · 候车廊东端树冠'))assert.ok(loaded.delete('pudong-ilex.webp'));
  assert.deepEqual([...loaded].sort(),Object.keys(sources.patches).map(n=>n+'.webp').sort());
});
