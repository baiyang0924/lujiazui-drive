import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from '../public/vendor/three.module.js';
import {buildJinyangCanopy} from '../public/src/world/jinyang-canopy.js';

test('简化数据无需浏览器或图集，每棵遥感树冠自底部至顶部封闭',()=>{
  const group=new Group();
  buildJinyangCanopy(group,[]);
  buildJinyangCanopy(group,[[0,0,-1,3],null]);
  assert.equal(group.children.length,0);
  buildJinyangCanopy(group,[[100,100,8.1,10.5],[118,115,6.2,7.4]]);
  const crown=group.children.find(m=>m.name.endsWith('立体树冠'));
  const stem=group.children.find(m=>m.isInstancedMesh);
  assert.equal(stem.count,2);assert.equal(crown.material.map,null);
  const geo=crown.geometry,segments=new Map();
  for(let i=0;i<geo.index.count;i+=3){
    const a=geo.index.getX(i),b=geo.index.getX(i+1),c=geo.index.getX(i+2);
    for(const [left,right] of [[a,b],[b,c],[c,a]]){
      const id=Math.min(left,right)+','+Math.max(left,right);
      segments.set(id,(segments.get(id)||0)+1);
    }
  }
  assert([...segments.values()].every(n=>n===2));
  geo.computeBoundingBox();
  assert(Math.abs(geo.boundingBox.max.y-8.1)<.001);
});

test('沿街修模移除树位以后，剩余树冠继续使用各自的影像格',()=>{
  const group=new Group();
  buildJinyangCanopy(group,[[100,100,8.1,10.5,4327],[118,115,6.2,7.4,32]]);
  const uv=group.children.find(m=>m.name.endsWith('立体树冠')).geometry.getAttribute('uv');
  const midpoint=uv.count/2;
  for(const [vertex,slot] of [[0,4327],[midpoint,32]]){
    assert.equal(Math.floor(uv.getX(vertex)*64),slot%64);
    assert.equal(Math.floor((1-uv.getY(vertex))*68),Math.floor(slot/64));
  }
});