import * as THREE from '../../vendor/three.module.js';
import { GeometryBatch, beam, box, polygon } from './geometry.js';

const folder = new URL('../../data/jinyang-places/', import.meta.url);
const white = '#ffffff', silver = '#bfc6c6', granite = '#a89e94';
const shell = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const loader = new THREE.TextureLoader();
const photographMaterials = new Map();

function photograph(name, cutout = false) {
  if (photographMaterials.has(name)) return photographMaterials.get(name);
  const map = loader.load(new URL(name + '.webp', folder).href);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false, alphaTest: cutout ? .35 : 0 });
  photographMaterials.set(name, material);
  return material;
}

// All the faces carrying the same crop share one draw call, including panels that turn a corner.
function artwork(parent) {
  const sheets = new Map();
  return {
    panel(material, a, b, c, d, left = 0, right = 1) {
      if (!sheets.has(material)) sheets.set(material, new GeometryBatch());
      const batch = sheets.get(material);
      for (const [p,u,v] of [[a,left,0],[b,right,0],[c,right,1],[a,left,0],[c,right,1],[d,left,1]]) batch.vertex(p,white,u,v);
    },
    finish() { for (const [material, batch] of sheets) batch.finish(parent,material,'实拍店面或站牌'); }
  };
}
function groupAt(parent, p, bearing, name) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(p[0], 0, p[1]);
  group.rotation.y = (180-bearing)*Math.PI/180;
  parent.add(group);
  return group;
}
function poster(art, name, left, right, bottom, top, z) {
  art.panel(photograph(name),[left,bottom,z],[right,bottom,z],[right,top,z],[left,top,z]);
}
function queueRail(batch,x,start,end) {
  const r=.042, h=1.02;
  for (const z of [start,end]) beam(batch,[x,.07,z],[x,h-.08,z],r,silver,10);
  beam(batch,[x,h-.08,start],[x,h,start+.09],r,silver,10);
  beam(batch,[x,h,start+.09],[x,h,end-.09],r,silver,10);
  beam(batch,[x,h,end-.09],[x,h-.08,end],r,silver,10);
  for (const y of [.36,.64]) beam(batch,[x,y,start],[x,y,end],r*.55,silver,8);
}
export function parkedBicycle(g,x,z,angle,color){
  const orient=(d,y,w=0)=>[x+Math.sin(angle)*d+Math.cos(angle)*w,y,z+Math.cos(angle)*d-Math.sin(angle)*w];
  for(const hub of [-.52,.51]) {
    const center=orient(hub,.48);
    for(let j=0;j<18;j++){
      const a=2*Math.PI*j/18,b=2*Math.PI*(j+1)/18;
      const rim=t=>orient(hub+.312*Math.cos(t),.48+.312*Math.sin(t));
      beam(g,rim(a),rim(b),.029,'#3b4040',5);
      if(a>=.28&&b<Math.PI-.17) {
        const fender=t=>orient(hub+.351*Math.cos(t),.48+.351*Math.sin(t));
        beam(g,fender(a),fender(b),.022,color,5);
      }
      if(j%3===0)beam(g,center,rim(a),.006,'#afb4b2',4);
    }
  }
  const frame=(a,b,r,col)=>beam(g,orient(...a),orient(...b),r,col,6);
  const crank=[-.05,.43],seat=[-.22,.89],front=[.44,.89];
  for(const [a,b] of [[[-.52,.48],seat],[[-.52,.48],crank],[crank,seat],[crank,front],[front,[.51,.48]]])frame(a,b,.032,color);
  frame([-.20,.88],[-.23,1.03],.023,silver);frame([-.36,1.04],[-.13,1.04],.048,'#404548');
  frame(front,[.41,1.12],.024,silver);frame([.41,1.12,-.24],[.41,1.12,.24],.022,'#555d5f');
  for(const w of [-.15,.15]){
    frame([.52,.82,w],[.74,1,w],.013,color);frame([.74,1,w],[.48,1.03,w],.013,color);
    for(const h of [.86,.91,.96])frame([.5,h,w],[.53+(h-.82)*1.12,h,w],.007,'#646b66');
  }
  frame([.74,1,-.15],[.74,1,.15],.013,color);
}
export function scooter(g,x,z,angle,color){
  const point=(d,h,w=0)=>[x+d*Math.sin(angle)+w*Math.cos(angle),h,z+d*Math.cos(angle)-w*Math.sin(angle)];
  const tube=(a,b,r,col)=>beam(g,point(...a),point(...b),r,col,7);
  // Rings along the vehicle axis give the battery box, rear storage and saddle their rounded profiles.
  function shellRings(stations,col){
    const rings=stations.map(([d,h,w,r])=>Array.from({length:10},(_,j)=>{
      const a=j*Math.PI/5;return point(d,h+r*Math.cos(a),w*Math.sin(a));
    }));
    for(let i=1;i<rings.length;i++)for(let j=0;j<10;j++){
      const k=(j+1)%10;g.quad(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],col);
    }
  }
  for(const d of [-.535,.57]){
    const rim=(a,r,w=0)=>point(d+r*Math.cos(a),.39+r*Math.sin(a),w);
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8,b=(j+1)*Math.PI/8;
      beam(g,rim(a,.224),rim(b,.224),.052,'#303538',6);
      if(a>.1&&b<Math.PI-.08){
        g.quad(rim(a,.302,-.079),rim(b,.302,-.079),rim(b,.302,.079),rim(a,.302,.079),color);
      }
      if(j%2===0)beam(g,rim(a,.16),point(d,.39),.019,'#7e888b',5);
    }
    tube([d,.39,-.08],[d,.39,.08],.094,'#778183');
  }
  shellRings([[-.89,.57,.015,.015],[-.68,.62,.22,.13],[-.43,.65,.26,.20],[-.06,.65,.23,.19],[.15,.47,.19,.08],[.26,.45,.035,.022]],color);
  shellRings([[-.7,.85,.01,.01],[-.58,.87,.19,.076],[-.35,.86,.23,.085],[-.13,.84,.2,.06],[.005,.80,.02,.01]],'#343638');
  shellRings([[.09,.44,.02,.015],[.24,.46,.22,.055],[.38,.54,.22,.071],[.55,.80,.21,.128],[.54,.96,.11,.07],[.52,1,.02,.025]],color);
  tube([.56,.39],[.45,.94],.037,silver);tube([.46,.90],[.45,1.12],.029,silver);
  tube([.45,1.12,-.27],[.45,1.12,.27],.028,'#363a3d');
  tube([.51,.95],[.58,.95],.088,'#e6dcca');
  for(const w of [-.22,.22]){
    tube([.46,1.10,w],[.49,1.30,w*1.31],.012,'#454b4e');
    tube([.49,1.30,w*1.31],[.48,1.32,w*1.44],.034,'#484d50');
  }
  shellRings([[-.905,1.02,.03,.03],[-.85,1.05,.19,.13],[-.66,1.06,.20,.14],[-.55,1.04,.03,.04]],'#42484a');
}
let paving;
let contactMaterial;
function contacts(){
  if(!contactMaterial){
    const can=document.createElement('canvas');can.width=can.height=64;
    const ctx=can.getContext('2d'),gradient=ctx.createRadialGradient(32,32,2,32,32,32);
    gradient.addColorStop(0,'rgba(32,33,29,.56)');gradient.addColorStop(.55,'rgba(32,33,29,.31)');gradient.addColorStop(1,'rgba(32,33,29,0)');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
    const map=new THREE.CanvasTexture(can);map.colorSpace=THREE.SRGBColorSpace;
    contactMaterial=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  }
  return contactMaterial;
}
function stationPaving(object,exit){
  if(!paving){
    const map=loader.load(new URL('../jinyang-pavement/station-pavers.webp',folder).href);
    map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
    paving=new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide});
  }
  const batch=new GeometryBatch(),points=exit.apron.map(([x,z])=>new THREE.Vector2(x,z));
  for(const tri of THREE.ShapeUtils.triangulateShape(points,[]))for(const idx of [tri[0],tri[2],tri[1]]){
    const {x,y:z}=points[idx];batch.vertex([x/object.scale.x,.158,z/object.scale.z],white,x/3.4,z/3.4);
  }
  batch.finish(object,paving,'地铁口实拍错缝砖铺地');
}
function forecourt(g,exit,object){
  // The parking counts are representative of the dated photographs.
  for(let x=-2.03;x<1.95;x+=.32){
    box(g,x+.15,.161,2.64,.294,.012,.29,'#c9ab69');
    for(const dx of [.07,.20])for(const dz of [-.061,.061])box(g,x+dx,.172,2.64+dz,.038,.009,.039,'#c5a460');
  }
  const side=exit.number===1||exit.number===4?1:-1;
  const colors=exit.number===2?['#d7ae38','#dcad2d','#dab32e']:['#529eac','#839ba2','#3c8588'];
  const shadows=new GeometryBatch();
  function contact(x,z,angle,radius){
    const pos=(d,w)=>[x+Math.sin(angle)*d+Math.cos(angle)*w,.174,z+Math.cos(angle)*d-Math.sin(angle)*w];
    shadows.quad(pos(-1.02,-radius),pos(1.02,-radius),pos(1.02,radius),pos(-1.02,radius),white);
  }
  const bicycleCount=({1:2,2:7,3:4,4:5})[exit.number];
  for(let j=0;j<bicycleCount;j++){
    const angle=1.19*side+(j%3)*.17,z=3.13-j*.90;
    parkedBicycle(g,3.48*side,z,angle,colors[j%3]);contact(3.48*side,z,angle,.36);
  }
  const scooterColors=exit.number===4?['#a43938','#373c3f','#343c41','#aa915e']:['#505456','#757e81','#34393a','#c6c3b9'];
  const scooterCount=exit.number===1?7:exit.number===3?2:5;
  for(let j=0;j<scooterCount;j++){
    const angle=1.17*side+(j%2)*.19,z=2.48-bicycleCount*.90-j*1.14;
    scooter(g,3.5*side,z,angle,scooterColors[j%4]);contact(3.5*side,z,angle,.52);
  }
  shadows.finish(object,contacts(),'停放非机动车接地阴影');
  if(exit.number===3){
    // 2026 年 8 月 25 日实拍：竖向扁条、银色弓顶和分段的黑色槽脚，前端为红白柱。
    const x=3.21,near=4.42,n=15,span=1.52,top=t=>.765+.205*Math.sin(Math.PI*t);
    for(let j=0;j<n;j++){
      const z=near-(j+1)*span;
      box(g,x,.155,z,.24,.085,.34,'#303634');box(g,x,.24,z,.13,.095,.19,'#505851');
      beam(g,[x,.27,z],[x,.78,z],.031,'#929f9c',7);
      for(let k=0;k<7;k++){
        const a=k/7,b=(k+1)/7;
        beam(g,[x,top(a),z+span*a],[x,top(b),z+span*b],.025,'#b6c0bd',6);
      }
      beam(g,[x,.31,z],[x,.31,z+span],.025,'#9aa6a2',6);
      for(let k=1;k<15;k++){
        const t=k/15;box(g,x,.315,z+t*span,.017,top(t)-.33,.022,'#98a6a3');
      }
    }
    box(g,x,.155,near,.25,.10,.35,'#353b37');
    for(let j=0;j<5;j++)box(g,x,.255+j*.127,near,.081,.127,.078,j%2?'#dddacf':'#a44948');
  }
}
function exitTwoBoundary(g,art,exit){
  // The right-hand wall is located from the street photograph. Its ends extend across the field of view.
  const sx=exit.roofWidth/5.26,sz=exit.roofLength/12.8,x=5.72/sx,near=6.1/sz,far=-9.4/sz;
  const wall=photograph('exit-2-boundary');wall.map.wrapS=THREE.RepeatWrapping;
  box(g,x,.10,(far+near)*.5,.26,1.84,near-far,'#8a8c84');
  art.panel(wall,[x-.133,.164,near],[x-.133,.164,far],[x-.133,1.92,far],[x-.133,1.92,near],0,4.8);
  const signZ=2.4/sz;
  art.panel(photograph('exit-2-wall-sign'),[x-.136,1.03,signZ+.16],[x-.136,1.03,signZ-.16],
    [x-.136,1.61,signZ-.16],[x-.136,1.61,signZ+.16]);
  box(g,x,1.94,(far+near)*.5,.31,.085,near-far,'#a4a39d');
  const leaves=photograph('exit-2-canopy',true);
  for(const [cx,cz,height,radius] of [[8.25,-6.8,8.35,3.9],[9.9,-.25,8.55,4.1],[9.1,5.25,7.3,3.35],[12.4,-12,9.15,4.4]]){
    const tx=cx/sx,tz=cz/sz;
    beam(g,[tx,.11,tz],[tx,height*.68,tz],.15,'#746d62',7,.079);
    for(let j=0;j<3;j++){
      const angle=j*Math.PI/3+.27,dx=Math.sin(angle)*radius/sx,dz=Math.cos(angle)*radius/sz;
      art.panel(leaves,[tx-dx,height*.36,tz-dz],[tx+dx,height*.36,tz+dz],[tx+dx,height,tz+dz],[tx-dx,height,tz-dz]);
    }
  }
}
function station(parent, exit) {
  const object=groupAt(parent,exit.roofOrigin,exit.frontBearing,'金桥路站 '+exit.number+' 号口');
  object.scale.set(exit.roofWidth/5.26,1,exit.roofLength/12.8);
  const g=new GeometryBatch(), art=artwork(object);
  stationPaving(object,exit);
  forecourt(g,exit,object);
  if(exit.number===2)exitTwoBoundary(g,art,exit);
  const roofHeight=f=>4.68-2.76*(f*f*(3-2*f))+.24*Math.sin(2*Math.PI*f);
  const zAt=f=>.64-12.8*f;
  for(let j=0;j<20;j++){
    const f=j/20, n=(j+1)/20, za=zAt(f),zb=zAt(n),ya=roofHeight(f),yb=roofHeight(n);
    g.quad([-2.63,ya,za],[2.63,ya,za],[2.63,yb,zb],[-2.63,yb,zb],'#c2c4bf');
    g.quad([-2.63,ya-.19,za],[-2.63,yb-.19,zb],[2.63,yb-.19,zb],[2.63,ya-.19,za],'#9f9d93');
    for(const x of [-2.63,2.63]) {
      g.quad([x,ya-.2,za],[x,yb-.2,zb],[x,yb,zb],[x,ya,za],j%4===0?'#929795':'#c1c5c4');
      beam(g,[x,ya-.12,za],[x,yb-.12,zb],.068,silver);
    }
  }
  for(let l=0;l<8;l++) {
    const x=-2.64+l*.66;
    g.quad([x,4.43,.65],[x+.637,4.43,.65],[x+.637,4.68,.65],[x,4.68,.65],l%2?'#ced1cc':'#bac0be');
  }
  for(let j=1;j<12;j++){
    const z=zAt(j/12),h=roofHeight(j/12)-.205;
    beam(g,[-2.55,h,z],[2.55,h,z],.025,'#868781',6);
    if(j%3===1){
      for(const x of [-1.06,1.06]){
        box(g,x,h-.07,z,.77,.052,.093,'#6e706c');
        box(g,x,h-.077,z,.70,.012,.076,'#eee9d1');
      }
    }
  }
  for(const x of [-2.24,2.24]) {
    box(g,x,0,-5.9,.37,1.58,12.3,granite);
    const edge=x+Math.sign(x)*.19;
    for(let j=0;j<9;j++){
      const a=zAt(j/9)-.59,b=zAt((j+1)/9)-.59;
      const ya=Math.max(1.67,roofHeight(j/9)-.23),yb=Math.max(1.64,roofHeight((j+1)/9)-.23);
      g.quad([x,1.56,a],[x,1.56,b],[x,yb,b],[x,ya,a],j%3?'#758c8e':'#627d80');
      beam(g,[x,1.48,a],[x,ya,a],.057,'#b2b7b3',6);
    }
    for(let j=0;j<12;j++) {
      const start=-.45-j*.85,end=start-.85,roof=z=>roofHeight((.64-z)/12.8)-.35;
      const inner=x-Math.sign(x)*.04,left=1-(j+1)/12,right=1-j/12;
      for(const [at,texture] of [[edge,'outer-side-'],[inner,'side-']]){
        art.panel(photograph(texture+exit.number),[at,1.63,end],[at,1.63,start],[at,roof(start),start],[at,roof(end),end],left,right);
      }
    }
    const cheek=(z,y)=>[edge,y,z];
    g.quad(cheek(-.2,.06),cheek(3.25,.06),cheek(3.25,.93),cheek(-.2,1.58),granite);
    for(let j=0;j<3;j++){
      const start=-.2+1.15*j,end=start+1.15,to=z=>1.58-.65*(z+.2)/3.45;
      const at=edge+.007*Math.sign(x);
      art.panel(photograph('portal-stone'),[at,.159,start],[at,.159,end],[at,to(end)-.018,end],[at,to(start)-.018,start]);
      box(g,at+.006*Math.sign(x),.159,start,.008,to(start)-.19,.012,'#76766d');
    }
    g.quad([x-.19,1.58,-.2],[x+.19,1.58,-.2],[x+.19,.93,3.25],[x-.19,.93,3.25],'#c6bcad');
    for(let z=-11.5;z<-.65;z+=1.16){
      art.panel(photograph('portal-stone'),[edge+.006*Math.sign(x),.17,z],[edge+.006*Math.sign(x),.17,z+1.15],
        [edge+.006*Math.sign(x),1.57,z+1.15],[edge+.006*Math.sign(x),1.57,z]);
      box(g,edge+.012*Math.sign(x),.17,z,.009,1.40,.012,'#77766f');
    }
    box(g,edge+.014*Math.sign(x),.83,-4.02,.01,.013,14.2,'#77766f');
    box(g,x,1.45,-.35,.22,2.88,.27,silver);
  }
  box(g,0,3.59,-.34,4.45,.61,.24,'#a5aaa7');
  poster(art,'fascia-'+exit.number,-2.08,2.08,3.64,4.17,-.195);
  for(const x of [-2.705,2.705]){
    art.panel(photograph('metro-mark',true),[x,4.11,-.46],[x,4.11,.12],[x,4.69,.12],[x,4.69,-.46]);
  }
  box(g,0,4.34,-1.78,2.04,.04,.16,'#e7e1be');
  const steps=exit.number===1||exit.number===4?4:6;
  for(let j=0;j<steps;j++) {
    const y=.135*(j+1), z=2.32-j*.31;
    box(g,0,.035,z,4.05,y,.34,'#b7afa2');
    box(g,0,y+.035,z+.14,4.02,.008,.035,'#786e5d');
  }
  const level=steps*.135+.035;
  box(g,0,.03,-.38,4.05,level-.03,2.43,'#b4aa97');
  for(let j=0;j<12;j++) {
    const y=Math.max(.08,level-.077*j),z=-1.77-j*.38;
    box(g,0,.018,z,4.03,y-.018,.39,j%2?'#797a72':'#72736c');
  }
  box(g,0,.06,-8.9,4.15,1.58,2,'#283334');
  for(const x of [-1.62,-.49,.61,1.72])queueRail(g,x,2.45,3.94);
  const sx=exit.number===3?-2.98:2.98, z=3.24;
  box(g,sx,.025,z,.91,3.22,.19,'#727d80');
  poster(art,'totem-'+exit.number,sx-.432,sx+.432,.054,3.21,z+.102);
  if(exit.number===1){
    const ends=[[-3.78,4.15],[-3.11,5.3]];
    for(const [x,z] of ends)beam(g,[x,.16,z],[x,2.92,z],.034,silver,8);
    const [a,b]=ends;
    art.panel(photograph('line-6-direction'),[a[0],2.23,a[1]],[b[0],2.23,b[1]],[b[0],2.96,b[1]],[a[0],2.96,a[1]]);
  }
  g.finish(object,shell,'金属波形顶、梯级、花岗岩侧墙及扶手');art.finish();
}
function canvasMaterial(width,height,draw) {
  const can=document.createElement('canvas');can.width=width;can.height=height;
  draw(can.getContext('2d'));
  const map=new THREE.CanvasTexture(can);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  return new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,toneMapped:false});
}
function busPanel(stop) {
  return canvasMaterial(448,736,c=>{
    c.fillStyle='#e8e5d9';c.fillRect(0,0,448,736);c.fillStyle='#264d66';c.fillRect(0,0,448,132);
    c.textAlign='left';c.fillStyle='#e8eff0';c.font='24px "Microsoft YaHei", sans-serif';c.fillText('公共汽车  BUS',20,36);
    c.font='bold 44px "Microsoft YaHei", sans-serif';c.fillText(stop.name,18,94,414);
    const entries=stop.routes, row=Math.min(84,540/Math.max(1,entries.length));
    entries.forEach((s,j)=>{
      const y=155+j*row;c.fillStyle='#32576b';c.fillRect(15,y-1,418,2);c.fillStyle='#743536';
      c.font='bold '+Math.min(38,row*.65)+'px "Microsoft YaHei", sans-serif';c.fillText(s.ref,19,y+row*.72,122);
      c.fillStyle='#24383d';c.font=Math.min(25,row*.50)+'px "Microsoft YaHei", sans-serif';c.fillText(s.to?'往 '+s.to:'',148,y+row*.71,280);
    });
    c.fillStyle='#57707a';c.fillRect(0,709,448,27);
  });
}
function stopMarker(parent,stop) {
  const group=groupAt(parent,stop.p,stop.frontBearing,stop.name+' · 公交站');
  const g=new GeometryBatch(),art=artwork(group);
  for(const x of [-.5,.5])box(g,x,.05,0,.066,2.61,.066,silver);
  box(g,0,.71,0,1.14,1.83,.11,'#7c8989');
  art.panel(busPanel(stop),[-.55,.74,.057],[.55,.74,.057],[.55,2.51,.057],[-.55,2.51,.057]);
  g.finish(group,shell,'公交站牌');art.finish();
}
function busTerminal(parent,terminal){
  const [a,b,c,d]=terminal.roof,axis=Math.atan2(c[0]-b[0],b[1]-c[1]),width=distance(b,c);
  const group=groupAt(parent,terminal.p,(axis*180/Math.PI+90)%360,terminal.name);
  const g=new GeometryBatch(),art=artwork(group),left=-width/2,right=width/2,depth=(distance(a,b)+distance(c,d))/2;
  const mint='#a3bcb3',dark='#526966',whiteTile='#d4d8cf';
  box(g,0,.09,-depth/2,width,.13,depth,'#9a9b93');
  box(g,0,.21,-depth+.12,width,2.76,.23,whiteTile);
  box(g,0,.21,-depth+.27,width,.93,.08,'#6e9389');
  for(const x of [left+.11,right-.11])box(g,x,.21,-depth/2,.21,2.81,depth,mint);
  box(g,0,2.91,-depth/2,width+.22,.31,depth+.28,'#b0c2b9');
  // The front parapet slopes back to a long folded metal canopy.
  g.quad([left,3.19,.16],[right,3.19,.16],[right,terminal.height,-.56],[left,terminal.height,-.56],'#b2c9c0');
  g.quad([left,terminal.height,-.56],[right,terminal.height,-.56],[right,3.48,-depth],[left,3.48,-depth],'#a8b5ac');
  g.quad([left,3.19,.16],[left,3.7,-.56],[left,3.48,-depth],[left,3.0,-depth],mint);
  box(g,0,2.84,.09,width+.17,.28,.19,mint);
  const boothEnd=left+6.3;
  box(g,left+3.13,.18,-1.22,6.26,2.7,2.3,whiteTile);
  box(g,left+3.13,.18,-.029,6.26,.85,.13,'#638b82');
  for(const [s,y,w,h,col] of [[1.17,.2,1.18,2.51,'#637773'],[3.25,1.09,.67,1.28,'#829b9d'],[5.32,1.08,1.05,1.36,'#728b87']]){
    box(g,left+s,y,.062,w,h,.09,col);
  }
  poster(art,'bus-poster',left+2.17,left+2.88,1.03,2.43,.124);
  poster(art,'bus-led',boothEnd-1.07,boothEnd+.17,1.73,2.58,.129);
  const tiled=photograph('bus-tiles');tiled.map.wrapS=THREE.RepeatWrapping;
  art.panel(tiled,[left,.23,.05],[boothEnd,.23,.05],[boothEnd,.92,.05],[left,.92,.05],0,8);
  for(let x=boothEnd+.20;x<right;x+=4.30)box(g,x,.19,-.13,.30,2.71,.37,mint);
  const board=boothEnd+1.07;
  for(const x of [board-.36,board+.36])box(g,x,.21,-.2,.042,2.21,.05,dark);
  poster(art,'bus-timetable',board-.40,board+.40,.77,2.23,-.153);
  for(const z of [-.76,-2.88]){
    for(let from=boothEnd+2.5;from<right-.45;from+=3.45){
      const to=Math.min(from+3.3,right-.35);
      for(const x of [from,to])beam(g,[x,.23,z],[x,1.16,z],.028,silver,6);
      for(const y of [.56,1.16])beam(g,[from,y,z],[to,y,z],.026,silver,6);
    }
  }
  g.finish(group,shell,'金杨路金口路实拍候车长廊、值班室及金属候车栏');art.finish();
}

function distance(a,b){return Math.hypot(b[0]-a[0],b[1]-a[1]);}
function wallLine(a,b,center) {
  const len=distance(a,b),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  let nx=-dz,nz=dx;
  if((a[0]-center[0])*nx+(a[1]-center[1])*nz<0){nx=-nx;nz=-nz;}
  const point=(s,y,offset=0)=>[a[0]+dx*s+nx*offset,y,a[1]+dz*s+nz*offset];
  return {len,point};
}
function mall(parent,record) {
  const g=new GeometryBatch(),art=artwork(parent);
  const ring=record.p,center=[0,1].map(i=>ring.reduce((sum,p)=>sum+p[i],0)/ring.length);
  const h=record.height;
  const podium=10.9;
  polygon(g,ring,[],podium,'#b5b2a8');
  polygon(g,record.upperFootprint,[],h,'#a2a19a');
  for(const [outline,base,cap] of [[ring,.025,podium],[record.upperFootprint,podium,h]])for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length],{len,point}=wallLine(a,b,center);
    const rect=(l,r,y0,y1,offset,color)=>g.quad(point(l,y0,offset),point(r,y0,offset),point(r,y1,offset),point(l,y1,offset),color);
    rect(0,len,base,cap,0,'#d9cfc0');
    for(const [y0,y1] of (base<1?[[6.48,8.62]]:[[12.6,14.1],[16.14,17.72]])) {
      rect(.23,len-.23,y0,y1,.045,'#61747a');
      rect(0,len,y0-.17,y0,.16,'#b6afa1');
      for(let n=0,modules=Math.ceil(len/2.2);n<modules;n++){
        const s=(n+.5)*len/modules;
        rect(s-.044,s+.044,y0,y1,.077,'#c6c4b9');
        if(n%4===0)rect(s-.15,s+.15,y0-.12,y1+.23,.11,'#c2b9ac');
      }
    }
    for(const y of (base<1?[5.51,9.48,podium-.27]:[14.62,18.92,h-.27])) rect(0,len,y,y+.16,.115,'#c0b6a9');
    if(base>1)for(let s=.7;s<len-.3;s+=3)rect(s,s+.03,17.78,h-.34,.01,'#b7afa4');
  }
  const edges=record.commercialEdge;
  let start=0;
  for(let i=1;i<edges.length;i++){
    const {len,point}=wallLine(edges[i-1],edges[i],center);
    const end=start+len;
    const clip=(l,r,action)=>{const begin=Math.max(l,start),finish=Math.min(r,end);if(finish>begin+.01)action(begin-start,finish-start,(begin-l)/(r-l),(finish-l)/(r-l));};
    // The photographed facades are georeferenced by their camera's location on the adjacent road.
    const stores=record.frontages;
    const rect=(l,r,y0,y1,off,col)=>g.quad(point(l,y0,off),point(r,y0,off),point(r,y1,off),point(l,y1,off),col);
    rect(0,len,.24,4.85,.043,'#506367');
    for(let j=0;j<Math.ceil(len/2.05);j++) {
      const s=j*2.05;rect(s,Math.min(s+.075,len),.24,4.85,.091,'#d1c6b1');
    }
    for(const [l,r,slug] of stores)clip(l,r,(a,b,u,v)=>{
      const top=slug==='corner'?4.56:5.36;
      art.panel(photograph('store-'+slug),point(a,.20,.15),point(b,.20,.15),point(b,top,.15),point(a,top,.15),u,v);
      rect(a,b,top+.01,top+.16,.23,'#a39987');
    });
    clip(93,111,(a,b)=>rect(a,b,5.37,10.72,.16,'#dfd5c7'));
    clip(98.5,103.8,(a,b,u,v)=>art.panel(photograph('store-arch'),point(a,5.38,.19),point(b,5.38,.19),point(b,10.69,.19),point(a,10.69,.19),u,v));
    clip(33,56,(a,b)=>{
      g.quad(point(a,4.94,.14),point(b,4.94,.14),point(b,4.76,2.5),point(a,4.76,2.5),'#c4c6be');
      g.quad(point(a,4.76,2.5),point(b,4.76,2.5),point(b,4.97,2.5),point(a,4.97,2.5),'#785e52');
      for(let s=39;s<=54;s+=6.2)if(s>=start&&s<end)beam(g,point(s-start,.09,2.3),point(s-start,4.76,2.3),.095,'#a5a6a0',10);
    });
    // Low red-and-white posts line the pavement directly in front of the photographed corner.
    for(let s=48;s<77;s+=3.45)if(s>=start&&s<end) {
      for(const [lo,hi,col] of [[.10,.42,'#ddd8c9'],[.42,.59,'#ac5149'],[.59,.8,'#ddd8c9']])beam(g,point(s-start,lo,4.35),point(s-start,hi,4.35),.071,col,10);
    }
    if(start<=120&&end>120){
      const s=120-start;
      beam(g,point(s,.12,1.22),point(s,1.32,1.22),.25,'#2e664e',16);
      beam(g,point(s,1.32,1.22),point(s,1.45,1.22),.26,'#507a5a',16,.13);
    }
    start=end;
  }
  g.finish(parent,shell,'金杨第一商城 · OSM 轮廓与分层楼面');art.finish();
}
function gate(parent,record) {
  const group=groupAt(parent,record.p,record.frontBearing,record.name),g=new GeometryBatch(),art=artwork(group);
  if(record.kind==='fashion'){
    for(const x of [-4.32,4.32]){
      box(g,x,.07,0,.76,3.68,.85,'#b3b1a6');box(g,x-.02,3.75,0,.89,.16,.96,'#cbc8b9');
      if(x<0)poster(art,'fashion-pillar',x-.31,x+.31,.43,3.65,.438);
    }
    for(let i=0;i<16;i++) {
      const a=-4.32+8.64*i/16,b=a+8.64/16,arch=x=>4.81-.055*x*x;
      beam(g,[a,arch(a),0],[b,arch(b),0],.043,'#365655',8);
    }
    art.panel(photograph('fashion-arch',true),[-4.39,3.27,.07],[4.39,3.27,.07],[4.39,5.64,.07],[-4.39,5.64,.07]);
  }else{
    const x=-4.23,z=-1.65;
    box(g,x,0,z,3.85,2.64,3.35,'#c4baac');
    for(const face of [z+1.68,z-1.68]){
      g.quad([x-1.56,.79,face],[x+1.56,.79,face],[x+1.56,2.29,face],[x-1.56,2.29,face],'#5b7074');
      for(const dx of [-.78,0,.78])box(g,x+dx,.79,face,.059,1.5,.046,'#d3cabc');
    }
    const pts=[[x-2.23,2.64,z+2.02],[x+2.23,2.64,z+2.02],[x+2.23,2.64,z-2.02],[x-2.23,2.64,z-2.02]];
    const r1=[x-.35,3.98,z],r2=[x+.35,3.98,z];
    g.quad(pts[0],pts[1],r2,r1,'#986e61');g.triangle(pts[1],pts[2],r2,'#815e52');
    g.quad(pts[2],pts[3],r1,r2,'#a27a68');g.triangle(pts[3],pts[0],r1,'#896658');
    const tile=photograph('gate-brick');tile.map.wrapS=THREE.RepeatWrapping;
    art.panel(tile,[pts[0][0],2.65,pts[0][2]],[pts[1][0],2.65,pts[1][2]],[r2[0],4,r2[2]],[r1[0],4,r1[2]],0,5);
    for(let i=0;i<4;i++)beam(g,pts[i],i===0||i===3?r1:r2,.055,'#72574d');
    for(let dx=-2;dx<=2;dx+=.14){
      const at=dx/2.23;beam(g,[x+dx,2.67,z+2.02],[x+at*.35,4,z],.018,'#ab8370',4);
    }
    for(const x of [1.62,2.3]) {
      beam(g,[x,.05,-.5],[x,2.15,-.5],.035,silver);
      beam(g,[x,2.10,-.55],[x,2.10,-.45],.20,'#365e87',20);
      art.panel(photograph(x<2?'gate-cycle':'gate-car',true),[x-.198,1.90,-.445],[x+.198,1.90,-.445],[x+.198,2.30,-.445],[x-.198,2.30,-.445]);
    }
    for(let i=0;i<10;i++) {
      const xa=2.65+i*.22;
      beam(g,[xa,.22,-.62],[xa+.22,.9,-.62],.019,silver);
      beam(g,[xa,.9,-.62],[xa+.22,.22,-.62],.019,silver);
    }
    for(const y of [.23,.88])beam(g,[2.65,y,-.62],[4.85,y,-.62],.021,silver);
  }
  g.finish(group,shell,record.name+' · 门柱与街道构件');art.finish();
}
export async function addJinyangFurniture(scene,world,data) {
  if(!data){
    const response=await fetch(new URL('furniture.json',folder));
    if(!response.ok)throw new Error('金杨街区设施无法载入（'+response.status+'）');
    data=await response.json();
  }
  const object=new THREE.Group();
  object.name='金桥路地铁站与金杨沿街实景';
  for(const exit of data.exits)station(object,exit);
  for(const stop of data.stops)if(stop.osm!=='n4923299043')stopMarker(object,stop);
  busTerminal(object,data.terminal);
  mall(object,data.mall);
  for(const item of data.gates)gate(object,item);
  object.traverse(node=>{
    if(node.material?.isMeshLambertMaterial){
      node.receiveShadow=true;
      node.castShadow=node.material===shell;
    }
  });
  scene.add(object);
  return object;
}
