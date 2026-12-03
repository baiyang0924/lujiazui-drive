import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,TextureLoader,Texture} from '../public/vendor/three.module.js';
import {addJiufangFacades} from '../public/src/world/jiufang-facades.js';

const json = async rel=>JSON.parse(await readFile(new URL(rel,import.meta.url),'utf8'));
const [data,world,survey] = await Promise.all([json('../public/data/jiufang-facades/facades.json'),json('../public/data/jinyang/world.json'),json('../public/data/jiufang-survey/survey.json')]);
const patches=new Map(survey.buildings.filter(x=>x.patch).map(x=>[x.id,x.patch]));
const removed=new Set(survey.removals||[]);
world.buildings=world.buildings.filter(b=>!removed.has(b.id)).map(b=>({...b,...patches.get(b.id)})).concat(survey.additions||[]);
const signedArea=ring=>Math.abs(ring.reduce((sum,a,i)=>{const b=ring[(i+1)%ring.length];return sum+a[0]*b[1]-a[1]*b[0];},0))/2;

test('九街坊住宅分级、分面屋顶与地图实际占地对齐',()=>{
  assert.equal(new Set(data.buildings.map(x=>x.id)).size,data.buildings.length);
  assert.ok(data.buildings.length>=55);
  const matches=data.buildings.filter(b=>b.modelEvidence==='gate-photo-match');
  assert.deepEqual(matches.map(m=>m.photoMatch.gate).sort(),['757','785']);
  assert.ok(data.buildings.filter(b=>b.roofPixelCount>=3).length>=25);
  for(const b of data.buildings){
    const geo=world.buildings.find(x=>x.id===b.id);
    assert.ok(geo&&geo.type==='apartments');
    assert.ok(Math.abs(signedArea(geo.footprint)-b.roofPlanes.reduce((s,r)=>s+signedArea(r),0))<.45,b.id);
    assert.equal(b.height,geo.height);
    assert.ok(b.roofPlanes.flat().every(p=>p[2]>=0&&p[2]<=1));
    assert.ok(b.floorCount>=3&&b.evidence&&b.sourceIds.length);
    assert.equal(b.doorNumber,null);
  }
});

test('住宅构件在正常 Three.js 接口生成，每套入口照片都有独立三维几何',async()=>{
  const orig=TextureLoader.prototype.loadAsync;
  TextureLoader.prototype.loadAsync=async()=>new Texture();
  try{
    const scene=new Group();
    const result=await addJiufangFacades(scene,world,data);
    assert.ok(result.children.length<95);
    const meshes=id=>result.children.filter(x=>x.name.includes(id));
    assert.equal(meshes('w759951883').filter(n=>n.name.endsWith('sign')).length,1);
    assert.equal(meshes('w742851913').filter(n=>n.name.endsWith('sign')).length,0);
    for(const id of ['w759951883','w742851913']){
      assert.ok(meshes(id).find(n=>n.name.endsWith('paint')).geometry.attributes.position.count>9000);
      assert.ok(meshes(id).find(n=>n.name.endsWith('windows')).geometry.attributes.position.count>600);
    }
    for(const mesh of result.children){
      assert.ok(Number.isFinite(mesh.geometry.boundingSphere.radius));
      assert.equal(mesh.geometry.attributes.position.count,mesh.geometry.attributes.uv.count);
    }
  }finally{TextureLoader.prototype.loadAsync=orig;}
});
