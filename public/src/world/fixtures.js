import {box,beam} from './geometry.js';

function nearestSegment([x,z],segments){
  let best,score=Infinity;
  for(const s of segments){
    const u=Math.max(0,Math.min(s.len,(x-s.p[0])*s.dx+(z-s.p[1])*s.dz));
    const px=s.p[0]+u*s.dx,pz=s.p[1]+u*s.dz,d=Math.hypot(x-px,z-pz);
    if(d<score){score=d;best={s,px,pz,d};}
  }
  return best;
}

export function addFixtures(world,ground,solid,signs,segments){
  const crossings=[],signals=[];
  function orientedQuad(batch,x,z,dx,dz,length,width,y,color){
    const p=(u,v)=>[x+dx*u-dz*v,y,z+dz*u+dx*v];
    batch.quad(p(-length/2,-width/2),p(-length/2,width/2),p(length/2,width/2),p(length/2,-width/2),color);
  }
  for(const f of world.fixtures||[]){
    const [x,z]=f.p;
    if(f.kind==='tree')continue;
    const n=nearestSegment(f.p,segments);if(!n)continue;
    const {s,px,pz,d}=n,{dx,dz,w}=s;
    const side=((x-px)*(-dz)+(z-pz)*dx)>=0?1:-1;
    const sx=px-dz*side*(w+.8),sz=pz+dx*side*(w+.8);
    if(f.kind==='crossing' && d<w+3 && !crossings.some(p=>Math.hypot(p[0]-px,p[1]-pz)<4)){
      crossings.push([px,pz]);
      for(let j=-w+.48;j<w-.24;j+=.92)
        orientedQuad(ground,px-dz*j,pz+dx*j,dx,dz,3.4,.45,.129,'#dfdfd7');
    }
    if(f.kind==='traffic_signals'&&d<w+5&&!signals.some(p=>Math.hypot(p[0]-sx,p[1]-sz)<9)){
      signals.push([sx,sz]);beam(solid,[sx,.12,sz],[sx,5.9,sz],.12,'#81939a',8,.09);
      const end=[sx+dz*side*3.7,5.75,sz-dx*side*3.7];
      beam(solid,[sx,5.65,sz],end,.10,'#91a1a5',8,.065);
      solid.origin(end[0],end[2],Math.atan2(dx,dz));
      box(solid,0,4.95,0,.38,1.11,.26,'#233033');
      for(let j=0;j<3;j++){
        const y=5.12+j*.32;
        beam(solid,[0,y,.13],[0,y,.155],.128,['#70be84','#6e663e','#624341'][j],12);
        box(solid,0,y+.13,.17,.32,.035,.22,'#263436');
      }
      solid.origin(0,0);
    }
    if(f.kind==='subway_entrance'){
      beam(solid,[x,0,z],[x,3.7,z],.12,'#728080',8);
      signs.add('地铁'+(f.ref?' '+f.ref+'号口':'入口'),'metro',x,2.9,z,dx,dz,2.15,.65);
      signs.add('地铁'+(f.ref?' '+f.ref+'号口':'入口'),'metro',x,2.9,z-.035,-dx,-dz,2.15,.65);
    }
    if(f.kind==='bus_stop'){
      const bx=d<w?sx:x,bz=d<w?sz:z;
      solid.origin(bx,bz,Math.atan2(-dz,dx));
      box(solid,-1.5,.12,0,.15,2.65,.15,'#6a7878');box(solid,1.5,.12,0,.15,2.65,.15,'#6a7878');
      box(solid,0,2.76,0,3.6,.16,1.05,'#a6b2b0');box(solid,0,.52,0,2.8,.10,.38,'#9e8c73');
      solid.origin(0,0);
      if(f.name)signs.add(f.name,'road',bx,2.17,bz,dx,dz,3.3,.46);
    }
    if(f.kind==='bench'){
      solid.origin(x,z,Math.atan2(-dz,dx));box(solid,0,.47,0,1.65,.12,.49,'#987552');
      box(solid,-.55,0,0,.13,.47,.32,'#637075');box(solid,.55,0,0,.13,.47,.32,'#637075');solid.origin(0,0);
    }
  }
}
