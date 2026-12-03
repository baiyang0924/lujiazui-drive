import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import gcoord from '../public/vendor/gcoord-1.0.8.js';
import {nearestPanorama, panoramaUrl, panoramaForBuilding} from '../public/src/ui/online-street.js';
import {wgsToWorld} from '../public/src/ui/coordinates.js';
const points=JSON.parse(fs.readFileSync(new URL('../public/data/jiufang-online.json',import.meta.url)));
test('保存的是百度街道全景分享链接，游戏使用实际机位而非查询坐标',()=>{
  const ids = new Set();
  for(const point of points) {
    const link=new URL(point.url), params=new URLSearchParams(link.hash.slice(1));
    assert.equal(link.origin,'https://map.baidu.com');
    assert.equal(params.get('panotype'),'street');
    const id=params.get('panoid');
    assert.ok(id && params.get('pid')===id && !ids.has(id));
    ids.add(id);
    const center=link.pathname.slice(2).split(',').slice(0,2).map(Number);
    const [x,z]=wgsToWorld(...gcoord.transform(center,gcoord.BD09MC,gcoord.WGS84));
    assert.ok(Math.hypot(x-point.x,z-point.z)<.015);
    const directed=new URL(panoramaUrl(point,-Math.PI/2));
    assert.equal(new URLSearchParams(directed.hash.slice(1)).get('heading'),'270.00');
    assert.ok(directed.pathname.endsWith('-270.00h'));
  }
  assert.equal(nearestPanorama(points,{x:0,z:0}),null);
  assert.ok(nearestPanorama(points,{x:7637,z:-1702},20));
  assert.ok(nearestPanorama(points,{x:7437,z:-1233},20));
});
test('只从射线未被楼体遮住的机位朝向所选墙面',()=>{
  const target={footprint:[[0,0],[12,0],[12,10],[0,10]]};
  const blocked={x:6,z:-5},open={x:22,z:5};
  const collision={blocked:(x,z)=> x>=0&&x<=12&&z>=-4&&z<=10};
  const hit=panoramaForBuilding([blocked,open],target,collision);
  assert.equal(hit.point,open);assert.ok(Math.abs(hit.heading+Math.PI/2)<1e-9);
  assert.equal(panoramaForBuilding([blocked],target,collision),null);
  assert.equal(panoramaForBuilding([{x:1000,z:-500}],target,collision),null);
});
