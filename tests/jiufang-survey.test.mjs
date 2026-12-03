import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyJiufangSurvey} from '../public/src/world/jiufang-boundary.js';
import {createCollisionMap} from '../public/src/player/collision.js';
import {gatePoint} from '../public/src/world/jiufang-gate.js';

async function input(){
  const [world,survey]=await Promise.all(['jinyang/world.json','jiufang-survey/survey.json'].map(async file=>
    JSON.parse(await readFile(new URL('../public/data/'+file,import.meta.url),'utf8'))));
  return {world,survey};
}
test('建筑审计同时修改地图、三维与碰撞使用的同一组建筑；反复调用不会重复添加',async()=>{
  const {world,survey}=await input();
  const old=world.buildings.length;
  applyJiufangSurvey(world,survey);
  applyJiufangSurvey(world,survey);
  const active=new Map(world.buildings.map(b=>[b.id,b]));
  assert.equal(active.size,old-survey.removals.length+survey.additions.length);
  assert.equal(survey.buildings.length,88);
  assert.equal(world.roads.filter(r=>r.id==='jy-access757').length,1);
  assert.equal(survey.gates.find(g=>g.id==='757').roadId,'jy-access757');
  assert.equal(active.get('jy-562dff7d-1942-4209-81a1-e9efab235b71').type,'retail');
  for(const id of survey.removals)assert.equal(active.has(id),false);
  for(const record of survey.buildings)assert(active.has(record.id));
  assert.equal(active.get('w759951875').height,17);
  assert.equal(active.get('w759951875').levels,6);
  assert.equal(active.get('shi-jiufang-1416057').height,17.2);
  const stem=active.get('jy-d03f0f20-0764-484a-8b86-2331f1ac5e22');
  assert.deepEqual(stem.footprint,survey.buildings.find(b=>b.id===stem.id).patch.footprint);
  assert(survey.unmatched.some(x=>x.sourceOrdinal===133103));
  const c=createCollisionMap(world,{openEdges:true});
  assert(c.blocked(...active.get('shi-jiufang-1416057').position,.3,1.6,0));
});
test('七段围界与三座门的位置相符，车辆和行人可沿入口轴线进入',async()=>{
  const {world,survey}=await input();
  assert.equal(survey.walls.length,7);
  assert.equal(survey.wallLengthM,311.1);
  assert.equal(survey.addresses.join('/'),'685/757/785');
  applyJiufangSurvey(world,survey);
  const c=createCollisionMap(world,{openEdges:true});
  for(const gate of survey.gates){
    assert(gate.roadId&&gate.source&&gate.precision);
    for(let meter=-3;meter<=3;meter+=.4){
      const [x,z]=gatePoint(gate,gate.id==='785'?-1:0,meter);
      assert.equal(c.blocked(x,z,.28,.8,0),false);
      for(const wall of survey.walls){
        const [[ax,az],[bx,bz]]=wall.p,dx=bx-ax,dz=bz-az;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
        assert(Math.hypot(x-ax-dx*t,z-az-dz*t)>3.1,gate.id+' / '+wall.id);
      }
    }
  }
});

