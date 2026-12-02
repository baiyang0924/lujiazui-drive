import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.js';
import {inside} from '../public/src/world/geometry.js';
const file=new URL('../public/data/riverfront.json',import.meta.url);
const data=JSON.parse(await readFile(file,'utf8'));
test('陆家嘴、外滩与北外滩共用连贯的黄浦江河道，外滩建筑保留地图编号',()=>{
  assert.equal(data.river.length,1);
  const [outline]=data.river[0];
  assert.ok(inside(-895,120,outline));
  assert.ok(!inside(-681,118,outline));
  for(const name of ['上海海关','和平饭店','上海浦东发展银行','外滩中心','金光中心 (写字楼)']){
    const b=data.buildings.find(building=>building.name===name);
    assert.ok(b?.footprint.length>2&&b.id.length>1,name);
  }
});
test('两条轮渡在实际水域中往返，沿程样本不会进入陆地',()=>{
  for(const f of data.ferries.slice(0,2)){
    const route=new T.CurvePath();
    for(let i=1;i<f.points.length;i++){
      const a=f.points[i-1],b=f.points[i];
      route.add(new T.LineCurve3(new T.Vector3(a[0],0,a[1]),new T.Vector3(b[0],0,b[1])));
    }
    for(let i=0;i<=100;i++){
      const point=route.getPointAt(.075+.85*i/100);
      assert.ok(data.river.some(([outer,...holes])=>inside(point.x,point.z,outer)&&!holes.some(h=>inside(point.x,point.z,h))),f.id);
    }
  }
});
