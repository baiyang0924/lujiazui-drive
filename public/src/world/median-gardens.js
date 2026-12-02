import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam} from './geometry.js';

const base=new URL('../../data/median-gardens/',import.meta.url);
const tiles=new Map();
function texture(name){
  if(tiles.has(name))return tiles.get(name);
  const url=name==='ilex'?new URL('../city-models/pudong-ilex.webp',base):new URL(name+'.webp',base);
  const t=new THREE.TextureLoader().load(url);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
  if(!['supported-crown','ilex','flowering-vine'].includes(name))t.wrapS=t.wrapT=THREE.RepeatWrapping;
  tiles.set(name,t);return t;
}
function distance(x,z,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}
export function prepareMedianGardens(world,data){
  const cells=new Map();
  function add(a,b,r){
    for(let i=Math.floor((Math.min(a[0],b[0])-r)/32);i<=Math.floor((Math.max(a[0],b[0])+r)/32);i++)
      for(let j=Math.floor((Math.min(a[1],b[1])-r)/32);j<=Math.floor((Math.max(a[1],b[1])+r)/32);j++){
        const k=i+','+j;if(!cells.has(k))cells.set(k,[]);cells.get(k).push([a,b,r]);
      }
  }
  for(const bed of data.beds)bed.sections.slice(1).forEach((b,i)=>add(bed.sections[i],b,Math.max(bed.sections[i][4],b[4])/2+3));
  for(const line of data.mapped)if(line.type!=='rail')line.points.slice(1).forEach((b,i)=>add(line.points[i],b,line.type==='row'?4.6:1.4));
  for(const p of data.trees)add(p,p,3.5);
  return world.medianGardens={...data,cells};
}
export async function loadMedianGardens(world){
  const response=await fetch(new URL('geometry.json',base));
  if(!response.ok)throw Error('行道绿化数据 HTTP '+response.status);
  return prepareMedianGardens(world,await response.json());
}
export function hasMedianPlanting(world,x,z){
  return world.medianGardens?.cells.get(Math.floor(x/32)+','+Math.floor(z/32))?.some(([a,b,r])=>distance(x,z,a,b)<r)??false;
}

function quad(batch,pts,uv,color='#ffffff'){
  for(const i of [0,1,2,0,2,3])batch.vertex(pts[i],color,uv[i][0],uv[i][1]);
}
function point(sec,f,y){
  return [sec[0]+sec[2]*sec[4]*f,y,sec[1]+sec[3]*sec[4]*f];
}
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function lane(batch,a,b,l,r,lo,hi,h1,h2,u0,u1,v0,v1,color){
  quad(batch,[point(a,l,h1),point(b,lo,h2),point(b,hi,h2),point(a,r,h1)],[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],color);
}
function flank(batch,a,b,f1,f2,h1,h2,f3,f4,h3,h4,u,v,color){
  quad(batch,[point(a,f1,h1),point(b,f2,h2),point(b,f4,h4),point(a,f3,h3)],[[u,0],[v,0],[v,1],[u,1]],color);
}
function noise(x,z){const v=Math.sin(x*11.726+z*83.71)*12401.6;return v-Math.floor(v);}
function hedge(batch,a,b,l,r,height,u,v,light){
  const swell=(sec)=>.014*(noise(sec[0],sec[1])-.5);
  const ah=height+swell(a),bh=height+swell(b),shoulder=Math.min(.07,(r-l)*.14);
  const side=light?batch.ground:batch.dark,top=light?batch.ground:batch.top;
  for(const [edge,dir] of [[l,1],[r,-1]]){
    flank(side,a,b,edge,edge,.22,.22,edge,edge,ah-.055,bh-.055,u,v,'#f5f6ee');
    flank(top,a,b,edge,edge,ah-.055,bh-.055,edge+dir*shoulder,edge+dir*shoulder,ah,bh,u,v,'#e0e4cf');
  }
  lane(top,a,b,l+shoulder,r-shoulder,l+shoulder,r-shoulder,ah,bh,u,v,0,1,'#eff2dc');
}
function railing(line,batch,arched=false){
  let carry=0;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.03)continue;
    const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
    const p=(d,h,side=0)=>[a[0]+dx*d-dz*side,h,a[1]+dz*d+dx*side];
    const floor=arched?.13:.24,top=arched?1.16:1.64,span=arched?2.6:2.45;
    const upper=d=>top-(arched?.21*(1-Math.sin(((carry+d)%span)/span*Math.PI)):0);
    const rails=arched?[.27]:[.40,.67,.93,1.19,1.45,top];
    for(const y of rails)batch.quad(p(0,y),p(length,y),p(length,y+.022),p(0,y+.022),arched?'#b1b6b1':'#839187');
    const cells=Math.ceil(length/.23);
    if(arched)for(let n=0;n<cells;n++){
      const l=n*length/cells,r=(n+1)*length/cells;
      batch.quad(p(l,upper(l)),p(r,upper(r)),p(r,upper(r)+.05),p(l,upper(l)+.05),'#a3ada8');
    }
    const divisor=span/(arched?9:11);
    for(let l=(divisor-carry%divisor)%divisor;l<length;l+=divisor){
      batch.quad(p(l-.012,arched?.30:floor),p(l+.012,arched?.30:floor),p(l+.012,upper(l)),p(l-.012,upper(l)),arched?'#99a29c':'#87938b');
    }
    for(let l=(span-carry%span)%span;l<length;l+=span){
      beam(batch,p(l,floor),p(l,top+.04),arched?.044:.04,arched?'#a9b1a9':'#849087',6);
      if(arched)beam(batch,p(l,.11),p(l,.24),.14,'#7c817c',6,.08);
    }
    carry+=length;
  }
}
function canopy(b,x,z,baseY,width,height,angle,color){
  const dx=Math.cos(angle)*width/2,dz=Math.sin(angle)*width/2;
  quad(b,[[x-dx,baseY,z-dz],[x+dx,baseY,z+dz],[x+dx,baseY+height,z+dz],[x-dx,baseY+height,z-dz]],[[0,0],[1,0],[1,1],[0,1]],color);
}
export function buildMedianGardens(scene,world){
  const data=world.medianGardens;if(!data)return;
  const root=new THREE.Group();root.name='实拍道路种植岛与地图树列';scene.add(root);
  const batch={};for(const k of ['dark','top','ground','stone','metal','wood','crowns','rows','flowers','avenue','east','paint'])batch[k]=new GeometryBatch();
  world.landmarkObstacles??=[];
  for(const bed of data.beds){
    let along=0;
    const sections=bed.sections;
    for(let i=1;i<sections.length;i++){
      const a=sections[i-1],b=sections[i],len=Math.hypot(a[0]-b[0],a[1]-b[1]),n=Math.max(1,Math.ceil(len/.74));
      for(const k of [-.5,.5]){
        const lip=k*(1-.22/Math.max(a[4],1)),lip2=k*(1-.22/Math.max(b[4],1));
        flank(batch.stone,a,b,k,k,.065,.065,k,k,.29,.29,along/7.4,(along+len)/7.4,'#ffffff');
        lane(batch.stone,a,b,k,lip,k,lip2,.29,.29,along/7.4,(along+len)/7.4,0,1,'#d9d7ce');
        const sign=Math.sign(k),gapIndex=k<0?5:6;
        const at=(s,gap,y)=>point(s,k+sign*gap/s[4],y);
        const fill=bed.name==='east'||a[0]>303?batch.east:batch.avenue,meters=fill===batch.east?3.4:3.5;
        // 真实石缘紧贴车道。压过通用人行道内侧边条，在现有沥青上把高差摊平。
        const gapA=a[gapIndex]??0,gapB=b[gapIndex]??0;
        if(Math.max(gapA,gapB)>.23){
          const shoulderQuad=pts=>{
            if(sign>0)pts.reverse();
            quad(fill,pts,pts.map(p=>[p[0]/meters,-p[2]/meters]));
          };
          shoulderQuad([at(a,0,.202),at(b,0,.202),at(b,gapB,.202),at(a,gapA,.202)]);
          shoulderQuad([at(a,gapA,.202),at(b,gapB,.202),at(b,gapB+.62,.108),at(a,gapA+.62,.108)]);
        }
        if(Math.min(gapA,gapB)>.42)
          batch.paint.quad(at(a,.22,.207),at(b,.22,.207),at(b,.34,.207),at(a,.34,.207),'#e5e3d7');
      }
      if(bed.name==='east'||a[0]>391){
        for(let pos=(2.8-along%2.8)%2.8;pos<len;pos+=2.8){
          const s=lerp(a,b,pos/len),seed=noise(s[0],s[1]),angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
          const y=.77+seed*.19,w=.68+.52*seed,h=.78+.41*seed;
          const center=[s[0]-s[2]*.045,s[1]-s[3]*.045];
          canopy(batch.flowers,center[0],center[1],y,w,h,angle+(seed-.5)*.55,'#eeeee0');
          beam(batch.wood,[center[0],.62,center[1]],[center[0]+.18,y+.20,center[1]],.014,'#675c48',4);
        }
      }
      for(let j=0;j<n;j++){
        const l=lerp(a,b,j/n),r=lerp(a,b,(j+1)/n),u=(along+len*j/n)/6.2,v=(along+len*(j+1)/n)/6.2;
        lane(batch.ground,l,r,-.48,.48,-.48,.48,.235,.235,u,v,0,1,'#b8b99e');
        if(bed.name==='century'&&l[4]>3.7&&l[0]<401){
          hedge(batch,l,r,-.475,-.27,.42,u,v,true);hedge(batch,l,r,.27,.475,.42,u,v,true);
          hedge(batch,l,r,-.27,-.095,.80,u,v,false);hedge(batch,l,r,.095,.27,.80,u,v,false);
        }else{
          hedge(batch,l,r,-.47,-.04,.69,u,v,false);hedge(batch,l,r,.04,.47,.69,u,v,false);
        }
      }
      along+=len;
    }
    const outline=[...sections.map(p=>point(p,-.48,0)),...sections.toReversed().map(p=>point(p,.48,0))].map(p=>[p[0],p[2]]);
    world.landmarkObstacles.push({id:'median-'+bed.name,footprint:outline,height:.80});
    for(const s of [sections[0],sections.at(-1)]){
      quad(batch.stone,[point(s,-.5,.065),point(s,.5,.065),point(s,.5,.29),point(s,-.5,.29)],[[0,0],[1,0],[1,1],[0,1]]);
    }
    railing(sections,batch.metal);
  }
  for(const row of data.mapped){
    if(row.type==='rail'){railing(row.points,batch.metal,true);continue;}
    if(row.type!=='hedge')continue;
    let along=0;
    for(let i=1;i<row.points.length;i++){
      const a=row.points[i-1],b=row.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.03)continue;
      const a0=[...a,-dz/len,dx/len,.95],b0=[...b,-dz/len,dx/len,.95];
      hedge(batch,a0,b0,-.5,.5,1.02,along/6.2,(along+len)/6.2,false);along+=len;
    }
  }
  for(const [x,z,,style] of data.trees){
    const seed=noise(x,z),braced=style==='brace',scale=braced?.92+seed*.20:.76+seed*.47;
    const theta=seed*Math.PI,ground=braced?.23:.025;
    const crownBase=(braced?1.73:2.35)*scale,high=(braced?5.0:5.15)*scale,wide=high*(braced?1.12:1.19);
    const top=[x,crownBase+1.15*scale,z];
    beam(batch.wood,[x,ground,z],top,braced?.13*scale:.16*scale,'#746d58',7,.09*scale);
    for(const sign of [-1,1]){
      const reach=.83*sign*scale;
      beam(batch.wood,[x,crownBase+.13,z],[x+Math.cos(theta)*reach,crownBase+1.67*scale,z+Math.sin(theta)*reach],.084*scale,'#6d6c55',6,.035);
    }
    if(braced){
      for(let n=0;n<4;n++){
        const angle=theta+n*Math.PI/2,radius=.72*scale;
        beam(batch.wood,[x+Math.cos(angle)*radius,ground,z+Math.sin(angle)*radius],[x+Math.cos(angle)*.13,1.58*scale,z+Math.sin(angle)*.13],.053,'#756641',6,.042);
      }
      beam(batch.wood,[x,1.49*scale,z],[x,1.63*scale,z],.18*scale,'#535548',8);
    }
    const group=braced?batch.crowns:batch.rows,color=seed>.5?'#ffffff':'#e6e8d8';
    for(let n=0;n<3;n++)canopy(group,x,z,crownBase,wide,high,theta+n*Math.PI/3,color);
  }
  const double={side:THREE.DoubleSide,vertexColors:true};
  for(const [name,meters] of [['east',3.4],['avenue',3.5]]){
    const local=name=>new URL('../road-surfaces/'+name+'.webp',base);
    const map=new THREE.TextureLoader().load(local(name));map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
    const normal=new THREE.TextureLoader().load(local('asphalt_04-nor_gl'));normal.wrapS=normal.wrapT=THREE.RepeatWrapping;normal.repeat.setScalar(meters/4.04);
    const mesh=batch[name].finish(root,new THREE.MeshStandardMaterial({...double,map,normalMap:normal,normalScale:new THREE.Vector2(.55,.55),roughness:.94,metalness:.02,envMapIntensity:.35}),'实拍中分带内侧沥青 · '+name);
    const normals=mesh?.geometry.getAttribute('normal');
    if(normals)for(let i=0;i<normals.count;i++)normals.setXYZ(i,0,1,0);
  }
  batch.paint.finish(root,new THREE.MeshLambertMaterial(double),'种植岛石缘旁白线');
  for(const [key,name,title] of [['dark','hedge-dark','绿篱修剪立面'],['top','hedge-top','绿篱枝叶顶面'],
    ['ground','groundcover','双色地被'],['stone','granite-curb','种植岛花岗岩石缘']]){
    batch[key].finish(root,new THREE.MeshLambertMaterial({...double,map:texture(name)}),title);
  }
  batch.metal.finish(root,new THREE.MeshStandardMaterial({...double,roughness:.66,metalness:.25}),'世纪大道与陆家嘴东路护栏及格栅');
  batch.wood.finish(root,new THREE.MeshLambertMaterial(double),'树干、分叉与支撑木');
  for(const [key,name,title] of [['crowns','supported-crown','实拍分叉行道树'],['rows','ilex','OSM 树列冠层'],['flowers','flowering-vine','实拍格栅花枝']])
    batch[key].finish(root,new THREE.MeshLambertMaterial({...double,map:texture(name),alphaTest:.38}),'绿化 · '+title);
  return root;
}
