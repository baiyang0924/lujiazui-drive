import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch} from './geometry.js';
import {roofUV,loadRoofImagery,aerialRoofMaterial} from './jiufang-roof-imagery.js';
import {addHousingShops,addArchBalcony,stairArch} from './jiufang-housing-fronts.js';
import {addLaneCommercialHall} from './jiufang-housing-hall.js';

const source = file => new URL('../../data/jiufang-facades/' + file, import.meta.url).href;
const metal = 0xb8bcaf, recess = 0x474e47, casing = 0xd7d1b7;
const plasterTones = [0xddcda7,0xe2d7b7,0xd8d1b8,0xe0d1ae,0xd7c9aa,0xe5d9bf];

function seed(id) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function newBatch() {
  return Object.fromEntries(['stucco','paint','windows','roof','sign','observed','observedRoof','aerialRoof','aerialObservedRoof'].map(k=>[k,new GeometryBatch()]));
}
function makeWall(a,b) {
  const length = Math.hypot(b[0]-a[0],b[1]-a[1]);
  const tx=(b[0]-a[0])/length, tz=(b[1]-a[1])/length;
  return {length,tx,tz,nx:-tz,nz:tx,
    p:(s,y,d=0)=>[a[0]+tx*s-tz*d,y,a[1]+tz*s+tx*d],
    midpoint:[(a[0]+b[0])/2,(a[1]+b[1])/2]};
}
function panel(batch,w,x0,x1,y0,y1,depth,color) {
  batch.quad(w.p(x0,y0,depth),w.p(x1,y0,depth),w.p(x1,y1,depth),w.p(x0,y1,depth),color);
}
function ledge(batch,w,x0,x1,y0,y1,front,color,back=0) {
  const lower=[w.p(x0,y0,back),w.p(x0,y0,front),w.p(x1,y0,front),w.p(x1,y0,back)];
  const upper=[w.p(x0,y1,back),w.p(x0,y1,front),w.p(x1,y1,front),w.p(x1,y1,back)];
  for(let i=0;i<3;i++)batch.quad(lower[i],lower[i+1],upper[i+1],upper[i],color);
  batch.quad(...upper,color);
  batch.quad(lower[3],lower[2],lower[1],lower[0],color);
}
function uvQuad(batch,points,u0,v0,u1,v1,color=0xffffff) {
  const uv=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
  for(const i of [0,1,2,0,2,3])batch.vertex(points[i],color,...uv[i]);
}
function pane(batch,pts,index,tint=0xffffff,start=0,end=1) {
  // Padding prevents the neighbouring photograph's frame from bleeding into the glass.
  const u=(index%4)*.25, v=index<4?.5:0;
  uvQuad(batch,pts,u+.002+.246*start,v+.004,u+.002+.246*end,v+.496,tint);
}
function windowUnit(batch,w,c,span,y,floorH,index,variant,detail) {
  const width=Math.min(span*.75,3.1),x0=c-width/2,x1=c+width/2;
  const sill=y+floorH*.23,top=y+floorH*.84;
  const opening=[w.p(x0,sill,.047),w.p(x1,sill,.047),w.p(x1,top,.047),w.p(x0,top,.047)];
  pane(batch.windows,opening,index%8);
  if(!detail)return;
  ledge(batch.paint,w,x0-.09,x1+.09,sill-.07,sill+.015,.16,0xd8d0bb);
  if(variant===1){
    // Raised sliding balcony enclosure. The glass returns at both ends.
    const d=.46;
    ledge(batch.paint,w,x0-.09,x1+.09,sill-.32,sill-.03,d+.04,0xc9c0a8);
    pane(batch.windows,[w.p(x0,sill,d),w.p(x1,sill,d),w.p(x1,top,d),w.p(x0,top,d)],index%8);
    for(const x of [x0,x1])pane(batch.windows,[w.p(x,sill,.06),w.p(x,sill,d),w.p(x,top,d),w.p(x,top,.06)],7,0x969e98);
    for(const x of [x0,(x0+x1)/2,x1])panel(batch.paint,w,x-.026,x+.026,sill,top,d+.014,metal);
    ledge(batch.paint,w,x0-.06,x1+.06,top,top+.07,d+.035,casing);
  }else if(variant===2){
    // Offset window cages with fine divisions and a laundry rail across the face.
    const d=.39;
    if(index%3===1){
      const offset=span*.09;
      for(const x of [x0+offset,x1-offset])ledge(batch.paint,w,x-.025,x+.025,sill+.22,sill+.25,.71,0x8c8f86);
      panel(batch.paint,w,x0+offset,x1-offset,sill+.22,sill+.25,.71,0xb5afa0);
      if(index===4){
        const left=x0+offset+.09;
        panel(batch.paint,w,left,left+.44,sill-.34,sill+.21,.70,0xa8655a);
        panel(batch.paint,w,left+.50,left+.86,sill-.24,sill+.21,.70,0xb9c4b9);
      }
    }
    for(let j=0;j<=7;j++){const x=x0+width*j/7;panel(batch.paint,w,x-.014,x+.014,sill,top-.09,d,0x8e9185);}
    for(const y of [sill+.15,(sill+top)/2,top-.12])
      ledge(batch.paint,w,x0-.07,x1+.07,y,y+.032,d+.03,0xa8a99a,d-.04);
    for(const x of [x0,x1])ledge(batch.paint,w,x-.028,x+.028,sill,top-.08,d,metal);
  }
}
function acUnit(batch,w,c,y,sign) {
  const x0=c-.37,x1=c+.37,front=.40;
  ledge(batch.paint,w,x0,x1,y,y+.44,front,0xc1c3b4,.02);
  panel(batch.paint,w,x0+.04,x0+.35,y+.06,y+.36,front+.008,0x8a9187);
  const cx=c+.14,cy=y+.22;
  for(let j=0;j<12;j++){
    const t=j*Math.PI/6,tt=(j+1)*Math.PI/6;
    batch.paint.triangle(w.p(cx,cy,front+.014),w.p(cx+.16*Math.cos(t),cy+.16*Math.sin(t),front+.014),
      w.p(cx+.16*Math.cos(tt),cy+.16*Math.sin(tt),front+.014),j%2?0x777f74:0x81897b);
  }
  for(let i=0;i<4;i++)panel(batch.paint,w,x0+.07,x0+.32,y+.08+.07*i,y+.10+.07*i,front+.02,casing);
  for(const x of [c-.25,c+.25])ledge(batch.paint,w,x-.028,x+.028,y-.07,y,.38,0x686f64);
  if(sign)panel(batch.paint,w,x1-.16,x1-.055,y+.36,y+.392,front+.02,0x678d99);
}
function port(batch,w,c,cy) {
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,b=(i+1)*Math.PI/8,r=.34,rr=.29;
    const p=(ang,r,d)=>w.p(c+Math.cos(ang)*r,cy+Math.sin(ang)*r,d);
    batch.paint.quad(p(a,r,.08),p(b,r,.08),p(b,rr,.09),p(a,rr,.09),casing);
    batch.paint.triangle(w.p(c,cy,.07),p(a,rr,.07),p(b,rr,.07),0x536360);
  }
}
function curvedBay(batch,w,c,width,sill,top,index,open=false,caged=false) {
  const half=width/2,N=6;
  const p=(i,y,extra=0)=>{const t=(i/N-.5)*Math.PI;
    return w.p(c+half*Math.sin(t),y,.075+.66*Math.cos(t)+extra);};
  for(let i=0;i<N;i++){
    if(!open)pane(batch.windows,[p(i,sill),p(i+1,sill),p(i+1,top),p(i,top)],index%8,[0xd1d4c4,0xd9dcda,0xd3dbda,0xc1c7c2][index%4],i/N,(i+1)/N);
    for(const [y0,y1] of [[sill-.25,sill],[top,top+.13]])
      batch.paint.quad(p(i,y0,.025),p(i+1,y0,.025),p(i+1,y1,.025),p(i,y1,.025),casing);
    batch.paint.quad(p(i,sill-.25),p(i+1,sill-.25),w.p(c+half*(2*(i+1)/N-1),sill-.25),w.p(c+half*(2*i/N-1),sill-.25),0xaeab99);
    const a=p(i,sill,.012),b=p(i,open?sill+.62:top,.012),dx=w.tx*.032,dz=w.tz*.032;
    batch.paint.quad(a,[a[0]+dx,a[1],a[2]+dz],[b[0]+dx,b[1],b[2]+dz],b,0x848b85);
    const y=open?sill+.62:sill+(top-sill)*.73;
    batch.paint.quad(p(i,y,.012),p(i+1,y,.012),p(i+1,y+.029,.012),p(i,y+.029,.012),metal);
    if(caged){
      for(const frac of [.17,.39,.60,.82]){
        const t=i+frac,lo=p(t,sill,.096),hi=p(t,top,.096),x=w.tx*.014,z=w.tz*.014;
        batch.paint.quad(lo,[lo[0]+x,lo[1],lo[2]+z],[hi[0]+x,hi[1],hi[2]+z],hi,0x8d918b);
      }
    }
  }
}
function glazedBalcony(batch,w,c,span,y,floorH,index,open) {
  const half=Math.min(span*.445,2.05),x0=c-half,x1=c+half;
  const sill=y+floorH*.25,top=y+floorH*.9,depth=.72;
  const form=[[-half,.26],[-half+.29,depth],[half-.29,depth],[half,.26]];
  const points=(h,extra=0)=>form.map(([x,d])=>w.p(c+x,h,d+extra));
  const panels=(y0,y1,extra,color)=>{
    const l=points(y0,extra),h=points(y1,extra);
    for(let k=0;k<3;k++)batch.paint.quad(l[k],l[k+1],h[k+1],h[k],color);
  };
  panels(sill-.42,sill,0,0xc9c4a9);
  panels(sill-.45,sill-.37,.025,0xaba991);
  panels(top,top+.12,.025,casing);
  const low=points(sill),high=points(top);
  for(let k=0;k<3;k++){
    if(!open)pane(batch.windows,[low[k],low[k+1],high[k+1],high[k]],(index+k)%7,0xe4e9dc);
    else if(k===1)panel(batch.paint,w,x0+.29,x1-.29,sill-.02,sill+.08,depth+.01,metal);
  }
  for(let j=0;j<=6;j++){
    const x=x0+.29+(half*2-.58)*j/6,limit=open?sill+.66:top;
    panel(batch.paint,w,x-.022,x+.022,sill,limit,depth+.015,0x888f84);
  }
  for(const pos of open?[sill+.62]:[sill+(top-sill)*.72])
    panel(batch.paint,w,x0+.26,x1-.26,pos,pos+.045,depth+.02,metal);
  batch.paint.quad(low[0],low[1],low[2],low[3],0xa39d86);
}
function crown(batch,w,c,width,y){
  // The uppermost bays in the 757 photograph rise into a shallow curved parapet.
  const N=10,edges=[];
  for(let i=0;i<=N;i++){
    const dx=width*(i/N-.5),h=y+.08+.48*Math.sin(Math.PI*i/N);
    edges.push([dx,h]);
  }
  for(let i=0;i<N;i++){
    const [a,h]=edges[i],[b,hh]=edges[i+1];
    batch.paint.quad(w.p(c+a,y-.24,.14),w.p(c+b,y-.24,.14),w.p(c+b,hh,.14),w.p(c+a,h,.14),0xe8dabe);
    batch.paint.quad(w.p(c+a,h-.065,.17),w.p(c+b,hh-.065,.17),w.p(c+b,hh+.015,.17),w.p(c+a,h+.015,.17),0xb5b0a0);
  }
}
function dormer(batch,w,c,eave,width) {
  const p=(x,y,d=0)=>w.p(c+x,eave+y,d);
  batch.paint.triangle(p(-width/2,-.02,.08),p(width/2,-.02,.08),p(0,.74,.08),0xc4bda6);
  batch.paint.triangle(p(-width*.22,.02,.09),p(width*.22,.02,.09),p(0,.40,.09),0x82887b);
  for(const s of [-1,1]){
    const x=width/2*s;
    batch.paint.quad(p(x,-.02,.11),p(0,.74,.11),p(0,.76,-.68),p(x,-.01,-.68),0x969084);
    batch.paint.quad(p(x,-.04,.13),p(0,.72,.13),p(0,.79,.13),p(x,.04,.13),0xe5dec8);
  }
}
function shop(batch,w) {
  const width=Math.min(5.25,w.length-.55);if(width<2)return;
  const c=w.length/2,x0=c-width/2,x1=c+width/2;
  ledge(batch.paint,w,x0-.07,x1+.07,.08,2.50,.11,0x584a3a);
  pane(batch.windows,[w.p(x0+.12,.12,.135),w.p(c-.38,.12,.135),w.p(c-.38,2.27,.135),w.p(x0+.12,2.27,.135)],7,0xa3afac);
  panel(batch.paint,w,c-.28,c+.7,.08,2.32,.14,0x343c37);
  for(const x of [x0+.12,c-.33,c+.73,x1-.09])panel(batch.paint,w,x-.03,x+.03,.1,2.32,.155,metal);
  batch.paint.quad(w.p(x0,2.37,.88),w.p(x1,2.37,.88),w.p(x1,2.62,.095),w.p(x0,2.62,.095),0xcc9993);
  panel(batch.paint,w,x0,x1,2.25,2.37,.88,0xb66b6b);
  uvQuad(batch.sign,[w.p(x0,2.67,.2),w.p(x1,2.67,.2),w.p(x1,3.51,.2),w.p(x0,3.51,.2)],0,0,1,1);
}
function roof(batch,record,eave,imagery) {
  const house=imagery?.index.buildings[record.id];
  const [dx,dz]=record.axis;
  for(const ring of record.roofPlanes){
    const points=ring.map(p=>new THREE.Vector2(p[0],p[1]));
    const ids=THREE.ShapeUtils.triangulateShape(points,[]);
    for(const tri of ids)for(const i of [tri[0],tri[2],tri[1]]){
      const [x,z,f]=ring[i];
      if(house){
        const part=record.photoSurface?batch.aerialObservedRoof:batch.aerialRoof;
        const scale=record.photoSurface?[2.2,1.06]:[3.9,3.2];
        part.vertex([x,eave+record.roofRise*f,z],house.tint,(x*dx+z*dz)/scale[0],(z*dx-x*dz)/scale[1]);
        (part.roofCoords??=[]).push(...roofUV(x,z,house,imagery.index));
      }else if(record.photoSurface){
        batch.observedRoof.vertex([x,eave+record.roofRise*f,z],0xffffff,(x*dx+z*dz)/2.2,(z*dx-x*dz)/1.06);
      }else batch.roof.vertex([x,eave+record.roofRise*f,z],record.roofColor,(x*dx+z*dz)/3.9,(z*dx-x*dz)/3.2);
    }
    if(record.photoSurface)continue;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      // Split faces share a ridge. Only the true perimeter has a vertical gable return.
      if(a[2]===1&&b[2]===1 || Math.max(a[2],b[2])<.015)continue;
      batch.stucco.quad([a[0],eave,a[1]],[b[0],eave,b[1]],[b[0],eave+record.roofRise*b[2],b[1]],[a[0],eave+record.roofRise*a[2],a[1]],0xe1d6b7,3,1);
    }
  }
}
function southwestEaves(batch,w,eave){
  // Only this photographed short wall receives the rectified cornice material.
  // The sample covers about two metres of trim in the original frame.
  const d=.19;
  uvQuad(batch,[w.p(0,eave-.46,d),w.p(w.length,eave-.46,d),w.p(w.length,eave+.006,d),w.p(0,eave+.006,d)],0,.012,w.length/2.36,.988);
}
function quoin(batch,w,y,floorH){
  for(let j=0;j<7;j++){
    const y0=y+j*floorH/7+.015,wid=j%2?.24:.42;
    for(const start of [0,w.length-wid])
      panel(batch.paint,w,start,start+wid,y0,y0+floorH/7-.025,.026,0x9faaa0);
  }
}
function narrowWindow(batch,w,c,y,floorH,index,caged){
  const h=floorH*.52,half=.30;
  const y0=y+floorH*.31;
  pane(batch.windows,[w.p(c-half,y0,.043),w.p(c+half,y0,.043),w.p(c+half,y0+h,.043),w.p(c-half,y0+h,.043)],index%6);
  ledge(batch.paint,w,c-half-.05,c+half+.05,y0-.07,y0+.025,.115,0xd0cbbb);
  if(caged)for(let j=0;j<5;j++){const k=c-half+j*half/2;panel(batch.paint,w,k-.014,k+.014,y0,y0+h,.21,0x929688);}
}
function openStair(batch,w,c,span,y,fh,level){
  const a=c-span*.27,b=c+span*.27,bottom=y+.06;
  panel(batch.paint,w,a,b,bottom,y+fh-.08,.055,0x535955);
  for(const x of [a,b])ledge(batch.paint,w,x-.09,x+.09,bottom,y+fh,.27,0xc9c5ac);
  ledge(batch.paint,w,a,b,y+fh*.39,y+fh*.46,.21,0xa8a99a);
  // 每层的楼梯斜梁在阴影中交替转向，与密排玻璃窗分开建。
  const x0=level%2?a:b,x1=level%2?b:a;
  batch.paint.quad(w.p(x0,y+.23,.12),w.p(x1,y+fh*.64,.12),w.p(x1,y+fh*.64+.10,.12),w.p(x0,y+.33,.12),0x9d9f93);
  for(let j=0;j<=8;j++){const x=a+(b-a)*j/8;panel(batch.paint,w,x-.012,x+.012,bottom,y+.91,.24,0x777e70);}
  ledge(batch.paint,w,a,b,y+.89,y+.93,.26,0x8b9586);
}
function canopyDoor(batch,w,c){
  panel(batch.paint,w,c-.45,c+.45,.10,2.03,.055,0x507264);
  const a=c-.88,b=c+.88;
  batch.paint.quad(w.p(a,2.13,.88),w.p(b,2.13,.88),w.p(b,2.45,.06),w.p(a,2.45,.06),0x587f9c);
  panel(batch.paint,w,a,b,2.07,2.13,.88,0x7693a5);
}
function buildOne(batch,b,record,group,world,shopMaterial,imagery) {
  const id=seed(b.id),poly=b.footprint.slice();
  if(poly[0][0]===poly.at(-1)[0]&&poly[0][1]===poly.at(-1)[1])poly.pop();
  const area=poly.reduce((s,p,i)=>{const n=poly[(i+1)%poly.length];return s+p[0]*n[1]-p[1]*n[0];},0);
  if(area>0)poly.reverse();
  const walls=poly.map((p,i)=>makeWall(p,poly[(i+1)%poly.length])).filter(w=>w.length>.12);
  const match=record.photoMatch,shopHouse=match?.style==='curved';
  const obs=record.onlineObservation, pattern=obs?.pattern,red=record.redGroup||pattern==='red-arches';
  const flatYellow=b.id==='jy-ac6d06f5-4f0c-4d3c-8b14-805a0026f4e7';
  const curved=shopHouse||match?.style==='street-curves'||pattern==='round-ports';
  const eave=record.height-record.roofRise,levelCount=match?.floorCount||record.floorCount;
  const floorH=(eave-.10)/levelCount;
  const color=flatYellow?0xecc463:red?0xe1dfd3:curved?0xe8d8ac:match||obs?0xe3d8b8:plasterTones[id%plasterTones.length];
  const gate=match?.referencePosition;
  const streetNormal=record.frontageGate==='685'?[.884,.468]:[.705,.709];
  const facing=w=>gate?(gate[0]-w.midpoint[0])*w.nx+(gate[1]-w.midpoint[1])*w.nz:0;
  const commercial=shopHouse?walls.filter(w=>w.length>=12&&facing(w)>1).sort((a,b)=>{
    const score=w=>w.length/Math.max(1,Math.hypot(gate[0]-w.midpoint[0],gate[1]-w.midpoint[1]))*Math.max(0,facing(w));
    return score(b)-score(a);
  })[0]:null;
  const strip=b.id==='w759951875'?'685':b.id==='w742851914'?'785':null;
  const outward=w=>w.nx*streetNormal[0]+w.nz*streetNormal[1];
  const shopWall=strip?walls.filter(w=>w.length>15&&outward(w)>.6).sort((a,b)=>b.length-a.length)[0]:null;
  const retailBand=['jy-b8707264-ebc9-4f18-b762-88cbdd040a84','w759951875','w759951876','w742851914','jy-d03f0f20-0764-484a-8b86-2331f1ac5e22'].includes(b.id);
  const photoHeading=obs?Number(new URL(obs.url).hash.match(/heading=([-\d.]+)/)?.[1])*Math.PI/180:0;
  const facesPhoto=w=>obs&&(-Math.sin(photoHeading)*w.nx+Math.cos(photoHeading)*w.nz)>.38;
  for(let wi=0;wi<walls.length;wi++){
    const w=walls[wi],len=w.length;
    batch.stucco.quad(w.p(0,.06),w.p(len,.06),w.p(len,eave),w.p(0,eave),color,len/4.7,eave/7);
    panel(batch.paint,w,0,len,.08,.47,.02,0xaaa68f);
    ledge(batch.paint,w,0,len,eave-.19,eave+.025,.18,match?0xc8bfab:0xbab5a3);
    if(record.photoSurface&&w.nz>.76&&w.nx<-.30)southwestEaves(batch.observed,w,eave);
    if(len<2.4)continue;
    const main=Math.abs(w.tx*record.axis[0]+w.tz*record.axis[1])>.58;
    const maskedEnd=!main&&obs?.blankGable&&w.nx<-.2;
    if(maskedEnd)continue;
    const slim=!main&&(pattern==='narrow-gable'||pattern==='cages'||b.id==='w759951885');
    const n=slim?(b.id.startsWith('jy-7f7e')?1:2):Math.max(1,Math.floor(len/(main?(red?5.7:3.65):4.95)));
    const span=len/n;
    const detailed=!!match||!!obs;
    const showBays=main&&(obs?.mainSide==='south'?w.nz>0:facesPhoto(w));
    const street=retailBand&&len>15&&outward(w)>.63;
    if(w===shopWall){
      const o=addHousingShops(group,b,w,gate,batch.paint,strip,shopMaterial);
      if(o){world.landmarkObstacles??=[];world.landmarkObstacles.push(o);}
    }
    if(street){
      panel(batch.paint,w,0,len,.09,2.76,.043,0x5c6763);
      panel(batch.paint,w,0,len,2.77,3.21,.048,0x6f7472);
      for(let j=0;j<n*2;j++)panel(batch.paint,w,len*j/(n*2),len*j/(n*2)+.055,.10,2.74,.07,0x919a92);
    }
    for(let level=0;level<levelCount;level++){
      const y=.09+level*floorH;
      if(obs||match)quoin(batch,w,y,floorH);
      if((obs||match)&&!flatYellow)panel(batch.paint,w,0,len,y+.018,y+.047,.02,0xafb0a1);
      if(curved && len>=3){
        const height=.31;
        for(const x of [0,len-.34])panel(batch.paint,w,Math.max(0,x),Math.min(len,x+.34),y+.10,y+floorH-.11,.038,0xc6c0aa);
        for(const x of [0,len-.53])panel(batch.paint,w,Math.max(0,x),Math.min(len,x+.53),y+.39,y+.39+height,.045,0xa49f90);
      }
      for(let i=0;i<n;i++){
        const c=(i+.5)*span;
        if(level===0 && w===commercial && Math.abs(c-len/2)<3)continue;
        const index=(id%43+wi*7+i*13+level*(i%3+4))%8;
        const v=(wi+i*2)%4;
        const plainBack=facesPhoto(w)&&['w759951883','w742851915','w742851916','jy-a0bfcb68-5920-4523-8b1a-def9ea7d3452'].includes(b.id);
        const towardsGate=match && facing(w)>8;
        if(level===0 && street)continue;
        if(slim){
          narrowWindow(batch,w,c,y+(i%2)*floorH*.15,floorH,index,(i+level)%4===0);
          continue;
        }
        if(flatYellow){
          const width=Math.min(span*.91,3.3),y0=y+.25*floorH,top=y+.81*floorH;
          ledge(batch.paint,w,c-width/2-.055,c+width/2+.055,y0-.075,top+.064,.085,0xe9e8d9);
          pane(batch.windows,[w.p(c-width/2,y0,.09),w.p(c+width/2,y0,.09),w.p(c+width/2,top,.09),w.p(c-width/2,top,.09)],index);
          continue;
        }
        if(pattern==='stairwell'&&main&&facesPhoto(w)&&(i===Math.floor(n/3)||i===Math.floor(2*n/3))){
          openStair(batch,w,c,span,y,floorH,level);continue;
        }
        if(pattern==='blue-hoods'&&level===0&&len>5&&i===Math.floor(n/2)){canopyDoor(batch,w,c);continue;}
        if(red && main){
          if(w.nz>0)addArchBalcony(batch,w,c,span,y,floorH,pane,index,level===levelCount-1);
          else{
            windowUnit(batch,w,c,span,y,floorH,index,level%3===1?2:0,true);
            if(i%2===0){panel(batch.paint,w,c-.54,c+.54,y+.15,y+floorH*.73,.058,0x646f69);
              stairArch(batch,w,c,.57,y+.05,y+floorH*.73,0xae5747);}
          }
          if(level===levelCount-1)ledge(batch.paint,w,0,len,eave-.14,eave+.07,.20,0xb46355);
          continue;
        }
        if(pattern==='enclosed'&&showBays&&len>7&&i%3!==1){
          curvedBay(batch,w,c,Math.min(3.65,span*.84),y+floorH*.24,y+floorH*.88,index,(i+2*level)%6===0,(i+level)%4===0);
          if(!level&&i%4===0&&['jy-8acf37eb','jy-c81b2954','jy-dc21320b'].includes(b.id.slice(0,11))){
            for(const x of [c-.97,c+.97])ledge(batch.paint,w,x-.032,x+.032,y+1.62,y+1.68,1.11,0x5b8ba4);
            panel(batch.paint,w,c-1.06,c+1.06,y+1.63,y+1.68,1.11,0x648da2);
          }
          continue;
        }
        if(curved && (towardsGate||main||facesPhoto(w)) && len>5 && (towardsGate?i%2===n%2||i===n-1:(i+wi)%3===0)){
          const width=Math.min(2.5,span*.69);
          curvedBay(batch,w,c,width,y+.23*floorH,y+.82*floorH,index);
          if((shopHouse||b.id.startsWith('jy-643bfe15'))&&span-width>.7&&level>0&&(i%3===0||i===n-1))
            port(batch,w,c+width/2+.42,y+floorH*.64);
          if(level===levelCount-1&&(!record.photoSurface||main)){
            crown(batch,w,c,width+.50,eave);
            dormer(batch,w,c-width*.35,eave+.18,Math.min(width*.76,1.6));
          }
        }else if((match?.style==='balconies' && (towardsGate||main) && len>5.1) ||
          (record.frontageGate && len>20 && w.nx*streetNormal[0]+w.nz*streetNormal[1]>.75 && i%3!==1)){
          glazedBalcony(batch,w,c,span,y,floorH,index,(i+level*3+wi)%8===0);
        }else{
          const solarSide=main&&w.nz>-.28;
          const typical=solarSide&&((i+wi)%3!==1) ? 1 :
            main&&(i+id)%5===0&&level>0&&(level+i)%3===1 ? 2 : 0;
          const variant=pattern==='cages'||pattern==='stairwell'||pattern==='blue-hoods'?(index+level)%3===0?0:2:detailed?(curved&&towardsGate?2:curved&&v%2===0?2:v%3):typical;
          windowUnit(batch,w,c,span,y,floorH,index,plainBack?(index%4===0?2:0):variant,detailed||variant!==0);
        }
        if(level>0 && span>=3.2 && (detailed ? (level+i+wi)%3===1 :
          main&&(id+i+wi)%4===0&&(i+level)%3===1))
          acUnit(batch,w,c-span*.40,y+floorH*.20,detailed);
      }
    }
    if(detailed && len>5){
      for(const c of [.22,len-.24])ledge(batch.paint,w,c-.032,c+.032,.14,eave,.13,0xb7b5a3);
    }
    if(w===commercial)shop(batch,w);
  }
  if(flatYellow){
    const points=poly.map(p=>new THREE.Vector2(...p));
    for(const tri of THREE.ShapeUtils.triangulateShape(points,[])){
      const vertices=tri.map(i=>[poly[i][0],eave+.06,poly[i][1]]);
      batch.paint.triangle(...vertices,0x8b8980);
    }
  }else roof(batch,record,eave,imagery);
}

export async function addJiufangFacades(group,world,data,roofImages) {
  if(!data){
    const res=await fetch(source('facades.json'));
    if(!res.ok)throw Error('九街坊住宅占地资料未能载入');
    data=await res.json();
  }
  const files={stucco:'stucco.webp',windows:'windows.webp',roof:'roof.webp',sign:'shop-sign.webp',housingSigns:'housing-shop-signs.webp',observed:'housing-876-eave.webp',observedRoof:'housing-876-roof.webp'};
  const loader=new THREE.TextureLoader(),materials={};
  // 本地航片不可用时继续显示原有瓦面，保留整个住宅场景。
  const imagePromise=roofImages??(typeof document==='undefined'?null:
    loadRoofImagery(loader).catch(error=>{console.warn(error);return null;}));
  await Promise.all(Object.entries(files).map(async([key,file])=>{
    const tex=await loader.loadAsync(source(file));tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
    if(key==='roof'||key==='stucco'||key==='observedRoof')tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    if(key==='observed')tex.wrapS=THREE.RepeatWrapping;
    materials[key]=new THREE.MeshStandardMaterial({map:tex,vertexColors:true,side:THREE.DoubleSide,
      roughness:key==='windows'?.52:.88,metalness:key==='windows'?.10:0});
  }));
  const imagery=await imagePromise;
  if(imagery){
    materials.aerialRoof=aerialRoofMaterial(materials.roof,imagery.texture,false);
    materials.aerialObservedRoof=aerialRoofMaterial(materials.observedRoof,imagery.texture,true);
  }
  materials.paint=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.87});
  const result=new THREE.Group();result.name='金杨九街坊住宅 · 门口实物特征与组团估配';
  if(imagery)world.jiufangRoofImagery=imagery.index;
  const indexed=new Map(world.buildings.map(b=>[b.id,b]));
  // Spatial batches preserve frustum culling and avoid a draw call per household.
  const cells=new Map();
  for(const record of data.buildings){
    const b=indexed.get(record.id);if(!b)continue;
    if(record.photoSurface){
      const fronts=world.photoFronts??=[];
      for(const image of record.photoSurface.images){
        if(!fronts.some(s=>s.userData.building===record.id&&s.userData.source.url===image.url))
          fronts.push({name:image.name,userData:{building:record.id,source:{url:image.url}}});
      }
    }
    const key=record.photoMatch?record.id:Math.floor(b.position[0]/160)+'/'+Math.floor(b.position[1]/160);
    if(!cells.has(key))cells.set(key,newBatch());
    buildOne(cells.get(key),b,record,result,world,materials.housingSigns,imagery);
  }
  for(const [cell,batch] of cells)for(const [name,part] of Object.entries(batch)){
    const mesh=part.finish(result,materials[name],'九街坊 '+cell+' '+name);
    if(mesh){
      if(part.roofCoords)mesh.geometry.setAttribute('roofCoord',new THREE.Float32BufferAttribute(part.roofCoords,2));
      mesh.receiveShadow=true;
      mesh.castShadow=name==='stucco'||name==='roof'||name.endsWith('Roof');
    }
  }
  for(const item of data.commercial||[]){const b=indexed.get(item.id);if(b)addLaneCommercialHall(result,b,makeWall);}
  group.add(result);
  return result;
}
