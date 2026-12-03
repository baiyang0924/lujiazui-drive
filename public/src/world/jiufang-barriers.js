import * as THREE from '../../vendor/three.module.js';
import {plantings} from './jiufang-housing-gates.js';
import {parkedBicycle,scooter} from './jinyang-furniture.js';
import {GeometryBatch} from './geometry.js';

function texture(file, color = false) {
  const map = new THREE.TextureLoader().load(new URL('../../data/' + file, import.meta.url).href);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// 按折线累计里程连续布柱；转弯处的栏面和碰撞都紧贴弯道。
function chain(points) {
  const lengths = [0];
  for (let i=1; i<points.length; i++) {
    lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]));
  }
  const length = lengths.at(-1);
  function at(s, offset = 0) {
    s = Math.max(0,Math.min(s,length));
    let i = 1;
    while (i < lengths.length-1 && lengths[i] < s) i++;
    const [ax,az] = points[i-1], [bx,bz] = points[i];
    const span = lengths[i]-lengths[i-1], dx = (bx-ax)/span, dz = (bz-az)/span;
    return [ax+dx*(s-lengths[i-1])-dz*offset, az+dz*(s-lengths[i-1])+dx*offset];
  }
  return {length,at};
}

export function barrierFootprints(record) {
  const half = record.width/2;
  return record.p.slice(1).map(([bx,bz],i)=>{
    const [ax,az] = record.p[i], length = Math.hypot(bx-ax,bz-az);
    const nx = -(bz-az)*half/length, nz = (bx-ax)*half/length;
    return {id:'jiufang-field-'+record.id+'-'+i,height:record.height+.16,
      footprint:[[ax+nx,az+nz],[bx+nx,bz+nz],[bx-nx,bz-nz],[ax-nx,az-nz]]};
  });
}

const cube = new THREE.BoxGeometry(1,1,1);
const pipe = new THREE.CylinderGeometry(.5,.5,1,8);
const cap = new THREE.SphereGeometry(.5,8,6);
const up = new THREE.Vector3(0,1,0);

function batch(geometry, material, name) {
  const matrices=[], colors=[], transform=new THREE.Object3D(), delta=new THREE.Vector3();
  function add(color) {
    transform.updateMatrix();matrices.push(transform.matrix.clone());colors.push(color);
  }
  return {
    block(a,b,bottom,height,depth,color) {
      const dx=b[0]-a[0], dz=b[1]-a[1];
      transform.position.set((a[0]+b[0])/2,bottom+height/2,(a[1]+b[1])/2);
      transform.rotation.set(0,Math.atan2(-dz,dx),0);
      transform.scale.set(Math.hypot(dx,dz),height,depth);add(color);
    },
    tube(a,y,b,v,diam,color) {
      delta.set(b[0]-a[0],v-y,b[1]-a[1]);
      transform.position.set((a[0]+b[0])/2,(y+v)/2,(a[1]+b[1])/2);
      transform.scale.set(diam,delta.length(),diam);
      transform.quaternion.setFromUnitVectors(up,delta.normalize());add(color);
    },
    ball(p,y,diam,color) {
      transform.position.set(p[0],y,p[1]);transform.rotation.set(0,0,0);
      transform.scale.setScalar(diam);add(color);
    },
    finish(parent) {
      if (!matrices.length) return;
      const mesh=new THREE.InstancedMesh(geometry,material,matrices.length), color=new THREE.Color();
      for(let i=0;i<matrices.length;i++){mesh.setMatrixAt(i,matrices[i]);mesh.setColorAt(i,color.set(colors[i]));}
      mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingSphere();parent.add(mesh);
    }
  };
}

function block(path, batch, s, span, bottom, height, depth, color, offset=0) {
  batch.block(path.at(s-span/2,offset),path.at(s+span/2,offset),bottom,height,depth,color);
}

function stoneGrille(path, wall, mats) {
  const {stone,metal} = mats, high=wall.kind==='high-plinth';
  const top=wall.height, plinth=high?1.22:.68, steel='#343232';
  const count=Math.max(1,Math.round(path.length/(high?3.85:4.05))), bay=path.length/count;
  const granite=['#e1d7c5','#e9dfcc','#d9d1bf','#e5dbc8'];
  for(let i=0; i<count; i++) {
    const from=i*bay, middle=from+bay/2, n=4;
    block(path,stone,middle,bay+.012,.075,plinth-.075,.30,'#aba89c');
    for(let j=0;j<n;j++) {
      const s=from+(j+.5)*bay/n;
      for(let row=0;row<2;row++)block(path,stone,s,bay/n-.010,.092+row*(plinth-.11)/2,
        (plinth-.11)/2-.009,.334,granite[(i+j*3+row)%granite.length]);
    }
    block(path,stone,middle,bay+.01,plinth-.014,.063,.39,'#eee3d1');
    const opening=bay-.40, bars=Math.max(8,Math.round(opening/.124));
    for(const y of [plinth+.10, top-.235,top-.146,top-.055]) {
      block(path,metal,middle,opening,y,.027,.042,steel);
    }
    for(let j=1;j<bars;j++){
      const s=middle-opening/2+j*opening/bars;
      const point=path.at(s), t=top-.04;
      block(path,metal,s,.023,plinth+.068,t-plinth-.068,.035,steel);
      if(high) mats.rods.tube(point,t,point,t+.065,.018,'#414040');
    }
    // 端部钢框嵌入两侧石柱。
    for(const d of [-1,1])block(path,metal,middle+d*(opening/2-.018),.033,plinth+.065,top-plinth-.07,.046,steel);
  }
  for(let i=0;i<=count;i++) {
    const s=i===0?.225:i===count?path.length-.225:bay*i, width=high?.39:.43;
    block(path,stone,s,width+.055,.074,plinth-.02,.43,'#d6cbb5');
    const tiers=high?3:5,tier=(top-plinth+.015)/tiers;
    for(let k=0;k<tiers;k++)block(path,stone,s,width,plinth+k*tier,tier-.008,.43,granite[(i+k)%4]);
    block(path,stone,s,width+.045,top-.005,.044,.47,'#cfc4af');
    block(path,stone,s,width+.106,top+.039,.105,.51,'#ece2cf');
    block(path,stone,s,width+.069,top+.143,.033,.475,'#e7ddc6');
  }
}

function plasterWall(path, wall, mats) {
  const {stone,metal,paint}=mats, top=wall.height, n=Math.round(path.length/3.85), bay=path.length/n;
  const plaster=['#dfc888','#e5ce93','#e4ce91','#dfc98e','#e3ce90'];
  for(let i=0;i<n;i++){
    const s=(i+.5)*bay;
    block(path,paint,s,bay+.015,.06,.41,.339,'#686a63');
    block(path,mats.render,s,bay+.015,.46,top-.535,.316,plaster[i%5]);
    block(path,paint,s,bay+.018,top-.095,.11,.40,'#69665c');
    block(path,metal,s,bay+.018,top+.01,.032,.41,'#827c71');
    block(path,metal,s,bay+.018,top-.099,.021,.408,'#49483f');
    if(i%2===1){
      block(path,paint,s,.028,.47,top-.56,.33,'#ab9e7c',.009);
      const p=path.at(s,.185);
      mats.rods.tube(p,.09,p,top-.079,.064,'#8d887a');
      for(const y of [.60,1.35])block(path,metal,s,.08,y,.018,.076,'#676b61',.185);
    } else if(i%4===0) block(path,paint,s+.47,.164,1.13,.057,.008,'#c7a066',.164);
    // 压顶下方的滴水边与墙脚风化带。
    block(path,stone,s,bay+.008,.07,.045,.35,'#77786c');
  }
}

function sidewalkRail(path, rail, mats) {
  const green=rail.kind.startsWith('green'), arched=rail.kind!=='green-flat', y=.145;
  const steel=green?'#466052':'#c1c2bc', edge=green?'#607567':'#d5d4cc';
  const n=Math.max(1,Math.round(path.length/(green?1.99:1.86))), bay=path.length/n, h=rail.height;
  for(let i=0;i<=n;i++) {
    const s=Math.min(path.length-.043,Math.max(.043,i*bay)), point=path.at(s);
    block(path,mats.metal,s,.115,y,.027,.14,steel);
    block(path,mats.metal,s,.073,y+.027,h-.048,.074,steel);
    block(path,mats.metal,s,.091,y+h-.05,.033,.091,edge);
    if(arched) mats.caps.ball(point,y+h+.004,.088,edge);
  }
  for(let i=0;i<n;i++){
    const l=i*bay+.041, r=(i+1)*bay-.041, mid=(l+r)/2, span=r-l;
    block(path,mats.metal,mid,span,y+.105,.037,.053,steel);
    const upper=t=>y+h-(arched?.183:.066)+(arched?.143*4*t*(1-t):0);
    const pieces=arched?8:1;
    for(let j=0;j<pieces;j++){
      const a=j/pieces,b=(j+1)/pieces;
      mats.rods.tube(path.at(l+span*a),upper(a),path.at(l+span*b),upper(b),arched?.038:.033,edge);
    }
    for(let j=1;j<12;j++){
      const t=j/12, s=l+span*t;
      block(path,mats.metal,s,.016,y+.13,upper(t)-y-.136,.027,steel);
    }
    if(rail.curbPaint){
      block(path,mats.paint,mid,span+.09,.027,.115,.235,i%2?'#d9a638':'#514e47');
      block(path,mats.paint,mid,span+.09,.12,.023,.243,i%2?'#e6b650':'#78736a');
    }
  }
}

// 绿篱沿街面、顶冠及叶缘采用九街坊近照。沿街绿化槽留出行人通道。
function plantedEdge(path, wall, surfaces, sprigs, mats, obstacles) {
  const yellow=wall.kind==='yellow-render', side=wall.hedgeSide;
  if(!side)return;
  const y=yellow?.19:.12, width=yellow?.59:.49, offset=yellow?3.55:.48;
  const intervals=yellow?[[3,15],[19.4,33],[36.5,50],[54,65]]:[[.60,path.length-.60]];
  const color=yellow?'#b1b797':'#90997c';
  for(const [start,end] of intervals){
    const heightAt=s=>(yellow?.77:1.45)+Math.sin(s*.43)*.047+Math.cos(s*1.85)*.019;
    const spreadAt=s=>Math.sin(s*5.7)*.014;
    let step=0;
    for(let a=start;a<end-.02;a+=.69,step++){
      const b=Math.min(end,a+.69), base=offset*side, hA=heightAt(a),hB=heightAt(b);
      const v=(s,off,high)=>{const p=path.at(s,off);return [p[0],high,p[1]];};
      for(const k of [-1,1]){
        const d=base+width*.5*k, wa=spreadAt(a), wb=spreadAt(b);
        surfaces.quad(v(a,d,y),v(b,d,y),v(b,d+wb,hB),v(a,d+wa,hA),color,(b-a)/1.3,(hA-y)/.65,step*.23);
        // 单独散布伸出修剪面的小叶簇。顶面和侧面使用同一顶点，接缝不可见。
        const count=yellow?4:2;
        for(let j=0;j<count;j++){
          const t=(j+.5)/count, station=a+(b-a)*t, ph=station*28.4+j;
          const lift=heightAt(station)-.08+Math.sin(ph)*.074;
          const depth=d+k*(.018+.018*Math.sin(ph*.63));
          for(const above of [0,-.235]){
            const near=Math.max(start,station-.14),far=Math.min(end,station+.14);
            const lo=lift+above-.092,hi=lift+above+.112;
            sprigs.quad(v(near,depth,lo),v(far,depth,lo+.018),v(far,depth+.06*k,hi+.04*Math.sin(ph)),
              v(near,depth+.04*k,hi),'#dcdfc7');
          }
        }
      }
      surfaces.quad(v(a,base-width/2+spreadAt(a),hA),v(b,base-width/2+spreadAt(b),hB),
        v(b,base+width/2+spreadAt(b),hB),v(a,base+width/2+spreadAt(a),hA),color,(b-a)/1.3,width/.65,step*.31);
      if(yellow)block(path,mats.stone,(a+b)/2,b-a+.01,.125,.082,width+.19,'#aca898',base);
    }
    // 自由通行的口子不设碰撞；绿篱自身的占地逐段沿曲线登记。
    const parts=Math.ceil((end-start)/3.8), d=offset*side;
    for(let i=0;i<parts;i++){
      const a=start+(end-start)*i/parts,b=start+(end-start)*(i+1)/parts;
      obstacles.push({id:wall.id+'-hedge-'+start+'-'+i,height:Math.max(heightAt(a),heightAt(b)),
        footprint:[path.at(a,d-width/2),path.at(b,d-width/2),path.at(b,d+width/2),path.at(a,d+width/2)]});
    }
    for(const s of [start,end]) {
      const d=offset*side, h=yellow?.77:1.45;
      const a=path.at(s,d-width/2),b=path.at(s,d+width/2);
      surfaces.quad([a[0],y,a[1]],[b[0],y,b[1]],[b[0],h,b[1]],[a[0],h,a[1]],color,.51,1);
    }
  }
}

// 参照路缘机位中能辨认的树位和非机动车停放簇。月季、广告和临时摊位未作推定。
function kerbsideObjects(group, world, rails) {
  const paths=new Map(rails.map(r=>[r.id,chain(r.p)])), model=new GeometryBatch();
  const green=paths.get('jinqiao-green'), trees=[];
  if(green){
    for(const [s,h] of [[9.5,9.1],[17.3,9.6],[24.7,9.65],[32.1,9.35],[40.7,9.7],[49.4,9.2],[56.8,9.25]]){
      const [x,z]=green.at(s,1.08);
      if((world.districtGeometry?.canopy||[]).some(([cx,cz])=>Math.hypot(cx-x,cz-z)<5))continue;
      trees.push([x,z,h,3.6,s*.636]);
      world.landmarkObstacles.push({id:'jinqiao-pavement-tree-'+s,height:h,footprint:[
        [x-.13,z-.13],[x+.13,z-.13],[x+.13,z+.13],[x-.13,z+.13]]});
    }
  }
  if(trees.length)plantings(group,model,trees);
  const stations={
    'jinqiao-green':[8.1,11.1,18.7,19.8,22.1,33.6,38.2],
    'jinqiao-arch':[5.7,7.1,8.3,9.8,11.2,14.3,16.8,18.3,19.6,22.2,24.1,27.3],
    'jiujin-arch':[3.1,5.2,6.7,8.2,12.1,13.6,18.3,22.8,30.1,32.1,34.8],
    'jiujin-corner':[1.1,2.6,4.1],
    'jinyang-shop-bikes':[4.1,5.5,7.1,8.9]
  };
  const coats=['#446979','#aab1ac','#7c3031','#6b766b','#424747','#b1a8a5','#536994'];
  for(const [id,list] of Object.entries(stations)){
    const path=paths.get(id);if(!path)continue;
    const side=id==='jinyang-shop-bikes'?-1:1;
    for(const [i,s] of list.entries()){
      const p=path.at(s,side*(1.27+.17*Math.sin(s*6.68))), near=path.at(s-.01),far=path.at(s+.01);
      const tangent=Math.atan2(far[0]-near[0],far[1]-near[1]);
      const angle=tangent+side*(1.08+.27*Math.sin(s*4.42));
      (i%3===0?scooter:parkedBicycle)(model,p[0],p[1],angle,coats[(i+id.length)%coats.length]);
      const sin=Math.sin(angle),cos=Math.cos(angle);
      const corners=[[-.78,-.22],[.78,-.22],[.78,.22],[-.78,.22]].map(([d,w])=>[p[0]+sin*d+cos*w,p[1]+cos*d-sin*w]);
      world.landmarkObstacles.push({id:id+'-cycle-'+i,height:1.05,footprint:corners});
    }
  }
  const mesh=model.finish(group,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.68,side:THREE.DoubleSide}),
    '商场路缘树列、停放的自行车和电动车');
  if(mesh){mesh.castShadow=true;mesh.receiveShadow=true;}
}

function monitoringSign(path,group,world,mats) {
  const s=62.0, base=path.at(s,3.48);
  mats.rods.tube(base,.13,base,5.7,.19,'#aaa99d');
  const face=path.at(s,3.64), side=path.at(s+.5,3.64);
  const nx=-(side[1]-face[1]),nz=side[0]-face[0], rot=Math.atan2(nx,nz);
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=660;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#303735';ctx.fillRect(0,0,480,660);
  ctx.fillStyle='#e5b64c';ctx.fillRect(6,6,468,648);ctx.strokeStyle='#38372c';ctx.lineWidth=5;
  ctx.strokeRect(16,16,448,628);
  ctx.fillStyle='#272927';ctx.save();ctx.translate(235,115);ctx.rotate(.21);ctx.fillRect(-65,-22,109,39);ctx.fillRect(42,-17,27,28);
  ctx.restore();ctx.fillRect(211,75,10,29);ctx.fillRect(181,74,37,9);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 49px "Microsoft YaHei",sans-serif';
  for(const [i,t] of ['停车行为违法','请立即驶离','电子警察监管','（本路段）'].entries())ctx.fillText(t,240,245+i*90);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=12;
  const plate=new THREE.Mesh(new THREE.BoxGeometry(.51,.71,.027),new THREE.MeshStandardMaterial({color:'#6f7470',metalness:.46,roughness:.57}));
  plate.rotation.y=rot;plate.position.set(face[0],2.62,face[1]);group.add(plate);
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(.51,.71),new THREE.MeshLambertMaterial({map:tex}));
  sheet.rotation.y=rot;sheet.position.copy(plate.position);sheet.translateZ(.015);group.add(sheet);
  for(const height of [2.40,2.84])mats.rods.tube(base,height,base,height+.035,.216,'#a8aca8');
  world.landmarkObstacles.push({id:'785-yellow-pole',height:5.7,footprint:[
    [base[0]-.10,base[1]-.10],[base[0]+.10,base[1]-.10],[base[0]+.10,base[1]+.10],[base[0]-.10,base[1]+.10]]});
}

export function addFieldBarriers(scene, world, survey) {
  const walls=(survey.walls||[]).filter(w=>w.construction==='street-observed'), rails=survey.curbRails||[];
  if(!walls.length&&!rails.length)return;
  const group=new THREE.Group();group.name='九街坊与张杨路 · 现场围墙和人行护栏';scene.add(group);
  const grain=texture('jiufang-survey/ashlar-color.webp',true);
  const normal=texture('jiufang-survey/ashlar-normal.webp');
  const stone=new THREE.MeshStandardMaterial({map:grain,normalMap:normal,normalScale:new THREE.Vector2(.16,.16),roughness:.84});
  const steel=new THREE.MeshStandardMaterial({roughness:.44,metalness:.42});
  const paint=new THREE.MeshStandardMaterial({roughness:.83});
  const mats={
    stone:batch(cube,stone,'花岗岩柱身、压顶、石脚'),
    metal:batch(cube,steel,'恢复的黑铁直栏、钢框与金属压顶'),
    rods:batch(pipe,steel,'弧形护栏横档与金属圆管'),
    caps:batch(cap,steel,'拱形护栏的圆头'),
    render:batch(cube,new THREE.MeshStandardMaterial({map:texture('jiufang-survey/render-color.webp',true),
      normalMap:texture('jiufang-survey/render-normal.webp'),normalScale:new THREE.Vector2(.18,.18),roughness:.89}),'785弄颗粒抹灰墙面'),
    paint:batch(cube,paint,'785弄黄色抹面、灰色勒脚与路缘漆')
  };
  const foliage=new GeometryBatch(), sprigs=new GeometryBatch();
  for(const w of walls) {
    const path=chain(w.p);
    if(w.kind==='yellow-render'){plasterWall(path,w,mats);monitoringSign(path,group,world,mats);}
    else stoneGrille(path,w,mats);
    plantedEdge(path,w,foliage,sprigs,mats,world.landmarkObstacles);
  }
  for(const rail of rails)sidewalkRail(chain(rail.p),rail,mats);
  for(const w of [...walls,...rails])world.landmarkObstacles.push(...barrierFootprints(w));
  kerbsideObjects(group,world,rails);
  for(const m of Object.values(mats))m.finish(group);
  const leaf=new THREE.MeshStandardMaterial({map:texture('jiufang-retail/hedge-leaf.webp',true),side:THREE.DoubleSide,vertexColors:true,roughness:.88});
  const hedge=foliage.finish(group,leaf,'九街坊外侧绿篱与沿金杨路分段绿化槽');
  if(hedge){hedge.castShadow=true;hedge.receiveShadow=true;}
  const smallLeaves=new THREE.MeshLambertMaterial({map:texture('jiufang-survey/hedge-sprig.webp',true),
    side:THREE.DoubleSide,vertexColors:true,alphaTest:.5});
  const tips=sprigs.finish(group,smallLeaves,'沿围墙伸出修剪面的实拍小叶片');
  if(tips)tips.receiveShadow=true;
  return group;
}
