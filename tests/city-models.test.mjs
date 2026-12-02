import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const base=new URL('../public/data/city-models/',import.meta.url);
async function readModel(name){
  const bytes=await readFile(new URL(name,base));
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const meta=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.ok(meta.buffers.every(b=>!b.uri),'几何体应随离线文件内嵌');
  assert.ok((meta.images||[]).every(im=>Number.isInteger(im.bufferView)),'纹理应随文件内嵌');
  return meta;
}

test('26 座导入建筑均能离线解析，四大地标的总高与地图一致',async()=>{
  const artists=await readModel('artist-landmarks.glb'),flight=await readModel('flightgear.glb');
  assert.equal(artists.meshes.length,3);assert.equal(flight.meshes.length,23);
  const world=JSON.parse(await readFile(new URL('../public/data/world.json',import.meta.url)));
  for(const landmark of world.landmarks){
    const model=landmark.type==='jinmao'?flight:artists;
    const mesh=model.meshes.find(m=>m.name===landmark.name);
    assert.ok(mesh,landmark.name+'须使用导入模型');
    const attrs=mesh.primitives.map(p=>model.accessors[p.attributes.POSITION]);
    const low=Math.min(...attrs.map(a=>a.min[1])),high=Math.max(...attrs.map(a=>a.max[1]));
    assert.ok(Math.abs(low)<.02);
    assert.ok(Math.abs(high-landmark.height)<.02);
    for(const [component,axis] of [[0,0],[1,2]]){
      const v=landmark.position[component];
      assert.ok(Math.min(...attrs.map(a=>a.min[axis]))<=v && Math.max(...attrs.map(a=>a.max[axis]))>=v);
    }
  }
});

test('每个配准单体均能回溯到上游署名模型，开放源档可用',async()=>{
  const alignment=JSON.parse(await readFile(new URL('alignment.json',base)));
  const credits=JSON.parse(await readFile(new URL('credits.json',base)));
  assert.equal(alignment.length,23);
  for(const item of alignment){
    assert.ok(item.outlineIoU>=.6 && item.outlineIoU<=1);
    assert.ok(credits.some(c=>c.name===item.source && c.author==='Julien Nguyen' && c.license==='GPL-2.0'));
  }
  assert.equal(credits.filter(c=>c.license==='CC BY 4.0').length,3);
  const archive=await readFile(new URL('flightgear-source.zip',base));
  assert.equal(archive.subarray(0,2).toString(),'PK');
});

test('四张建筑原片及其六份离线派生材质均有逐图署名和可读取的 WebP 文件',async()=>{
  const sources=JSON.parse(await readFile(new URL('civic-photo-sources.json',base)));
  const textures=new Set();
  for(const row of sources){
    assert.ok(row.author && row.changes && row.capture);
    assert.equal(new URL(row.source).hostname,'commons.wikimedia.org');
    assert.equal(new URL(row.licenseUrl).hostname,'creativecommons.org');
    for(const name of row.adaptations){
      assert.ok(!textures.has(name));textures.add(name);
      const file=await readFile(new URL(name,base));
      assert.equal(file.toString('ascii',0,4),'RIFF');
      assert.equal(file.toString('ascii',8,12),'WEBP');
      assert.equal(file.readUInt32LE(4)+8,file.length);
    }
  }
  assert.equal(sources.length,4);
  assert.equal(textures.size,6);
});
