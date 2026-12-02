import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {targetFor,headingName,boundaryDistance} from '../public/src/ui/atlas.js';
import {createCollisionMap} from '../public/src/player/collision.js';
const read=async path=>JSON.parse(await readFile(new URL('../public/data/'+path,import.meta.url)));
const world=await read('world.json');

test('四个练习终点都在有名的可驾道路上，避开建筑和水域',()=>{
  const collision=createCollisionMap(world);
  for(const l of world.landmarks){
    const target=targetFor(l,world.roads.filter(r=>r.name&&r.width>=7&&!r.bridge));
    assert.ok(target.road.name);
    assert.equal(collision.blocked(...target.point),false);
    assert.ok(boundaryDistance(target.point,l.footprint)<100);
  }
  assert.equal(headingName([0,0],[1,-1]),'东北');
});
test('四座地标都有可离线打开的实拍照和可追溯的授权',async()=>{
  const photos=await read('landmark-photos/index.json');
  assert.deepEqual(photos.map(p=>p.type).sort(),world.landmarks.map(l=>l.type).sort());
  for(const photo of photos){
    assert.match(photo.source,/^https:\/\//);assert.match(photo.licenseUrl,/^https:\/\//);assert.ok(photo.author);
    const image=await readFile(new URL('../public'+photo.url,import.meta.url));
    assert.equal(image.subarray(8,12).toString(),'WEBP');
  }
});
