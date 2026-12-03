import {profiles} from './atlas.js';
import {drawTravelPin,mapProjection} from './travel-map.js';

const streetCache=new WeakMap();
function streetCandidates(world){
  if(streetCache.has(world))return streetCache.get(world);
  const priority=['世纪大道','陆家嘴环路','花园石桥路','东泰路','丰和路','银城中路','浦东南路','陆家嘴西路','滨江大道','陆家嘴东路','银城路','富城路'];
  const byName=new Map();
  for(const r of world.roads){
    if(!r.name||r.name.length>18)continue;
    let street=byName.get(r.name);
    if(!street){street={name:r.name,length:0,segments:[]};byName.set(r.name,street);}
    for(let i=1;i<r.points.length;i++){
      const a=r.points[i-1],b=r.points[i];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      street.length+=length;
      street.segments.push({p:[(a[0]+b[0])/2,(a[1]+b[1])/2],length,angle:Math.atan2(b[1]-a[1],b[0]-a[0])});
    }
  }
  const ranked=priority.map(name=>byName.get(name)).filter(Boolean);
  const remaining=[...byName.values()].filter(street=>!priority.includes(street.name));
  remaining.sort((a,b)=>b.length-a.length);
  ranked.push(...remaining.slice(0,12));
  for(const street of ranked)street.segments.sort((a,b)=>b.length-a.length);
  streetCache.set(world,ranked);return ranked;
}
export function drawMap(canvas, world, state, {full=false, target=null, route=null, photoPoints=[],coverage=null,bounds=null}={}) {
  const r=canvas.getBoundingClientRect();
  if(!r.width||!r.height)return;
  const w=r.width,h=r.height,d=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}
  const ctx=canvas.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#223b40';ctx.fillRect(0,0,w,h);
  const {scale,xy}=mapProjection(w,h,world,state,{full,photoPoints,bounds});
  function path(points,fill,stroke,width=1){
    if(!points?.length)return;
    ctx.beginPath();points.forEach((p,i)=>{const [x,y]=xy(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  for(const a of world.water)for(const ring of a.polygons)path(ring,'#466c7b');
  for(const a of world.parks||[])path(a.footprint,'#3f6150');
  const polygons=[];
  for(const a of world.buildings){
    const color=coverage?(coverage.photographed.has(a.id)?'#edad59':world.jiufangFacades?.get(a.id)?.photoMatch?'#a7d8ed':world.jiufangFacades?.get(a.id)?.onlineObservation?'#a0d9be':(a.gers||a.geometrySource?.includes('8174931'))?'#65a49e':'#6b7774'):'#324b50';
    path(a.footprint,color);
    if(coverage)polygons.push({building:a,screenRing:a.footprint.map(xy)});
  }
  if(coverage){
    ctx.setLineDash([2,2]);
    for(const a of world.buildingAudit?.candidateOutlines||[])path([...a.footprint,a.footprint[0]],null,'#969077',.8);
    ctx.setLineDash([]);
  }
  for(const r of world.roads){
    if(r.width<4&&!full)continue;
    path(r.points,null,coverage?.sampledRoads.has(r.id)?'#c7987c':r.width>=9?'#98a59f':'#657b7b',Math.max(.55,r.width*scale*.78));
  }
  if(coverage){
    ctx.setLineDash([4,2]);for(const r of world.gradeRoads?.ways||[])path(r.points,null,r.mode==='drive'?'#c097c2':'#9a88ac',.9);ctx.setLineDash([]);
    for(const r of world.walkways||[])path(r.points,null,'#b6d39a',1.25);
  }
  if(full&&world.jiufangSurvey){
    const {ring,gates}=world.jiufangSurvey;
    ctx.setLineDash([3,3]);path([...ring,ring[0]],null,'#93b9a3',bounds?1.6:1);ctx.setLineDash([]);
    for(const rail of world.jiufangSurvey.curbRails||[])path(rail.p,null,'#78cecd',bounds?2:1.4);
    if(bounds)for(const wall of world.jiufangSurvey.walls||[])path(wall.p,null,'#e4bd85',2);
    if(bounds)for(const gate of gates){
      const [x,y]=xy(gate.p);
      ctx.fillStyle='#ffdb91';ctx.fillRect(x-3,y-3,6,6);
      ctx.font='600 12px Microsoft YaHei';ctx.strokeStyle='#21363a';ctx.lineWidth=3;
      const label=gate.id+' 弄';ctx.strokeText(label,x+6,y+3);ctx.fillText(label,x+6,y+3);
    }
  }
  if(full && photoPoints.length){
    ctx.fillStyle='#7fe1ef';ctx.strokeStyle='#174851';ctx.lineWidth=1;
    for(const point of photoPoints){
      const [x,y]=xy([point.x,point.z]);
      ctx.beginPath();ctx.arc(x,y,point.kind==='sphere'?5:coverage?1.8:2.7,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
  if(route){path(route,null,'#263729',full?5:4);path(route,null,'#d9f78a',full?2.8:2.2);}
  ctx.font='600 '+(full?13:10)+'px Microsoft YaHei, sans-serif';ctx.textBaseline='middle';
  for(const lm of world.landmarks){
    const [x,y]=xy(lm.position);ctx.beginPath();ctx.arc(x,y,full?4:2.6,0,Math.PI*2);ctx.fillStyle='#ffca8a';ctx.fill();
    if(full){const left=lm.type==='shanghai'||lm.type==='pearl';ctx.textAlign=left?'right':'left';const tx=x+(left?-7:7),ty=y+(lm.type==='jinmao'?-6:4);ctx.strokeStyle='#203539';ctx.lineWidth=3;ctx.strokeText(profiles[lm.type]?.short||lm.name,tx,ty);ctx.fillStyle='#faf3d9';ctx.fillText(profiles[lm.type]?.short||lm.name,tx,ty);}
  }
  if(full){
    const occupied=world.landmarks.map(l=>{const [x,y]=xy(l.position);return {x,y,margin:55};});
    ctx.textAlign='center';ctx.font='12px Microsoft YaHei, sans-serif';ctx.lineWidth=3.2;
    for(const {name,segments} of streetCandidates(world)){
      for(const seg of segments){
        const [x,y]=xy(seg.p);
        if(x<36||x>w-36||y<14||y>h-14||occupied.some(r=>Math.abs(x-r.x)<r.margin&&Math.abs(y-r.y)<24))continue;
        let rot=seg.angle;if(rot>Math.PI/2)rot-=Math.PI;else if(rot<-Math.PI/2)rot+=Math.PI;
        ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.strokeStyle='#263d40';ctx.fillStyle='#d8e4da';
        ctx.strokeText(name,0,0);ctx.fillText(name,0,0);ctx.restore();occupied.push({x,y,margin:65});break;
      }
    }
    const [rx,ry]=xy([-560,-540]);ctx.fillStyle='#adcbd4';ctx.fillText('黄 浦 江',rx,ry);
  }
  if(target){const [x,y]=xy(target);ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.strokeStyle='#e6ff73';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#e6ff73';ctx.fillRect(x-2,y-2,4,4);}
  if(Number.isFinite(state.carX)){const [x,y]=xy([state.carX,state.carZ]);ctx.fillStyle='#ffb588';ctx.fillRect(x-2,y-2,4,4);}
  const [x,y]=xy([state.x,state.z]);ctx.save();ctx.translate(x,y);ctx.rotate(state.heading||0);ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,3.5);ctx.lineTo(-6,6);ctx.closePath();ctx.fillStyle='#e6ff73';ctx.fill();ctx.strokeStyle='#142226';ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
  drawTravelPin(ctx,xy,w,h,full);
  ctx.fillStyle='#eef6db';ctx.textAlign='left';ctx.font='bold 12px Consolas';ctx.fillText('N',9,12);
  ctx.beginPath();ctx.moveTo(12,20);ctx.lineTo(9,28);ctx.lineTo(15,28);ctx.closePath();ctx.fill();
  const meters=bounds?100:full?200:100,width=meters*scale,rx=w-10;ctx.strokeStyle='#def0df';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(rx-width,h-12);ctx.lineTo(rx-width,h-8);ctx.lineTo(rx,h-8);ctx.lineTo(rx,h-12);ctx.stroke();ctx.textAlign='right';ctx.font='10px Microsoft YaHei';ctx.fillText(meters+' 米',rx,h-17);
  return [...photoPoints.map(p=>({id:p.id,screen:xy([p.x,p.z])})),...polygons];
}
