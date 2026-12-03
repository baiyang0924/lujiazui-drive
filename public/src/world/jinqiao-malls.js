import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon,beam} from './geometry.js';
import {addClockCourt} from './jinqiao-clock-court.js';
import {addMallRoofs} from './jinqiao-mall-roofs.js';
import {lifeHubBuildings,jiujinId,jiujinTowerId,officeId,courtPhoto,stonePhoto} from './jinqiao-mall-sites.js';
export {prepareJinqiaoMalls,jinqiaoMallViewpoints,jinqiaoMallRetiredIds} from './jinqiao-mall-sites.js';

const white='#ffffff', base=new URL('../../data/jinqiao-malls/',import.meta.url);
const fabric='#e7e4da', metal='#656666', bronze='#393b39', green='#88944c';
const photoSources=[
  ['w275404655','金桥七座 · 方钟、广告和展示面',courtPhoto],
  ['w275404651','金桥二座 · 金桥路展窗','https://kartaview.org/details/1298855/2040/track-info'],
  ['w275404653','金桥三座 · 金桥路窗墙','https://kartaview.org/details/1298871/2120/track-info'],
  ['w275404651','金桥二座一侧 · 自行车广告与露台',courtPhoto],
  [officeId,'金桥六座 · 实拍横带办公塔楼','https://kartaview.org/details/1298855/2040/track-info'],
  [jiujinTowerId,'久金广场 · 高层分格窗和楼冠',stonePhoto]
];

function batchSet(){
  const batches=new Map();
  function get(key){
    if(!batches.has(key))batches.set(key,new GeometryBatch());
    return batches.get(key);
  }
  return {get,finish(parent){
    const loader=new THREE.TextureLoader();
    for(const [key,batch] of batches){
      const opts={vertexColors:true,side:THREE.DoubleSide,roughness:.76,metalness:.02};
      if(key==='metal'){opts.roughness=.39;opts.metalness=.36;}
      else if(key==='glass'){opts.roughness=.21;opts.metalness=.34;}
      else if(key==='clear'){opts.roughness=.14;opts.metalness=.24;opts.transparent=true;opts.opacity=.27;opts.depthWrite=false;}
      else if(key!=='solid'){
        const map=loader.load(new URL(key+'.webp',base).href);
        map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
        map.wrapS=map.wrapT=key.startsWith('court-')?THREE.MirroredRepeatWrapping:THREE.RepeatWrapping;
        opts.map=map;
        if(key==='roof-atlas'){opts.alphaTest=.38;opts.roughness=.93;}
        if(key==='court-floor-photo'){opts.transparent=true;opts.depthWrite=false;opts.roughness=.93;}
        if(/^(clock-|court-(shop|white|bay|cycling|coat))/.test(key)){
          opts.emissive=new THREE.Color('#aaaca1');opts.emissiveMap=map;opts.emissiveIntensity=.28;
        }
        if(key.endsWith('-sign')){opts.alphaTest=.25;opts.roughness=.49;}
        if(key==='clock-led'){opts.emissive=new THREE.Color('#777777');opts.emissiveMap=map;opts.emissiveIntensity=.30;}
      }
      const mesh=batch.finish(parent,new THREE.MeshStandardMaterial(opts),'金桥商业街 · '+key);
      mesh.castShadow=key!=='clear'&&!key.startsWith('court-');mesh.receiveShadow=true;
    }
  }};
}

function signedArea(ring){
  return ring.reduce((sum,[x,z],i)=>{const [u,v]=ring[(i+1)%ring.length];return sum+x*v-u*z;},0);
}

// Each façade is constructed in metres, from viewer's left to right, positive depth towards the street.
function frame(ring,i){
  let a=ring[i],b=ring[(i+1)%ring.length];
  if(signedArea(ring)>0)[a,b]=[b,a];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  return {len,p:(u,y,d=0)=>[a[0]+dx*u-dz*d,y,a[1]+dz*u+dx*d]};
}
function face(batch,f,l,r,b,t,d,color=white,repeatX=1,repeatY=1){
  batch.quad(f.p(l,b,d),f.p(r,b,d),f.p(r,t,d),f.p(l,t,d),color,repeatX,repeatY);
}
function strip(batch,f,l,r,b,t,back,front,color){
  face(batch,f,l,r,b,t,front,color);
  batch.quad(f.p(l,t,front),f.p(r,t,front),f.p(r,t,back),f.p(l,t,back),color);
  batch.quad(f.p(l,b,back),f.p(r,b,back),f.p(r,b,front),f.p(l,b,front),color);
  batch.quad(f.p(l,b,back),f.p(l,b,front),f.p(l,t,front),f.p(l,t,back),color);
  batch.quad(f.p(r,b,front),f.p(r,b,back),f.p(r,t,back),f.p(r,t,front),color);
}
function tileGround(g,key,ring,height,size){
  const points=ring.map(([x,z])=>new THREE.Vector2(x,z));
  const tris=THREE.ShapeUtils.triangulateShape(points,[]);
  const [x0,z0]=ring[0],dx=ring[1][0]-x0,dz=ring[1][1]-z0,len=Math.hypot(dx,dz);
  for(const [a,b,c] of tris)for(const i of [a,c,b]){
    const [x,z]=ring[i],ux=x-x0,uz=z-z0;
    g.get(key).vertex([x,height,z],white,(ux*dx+uz*dz)/(size*len),(ux*-dz+uz*dx)/(size*len));
  }
}
function finishRoof(g,ring,y){
  polygon(g.get('solid'),ring,[],y,'#918f84');
  for(let i=0;i<ring.length;i++){
    const f=frame(ring,i);
    strip(g.get('metal'),f,0,f.len,y-.09,y+.19,-.10,.13,'#93918b');
  }
}
function glazedShop(g,f,l,r,top,seed){
  const width=r-l;
  if(width<1)return;
  const solid=g.get('solid'),sash=g.get('metal');
  const tint=['#395054','#455855','#38474a','#4e5c5c'][seed%4];
  const depth=2.15+.22*(seed%4);
  const rear=-depth,inner=g.get('solid'),glazing=g.get('clear');
  // The ground-floor window looks through real returns, ceiling lights and a recessed display.
  // Merchandising behind a pane without a dated licensed image is a neutral display.
  face(inner,f,l,r,.20,top,rear,['#948473','#af9c7f','#8e9287','#aa9989'][seed%4]);
  const room={floor:'#ada295',ceiling:'#b1aa9d',reveal:'#938d81'};
  inner.quad(f.p(l,.21,rear),f.p(r,.21,rear),f.p(r,.21,.01),f.p(l,.21,.01),room.floor);
  inner.quad(f.p(l,top,.01),f.p(r,top,.01),f.p(r,top,rear),f.p(l,top,rear),room.ceiling);
  for(const edge of [l,r])inner.quad(f.p(edge,.20,rear),f.p(edge,.20,.04),f.p(edge,top,.04),f.p(edge,top,rear),room.reveal);
  for(let u=l+.72;u<r-.18;u+=1.38){
    const light=Math.min(r-.15,u+.51);
    inner.quad(f.p(u,top-.021,-.31),f.p(light,top-.021,-.31),f.p(light,top-.021,-.56),f.p(u,top-.021,-.56),'#fff1c8');
  }
  for(let k=0;k<2;k++){
    const a=l+width*(.095+.48*k),b=a+width*.31;
    strip(inner,f,a,b,.28,.40,rear,rear+.56,'#73654e');
    strip(inner,f,a,b,.40,1.09,rear+.1,rear+.48,['#9c8669','#7d847a','#a7957b'][(seed+k)%3]);
    strip(inner,f,a-.04,b+.04,1.09,1.17,rear,rear+.57,'#c4b59a');
    if((seed+k)%2===0){
      const u=(a+b)/2;
      strip(inner,f,u-width*.046,u+width*.046,1.17,1.81,rear+.19,rear+.35,'#c2b4a3');
    }
  }
  glazing.quad(f.p(l,.23,.06),f.p(r,.23,.06),f.p(r,top,.06),f.p(l,top,.06),tint);
  strip(solid,f,l,r,.03,.26,-.08,.40,'#827e73');
  const count=Math.max(1,Math.round(width/1.65));
  for(let j=0;j<=count;j++){
    const x=l+j*width/count;
    strip(sash,f,x-.036,x+.036,.21,top,-.10,.12,bronze);
  }
  strip(sash,f,l,r,top*.68,top*.68+.07,-.1,.1,metal);
  // Through the front glass, small additional panes catch light at a slightly different angle.
  const middle=(l+r)/2;
  g.get('clear').quad(f.p(l,.32,.09),f.p(middle,.32,.092),f.p(middle,top-.08,.09),f.p(l,top-.08,.09),'#96c4c7');
  const panes=Math.floor(count/2);
  if(panes>0){
    const x=l+width*panes/count;
    beam(sash,f.p(x+.14,.87,.19),f.p(x+.14,1.48,.19),.019,'#cbccc4',8);
    beam(sash,f.p(x-.14,.87,.19),f.p(x-.14,1.48,.19),.019,'#cbccc4',8);
  }
}
function curtainBay(g,f,l,r,y0,y1,seed){
  const trim=g.get('metal');
  face(g.get('glass'),f,l,r,y0,y1,.185,['#465851','#455963','#5a6660'][seed%3]);
  const n=Math.max(1,Math.round((r-l)/1.45));
  for(let j=0;j<=n;j++){
    const x=l+(r-l)*j/n;
    strip(trim,f,x-.045,x+.045,y0,y1,.04,.22,bronze);
  }
  for(let y=y0+2.05;y<y1-.1;y+=2.05)strip(trim,f,l,r,y,y+.085,.04,.22,metal);
}
function curb(g,f,l,r,y,depth,color='#9b9a91'){
  strip(g.get('solid'),f,l,r,y,y+.16,0,depth,color);
}
function displayFrame(g,f,l,r,y0,y1,key,d=.28){
  const border=g.get('metal');
  strip(border,f,l-.1,r+.1,y0-.1,y1+.1,d-.10,d,'#474a45');
  face(g.get(key),f,l,r,y0,y1,d+.012);
}

function podiumFace(g,f,h,number,index){
  const solid=g.get('solid'),len=f.len;
  const shell=number===12?'#bfb5a5':number===5?'#fff5e6':number===6?'#9b9f9e':'#efece3';
  const low=Math.min(h-.85,4.1);
  face(g.get('light-cladding'),f,0,len,low-.16,h,-.25,shell,len/6.4,h/6.4);
  strip(solid,f,0,len,h-.36,h,-.23,.18,'#d5d1c7');
  if(len<4){face(solid,f,0,len,.02,low,-.25,shell);return;}
  const count=Math.max(1,Math.round(len/(number>=9?7.8:8.4)));
  const photographed=(number===2&&index===1)||(number===3&&index===3);
  const longInner=number===3&&index===5;
  for(let i=0;i<count;i++){
    const l=len*i/count,r=len*(i+1)/count,w=r-l;
    if(w<2)continue;
    strip(solid,f,l,l+.44,.05,low,-.26,.13,shell);
    strip(solid,f,r-.44,r,.05,low,-.26,.13,shell);
    glazedShop(g,f,l+.43,r-.43,low-.14,index+i);
    strip(solid,f,l,r,low+.12,low+.55,-.22,.43,number>=9?'#877968':'#bdbab2');
    if(h<8){
      curtainBay(g,f,l+.5,r-.5,low+.66,h-.53,index);
      continue;
    }
    if(photographed){
      // Correct independent photographs face the elevated road, never the interior pedestrian court.
      displayFrame(g,f,l+.32,r-.32,low+.58,h-.62,'lifehub-'+number+'-street',.09);
      continue;
    }
    if(longInner){
      continue;
    }else{
      const rim=number===2?'#758c98':number===5?'#eee8d6':number===7?'#aeb297':number===1?'#999c99':'#c7c1b5';
      strip(solid,f,l+.48,r-.48,low+1.03,h-.85,-.22,.06,rim);
      curtainBay(g,f,l+.86,r-.86,low+1.43,h-1.35,i);
    }
    strip(solid,f,l-.02,l+.29,.1,h-.38,-.22,.40,'#e6e0d2');
  }
  if(longInner)coloredCourt(g,f,h);
  curb(g,f,0,len,.14,.64);
}

function coloredCourt(g,f,h){
  // Pink, orange and lime are large continuous bays. Each has a recessed two-level shop gallery.
  const s=g.get('solid'),m=g.get('metal');
  for(const [start,end,color] of [[0,.34,'#b64979'],[.34,.63,'#ed9857'],[.63,1,'#afc652']]){
    const l=f.len*start,r=f.len*end,w=r-l;
    strip(s,f,l+.06,r-.06,4.43,h-.18,-.18,.12,color);
    const bays=start===0?2:1;
    for(let i=0;i<bays;i++){
      const a=l+w*(i+.11)/bays,b=l+w*(i+.89)/bays;
      strip(s,f,a-.37,b+.37,5.05,h-1.52,.13,.65,'#d9d9cb');
      curtainBay(g,f,a,b,5.37,h-1.85,i);
      // Inner glazing is recessed behind the surround while the balcony projects into the court.
      face(g.get('glass'),f,a,b,5.37,h-1.85,.67,i%2?'#658284':'#657e7e');
      for(let x=a;x<b;x+=1.47)strip(m,f,x,x+.055,5.37,h-1.85,.65,.72,'#384647');
      for(let y=6.65;y<h-3.1;y+=3.9)strip(s,f,a,b,y,y+.72,.67,1.08,color);
      strip(s,f,a-.45,b+.45,4.46,4.73,.20,1.71,'#e9e6dd');
      face(g.get('clear'),f,a-.2,b+.2,4.76,5.73,1.53,'#9fbaba');
      beam(m,f.p(a-.25,5.76,1.56),f.p(b+.25,5.76,1.56),.036,'#c5c9c1',6);
      for(let x=a;x<b;x+=1.58)beam(m,f.p(x,4.75,1.54),f.p(x,5.78,1.54),.031,metal,5);
    }
  }

}

function glassBridge(g,ring){
  const solid=g.get('solid'),sash=g.get('metal');
  polygon(solid,ring,[],5.1,'#8c8984');polygon(solid,ring,[],5.57,'#b8b7a9');
  for(let i=0;i<ring.length;i++){
    const f=frame(ring,i);
    strip(solid,f,0,f.len,5.05,5.59,-.06,.07,'#b2b0a5');
    face(g.get('clear'),f,0,f.len,5.6,6.68,.04,'#93bac0');
    beam(sash,f.p(0,6.7,.07),f.p(f.len,6.7,.07),.044,'#d4d3c9',8);
    for(let u=.3;u<f.len;u+=1.54)beam(sash,f.p(u,5.6,.075),f.p(u,6.7,.075),.029,bronze,5);
  }
}

function jiujinEntrance(g,f,h){
  const solid=g.get('solid'),metalBatch=g.get('metal'),l=0,r=f.len,mid=(l+r)/2;
  face(g.get('ashlar'),f,l,r,4.06,h+.20,-.2,white,r/6.4,h/6.4);
  const width=Math.min(18.5,r*.69),a=mid-width/2,b=mid+width/2;
  // Two paired stone standards outline the black screen. The canopy returns have open glazed tops.
  for(const x of [a-1.07,a+.10,b-.10,b+1.07]){
    strip(solid,f,x-.36,x+.36,.13,h+1.92,-.2,.53,'#cfc3b0');
    strip(solid,f,x-.25,x+.25,h+1.74,h+2.1,.20,.58,'#d5c5b6');
    strip(metalBatch,f,x-.05,x+.05,5.20,h+1.75,.56,.61,'#c6a4a3');
  }
  for(const [i,u,v] of [[0,l+.25,a-.70],[1,a+.48,mid-2.1],[2,mid-1.95,mid+1.95],[3,mid+2.1,b-.48],[4,b+.70,r-.25]]){
    glazedShop(g,f,u,v,4.1,i);
    if(i===2){
      strip(solid,f,u-.10,v+.10,.16,.28,.09,1.12,'#9a6350');
      strip(metalBatch,f,u,v,3.72,4.24,.18,.36,'#63544b');
    }
  }
  strip(metalBatch,f,a+.4,b-.4,8.18,16.0,-.19,.45,'#494744');
  strip(solid,f,a+.63,b-.63,8.36,15.77,.42,.49,'#202322');
  for(let u=a+1.7;u<b-.9;u+=2.12)face(metalBatch,f,u,u+.023,8.37,15.76,.50,'#555654');
  curtainBay(g,f,a+.5,b-.5,5.12,7.98,1);
  for(const x of [mid-width*.27,mid+width*.24]){
    strip(solid,f,x-.53,x+.53,4.9,8.16,-.18,.57,'#cec3b3');
  }
  // Individual free-standing glyphs have transparent cutouts; dark tie bars remain visible behind them.
  face(g.get('jiujin-sign'),f,a+2.03,b-1.41,5.15,8.0,.68);
  face(g.get('pizza-sign'),f,a+.45,a+3.35,7.05,7.86,.64);
  face(g.get('starbucks-sign'),f,b-3.66,b-.38,3.22,3.90,.46);
  const roofL=l+.10,roofR=r-.10,front=2.42;
  strip(metalBatch,f,roofL,roofR,4.68,4.87,front-.22,front,'#42423e');
  for(let u=roofL;u<roofR-.01;u+=1.26){
    const end=Math.min(u+1.26,roofR);
    g.get('clear').quad(f.p(u,4.92,.20),f.p(end,4.92,.20),f.p(end,4.77,front),f.p(u,4.77,front),'#95b4ac');
    beam(metalBatch,f.p(u,4.95,.16),f.p(u,4.73,front),.039,bronze,6);
    if(Math.round((u-roofL)/1.26)%2===0)beam(metalBatch,f.p(u,6.12,.24),f.p(u,4.87,front-.09),.025,bronze,6);
  }
  curb(g,f,l,r,.10,1.93);
}

function jiujinPodium(g,b){
  const ring=b.footprint,h=b.height;
  for(let i=0;i<ring.length;i++){
    const f=frame(ring,i);
    if(i===2){jiujinEntrance(g,f,h);continue;}
    const solid=g.get('solid'),len=f.len,n=Math.max(1,Math.round(len/7.7));
    face(g.get('ashlar'),f,0,len,4.22,h,-.24,white,len/6.4,h/6.4);
    for(let k=0;k<n;k++){
      const l=len*k/n,r=len*(k+1)/n;
      if(r-l<3)continue;
      strip(solid,f,l,l+.52,.12,4.40,-.21,.22,'#c6bba7');
      strip(solid,f,r-.52,r,.12,4.40,-.21,.22,'#c6bba7');
      glazedShop(g,f,l+.50,r-.50,4.28,k+i);
      curtainBay(g,f,l+.68,r-.68,4.68,h-1.7,k);
      const stone=k%3===0?'#ccbfab':'#d6c9b5';
      strip(solid,f,l+.03,l+.41,0,h+.47,-.22,.35,stone);
      strip(solid,f,l,r,h-.64,h+.06,-.23,.22,'#c2b6a6');
    }
  }
  finishRoof(g,ring,h);
}

function stoneTower(g,b){
  const ring=b.footprint,bottom=b.minHeight,height=b.height;
  const solid=g.get('solid');
  for(let i=0;i<ring.length;i++){
    const f=frame(ring,i),len=f.len,n=Math.max(1,Math.round(len/5.35)),floor=(height-bottom)/6;
    face(g.get('ashlar'),f,0,len,bottom,height,-.24,'#efe7de',len/6.4,(height-bottom)/6.4);
    for(let j=0;j<n;j++){
      const l=j*len/n,r=(j+1)*len/n;
      for(let k=0;k<6;k++){
        face(g.get(k===5?'jiujin-upper':'jiujin-window'),f,l+.15,r-.12,bottom+floor*k,bottom+floor*(k+1),.015);
        strip(solid,f,l+.06,l+.31,bottom+floor*k,bottom+floor*(k+1),-.10,.15,'#b2a99e');
        strip(solid,f,l+.01,r-.02,bottom+floor*(k+1)-.09,bottom+floor*(k+1),.01,.12,'#b6afa4');
      }
      strip(solid,f,l-.04,l+.25,height-.18,height+.51,-.14,.25,'#b5a99c');
      // The projecting central crown is visible above the front, with graduated fins and arched windows.
      const peak=i===1?Math.max(0,4.65-Math.abs(j+.5-n/2)*1.02):i===0?.59:0;
      if(peak>.65){
        face(g.get('ashlar'),f,l,r,height,height+peak,.06,'#d7cec3',(r-l)/6.4,peak/6.4);
        if(peak>1.6)face(g.get('jiujin-crown'),f,l+.65,r-.56,height+.21,height+peak-.46,.09);
        strip(solid,f,l+.06,l+.46,height-.04,height+peak+.32,.05,.34,'#bcb1a3');
        strip(solid,f,l,r,height+peak-.19,height+peak,-.25,.22,'#c1b8ab');
      }
    }
  }
  finishRoof(g,ring,height);
}

function office(g,b){
  const ring=b.footprint;
  for(let i=0;i<ring.length;i++){
    const f=frame(ring,i);
    face(g.get('glass'),f,0,f.len,b.minHeight,b.height,-.10,'#454e4e');
    for(let y=b.minHeight;y<b.height-.20;y+=3.39){
      face(g.get('lifehub-6-band'),f,0,f.len,y,Math.min(y+3.39,b.height),.015,white,f.len/18,1);
      strip(g.get('metal'),f,0,f.len,y,y+.36,-.14,.20,'#a4a49f');
      for(let k=0;k<=Math.floor(f.len/1.47);k++){
        const u=k*1.47;
        face(g.get('metal'),f,u,Math.min(u+.049,f.len),y+.87,Math.min(y+3.39,b.height),.08,bronze);
      }
    }
  }
  finishRoof(g,ring,b.height);
}

function innerCourt(g){
  // Extend just across the pedestrian precinct. Leave the road and neighbouring estates untouched.
  const bricks=[[7286.7,-2018.0],[7322,-2026.0],[7398.7,-1973.7],[7382,-1944.1],[7302.1,-1983.9]];
  const granite=[[7292,-2010],[7303,-2016.5],[7351.6,-1977],[7344.7,-1968.7],[7311.4,-1985.0]];
  tileGround(g,'court-bricks',bricks,.185,2.1);
  tileGround(g,'court-granite',granite,.198,1.95);
  const plaza=[[7359.5,-1934],[7384.7,-1960.6],[7404.5,-1960.5],[7426,-1985],[7448,-1950],[7384,-1896],[7365,-1918]];
  tileGround(g,'court-granite',plaza,.185,2.1);
}
function entranceBlock(g,building){
  // Zhangyang approach sees the grey end of No. 3, framed in projecting light piers.
  const f=frame(building.footprint,4),s=g.get('solid'),len=f.len;
  const mid=len/2,w=len*.22;
  for(const x of [mid-w,mid+w]){
    strip(s,f,x-.64,x+.64,.16,17.72,-.21,1.35,'#d4d3c9');
    strip(s,f,x-.18,x+.18,.32,17.50,1.34,1.50,'#9b9b91');
  }
  strip(s,f,mid-w,mid+w,15.53,16.22,.1,1.36,'#b2b1a8');
  curtainBay(g,f,mid-w+.73,mid+w-.73,4.9,15.41,2);
  strip(g.get('metal'),f,mid-w+.72,mid+w-.72,13.34,14.74,.20,.39,'#4e5050');
  face(g.get('lifehub-sign'),f,mid-w+.91,mid+w-.91,13.36,14.68,.41);
}
function whitePortal(g,building){
  const f=frame(building.footprint,2),s=g.get('solid'),len=f.len;
  for(const frac of [.06,.30,.69,.94]){
    const u=len*frac;
    strip(s,f,u-.36,u+.36,.12,9.3,-.13,.86,'#eae3d2');
    strip(s,f,u-.54,u+.54,8.71,9.15,.07,.96,'#dcd5c2');
  }
  strip(s,f,0,len,8.83,9.42,-.2,.82,'#efe7d5');
  const end=frame(building.footprint,1),w=end.len;
  strip(s,end,0,w,3.98,8.67,-.05,.38,'#a8b858');
  strip(g.get('metal'),end,w*.15,w*.85,5.02,9.66,.36,.67,'#404740');
  face(g.get('glass'),end,w*.17,w*.83,5.17,9.45,.69,'#5d7478');
  const shades=['#dd8454','#268da6','#e2b849','#bd7398'];
  for(let i=0;i<4;i++){
    const a=f.len*i/4+1,b=f.len*(i+1)/4-.68;
    strip(s,f,a,b,5.0,8.55,.02,.43,shades[i]);
    face(g.get('glass'),f,a+.22,b-.22,5.2,7.80,.45,'#5d7573');
  }
}

function landscapeCourt(g,group){
  // Low circular features and clipped mounds in the Zhangyang entrance forecourt.
  const planters=[[7393.9,-1949.9,3.6],[7398.8,-1940.2,3.75],[7406.0,-1945.6,3.15]];
  for(const [x,z,r] of planters){
    const ring=Array.from({length:36},(_,i)=>[x+Math.cos(i*Math.PI/18)*r,z+Math.sin(i*Math.PI/18)*r]);
    polygon(g.get('solid'),ring,[],.55,'#76adbd');
    for(let i=0;i<ring.length;i++){
      const f=frame(ring,i);
      face(g.get('solid'),f,0,f.len,.16,.56,.015,'#6796ad');
      strip(g.get('solid'),f,0,f.len,.51,.58,-.1,.08,'#adc3c1');
    }
  }
  const rows=[[7390,-1940,3.6,1.3],[7396,-1935.7,2.7,1.1],[7406.3,-1953,2.6,1.4],[7411.3,-1952,1.9,1.1]];
  const vegetation=new THREE.TextureLoader().load(new URL('../../data/median-gardens/groundcover.webp',import.meta.url).href);
  vegetation.colorSpace=THREE.SRGBColorSpace;vegetation.wrapS=vegetation.wrapT=THREE.RepeatWrapping;
  vegetation.repeat.set(4,2);
  const shrubs=new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,6),
    new THREE.MeshStandardMaterial({map:vegetation,color:'#687446',roughness:.96}),rows.length);
  const pose=new THREE.Object3D();
  rows.forEach(([x,z,r,d],i)=>{
    pose.position.set(x,.37,z);pose.rotation.y=-.57;pose.scale.set(r,.64,d);
    pose.updateMatrix();shrubs.setMatrixAt(i,pose.matrix);
  });
  shrubs.name='金桥国际 · 张杨路广场矮绿篱';shrubs.castShadow=shrubs.receiveShadow=true;group.add(shrubs);
}

export function addJinqiaoMalls(parent,world){
  const old=parent.getObjectByName('金桥国际商业广场与久金广场');
  if(old)return old;
  const group=new THREE.Group();group.name='金桥国际商业广场与久金广场';parent.add(group);
  const data=new Map(world.buildings.map(b=>[b.id,b])),g=batchSet();
  for(const [number,id] of lifeHubBuildings){
    const b=data.get(id);
    if(!b)continue;
    for(let i=0;i<b.footprint.length;i++)podiumFace(g,frame(b.footprint,i),b.height,number,i);
    finishRoof(g,b.footprint,b.height);
    if(number===7&&data.has('w275404651'))addClockCourt(g,b,data.get('w275404651'),frame);
    if(number===3)entranceBlock(g,b);
    if(number===5)whitePortal(g,b);
  }
  if(data.has(jiujinId))jiujinPodium(g,data.get(jiujinId));
  if(data.has(jiujinTowerId))stoneTower(g,data.get(jiujinTowerId));
  if(data.has(officeId))office(g,data.get(officeId));
  for(const ring of world.jinqiaoMallBridges||[])glassBridge(g,ring);
  innerCourt(g);landscapeCourt(g,group);addMallRoofs(g,data);
  g.finish(group);
  const existing=new Set((world.photoFronts??=[]).map(p=>p.name));
  for(const [building,name,url] of photoSources){
    if(data.has(building)&&!existing.has(name))world.photoFronts.push({name,userData:{building,source:{url}}});
  }
  return group;
}
