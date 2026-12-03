import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,TextureLoader,Texture} from '../public/vendor/three.module.js';
import {addJiufangFacades} from '../public/src/world/jiufang-facades.js';
import {roofUV} from '../public/src/world/jiufang-roof-imagery.js';

const read=async file=>JSON.parse(await readFile(new URL('../public/data/'+file,import.meta.url),'utf8'));
const [index,data,world,survey,source]=await Promise.all([
  'jiufang-roofs/index.json','jiufang-facades/facades.json','jinyang/world.json',
  'jiufang-survey/survey.json','aerial-ground/index.json'
].map(read));

test('53 栋各自取样本址瓦面，6 栋逐栋记录未采用影像的原因',()=>{
  assert.equal(Object.keys(index.buildings).length,53);
  assert.equal(Object.keys(index.withheld).length,6);
  assert.deepEqual(new Set([...Object.keys(index.buildings),...Object.keys(index.withheld)]),new Set(data.buildings.map(b=>b.id)));
  assert.equal(index.year,source.year);
  assert.deepEqual(index.nativeMeters,source.levels['18']);
  const tiles=new Map(source.tiles.filter(t=>t.level===18).map(t=>[t.file,t.bounds]));
  const occupied=new Uint8Array(index.atlas[0]*index.atlas[1]);
  for(const record of data.buildings){
    const house=index.buildings[record.id];
    if(!house){assert.ok(index.withheld[record.id].length>=10);continue;}
    assert.ok(house.retained>=.5 && house.retained<=1);
    const [x,y,w,h]=house.rect,[a,b]=house.axis;
    for(let v=y;v<y+h;v++)for(let u=x;u<x+w;u++)assert.equal(occupied[v*index.atlas[0]+u]++,0);
    const offset=house.offset;
    const gx=house.center[0]+offset[0]*a-offset[1]*b;
    const gz=house.center[1]+offset[0]*b+offset[1]*a;
    assert.ok(house.source.map(file=>tiles.get(file)).some(t=>t && gx>=t[0] && gx<t[2] && gz>=t[1] && gz<t[3]));
    for(const [east,south] of record.roofPlanes.flat()){
      const [u,v]=roofUV(east,south,house,index);
      assert.ok(u*index.atlas[0]>=x && u*index.atlas[0]<x+w);
      assert.ok((1-v)*index.atlas[1]>=y && (1-v)*index.atlas[1]<y+h);
    }
  }
});

test('同一套坡面几何保留近景瓦片坐标，并携带独立屋面坐标',async()=>{
  const patches=new Map(survey.buildings.filter(b=>b.patch).map(b=>[b.id,b.patch]));
  const district={...world,buildings:world.buildings.map(b=>({...b,...patches.get(b.id)})).concat(survey.additions??[])};
  const original=TextureLoader.prototype.loadAsync;
  TextureLoader.prototype.loadAsync=async()=>new Texture();
  try{
    const texture=new Texture();
    const scene=await addJiufangFacades(new Group(),district,data,{index,texture});
    const roofs=scene.children.filter(m=>m.geometry?.getAttribute('roofCoord'));
    assert.ok(roofs.length>1 && roofs.length<25);
    assert.ok(roofs.some(m=>m.name.endsWith('aerialObservedRoof')));
    const total=roofs.reduce((sum,m)=>{
      const a=m.geometry.attributes;
      assert.equal(a.position.count,a.uv.count);
      assert.equal(a.uv.count,a.roofCoord.count);
      assert.ok(m.castShadow && m.receiveShadow);
      return sum+a.position.count;
    },0);
    assert.ok(total>700);
    assert.equal(district.jiufangRoofImagery,index);
  }finally{TextureLoader.prototype.loadAsync=original;}
});
