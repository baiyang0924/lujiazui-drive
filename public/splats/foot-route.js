// 沿街面做八方向寻路。每条候选边用人物碰撞地图逐米检查，窄围墙也不能跨越。
const step=3;
const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function surfaceCosts(world,bounds,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d');ctx.fillStyle='#070707';ctx.fillRect(0,0,w,h);
  ctx.scale(1/step,1/step);ctx.translate(-bounds.minX+step/2,-bounds.minZ+step/2);
  function ring(points){ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);ctx.closePath();}
  for(const [name,cost] of [['road',3],['roadLocal',2],['cycle',2],['walk',1],['walkLocal',1]]){
    ctx.fillStyle='rgb('+[cost,cost,cost].join(',')+')';
    for(const p of world.districtGeometry.surfaces[name]||[]){
      ctx.beginPath();ring(p.footprint);for(const hole of p.holes||[])ring(hole);ctx.fill('evenodd');
    }
  }
  return ctx.getImageData(0,0,w,h).data;
}
function enqueue(heap,item){
  let i=heap.length;heap.push(item);
  while(i){const parent=(i-1)>>1;if(heap[parent][0]<=item[0])break;heap[i]=heap[parent];i=parent;}
  heap[i]=item;
}
function dequeue(heap){
  const first=heap[0],last=heap.pop();if(!heap.length)return first;
  let i=0;
  while(i*2+1<heap.length){
    let n=i*2+1;if(n+1<heap.length&&heap[n+1][0]<heap[n][0])n++;
    if(last[0]<=heap[n][0])break;
    heap[i]=heap[n];i=n;
  }
  heap[i]=last;return first;
}
export function createFootRouter(world,bounds,getPlayer){
  const w=1+Math.floor((bounds.maxX-bounds.minX)/step),h=1+Math.floor((bounds.maxZ-bounds.minZ)/step);
  const edges=new Uint8Array(w*h),checked=new Uint8Array(w*h);
  const coords=i=>[bounds.minX+(i%w)*step,bounds.minZ+Math.floor(i/w)*step];
  let costs,car;
  function avoidsCar(a,b){
    if(!car||Math.abs(a[0]-car.carX)>distance(a,b)+3.5||Math.abs(a[1]-car.carZ)>distance(a,b)+3.5)return true;
    const sn=Math.sin(car.carHeading),cs=Math.cos(car.carHeading),n=Math.max(1,Math.ceil(distance(a,b)/.45));
    for(let i=0;i<=n;i++){
      const dx=a[0]+(b[0]-a[0])*i/n-car.carX,dz=a[1]+(b[1]-a[1])*i/n-car.carZ;
      if(Math.abs(dx*cs+dz*sn)<1.55&&Math.abs(dx*sn-dz*cs)<2.7)return false;
    }
    return true;
  }
  function clear(a,b){
    const samples=Math.max(1,Math.ceil(distance(a,b)/.65));
    for(let n=0;n<=samples;n++){
      const t=n/samples;
      if(world.travelCollision.blocked(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),.48,.1))return false;
    }
    return true;
  }
  function closest(p){
    const x=Math.round((p[0]-bounds.minX)/step),z=Math.round((p[1]-bounds.minZ)/step);
    let best=-1,min=Infinity;
    for(let j=Math.max(0,z-2);j<=Math.min(h-1,z+2);j++)for(let i=Math.max(0,x-2);i<=Math.min(w-1,x+2);i++){
      const k=j*w+i,q=coords(k),d=distance(p,q);if(d<min&&avoidsCar(p,q)&&clear(p,q)){min=d;best=k;}
    }
    return best;
  }
  function find(p,target){
    car=getPlayer();
    costs??=surfaceCosts(world,bounds,w,h);
    const start=closest(p),end=closest(target);
    if(start<0||end<0)return null;
    const score=new Float32Array(w*h).fill(Infinity),parent=new Int32Array(w*h),done=new Uint8Array(w*h);
    const heap=[];score[start]=0;enqueue(heap,[0,start]);
    while(heap.length){
      const [,a]=dequeue(heap);if(done[a])continue;done[a]=1;
      if(a===end){
        let chain=[target];for(let i=end;i!==start;i=parent[i])chain.push(coords(i));
        chain.push(coords(start));chain.reverse();
        const route=[];let prev=p;
        for(let i=0;i<chain.length;i++){
          // 只合并同方向步段，保留沿人行道的拐点。
          while(i+1<chain.length){
            const a=chain[i],b=chain[i+1];
            if(Math.abs(distance(prev,a)+distance(a,b)-distance(prev,b))>.001)break;
            i++;
          }
          if(distance(prev,chain[i])>.05){route.push(chain[i]);prev=chain[i];}
        }
        route.from=p;return route;
      }
      const point=coords(a),x=a%w,z=Math.floor(a/w);
      for(let d=0;d<dirs.length;d++){
        const nx=x+dirs[d][0],nz=z+dirs[d][1];if(nx<0||nz<0||nx>=w||nz>=h)continue;
        const b=nz*w+nx;if(done[b])continue;
        const val=score[a]+(d>=4?Math.SQRT2:1)*step*(costs[4*a]+costs[4*b])*.5;
        if(val>=score[b])continue;
        const bit=1<<d,q=coords(b);
        if(!(checked[a]&bit)){checked[a]|=bit;if(clear(point,q))edges[a]|=bit;}
        if(!(edges[a]&bit)||!avoidsCar(point,q))continue;
        parent[b]=a;score[b]=val;enqueue(heap,[val+distance(q,target),b]);
      }
    }
    return null;
  }
  function advance(route,p){
    while(route.length&&distance(p,route[0])<2.5)route.from=route.shift();
    if(!route.length)return false;
    const a=route.from,b=route[0],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
    return distance(p,[a[0]+dx*t,a[1]+dz*t])<4;
  }
  function length(route,p){let sum=0;for(const q of route){sum+=distance(q,p);p=q;}return sum;}
  return {find,advance,length};
}
