import * as THREE from '../../vendor/three.module.js';
import { GeometryBatch, beam } from './geometry.js';

const CELL=36, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const key=(x,z)=>Math.floor(x/CELL)+','+Math.floor(z/CELL);
const sourceId=id=>String(id).replace(/[:-]\d+$/,'');

export function createGradeNetwork(data){
  const cells=new Map(),segments=[],ids=new Set(data.ways.map(w=>w.id));
  const joins=new Map();
  for(const way of data.ways){
    for(const p of way.points){
      const id=p.join(',');
      if(!joins.has(id))joins.set(id,{p,ways:new Set()});
      joins.get(id).ways.add(way.id);
    }
    let along=0;
    for(let i=1;i<way.points.length;i++){
      const a=way.points[i-1],b=way.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.03)continue;
      const half=way.width/2,walk=way.mode==='walk',clear=walk?2.75:4.65;
      const covered=way.kind!=='approach' && Math.max(a[2],b[2])< -clear-.28;
      const s={way,i,a,b,dx:dx/len,dz:dz/len,len,half,clear,covered,along};
      segments.push(s);along+=len;
      const margin=half+2;
      for(let x=Math.floor((Math.min(a[0],b[0])-margin)/CELL);x<=Math.floor((Math.max(a[0],b[0])+margin)/CELL);x++)
        for(let z=Math.floor((Math.min(a[1],b[1])-margin)/CELL);z<=Math.floor((Math.max(a[1],b[1])+margin)/CELL);z++){
          const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);
        }
    }
  }
  function candidates(x,z,inset=0){
    const found=[];
    for(const s of cells.get(key(x,z))??[]){
      const distance=clamp((x-s.a[0])*s.dx+(z-s.a[1])*s.dz,0,s.len);
      const lateral=Math.hypot(s.a[0]+distance*s.dx-x,s.a[1]+distance*s.dz-z);
      if(lateral>s.half-inset)continue;
      found.push({segment:s,lateral,y:s.a[2]+(s.b[2]-s.a[2])*distance/s.len});
    }
    return found;
  }
  const transitions=new Map();
  for(const {p,ways} of joins.values())for(const a of ways)for(const b of ways){
    if(a===b)continue;
    const k=a+'/'+b;if(!transitions.has(k))transitions.set(k,[]);transitions.get(k).push(p);
  }
  function advance(x,z,prev=0,mode='drive',radius=0,prior=null){
    const at=candidates(x,z,radius).filter(c=>{
      const w=c.segment.way;if(w.mode!==mode||w.closed||Math.abs(c.y-prev)>=.36)return false;
      if(!prior||prev>-.24||prior===w.id)return true;
      return transitions.get(prior+'/'+w.id)?.some(p=>Math.hypot(p[0]-x,p[1]-z)<w.width+3);
    })
      .sort((a,b)=>(a.lateral+Math.abs(a.y-prev)*2)-(b.lateral+Math.abs(b.y-prev)*2));
    if(at.length)return {y:at[0].y,id:at[0].segment.way.id};
    if(prev<-.32)return null;
    // 地表只在开挖道口留洞。顶板上的街道可通行，两条垂直相交路径不能互相吸附。
    if(candidates(x,z,-radius).some(c=>!c.segment.covered&&(c.y<-.17||c.segment.way.closed)))return null;
    return {y:0,id:null};
  }
  function sample(x,z,prev=0,mode='drive',radius=0){return advance(x,z,prev,mode,radius)?.y??null;}
  function isInterior(x,z,floor,radius=0){
    return floor<-.16 && candidates(x,z,radius).some(c=>!c.segment.way.closed&&Math.abs(c.y-floor)<.6);
  }
  function cameraAllowed(x,z,y,prev,mode){
    if(prev>=-.16)return true;
    return candidates(x,z,.14).some(c=>c.segment.way.mode===mode&&!c.segment.way.closed&&Math.abs(c.y-prev)<2.3&&
      y>c.y+.14&&(!c.segment.covered||y<c.y+c.segment.clear-.15));
  }
  const doorways=data.doorways??[];
  function stationDoor(id,x,z,y,radius){
    if(y>2.55)return false;
    return doorways.some(door=>door.building===id&&door.path.some((b,i)=>{
      if(!i)return false;
      const a=door.path[i-1],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
      return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<1.5-radius;
    }));
  }
  return {ways:data.ways,ids,segments,candidates,advance,sample,isInterior,cameraAllowed,doorways,stationDoor};
}
export async function loadGradeRoads(world){
  const res=await fetch('./data/grade-roads.json');if(!res.ok)throw new Error('地下道路数据 HTTP '+res.status);
  return world.gradeRoads=createGradeNetwork(await res.json());
}
export function isGradeRoad(world,id){return world.gradeRoads?.ids.has(sourceId(id))??false;}

function edgeNormals(way){
  const points=way.points,n=[];
  for(let i=0;i<points.length;i++){
    const tangent=(a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;return [-dz/len,dx/len];};
    const left=tangent(points[Math.max(0,i-1)],points[i===0?1:i]);
    const right=tangent(points[i===points.length-1?i-1:i],points[Math.min(i+1,points.length-1)]);
    const mx=left[0]+right[0],mz=left[1]+right[1],denom=Math.max(.5,mx*right[0]+mz*right[1]);
    n.push([mx/denom,mz/denom]);
  }
  return n;
}
function buildLabels(parent,labels){
  if(!labels.length)return;
  const cv=document.createElement('canvas');cv.width=1024;cv.height=128*Math.ceil(labels.length/2);
  const ctx=cv.getContext('2d'),p=[],uv=[];
  labels.forEach((label,i)=>{
    const col=i%2*512,row=Math.floor(i/2)*128;
    ctx.fillStyle=label.closed?'#812623':(label.walk?'#164652':'#12684b');ctx.fillRect(col,row,512,128);
    ctx.strokeStyle='#dcebdc';ctx.lineWidth=4;ctx.strokeRect(col+6,row+6,500,116);
    ctx.textAlign='center';ctx.fillStyle='white';ctx.font='bold 42px "Microsoft YaHei",sans-serif';ctx.fillText(label.title,col+256,row+59);
    ctx.font='24px "Microsoft YaHei",sans-serif';ctx.fillText(label.sub,col+256,row+101);
    const s=label.s,w=label.walk?2.35:Math.min(5.5,s.way.width-.8),h=w*.25,px=label.x,pz=label.z,base=label.y;
    const pt=(side,height,depth)=>[px-s.dz*side+s.dx*depth,base+height,pz+s.dx*side+s.dz*depth];
    const u=col/cv.width,v=1-(row+128)/cv.height,du=512/cv.width,dv=128/cv.height;
    const tex=[[u,v],[u+du,v],[u+du,v+dv],[u,v+dv]];
    for(const face of [-1,1]){
      const box=[pt(-w/2*face,0,-face*.025),pt(w/2*face,0,-face*.025),pt(w/2*face,h,-face*.025),pt(-w/2*face,h,-face*.025)];
      for(const j of [0,1,2,0,2,3]){p.push(...box[j]);uv.push(...tex[j]);}
    }
  });
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const texture=new THREE.CanvasTexture(cv);texture.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:texture}));mesh.name='地道及地铁出入口导向';parent.add(mesh);
}
function quadUV(batch,points,uv,color){
  for(const i of [0,1,2,0,2,3])batch.vertex(points[i],color,uv[i][0],uv[i][1]);
}
function trafficMaterial(surface){
  const path=surface==='wall'?'../../data/facades/stone-panel.webp':'../../vendor/textures/ground-surfaces.jpg';
  const image=new THREE.TextureLoader().load(new URL(path,import.meta.url).href);
  image.wrapS=image.wrapT=THREE.RepeatWrapping;image.anisotropy=8;
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.gradeFinish={value:image};
    shader.vertexShader='varying vec2 vGradeTile;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGradeTile=uv;');
    const tile=surface==='wall'?`
      float plates=texture2D(gradeFinish,vGradeTile/vec2(6.4,3.1)).r;
      float falloff=.82+.18*cos(vGradeTile.x*.65);
      float bottom=smoothstep(.03,1.45,vGradeTile.y);
      diffuseColor.rgb*=(.48+.72*plates)*(.60+.40*bottom)*falloff;`:
      surface==='ceiling'?`
      float roughConcrete=texture2D(gradeFinish,vGradeTile*.37).r;
      diffuseColor.rgb*=(.47+.56*roughConcrete)*(.72+.28*cos(vGradeTile.x*.65));`:`
      float grain=texture2D(gradeFinish,vGradeTile*.28).r;
      diffuseColor.rgb*=(.60+.85*grain)*(.94+.06*cos(vGradeTile.x*.65));`;
    shader.fragmentShader='varying vec2 vGradeTile;uniform sampler2D gradeFinish;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+tile);
  };
  mat.customProgramCacheKey=()=>'grade-finish-'+surface;return mat;
}
// 2019-12-23 两张有方向文字的实拍共同确认这座门架朝西，位于东泰路东侧。
function addDongtaiGantry(root,net,metal,paint){
  const s=net.segments.find(seg=>seg.way.id==='w71316437'&&seg.along<=69&&seg.along+seg.len>69);
  if(!s)return;
  const x=s.a[0]+s.dx*(69-s.along),z=s.a[1]+s.dz*(69-s.along);
  const point=(across,h,forward=0)=>[x-s.dz*across+s.dx*forward,h,z+s.dx*across+s.dz*forward];
  // 以两侧桥柱间距和 OSM 三车道净宽配准，其绝对位置未作现场测量。
  const left=-5.95,right=5.95;
  for(const side of [left,right]){
    beam(metal,point(side,-1.4),point(side,6.55),.19,'#818b8a',10,.14);
    beam(metal,point(side,-.15),point(side,.35),.37,'#b1b5af',8);
  }
  for(const ahead of [-.24,.24]){
    for(const h of [5.75,6.48])beam(metal,point(left,h,ahead),point(right+.8,h,ahead),.072,'#647070',7);
    for(let i=0;i<10;i++){
      const l=left+i*1.25,r=l+1.25;
      beam(metal,point(l,i%2?5.75:6.48,ahead),point(r,i%2?6.48:5.75,ahead),.038,'#798381',6);
    }
  }
  for(const h of [6.85,7.75,8.6])beam(metal,point(0,h),point(10.6,h),.057,'#828a87',7);
  for(const side of [-3.7,5.35,10.55])beam(metal,point(side,6.45),point(side,8.78),.056,'#797f7b',7);
  for(const [name,offset,width,bottom,height] of [['warning',-2.2,4.15,6.55,2.22],['through',3.13,4.02,6.57,2.35],['branch',8.0,4.20,6.59,2.33]]){
    const g=new THREE.BufferGeometry();
    const vertices=[point(offset-width/2,bottom,-.35),point(offset+width/2,bottom,-.35),
      point(offset+width/2,bottom+height,-.35),point(offset-width/2,bottom+height,-.35)];
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices.flat(),3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex([0,1,2,0,2,3]);
    const tex=new THREE.TextureLoader().load(new URL('../../data/grade-signs/'+name+'.webp',import.meta.url).href);
    tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
    const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:tex}));mesh.name='东泰路地道门架实拍 · '+name;root.add(mesh);
    const back=vertices.map(p=>[p[0]+s.dx*.09,p[1],p[2]+s.dz*.09]);
    metal.quad(back[1],back[0],back[3],back[2],'#8e9793');
    for(const h of [.25,height-.25])beam(metal,point(offset-width/2,bottom+h,-.18),point(offset+width/2,bottom+h,-.18),.035,'#a5aaa3',6);
  }
  // 拍摄帧可见门架近侧横跨引道的斑马线。位置与牌架一起由同组实拍估算。
  const cross=net.segments.find(seg=>seg.way===s.way&&seg.along<=44&&seg.along+seg.len>44);
  if(cross){
    const t=44-cross.along,cx=cross.a[0]+cross.dx*t,cz=cross.a[1]+cross.dz*t;
    const pt=(u,v)=>[cx+cross.dx*u-cross.dz*v,.055,cz+cross.dz*u+cross.dx*v];
    for(let j=-4.8;j<4.8;j+=1.0)paint.quad(pt(-1.8,j),pt(1.8,j),pt(1.8,j+.42),pt(-1.8,j+.42),'#e4e0d4');
  }
}
export function buildGradeRoads(scene,world){
  const net=world.gradeRoads;if(!net)return;
  const root=new THREE.Group();root.name='陆家嘴立体交通';scene.add(root);
  const structure=new GeometryBatch(),paint=new GeometryBatch(),lamps=new GeometryBatch(),labels=[];
  const floors=new GeometryBatch(),walls=new GeometryBatch(),ceilings=new GeometryBatch();
  const normals=new Map(net.ways.map(w=>[w,edgeNormals(w)]));
  const entrances=new Set();
  addDongtaiGantry(root,net,structure,paint);
  for(const s of net.segments){
    const {way,a,b,i,half,len,along}=s,walk=way.mode==='walk',sides=normals.get(way);
    function pt(k,d,h=0){
      const t=k/len,ax=a[0]+sides[i-1][0]*d,az=a[1]+sides[i-1][1]*d;
      return [ax+(b[0]+sides[i][0]*d-ax)*t,a[2]+(b[2]-a[2])*t+h,az+(b[1]+sides[i][1]*d-az)*t];
    }
    function strip(batch,l,r,d0,d1,h,color){
      batch.quad(pt(l,d0,h),pt(r,d0,h),pt(r,d1,h),pt(l,d1,h),color);
    }
    const stairs=walk&&!s.covered&&Math.abs(a[2]-b[2])>.01;
    if(way.closed&&way.kind==='approach'&&i===1){
      const gate=1.35;
      beam(structure,pt(gate,-half-.1),pt(gate,-half-.1,1.2),.19,'#9d8b5d',7);
      for(let j=0;j<10;j++)beam(structure,pt(gate,-half+way.width*j/10,.98),pt(gate,-half+way.width*(j+1)/10,.98),
        .085,j%2?'#dfddd0':'#b63e34',5);
    }
    if(stairs){
      const n=Math.ceil(Math.abs(a[2]-b[2])/.15);
      for(let j=0;j<n;j++){
        const l=len*j/n,r=len*(j+1)/n,step=(b[2]-a[2])/n;
        const a0=pt(l,-half),a1=pt(l,half),b0=pt(r,-half,-step),b1=pt(r,half,-step);
        structure.quad(a0,a1,b1,b0,'#89928e');structure.quad(b0,b1,pt(r,half),pt(r,-half),'#c2c6b8');
        const nose=step<0?r:l,back=step<0?r-.045:l+.045;
        const top=pt(l,0)[1]+.012;
        const band=(v,edge)=>{const point=pt(v,edge);point[1]=top;return point;};
        paint.quad(band(nose,-half),band(nose,half),band(back,half),band(back,-half),'#d7d0a9');
      }
    }else quadUV(floors,[pt(0,-half,.015),pt(len,-half,.015),pt(len,half,.015),pt(0,half,.015)],
      [[along,-half],[along+len,-half],[along+len,half],[along,half]],walk?'#8f8e83':s.covered?'#45494b':'#424747');
    if(!walk){
      for(const side of [-1,1])strip(paint,0,len,side*(half-.40),side*(half-.24),.034,'#e0ddd1');
      for(let j=1;j<way.lanes;j++){
        const d=-half+way.width*j/way.lanes;
        for(let start=-(along%9);start<len;start+=9){
          const l=Math.max(0,start),r=Math.min(len,start+3.5);if(r>l)strip(paint,l,r,d-.075,d+.075,.039,'#e4e3d7');
        }
      }
    }
    if(s.covered){
      quadUV(ceilings,[pt(0,-half,s.clear),pt(len,-half,s.clear),pt(len,half,s.clear),pt(0,half,s.clear)],
        [[along,-half],[along+len,-half],[along+len,half],[along,half]],walk?'#b7b8b0':'#777d7b');
      for(let k=(9.65-along%9.65)%9.65;k<len;k+=9.65)strip(structure,k,Math.min(len,k+.17),-half,half,s.clear-.032,'#666d6b');
    }
    for(const side of [-1,1]){
      const d=side*half,outer=d+side*.28,q=pt(len*.5,d+side*.35);
      const connected=net.candidates(q[0],q[2],.1).some(c=>c.segment.way!==way && c.segment.way.mode===way.mode && Math.abs(c.y-q[1])<.85);
      if(connected)continue;
      const topA=s.covered?s.clear:Math.max(.32,-a[2]+.6),topB=s.covered?s.clear:Math.max(.32,-b[2]+.6);
      const wall=walk?'#dbded3':'#cbd0cb';
      quadUV(walls,[pt(0,d),pt(len,d),pt(len,d,topB),pt(0,d,topA)],
        [[along,0],[along+len,0],[along+len,topB],[along,topA]],wall);
      structure.quad(pt(0,d,topA),pt(len,d,topB),pt(len,outer,topB),pt(0,outer,topA),'#d7d6ca');
      if(!s.covered)structure.quad(pt(0,outer,topA),pt(len,outer,topB),pt(len,outer),pt(0,outer),'#999d98');
      const edge=d-side*.045;
      if(!walk){
        const curb=d-side*.20;
        strip(structure,0,len,curb,d,.18,'#91938b');
        structure.quad(pt(0,curb),pt(len,curb),pt(len,curb,.18),pt(0,curb,.18),'#595d58');
        for(let k=(8-along%8)%8;k<len;k+=8)if(k+.24<len)
          structure.quad(pt(k,edge,.95),pt(k+.24,edge,.95),pt(k+.24,edge,1.13),pt(k,edge,1.13),'#e8ae56');
      }
      for(const h of [.47,1.16,2.04,2.92,3.8]){
        if(Math.min(topA,topB)<h+.07)continue;
        structure.quad(pt(0,edge,h),pt(len,edge,h),pt(len,edge,h+.018),pt(0,edge,h+.018),'#8a928f');
      }
      if(Math.min(topA,topB)>1.05)structure.quad(pt(0,edge,.64),pt(len,edge,.64),pt(len,edge,.79),pt(0,edge,.79),walk?'#628f97':'#b3a479');
      if(s.covered){
        const h=s.clear-.20;
        strip(structure,0,len,d-side*.42,d-side*.52,h+.055,'#555e5e');
        for(let k=(9.65-along%9.65)%9.65;k<len;k+=9.65){
          const r=Math.min(len,k+2.7);
          strip(structure,k,r,d-side*.90,d-side*.48,h,'#62675e');
          strip(lamps,k,r,d-side*.85,d-side*.53,h-.035,'#fff3ce');
        }
      }else if(walk&&Math.min(topA,topB)>1.02){
        beam(structure,pt(0,d-side*.13,.9),pt(len,d-side*.13,.9),.035,'#858d87',5);
      }
    }
    // 车道名与地铁出口号来自原图。沿行车方向安装标识，不推断未标注的分道方向。
    if(!walk&&way.id!=='w71316437'&&way.kind==='approach'&&Math.min(a[2],b[2])<-.58&&Math.max(a[2],b[2])>-.95&&!entrances.has(way)){
      entrances.add(way);
      const closed=Boolean(way.closed),q=pt(len/2,0,4.95);
      const top=4.95+Math.min(5.5,way.width-.8)*.25+.08;
      for(const side of [-1,1])beam(structure,pt(len/2,side*(half+.43)),pt(len/2,side*(half+.43),top),.085,'#858b88',7);
      beam(structure,pt(len/2,-half-.43,top),pt(len/2,half+.43,top),.09,'#828783',7);
      labels.push({s,title:closed?'应急通道':way.name,sub:closed?'社会车辆禁止驶入':'↑   沿车道行驶',closed,x:q[0],y:q[1],z:q[2]});
    }
    if(!walk&&s.covered&&way.lanes>1&&way.name.includes('地道')&&along>63&&along<76&&!entrances.has(way)){
      entrances.add(way);
      const q=pt(len*.5,0,s.clear-1.40);
      labels.push({s,title:way.name,sub:'↑  保持车道',x:q[0],y:q[1],z:q[2]});
      for(const side of [-1,1])beam(structure,pt(len*.5,side*2.2,s.clear-.44),pt(len*.5,side*2.2,s.clear),.035,'#686e6b',5);
    }
    if(walk&&way.entrances?.length){
      const entrance=way.entrances.find(p=>Math.hypot(a[0]-p[0],a[1]-p[1])<.1||Math.hypot(b[0]-p[0],b[1]-p[1])<.1);
      if(entrance&&!entrances.has(entrance[2])){
        entrances.add(entrance[2]);const q=pt(len*.5,0,2.65);
        labels.push({s,title:'陆家嘴站',sub:entrance[2]+' 号出入口',walk:true,x:q[0],y:q[1],z:q[2]});
        for(const side of [-1,1])beam(structure,pt(len*.5,side*(half+.1)),pt(len*.5,side*(half+.1),3.31),.045,'#848d8a',6);
        beam(structure,pt(len*.5,-half-.1,3.31),pt(len*.5,half+.1,3.31),.045,'#848d8a',6);
      }
    }
  }
  const mat=()=>new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  floors.finish(root,trafficMaterial('road'),'地道沥青与地下步道');walls.finish(root,trafficMaterial('wall'),'地道分缝墙板与挡墙');
  ceilings.finish(root,trafficMaterial('ceiling'),'地道混凝土顶板');
  structure.finish(root,mat(),'地道结构、车道、站口与梯级');paint.finish(root,mat(),'车道标线与边缘线');lamps.finish(root,mat(),'隧道灯带');buildLabels(root,labels);
  return root;
}

export function applyGradeOpenings(scene,world){
  const net=world.gradeRoads;if(!net)return;
  const bounds=world.meta.bounds,cv=document.createElement('canvas');cv.width=cv.height=2048;
  const ctx=cv.getContext('2d'),width=bounds.maxX-bounds.minX,depth=bounds.maxZ-bounds.minZ;
  const sx=cv.width/width,sz=cv.height/depth;
  ctx.fillStyle='black';ctx.fillRect(0,0,cv.width,cv.height);ctx.setTransform(sx,0,0,sz,-bounds.minX*sx,-bounds.minZ*sz);
  ctx.strokeStyle='white';ctx.lineCap='butt';
  for(const s of net.segments){
    if(s.covered||s.a[2]>-.06&&s.b[2]>-.06)continue;
    ctx.lineWidth=s.way.width+.05;ctx.beginPath();ctx.moveTo(s.a[0]-s.dx*.18,s.a[1]-s.dz*.18);ctx.lineTo(s.b[0]+s.dx*.18,s.b[1]+s.dz*.18);ctx.stroke();
  }
  const texture=new THREE.CanvasTexture(cv);texture.flipY=false;texture.generateMipmaps=false;
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  const dims=new THREE.Vector4(bounds.minX,bounds.minZ,width,depth);
  const installed=new WeakSet();
  function install(mat,doorOnly){
    if(installed.has(mat))return;
    installed.add(mat);
    const old=mat.onBeforeCompile,oldKey=mat.customProgramCacheKey.bind(mat);
    const prevKey=oldKey();
    mat.onBeforeCompile=function(shader,renderer){
      old.call(this,shader,renderer);
      shader.uniforms.gradeHoles={value:texture};shader.uniforms.gradeBounds={value:dims};
      shader.vertexShader='varying vec3 vGradeWorld;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvGradeWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
      const doors=net.doorways.map(p=>'distance(vGradeWorld.xz,vec2('+p.door.map(n=>n.toFixed(2)).join(',')+'))<1.65').join('||');
      const test=doorOnly?'if(vGradeWorld.y<2.65 && ('+(doors||'false')+'))discard;':'vec2 gradeUV=(vGradeWorld.xz-gradeBounds.xy)/gradeBounds.zw; if(all(greaterThanEqual(gradeUV,vec2(0.))) && all(lessThanEqual(gradeUV,vec2(1.))) && texture2D(gradeHoles,gradeUV).r>.47) discard;';
      shader.fragmentShader='varying vec3 vGradeWorld; uniform sampler2D gradeHoles; uniform vec4 gradeBounds;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+test);
    };
    mat.customProgramCacheKey=()=>prevKey+'/grade-openings-v2-'+doorOnly;mat.needsUpdate=true;
  }
  scene.traverse(mesh=>{
    const doorOnly=mesh.name.startsWith('街区外墙');
    if(!doorOnly&&!mesh.name.startsWith('路面实拍')&&!['陆域、浦西公园与街道','道路与绿地'].includes(mesh.name))return;
    install(mesh.material,doorOnly);mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});install(mesh.customDepthMaterial,doorOnly);
  });
}
