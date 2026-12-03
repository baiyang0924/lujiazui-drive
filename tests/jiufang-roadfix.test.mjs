import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import * as THREE from '../public/vendor/three.module.js';
import {addJiufangRoadfix,hasRoadfixCrossing} from '../public/src/world/jiufang-roadfix.js';

const directory=new URL('../public/data/jiufang-roadfix/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,directory),'utf8'));

test('两处路边实拍、五个对照点、材质原片与裁切四角可相互追溯',()=>{
  const {photos,materials}=read('sources.json'),{points}=read('views.json');
  assert.equal(points.length,5);
  for(const point of points){
    assert.ok(Object.values(photos).some(row=>row.source===point.source&&row.original===point.original&&row.license==='CC BY-SA 4.0'));
    assert.ok(existsSync(new URL(point.url.split('/').at(-1),directory)));
    assert.ok(point.comparison.eyeY>1.4&&point.comparison.eyeY<2.1);
    assert.equal(point.comparison.level,0);
  }
  for(const [name,{photo,corners1250}] of Object.entries(materials)){
    assert.ok(photos[photo]?.author.includes('供稿账户'),name);
    assert.equal(corners1250.length,4);
    assert.ok(existsSync(new URL(name+'.webp',directory)),name);
  }
});

test('五个路口真实创建标线，各向信号互锁，人行灯在过渡时段保持红色',t=>{
  t.mock.method(THREE.TextureLoader.prototype,'load',()=>new THREE.Texture());
  const group=new THREE.Group();
  addJiufangRoadfix(group);
  const paint=group.getObjectByName('金杨街面 · 实景斑马线、停车线与路面箭头').geometry.getAttribute('position');
  for(const [x,z] of [[7474,-1313],[7278,-1062],[7891,-1865],[7518,-2005],[7085,-1628]]){
    let stripe=0;
    for(let i=0;i<paint.count;i++){
      if(Math.hypot(x-paint.getX(i),z-paint.getZ(i))<65)stripe++;
      assert.ok(Number.isFinite(paint.getX(i)+paint.getZ(i))&&paint.getY(i)<.3);
    }
    assert.ok(stripe>75,'缺少地面过街 '+x);
  }
  assert.ok(hasRoadfixCrossing([7476.05,-1977.16]));
  assert.equal(hasRoadfixCrossing([6997.88,-1710.33]),false);
  for(const id of ['monitor-mall','motor','cycle','name-zaozhuang','toilet','exception','jinkou-roadname']){
    const sign=group.getObjectByName('金杨街面 · 实物牌面 '+id);
    assert.ok(sign?.geometry.getAttribute('uv').count>=6,id);
  }
  const lamps=group.children.filter(o=>o.name.endsWith('信号灯'));
  const timer=t.mock.method(performance,'now',()=>0);
  const get=(p,col,walk=false)=>group.getObjectByName('金杨路口 · '+p+'-'+col+(walk?'-walk':'')+' 信号灯').material.color.getHex();
  for(const tick of [1,18,20,24,39,41]){
    timer.mock.mockImplementation(()=>tick*1000);
    for(const mesh of lamps)mesh.onBeforeRender();
    const green=[0,1].map(p=>get(p,'green')===0x23e69a);
    assert.ok(!(green[0]&&green[1]));
    if(tick===1||tick===24)assert.ok(green.some(Boolean));
    for(const p of [0,1]){
      if(green[p])assert.equal(get(1-p,'red',true),0xff2d25);
      if(tick===20||tick===41)assert.equal(get(p,'red'),0xff2d25);
    }
  }
});
