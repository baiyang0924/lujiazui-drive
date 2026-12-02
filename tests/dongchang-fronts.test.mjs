import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as THREE from '../public/vendor/three.module.js';
import {addDongchangFronts} from '../public/src/world/dongchang-fronts.js';

const base=new URL('../public/data/dongchang-fronts/',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('index.json',base)));
const world=JSON.parse(await readFile(new URL('../public/data/world.json',import.meta.url)));
const survey=JSON.parse(await readFile(new URL('../public/data/survey-heights.json',import.meta.url)));
for(const building of world.buildings) {
  const entry=survey.heights[building.id];
  if(entry){building.height=entry.meters;building.heightSource='CNBH 2020';}
}

test('东昌路三排真实底商的瓦片连续、两处巷口留空，全部采集帧可追溯',async()=>{
  assert.deepEqual(catalog.sources.map(s=>s.frame),Array.from({length:57},(_,i)=>59+i));
  assert.equal(catalog.license,'CC BY-SA 4.0');
  for(const s of catalog.sources){
    assert.equal(s.date,'2019-12-23');
    assert.equal(s.url,'https://kartaview.org/details/3392481/'+s.frame);
    assert.ok(s.original.startsWith('https://')&&Number.isFinite(s.lon)&&Number.isFinite(s.lat));
  }
  let meters=0;const spans=[];
  for(const section of catalog.sections){
    assert.ok(section.names.length>=9&&section.frames.length>=11);
    assert.equal(section.pairs.length,section.frames.length-1);
    assert.ok(section.pairs.every(p=>p.inliers>=5&&p.shift<0));
    const end=section.tiles.reduce((last,tile)=>{
      assert.equal(tile.start,last);assert.ok(tile.end>last&&tile.width<=4096&&tile.height>600);return tile.end;
    },0);assert.equal(end,1);
    assert.ok(section.east[0]>section.west[0]);
    spans.push([section.west[0],section.east[0]]);
    meters+=Math.hypot(section.east[0]-section.west[0],section.east[1]-section.west[1]);
    for(const name of [...section.tiles.map(t=>t.file),catalog.upper[section.key].file]){
      const data=await readFile(new URL(name,base));
      assert.equal(data.toString('ascii',8,12),'WEBP');assert.ok(data.length>9000);
    }
  }
  assert.ok(meters>160&&meters<190);
  spans.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<spans.length;i++)assert.ok(spans[i][0]-spans[i-1][1]>4);
});

test('正常东昌路场景模块按真实建筑与楼高贴面，保留每处来源，并支持重复载入',async t=>{
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>catalog}));
  t.mock.method(THREE.TextureLoader.prototype,'loadAsync',async function(url){
    assert.equal((await readFile(new URL(url))).toString('ascii',8,12),'WEBP');
    return new THREE.Texture();
  });
  const scene=new THREE.Scene();
  const group=await addDongchangFronts(scene,world);
  assert.equal(await addDongchangFronts(scene,world),group);
  assert.equal(scene.children.filter(c=>c===group).length,1);
  const meshes=group.children.filter(m=>m.userData.building);
  assert.equal(meshes.length,6);
  for(const mesh of meshes){
    const b=world.buildings.find(b=>b.id===mesh.userData.building);
    assert.ok(mesh.userData.source.url.startsWith('https://kartaview.org/details/3392481/'));
    mesh.geometry.computeBoundingBox();
    const {min,max}=mesh.geometry.boundingBox;
    assert.ok(min.y>=0&&max.y<=b.height+.01&&max.y>=b.height-.5);
    for(const v of mesh.geometry.getAttribute('position').array)assert.ok(Number.isFinite(v));
    assert.ok(mesh.geometry.groups.every(g=>g.materialIndex<mesh.material.length));
  }
  assert.equal(meshes.find(m=>m.userData.building===catalog.courtyard.building).userData.frames[0],111);
});

