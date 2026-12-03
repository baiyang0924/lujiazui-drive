import * as THREE from '../../vendor/three.module.js';
import { GeometryBatch, beam, box } from './geometry.js';

const base=new URL('../../data/jiufang-retail/',import.meta.url);
const northId='w1346384844',southId='w1346384843',annexId='jy-a3b5067d-ade8-41b3-803f-d056ba2de91b';
const kfcId='jiufang-retail-kfc-524',rowId='jiufang-retail-shops-524';
const white='#ffffff';

// 局部 X 向街面观察者的右边，Z 朝向人行道。坐标单位为米。
function frontage(x,z,rightX,rightZ){
  const len=Math.hypot(rightX,rightZ),c=rightX/len,s=rightZ/len;
  function point(h,d){return [x+c*h-s*d,z+s*h+c*d];}
  return {point,angle:Math.atan2(-s,c),x,z};
}
const kfc=frontage(7449,-1232,-.762,.648);
const row=frontage(7449.3,-1220.4,-.762,.648);
const aldi=frontage(7510.55,-1325.9,-.022,.9998);
const market=frontage(7532.9,-1381.4,-.615,.788);
function ring(frame,x0,x1,back,front){
  return [[x0,front],[x1,front],[x1,back],[x0,back]].map(([s,d])=>frame.point(s,d));
}
function structure(id,name,frame,start,end,depth,h){
  return {id,name,type:'retail',position:frame.point((start+end)/2,-depth/2),footprint:ring(frame,start,end,-depth,0),
    holes:[],height:h,heightSource:'按本址2019年实拍层高估配',geometrySource:'同址街拍、门牌和相邻楼体对位'};
}
export function prepareJiufangRetail(world){
  const additions=[structure(kfcId,'肯德基（金杨店）',kfc,-17.35,0,7.8,4.95),
    structure(rowId,'金杨路沿街商铺',row,0,37.6,5.7,4.42)];
  // 两座住宅之间的白色首层服务间在812帧与两个门面同框。用原商业裙房编号延伸这段轮廓。
  const linkFront=kfc.point(.03,-4.15);
  additions[1].footprint.push([linkFront[0]+3.21,linkFront[1]+.91],linkFront);
  if(world.districtGeometry?.canopy){
    world.districtGeometry.canopy=world.districtGeometry.canopy.filter(([x,z])=>{
      const dx=x-7474.33,dz=z+1312.8,s=-.5255*dx+.8508*dz,n=.8508*dx+.5255*dz;
      return s<50.8||s>86.2||n<8.6||n>14.6;
    });
  }
  for(const b of additions)if(!world.buildings.some(old=>old.id===b.id))world.buildings.push(b);
  for(const b of world.buildings){
    if(b.id===northId||b.id===southId){
      b.height=b.id===northId?18.8:18.3;
      b.heightSource='金杨路现场可见五至六层，按门头和层间比例估计檐高';
    }
    // 低层底商屋面的小分片与实拍商铺一体。避免原15米住宅块从门店上方露出。
    if(b.id===annexId){b.height=4.42;b.heightSource='对应沿街商铺平屋面，按实拍门头比例估计';b.type='retail';}
  }
  const sites=[
    ['jiufang-kfc-524','肯德基（金杨店）',kfc.point(-4.1,.6),kfcId,'food','fast_food'],
    ['jiufang-aldi-608','奥乐齐（浦东金杨店）',aldi.point(0,.6),'w851967887','shop','supermarket'],
    ['jiufang-market-628','金杨市集',market.point(0,0),'w851967887','shop','marketplace']
  ];
  for(const [id,name,position,buildingId,category,subcategory] of sites){
    if(!world.pois.some(p=>p.id===id))world.pois.push({id,name,position,buildingId,category,subcategory,source:'门牌和本址实拍'});
  }
  return [northId,southId,annexId,kfcId,rowId];
}
function spot(id,name,hint,frame,from,look,tilt=.06,fov=68){
  const [x,z]=frame.point(...from),[tx,tz]=frame.point(...look);
  return {id,name,hint,x,z,heading:Math.atan2(tx-x,z-tz),tilt,fov,cleanView:true};
}
export const retailViewpoints=[
  spot('jiufang-kfc','肯德基 · 金杨路524号','在门口看红色楣板、砖柱、玻璃门和三级台阶',kfc,[2.45,7.9],[-5.75,0],.12,70),
  spot('jiufang-retail-row','金杨路 · 肯德基旁的店面','从南翔小笼、千里香走到我爱我家和金桥电脑',row,[15.6,18.2],[14.0,0],.11,68),
  spot('jiufang-aldi','金杨第一商城 · 奥乐齐','金杨路608号的蓝色店招与玻璃雨棚',aldi,[.3,8.1],[0,0],.14,71),
  spot('jiufang-market','金杨市集 · 巷口','金杨路628号的三跨入口，沿巷看商城侧面',market,[.7,11.6],[0,0],.11,68)
];

function local(parent,frame,name){
  const group=new THREE.Group();group.position.set(frame.x,0,frame.z);group.rotation.y=frame.angle;group.name=name;parent.add(group);return group;
}
const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
const glass=new THREE.MeshStandardMaterial({color:'#78908b',transparent:true,opacity:.24,roughness:.2,metalness:.25,depthWrite:false,side:THREE.DoubleSide});
const texCache=new Map();
function photoMaterial(name){
  if(texCache.has(name))return texCache.get(name);
  const map=new THREE.TextureLoader().load(new URL(name+'.webp',base).href);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  const opaqueWall=['brick-end','market-wall','north-plaster','kfc-side','south-return','kfc-steps','sidewalk'].includes(name);
  const material=opaqueWall?new THREE.MeshStandardMaterial({map,roughness:.89,side:THREE.DoubleSide}):
    new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,toneMapped:false,alphaTest:.25});
  texCache.set(name,material);return material;
}
function painter(group){
  const batches=new Map();
  function paint(key,a,b,c,d,u0=0,u1=1,v0=0,v1=1){
    if(!batches.has(key))batches.set(key,new GeometryBatch());
    const g=batches.get(key);
    for(const [p,u,v] of [[a,u0,v0],[b,u1,v0],[c,u1,v1],[a,u0,v0],[c,u1,v1],[d,u0,v1]])g.vertex(p,white,u,v);
  }
  return {paint,front(key,l,r,lo,hi,z){paint(key,[l,lo,z],[r,lo,z],[r,hi,z],[l,hi,z]);},
    finish(){for(const [key,batch] of batches)batch.finish(group,photoMaterial(key),'金杨门面 · '+key);}};
}
function rows(g,l,r,y0,y1,z,color){g.quad([l,y0,z],[r,y0,z],[r,y1,z],[l,y1,z],color);}
function podium(g,l,r,depth,height,wall,roof){
  box(g,(l+r)/2,0,-depth/2-.3,r-l,height,depth-.6,wall);
  box(g,(l+r)/2,height-.10,-depth/2,r-l+.06,.105,depth,roof);
}
function brickFace(art,l,r,lo,hi,z){
  for(let x=l;x<r-.01;x+=1.45)for(let y=lo;y<hi-.01;y+=.7){
    const end=Math.min(r,x+1.45),top=Math.min(hi,y+.7);
    art.paint('brick-end',[x,y,z],[end,y,z],[end,top,z],[x,top,z],0,(end-x)/1.45,0,(top-y)/.7);
  }
}
function stair(g,l,r,bottom,depth=1.42){
  const rise=.125;
  for(let i=0;i<3;i++){
    const edge=depth*(1-i/3);
    box(g,(r+l)/2,bottom+rise*i,edge/2,r-l,rise,edge,'#b59973');
    rows(g,l,r,bottom+rise*(i+1)-.030,bottom+rise*(i+1),edge+.004,'#a18365');
    for(let x=l+.53+i*.19;x<r;x+=.82)g.quad([x,bottom+rise*(i+1)+.003,edge-depth/3],[x+.011,bottom+rise*(i+1)+.003,edge-depth/3],[x+.011,bottom+rise*(i+1)+.003,edge],[x,bottom+rise*(i+1)+.003,edge],'#937d65');
  }
}
function kfcStore(parent){
  const group=local(parent,kfc,'肯德基 · 金杨路524号（本址两组照片对位）');
  const g=new GeometryBatch(),art=painter(group),glazing=new GeometryBatch();
  const l=-17.35,r=0;
  // 肯德基的长边临街，门在红楣右半边；短边的中文立体字贴在独立砖垛上。
  box(g,(l+r)/2,.02,-6.15,r-l,4.86,3.25,'#7c7162');
  box(g,l+.08,0,-3.86,.17,4.91,7.72,'#867564');
  box(g,(l+r)/2,4.72,-3.84,r-l+.04,.24,7.68,'#665b51');
  box(g,(l+r)/2,3.27,-.34,r-l+.08,.27,.92,'#282627');
  box(g,(l+r)/2,3.42,-.17,r-l,1.42,.34,'#8b756c');
  brickFace(art,l,r,3.51,4.87,.015);
  box(g,-5.94,3.49,.071,8.72,1.27,.115,'#a93032');
  for(let x=-10.11;x<-1.66;x+=.69)rows(g,x,x+.013,3.53,4.73,.133,'#ae3838');
  art.front('kfc-header',-8.30,-4.57,3.61,4.65,.14);
  art.front('kfc-badge',-4.27,-3.39,3.63,4.65,.145);
  art.front('kfc-chinese',-16.66,-13.51,3.75,4.61,.044);
  const side=(x,y,z)=>[x,y,-z];
  for(let d=3.64;d<7.69;d+=1.45)for(let y=3.46;y<4.86;y+=.7){
    const e=Math.min(7.69,d+1.45),t=Math.min(4.88,y+.7);
    art.paint('brick-end',side(.022,y,d),side(.022,y,e),side(.022,t,e),side(.022,t,d),0,(e-d)/1.45,0,(t-y)/.7);
  }
  art.paint('kfc-side',side(.019,3.45,0),side(.019,3.45,3.65),side(.019,4.93,3.65),side(.019,4.93,0));
  box(g,-.37,.36,-.43,.74,3.02,.86,'#8f7460');brickFace(art,-.74,0,.4,3.39,.013);
  art.front('kfc-badge',-.56,-.27,2.05,2.51,.031);
  art.paint('kfc-sash',[.021,.41,-.83],[.021,.41,-3.49],[.021,3.36,-3.49],[.021,3.36,-.83]);
  box(g,-.06,.40,-5.55,.13,3.04,4.0,'#9b998b');
  stair(g,l,r,.02);
  // 三层浅棕踏步和玻璃转角绕回侧边，消除底商与住宅山墙之间的透空。
  for(let i=0;i<3;i++)box(g,.5*(1-i/3),.02+i*.125,-1.64,1-i/3,.125,3.28,'#b49b79');
  for(let y=0;y<3;y++)art.front('kfc-steps',l,r,.03+y*.125,.12+y*.125,1.425*(1-y/3));
  box(g,-.03,.4,-1.94,.10,2.98,2.09,'#575854');
  box(g,(l+r)/2,.05,-2.95,r-l,.30,5.9,'#bba383');
  // 橱窗后保留近景纵深，桌椅可从窗外看到。
  box(g,-8.58,2.98,-2.38,16.6,.10,4.7,'#bfaa89');
  rows(g,l+.05,-.1,.42,2.85,-4.48,'#493e34');
  for(let x=-16.9;x<-.1;x+=.18)box(g,x,.71,-4.41,.093,2.04,.06,'#745d44');
  for(const x of [-12.5,-11.2,-9.9,-8.6]){
    box(g,x,1.94,-4.35,1.17,.73,.07,'#171a1b');
    art.front('kfc-offer',x-.52,x+.52,2.04,2.57,-4.29);
  }
  for(let z=-3.9;z<0;z+=1.26)box(g,-9.3,2.98,z,12.0,.024,.04,'#f4e8bf');
  box(g,-11,.37,-3.72,6.5,.82,.68,'#51473c');
  box(g,-11,1.18,-3.72,6.6,.11,.74,'#b0a699');
  for(const x of [-14.7,-11.5,-8.1,-5.1]){
    box(g,x,.99,-1.6,.89,.075,.68,'#c5ab76');box(g,x,.38,-1.60,.14,.62,.14,'#63563e');
    for(const dx of [-.66,.66]){
      box(g,x+dx,.69,-1.61,.43,.07,.43,'#b88e59');box(g,x+dx,.72,-1.82,.42,.51,.075,'#b18a54');
      for(const dz of [-.13,.13])beam(g,[x+dx,.36,-1.61+dz],[x+dx,.72,-1.61+dz],.025,'#80705b',5);
    }
    box(g,x,2.93,-1.5,1.04,.04,.24,'#eee1b8');
  }
  for(const [s,b] of [[-17.0,-15.32],[-15.32,-13.55],[-13.55,-11.77],[-11.77,-9.99],[-9.99,-8.21],[-8.21,-6.43],[-6.43,-4.66],[-4.66,-3.23],[-3.23,-1.83],[-1.83,-.76]]){
    rows(glazing,s,b,.39,3.23,-.10,'#fff');
    box(g,s,.37,-.11,.095,2.93,.095,'#29292a');
    box(g,(s+b)/2,.38,-.11,b-s,.11,.10,'#2a2827');
  }
  for(const x of [-3.31,-3.15])beam(g,[x,1.07,-.035],[x,1.67,-.035],.026,'#b6aca2',8);
  for(let x=-4.64;x<-1.90;x+=1.42)rows(g,x,x+1.36,1.30,1.39,-.04,'#ddd8ca');
  art.front('kfc-poster',-2.76,-2.29,1.58,2.26,-.037);
  art.front('kfc-offer',-1.72,-.90,.72,2.39,-.024);
  art.front('kfc-door',-13.4,-12.75,.59,2.26,-1.02);
  const reflections=new GeometryBatch();
  reflections.quad([l+.31,.43,-.09],[-.77,.43,-.09],[-.77,3.21,-.09],[l+.31,3.21,-.09],white);
  const reflected=new THREE.MeshBasicMaterial({map:photoMaterial('reflection').map,transparent:true,opacity:.27,side:THREE.DoubleSide,depthWrite:false,toneMapped:false});
  reflections.finish(group,reflected,'街对面建筑在肯德基玻璃中的映像');
  art.front('kfc-glass',-15.11,-11.65,.50,2.60,-2.11);
  // 2019年的对向摄影连续拍到了门前双杆变压器、黄黑防撞色和沿街架空线。
  const poleWorld=[7474.33-.5255*81.62+.8508*12.8,-1312.8+.8508*81.62+.5255*12.8];
  const px=poleWorld[0]-kfc.x,pz=poleWorld[1]-kfc.z,c=Math.cos(kfc.angle),sn=Math.sin(kfc.angle);
  const poleX=px*c-pz*sn,poleZ=px*sn+pz*c;
  for(const x of [poleX-.86,poleX+.86]){
    beam(g,[x,.16,poleZ],[x,10.38,poleZ],.147,'#979993',12,.084);
    for(let j=0;j<6;j++)beam(g,[x,.22+j*.175,poleZ],[x,.395+j*.175,poleZ],.151,j%2?'#363b38':'#d4b04e',12);
    for(const y of [3.94,4.04,5.81,5.95,8.32,9.63])beam(g,[x,y,poleZ],[x,y+.055,poleZ],.128,'#5b625c',10);
  }
  box(g,poleX,3.92,poleZ,2.18,.13,.41,'#666d66');
  box(g,poleX,4.08,poleZ+.015,1.25,1.12,.72,'#a5aaa2');
  for(let dx=-.54;dx<=.54;dx+=.12)box(g,poleX+dx,4.20,poleZ+.413,.051,.81,.12,'#878c87');
  box(g,poleX,5.18,poleZ,1.40,.084,.86,'#6e7772');
  for(const y of [8.48,9.63]){
    box(g,poleX,y,poleZ,2.44,.085,.095,'#535d57');
    for(const dx of [-1.09,0,1.09]){
      beam(g,[poleX+dx,y+.08,poleZ],[poleX+dx,y+.29,poleZ],.059,'#827c62',8);
      for(const h of [.11,.18,.24])beam(g,[poleX+dx,y+h,poleZ],[poleX+dx,y+h+.019,poleZ],.087,'#8c8870',8);
    }
  }
  for(let i=0;i<6;i++){
    const height=i<3?8.78:5.83,depth=poleZ+(i%3)*.19;
    for(const side of [-1,1])for(let n=0;n<6;n++){
      const a=n/6,b=(n+1)/6,span=side<0?38.5:29.4;
      const pt=t=>[poleX+span*t*side,height-.50*4*t*(1-t),depth+.32*t];
      beam(g,pt(a),pt(b),.016,'#353c38',4);
    }
  }
  glazing.finish(group,glass,'肯德基临街连续玻璃窗');g.finish(group,mat,'砖石门头、窗框、踏步及临窗座位').castShadow=true;art.finish();
}
const bays=[['nanxiang',4.1],['wonton',2.45],['realty',5.05],['computer',3.24],['games',3.13],['leather',2.86],['pair',5.65]];
function shops(parent){
  const group=local(parent,row,'金杨路 · 本址实拍的相邻底商');const g=new GeometryBatch(),art=painter(group);
  podium(g,0,37.6,5.7,4.42,'#b7b5a2','#918a77');
  box(g,1.61,.04,-.1,3.21,3.57,.29,'#c6c4b5');
  const vent=1.36;for(let i=0;i<17;i++)box(g,vent,.32+i*.089,.067,1.86,.031,.043,'#a3a7a3');
  let along=3.22;
  for(const [key,w] of bays){
    box(g,along+w/2,.04,.01,w+.05,.21,.69,'#beb5a1');
    art.front(key,along,along+w,.22,4.40,.064);
    box(g,along+w/2,2.95,.11,w,.075,.19,'#847d72');
    box(g,along+w-.035,.21,.083,.07,4.18,.12,'#ddd8cc');
    along+=w;
  }
  // 照片中的共享单车停在小笼与房产门店前，给橱窗留出通过的步行面。
  for(const [x,z,a,color] of [[1.9,2.65,.27,'#ddb137'],[2.72,2.26,-.16,'#65a6a6'],[3.64,2.14,.20,'#47a1a3'],[4.30,2.48,-.12,'#ceac54'],[5.12,2.20,.08,'#59a8af'],[20.12,2.35,-.24,'#67a3ae']]){
    const at=(u,y,v=0)=>[x+Math.sin(a)*u+Math.cos(a)*v,y,z+Math.cos(a)*u-Math.sin(a)*v];
    for(const hub of [-.535,.535]){
      for(let k=0;k<16;k++){
        const t=k*Math.PI/8,t2=t+Math.PI/8;
        beam(g,at(hub+.292*Math.cos(t),.454+.292*Math.sin(t)),at(hub+.292*Math.cos(t2),.454+.292*Math.sin(t2)),.025,'#4f5351',5);
        if(k%2===0)beam(g,at(hub,.454),at(hub+.267*Math.cos(t),.454+.267*Math.sin(t)),.006,'#a7b1b4',4);
      }
    }
    const joint=(u,y,v,w,c=color,r=.025)=>beam(g,at(u,y),at(v,w),r,c,6);
    joint(-.535,.454,-.2,.91);joint(-.535,.454,.01,.42);joint(-.2,.91,.01,.42);joint(.01,.42,.41,.99);joint(-.19,.85,.39,.83);joint(.535,.454,.41,1.11);
    beam(g,at(.41,1.11,-.205),at(.41,1.11,.205),.021,'#4b5352',6);
    beam(g,at(-.29,.94),at(-.10,.94),.047,'#453e32',8);joint(.45,.90,.64,.95,'#677472',.013);
    for(const side of [-.105,.105])beam(g,at(.47,.88,side),at(.68,.99,side),.014,'#626b65',5);
  }
  // 其余边缘只延续中性墙体，未经确认的文字不上墙。
  rows(g,along,37.60,.22,3.62,.06,'#a6aa9f');
  g.finish(group,mat,'金杨沿街铺面和首层石材台阶');art.finish();
  const link=kfc.point(.03,-4.15),delta=[row.x-link[0],row.z-link[1]],width=Math.hypot(...delta);
  const wing=local(parent,frontage(...link,...delta),'肯德基转角旁 · 白色附房');
  const panels=painter(wing),body=new GeometryBatch();
  podium(body,0,width,3.35,4.11,'#c6c8c0','#b6b2a6');
  panels.front('service-link',0,width,.20,4.12,.02);
  box(body,width/2,4.08,-1.51,width,.11,3.35,'#c1bfae');
  body.finish(wing,mat,'两座底商之间的白色附房及女儿墙');panels.finish();
}

function apartments(parent,world){
  const g=new GeometryBatch(),art=painter(parent);
  for(const id of [northId,southId]){
    const b=world.buildings.find(x=>x.id===id);if(!b)continue;
    const h=b.height,p=b.footprint;
    const center=[0,1].map(i=>p.reduce((v,a)=>v+a[i],0)/p.length);
    for(let i=0;i<p.length;i++){
      const a=p[i],c=p[(i+1)%p.length],len=Math.hypot(c[0]-a[0],c[1]-a[1]);
      const ux=(c[0]-a[0])/len,uz=(c[1]-a[1])/len;
      let nx=-uz,nz=ux;if((a[0]-center[0])*nx+(a[1]-center[1])*nz<0){nx=-nx;nz=-nz;}
      const at=(s,y,o=0)=>[a[0]+s*ux+nx*o,y,a[1]+s*uz+nz*o];
      const surface=(l,r,low,top,o,color)=>g.quad(at(l,low,o),at(r,low,o),at(r,top,o),at(l,top,o),color);
      const tile=(key,l,r,low,top,o=.035)=>art.paint(key,at(l,low,o),at(r,low,o),at(r,top,o),at(l,top,o));
      surface(0,len,0,h,0,'#d8cd96');
      if(id===southId&&i===0){
        // 可见立面展开方向相反。右边树冠挡住的墙段用本栋照片补齐窗模数。
        tile('south-left',len,len*.84,4.4,h-.14);
        tile('south-upper',len*.84,len*.25,4.4,h-.14);
        tile('south-return',len*.25,0,4.4,h-.14);
      }else if(id===northId&&i===3){
        tile('north-gable',.18,len-.18,4.75,h-.16);
      }else{
        if(id===northId&&len>15){
          for(let j=0;j<Math.ceil(len/4.8);j++){
            const l=j*4.8,r=Math.min(len,l+4.8);
            tile('north-plaster',l,r,.03,h-.18,.017);
            surface(l,l+.035,.04,h-.13,.024,'#c9c08d');
          }
        }
        // 背面没有逐窗照片。按同排楼可见的浅色窗套与防盗栅排布。
        for(let floor=0;floor<6;floor++){
          const low=.49+floor*(h/6),span=Math.max(1,Math.round(len/3.5));
          if(id===northId&&len>15)surface(0,len,low-.21,low-.14,.085,'#c4ba8d');
          for(let j=0;j<span;j++){
            const x=(j+.5)*len/span;
            surface(x-.70,x+.70,low+.43,low+1.98,.018,'#d1c8ab');
            if(id===northId&&len>15&&i===0)tile('north-window',x-.60,x+.60,low+.52,low+1.84,.035);
            else{
              surface(x-.60,x+.60,low+.52,low+1.84,.03,['#74817a','#8d958b','#5e6c68'][(j+floor)%3]);
              surface(x-.041,x+.041,low+.52,low+1.84,.048,'#bbbcb0');
            }
            surface(x-.73,x+.73,low+.41,low+.49,.12,'#c4bea4');
            if(id===northId&&len>15){
              const guarded=(j*3+floor)%4!==0;
              if(guarded){
                surface(x-.74,x+.74,low+.41,low+.49,.36,'#b0aba0');
                for(const side of [-.63,.63])g.quad(at(x+side,low+.42,.04),at(x+side,low+.42,.36),at(x+side,low+1.91,.36),at(x+side,low+1.91,.04),'#9f9e91');
                for(let k=0;k<8;k++)surface(x-.65+k*.186,x-.629+k*.186,low+.44,low+1.87,.37,'#a9a99c');
                for(const y of [.58,1.72])surface(x-.66,x+.66,low+y,low+y+.034,.375,'#adac9e');
              }
              if((j+floor)%3===1){
                surface(x+.78,x+1.33,low+.34,low+.73,.25,'#b8b6a2');
                for(let k=0;k<5;k++)surface(x+.81,x+1.28,low+.39+k*.06,low+.418+k*.06,.265,'#72766c');
              }
            }
          }
        }
      }
      surface(0,len,h-.20,h+.09,.20,'#d0c8b0');
      // 斜瓦顶和屋脊按原轮廓搭回，避免旧的平顶模板从黄墙上方露出。
      const roofRidge=(v)=>[(p[v][0]+p[3-v][0])*.5,h+1.12,(p[v][1]+p[3-v][1])*.5];
      if(i===0||i===2){
        const r0=roofRidge(i===0?0:1),r1=roofRidge(i===0?1:0);
        g.quad(at(0,h,.2),at(len,h,.2),r1,r0,i===0?'#8a6356':'#9f7967');
      }else{
        g.triangle(at(0,h,0),at(len,h,0),roofRidge(i===1?1:0),'#d5cda9');
      }
    }
  }
  g.finish(parent,mat,'金杨路两栋临街黄楼和瓦顶').castShadow=true;art.finish();
}

function marketGate(parent){
  const group=local(parent,market,'金杨市集 · 金杨路628号');const g=new GeometryBatch(),art=painter(group);
  for(const x of [-5.8,-2.25,2.25,5.8]){
    const top=Math.abs(x)<3?5.10:4.47;
    beam(g,[x,.05,0],[x,top,0],.146,'#454442',12);
    for(const y of [.23,2.07,2.38,3.29,top-.24])beam(g,[x,y,0],[x,y+.095,0],.18,'#65503b',12);
    beam(g,[x,top,0],[x,top+.21,0],.15,'#695343',10,.062);
    for(let j=0;j<3;j++){
      box(g,x,2.29+j*.48,.13,.22,.42,.11,'#a78455');
      for(let k=0;k<3;k++)box(g,x-.075+k*.072,2.34+j*.48,.191,.012,.30,.013,'#675039');
    }
  }
  for(const [l,r,hi,key] of [[-5.74,-2.30,3.83,'market-food'],[-2.20,2.20,4.46,'market-name'],[2.30,5.74,3.83,'market-snacks']]){
    box(g,(l+r)/2,hi-.04,0,r-l,.19,.34,'#5b4432');
    for(let x=l+.03;x<r;x+=.165)box(g,x,hi+.13,0,.09,.065,.41,'#7e6148');
    box(g,(l+r)/2,hi-1.32,0,r-l-.33,.055,.058,'#4b423a');
    art.front(key,l+.38,r-.38,hi-1.18,hi-.36,.08);
    for(const x of [l+.5,r-.5])beam(g,[x,hi,0],[x,hi-.36,0],.018,'#3d3935',6);
  }
  g.finish(group,mat,'金杨市集三跨门架').castShadow=true;art.finish();
}
function mallSide(parent){
  // 金杨市集巷口右侧即商城北墙。照片中可见灰白分色、通长的防盗网、外机和挑出的金属檐。
  const edge=frontage(7531.35,-1374.819,.781,.625),group=local(parent,edge,'金杨第一商城 · 市集巷内北墙');
  const g=new GeometryBatch();
  const z=-.18,length=63.45; // 负Z在商城外侧
  rows(g,0,length,.18,10.88,z,'#cdc7b7');
  for(const [a,b,color] of [[3.26,3.54,'#776e64'],[5.11,5.77,'#807c76'],[7.63,8.07,'#696765'],[10.42,10.65,'#d5cebd']])rows(g,0,length,a,b,z-.018,color);
  for(let x=.32;x<length-.3;x+=1.17)rows(g,x,x+.012,.20,10.83,z-.024,'#aeaa9c');
  for(const [a,b] of [[6.1,12.7],[14,21.9],[24.1,34.3],[36.4,46.2],[48.5,57.8]]){
    rows(g,a,b,5.93,7.48,z-.053,'#526163');
    for(let x=a+.10;x<b;x+=.14)rows(g,x,x+.018,5.88,7.5,z-.18,'#b7b8af');
    for(const h of [5.94,6.69,7.45])rows(g,a,b,h,h+.043,z-.18,'#b7b8af');
  }
  for(const x of [4.85,5.75,21.6,24.5]){
    box(g,x,9.31,z-.31,.71,.45,.40,'#c1c2b3');
    for(let k=0;k<5;k++)rows(g,x-.26,x+.26,9.36+k*.064,9.38+k*.064,z-.514,'#71766e');
  }
  for(let x=8.1;x<45;x+=5.8){
    box(g,x,3.17,z-.65,4.47,.13,1.09,'#9b907c');
    for(const dx of [-1.8,1.8])beam(g,[x+dx,3.33,z-.04],[x+dx,3.15,z-1.11],.023,'#77786d',5);
  }
  // 枣庄路历史照片中的真实格栅拱窗，窗周退台与原店面轮廓吻合。
  const fp=frontage(7536.08,-1288.73,.806,.592),archGroup=local(parent,fp,'金杨第一商城 · 枣庄路拱窗');
  const archArt=painter(archGroup);archArt.front('market-wall',-2.3,2.3,5.40,10.66,.02);archArt.finish();
  g.finish(group,mat,'金杨市集巷内的商场外檐和防盗网');
}
function supermarket(parent){
  const group=local(parent,aldi,'金杨第一商城 · 奥乐齐金杨店');const g=new GeometryBatch(),art=painter(group),windows=new GeometryBatch();
  // 原商场立面仍在后方。以当地商户入口点投影至外墙，仅覆盖该开间。
  const z=.46,w=8.74;
  box(g,0,.08,z-.10,w+.35,5.45,.52,'#152d4e');
  box(g,0,.12,z+.22,6.8,3.86,.09,'#604c3e');
  art.front('aldi-interior',-3.39,3.39,.18,3.96,z+.29);
  for(const x of [-1.05,-.72,.77,1.06]){
    box(g,x,.18,z+.308,.044,.93,.045,'#3e4040');box(g,x,.91,z+.311,.20,.042,.045,'#555351');
  }
  for(const x of [-3.38,-1.84,-1.22,1.22,1.84,3.38])box(g,x,.12,z+.37,.069,3.92,.058,'#2c3332');
  for(const h of [.16,2.96,3.91])box(g,0,h,z+.38,6.84,.072,.071,'#323737');
  // 高窗反射街对面的树与房屋，玻璃门后保留过道的景深和近端结构。
  const reflected=new THREE.MeshBasicMaterial({map:photoMaterial('reflection').map,side:THREE.DoubleSide,transparent:true,opacity:.32,depthWrite:false,toneMapped:false});
  const glassPrint=new GeometryBatch();glassPrint.quad([-3.38,.18,z+.363],[3.38,.18,z+.363],[3.38,3.93,z+.363],[-3.38,3.93,z+.363],white);glassPrint.finish(group,reflected,'奥乐齐门窗的街道反射');
  rows(windows,-3.38,3.38,.16,3.93,z+.34,'#fff');
  art.front('aldi-header',-2.86,2.94,4.14,5.11,z+.173);
  art.front('aldi-lightbox',3.53,4.27,1.12,2.07,z+.18);
  for(let i=-3;i<=3;i++){
    const x=i*1.46;
    beam(g,[x,5.39,z+.13],[x,5.82,z+2.07],.040,'#484f53',6);
    if(i<3)windows.quad([x,5.4,z+.15],[x+1.46,5.4,z+.15],[x+1.46,5.82,z+2.07],[x,5.82,z+2.07],'#fff');
  }
  beam(g,[-4.41,5.82,z+2.07],[4.41,5.82,z+2.07],.055,'#454b4d',7);
  windows.finish(group,glass,'奥乐齐玻璃雨棚和橱窗');g.finish(group,mat,'奥乐齐蓝色门楣、店内货架与推拉门');art.finish();
}
export function addJiufangRetail(parent,world){
  const group=new THREE.Group();group.name='金杨路 · 门牌与现场照片校准的商业街面';
  apartments(group,world);kfcStore(group);kfcRoadside(group);shops(group);supermarket(group);marketGate(group);mallSide(group);
  retailAprons(group);
  const photos=[
    [kfcId,'肯德基金杨店 · 砖柱侧招和短边橱窗','3389481/812'],
    [kfcId,'肯德基金杨店 · 玻璃门局部、促销画和红楣位置','3389481/809'],
    [rowId,'南翔小笼、千里香、我爱我家 · 各店正面','3389481/813'],
    [rowId,'金桥电脑、游戏超玩家、皮具护理和相邻店面','3389481/815'],
    ['w851967887','枣庄路商城上层 · 单跨格栅拱窗及墙面','3389277/67'],
    [northId,'北座 · 本楼山墙与防盗窗样本','3389481/811'],
    [southId,'南座 · 对街实拍的上层立面','3389713/624']
  ];
  const keys=new Set((world.photoFronts||[]).map(f=>f.name));
  (world.photoFronts??=[]).push(...photos.filter(([,name])=>!keys.has(name)).map(([building,name,source])=>({name,userData:{building,source:{url:'https://kartaview.org/details/'+source}}})));
  parent.add(group);return group;
}

// 与现有车行道和自行车道做差后的人行铺地，边界来自共享的街区米制坐标。
function retailAprons(group){
  const outlines=[[[7535.726,-1376.082],[7527.721,-1382.317],[7524.759,-1384.622],[7522.789,-1382.098],[7522.774,-1382.072],[7533.729,-1373.523]],[[7541.543,-1383.534],[7530.585,-1392.086],[7527.933,-1388.689],[7530.419,-1386.753],[7538.9,-1380.149]],[[7510.686,-1332.098],[7495.69,-1332.428],[7495.413,-1319.832],[7510.409,-1319.502]],[[7429.492,-1228.497],[7418.319,-1210.389],[7414.2,-1203.171],[7420.525,-1195.733],[7450.159,-1220.934],[7449.167,-1222.1],[7469.192,-1239.129],[7453.871,-1257.145],[7439.578,-1244.991],[7434.758,-1237.039],[7434.754,-1237.032],[7434.749,-1237.026],[7434.749,-1237.026],[7434.747,-1237.02],[7434.745,-1237.012],[7434.742,-1237.005],[7434.738,-1236.998],[7433.87,-1235.591],[7435.533,-1233.634]]];
  const material=photoMaterial('sidewalk').clone();
  material.map.wrapS=material.map.wrapT=THREE.RepeatWrapping;
  const b=new GeometryBatch();
  for(const p of outlines){
    const face=p.map(q=>new THREE.Vector2(...q));
    for(const idx of THREE.ShapeUtils.triangulateShape(face,[]))for(const j of [idx[0],idx[2],idx[1]]){
      const [x,z]=p[j];b.vertex([x,.164,z],white,(.76*x-.65*z)/2.16,(.65*x+.76*z)/2.16);
    }
  }
  b.finish(group,material,'金杨路原地实拍铺地 · 店门、步道和巷口');
}

// 金杨路枣庄路中心既是道路坐标起点，也是前一段信号灯与车道的公共控制点。
// 纵向只绘制 3389481/805—813 连拍里实际看到的路段。
function kfcRoadside(parent){
  const axis=frontage(7474.33,-1312.8,-.5255,.8508);
  const group=local(parent,axis,'肯德基临街 · 2019年7月弧顶分道栏与悬铃木带');
  // 此局部坐标的正Z朝北西，东侧店面使用负Z。
  const rails=new GeometryBatch(),grounds=new GeometryBatch(),wood=new GeometryBatch(),leaf=new GeometryBatch(),low=new GeometryBatch(),hedge=new GeometryBatch();
  const first=51.3,last=106.7,n=22,step=(last-first)/n;
  const railZ=-5.2;
  // 812、624 两帧能看清自行车隔离栏紧邻车道的一列宽短虚线。
  for(let x=85.05;x<105.6;x+=2.54){
    const far=railZ+.68,near=far+.29;
    grounds.quad([x,.192,near],[x+1.52,.192,near],[x+1.52,.192,far],[x,.192,far],'#dfdfcf');
  }
  for(let i=0;i<=n;i++){
    const x=first+i*step;
    box(rails,x,.085,railZ,.34,.085,.41,'#37413e');
    box(rails,x,.17,railZ,.20,.052,.27,'#6d7470');
    box(rails,x,.22,railZ,.090,.58,.10,'#ced6ce');
    box(rails,x,.78,railZ,.115,.056,.122,'#dde1d8');
    if(i===n)break;
    const top=t=>.792+.130*Math.sin(t*Math.PI);
    beam(rails,[x,.34,railZ],[x+step,.34,railZ],.025,'#c4ceca',6);
    for(let j=0;j<9;j++)beam(rails,[x+j*step/9,top(j/9),railZ],[x+(j+1)*step/9,top((j+1)/9),railZ],.025,'#e0e5dd',6);
    for(let j=1;j<=11;j++){
      const f=j/12;
      beam(rails,[x+f*step,.34,railZ],[x+f*step,top(f)-.015,railZ],.013,'#d3dacf',6);
    }
  }
  function branch(a,b,r,R,colour,phase){
    const v=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize(),tan=new THREE.Vector3().crossVectors(v,Math.abs(v.y)>.95?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0)).normalize(),bit=new THREE.Vector3().crossVectors(v,tan).normalize();
    const rim=(p,rad,angle)=>[p[0]+rad*(tan.x*Math.cos(angle)+bit.x*Math.sin(angle)),p[1]+rad*(tan.y*Math.cos(angle)+bit.y*Math.sin(angle)),p[2]+rad*(tan.z*Math.cos(angle)+bit.z*Math.sin(angle))];
    for(let j=0;j<8;j++){
      const t=phase+j*Math.PI/4,u=t+Math.PI/4;
      const corners=[rim(a,r,t),rim(a,r,u),rim(b,R,u),rim(b,R,t)];
      for(const k of [0,1,2,0,2,3])wood.vertex(corners[k],colour,(j+Number(k===1||k===2))/8,k<2?0:1);
    }
  }
  function cluster(batch,p,r,h,turn,tint){
    for(let j=0;j<3;j++){
      const angle=turn+j*Math.PI/3,dx=r*Math.cos(angle),dz=r*Math.sin(angle);
      batch.quad([p[0]-dx,p[1]-.45*h,p[2]-dz],[p[0]+dx,p[1]-.45*h,p[2]+dz],[p[0]+dx,p[1]+.55*h,p[2]+dz],[p[0]-dx,p[1]+.55*h,p[2]-dz],tint);
    }
  }
  function tree(x,z,seed,large){
    const f=large?1:.58,rr=large?.228:.106,head=large?2.72:2.22;
    branch([x,.17,z],[x+.055,head,z+.11],rr,rr*.89,'#c2c0a9',seed);
    for(let k=0;k<(large?5:4);k++){
      const theta=seed+k*2.38;const cx=Math.cos(theta),cz=Math.sin(theta);
      const shoulder=[x+cx*.82*f,head+(large?1.46:.65),z+cz*.70*f];
      const crown=[x+cx*(2.07+.29*Math.sin(k))*f,head+(large?3.9:1.62)+.32*Math.cos(k+seed),z+cz*1.96*f];
      branch([x+.055,head-.17,z+.11],shoulder,rr*.68,rr*.50,'#c6c0a4',theta);
      branch(shoulder,crown,rr*.50,rr*.23,'#a6a790',theta+.32);
      for(let j=0;j<2;j++){
        const a=theta+.68*(j?1:-1),r=large?1.45:.67;
        const tip=[crown[0]+r*Math.cos(a),crown[1]+(large?1.35:.54),crown[2]+r*Math.sin(a)];
        branch(crown,tip,rr*.24,rr*.07,'#8c927d',a);
        cluster(large?leaf:low,tip,large?2.05:1.16,large?3.28:2.05,a,j?'#d3d9bc':'#dce1c7');
      }
    }
    cluster(large?leaf:low,[x,head+(large?6.32:2.67),z],large?3.17:1.46,large?4.23:2.42,seed+.48,'#eceace');
    if(large){
      for(const side of [-1,1])beam(rails,[x+side*.68,.16,z+.09],[x+side*.15,1.36,z],.036,'#817c66',6);
      beam(rails,[x-.27,1.33,z],[x+.27,1.33,z],.046,'#465148',6);
    }
  }
  // 照片中栽植带有两处横向缺口。铺装、栏杆、低灌木和较深处的小乔木分别独立。
  for(const [a,b] of [[50.8,59.20],[60.22,76.40],[77.53,85.65]]){
    box(grounds,(a+b)/2,.09,-10.16,b-a,.14,2.51,'#b5afa0');
    box(grounds,(a+b)/2,.22,-10.16,b-a-.12,.022,2.32,'#635e49');
    const front=-9.05,back=-10.09;
    for(let x=a+.09;x<b-.09;x+=1.49){
      const end=Math.min(x+1.49,b-.09),height=.86+.037*Math.sin(x*15.65);
      hedge.quad([x,.245,front],[end,.245,front],[end,height,front],[x,height,front],white);
      hedge.quad([end,.245,back],[x,.245,back],[x,height,back],[end,height,back],'#b9c4a8');
      hedge.quad([x,height,front],[end,height,front],[end,height,back],[x,height,back],'#bbc8a3');
      cluster(low,[.5*(x+end),height-.005,(front+back)/2],(end-x)*.53,.42,x,'#b7c69b');
    }
  }
  // 809能看到两根临街大树，右侧是无遮挡的变压器；下一棵大树在812和624的南侧商铺前。
  for(const [x,z,seed] of [[52.3,-10.56,.17],[60.56,-10.83,.80],[66.66,-10.88,1.7],[73.47,-10.61,.51],[106.9,-11.30,1.31]])tree(x,z,seed,true);
  for(const [x,z] of [[51.1,-12.4],[54.7,-12.7],[58.3,-12.8],[62.9,-12.8],[66.1,-12.4],[70.0,-12.7],[75.1,-12.6]])tree(x,z,x*.13,false);
  rails.finish(group,mat,'金杨路现场白色弧顶隔离栏、黑色底座与树木支撑').castShadow=true;
  grounds.finish(group,mat,'沿街分段绿篱的浅色石缘');
  wood.finish(group,new THREE.MeshLambertMaterial({map:photoMaterial('plane-bark').map,vertexColors:true,side:THREE.DoubleSide}),'街口悬铃木 · 实拍树皮和分叉树干').castShadow=true;
  const canopyMat=key=>new THREE.MeshBasicMaterial({map:photoMaterial(key).map,vertexColors:true,side:THREE.DoubleSide,alphaTest:.31,toneMapped:false});
  leaf.finish(group,canopyMat('plane-leaves'),'叠层悬铃木树冠 · 本路段实拍叶簇').castShadow=true;
  low.finish(group,canopyMat('small-leaves'),'临街小乔木与灌木 · 本路段实拍叶簇').castShadow=true;
  hedge.finish(group,new THREE.MeshLambertMaterial({map:photoMaterial('hedge-leaf').map,side:THREE.DoubleSide,vertexColors:true}),'店前腰高绿篱 · 本路段实拍').castShadow=true;
}
