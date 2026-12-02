import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareMedianGardens,hasMedianPlanting} from '../public/src/world/median-gardens.js';
const folder=new URL('../public/data/median-gardens/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,folder)));
const data=read('geometry.json');
function inside(x,z,ring){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)hit=!hit;
  }
  return hit;
}
test('保留原图绘出的 52 条树列与 5 条绿篱，推定树位避开已有种植',()=>{
  assert.equal(new Set(data.mapped.filter(m=>m.type==='row').map(m=>m.id)).size,52);
  assert.equal(new Set(data.mapped.filter(m=>m.type==='hedge').map(m=>m.id)).size,5);
  const world={};prepareMedianGardens(world,data);
  const p=data.trees.find(p=>p[3]==='brace');
  assert.equal(hasMedianPlanting(world,p[0],p[1]),true);
  assert.equal(hasMedianPlanting(world,900,800),false);
  assert.ok(data.trees.filter(p=>p[3]==='brace').length>=18);
  for(let i=0;i<data.trees.length;i++){
    const a=data.trees[i];
    assert.ok(data.trees.slice(i+1).every(p=>Math.hypot(a[0]-p[0],a[1]-p[1])>4.86));
  }
});
test('分隔绿带不占用已有机动车路面，陆家嘴环路交叉口保有连续通行空间',()=>{
  const dataRoad=JSON.parse(fs.readFileSync(new URL('../road-surfaces/geometry.json',folder)));
  const surfaces=['avenue','east','ring','junction','pavement_03','asphalt_04'].flatMap(k=>dataRoad.surfaces[k]??[]);
  const masks=surfaces.map(poly=>{
    const outline=poly[0],xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]);
    return {poly,x1:Math.min(...xs),x2:Math.max(...xs),z1:Math.min(...zs),z2:Math.max(...zs)};
  });
  for(const bed of data.beds){
    for(const [x,z,nx,nz,w] of bed.sections){
      for(const offset of [-.45,0,.45]){
        const px=x+nx*w*offset,pz=z+nz*w*offset;
        assert.ok(!masks.some(({poly,x1,x2,z1,z2})=>px>x1&&px<x2&&pz>z1&&pz<z2&&inside(px,pz,poly[0])&&!poly.slice(1).some(h=>inside(px,pz,h))));
      }
    }
  }
  const west=data.beds.find(b=>b.grass==='w194474148'),east=data.beds.find(b=>b.name==='east');
  assert.ok(east.sections[0][0]-west.sections.at(-1)[0]>60);
});
test('本地六份植物及石缘图块逐项保留原片、日期和派生许可',()=>{
  const sources=read('sources.json');assert.equal(Object.keys(sources).length,6);
  for(const [name,p] of Object.entries(sources)){
    assert.equal(p.date,'2019-07-31');assert.match(p.source,/kartaview\.org\/details\/3389805\//);
    assert.equal(p.license,'CC BY-SA 4.0');assert.ok(p.author&&p.edit);
    assert.equal(fs.readFileSync(new URL(name+'.webp',folder)).toString('ascii',8,12),'WEBP');
  }
});
