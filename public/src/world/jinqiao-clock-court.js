import * as THREE from '../../vendor/three.module.js';
import {beam} from './geometry.js';

// Upright 1000 x 1333 reference sheet of the October 2026 photograph. EXIF fixes the
// position. The clock, two storefront vanishing directions and the floor constrain the optical pose.
export const courtCamera={x:7335.11093,z:-1997.12618,eyeY:1.68,heading:267.4,pitch:-5,hfov:84};
const rad=Math.PI/180,eye=new THREE.Vector3(courtCamera.x,courtCamera.eyeY,courtCamera.z);
const yaw=courtCamera.heading*rad,pitch=courtCamera.pitch*rad,fx=500/Math.tan(courtCamera.hfov*rad/2);
const forward=new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
const right=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw)),up=right.clone().cross(forward);
function ray(x,y){
  return forward.clone().addScaledVector(right,(x-500)/fx).addScaledVector(up,(666.6667-y)/fx);
}
function plane(origin,normal){
  const p=new THREE.Vector3(...origin),n=new THREE.Vector3(...normal).normalize();
  return (x,y,offset=0)=>{
    const direction=ray(x,y),t=(n.dot(p)-n.dot(eye)+offset)/n.dot(direction);
    return eye.clone().addScaledVector(direction,t).toArray();
  };
}
const pavement=plane([0,.19,0],[0,1,0]);
const white='#ffffff',green='#879761',steel='#d1d4cf',black='#393a36';
function plate(batch,project,points,color=white,offset=0){
  const [tl,tr,br,bl]=points.map(([x,y])=>project(x,y,offset));
  batch.quad(bl,br,tr,tl,color);
}
function picture(g,key,project,points,offset=.04){plate(g.get(key),project,points,white,offset);}
function bar(g,project,a,b,radius,color,offset=0){
  beam(g.get('metal'),project(...a,offset),project(...b,offset),radius,color,7);
}
function backing(g,project,pixels,depth,color){
  const front=pixels.map(([x,y])=>project(x,y)),back=front.map(([x,y,z])=>[x+depth[0],y,z+depth[1]]);
  const b=g.get('solid');
  b.quad(front[3],front[2],front[1],front[0],color);
  for(let i=0;i<4;i++){const j=(i+1)%4;b.quad(front[i],front[j],back[j],back[i],color);}
}
function curtain(g,project,pixels,verticals=[]){
  plate(g.get('clear'),project,pixels,'#a3b5b5',.16);
  verticals.forEach(([top,bottom])=>bar(g,project,top,bottom,.038,'#575449',.21));
}
function sill(g,panel,a,b){
  bar(g,panel,a,b,.08,'#dddacf',.21);
}

function clockBay(g,f){
  const origin=f.p(0,0,.84),ahead=f.p(0,0,1.84),n=[ahead[0]-origin[0],0,ahead[2]-origin[2]];
  const panel=plane(origin,n),s=g.get('solid');
  const behind=[-n[0]*.67,-n[2]*.67];
  backing(g,panel,[[260,296],[509,386],[509,544],[277,549]],behind,'#687555');
  const bays=[
    ['clock-led',[[385,316],[471,344],[471,420],[385,405]]],
    ['clock-poster',[[310,309],[345,320],[347,351],[309,341]]],
    ['clock-poster',[[479,363],[500,370],[501,397],[478,391]]],
    ['clock-poster',[[312,367],[346,377],[348,407],[312,402]]],
    ['clock-blue-shop',[[510,495],[535,500],[536,532],[511,528]]],
    ['clock-portrait',[[450,462],[475,465],[475,537],[450,538]]],
    ['clock-lower-display',[[387,448],[500,460],[501,537],[389,540]]],
    ['clock-gallery',[[511,403],[591,423],[591,548],[510,545]]]
  ];
  for(const [key,p] of bays){
    backing(g,panel,p,behind,'#3b4138');
    picture(g,key,panel,p,.08);
  }
  for(const [top,bottom] of [[[297,281],[303,546]],[[354,302],[362,545]],[[386,265],[387,546]],
    [[434,282],[435,326]],[[473,302],[475,545]],[[503,310],[505,545]]]){
    bar(g,panel,top,bottom,.103,green,.25);
  }
  for(const [a,b] of [[[389,265],[505,310]],[[288,286],[505,359]],[[306,357],[384,377]],
    [[304,415],[506,448]],[[362,544],[508,544]]])bar(g,panel,a,b,.10,green,.26);
  // The cube projects forward, leaving a genuinely visible second clock and side LED.
  const corners=[[284,156],[382,200],[387,306],[291,269]];
  const front=corners.map(([x,y])=>panel(x,y,.34)),depth=4.05;
  const back=front.map(([x,y,z])=>[x-n[0]*depth,y,z-n[2]*depth]);
  for(const [l,r] of [[0,1],[1,2],[2,3],[3,0]])s.quad(front[l],front[r],back[r],back[l],'#98ac9a');
  g.get('clock-face').quad(front[3],front[2],front[1],front[0],white);
  g.get('clock-face').quad(back[3],front[3],front[0],back[0],white);
  const corner=panel(284,260,.34),side=plane(corner,[-n[2],0,n[0]]);
  picture(g,'court-side-led',side,[[229,342],[245,319],[260,412],[239,431]],.04);
  return {panel,n};
}

function bosideng(g,panel,n){
  // A projecting single-storey corner shop with a return window hides part of the tall green bay.
  const base=panel(451,667,4.7),front=plane(base,n),side=plane(base,[-n[2],0,n[0]]);
  const edge=[[-n[0]*.65,-n[2]*.65],[n[2]*.65,-n[0]*.65]];
  const ledge=[[450,545],[696,557],[696,580],[451,576]];
  const flank=[[338,570],[451,545],[451,576],[338,595]];
  backing(g,front,ledge,edge[0],'#e4e0cf');backing(g,side,flank,edge[1],'#d8d6c7');
  picture(g,'court-white-fascia',front,ledge,.035);
  picture(g,'court-white-fascia-side',side,flank,.035);
  const frontGlazing=[[453,576],[696,579],[696,643],[452,667]];
  const sideGlazing=[[340,595],[452,575],[452,666],[340,661]];
  plate(g.get('solid'),front,frontGlazing,'#554f43',-.19);
  plate(g.get('solid'),side,sideGlazing,'#504d44',-.17);
  picture(g,'court-coat-ad',side,[[353,595],[439,579],[439,654],[353,659]],-.06);
  picture(g,'clock-gallery-shop',side,[[338,596],[353,594],[353,659],[338,662]],-.04);
  picture(g,'court-shop-racks',front,[[459,578],[553,581],[554,650],[459,663]],-.08);
  picture(g,'clock-retail',front,[[556,578],[591,579],[591,633],[556,642]],-.07);
  picture(g,'court-shop-denim',front,[[594,581],[626,581],[627,640],[594,643]],-.08);
  picture(g,'clock-retail-right',front,[[627,581],[649,580],[649,639],[627,642]],-.08);
  picture(g,'court-shop-right',front,[[650,581],[691,581],[691,638],[650,641]],-.08);
  curtain(g,front,frontGlazing,[[[459,576],[459,664]],[[511,578],[512,660]],[[552,580],[554,650]],[[591,580],[592,648]],
    [[626,580],[627,645]],[[649,580],[649,643]],[[692,579],[692,638]]]);
  curtain(g,side,sideGlazing,[[[341,593],[341,663]],[[450,574],[451,667]]]);
  sill(g,front,[453,667],[695,643]);sill(g,side,[339,661],[452,667]);
  // Upper grey pilasters and the separate recessed gallery extending beyond the corner.
  const end=panel(510,540,.35),upper=plane(end,n);
  backing(g,upper,[[509,374],[594,400],[594,547],[509,545]],edge[0],'#d9d6c8');
  for(const [key,quad] of [['court-bay-left',[[509,409],[545,421],[545,546],[510,541]]],
    ['court-bay-right',[[552,423],[585,431],[585,545],[553,545]]]]){
    picture(g,key,upper,quad,.025);
    bar(g,upper,quad[0],quad[3],.07,'#d4cbbb',.13);bar(g,upper,quad[1],quad[2],.07,'#d4cbbb',.13);
  }
  const arcade=plane(front(693,622,-3),n);
  const gallery=[[592,478],[718,494],[718,540],[592,525]];
  backing(g,arcade,gallery,edge[0],'#c3c0b0');picture(g,'court-upper-colonnade',arcade,gallery,.04);
  bar(g,arcade,[591,477],[719,493],.13,'#585957',.18);
  for(const x of [597,621,652,685,716]){
    const y1=478+(x-592)*.125,y2=525+(x-592)*.115;
    bar(g,arcade,[x,y1],[x,y2],.055,metal,.24);
  }
}
const metal='#666964';

function cyclingCorner(g,building){
  // The sign faces southeast from the near end of the pink block, on the No. 2 side of the lane.
  // A ray cast through the source's right edge passes south of No. 3; the advertisement
  // and its terrace form a low projecting wing of the end elevation.
  const [a,b]=[building.footprint[4],building.footprint[5]],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const n=[(b[1]-a[1])/l,0,-(b[0]-a[0])/l],proj=plane([b[0],0,b[1]],n);
  const slab=[[820,451],[1190,370],[1190,642],[820,649]];
  const depth=[-n[0]*3.1,-n[2]*3.1];
  const outline=slab.map(([x,y])=>proj(x,y));
  outline[2][1]=outline[3][1]=.19;
  const back=outline.map(([x,y,z])=>[x+depth[0],y,z+depth[1]]);
  const shell=g.get('solid');
  shell.quad(outline[3],outline[2],outline[1],outline[0],'#9c3d69');
  for(let i=0;i<4;i++){
    const j=(i+1)%4;shell.quad(outline[i],outline[j],back[j],back[i],i===0?'#68655b':'#8a566d');
  }
  picture(g,'court-mauve-wall',proj,[[819,499],[854,494],[855,607],[820,608]],.045);
  const display=[[856,512],[1000,493],[1000,631],[855,638]];
  backing(g,proj,[[847,502],[1007,478],[1007,638],[847,645]],depth,'#d2c9b8');
  picture(g,'court-cycling-ad',proj,display,.14);
  picture(g,'court-ad-planter',proj,[[834,635],[1000,621],[1000,654],[835,658]],.24);
  const edge=[[794,473],[1170,396],[1170,410],[794,483]];
  backing(g,proj,edge,[-n[0]*1.65,-n[2]*1.65],'#424440');
  for(const i of [0,1,2,3]){
    const x=835+51*i,y=465-9*i;
    bar(g,proj,[x,y],[x,y-34],.026,'#9b9b90',-.03);
  }
  bar(g,proj,[838,434],[1086,384],.035,'#b9b5a5');
  bar(g,proj,[778,478],[780,671],.084,'#45423b',1.7);
  // Only the visible portion of the campaign print is on the emitting surface. The far
  // unphotographed extension holds the continuation of the frame and the neutral wall.
  for(let x=830;x<1080;x+=19){
    const y=472-(x-794)*.20;
    const a=proj(x,y,0),end=[a[0]+n[0]*1.25,a[1]-.13,a[2]+n[2]*1.25];
    beam(g.get('metal'),a,end,.055,black,6);
    const top=proj(x,y-12,-.02);beam(g.get('metal'),end,top,.026,'#75766d',5);
    beam(g.get('metal'),[end[0],end[1]-.07,end[2]],end,.048,'#e1d9ca',6);
  }
  const rear=plane([b[0]-n[0]*2.8,0,b[1]-n[2]*2.8],n);
  for(const x of [748,785]){
    const q=[[x,541],[x+30,539],[x+30,600],[x,600]];
    picture(g,'court-oppo',rear,q,0);
    bar(g,rear,[x-1,538],[x-1,634],.05,black);
  }
}

function fieldPlane(groundX,groundY){
  const p=pavement(groundX,groundY);
  return plane(p,[-Math.sin(yaw),0,Math.cos(yaw)]);
}
function arch(g,f,pixels,foot,clothBottom){
  const batch=g.get('metal'),outer=pixels.map(([u,v])=>f(u,v));const rows=[];
  for(let i=0;i<outer.length;i++){
    const a=outer[i],b=outer[Math.max(0,i-1)],c=outer[Math.min(outer.length-1,i+1)];
    const t=new THREE.Vector3(c[0]-b[0],c[1]-b[1],c[2]-b[2]).normalize();
    const k=new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)).cross(t).normalize();
    if(k.y>0)k.negate();
    rows.push([a,[a[0]+k.x*.24,a[1]+k.y*.24,a[2]+k.z*.24],
      [a[0]+k.x*.18+forward.x*.20,a[1]+k.y*.18,a[2]+k.z*.18+forward.z*.20]]);
  }
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    for(let j=0;j<3;j++){
      beam(batch,a[j],b[j],.029,steel,6);beam(batch,a[j],a[(j+1)%3],.021,steel,5);
      beam(batch,a[(j+i)%3],b[(j+i+1)%3],.020,steel,5);
    }
  }
  const far=outer[0],backFoot=[far[0]+forward.x*.28,.21,far[2]+forward.z*.28];
  for(const side of [-.1,.1]){
    const top=[far[0]+right.x*side,far[1],far[2]+right.z*side];
    const base=[backFoot[0]+right.x*side,.21,backFoot[2]+right.z*side];
    beam(batch,base,top,.044,steel,6);
  }
  const [x,y]=foot,q=[[x-16,y-91],[x+9,y-95],[x+19,y-3],[x-15,y]];
  backing(g,f,q,[forward.x*.34,forward.z*.34],'#858578');
  const feet=q.slice(2).map(p=>f(...p)),p0=feet[0],p1=feet[1];
  beam(batch,[p0[0]-.14,.221,p0[2]],[p1[0]+.14,.221,p1[2]],.045,'#484840',6);
  return {points:outer.slice(0,clothBottom),project:f};
}

function tent(g){
  const defs=[
    {foot:[245,727],p:[[-170,331],[-104,329],[-20,337],[58,355],[113,385],[157,421],[185,457],[202,489],[217,521],[224,554],[233,592],[239,630],[245,674]],cut:7},
    {foot:[319,724],p:[[-135,307],[-69,306],[14,320],[83,344],[148,372],[202,409],[245,447],[267,478],[279,511],[291,546],[301,584],[311,627],[316,668]],cut:8},
    {foot:[462,688],p:[[60,389],[112,384],[172,386],[235,397],[293,412],[344,435],[388,463],[418,495],[441,538],[447,555],[454,583],[460,609],[464,643]],cut:10}
  ];
  const arcs=defs.map(v=>arch(g,fieldPlane(...v.foot),v.p,v.foot,v.cut));
  for(let row=0;row<arcs.length-1;row++){
    const a=arcs[row].points,b=arcs[row+1].points;
    const interpol=(arr,k)=>{
      const idx=k*(arr.length-1),i=Math.floor(idx),j=Math.min(arr.length-1,i+1),t=idx-i;
      return arr[i].map((v,m)=>v+(arr[j][m]-v)*t);
    };
    for(let j=0;j<20;j++){
      const v=[interpol(a,j/20),interpol(a,(j+1)/20),interpol(b,(j+1)/20),interpol(b,j/20)];
      g.get('solid').quad(...v,j%5===0?'#dddcd6':'#e4e3dc');
      if(j%4===0)beam(g.get('metal'),v[0],v[3],.021,steel,5);
    }
  }
  // Continuous fabric drops to the valance on the left. The lower part of each arch stays open.
  const clothNear=arcs[1].project,clothFar=arcs[2].project;
  const stations=[[-150,303,433],[0,323,444],[70,344,451],[135,363,460],[196,390,468],[234,426,471],[258,461,474]];
  for(let i=0;i<stations.length-1;i++){
    const [x,y,lo]=stations[i],[u,v,hi]=stations[i+1];
    picture(g,'court-tent-fabric',clothNear,[[x,y],[u,v],[u,hi],[x,lo]],.13);
    bar(g,clothNear,[x,lo],[u,hi],.033,'#c9c9c0',.15);
  }
  const backWing=[[254,424,468],[291,433,543],[360,451,546],[404,477,546],[433,515,547],[446,539,547]];
  for(let i=0;i<backWing.length-1;i++){
    const [x,y,lo]=backWing[i],[u,v,hi]=backWing[i+1];
    picture(g,'court-tent-fabric',clothFar,[[x,y],[u,v],[u,hi],[x,lo]],.08);
  }
  const far=arcs[2].project;
  picture(g,'court-boot-decal',far,[[439,598],[456,594],[463,617],[445,621]],.018);
  const stage=fieldPlane(140,691),front=[[0,664],[156,652],[156,689],[0,701]];
  backing(g,stage,front,[forward.x*2,forward.z*2],'#3d4938');
  picture(g,'court-stage-edge',stage,front,.045);
  const led=[[172,527],[255,541],[267,641],[181,646]];
  backing(g,stage,led,[forward.x*.27,forward.z*.27],'#443747');
  picture(g,'court-stage-display',stage,led,.035);
  for(let i=0;i<3;i++)bar(g,stage,[-15,685+6*i],[173,674+6*i],.035,'#676e56',.12+i*.1);
}

export function addClockCourt(g,seven,two,frame){
  const pavingBase=[[-600,776],[120,729],[554,689],[929,664],[1040,687],[810,719],[226,965],
    [548,1390],[-520,1436]].map(([u,v])=>pavement(u,v));
  const uvBase=pavingBase.map(p=>new THREE.Vector2(p[0],p[2]));
  const gray=g.get('court-granite');
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(uvBase,[])){
    for(const i of [a,c,b]){
      const [x,,z]=pavingBase[i];gray.vertex([x,.214,z],white,(x-7325)*.53,(z+1995)*.53);
    }
  }
  const paving=g.get('court-floor-photo');
  paving.quad([7320,.224,-1987],[7338,.224,-1987],[7338,.224,-2005],[7320,.224,-2005],white);
  const {panel,n}=clockBay(g,frame(seven.footprint,3));
  bosideng(g,panel,n);cyclingCorner(g,two);tent(g);
}
