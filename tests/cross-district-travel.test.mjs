import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {createController} from '../public/src/player/controller.js';
import {createCollisionMap} from '../public/src/player/collision.js';
import {createAerial} from '../public/src/ui/aerial.js';
import {wgsToWorld,worldToWgs} from '../public/src/ui/coordinates.js';
import {tileAt,tileBounds,inBounds} from '../public/src/world/city-stream.js';

const world={meta:{bounds:{minX:-100,minZ:-100,maxX:100,maxZ:100},cityTile:true},
  landmarks:[],buildings:[{height:4,footprint:[[12,13],[18,13],[18,21],[12,21]]}],
  roads:[{id:'r',type:'residential',width:6,points:[[-80,-10],[80,-10]]},
    {id:'b',type:'residential',width:6,bridge:true,points:[[-50,50],[50,50]]}],
  water:[{polygons:[[[-20,30],[20,30],[20,70],[-20,70]]]}]};
test('跨越细图区图框可走，在真实建筑和水岸前停；河桥准许通行',()=>{
  const c=createCollisionMap(world,{openEdges:true});
  assert.equal(c.blocked(101,5),false);assert.equal(c.blocked(14,15),true);
  assert.equal(c.blocked(0,55),true);assert.equal(c.blocked(0,50),false);
  assert.equal(c.findParking(900,900,0,{roadOnly:true,maxDistance:40}),null);
});
test('远离原车可在道路召回同一辆车，驶离后可正常下车',()=>{
  const controller=createController({scene:new T.Scene(),camera:new T.PerspectiveCamera(),canvas:new EventTarget(),world});
  controller.setActive(true);
  assert.ok(controller.locate(48,10,1.2));const start=controller.getState();
  assert.ok(Math.hypot(start.carX-start.x,start.carZ-start.z)>20);
  const driving=controller.summonCar();assert.equal(driving.mode,'drive');assert.equal(driving.z,-10);
  controller.setKey('KeyW',true);for(let i=0;i<60;i++)controller.update(1/60);
  assert.ok(controller.getState().speed>3);
  assert.ok(controller.interact());assert.equal(controller.getState().mode,'walk');controller.dispose();
});
test('无人机越过两区之间的空档，在高空仍可升高；松键和退出停止移动',()=>{
  const drone=createAerial(new EventTarget(),new T.PerspectiveCamera());
  drone.start({x:910,z:0,heading:Math.PI/2,tilt:0,altitude:35});
  drone.setKey('KeyW',true);drone.setKey('ShiftLeft',true);
  for(let i=0;i<2600;i++)drone.tick(1/60);
  assert.ok(drone.getState().x>8500);assert.equal(drone.getState().altitude,35);
  drone.clear();drone.setKey('KeyE',true);for(let i=0;i<1200;i++)drone.tick(1/60);
  assert.ok(drone.getState().altitude>900);
  drone.clear();const mid=drone.getState();drone.tick(.3);assert.equal(drone.getState().x,mid.x);
  drone.stop();assert.equal(drone.setKey('KeyW',true),false);
});
test('金桥路站和异地传送目标落入其实际离线矢量瓦片',()=>{
  for(const [lon,lat] of [[121.577569,31.258811],[121.265,31.37],[121.498,31.2405]]){
    const [x,z]=wgsToWorld(lon,lat);const bounds=tileBounds(...tileAt(x,z));
    assert.ok(inBounds({x,z},bounds));const geo=worldToWgs(x,z);
    assert.ok(Math.hypot(geo[0]-lon,geo[1]-lat)<1e-10);
  }
});
