import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const cloud = file => gunzipSync(readFileSync(new URL('../public/data/jinyang-splats/'+file+'.splat.gz',import.meta.url)));
test('金杨三个地点共用米制街区模型，三处近景各有独立的非平面高斯',()=>{
  for(const [name,min] of [['district',3000000],['clock',900000],['crossing',800000],['crown',600000]]){
    const data=cloud(name);
    assert.equal(data.length%32,0);
    const count=data.length/32;
    assert.ok(count>min);
    const depths=[];
    for(let i=0;i<count;i+=599){
      const offset=i*32;
      const xyz=[0,4,8].map(j=>data.readFloatLE(offset+j));
      assert.ok(xyz.every(Number.isFinite));
      assert.ok([12,16,20].every(j=>data.readFloatLE(offset+j)>0));
      assert.ok(data[offset+27]>0);
      const rotation=[28,29,30,31].map(j=>(data[offset+j]-128)/128);
      assert.ok(Math.abs(Math.hypot(...rotation)-1)<.018);
      depths.push(name==='district'?xyz[1]:-xyz[2]);
    }
    assert.ok(Math.max(...depths)-Math.min(...depths)>(name==='district'?30:1));
  }
});
