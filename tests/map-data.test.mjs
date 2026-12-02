import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {project,inRing,inBuilding,buildingHeight,roadWidth,clipPolyline} from '../tools/maps/geo.mjs';
import {gcjToBd,gcjToWgs,wgsToGcj,worldToWgs,wgsToWorld} from '../public/src/ui/coordinates.js';
import {amapPolygon,convertPlace} from '../tools/fetch-amap-poi.mjs';
const w = JSON.parse(readFileSync(new URL('../public/data/world.json',import.meta.url),'utf8'));
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const bounds = w.meta.bounds;
const within = ([x,z]) => Number.isFinite(x) && Number.isFinite(z) && x>=bounds.minX && x<=bounds.maxX && z>=bounds.minZ && z<=bounds.maxZ;

test('道路、地标和黄浦江岸线覆盖约定范围',()=>{
  assert.deepEqual(w.meta.bbox,[121.488,31.233,121.508,31.248]);
  assert.deepEqual(new Set(w.landmarks.map(l=>l.type)),new Set(['pearl','shanghai','swfc','jinmao']));
  for (const name of ['世纪大道','陆家嘴环路','滨江大道']) assert.ok(w.roads.some(r=>r.name===name));
  assert.ok(w.roads.every(r=>r.points.length>=2 && r.points.every(within)));
  for (const b of [...w.buildings,...w.landmarks,...w.parks,...w.buildingParts]) {
    assert.ok(b.footprint.length>=3 && b.footprint.every(within));
    assert.ok(b.holes.every(h=>h.length>=3 && h.every(within)));
  }
  for (const v of w.water) assert.ok(v.polygons.every(r=>r.length>=3 && r.every(within)));
  const river = w.water.find(item=>item.id==='w71118583');
  assert.ok(river.polygons.some(r=>inRing(project(121.49,31.244),r)));
  assert.ok(w.landmarks.every(l=>!river.polygons.some(r=>inRing(l.position,r))));
  assert.ok(w.buildingParts.some(p=>p.height>200 && p.minHeight<p.height));
});
test('商场位置、具名地点和地图来源可以追溯',()=>{
  const malls=w.pois.filter(p=>p.category==='mall');
  assert.ok(malls.length>=3);
  for (const p of malls) assert.ok(w.buildings.some(b=>b.id===p.buildingId));
  const superbrand = malls.find(p=>p.name==='正大广场');
  assert.ok(w.pois.some(p=>p.buildingId===superbrand.id && p.category==='food'));
  assert.ok(w.pois.every(p=>within(p.position) && p.name && p.source==='OSM'));
  assert.equal(w.meta.license,'ODbL-1.0');
});
test('从高度、楼层、类型估高，路宽优先读取车道数',()=>{
  assert.deepEqual(buildingHeight({'height':'188 m','building:levels':'2'}),{height:188,heightSource:'height'});
  assert.deepEqual(buildingHeight({'building:levels':'4'}),{height:15.2,heightSource:'levels'});
  assert.deepEqual(buildingHeight({building:'office'}),{height:40,heightSource:'estimate'});
  assert.equal(roadWidth({highway:'secondary',lanes:'4'}),14);
  assert.equal(roadWidth({highway:'cycleway'}),2.5);
});
test('裁剪跨地图边线的折线并保留中庭空地',()=>{
  const square = [[0,0],[10,0],[10,10],[0,10]];
  const b={footprint:square,holes:[[[4,4],[6,4],[6,6],[4,6]]]};
  assert.equal(inBuilding([5,5],b),false);
  assert.equal(inBuilding([2,2],b),true);
  assert.deepEqual(clipPolyline([[-2,5],[11,5],[11,7],[4,7]],{minX:0,maxX:10,minZ:0,maxZ:10}),[[[0,5],[10,5]],[[10,7],[4,7]]]);
});
test('东方明珠、地图中心和四角的坐标往返小于一米',()=>{
  for (const point of [[0,0],[-260.74,-153.92],[-950,825],[950,-825],[950,825],[-950,-825]]) {
    const ll=worldToWgs(...point);
    assert.ok(distance(point,wgsToWorld(...ll))<0.1);
    const gcj = wgsToGcj(...ll);
    assert.ok(distance(point,wgsToWorld(...gcjToWgs(...gcj)))<1);
  }
  const bd = gcjToBd(...wgsToGcj(116.403988,39.914266));
  assert.ok(distance(bd,[116.4166156,39.9219658])<0.000001);
});
test('高德按闭合的偏移坐标多边形检索，合并地点时保留归属和照片来源',()=>{
  const polygon = amapPolygon(w.meta.bbox).split('|');
  assert.equal(polygon.length,5);
  assert.equal(polygon[0],polygon[4]);
  assert.notEqual(polygon[0],w.meta.bbox[0]+','+w.meta.bbox[3]);
  const mall=w.pois.find(p=>p.name==='正大广场');
  const point = {id:'fixture',name:mall.name,type:'购物服务;商场',typecode:'060100',location:wgsToGcj(...worldToWgs(...mall.position)).join(','),photos:[{url:'https://example.org/p.jpg'}]};
  const place=convertPlace(point,w);
  assert.equal(place.buildingId,mall.buildingId);
  assert.equal(place.osmId,mall.id);
  assert.equal(place.category,'mall');
  assert.equal(place.source,'高德地图');
  assert.equal(place.photo,'https://example.org/p.jpg');
  assert.equal(convertPlace({...point,location:'0,0'},w),null);
  assert.equal(convertPlace({...point,photos:[{url:'javascript:bad'}]},w).photo,null);
});
