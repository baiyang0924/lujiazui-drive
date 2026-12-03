import * as THREE from '../../vendor/three.module.js';
import {beam,inside} from './geometry.js';
import roofData from './jinqiao-roof-data.js';

function photoVertex(batch,roof,p){
  const [x,z,e,s]=roof.bounds,[u,v,w,h]=roof.pixels,[width,height]=roofData.size;
  batch.vertex(p,'#ffffff',(u+(p[0]-x)*w/(e-x))/width,1-(v+(p[2]-z)*h/(s-z))/height);
}
function stampedRoof(batch,roof,outline,y){
  const plan=outline.map(p=>new THREE.Vector2(...p));
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(plan,[])){
    for(const i of [a,c,b])photoVertex(batch,roof,[outline[i][0],y,outline[i][1]]);
  }
}
function at(a,b,k,y){return [a[0]+(b[0]-a[0])*k,y,a[1]+(b[1]-a[1])*k];}

function equipment(g,photo,roof,outline,floor,height,kind){
  const solid=g.get('solid'),sash=g.get('metal');
  const tint=kind==='plant'?'#969c96':kind==='garden'?'#778375':kind==='duct'?'#aeb6b2':'#bdbcb1';
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length],c=[b[0],floor+height,b[1]],d=[a[0],floor+height,a[1]];
    solid.quad([a[0],floor,a[1]],[b[0],floor,b[1]],c,d,tint);
  }
  if(kind==='plant'||kind==='garden'||kind==='duct'){
    stampedRoof(photo,roof,outline,floor+height);return;
  }
  const [a,b,c,d]=outline;
  const count=kind==='barrel'?10:8;
  const lift=t=>kind==='barrel'?height*Math.sin(Math.PI*t)*.82:height*Math.min(t,1-t)*.45;
  for(let i=0;i<count;i++){
    const u=i/count,v=(i+1)/count;
    const uu=floor+height+lift(u),vv=floor+height+lift(v);
    const verts=[at(a,b,u,uu),at(a,b,v,vv),at(d,c,v,vv),at(d,c,u,uu)];
    for(const k of [0,2,1,0,3,2])photoVertex(photo,roof,verts[k]);
    if(i%2===0)beam(sash,verts[0],verts[3],.045,kind==='barrel'?'#b6b9b2':'#a6aaa3',5);
  }
}

export function addMallRoofs(g,buildings){
  const photo=g.get('roof-atlas');
  for(const [id,roof] of Object.entries(roofData.roofs)){
    const b=buildings.get(id);
    if(!b)continue;
    stampedRoof(photo,roof,b.footprint,b.height+.036);
    for(const [kind,outline,height] of roof.details){
      const center=outline.reduce((v,p)=>[v[0]+p[0]/outline.length,v[1]+p[1]/outline.length],[0,0]);
      if(inside(...center,b.footprint))equipment(g,photo,roof,outline,b.height+.05,height,kind);
    }
  }
}