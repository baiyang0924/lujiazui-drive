import {Pbf,VectorTile} from '../../vendor/map-vector.js';
import {wgsToWorld} from '../ui/coordinates.js';

const root=new URL('../../shanghai/data/',import.meta.url);
const index=fetch(new URL('index.json',root)).then(check).then(r=>r.json());
const packs=new Map();
function check(r){if(!r.ok)throw Error('市域地图读取失败 · '+r.status);return r;}
async function decode(theme,z,x,y){
  const data=await index, entry=data.index[[theme,z,x,y].join('/')];
  if(!entry)return null;
  const [id,start,size]=entry;
  let pending=packs.get(id);
  if(!pending){
    pending=fetch(new URL('packs/'+data.packs[id],root)).then(check).then(r=>r.arrayBuffer());
    pending.catch(()=>packs.delete(id));
  }
  packs.delete(id);packs.set(id,pending);
  while(packs.size>12)packs.delete(packs.keys().next().value);
  const body=new Blob([new Uint8Array(await pending,start,size)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new VectorTile(new Pbf(new Uint8Array(await new Response(body).arrayBuffer())));
}
function inside(p,b){return p[0]>=b.minX&&p[0]<=b.maxX&&p[1]>=b.minZ&&p[1]<=b.maxZ;}
function clipRing(points,b) {
  let ring=points;
  for(const [axis,limit,sign] of [[0,b.minX,1],[0,b.maxX,-1],[1,b.minZ,1],[1,b.maxZ,-1]]){
    const result=[];let prev=ring.at(-1);
    for(const curr of ring){
      const a=sign*(prev[axis]-limit),d=sign*(curr[axis]-limit);
      if((a<0)!==(d<0)){const t=a/(a-d);result.push([prev[0]+t*(curr[0]-prev[0]),prev[1]+t*(curr[1]-prev[1])]);}
      if(d>=0)result.push(curr);
      prev=curr;
    }
    ring=result;
  }
  return ring;
}
function clipSegment(a,b,box){
  let start=0,end=1;
  for(const [axis,low,high] of [[0,box.minX,box.maxX],[1,box.minZ,box.maxZ]]){
    const v=b[axis]-a[axis];
    if(!v){if(a[axis]<low||a[axis]>high)return null;continue;}
    const t=(low-a[axis])/v,u=(high-a[axis])/v;
    start=Math.max(start,Math.min(t,u));end=Math.min(end,Math.max(t,u));
  }
  if(end<=start)return null;
  return [start,end].map(t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
}
const widths={motorway:16,trunk:14,primary:12,secondary:10,tertiary:8,residential:6,service:4.4,footway:2.3,path:2,pedestrian:3,cycleway:2};
const methods={cnbh:'CNBH 2020',floors:'楼层估高',record:'上游楼高记录',unknown:'缺高，占地示意'};
async function makeTile({tx,ty,bounds,detail}){
  const result={meta:{bounds,name:'上海市域',cityTile:true},roads:[],buildings:[],water:[],parks:[],pois:[],landmarks:[],streetPhotos:[]};
  const themes=[['buildings',14,tx,ty],['transportation',14,tx,ty],['base',13,tx>>1,ty>>1]];
  const tiles=await Promise.all(themes.map(args=>decode(...args)));
  for(const [n,tile] of tiles.entries()){
    if(!tile)continue;
    const [,z,x,y]=themes[n];
    for(const name of ['building','segment','water','land_use']){
      const layer=tile.layers[name];if(!layer)continue;
      for(let k=0;k<layer.length;k++){
        const f=layer.feature(k),p=f.properties;
        if(name==='segment'&&(p.subtype!=='road'||p.structure==='tunnel'))continue;
        if(name==='land_use'&&!['park','forest','grass','recreation','golf_course','agriculture'].includes(p.class))continue;
        const g=f.toGeoJSON(x,y,z).geometry;
        if(g.type==='LineString'||g.type==='MultiLineString'){
          if(name!=='segment')continue;
          for(const line of g.type==='LineString'?[g.coordinates]:g.coordinates){
            let last=null,run=[];
            for(const [lon,lat] of line){
              const pos=wgsToWorld(lon,lat),pair=last&&clipSegment(last,pos,bounds);
              last=pos;
              if(!pair||detail.some(b=>inside(pair[0],b)&&inside(pair[1],b))){run=[];continue;}
              if(!run.length||Math.hypot(run.at(-1)[0]-pair[0][0],run.at(-1)[1]-pair[0][1])>.1){
                run=[pair[0]];result.roads.push({id:p.id,type:p.class||'residential',width:widths[p.class]||5.5,name:p.name||'',bridge:p.structure==='bridge',points:run});
              }
              run.push(pair[1]);
            }
          }
          continue;
        }
        const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
        for(const poly of polys){
          const rings=poly.map(r=>clipRing(r.slice(0,-1).map(p=>wgsToWorld(...p)),bounds));
          const footprint=rings[0];if(!footprint||footprint.length<3||detail.some(b=>footprint.every(p=>inside(p,b))))continue;
          const holes=rings.slice(1).filter(r=>r.length>2);
          if(name==='water'){result.water.push({id:p.id,polygons:[footprint],holes});continue;}
          if(name==='land_use'){result.parks.push({footprint,holes});continue;}
          const position=footprint.reduce((s,v)=>[s[0]+v[0]/footprint.length,s[1]+v[1]/footprint.length],[0,0]);
          if(detail.some(b=>inside(position,b)))continue;
          result.buildings.push({id:p.id,gers:p.id,footprint,holes,position,name:p.name||'',type:p.class||'',height:Math.max(2,Number(p.height)||3.2),heightSource:methods[p.method]||methods.unknown});
        }
      }
    }
  }
  return result;
}
self.onmessage=async({data})=>{try{self.postMessage({id:data.id,world:await makeTile(data)});}catch(e){self.postMessage({id:data.id,error:e.message});}};
