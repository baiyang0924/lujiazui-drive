import * as T from '../../vendor/three.module.js';
import {wgsToWorld,worldToWgs} from '../ui/coordinates.js';
import {GeometryBatch,polygon} from './geometry.js';
import {createCollisionMap} from '../player/collision.js';

const grid=2**14;
export function tileAt(x,z){
  const [lon,lat]=worldToWgs(x,z);
  return [Math.floor((lon+180)/360*grid),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*grid/2)];
}
function corner(tx,ty){return wgsToWorld(tx/grid*360-180,Math.atan(Math.sinh(Math.PI*(1-2*ty/grid)))*180/Math.PI);}
export function tileBounds(x,y){
  const [minX,minZ]=corner(x,y),[maxX,maxZ]=corner(x+1,y+1);return {minX,minZ,maxX,maxZ};
}
export function inBounds({x,z},b,pad=0){return x>=b.minX-pad&&x<=b.maxX+pad&&z>=b.minZ-pad&&z<=b.maxZ+pad;}
const wallNames=['balcony-light','ribbon-silver','service'];
function makeMaterials(detail){
  const loader=new T.TextureLoader();
  const materials=[...wallNames.map(name=>{
    const map=loader.load(new URL('../../data/facades/'+name+'.webp',import.meta.url).href);
    map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    return new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
  }),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})];
  // Do not draw a generalized road or river over the detailed version across a district boundary.
  const mask=detail.map(b=>`if(tilePos.x>${b.minX.toFixed(3)}&&tilePos.x<${b.maxX.toFixed(3)}&&tilePos.y>${b.minZ.toFixed(3)}&&tilePos.y<${b.maxZ.toFixed(3)}) discard;`).join('\n');
  for(const m of materials){
    m.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 tilePos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntilePos=position.xz;');
      s.fragmentShader='varying vec2 tilePos;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+mask);
    };
  }
  return materials;
}
// Cut only the terrain and generic water. Decks, buildings and quays can span the channel.
function cutRiver(material,shore){
  if(!shore)return;
  const previous=material.onBeforeCompile.bind(material);
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);
    shader.uniforms.shoreMap={value:shore.texture};
    shader.uniforms.shoreBox={value:new T.Vector4(shore.x0,shore.z0,shore.x1-shore.x0,shore.z1-shore.z0)};
    shader.vertexShader='varying vec2 shoreWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nshoreWorld=(modelMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader='varying vec2 shoreWorld; uniform sampler2D shoreMap; uniform vec4 shoreBox;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nvec2 shoreUV=(shoreWorld-shoreBox.xy)/shoreBox.zw; if(texture2D(shoreMap,vec2(shoreUV.x,1.-shoreUV.y)).g<.5)discard;');
  };
  material.customProgramCacheKey=()=>'stream-river-'+material.uuid;
}
function renderTile(w,mat){
  const group=new T.Group(),batch=mat.map(()=>new GeometryBatch()),surface=batch[3];
  for(const a of w.water)polygon(batch[4],a.polygons[0],a.holes,.02,'#789b9c');
  for(const p of w.parks)polygon(surface,p.footprint,p.holes,-.025,'#91a47c');
  for(const b of w.buildings){
    const wall=batch[/industrial|warehouse|service/.test(b.type)?2:/commercial|office/.test(b.type)||b.height>54?1:0];
    polygon(surface,b.footprint,b.holes,b.height,'#a5a59a');
    for(const ring of [b.footprint,...b.holes])for(let i=0;i<ring.length;i++){
      const a=ring[i],d=ring[(i+1)%ring.length],len=Math.hypot(a[0]-d[0],a[1]-d[1]);if(len<.01)continue;
      wall.quad([a[0],0,a[1]],[d[0],0,d[1]],[d[0],b.height,d[1]],[a[0],b.height,a[1]],'#e5e3d9',len/15,b.height/13);
    }
  }
  for(const r of w.roads)for(let i=1;i<r.points.length;i++){
    const [a,b]=[r.points[i-1],r.points[i]],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.01)continue;
    const nx=dz/len,nz=-dx/len,h=r.bridge ? .12 : .065;
    function band(low,high,y,color){
      const pt=(p,d)=>[p[0]+d*nx,y,p[1]+d*nz];
      surface.quad(pt(a,low),pt(b,low),pt(b,high),pt(a,high),color);
    }
    band(-r.width/2,r.width/2,h,r.width<4?'#a9a89b':'#616668');
    if(r.width>=8)band(-.09,.09,h+.014,'#d6b875');
  }
  batch.forEach((b,i)=>b.finish(group,mat[i],'市域 '+(wallNames[i]||'屋顶与道路')));
  return group;
}
export function createCityStream(scene,districts,onError){
  const detail=districts.map(w=>w.meta.bounds),material=makeMaterials(detail);
  const worker=new Worker(new URL('./city-tiles-worker.js',import.meta.url),{type:'module'});
  const tiles=new Map(),requests=new Map();let sequence=0,focus=[0,0],lastFetch=[Infinity,Infinity];
  const groundMaterial=new T.MeshLambertMaterial({color:'#afb39c'});
  const waterMaterial=material[3].clone();
  waterMaterial.onBeforeCompile=material[3].onBeforeCompile;
  const shore=districts.find(w=>w.riverShore)?.riverShore;
  cutRiver(waterMaterial,shore);cutRiver(groundMaterial,shore);
  material.push(waterMaterial);
  function prune(){
    const [x,y]=focus;
    for(const [key,t] of tiles){
      if(Math.abs(t.tx-x)<=1&&Math.abs(t.ty-y)<=1)continue;
      if(t.group){scene.remove(t.group);t.group.traverse(m=>m.geometry?.dispose());}
      tiles.delete(key);
    }
  }
  function request(tx,ty){
    const id=tx+'/'+ty;
    if(tiles.has(id))return tiles.get(id).promise;
    const t={tx,ty},requestId=++sequence,pend=Promise.withResolvers();t.promise=pend.promise;tiles.set(id,t);
    requests.set(requestId,{t,key:id,...pend});
    worker.postMessage({id:requestId,tx,ty,bounds:tileBounds(tx,ty),detail});
    return t.promise;
  }
  worker.onmessage=({data})=>{
    const req=requests.get(data.id);if(!req)return;
    requests.delete(data.id);
    if(data.error){if(tiles.get(req.key)===req.t)tiles.delete(req.key);req.reject(Error(data.error));return;}
    if(tiles.get(req.key)===req.t){
      const w=data.world;req.t.world=w;req.t.collision=createCollisionMap(w,{openEdges:true});
      req.t.group=renderTile(w,material);
      const b=w.meta.bounds,width=b.maxX-b.minX,depth=b.maxZ-b.minZ;
      const terrain=new T.Mesh(new T.PlaneGeometry(width,depth,Math.ceil(width/120),Math.ceil(depth/120)),groundMaterial);
      terrain.name='市域瓦片地面';terrain.rotation.x=-Math.PI/2;
      terrain.position.set((b.maxX+b.minX)/2,-.32,(b.maxZ+b.minZ)/2);
      req.t.group.add(terrain);scene.add(req.t.group);
    }
    req.resolve(req.t.world);
  };
  worker.onerror=e=>{for(const p of requests.values())p.reject(Error(e.message));requests.clear();tiles.clear();onError(e.message);};
  function focusAt(x,z){
    focus=tileAt(x,z);prune();
  }
  async function ready(x,z){focusAt(x,z);return request(...focus);}
  function update(x,z){
    if(Math.hypot(x-lastFetch[0],z-lastFetch[1])<165)return;
    lastFetch=[x,z];focusAt(x,z);
    const [west,north]=tileAt(x-950,z-950),[east,south]=tileAt(x+950,z+950);
    for(let tx=west;tx<=east;tx++)for(let ty=north;ty<=south;ty++)request(tx,ty).catch(e=>onError(e.message));
  }
  return {ready,update,at:(x,z)=>tiles.get(tileAt(x,z).join('/'))};
}
