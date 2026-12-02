// 黄浦江的两岸在陆家嘴游戏范围以外，以独立背景图层保留合并后的真实河道与建筑。
import {readFile,writeFile} from 'node:fs/promises';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
import polygonClipping from 'polygon-clipping';
import {buildMap} from './build.mjs';
import {project} from './geo.mjs';
import {retrieve} from './retrieve.mjs';

const root=new URL('../../',import.meta.url);
const tiles={west:'121.478,31.230,121.488,31.248',north:'121.480,31.248,121.504,31.256',
  east:'121.504,31.247,121.514,31.256',south:'121.481,31.220,121.503,31.233'};
const sources=Object.values(tiles).map(b=>'https://api.openstreetmap.org/api/0.6/map?bbox='+b);
const inputs=['lujiazui.osm',...Object.keys(tiles).map(key=>'river-'+key+'.osm')];
const ways=new Map(),nodes=new Map(),rels=new Map();
for(let i=0;i<inputs.length;i++){
  const file=new URL('data/raw/'+inputs[i],root);
  if(i&&process.argv.includes('--fetch'))await writeFile(file,await retrieve(sources[i-1]));
  const doc=new DOMParser().parseFromString(await readFile(file,'utf8'),'text/xml');
  for(const [tag,cache] of [['node',nodes],['way',ways],['relation',rels]]){
    for(const record of doc.getElementsByTagName(tag))cache.set(record.getAttribute('id'),record);
  }
}
const serializer=new XMLSerializer();
const bbox=[121.478,31.220,121.514,31.256];
const collection='<osm><bounds minlon="'+bbox[0]+'" minlat="'+bbox[1]+'" maxlon="'+bbox[2]+'" maxlat="'+bbox[3]+'"/>'+
  [...nodes.values(),...ways.values(),...rels.values()].map(x=>serializer.serializeToString(x)).join('')+'</osm>';
const w=buildMap(collection,sources.join(' '));
const base=JSON.parse(await readFile(new URL('public/data/world.json',root),'utf8'));
const existing=new Set([...base.buildings,...base.landmarks,...base.buildingParts].map(x=>x.id));
function nearWalkArea([x,z]){return x>-2190&&x<1390&&z>-1710&&z<1760;}
const buildings=[...w.buildings,...w.buildingParts].filter(b=>!existing.has(b.id)&&nearWalkArea(b.position))
  .map(({id,name,footprint,holes,height,minHeight,heightSource})=>({id,name,footprint,holes,height,minHeight,heightSource}));
const ringArea=ring=>Math.abs(ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-p[1]*q[0]},0)/2);
const large=w.water.filter(s=>ringArea(s.polygons[0])>90000);
const connected=polygonClipping.union(...large.map(s=>[s.polygons[0],...s.holes]));
const river=connected.filter(r=>ringArea(r[0])>100000).map(r=>r.map(ring=>ring.slice(0,-1).map(p=>p.map(v=>Number(v.toFixed(2))))));
const pools=base.water.filter(s=>ringArea(s.polygons[0])<90000).map(s=>[s.polygons[0],...s.holes]);
function coords(e){return Array.from(e.getElementsByTagName('nd'),n=>nodes.get(n.getAttribute('ref'))).filter(Boolean)
  .map(n=>project(Number(n.getAttribute('lon')),Number(n.getAttribute('lat'))));}
const ferries=['44780674','165792112','442995524'].filter(k=>ways.has(k)).map(id=>({id,points:coords(ways.get(id))}));
const headlands=[];
for(const group of river){const ring=group[0];
  // 只对实际边界作江岸。截取矩形的边不是河岸线。
  for(let i=0;i<ring.length;i++){const p=ring[i],q=ring[(i+1)%ring.length];
    const dx=q[0]-p[0],dz=q[1]-p[1],length=Math.hypot(dx,dz);
    if(length<.4||!nearWalkArea(p)||!nearWalkArea(q)||length>280)continue;
    headlands.push([p,q]);
  }
}
const marks=['47007059','815631996'].map(id=>({id,points:coords(ways.get(id))}));
const localRoads=new Set(base.roads.map(r=>r.id)),localParks=new Set(base.parks.map(p=>p.id));
const roads=w.roads.filter(r=>!localRoads.has(r.id)&&r.width>=6&&r.points.some(nearWalkArea)).map(({width,points})=>({width,points}));
const parks=w.parks.filter(p=>!localParks.has(p.id)&&p.footprint.some(nearWalkArea)).map(p=>[p.footprint,...p.holes]);
const piers=[];
for(const [id,way] of ways){
  const tags=Object.fromEntries(Array.from(way.getElementsByTagName('tag'),t=>[t.getAttribute('k'),t.getAttribute('v')]));
  if(tags.man_made==='pier'){
    const points=coords(way);
    if(points.length>=2&&points.some(nearWalkArea))piers.push({id,points});
  }
}
await writeFile(new URL('public/data/riverfront.json',root),JSON.stringify({meta:{sources:[base.meta.source,...sources],license:'ODbL-1.0',bbox},river,pools,headlands,buildings,ferries,marks,roads,parks,piers}));
console.log({buildings:buildings.length,river:river.length,segments:headlands.length,boats:ferries.map(f=>f.points.length),
  historic:buildings.filter(b=>/(和平饭店|海关|汇丰|浦发银行|麦加利|上海大厦|沙逊|浦东发展|船舶|白玉兰|白渡)/.test(b.name)).map(b=>[b.id,b.name,b.height,b.footprint[0]])});
