import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyJiufangSurvey} from '../public/src/world/jiufang-boundary.js';
import {createCollisionMap} from '../public/src/player/collision.js';
import {barrierFootprints} from '../public/src/world/jiufang-barriers.js';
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
test('围界与三座门的位置相符，车辆和行人可沿入口轴线进入',async()=>{
  const {world,survey}=await input();
  assert(survey.wallLengthM>800);
  assert(survey.walls.filter(w=>w.kind==='ashlar-grille').length>=3);
  world.landmarkObstacles=survey.walls.filter(w=>w.construction==='street-observed').flatMap(barrierFootprints);
  assert.equal(survey.addresses.join('/'),'685/757/785');
  applyJiufangSurvey(world,survey);
  const c=createCollisionMap(world,{openEdges:true});
  for(const gate of survey.gates){
    assert(gate.roadId&&gate.source&&gate.precision);
    for(let meter=-3;meter<=3;meter+=.4){
      const [x,z]=gatePoint(gate,gate.id==='785'?-1:0,meter);
      assert.equal(c.blocked(x,z,.28,.8,0),false);
      for(const wall of survey.walls)for(let i=1;i<wall.p.length;i++){
        const [ax,az]=wall.p[i-1],[bx,bz]=wall.p[i],dx=bx-ax,dz=bz-az;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
        assert(Math.hypot(x-ax-dx*t,z-az-dz*t)>3.1,gate.id+' / '+wall.id);
      }
    }
  }
});


test('逐折线实墙和实体人行栏保留平行车道、商场斑马线与检视点的通行空间',async()=>{
  const {world,survey}=await input();
  applyJiufangSurvey(world,survey);
  const field=[...survey.walls.filter(w=>w.construction==='street-observed'),...survey.curbRails];
  world.landmarkObstacles=field.flatMap(barrierFootprints);
  const c=createCollisionMap(world,{openEdges:true});
  for(const f of field){
    for(const obstacle of barrierFootprints(f)){
      const [x,z]=obstacle.footprint.reduce(([x,z],[px,pz])=>[x+px/4,z+pz/4],[0,0]);
      assert(c.blocked(x,z,.2,.45,0),f.id+' 实体不应可穿过');
    }
  }
  for(const spot of survey.wallViews)assert(!c.blocked(spot.x,spot.z,.28,.4,0),spot.id+' 检视点应可站立');
  for(const id of ['w1174263096','w759951873']){
    const way=world.roads.find(r=>r.id===id);
    for(const [x,z] of way.points)for(const f of field.filter(r=>r.kind==='ashlar-grille')){
      const railWorld={meta:world.meta,landmarkObstacles:barrierFootprints(f)};
      assert(!createCollisionMap(railWorld,{openEdges:true}).blocked(x,z,1,.13,0),f.id+' 侵入平行车道中心');
    }
  }
  // 685弄西侧门房通道及久金广场人行横道的路缘落点。
  for(const [x,z] of [[7342.75,-1669.05],[7502.69,-1958.22]]){
    assert(!c.blocked(x,z,1.04,.3,0),'门口或过街坡道被封住 '+[x,z]);
  }
});
