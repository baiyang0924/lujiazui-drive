import * as THREE from '../../vendor/three.module.js';
import {beam,box,inside} from './geometry.js';
import {rng} from './surfaces.js';

const walking=new Set(['footway','pedestrian','steps','cycleway','path','bridleway']);
export const driveable = road => !walking.has(road.type);

function vector(a,b) {
  const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);
  return l>0 ? [dx/l,dz/l] : [0,0];
}
function offsets(points) {
  return points.map((p,i)=>{
    const prev=vector(points[i-1]||p,p),next=vector(p,points[i+1]||p);
    let x=-(prev[1]+next[1]),z=prev[0]+next[0];
    const len=Math.hypot(x,z)||1;
    x/=len;z/=len;
    const dir=i===points.length-1?prev:next;
    const ratio=Math.min(1.7,1/Math.max(.1,-dir[1]*x+dir[0]*z));
    return [x*ratio,z*ratio];
  });
}
function band(batch,p,q,u,v,left,right,y,color) {
  const pt=(a,d,s)=>[a[0]+d[0]*s,y,a[1]+d[1]*s];
  batch.quad(pt(p,u,left),pt(q,v,left),pt(q,v,right),pt(p,u,right),color);
}
function mark(batch,x,z,dx,dz,width,length,color,y=.123) {
  const u=[-dz,dx],a=[x-dx*length/2,z-dz*length/2],b=[x+dx*length/2,z+dz*length/2];
  band(batch,a,b,u,u,-width/2,width/2,y,color);
}
function bounds(ring){
  return ring.reduce((b,[x,z])=>[Math.min(x,b[0]),Math.min(z,b[1]),Math.max(x,b[2]),Math.max(z,b[3])],
    [Infinity,Infinity,-Infinity,-Infinity]);
}
function contains(list,x,z){
  return list.some(({ring,box:b})=>x>b[0]&&x<b[2]&&z>b[1]&&z<b[3]&&inside(x,z,ring));
}

export class SignAtlas {
  constructor(batch){
    this.batch=batch;
    this.cvs=document.createElement('canvas');
    this.cvs.width=2048;this.cvs.height=4096;
    this.ctx=this.cvs.getContext('2d');
    this.cards=new Map();
  }
  card(name,kind,aspect){
    const key=kind+name+Math.round(aspect*2);
    if(this.cards.has(key))return this.cards.get(key);
    if(this.cards.size>=512)return null;
    const i=this.cards.size, x=(i%8)*256, y=Math.floor(i/8)*64;
    const ctx=this.ctx;
    const dark={road:'#14696a',shop:'#724e42',building:'#324c53',metro:'#075b8f'};
    ctx.fillStyle=dark[kind];ctx.fillRect(x+1,y+1,254,62);
    ctx.strokeStyle=kind==='road'?'#c9e3d4':'#b2b5a7';
    ctx.lineWidth=1.7;ctx.strokeRect(x+3,y+4,250,56);
    ctx.font='600 42px "Microsoft YaHei", sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f2f2df';
    ctx.save();ctx.translate(x+128,y+32);
    const ratio=4.1/aspect;ctx.scale(ratio,1);ctx.fillText(name,0,0,240/ratio);ctx.restore();
    const uv=[(x+1)/2048,1-(y+63)/4096,(x+255)/2048,1-(y+1)/4096];
    this.cards.set(key,uv);
    return uv;
  }
  add(name,kind,x,y,z,dx,dz,width,height){
    const uv=this.card(name,kind,width/height);if(!uv)return;
    const a=[x-dx*width*.5,y,z-dz*width*.5], b=[x+dx*width*.5,y,z+dz*width*.5];
    const c=[b[0],y+height,b[2]],d=[a[0],y+height,a[2]];
    const draw=(p,u,v)=>this.batch.vertex(p,'#ffffff',u,v);
    draw(a,uv[0],uv[1]);draw(b,uv[2],uv[1]);draw(c,uv[2],uv[3]);
    draw(a,uv[0],uv[1]);draw(c,uv[2],uv[3]);draw(d,uv[0],uv[3]);
  }
  texture() {
    const atlas=new THREE.CanvasTexture(this.cvs);
    atlas.colorSpace=THREE.SRGBColorSpace;atlas.anisotropy=8;return atlas;
  }
}

export function makeStreets(world,ground,solid,signs) {
  const random=rng(8042), trees=[], segments=[], junctions=new Map(), namedSigns=[];
  const obstacles=[...world.buildings,...world.landmarks].map(x=>x.footprint)
    .concat(world.water.flatMap(w=>w.polygons)).filter(p=>p?.length>=3).map(ring=>({ring,box:bounds(ring)}));
  const bridges=new Set(world.walkways.map(way=>way.id));
  const streets=world.roads.filter(r=>r.points.length>1&&!bridges.has(r.id));
  const major=streets.filter(r=>driveable(r)&&r.width>=7);
  // 路段按地图元素分开保存；同一条双向道路可能有两条相邻中心线，所有车道需一起避让。
  const blocks=[];
  for(const road of streets){
    for(let i=1;i<road.points.length;i++){
      const p=road.points[i-1],q=road.points[i],len=Math.hypot(q[0]-p[0],q[1]-p[1]);
      if(len<.02)continue;
      const s={p,q,w:road.width/2,dx:(q[0]-p[0])/len,dz:(q[1]-p[1])/len,len,name:road.name};
      if(driveable(road))segments.push(s);
      blocks.push({...s,box:bounds([p,q]),street:driveable(road)});
    }
  }
  const onRoad=(x,z,margin,walks=true)=>blocks.some(s=>{
    if(!s.street&&!walks)return false;
    const r=s.w+margin,b=s.box;
    if(x<b[0]-r||x>b[2]+r||z<b[1]-r||z>b[3]+r)return false;
    const t=Math.max(0,Math.min(s.len,(x-s.p[0])*s.dx+(z-s.p[1])*s.dz));
    return Math.hypot(x-s.p[0]-s.dx*t,z-s.p[1]-s.dz*t)<r;
  });
  const occupied=new Set();
  const placeTree=(x,z,r)=>{
    const cellX=Math.floor(x/4.5),cellZ=Math.floor(z/4.5);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if(occupied.has((cellX+i)+','+(cellZ+j)))return;
    if(contains(obstacles,x,z)||onRoad(x,z,.8))return;
    trees.push([x,z,r]);occupied.add(cellX+','+cellZ);
  };
  for(const f of world.fixtures||[])if(f.kind==='tree')placeTree(...f.p,2.6);
  for(const road of major) {
    for(const p of road.points) {
      const key=p.join(',');
      if(!junctions.has(key))junctions.set(key,new Set());
      if(road.name)junctions.get(key).add(road.name);
    }
  }
  for(const road of streets) {
    const pts=road.points, normals=offsets(pts), w=road.width/2;
    const cls=world.roadAttributes?.[road.id.split(':')[0]]||{};
    const divided=cls.oneway==='yes'||cls.oneway==='-1'||cls.junction==='roundabout';
    const street=driveable(road), arterial=street&&road.width>=7;
    let phase=0;
    for(let i=1;i<pts.length;i++) {
      const p=pts[i-1], q=pts[i], u=normals[i-1], v=normals[i];
      const len=Math.hypot(q[0]-p[0],q[1]-p[1]);if(len<.02)continue;
      const [dx,dz]=vector(p,q);
      if(arterial)band(ground,p,q,u,v,-w-2.7,w+2.7,.054,'#c9c4b3');
      band(ground,p,q,u,v,-w,w,street?.105:.048,street?'#555b5c':'#c8c0a8');
      if(arterial){
        band(ground,p,q,u,v,-w+.24,-w+.37,.115,'#d2cbb6');
        band(ground,p,q,u,v,w-.37,w-.24,.115,'#d2cbb6');
        if(w>=5.5&&!divided)band(ground,p,q,u,v,-.09,.09,.118,'#d8b264');
        const laneCount=Math.max(1,Number.parseInt(cls.lanes)||Math.round(road.width/3.5));
        for(let lane=1;lane<laneCount;lane++){
          const offset=-w+2*w*lane/laneCount;
          if(Math.abs(offset)<.2&&w>=5.5&&!divided)continue;
          for(let j=(7-(phase%7))%7;j+2.8<len;j+=7){
            mark(ground,p[0]+dx*(j+1.4)-dz*offset,p[1]+dz*(j+1.4)+dx*offset,dx,dz,.13,2.8,'#d9d7c8');
          }
        }
        for(let j=(20-(phase%20))%20;j<len;j+=20) {
          for(const side of [-1,1]) {
            const x=p[0]+dx*j-dz*(w+1.75)*side,z=p[1]+dz*j+dx*(w+1.75)*side;
            if(random()<.68)placeTree(x,z,2.15+random()*1.05);
          }
          if((Math.floor((phase+j)/20)%3)===0){
            const side=(Math.floor((phase+j)/60)%2)?1:-1;
            const x=p[0]+dx*j-dz*(w+.75)*side,z=p[1]+dz*j+dx*(w+.75)*side;
            if(onRoad(x,z,.33,false)||contains(obstacles,x,z))continue;
            beam(solid,[x,0,z],[x,8.5,z],.11,'#868e87',5,.075);
            const tip=[x+dz*1.6*side,8.85,z-dx*1.6*side];
            beam(solid,[x,8.4,z],tip,.09,'#808980',5);
            box(solid,tip[0],8.76,tip[2],.53,.16,.53,'#858d85');
          }
        }
        const junction=junctions.get(p.join(','));
        if(len>13&&junction?.size>1){
          const cx=p[0]+dx*7,cz=p[1]+dz*7;

          if(road.name&&!namedSigns.some(s=>s[0]===road.name&&Math.hypot(s[1]-cx,s[2]-cz)<125)){
            const x=cx-dz*(w+1.1),z=cz+dx*(w+1.1);
            beam(solid,[x,0,z],[x,3.7,z],.07,'#959a8b',6);
            signs.add(road.name,'road',x,3.1,z,dx,dz,3.15,.62);
            signs.add(road.name,'road',x+.022*dz,3.1,z-.022*dx,-dx,-dz,3.15,.62);
            namedSigns.push([road.name,cx,cz]);
          }
        }
      }
      phase+=len;
    }
  }
  // 绿地内的树避开地图道路及建筑。街边树只作环境装饰，不影响实际行走范围。
  for(const park of world.parks){
    const poly=park.footprint;if(!poly?.length)continue;
    const [minX,minZ,maxX,maxZ]=bounds(poly);
    const count=Math.min(320,Math.floor((maxX-minX)*(maxZ-minZ)/180));
    for(let i=0;i<count;i++){
      const x=minX+(maxX-minX)*random(),z=minZ+(maxZ-minZ)*random();
      if(inside(x,z,poly)&&!park.holes?.some(r=>inside(x,z,r)))placeTree(x,z,2.25+2.1*random());
    }
  }
  return {trees,segments};
}

function treeTexture(seed){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d'),rand=rng(seed);
  ctx.lineCap='round';
  const line=(x,y,xx,yy,w,c)=>{
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
  };
  const trunkX=251+rand()*12;
  line(257,515,253,372,12,'#796e59');line(253,374,trunkX,245,8,'#84765d');
  line(253,511,250,376,3.5,'#aba38a');
  const crowns=[];
  for(let i=0;i<30;i++){
    const a=i*2.39996323,rad=Math.sqrt((i+.5)/30);
    const x=253+Math.cos(a)*rad*(155+rand()*27);
    const y=163+Math.sin(a)*rad*94+Math.abs(Math.cos(a))*rad*19+rand()*15;
    const baseY=270+rand()*99,elbowX=(x+trunkX)*.5,elbowY=(y+baseY)*.5+12;
    line(trunkX,baseY,elbowX,elbowY,3+rand()*3,'#756f5a');
    line(elbowX,elbowY,x,y,2.8,'#746d53');
    crowns.push([x,y,32+rand()*23,29+rand()*20,rand()]);
  }
  crowns.sort((a,b)=>b[1]-a[1]);
  for(const [cx,cy,rx,ry,tone] of crowns){
    const base=25+tone*8+(230-cy)*.035;
    // 小叶簇朝光处更亮，并在枝杈间留下可透视的空隙。
    for(let i=0;i<185;i++){
      const a=rand()*2*Math.PI,r=Math.sqrt(rand());
      const dx=Math.cos(a)*r,dy=Math.sin(a)*r;
      const x=cx+dx*rx,y=cy+dy*ry;
      const lum=base-7*dx-8*dy+rand()*10;
      ctx.fillStyle='hsl('+(83+tone*13+rand()*8)+' '+(24+rand()*14)+'% '+lum+'%)';
      ctx.beginPath();ctx.ellipse(x,y,3.4+rand()*4.5,2+rand()*3.6,rand()*2.7,0,2*Math.PI);ctx.fill();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

export function plantTrees(scene,trees){
  if(!trees.length)return;
  const rand=rng(13289),dummy=new THREE.Object3D();
  const plane=new THREE.PlaneGeometry(1,1);
  plane.translate(0,.5,0);
  for(let k=0;k<4;k++){
    const sites=trees.filter((_,i)=>i%4===k);
    const mat=new THREE.MeshBasicMaterial({map:treeTexture(731+k*3341),side:THREE.DoubleSide,alphaTest:.44});
    const cards=new THREE.InstancedMesh(plane,mat,sites.length*3);
    for(let i=0;i<sites.length;i++){
      const [x,z,r]=sites[i],size=r*(2.85+rand()*.24),angle=rand()*Math.PI;
      dummy.position.set(x,0,z);
      dummy.scale.set(size*(.89+rand()*.18),size,1);
      for(let j=0;j<3;j++){
        dummy.rotation.set(0,angle+j*Math.PI/3,0);dummy.updateMatrix();cards.setMatrixAt(i*3+j,dummy.matrix);
      }
    }
    scene.add(cards);
  }
}
