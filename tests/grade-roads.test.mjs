import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../public/vendor/three.module.js';
import {createGradeNetwork,isGradeRoad} from '../public/src/world/grade-roads.js';
import {createController} from '../public/src/player/controller.js';

const read=file=>JSON.parse(fs.readFileSync(new URL('../public/data/'+file,import.meta.url)));
const data=read('grade-roads.json'),net=createGradeNetwork(data);
const way=id=>data.ways.find(w=>w.id==='w'+id);
const join=(...ids)=>ids.flatMap((id,i)=>way(id).points.slice(i?1:0));
const d=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function fixture(){
  const world=read('world.json');world.gradeRoads=net;
  world.walkways=read('street-details.json').walkways;
  const camera=new THREE.PerspectiveCamera(60,1,.1,2000);
  const c=createController({scene:new THREE.Scene(),camera,world,canvas:new EventTarget()});
  c.setActive(true);return {c,camera};
}

test('OSM 隧道按端点连接，地表、维护封口、机动车道与步行站口分别可判定',()=>{
  const route=join('71316421','71316404','71316407');
  assert.equal(route[0][2],0);assert.equal(route.at(-1)[2],0);
  let floor=0;
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],n=Math.ceil(d(a,b)/.3);
    for(let j=1;j<=n;j++){
      const t=j/n;floor=net.sample(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,floor,'drive',1);
      assert.notEqual(floor,null);
    }
  }
  assert.ok(Math.abs(floor)<.18);
  const p=way('71316404').points[10];
  assert.equal(net.sample(p[0],p[1],0,'walk'),0);
  assert.ok(net.sample(p[0],p[1],-6.65,'drive')< -6.6);
  assert.equal(net.sample(p[0],p[1],-6.65,'walk'),null);
  assert.equal(net.sample(133.4,127.81,0,'drive'),null);
  assert.ok(isGradeRoad({gradeRoads:net},'w71316421:0'));
  assert.equal(new Set(data.ways.flatMap(w=>(w.entrances??[]).map(e=>e[2]))).size,6);
});

test('用实际车辆加速与转向驶过银城中路的入口、下穿世纪大道并从南侧驶回地面',()=>{
  const {c,camera}=fixture();
  const points=join('71316421','71316404','71316407'),a=points[0],b=points[1];
  assert.ok(c.startRoadDrive(...a.slice(0,2),Math.atan2(b[0]-a[0],a[1]-b[1])));
  let near=0,min=0,interior=false;
  for(let i=0;i<60*100;i++){
    const s=c.getState(),here=[s.x,s.z];
    while(near+1<points.length&&d(here,points[near+1])<d(here,points[near]))near++;
    if(near===points.length-1)break;
    let target=near+1;
    while(target<points.length-1&&d(here,points[target])<8)target++;
    const h=Math.atan2(points[target][0]-s.x,s.z-points[target][1]);
    const err=Math.atan2(Math.sin(h-s.heading),Math.cos(h-s.heading));
    c.setKey('KeyW',s.speed<10);c.setKey('KeyA',err<-.025);c.setKey('KeyD',err>.025);
    c.update(1/60);min=Math.min(min,s.elevation);
    if(s.elevation< -6.45&&near>34&&near<44){
      interior=true;assert.ok(camera.position.y<-.35);assert.equal(c.interact(),false);
    }
  }
  assert.ok(interior&&min< -6.4);assert.ok(near>=points.length-2,'stopped at '+near+' '+JSON.stringify(c.getState()));
  assert.ok(c.getState().elevation>-.45);c.dispose();
});

test('步行从陆家嘴站1号出入口下到地下通道，经2号口回到街面',()=>{
  const {c}=fixture(),entry=way('553692649').points,main=way('553692644').points,exit=way('553692650').points.toReversed();
  const junction=main.findIndex(p=>d(p,exit[0])<.01);assert.ok(junction>0);
  const path=[...entry,...main.slice(1,junction+1),...exit.slice(1)];
  const a=path[0],b=path[1];assert.ok(c.locate(a[0],a[1],Math.atan2(b[0]-a[0],a[1]-b[1])));
  let target=1,min=0;
  c.setKey('KeyW',true);
  for(let i=0;i<60*85;i++){
    const s=c.getState(),p=path[target];
    if(Math.hypot(s.x-p[0],s.z-p[1])<.13){
      if(++target===path.length)break;
      continue;
    }
    const h=Math.atan2(p[0]-s.x,s.z-p[1]),err=Math.atan2(Math.sin(h-s.heading),Math.cos(h-s.heading));
    c.look(err/.0043,0);c.update(1/60);min=Math.min(min,s.elevation);
  }
  assert.equal(target,path.length,'stopped '+JSON.stringify(c.getState()));assert.ok(min< -3.8);
  assert.ok(c.getState().elevation>-.18);c.dispose();
});

test('六处出入口均可走，两个地下交叉投影仅能在实际三维共用的节点转弯',()=>{
  const {c}=fixture();
  for(const w of data.ways.filter(w=>w.entrances)){
    const [x,z]=w.entrances[0],atEnd=d([x,z],w.points.at(-1))<.1;
    const points=atEnd?w.points.toReversed():w.points;
    assert.ok(c.locate(x,z,Math.atan2(points[1][0]-x,z-points[1][1]),0),'入口 '+w.entrances[0][2]);
    let prev=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      for(let j=1;j<=40;j++){
        const t=j/40;
        const sample=net.advance(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),prev,'walk',.32,w.id);
        assert.ok(sample);prev=sample.y;
      }
    }
    assert.ok(prev< -3.1);
  }
  const pair=id=>({id,kind:'bore',width:4,mode:'drive',lanes:1});
  const crossing=createGradeNetwork({ways:[
    {...pair('east'),points:[[-10,0,-6],[10,0,-6]]},
    {...pair('north'),points:[[0,-10,-6],[0,10,-6]]},
    {...pair('turn'),points:[[10,0,-6],[10,10,-6]]},
  ]});
  assert.equal(crossing.advance(0,4,-6,'drive',.5,'east'),null);
  assert.equal(crossing.advance(10,4,-6,'drive',.5,'east').id,'turn');
  assert.equal(way('436828155').points[0][2],-13.3);
  assert.equal(way('436828155').points.at(-1)[2],-6.65);
  c.dispose();
});
