import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,box,beam} from './geometry.js';
import {gatePoint} from './jiufang-gate.js';

function place(group,gate,name){
  const model=new THREE.Group();
  model.name=name;
  model.position.set(gate.p[0],.14,gate.p[1]);
  model.rotation.y=Math.atan2(-gate.inward[0],-gate.inward[1]);
  group.add(model);
  return model;
}

function obstacle(world,gate,name,x,z,width,depth,height){
  const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>gatePoint(gate,x+u*width/2,-z+v*depth/2));
  world.landmarkObstacles.push({id:'jiufang-'+gate.id+'-'+name,footprint,height:height+.14});
}

function brickBox(batch,x,y,z,width,height,depth){
  // 685 弄门房和 785 弄门卫外面是小块黄灰砖，砖缝与花岗石板的比例相差很大。
  box(batch,x,y,z,width,height,depth,'#a39f88');
  const cols=['#c2bda7','#b4b19a','#c4beab','#b9b39c','#beb7a0','#a79e88','#cac3ae'];
  const row=.122,pitch=.275;
  for(let i=0;i<Math.floor(height/row);i++){
    for(const side of [1,-1]){
      for(let j=-1;j<Math.ceil(width/pitch);j++){
        const x0=Math.max(0,j*pitch+(i%2)*pitch/2),x1=Math.min(width,(j+1)*pitch+(i%2)*pitch/2);
        if(x1-x0<.015)continue;
        const col=cols[Math.abs(i*17+j*23+i*j)%cols.length];
        box(batch,x-width/2+(x0+x1)/2,y+i*row+.013,z+side*depth/2,x1-x0-.012,row-.017,.018,col);
      }
    }
  }
}

function booth(batch,x,z,w,d,h){
  brickBox(batch,x,0,z,w,h,d);
  box(batch,x-.12,.88,z+d/2+.038,w*.67,1.08,.056,'#414b49');
  for(const t of [-.31,0,.28])box(batch,x-.12+t*w,.88,z+d/2+.076,.036,1.08,.027,'#b7b8ac');
  box(batch,x-.12,1.82,z+d/2+.08,w*.67,.036,.027,'#a9aea6');
  box(batch,x-.12,.82,z+d/2+.1,w*.72,.085,.20,'#c5bfa9');
  box(batch,x,h,z,w+.30,.14,d+.30,'#b9b29a');
  box(batch,x,h+.14,z,w+.37,.065,d+.37,'#8e8e7f');
}

function lettering(model,text,x,y,z,w,h,background='#295e51',vertical=false){
  const canvas=document.createElement('canvas');canvas.width=vertical?116:800;canvas.height=vertical?690:150;
  const ctx=canvas.getContext('2d');if(background){ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height);}
  ctx.textBaseline='middle';ctx.textAlign='center';
  ctx.font=(vertical?'bold 95px KaiTi,':'bold 95px ' )+'"Microsoft YaHei",sans-serif';
  if(vertical){
    ctx.shadowColor='#4e4833';ctx.shadowOffsetX=3;ctx.shadowOffsetY=4;ctx.fillStyle='#d7b578';
    [...text].forEach((v,i)=>ctx.fillText(v,58,(i+.5)*canvas.height/[...text].length));
  }else{ctx.fillStyle='#f0eee5';ctx.fillText(text,400,77);}
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,transparent:true,alphaTest:.25,side:THREE.DoubleSide}));
  mesh.position.set(x,y,z);model.add(mesh);
}

function bush(batch,cx,cz,w,d,lift=0){
  let state=27;
  const rnd=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};
  if(lift){
    // Shrubs are clipped into individual domes above the iron rail.
    const w2=w*.55,d2=d*.65,n=18,steps=5;
    const pt=(i,k)=>{
      const t=i*2*Math.PI/n,a=Math.PI*k/(2*steps);
      return [cx+w2*Math.cos(t)*Math.cos(a),.41+lift*Math.sin(a),cz+d2*Math.sin(t)*Math.cos(a)];
    };
    const shades=['#4d623b','#53683d','#506641','#5b703e','#506439','#607343'];
    for(let k=0;k<steps;k++)for(let i=0;i<n;i++)batch.quad(pt(i,k),pt(i+1,k),pt(i+1,k+1),pt(i,k+1),shades[(k*11+i*(k+1))%6]);
  }
  for(let i=0;i<210;i++){
    const x=cx+(rnd()-.5)*w,z=cz+(rnd()-.5)*d,h=.34+.38*rnd(),r=.06+.09*rnd();
    let l=h;
    if(lift){
      const rr=(x-cx)**2/(w*w*.303)+(z-cz)**2/(d*d*.422);
      l=.39+lift*Math.sqrt(Math.max(.02,1-rr))+.08*rnd();
    }
    const green=['#4f6443','#688055','#75894d','#616e42','#526443','#879664'][i%6];
    batch.triangle([x-r,l-.09,z],[x+r,l-.10,z],[x,l+.11,z+.03],green);
    batch.triangle([x,l-.12,z-r],[x+.025,l+.10,z],[x,l-.11,z+r],green);
  }
}

// 现场的树种未经鉴定。树冠使用已有的浦东实拍透明材质，枝干和冠幅按机位近似。
export function plantings(root,wood,trees){
  const leaves=new GeometryBatch();
  const tex=new THREE.TextureLoader().load(new URL('../../data/city-models/pudong-ilex.webp',import.meta.url).href);
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const crown=(x,y,z,width,height,azimuth,tint)=>{
    const dx=Math.cos(azimuth)*width/2,dz=Math.sin(azimuth)*width/2;
    leaves.quad([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx,y+height,z+dz],[x-dx,y+height,z-dz],tint);
  };
  for(const [x,z,h,r,phase] of trees){
    const fork=[x+.19,h*.31,z+.10];
    beam(wood,[x,0,z],fork,h*.027,'#696257',9,h*.022);
    for(let i=0;i<6;i++){
      const a=phase+i*2.4,extension=r*(i%2?.54:.68),xx=x+Math.cos(a)*extension,zz=z+Math.sin(a)*extension;
      const joint=[x+(xx-x)*.51,h*(.41+.033*(i%3)),z+(zz-z)*.54],tip=[xx,h*(.65+.048*(i%3)),zz];
      beam(wood,fork,joint,h*.017,'#6d685c',8,h*.012);beam(wood,joint,tip,h*.012,'#706b5f',7,h*.005);
      for(let j=0;j<2;j++)crown(xx,tip[1]-h*.18,zz,r*(1.18+.17*(i%2)),h*(.40+.07*(i%3)),a+j*1.57,i%2?'#d2d4b6':'#c5c9af');
    }
  }
  const mesh=leaves.finish(root,new THREE.MeshLambertMaterial({map:tex,alphaTest:.47,side:THREE.DoubleSide,vertexColors:true}),'出入口现场树位 · 浦东实拍树冠材质');
  mesh.castShadow=true;mesh.receiveShadow=true;
}

export function add757Approach(group,world,gate){
  const root=place(group,gate,'757弄沿街支巷 · 路桩和绿篱后的乔木');
  const b=new GeometryBatch();
  // 支巷中白底红节软柱在车道右边，为人行侧留出通道。
  for(let i=0;i<11;i++){
    const x=3.50+i*.049,z=2.9+i*1.94,lean=i===9?.19:0;
    beam(b,[x,0,z],[x+.01,.06,z],.108,'#d2cfc5',8);
    for(let j=0;j<5;j++){
      const a=j*.144,h=(j+1)*.144;
      beam(b,[x+lean*a,a+.045,z],[x+lean*h,h+.045,z],.046,j%2?'#b7443b':'#dedbd3',8);
    }
  }
  plantings(root,b,[[-7.2,-6.1,7.6,3.0,.1],[6.6,-6.65,8.0,3.3,.75]]);
  const mesh=b.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88}),'支巷路桩和行道树枝干');mesh.castShadow=true;
}

export function addGate685(group,world,gate){
  const root=place(group,gate,'金杨路685弄 · 竖牌砖墙、门卫和人行闸门');
  const b=new GeometryBatch();
  booth(b,-5.05,-.28,2.75,2.45,2.51);
  obstacle(world,gate,'booth',-5.05,-.28,2.75,2.45,2.61);
  // 右手竖刻地址的砖柱与花池，独立于道路上另外两处横向题名的入口。
  brickBox(b,3.87,0,-.72,1.02,2.29,.46);
  brickBox(b,5.18,0,-.98,1.72,1.74,.34);
  box(b,3.87,2.29,-.72,1.08,.10,.54,'#c7c3ae');
  lettering(root,'金杨路685弄',3.87,1.20,-.465,.32,1.60,null,true);
  lettering(root,'金杨路685弄',3.87,2.17,-.46,.87,.19);
  obstacle(world,gate,'brick-name',4.6,-.83,2.62,.75,2.32);
  box(b,4.96,.014,-.10,3.01,.24,.74,'#b9b39f');bush(b,4.96,-.10,2.86,.59);
  obstacle(world,gate,'bed',4.96,-.10,3.01,.74,.60);
  for(const x of [-3.52,-2.65]){
    box(b,x,0,.13,.105,2.39,.11,'#898e87');
    box(b,x,0,-1.3,.08,2.43,.09,'#81877f');
  }
  for(const z of [-1.34,.15])box(b,-3.1,2.32,z,1.03,.13,.13,'#8a9189');
  for(const x of [-3.56,-3.07,-2.61])beam(b,[x,2.38,.27],[x,2.55,-1.44],.035,'#97a197',7);
  box(b,-3.09,2.44,-.59,1.08,.045,1.73,'#b7c6bd');
  for(const x of [-3.50,-2.66])box(b,x,.05,-.61,.075,.92,1.35,'#7f8982');
  for(const x of [-.24,2.93]){box(b,x,0,-2.24,.24,.94,.32,'#3d4541');box(b,x,.94,-2.24,.28,.21,.36,'#b98653');}
  // 按照片将道闸收在右侧，留出进入住区的通路。
  box(b,2.94,1.13,-3.37,.07,.10,2.46,'#d7bd87');
  for(let i=0;i<6;i++)box(b,2.94,1.14,-2.4-i*.40,.075,.10,.19,'#373b35');
  for(const x of [-4.98,-3.13,4.32]){
    beam(b,[x,.02,2.28],[x,.93,2.28],.038,'#9caaa1',8);
    beam(b,[x,.65,2.28],[x,.89,2.28],.042,'#aa5547',8);
  }
  plantings(root,b,[[-9.2,3.3,8.5,4.55,.0],[5.9,5.1,8.8,4.80,.6],[13.5,3.9,7.9,3.95,1.3],[-5.1,-13.3,7.4,3.25,.4]]);
  const mesh=b.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.81,side:THREE.DoubleSide}),'685弄灰砖墙、门房、金属门与路桩');
  mesh.castShadow=true;mesh.receiveShadow=true;
}

export function add785Booth(group,world,gate){
  const root=place(group,gate,'785弄门房和机动车道设备'),b=new GeometryBatch();
  booth(b,-5.45,-.58,2.95,2.38,2.37);obstacle(world,gate,'guardbox',-5.45,-.58,2.95,2.38,2.46);
  box(b,.49,0,-3.31,.26,.98,.32,'#c05a40');
  box(b,.49,1.01,-4.14,.09,.07,1.64,'#ece6c3');
  for(let i=0;i<4;i++)box(b,.49,1.01,-3.48-i*.40,.094,.076,.19,'#a85044');
  plantings(root,b,[[-7.04,2.50,8.45,4.42,.43],[8.88,3.48,8.10,4.21,1.40]]);
  const mesh=b.finish(root,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,side:THREE.DoubleSide}),'785弄临街门卫和道闸');
  mesh.castShadow=true;mesh.receiveShadow=true;
}

// 785弄门口向东北看，石门牌与公交站之间立有黄灰双立柱、横板和真实镂空的铸花栏片。
export function addLattice785(b,length,h){
  const count=Math.max(1,Math.round(length/2.65)),span=length/count;
  const side='#777852',light='#a59d72',dark='#62694e';
  box(b,length/2,.07,0,length,.22,.34,'#777764');
  const loop=(x,y,rx,ry)=>{
    const n=16,pt=(i,extra)=>[x+(rx+extra)*Math.cos(2*Math.PI*i/n),y+(ry+extra)*Math.sin(2*Math.PI*i/n)];
    for(let i=0;i<n;i++){const a=pt(i,0),c=pt(i+1,0),d=pt(i+1,-.032),e=pt(i,-.032);
      b.quad([...a,.036],[...c,.036],[...d,.036],[...e,.036],side);
      b.quad([...a,-.036],[...c,-.036],[...d,-.036],[...e,-.036],dark);
      b.quad([...a,-.036],[...a,.036],[...c,.036],[...c,-.036],light);}
  };
  for(let i=0;i<=count;i++){
    const x=i*span;
    if(i%2===0){for(const t of [-.14,.14])box(b,x+t,.27,0,.188,h-.24,.245,light);
      box(b,x,.73,0,.62,.56,.30,'#898b76');}
    else box(b,x,.27,0,.079,h-.23,.12,side);
    if(i===count)break;
    box(b,x+span/2,h-.13,0,span,.065,.11,side);box(b,x+span/2,.35,0,span,.068,.1,side);
    for(let j=1;j<=4;j++){
      const cx=x+span*(j-.5)/4;
      loop(cx,h-.35,.193,.20);loop(cx,.97,.21,.49);
      beam(b,[cx,.35,0],[cx+.18,.82,0],.022,dark,5);
      beam(b,[cx,1.30,0],[cx+.18,1.64,0],.026,side,5);
    }
  }
}
export function addWave757(b,length,h){
  const bays=Math.ceil(length/1.89),pitch=length/bays,metal='#365747';
  // 门外右手的浅色路缘上是波浪顶铁栏，后方为修剪过的绿篱。
  box(b,length/2,.05,0,length,.16,.30,'#ada898');
  for(let i=0;i<bays;i++){
    const x=i*pitch,n=12;
    const y=k=>h-.19+.18*Math.sin(Math.PI*k/n);
    for(let k=0;k<n;k++){
      const a=x+pitch*k/n,c=x+pitch*(k+1)/n;
      beam(b,[a,y(k)+.14,0],[c,y(k+1)+.14,0],.022,metal,5);
      box(b,a,.23,0,.018,y(k)-.09,.023,metal);
    }
    box(b,x,.18,0,.055,h-.19,.055,metal);
    // 模型局部Z轴右手法向指向人行通道，绿化必须放到栏内侧。
    bush(b,x+pitch*.5,-.87,pitch*1.03,1.25,1.21+.08*Math.cos(i*4));
  }
}

export function addWestCourtyardFence(b,length,h){
  const count=Math.ceil(length/3.4),span=length/count;
  box(b,length/2,.03,0,length,.31,.38,'#aaa590');
  box(b,length/2,.34,0,length,.056,.40,'#c1bca5');
  const metal='#44483f';
  for(let i=0;i<=count;i++){
    box(b,i*span,.21,0,.34,1.49,.36,'#c5c0a7');
    for(const y of [.53,.91,1.33,1.66])box(b,i*span,y,0,.348,.018,.368,'#a9a693');
    if(i===count)break;
    const xm=(i+.5)*span;
    for(const y of [.52,1.22,1.62])box(b,xm,y,0,span,.028,.032,metal);
    for(let k=1;k<22;k++){
      const x=span*(i+k/22);
      box(b,x,.386,0,.017,h-.45,.022,metal);
      beam(b,[x,h-.08,0],[x,h+.13,.11],.012,metal,4,.004);
    }
  }
}
