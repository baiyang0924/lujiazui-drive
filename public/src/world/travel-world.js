import {Group} from '../../vendor/three.module.js';
import {createCollisionMap,insideRing} from '../player/collision.js';
import {createCityStream,inBounds,tileAt,tileBounds} from './city-stream.js';
import {loadJinyangWorld,buildJinyangGeometry} from './jinyang-geometry.js';
import {addJinyangFurniture} from './jinyang-furniture.js';

export async function connectDistricts(scene,core,onError){
  const coreGroup=new Group();
  for(const node of [...scene.children])if(!node.isLight){coreGroup.add(node);}
  coreGroup.name='陆家嘴街面';scene.add(coreGroup);
  const [jinyang,furniture]=await Promise.all([loadJinyangWorld(),fetch(new URL('../../data/jinyang-places/furniture.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('街边设施资料无法载入');return r.json();})]);
  const group=new Group();group.name='金桥路站与金杨新村';scene.add(group);
  jinyang.openRoofs=new Set([furniture.terminal.id]);
  jinyang.travelFloors=await buildJinyangGeometry(group,jinyang,{excludeBuildingIds:jinyang.openRoofs});
  await addJinyangFurniture(group,jinyang,furniture);
  const districts=[{world:core,group:coreGroup,name:'陆家嘴'},{world:jinyang,group,name:'金杨 · 金桥路站'}];
  for(const d of districts){
    d.collision=createCollisionMap(d.world,{openEdges:true});
    d.world.streetPhotos??=[];d.world.landmarks??=[];
  }
  const detailAt=(x,z)=>districts.find(d=>inBounds({x,z},d.world.meta.bounds));
  const stream=createCityStream(scene,districts.map(d=>d.world),onError);
  const sun=scene.children.find(s=>s.isDirectionalLight);if(sun)scene.add(sun.target);
  let shadowArea=null;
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
  function update(x,z,renderer){
    let area=null;
    for(const d of districts){
      const b=d.world.meta.bounds;d.group.visible=inBounds({x,z},b,4600);
      if(inBounds({x,z},b,300))area=d;
    }
    if(sun&&shadowArea!==area){
      shadowArea=area;const b=area?.world.meta.bounds;
      const cx=b?(b.minX+b.maxX)/2:x,cz=b?(b.minZ+b.maxZ)/2:z;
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
