import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareJiufangRetail, retailViewpoints} from '../public/src/world/jiufang-retail.js';
import {wgsToWorld} from '../public/src/ui/coordinates.js';

const data=new URL('../public/data/',import.meta.url);
const json=async name=>JSON.parse(await readFile(new URL(name,data),'utf8'));

test('金杨路524号与商城608号分处两个楼座，重复载入保持各一份',async()=>{
  const world=await json('jinyang/world.json');
  const ids=prepareJiufangRetail(world);
  const initial=[world.buildings.length,world.pois.length];
  assert.deepEqual(prepareJiufangRetail(world),ids);
  assert.deepEqual([world.buildings.length,world.pois.length],initial);
  const poi=id=>world.pois.find(p=>p.id===id);
  const kfc=poi('jiufang-kfc-524'),aldi=poi('jiufang-aldi-608');
  assert.notEqual(kfc.buildingId,aldi.buildingId);
  const anchor=wgsToWorld(121.576273615,31.25157129);
  assert.ok(Math.hypot(kfc.position[0]-anchor[0],kfc.position[1]-anchor[1])<15);
  assert.ok(Math.hypot(kfc.position[0]-aldi.position[0],kfc.position[1]-aldi.position[1])>90);
  for(const id of ids)assert.ok(world.buildings.find(b=>b.id===id)?.height>0);
  assert.equal(world.buildings.find(b=>b.id.includes('a3b5067d')).height,4.42);
  for(const spot of retailViewpoints)assert.ok([spot.x,spot.z,spot.heading,spot.fov].every(Number.isFinite));
});

test('独立店面裁片和三个实拍机位均可回溯原始街拍',async()=>{
  const sources=await json('jiufang-retail/sources.json'),views=await json('jiufang-retail/views.json');
  assert.equal(views.points.length,3);
  const photos=new Set(sources.photos.map(p=>p.id));
  for(const patch of sources.textures){
    assert.ok(photos.has(patch.photoId));
    assert.equal(patch.cornersAtWidth1120.length,4);
    const image=await readFile(new URL('jiufang-retail/'+patch.file,data));
    assert.equal(image.toString('ascii',8,12),'WEBP');
  }
  for(const card of views.points){
    const image=await readFile(new URL('.'+card.url.replace('/data',''),data));
    assert.equal(image.toString('ascii',8,12),'WEBP');
    assert.match(card.source,/kartaview\.org\/details\//);
    assert.equal(card.license,'CC BY-SA 4.0');
    assert.ok(Number.isFinite(card.comparison.headingDegrees)&&card.comparison.level===0);
  }
});
