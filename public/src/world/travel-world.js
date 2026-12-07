import {Group} from '../../vendor/three.module.js';
import {createCollisionMap,insideRing} from '../player/collision.js';
import {createCityStream,inBounds,tileAt,tileBounds} from './city-stream.js';
import {loadJinyangWorld,buildJinyangGeometry} from './jinyang-geometry.js';
import {addJinyangFurniture} from './jinyang-furniture.js';
import {applyJiufangSurvey,addJiufangBoundary} from './jiufang-boundary.js';
import {addJiufangFacades} from './jiufang-facades.js';
import {addJiufangStreets} from './jiufang-streets.js';
import {addJiufangCourt,obsoleteCourtBuilding} from './jiufang-court.js';
import {prepareJiufangRetail,addJiufangRetail} from './jiufang-retail.js';
import {prepareJinqiaoMalls,addJinqiaoMalls} from './jinqiao-malls.js';
import {addJinyangPlanting} from './jinyang-planting.js';
import {addJiufangGround} from './jiufang-ground.js';
import {addGate757} from './jiufang-gate.js';

async function localData(name){
  const response=await fetch(new URL('../../data/'+name,import.meta.url));
  if(!response.ok)throw Error('街区资料未能载入 · '+name);
  return response.json();
}

export async function loadJinyangDistrict(scene,bounds){
  const [jinyang,furniture,survey,facades,beds]=await Promise.all([loadJinyangWorld(),
    localData('jinyang-places/furniture.json'),localData('jiufang-survey/survey.json'),localData('jiufang-facades/facades.json'),localData('jinyang/roadside-beds.json')]);
  if(bounds)jinyang.districtGeometry.canopy=jinyang.districtGeometry.canopy.filter(([x,z])=>inBounds({x,z},bounds,50));
  applyJiufangSurvey(jinyang,survey);
  jinyang.buildings=jinyang.buildings.filter(b=>b.id!==obsoleteCourtBuilding);
  jinyang.jiufangSurvey=survey;
  jinyang.jiufangBuildings=new Map(survey.buildings.map(b=>[b.id,b]));
  jinyang.jiufangFacadeViews=facades.views;
  jinyang.jiufangFacades=new Map(facades.buildings.map(b=>[b.id,b]));
  const retailIds=prepareJiufangRetail(jinyang);
  const mallIds=prepareJinqiaoMalls(jinyang);
  const group=new Group();group.name='金桥路站与金杨新村';scene.add(group);
  jinyang.openRoofs=new Set([furniture.terminal.id]);
  jinyang.travelFloors=await buildJinyangGeometry(group,jinyang,{excludeBuildingIds:[...jinyang.openRoofs,...jinyang.jiufangFacades.keys(),...(facades.commercial||[]).map(b=>b.id),...retailIds,...mallIds]});
  await addJinyangFurniture(group,jinyang,furniture);
  addJiufangRetail(group,jinyang);
  await addJinqiaoMalls(group,jinyang);
  await addJiufangGround(group);
  addJinyangPlanting(group,jinyang,beds);
  addJiufangCourt(group);
  await addJiufangBoundary(group,jinyang,survey);
  await addGate757(group,jinyang,survey.gates.find(g=>g.id==='757'));
  await addJiufangFacades(group,jinyang,facades);
  await addJiufangStreets(group,jinyang);
  return {world:jinyang,group,furniture};
}

export async function connectDistricts(scene,core,onError){
  const coreGroup=new Group();
  for(const node of [...scene.children])if(!node.isLight){coreGroup.add(node);}
  coreGroup.name='陆家嘴街面';scene.add(coreGroup);
  const {world:jinyang,group,furniture}=await loadJinyangDistrict(scene);
  const districts=[{world:core,group:coreGroup,name:'陆家嘴'},{world:jinyang,group,name:'金杨 · 金桥路站'}];
  for(const d of districts){
    d.collision=createCollisionMap(d.world,{openEdges:true});
    d.world.streetPhotos??=[];d.world.landmarks??=[];
  }
  const detailAt=(x,z)=>districts.find(d=>inBounds({x,z},d.world.meta.bounds));
  const stream=createCityStream(scene,districts.map(d=>d.world),onError);
  const sun=scene.children.find(s=>s.isDirectionalLight);if(sun)scene.add(sun.target);
  let shadowKey='',lastShadowTime=-1000,shadowX=Infinity,shadowZ=Infinity;
  const empty=new Map();
  function districtAt(x,z){
    const d=detailAt(x,z)||stream.at(x,z);
    if(d?.world)return d;
    const [tx,ty]=tileAt(x,z),key=tx+'/'+ty;
    if(!empty.has(key)){
      const w={meta:{bounds:tileBounds(tx,ty)},landmarks:[],roads:[],buildings:[],water:[],parks:[],pois:[],streetPhotos:[]};
      empty.clear();empty.set(key,{world:w,collision:createCollisionMap(w,{openEdges:true})});
    }
    return empty.get(key);
  }
  core.travelCollision={
    blocked:(x,z,...args)=>districtAt(x,z).collision.blocked(x,z,...args),
    carBlocked:(x,z,...args)=>districtAt(x,z).collision.carBlocked(x,z,...args),
    findParking:(x,z,...args)=>districtAt(x,z).collision.findParking(x,z,...args)
  };
  core.floorsAt=(x,z)=>detailAt(x,z)?.world.travelFloors;
  function update(x,z,renderer,height=0){
    for(const d of districts)d.group.visible=inBounds({x,z},d.world.meta.bounds,4600);
    // 街面上的细栏杆需要厘米级的阴影纹素；升空后再扩大覆盖范围。
    const radius=height<38?142:height<125?300:height<350?660:1500;
    const grid=Math.round(radius/3),cx=Math.round(x/grid)*grid,cz=Math.round(z/grid)*grid;
    const key=cx+'/'+cz+'/'+radius,now=performance.now();
    const moved=Math.hypot(x-shadowX,z-shadowZ)>.65;
    if(sun&&(shadowKey!==key || (height<38&&moved&&now-lastShadowTime>180))){
      shadowKey=key;lastShadowTime=now;shadowX=x;shadowZ=z;
      Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
      sun.shadow.normalBias=radius<300?.027:.15;
      sun.shadow.camera.updateProjectionMatrix();
      sun.target.position.set(cx,0,cz);sun.position.set(cx-900,1220,cz-670);renderer.shadowMap.needsUpdate=true;
    }
    stream.update(x,z);
  }
  function flightHeight(x,z){
    const w=districtAt(x,z).world;let height=0;
    for(const b of [...w.buildings,...(w.landmarks||[])]){
      if(b.footprint&&insideRing(x,z,b.footprint)&&!b.holes?.some(r=>insideRing(x,z,r)))height=Math.max(height,b.height||0);
    }
    return height+28;
  }
  return {jinyang,furniture,districtAt,detailAt,update,flightHeight,
    ready:(x,z)=>detailAt(x,z)?Promise.resolve():stream.ready(x,z)};
}
