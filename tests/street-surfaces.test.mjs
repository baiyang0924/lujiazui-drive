import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {insideRing} from '../public/src/player/collision.js';
import {walkSegments,walkSurface} from '../public/src/world/skywalk.js';
import {routeMeasure} from '../public/src/ui/shanghai-bridges.js';

const data=new URL('../public/data/',import.meta.url);
const json=async file=>JSON.parse(await readFile(new URL(file,data),'utf8'));
const [roads,materials,audit,sky,network]=await Promise.all(['road-surfaces/geometry.json','road-surfaces/sources.json','building-audit.json','skywalks.json','shanghai-bridges/network.json'].map(json));

test('陆家嘴东路真实交会点只有机动车面，中央标线在交叉区域前结束',()=>{
  const [x,z]=[599.94,174.62];
  const surfaces=Object.entries(roads.surfaces).filter(([,polys])=>polys.some(([ring,...holes])=>insideRing(x,z,ring)&&!holes.some(h=>insideRing(x,z,h))));
  assert.deepEqual(surfaces.map(([key])=>key),['junction']);
  for(const [,pts] of roads.paint)for(let i=1;i<pts.length;i++){
    const [a,b]=[pts[i-1],pts[i]],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
    assert.ok(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)>5);
  }
});
test('本地实拍铺装、自行车道与普通建筑补录均保留依据',async()=>{
  for(const key of ['avenue','east','ring','junction','skywalk','dongchang-paving','century-fascia']){
    assert.ok(materials[key].source.startsWith('https://kartaview.org/'));
    assert.ok(materials[key].license.includes('BY-SA'));
    assert.ok((await stat(new URL('road-surfaces/'+key+'.webp',data))).size>1500);
  }
  assert.ok(roads.surfaces['path-asphalt'].length&&roads.surfaces['dongchang-paving'].length);
  const counts=audit.audit;
  assert.equal(counts.catalog,counts.matchedOrOverlap+counts.uncertain+counts.outlineOnly+counts.added);
  assert.equal(audit.buildings.length,counts.added);assert.equal(audit.candidateOutlines.length,counts.outlineOnly);
  const ids=new Set();
  for(const b of audit.buildings){assert.ok(b.heightPixels>=2&&b.height>=3&&b.gers&&!ids.has(b.id));ids.add(b.id);}
});
test('世纪大道连廊保留独立地表和实际相接的三处梯道',()=>{
  const bridge=sky.walkways.find(w=>w.id==='w328910842');
  const inside=walkSegments(sky.walkways);
  for(const id of ['w961638140','w961638147','w961638149']){
    const steps=sky.walkways.find(w=>w.id===id),top=steps.points.find(p=>p[2]>7),foot=steps.points.find(p=>p[2]===0);
    assert.ok(top&&foot&&bridge.points.some(p=>p[0]===top[0]&&p[1]===top[1]));
    assert.equal(walkSurface(inside,top[0],top[1],0),0);assert.equal(walkSurface(inside,top[0],top[1],7.2),7.2);
    assert.equal(walkSurface(inside,foot[0],foot[1],0),0);
  }
});
test('南浦螺旋引桥同坐标不同层的路线连续，龙柱顶承托南北高架',()=>{
  const [nanpu,yanan]=network.sites;
  const {length,at}=routeMeasure(nanpu.route);assert.ok(length>2800&&length<3000);
  assert.deepEqual(at(0),nanpu.route[0]);assert.equal(nanpu.route[0][2],8);
  for(let i=1;i<nanpu.route.length;i++){
    const p=nanpu.route[i-1],q=nanpu.route[i];
    assert.ok(Math.abs(p[2]-q[2])<=Math.hypot(q[0]-p[0],q[1]-p[1])*.08+.02);
  }
  assert.equal(nanpu.anchor.span,423);
  for(const id of ['10358632','10358638']){
    const road=yanan.roads.find(r=>r.id===id);assert.ok(road);
    const near=road.p.filter(p=>Math.hypot(p[0],p[1])<22);
    assert.ok(near.length&&near.every(p=>Math.abs(p[2]-33.25)<.05));
  }
});
