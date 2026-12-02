import {beam, box, drum, ring, skin} from './geometry.js';

const metal = '#c6c8bc';
const rose = ['#a94b62','#df8e93','#b66179','#d57e81','#b36078','#d38491'];

function pearlGlobe(batch, y, radius) {
  const slices=32, rows=18;
  const node = (r,i) => {
    const v = Math.PI*(r/rows-.5), a = Math.PI*2*(i+(r%2)*.5)/slices;
    return [radius*Math.cos(v)*Math.cos(a),y+radius*Math.sin(v),radius*Math.cos(v)*Math.sin(a)];
  };
  for (let r=0; r<rows; r++) {
    for (let i=0; i<slices; i++) {
      const a=node(r,i), b=node(r,i+1), c=node(r+1,i+1), d=node(r+1,i);
      batch.triangle(a,b,d,rose[(i*3+r)%rose.length]);
      batch.triangle(b,c,d,rose[(i+r*3+1)%rose.length]);
    }
  }
  for (const latitude of [-.43,.06,.27]) {
    const h=y+radius*latitude, width=radius*Math.sqrt(1-latitude**2);
    drum(batch,h-.7,h+1.25,width+.35,width+.35,'#73576c',32);
    drum(batch,h-.9,h-.55,width+.45,width+.45,'#e9c8b5',32);
  }
}

function orientalPearl(solid) {
  drum(solid,0,7,33,28,'#a29a8b',24);
  drum(solid,5.5,15,26,17,'#ded3bc',24);
  for (let i=0; i<3; i++) {
    const a=i*Math.PI*2/3 + .2, x=Math.cos(a), z=Math.sin(a);
    beam(solid,[x*38,0,z*38],[x*7.8,87,z*7.8],4.4,'#e3e0cc',12,3.3);
    beam(solid,[x*7,8,z*7],[x*7,262,z*7],4.25,'#dfdacb',14,3.6);
  }
  for (const h of [115,139,160,181,202,223]) {
    drum(solid,h,h+4.2,10.9,10.9,'#a4adab',18);
  }
  pearlGlobe(solid,90,25);
  pearlGlobe(solid,265,23);
  drum(solid,277,340,7.8,5.7,'#c1c7c0',18);
  for (const h of [296,318]) drum(solid,h,h+1.8,8.1,8,'#858f93',18);
  pearlGlobe(solid,349,8.8);
  drum(solid,354,388,4.3,2.5,metal,14);
  for(let i=0; i<8;i++) {
    const bottom=388+i*10;
    drum(solid,bottom,bottom+10,2.6-i*.28,2.35-i*.28,i%2?'#d9d6c7':'#ad646b',10);
  }
}

function tower(glass,solid) {
  // 圆角三角形截面在上升中连续扭转；边缘竖肋将天空反光分成有方向的明暗面。
  const count=48;
  const section = t => Array.from({length:count},(_,i)=>{
    const a=i/count*2*Math.PI, twist=t*2.12-.3;
    const r=(45-17*t)*(1+.105*Math.cos(3*a));
    const crown=t>.92?(t-.92)/.08:0;
    return [r*Math.cos(a+twist),t*632-crown*(1+Math.sin(a+.4))*7.1,r*Math.sin(a+twist)];
  });
  const colors=Array.from({length:count},(_,i)=>{
    const shade=['#91b8c6','#a5c7ce','#b4cdd0','#83a7b9','#789aaf','#82aab9'];
    return shade[Math.floor(i/8)];
  });
  let low=section(0);
  for (let j=1; j<=64; j++) {
    const high=section(j/64);
    skin(glass,low,high,colors);
    for(let i=0; i<count; i+=4) beam(solid,low[i],high[i],i%16===0?.68:.29,'#c1d2d0',4);
    if (j%7===0) {
      const band=high.map(p=>[p[0]*1.006,p[1]+1.0,p[2]*1.006]);
      skin(solid,high,band,'#9eb6bd');
    }
    low=high;
  }
  for(let i=0;i<count;i++) solid.triangle([0,628,0],low[i],low[(i+1)%count],'#839ca8');
}

function financialCenter(glass,solid) {
  // 梯形风洞直接由左右两条上端立柱和横梁围成，沿任意视角都可以透过洞口看到天空。
  const row=(w,depth,h)=>[[-w,h,-depth],[w,h,-depth],[w,h,depth],[-w,h,depth]];
  const base=row(32,30,0), mid=row(29,18,305), deck=row(26,8,420);
  skin(glass,base,mid,['#94afc0','#7693a9','#a7bec4','#8daebc']);
  skin(glass,mid,deck,['#91afc0','#738c9e','#a4c0c7','#8aabb9']);
  for (let i=0;i<4;i++){
    beam(solid,base[i],mid[i],.8,'#ccd1c9',5);
    beam(solid,mid[i],deck[i],.8,'#cdd9d4',5);
  }
  for (const side of [-1,1]) {
    const column=(outside,inside,depth,h)=>[[side*outside,h,-depth],[side*inside,h,-depth],
      [side*inside,h,depth],[side*outside,h,depth]];
    const foot=column(26,20,8,420), top=column(24,12,4.5,481);
    skin(glass,foot,top,'#adc5ca');
    beam(solid,foot[1],top[1],.8,'#e2e5d8');
    beam(solid,foot[2],top[2],.8,'#dce0d5');
    beam(solid,foot[0],top[0],.8,metal);
  }
  box(solid,0,419,0,52,2.4,16,'#dadfd5');
  skin(glass,row(24,4.5,481),row(24,4,492),'#a6bdc6');
  box(solid,0,491,0,48,1,8,metal);
  // 实楼塔身两侧的对角切面。
  for(const side of [-1,1]){
    glass.triangle([side*32,0,-30],[side*29,305,-18],[side*12,0,-30.25],'#7f9cae');
    beam(solid,[side*12,0,-30.25],[side*29,305,-18.1],.6,metal,5);
  }
}

function jinMao(glass,solid) {
  const levels=[[0,51,35],[51,113,33],[113,167,31],[167,214,28.5],[214,254,26],
    [254,286,24],[286,311,21.5],[311,332,18.8],[332,349,16.4],[349,364,13.5],
    [364,375,10.7],[375,384,8]];
  for(const [y,top,r] of levels) {
    const rot=Math.PI/8, low=ring(8,r,y,rot), high=ring(8,r,top-2.5,rot);
    skin(glass,low,high,['#a5aaa3','#a5a99d','#b8b6a5','#9bacae']);
    drum(solid,top-3,top-1,r,r+1.25,'#d1c5a8',8,rot);
    drum(solid,top-1,top,r+1.25,r-.7,'#aaa799',8,rot);
    for(let i=0;i<8;i++) {
      beam(solid,low[i],high[i],.85,'#c7c5b6',5);
      const j=(i+1)%8, mid=[(low[i][0]+low[j][0])*.5,y,(low[i][2]+low[j][2])*.5];
      beam(solid,mid,[mid[0],top-2.5,mid[2]],1.05,'#c4bdab',5);
    }
  }
  drum(solid,384,398,7,2.3,'#d2c6a6',8);
  drum(solid,398,420.5,2.3,.17,'#ccd0c4',8);
}

export function addLandmarks(world,solid,glass) {
  for(const site of world.landmarks) {
    const [x,z]=site.position;
    const rotation=site.type==='swfc'?.72:0;
    solid.origin(x,z,rotation);
    glass.origin(x,z,rotation);
    if(site.type==='pearl') orientalPearl(solid);
    if(site.type==='shanghai') tower(glass,solid);
    if(site.type==='swfc') financialCenter(glass,solid);
    if(site.type==='jinmao') jinMao(glass,solid);
  }
  solid.origin(0,0);
  glass.origin(0,0);
}
