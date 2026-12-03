import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import * as THREE from '../public/vendor/three.module.js';
import {prepareCornerBlock,addCornerBlock,cornerBlockId,cornerPodiumId} from '../public/src/world/jiufang-corner-block.js';
import {createCollisionMap,insideRing} from '../public/src/player/collision.js';
import {onPhotographedKfcStreet,hasShopTree} from '../public/src/world/jiufang-roadfix.js';

const data=new URL('../public/data/',import.meta.url);
const world=JSON.parse(readFileSync(new URL('jinyang/world.json',data),'utf8'));

test('弧形底商只建一次，外缘碰撞与住宅屋顶各自对应真实高度',()=>{
  const corner=prepareCornerBlock(world);
  assert.equal(prepareCornerBlock(world).podium,corner.podium);
  assert.equal(world.buildings.filter(b=>b.id===cornerPodiumId).length,1);
  assert.equal(corner.block.id,cornerBlockId);
  assert.ok(insideRing(...corner.podium.position,corner.podium.footprint));
  assert.ok(!insideRing(7457,-1359,corner.block.footprint));
  const col=createCollisionMap({meta:world.meta,buildings:[corner.block,corner.podium]},{openEdges:true});
  assert.ok(col.blocked(7457,-1359,.2,.1));
  assert.ok(!col.blocked(7457,-1359,.2,5.3));
  assert.ok(!col.blocked(7457,-1356,.2,.1));
  assert.ok(hasShopTree(7469.3,-1341.75));
  assert.ok(onPhotographedKfcStreet('金杨路',7439.05,-1242.63));
  assert.ok(!onPhotographedKfcStreet('金杨路',7403.6,-1184.1));
});

test('本楼的街拍窗墙、招牌与树冠均可追溯，凸窗实际伸出已去重的旧楼壳',t=>{
  t.mock.method(THREE.TextureLoader.prototype,'load',()=>new THREE.Texture());
  const record=JSON.parse(readFileSync(new URL('jiufang-corner/sources.json',data),'utf8'));
  const group=new THREE.Group();addCornerBlock(group,prepareCornerBlock(world));
  assert.equal(Object.keys(record.frames).length,3);
  for(const [name,asset] of Object.entries(record.assets)){
    assert.equal(asset.sourceQuad1250.length,4);
    assert.match(record.frames[asset.frame].source,/kartaview.org\/details\//);
    assert.ok(existsSync(new URL('jiufang-corner/'+name+'.webp',data)));
    if(name==='corner-foliage')continue;
    const node=group.getObjectByName('转角住宅立面 · '+name);
    assert.ok(node,name);
    assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));
  }
  group.updateMatrixWorld(true);
  const origin=new THREE.Vector3(7478.57,1.72,-1304.81);
  for(const bearing of [-20,-13,-3,4,12]){
    const radians=bearing*Math.PI/180;
    const ray=new THREE.Raycaster(origin,new THREE.Vector3(Math.sin(radians),.17,-Math.cos(radians)).normalize());
    const [first]=ray.intersectObject(group,true);
    assert.ok(first.distance>58&&first.distance<100);
    assert.match(first.object.name,/转角住宅立面/);
  }
});
