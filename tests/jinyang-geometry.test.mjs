import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createJinyangFloors} from '../public/src/world/jinyang-geometry.js';
import {createCollisionMap,insideRing} from '../public/src/player/collision.js';
import {wgsToWorld} from '../public/src/ui/coordinates.js';

const data=JSON.parse(readFileSync(new URL('../public/data/jinyang/world.json',import.meta.url)));
const canopy=JSON.parse(readFileSync(new URL('../public/data/jinyang/canopy.json',import.meta.url)));
const geo=data.districtGeometry;
test('the station, mall, four canopies and canopy heights share the CBD projection',()=>{
  const [x,z]=wgsToWorld(121.5775913,31.2593229);
  const station=data.pois.find(p=>p.id==='n5306536057');
  assert.ok(station&&Math.hypot(station.position[0]-x,station.position[1]-z)<.1);
  assert.ok(data.buildings.some(b=>b.id==='w851967887'&&b.height>=18));
  assert.deepEqual(geo.exitHoods.map(p=>p.number).sort(),[1,2,3,4]);
  for(const hood of geo.exitHoods)assert.ok(!data.buildings.some(b=>b.id===hood.id));
  assert.ok(data.buildings.length>1800&&new Set(data.buildings.map(b=>b.id)).size===data.buildings.length);
  const shelter=data.buildings.find(b=>b.id==='jy-383c9d08-7b56-45a4-81fb-db4efa0e8a93');
  assert.equal(shelter.height,3.7);
  assert.equal(shelter.heightSource,'photo estimate');
  assert.equal(shelter.heightPhoto,'jinyang-bus-terminal');
  assert.ok(data.meta.heights['CNBH 2020']>900);
  assert.ok(canopy.trees.length>4000);
  assert.ok(canopy.trees.every(([px,pz,h,w])=>Number.isFinite(px+pz+h+w)&&h>=4&&h<55&&w>2));
  assert.ok(geo.surfaces.roadLocal.length>0&&geo.surfaces.walkLocal.length>0);
});
test('both directions of the canal bridge are continuously drivable with water collision intact',()=>{
  const floors=createJinyangFloors(geo.decks),collision=createCollisionMap({...data,travelFloors:floors});
  for(const id of ['w47324206','w47324212','w373200824']){
    const span=geo.decks.find(b=>b.id===id),water=Object.values(data.water);
    let overWater=0,previous=0;
    for(let i=1;i<span.p.length;i++){
      const a=span.p[i-1],b=span.p[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.45);
      for(let j=0;j<n;j++){
        const t=j/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
        const y=floors.floorAt(x,z,previous,'drive',.7);
        assert.ok(y!==null&&Math.abs(y-previous)<.13);
        assert.ok(Math.abs(y-a[2]-(b[2]-a[2])*t)<.10);
        assert.equal(floors.onBridge(x,z,y,.4),true);previous=y;
        if(water.some(w=>insideRing(x,z,w.polygons[0]))){
          assert.equal(collision.blocked(x,z,.4,y+.15,y),false);overWater++;
        }
      }
    }
    assert.ok(overWater>10);
    assert.ok(previous<.2);
  }
  const tollway=geo.decks.find(r=>r.id==='w373900041');
  const near=[...tollway.p].sort((a,b)=>Math.hypot(a[0]-7547,a[1]+2005)-Math.hypot(b[0]-7547,b[1]+2005))[0];
  assert.ok(near[2]>=9&&near[2]<=11);
  assert.equal(floors.floorAt(near[0],near[1],0,'walk'),0);
  assert.equal(floors.floorAt(near[0],near[1],near[2],'drive'),near[2]);
  assert.equal(floors.floorAt(near[0]+900,near[1]+700,near[2],'drive'),null);
});


test('six connected OSM ways join the station and the mall over a clear 1.11 km route',()=>{
  const collision=createCollisionMap(data,{openEdges:true}),waypoints=[
    ['w39752809',7540.91,-2013.61],['w1126658986',7519.7,-1989.21],['w11641426',7108.91,-1622.5],
    ['w1213062164',7105.37,-1618.32],['w1213062165',7476.34,-1316.07],['w1213091971',7485.96,-1331.71]
  ];
  let previous=[7557.52,-2034.21],length=0;
  for(const [id,x,z] of waypoints){
    const points=data.roads.find(r=>r.id===id).points;
    const index=p=>points.findIndex(q=>p[0]===q[0]&&p[1]===q[1]);
    const start=index(previous),end=index([x,z]);
    assert.ok(start>=0&&end>=0&&start!==end);
    const direction=Math.sign(end-start);
    for(let i=start;i!==end;i+=direction){
      const a=points[i],b=points[i+direction],dist=Math.hypot(a[0]-b[0],a[1]-b[1]);
      length+=dist;
      const steps=Math.ceil(dist/.5);
      for(let j=0;j<steps;j++){
        const t=j/steps;
        assert.equal(collision.blocked(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,.35),false);
      }
    }
    previous=[x,z];
  }
  assert.ok(length>1112&&length<1115);
});
