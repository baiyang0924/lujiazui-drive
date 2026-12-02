import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import * as THREE from '../public/vendor/three.module.js';
import {buildBridgeStructures,dragonCoordinates} from '../public/src/world/nanpu-structures.js';
const read=p=>JSON.parse(fs.readFileSync(new URL('../public/data/'+p,import.meta.url)));
const sites=read('shanghai-bridges/network.json').sites;
test('主跨双塔对准专题路网，主塔150m，斜索及竖索共180根，两种行车方向均有原图题字',()=>{
  const site=sites.find(s=>s.id==='nanpu'),g=buildBridgeStructures(new THREE.Scene(),site),info=g.userData.structure;
  assert.equal(info.cableCount,180);assert.equal(info.span,423);assert.deepEqual(info.heights,[150,150]);
  g.updateMatrixWorld(true);
  const labels=g.children.filter(m=>m.name==='南浦大桥 · 实拍题字');
  assert.equal(labels.length,4);
  const stations=labels.map(m=>m.geometry.attributes.position.getX(0)).sort((a,b)=>a-b);
  assert.ok(Math.abs((stations[2]+stations[3]-stations[0]-stations[1])/2-423)<.005);
  const local=new THREE.Vector3(211.5,150,0).applyMatrix4(g.matrixWorld),axis=site.anchor.axis;
  assert.ok(Math.abs(local.x-site.anchor.center[0]-211.5*axis[0])<.01);
  assert.ok(Math.abs(local.z-site.anchor.center[1]-211.5*axis[1])<.01);
  const cables=g.children.find(m=>m.name.includes('176 根斜索'));assert.ok(cables.geometry.attributes.position.count>10000);
});
test('32m盘龙柱定位在OSM实物点，几何起伏与银底铜纹有离线数据',()=>{
  const site=sites.find(s=>s.id==='yanan'),g=buildBridgeStructures(new THREE.Scene(),site);
  assert.equal(g.userData.structure.height,32);assert.equal(g.userData.structure.diameter,5);
  assert.deepEqual(g.userData.structure.coordinates,dragonCoordinates);
  assert.ok(Math.hypot(g.position.x,g.position.z)<.15);
  const mesh=g.children.find(m=>m.name.includes('实拍浮雕曲面'));assert.ok(mesh.geometry.attributes.position.count>=96*192);
  const profile=fs.readFileSync(new URL('../public/data/bridge-structures/dragon-profile.bin',import.meta.url));assert.equal(profile.length,96*192);
  assert.ok(profile.some(v=>v<30)&&profile.some(v=>v>210));
});
test('南浦与延安六幅照片逐张有作者、许可及来源，所有离线照片可用',()=>{
  const index=read('bridge-structures/photos.json');
  for(const id of ['nanpu','yanan']){
    assert.equal(index[id].length,3);
    for(const p of index[id]){
      assert.ok(p.author&&p.date&&p.title&&p.caption);assert.match(p.source,/commons.wikimedia.org/);
      assert.match(p.licenseUrl,/creativecommons.org/);assert.ok(p.width>=1200);
      const file=fs.readFileSync(new URL('../public'+p.url,import.meta.url));
      assert.equal(file.toString('ascii',8,12),'WEBP');
    }
  }
});
