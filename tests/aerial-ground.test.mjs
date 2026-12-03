import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {wgsToWorld} from '../public/src/ui/coordinates.js';

const dir=new URL('../public/data/aerial-ground/',import.meta.url);
const records=JSON.parse(readFileSync(new URL('index.json',dir),'utf8'));
const at=(p,level)=>records.tiles.some(({level:l,bounds:[x,z,e,s]})=>l===level&&p[0]>=x&&p[0]<=e&&p[1]>=z&&p[1]<=s);

test('上海主城区与飞行走廊使用相同的经纬度，市域远处保留卫星底图',()=>{
  assert.equal(records.crs,'EPSG:4490');
  for(const xy of [[7372,-1475],[7335,-1997],[7520,-1928],[-82,24]])assert.ok(at(xy,18));
  assert.ok(at([3500,-650],16));
  const island=wgsToWorld(121.3805,31.649556);
  assert.ok(at(island,13));assert.ok(at(island,9));assert.equal(at(island,18),false);
  assert.ok(records.levels[18][0]<.52&&records.levels[18][1]<.60);
  assert.equal(records.year,2026);assert.equal(records.satellite.year,2025);
});

test('每张地面影像离线存在，裁切边界及相邻高低层的比例匹配',()=>{
  assert.equal(new Set(records.tiles.map(t=>t.file)).size,records.tiles.length);
  for(const tile of records.tiles){
    const url=new URL(tile.file,dir);assert.ok(statSync(url).size>2000,tile.file);
    const [x,z,e,s]=tile.bounds;
    if(tile.level!==9){
      const [east,north]=records.levels[tile.level];
      assert.ok(Math.abs((e-x)/records.pixels-east)<.00001);
      assert.ok(Math.abs((s-z)/records.pixels-north)<.00001);
    }
  }
});
