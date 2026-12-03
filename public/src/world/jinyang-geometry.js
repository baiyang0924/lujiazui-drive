import * as THREE from '../../vendor/three.module.js';
import {hasJiufangScreen,terminalAnnexId} from './jiufang-streets.js';
import {GeometryBatch, polygon, beam} from './geometry.js';
import {SignAtlas} from './streets.js';
import {insideRing} from '../player/collision.js';
import {addFixtures} from './fixtures.js';
import {addJiufangRoadfix,hasRoadfixCrossing,hasRoadfixJunction,onPhotographedKfcStreet} from './jiufang-roadfix.js';
import {buildJinyangCanopy} from './jinyang-canopy.js';
import {streetSurface} from './street-materials.js';
import {facadeImage} from './facade-library.js';
import {prepareCornerBlock,addCornerBlock} from './jiufang-corner-block.js';

const folder=new URL('../../data/',import.meta.url);
const textureCache=new Map();
const sheet={
  'balcony-light':[20,5], 'balcony-sand':[29,7], 'balcony-tall':[18,8],
  'balcony-brick':[20,8], 'balcony-green':[20,7], institutional:[22,4],
  'masonry-grid':[18,6],service:[13,3],'stone-panel':[11,3],
  'retail-glazing':[8,1],'ribbon-silver':[18,5],'concrete-ribbon':[24,7]
};
function texture(path,repeat=true,color=true){
  if(!textureCache.has(path)){
    const t=new THREE.TextureLoader().load(new URL(path,folder).href);
    if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;
    if(color)t.colorSpace=THREE.SRGBColorSpace;
    t.anisotropy=4;textureCache.set(path,t);
  }
  return textureCache.get(path);
}
function material(options={}){
  return new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,...options});
}
function planar(batch,outer,holes,height,tint,repeat=4){
  const start=batch.uv.length;
  polygon(batch,outer,holes,height,tint);
  for(let i=start;i<batch.uv.length;i+=2){
    const p=i/2*3;batch.uv[i]=batch.xyz[p]/repeat;batch.uv[i+1]=-batch.xyz[p+2]/repeat;
  }
}
function hash(name){let h=2166136261;for(const c of name)h=Math.imul(h^c.codePointAt(0),16777619);return h>>>0;}
function wallStyle(b){
  if(b.type==='apartments'||b.type==='residential'||b.type==='terrace'){
    if(b.height>50)return 'balcony-tall';
    const types=['balcony-light','balcony-sand','balcony-green','balcony-brick','balcony-light'];
    return types[hash(b.estate||b.id)%types.length];
  }
  if(b.type==='school'||b.type==='church')return 'institutional';
  if(b.type==='retail')return 'stone-panel';
  if(b.type==='commercial'||b.type==='hotel'||b.height>36)return 'ribbon-silver';
  if(b.height<8.5)return 'service';
  return 'concrete-ribbon';
}
function buildings(group,world,excluded){
  const batches=new Map(),roofPages=new Map(),roofs=new GeometryBatch(), parapet=new GeometryBatch();
  function wall(key){if(!batches.has(key))batches.set(key,new GeometryBatch());return batches.get(key);}
  function face(key,a,b,base,top,along,len,floor,phase,color){
    const [span,levels]=sheet[key],u=along/span+phase,v=base/(levels*floor);
    const pts=[[a[0],base,a[1]],[b[0],base,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]];
    const uv=[[u,v],[u+len/span,v],[u+len/span,v+(top-base)/(levels*floor)],[u,v+(top-base)/(levels*floor)]];
    const dst=wall(key);for(const n of [0,1,2,0,2,3])dst.vertex(pts[n],color,...uv[n]);
  }
  for(const b of world.buildings){
    if(excluded.has(b.id))continue;
    const key=wallStyle(b),residential=key.startsWith('balcony'),h=b.height;
    const levels=Math.max(1,b.levels||Math.round(h/(residential?3.04:3.65)));
    const floor=h/levels,phase=hash(b.id)%401/401;
    const tint=/^#[0-9a-f]{6}$/i.test(b.wallColour||'')?b.wallColour:'#ffffff';
    for(const loop of [b.footprint,...(b.holes||[])]){
      let along=0;
      for(let i=0;i<loop.length;i++){
        const a=loop[i],c=loop[(i+1)%loop.length],len=Math.hypot(a[0]-c[0],a[1]-c[1]);
        if(len<.05)continue;
        const base=h>7.5?(residential?Math.min(3.2,floor):Math.min(4.6,floor)):0;
        if(base)face(b.type==='retail'?'retail-glazing':residential?'masonry-grid':'service',a,c,0,base,along,len,floor,phase,'#e8e6dc');
        face(key,a,c,base,h,along,len,floor,phase,tint);
        if(h>5.5)parapet.quad([a[0],h-.24,a[1]],[c[0],h-.24,c[1]],[c[0],h+.12,c[1]],[a[0],h+.12,a[1]],'#b8b6aa');
        along+=len;
      }
    }
    const coverage=world.roofPhotos,record=coverage?.buildings[b.id];
    if(record){
      (world.aerialRoofIds??=new Set()).add(b.id);
      const [page,u,v,x0,z0]=record;
      if(!roofPages.has(page))roofPages.set(page,new GeometryBatch());
      const batch=roofPages.get(page),start=batch.uv.length;
      polygon(batch,b.footprint,b.holes,h+.10,'#ffffff');
      for(let i=start;i<batch.uv.length;i+=2){
        const pos=i/2*3;
        batch.uv[i]=(u+(batch.xyz[pos]-x0)/coverage.metresPerPixel)/coverage.pageSize;
        batch.uv[i+1]=1-(v+(batch.xyz[pos+2]-z0)/coverage.metresPerPixel)/coverage.pageSize;
      }
    }else planar(roofs,b.footprint,b.holes,h+.10,'#c4beb0',8.2);
  }
  for(const [key,batch] of batches)batch.finish(group,material({map:facadeImage(key)}),'金杨建筑立面 · '+key);
  for(const [page,batch] of roofPages)batch.finish(group,new THREE.MeshBasicMaterial({map:texture('jinyang-rooftops/roofs-'+page+'.webp',false),side:THREE.DoubleSide,toneMapped:false}),'金杨建筑本址正射屋面');
  roofs.finish(group,material({map:texture('road-surfaces/pavement_03-Diffuse.webp')}),'金杨建筑屋面');
  parapet.finish(group,material(),'金杨屋檐');
}
function lineSegment(a,b,w,road){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  return {p:a,q:b,w,dx:(b[0]-a[0])/len,dz:(b[1]-a[1])/len,len,road};
}
function distanceAt(s,x,z){
  const d=Math.max(0,Math.min(s.len,(x-s.p[0])*s.dx+(z-s.p[1])*s.dz));
  return {d,lateral:Math.hypot(x-s.p[0]-d*s.dx,z-s.p[1]-d*s.dz)};
}
function onSegment(s,d,offset,y){return [s.p[0]+d*s.dx-offset*s.dz,y,s.p[1]+d*s.dz+offset*s.dx];}
function rect(batch,s,d1,d2,center,width,y,color){
  batch.quad(onSegment(s,d1,center-width/2,y),onSegment(s,d2,center-width/2,y),onSegment(s,d2,center+width/2,y),onSegment(s,d1,center+width/2,y),color);
}
function besideSurvey(p,ring){
  if(!ring)return false;
  if(insideRing(p[0],p[1],ring))return true;
  return ring.some((a,i)=>{
    const b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)<27;
  });
}
function structures(group,world){
  const geom=world.districtGeometry,segments=[],nodes=new Map(),joins=[];
  const stripe=new GeometryBatch(),solid=new GeometryBatch(),boards=new GeometryBatch(),signs=new SignAtlas(boards);
  for(const r of world.roads){
    if(r.bridge||['steps','footway','path','track','cycleway','pedestrian'].includes(r.type))continue;
    for(let i=0;i<r.points.length;i++){
      const p=r.points[i],n=p.join(',');
      if(!nodes.has(n))nodes.set(n,{p,roads:new Map(),axes:[]});
      const node=nodes.get(n),q=r.points[i+1]||r.points[i-1],angle=Math.atan2(q[1]-p[1],q[0]-p[0]);
      node.roads.set(r.id,r);node.axes.push(angle);
      if(i===0)continue;
      const s=lineSegment(r.points[i-1],p,r.width/2,r);
      if(s.len>.05)segments.push(s);
    }
  }
  for(const node of nodes.values()){
    if(node.roads.size<2)continue;
    if(!node.axes.some(a=>node.axes.some(b=>Math.abs(Math.sin(a-b))>.40)))continue;
    const roads=[...node.roads.values()];
    const width=Math.max(...roads.map(r=>r.width));
    joins.push({p:node.p,radius:Math.min(15,width/2+.65)});
  }
  const labelSpots=[];
  for(const s of segments){
    const r=s.road;if(r.width<6.5||r.type==='service')continue;
    const nearby=joins.filter(j=>Math.abs(j.p[0]-(s.p[0]+s.q[0])/2)<s.len/2+19&&Math.abs(j.p[1]-(s.p[1]+s.q[1])/2)<s.len/2+19);
    const trim=d=>{const p=onSegment(s,d,0,0);return nearby.some(j=>Math.hypot(p[0]-j.p[0],p[2]-j.p[1])<j.radius);};
    const lanes=r.lanes||Math.max(2,Math.min(5,Math.round(r.width/3.5)));
    const phase=((s.p[0]*s.dx+s.p[1]*s.dz)%8.5+8.5)%8.5;
    for(let j=1;j<lanes;j++){
      const center=(j/lanes-.5)*(r.width-.42),yellow=!r.oneway&&j===Math.floor(lanes/2);
      for(let d=0;d<s.len;){
        const at=(phase+d)%8.5;
        const end=Math.min(s.len,d+(yellow?2.4:Math.max(.02,(at<3.4?3.4:8.5)-at)));
        if((yellow||at<3.4)&&!trim((d+end)/2)){
          if(yellow&&r.width>11){
            rect(stripe,s,d,end,center-.115,.105,.121,'#d8ac49');rect(stripe,s,d,end,center+.115,.105,.121,'#d8ac49');
          }else rect(stripe,s,d,end,center,yellow?.135:.145,.121,yellow?'#e2b747':'#e0ded2');
        }d=end;
      }
    }
    if(!r.turnLanes&&r.oneway&&!hasRoadfixJunction(s.q)&&!besideSurvey(s.q,world.jiufangSurvey?.ring)&&s.len>31&&r.width>=8&&nearby.some(j=>Math.hypot(s.q[0]-j.p[0],s.q[1]-j.p[1])<3)){
      const d=s.len-18;
      if(!trim(d))for(let lane=0;lane<lanes;lane++){
        const side=(lane+.5-lanes*.5)*(r.width-.5)/lanes;
        rect(stripe,s,d-1.75,d+.8,side,.18,.126,'#dfded1');
        stripe.triangle(onSegment(s,d+.55,side-.42,.126),onSegment(s,d+2.0,side,.126),onSegment(s,d+.55,side+.42,.126),'#dfded1');
      }
    }
    if(r.turnLanes&&r.oneway&&s.len>19&&nearby.some(j=>Math.hypot(s.q[0]-j.p[0],s.q[1]-j.p[1])<9)){
      const choices=r.turnLanes.split('|');
      for(let j=0;j<choices.length;j++){
        const lateral=(j+.5-choices.length*.5)*((r.width-.7)/choices.length),d=s.len-15,dir=choices[j];
        if(!dir||dir==='none')continue;
        rect(stripe,s,d-2.2,d+.8,lateral,.20,.125,'#e1e0d6');
        for(const sign of [-1,0,1]){
          if(!(sign<0?dir.includes('left'):sign>0?dir.includes('right'):dir.includes('through')))continue;
          const v=sign*.85;
          stripe.triangle(onSegment(s,d+.6,lateral+v-.4,.126),onSegment(s,d+2.1-Math.abs(v),lateral+1.45*v,.126),onSegment(s,d+.6,lateral+v+.4,.126),'#e1e0d6');
        }
      }
    }
    if(!r.name||s.len<10||r.width<8||hasRoadfixJunction(s.p)||besideSurvey(s.p,world.jiufangSurvey?.ring)||!nearby.some(j=>Math.hypot(s.p[0]-j.p[0],s.p[1]-j.p[1])<1))continue;
    const label=onSegment(s,7,s.w+.85,0);
    if(onPhotographedKfcStreet(r.name,label[0],label[2]))continue;
    if(labelSpots.some(p=>p.name===r.name&&Math.hypot(p.x-label[0],p.z-label[2])<145))continue;
    labelSpots.push({x:label[0],z:label[2],name:r.name});
    beam(solid,label,[label[0],3.78,label[2]],.068,'#879393',6);
    signs.add(r.name,'road',label[0],3.02,label[2],s.dx,s.dz,3.2,.62);
    signs.add(r.name,'road',label[0]+s.dz*.03,3.02,label[2]-s.dx*.03,-s.dx,-s.dz,3.2,.62);
  }
  const fixtures=geom.fixtures.filter(f=>f.kind!=='crossing'||!hasRoadfixCrossing(f.p));
  addFixtures({fixtures},stripe,solid,signs,segments);
  stripe.finish(group,material(),'金杨车道线、人行横道与转向箭头');solid.finish(group,material(),'金杨信号灯与路牌杆');
  boards.finish(group,material({map:signs.texture()}),'金杨路名牌');
  addJiufangRoadfix(group);
}
function bridgeGeometry(group,decks,roads){
  const groundLanes=[];
  for(const r of roads){
    if(r.bridge||r.type==='footway'||r.type==='cycleway'||r.type==='steps')continue;
    for(let i=1;i<r.points.length;i++){
      const s=lineSegment(r.points[i-1],r.points[i],r.width/2,r);if(s.len>.015)groundLanes.push(s);
    }
  }
  const screens=new GeometryBatch();
  const asphalt=new GeometryBatch(),steel=new GeometryBatch(),marks=new GeometryBatch(),columns=new GeometryBatch();
  for(const r of decks){
    const w=r.width/2,small=['cycleway','footway','steps'].includes(r.type),high=r.type.startsWith('trunk');
    let chain=0;
    const normals=r.p.map((p,i)=>{const a=r.p[Math.max(0,i-1)],b=r.p[Math.min(r.p.length-1,i+1)];const s=lineSegment(a,b,w,r);return [-s.dz,s.dx];});
    for(let i=1;i<r.p.length;i++){
      const a=r.p[i-1],b=r.p[i],s=lineSegment(a,b,w,r);if(s.len<.01)continue;
      function point(d,l,h=0){const t=d/s.len,na=normals[i-1],nb=normals[i];return [a[0]+s.dx*d+l*(na[0]+(nb[0]-na[0])*t),a[2]+(b[2]-a[2])*t+.086+h,a[1]+s.dz*d+l*(na[1]+(nb[1]-na[1])*t)];}
      const road=[point(0,-w),point(0,w),point(s.len,w),point(s.len,-w)];
      const uv=[[0,chain/4],[2*w/4,chain/4],[2*w/4,(chain+s.len)/4],[0,(chain+s.len)/4]];
      for(const j of [0,1,2,0,2,3])asphalt.vertex(road[j],small?'#cbc7bc':'#dad9d2',...uv[j]);
      const thick=high?1.25:small?.35:.7;
      for(const side of [-1,1]){
        const rail=w*side,inner=rail-side*(high?.34:.16);
        steel.quad(point(0,rail,-thick),point(s.len,rail,-thick),point(s.len,rail,0),point(0,rail,0),'#939487');
        if(high){
          steel.quad(point(0,inner),point(s.len,inner),point(s.len,rail,.91),point(0,rail,.91),'#b8b7ad');
          steel.quad(point(0,rail,.91),point(s.len,rail,.91),point(s.len,rail-.16*side,.91),point(0,rail-.16*side,.91),'#cac6b8');
          // Screened outer parapets on the station approach are visible behind Exit 4.
          if(r.name==='中环路'&&side<0&&Math.max(a[2],b[2])>5&&!hasJiufangScreen(r.id,(a[0]+b[0])/2)){
            screens.quad(point(0,rail,.91),point(s.len,rail,.91),point(s.len,rail,2.42),point(0,rail,2.42),'#b5c0bd');
            for(const height of [.94,1.66,2.44])beam(steel,point(0,rail,height),point(s.len,rail,height),.038,'#919d99',5);
            for(let d=(3.0-chain%3.0)%3.0;d<s.len;d+=3.0)beam(steel,point(d,rail,.84),point(d,rail,2.46),.052,'#919c9c',5);
          }
        }else{
          for(const h of [.47,1.1])beam(steel,point(0,rail,h),point(s.len,rail,h),.042,'#8b9693',5);
          for(let d=(3.2-chain%3.2)%3.2;d<s.len;d+=3.2)beam(steel,point(d,rail),point(d,rail,1.1),.046,'#838d86',5);
        }
      }
      steel.quad(point(0,-w,-thick),point(0,w,-thick),point(s.len,w,-thick),point(s.len,-w,-thick),'#85867c');
      if(high)for(let d=(38-chain%38)%38;d<s.len;d+=38){
        const shift=[0,w*.65,-w*.65,w+1.05,-w-1.05].find(offset=>{
          const p=point(d,offset);
          return !groundLanes.some(l=>Math.abs(l.p[0]-p[0])<=l.len+l.w+1&&Math.abs(l.p[1]-p[2])<=l.len+l.w+1&&distanceAt(l,p[0],p[2]).lateral<l.w+.55);
        });
        if(shift===undefined)continue;
        const p=point(d,shift,-thick-.8);if(p[1]<2)continue;
        beam(columns,[p[0],0,p[2]],p,w>5?.83:.55,'#a7a79b',8);
        beam(columns,p,point(d,-w*.70,-thick),.56,'#aba99b',6);
        beam(columns,p,point(d,w*.70,-thick),.56,'#aba99b',6);
      }
      const lanes=r.lanes||(small?1:Math.max(1,Math.round((r.width-.5)/3.55)));
      for(let j=1;j<lanes;j++){
        const l=(j/lanes-.5)*(r.width-.8),yellow=!r.oneway&&j===Math.floor(lanes/2);
        for(let d=0;d<s.len;){
          const phase=(chain+d)%9,to=Math.min(s.len,d+(yellow?s.len:Math.max(.01,(phase<3.5?3.5:9)-phase)));
          if(yellow||phase<3.5)marks.quad(point(d,l-.073,.035),point(to,l-.073,.035),point(to,l+.073,.035),point(d,l+.073,.035),yellow?'#e2bd55':'#e7e5df');
          d=to;
        }
      }
      chain+=s.len;
    }
  }
  screens.finish(group,new THREE.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.74,shininess:34,side:THREE.DoubleSide}), '金桥路中环高架隔音屏');
  asphalt.finish(group,streetSurface(texture('road-surfaces/asphalt_04-Diffuse.webp')),'金杨跨河桥与中环分层路面');
  steel.finish(group,material(),'金杨桥梁箱梁、桥栏');columns.finish(group,material(),'金杨中环与匝道桥墩');marks.finish(group,material(),'金杨高架车道线');
}

export function createJinyangFloors(decks){
  const grid=new Map(),cell=40;
  for(const r of decks)for(let i=1;i<r.p.length;i++){
    const a=r.p[i-1],b=r.p[i],w=r.width/2,s=lineSegment(a,b,w,r);if(s.len<.012)continue;
    for(let x=Math.floor((Math.min(a[0],b[0])-w)/cell);x<=Math.floor((Math.max(a[0],b[0])+w)/cell);x++){
      for(let z=Math.floor((Math.min(a[1],b[1])-w)/cell);z<=Math.floor((Math.max(a[1],b[1])+w)/cell);z++){
        const k=x+','+z;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(s);
      }
    }
  }
  function candidates(x,z,radius){
    const hits=[];
    for(const s of grid.get(Math.floor(x/cell)+','+Math.floor(z/cell))||[]){
      const {d,lateral}=distanceAt(s,x,z);
      if(lateral<=s.w-Math.min(radius,s.w*.4)+.12)hits.push({s,lateral,y:s.p[2]+(s.q[2]-s.p[2])*d/s.len});
    }
    return hits;
  }
  return {
    floorAt(x,z,previous=0,mode='walk',radius=0){
      const hits=candidates(x,z,radius).filter(({s,y})=>{
        if(mode==='drive'&&['cycleway','footway','steps'].includes(s.road.type))return false;
        if(mode==='walk'&&s.road.type.startsWith('trunk'))return false;
        return Math.abs(y-previous)<.46;
      }).sort((a,b)=>a.lateral+1.8*Math.abs(a.y-previous)-b.lateral-1.8*Math.abs(b.y-previous));
      return hits.length?hits[0].y:previous<.42?0:null;
    },
    onBridge(x,z,y,radius=0){return candidates(x,z,radius).some(hit=>Math.abs(hit.y-y)<.48);}
  };
}
function land(group,world){
  const {minX,maxX,minZ,maxZ}=world.meta.bounds,w=maxX-minX,d=maxZ-minZ;
  const cover=texture('jinyang/canopy-ground.webp',false,false),grain=texture('road-surfaces/pavement_03-Diffuse.webp');
  // The canopy map comes from observed vegetation. Its soft edges separate courtyard paving from planted ground.
  const floorMat=new THREE.MeshLambertMaterial({color:'#ffffff',map:cover});
  floorMat.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    shader.fragmentShader='uniform sampler2D grain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      float cover=texture2D(map,vMapUv).r;
      vec3 paving=vec3(.39,.38,.32),soil=vec3(.19,.255,.125);
      float grainVal=texture2D(grain,vMapUv*vec2(${(w/5).toFixed(2)},${(d/5).toFixed(2)})).g;
      diffuseColor.rgb*=mix(paving,soil,smoothstep(.02,.83,cover))*(.77+.55*grainVal);
    `);
  };
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(w,d),floorMat);
  plane.rotation.x=-Math.PI/2;plane.position.set((minX+maxX)/2,.006,(minZ+maxZ)/2);plane.name='金杨树冠覆盖与庭院地面';group.add(plane);
  const parks=new GeometryBatch(),water=new GeometryBatch(),edges=new GeometryBatch();
  for(const p of world.parks)planar(parks,p.footprint,p.holes,.028,p.kind==='pitch'?'#6f986c':'#a8bc7c',5.5);
  for(const w of world.water){
    planar(water,w.polygons[0],w.holes,.055,'#8baba2',14);
    for(const ring of [w.polygons[0],...(w.holes||[])])for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];edges.quad([a[0],.06,a[1]],[b[0],.06,b[1]],[b[0],.38,b[1]],[a[0],.38,a[1]],'#969989');
    }
  }
  parks.finish(group,material({map:texture('median-gardens/groundcover.webp')}),'金杨公园、草地与球场');
  water.finish(group,new THREE.MeshStandardMaterial({map:texture('river-water/pudong-water-2015.webp'),vertexColors:true,color:'#8bada4',roughness:.31,metalness:.22,side:THREE.DoubleSide}),'金杨河浜与水池');
  edges.finish(group,material(),'金杨河岸');
  for(const [kind,surfaces] of Object.entries(world.districtGeometry.surfaces)){
    const b=new GeometryBatch(),curb=new GeometryBatch(),walk=kind.startsWith('walk'),local=kind.endsWith('Local');
    for(const p of surfaces){
      planar(b,p.footprint,p.holes,walk?.151:kind==='cycle'?.105:.083,local?'#ffffff':walk?'#dbd3c0':kind==='cycle'?'#c9c6b9':'#ffffff',local?3.4:walk?3.6:4.04);
      if(walk)for(const ring of [p.footprint,...p.holes])for(let i=0;i<ring.length;i++){
        const a=ring[i],c=ring[(i+1)%ring.length];curb.quad([a[0],.045,a[1]],[c[0],.045,c[1]],[c[0],.15,c[1]],[a[0],.15,a[1]],'#b2afa2');
      }
    }
    const photo=local?'jinyang-pavement/'+(walk?'station-pavers':'zaozhuang-asphalt')+'.webp':
      'road-surfaces/'+(walk?'pavement_03':'asphalt_04')+'-Diffuse.webp';
    b.finish(group,streetSurface(texture(photo),walk),'金杨'+({road:'实际车行道',walk:'人行道',cycle:'自行车道',roadLocal:'枣庄路实拍沥青',walkLocal:'张杨北路实拍铺地'}[kind]));
    curb.finish(group,material(),'金杨路缘石');
  }
}
async function json(name){
  const response=await fetch(new URL('jinyang/'+name,folder));if(!response.ok)throw Error('金杨街区数据 '+response.status);
  return response.json();
}
export async function loadJinyangWorld(){
  const [world,canopyData,roofPhotos]=await Promise.all([json('world.json'),json('canopy.json'),
    fetch(new URL('jinyang-rooftops/index.json',folder)).then(r=>{if(!r.ok)throw Error('屋顶航片索引读取失败');return r.json();})]);
  world.roofPhotos=roofPhotos;
  world.districtGeometry.canopy=canopyData.trees.map((tree,slot)=>[...tree,slot]);return world;
}
export function buildJinyangGeometry(scene,world,options={}){
  const group=new THREE.Group();group.name='金桥路站—金杨第一商城实地图街区';scene.add(group);
  const excluded=new Set(['w851967887',terminalAnnexId,...(options.excludeBuildingIds||[])]);
  const corner=prepareCornerBlock(world);
  if(corner){
    excluded.add(corner.block.id);excluded.add(corner.podium.id);
    addCornerBlock(group,corner);
  }
  land(group,world);buildings(group,world,excluded);structures(group,world);
  bridgeGeometry(group,world.districtGeometry.decks,world.roads);buildJinyangCanopy(group,world.districtGeometry.canopy||[]);
  for(const mesh of group.children){
    mesh.receiveShadow=true;
    if(/立面|屋面|屋檐|箱梁|隔音屏|桥墩|树冠$|树干/.test(mesh.name))mesh.castShadow=true;
  }
  return {...createJinyangFloors(world.districtGeometry.decks),group};
}
