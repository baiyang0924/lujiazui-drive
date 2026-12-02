import * as T from '../../vendor/three.module.js';
import {GeometryBatch,box,beam,ring,skin,drum,polygon} from './geometry.js';

const stone=['#bfae95','#d9cdb8','#d0bd9e','#c7bca6','#dbc9aa','#b9ac9e'];
const concrete=['#c8c6b9','#bfc3bd','#c9bfae','#c0b8a4','#afbac1'];
const glass=['#91acb8','#91a7ad','#7f9da4','#a4b7ba','#99a6b3'];

function center(points){
  const bounds=points.reduce((r,[x,z])=>[Math.min(r[0],x),Math.max(r[1],x),Math.min(r[2],z),Math.max(r[3],z)],[Infinity,-Infinity,Infinity,-Infinity]);
  return [(bounds[0]+bounds[1])/2,(bounds[2]+bounds[3])/2];
}
function facadeSkin(batch,ring,y0,y1,color){
  for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i],[xx,zz]=ring[(i+1)%ring.length],w=Math.hypot(x-xx,z-zz);
    batch.quad([x,y0,z],[xx,y0,zz],[xx,y1,zz],[x,y1,z],color,w/27,(y1-y0)/16);
  }
}
function facadePattern(heritage){
  const c=document.createElement('canvas');c.width=648;c.height=384;
  const g=c.getContext('2d');g.fillStyle=heritage?'#d5c6ae':'#acb5b3';g.fillRect(0,0,648,384);
  for(let row=0;row<4;row++){
    const base=row*96;
    for(let col=0;col<9;col++){
      const x=col*72;
      if(heritage){
        g.fillStyle='#b5a690';g.fillRect(x+9,base+13,52,68);g.fillStyle='#e0d4bd';g.fillRect(x+11,base+14,48,64);
        g.fillStyle='#888c88';g.fillRect(x+15,base+19,39,56);
        g.fillStyle='#4c5655';g.fillRect(x+18,base+21,33,49);
        g.fillStyle='#9a9c8c';g.fillRect(x+33,base+21,2.6,50);g.fillRect(x+17,base+35,35,3);
        g.fillStyle='#e9dec6';g.fillRect(x+7,base+77,55,4);g.fillRect(x+8,base+10,54,4);
      }else{
        const brightness=(col*5+row*3)%17;
        g.fillStyle='rgb('+(129+brightness)+','+(152+brightness)+','+(162+brightness)+')';g.fillRect(x+2,base+2,68,78);
        g.fillStyle='#abb5ae';g.fillRect(x+1,base+83,70,7);g.fillStyle='#7e9298';g.fillRect(x+1,base+92,71,2);
      }
    }
    if(heritage){g.fillStyle='#b4aa98';g.fillRect(0,base+86,648,3);g.fillStyle='#e9decc';g.fillRect(0,base+88,648,4);}
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;return tex;
}
function putPhoto(scene,name,points,bottom,top){
  const b=new GeometryBatch(),[a,c]=points;
  // 左点为从浦东向西看去的画面左缘（南端）。保留各个楼座自己的临江朝向。
  b.quad([a[0]+1.15,bottom,a[1]],[c[0]+1.15,bottom,c[1]],[c[0]+1.15,top,c[1]],[a[0]+1.15,top,a[1]],'#ffffff');
  const map=new T.TextureLoader().load(new URL('../../data/river-photos/'+name+'.webp',import.meta.url).href);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  b.finish(scene,new T.MeshBasicMaterial({map,side:T.DoubleSide}),'外滩实拍临江立面');
}
function clockFaces(scene,x,z,y){
  const cv=document.createElement('canvas');cv.width=cv.height=192;
  const c=cv.getContext('2d');c.translate(96,96);
  c.fillStyle='#775e44';c.beginPath();c.arc(0,0,95,0,Math.PI*2);c.fill();c.fillStyle='#f4edce';c.beginPath();c.arc(0,0,83,0,Math.PI*2);c.fill();
  c.strokeStyle='#40433d';c.lineWidth=5;for(let i=0;i<12;i++){c.beginPath();c.moveTo(0,-80);c.lineTo(0,-63);c.stroke();c.rotate(Math.PI/6);}
  c.lineWidth=9;c.beginPath();c.moveTo(-32,-27);c.lineTo(0,0);c.lineTo(47,-37);c.stroke();
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const m=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false});
  for(let i=0;i<4;i++){const a=i*Math.PI/2,face=new T.Mesh(new T.PlaneGeometry(6.2,6.2),m);face.position.set(x+5.05*Math.sin(a),y,z+5.05*Math.cos(a));face.rotation.y=a;scene.add(face);}
}
function specialRoof(scene,detail,b,height){
  const [x,z]=center(b.footprint);
  if(b.id==='r2380996'){
    const cx=-1195,cz=279;
    putPhoto(scene,'hsbc',[[-1167.60,319.41],[-1177.94,237.25]],.3,27);
    detail.origin(cx,cz);drum(detail,height,height+4,15,15,'#b6a68f',16);
    drum(detail,height+4,height+11,13.8,12.4,'#b5ada0',16);
    for(let i=0;i<14;i++){const a=i*2*Math.PI/14;beam(detail,[Math.cos(a)*13.1,height+4,Math.sin(a)*13.1],[Math.cos(a)*13.1,height+11,Math.sin(a)*13.1],.61,'#d5cabc',6);}
    for(let s=0;s<10;s++){const a=s/10*Math.PI*.49,aa=(s+1)/10*Math.PI*.49;skin(detail,ring(32,12.7*Math.cos(a),height+11+13.4*Math.sin(a)),ring(32,12.7*Math.cos(aa),height+11+13.4*Math.sin(aa)),'#99a299');}
    drum(detail,height+24,height+27.4,2.1,.54,'#b7aa93',8);drum(detail,height+27.4,height+32,.36,.09,'#68685c',8);
  }else if(b.id==='w178407318'){
    const cx=-1193,cz=207;
    putPhoto(scene,'customs',[[-1182.17,225.03],[-1186.33,189.05]],.4,37);
    detail.origin(cx,cz);box(detail,0,height,0,14.6,11,14.6,'#bdae98');
    for(let i=-1;i<=1;i++){box(detail,7.36,height+1.3,i*3.4,.12,8,1.7,'#646862');box(detail,i*3.4,height+1.3,7.35,1.7,8,.12,'#656660');}
    box(detail,0,height+10.5,0,15.6,1.65,15.6,'#d5c7a9');box(detail,0,height+12,0,12.5,5.5,12.5,'#c8b593');
    box(detail,0,height+17.5,0,9.9,12,9.9,'#cdbb9c');clockFaces(scene,cx,cz,height+23.7);
    box(detail,0,height+29,0,11.1,1.3,11.1,'#b59e79');drum(detail,height+30.3,height+34.5,5.8,3.2,'#a89175',8);
    drum(detail,height+34.5,height+38.6,3.4,1,'#8a7c62',8);drum(detail,height+38.6,height+42,.4,.12,'#665b4e',8);
  }else if(b.id==='r2376366'){
    const cx=-1227,cz=-68;
    putPhoto(scene,'peace',[[-1206.99,-59.22],[-1207.35,-78.90]],.4,39);
    detail.origin(cx,cz,Math.PI*.25);box(detail,0,height,0,24,13.2,24,'#c7b398');box(detail,0,height+12.6,0,25.4,2.1,25.4,'#d3bfa3');
    skin(detail,ring(4,17.5,height+14.4,Math.PI/4),ring(4,1.65,73,Math.PI/4),'#55726b');
    drum(detail,73,77,2,0.25,'#889187',4);
  }else if(b.id==='w10726438'){
    // 外滩中心辨识度来自塔冠向外展开的花瓣。主体最高点含塔冠。
    detail.origin(x,z,.22);for(let i=0;i<12;i++){const a=i*Math.PI/6;const low=[12*Math.cos(a),height,12*Math.sin(a)],high=[23*Math.cos(a),198.9,23*Math.sin(a)];beam(detail,low,high,.85,'#bec5b3',6,.58);const aa=a+.17;detail.triangle(low,high,[20*Math.cos(aa),197.1,20*Math.sin(aa)],'#c2c7b7');}
  }
  detail.origin(0,0);
}
function bridgeAndMemorial(batch,marks){
  const bridge=marks.find(m=>m.id==='815631996').points;
  const a=[(bridge[0][0]+bridge[3][0])/2,(bridge[0][1]+bridge[3][1])/2],b=[(bridge[4][0]+bridge[5][0])/2,(bridge[4][1]+bridge[5][1])/2];
  const angle=Math.atan2(b[0]-a[0],b[1]-a[1]),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  batch.origin((a[0]+b[0])/2,(a[1]+b[1])/2,angle);box(batch,0,3.5,0,18,1.5,length,'#7e8680');
  for(const side of [-1,1]){const x=side*8.5;for(let i=0;i<12;i++){const z=-length/2+length*i/12,zz=z+length/12;const top=j=>7+8*Math.sin(Math.PI*(j%6)/6);
    beam(batch,[x,top(i),z],[x,top(i+1),zz],.40,'#808882');beam(batch,[x,4.95,z],[x,top(i+1),zz],.25,'#93998f');beam(batch,[x,top(i),z],[x,4.95,zz],.25,'#91988e');}}
  const monument=marks.find(m=>m.id==='47007059'),[mx,mz]=center(monument.points);
  batch.origin(mx,mz);drum(batch,0,2.6,13,12,'#c4c2b5',28);
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3;const r1=9,r2=2.4;
    const base=ring(3,3.8,2.6,a).map(p=>[p[0]+Math.cos(a)*r1,p[1],p[2]+Math.sin(a)*r1]);
    const middle=ring(3,2.75,19,a).map(p=>[p[0]+Math.cos(a)*r2,p[1],p[2]+Math.sin(a)*r2]);
    const peak=ring(3,.15,30,a).map(p=>[p[0]+Math.cos(a)*r2,p[1],p[2]+Math.sin(a)*r2]);skin(batch,base,middle,'#cfccbc');skin(batch,middle,peak,'#d5d2c3');}
  batch.origin(0,0);
}
export function buildBund(scene,data){
  const covered=new T.Group();covered.name='实拍画幅覆盖的外滩建筑';scene.add(covered);
  const groups=[scene,covered].map(parent=>({parent,solid:new GeometryBatch(),historical:new GeometryBatch(),modern:new GeometryBatch()}));
  for(const b of data.buildings){
    const [x,z]=center(b.footprint),base=b.minHeight||0;
    const direction=(z-432)/(x+537);
    const index=x< -905&&direction>-.91&&direction<1.36?1:0;
    const {solid,historical,modern,parent}=groups[index];
    const heritage=x< -1120&&x> -1450&&z>-530&&z<720&&b.height<90;
    const uniqueHeights={r2380996:27,w178407318:37.2,r2376366:39,w10726438:176};
    const height=uniqueHeights[b.id]??b.height;
    const palette=heritage?stone:b.height>45?glass:concrete;
    const color=palette[Math.abs(Math.round(x+z))%palette.length],batch=heritage?historical:modern;
    facadeSkin(batch,b.footprint,base,height,color);for(const hole of b.holes)facadeSkin(batch,hole,base,height,color);
    polygon(solid,b.footprint,b.holes,height,heritage?'#aba18f':'#b3b6b2');
    if(Object.hasOwn(uniqueHeights,b.id))specialRoof(parent,solid,b,height);
  }
  bridgeAndMemorial(groups[0].solid,data.marks);
  const options={side:T.DoubleSide,vertexColors:true};
  const stoneMat=new T.MeshLambertMaterial({...options,map:facadePattern(true)});
  const glassMat=new T.MeshLambertMaterial({...options,map:facadePattern(false)});
  for(const {parent,solid,historical,modern} of groups){
    solid.finish(parent,new T.MeshLambertMaterial(options),'外滩地标、塔冠和屋顶');
    historical.finish(parent,stoneMat,'外滩历史建筑街廓');
    modern.finish(parent,glassMat,'浦西与北外滩远景建筑');
  }
}
