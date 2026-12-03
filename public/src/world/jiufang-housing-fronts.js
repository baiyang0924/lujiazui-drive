import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch} from './geometry.js';

const face=(b,w,a,z,y,t,d,color)=>b.quad(w.p(a,y,d),w.p(z,y,d),w.p(z,t,d),w.p(a,t,d),color);
function block(b,w,a,z,y,t,front,back,color){
  face(b,w,a,z,y,t,front,color);
  for(const x of [a,z])b.quad(w.p(x,y,back),w.p(x,y,front),w.p(x,t,front),w.p(x,t,back),color);
  b.quad(w.p(a,t,front),w.p(z,t,front),w.p(z,t,back),w.p(a,t,back),color);
}

// 取公开相册中的街道视角。图册刊载照片中的店名可读，其余灯箱只绘制实际可见的底色及分格。
const storefronts={
  '685':[
    {span:6.15,sign:'梦珍'},
    {span:5.15},
    {span:7.35,sign:'东方眼镜公司'}
  ],
  '785':[
    {span:4.4},
    {span:6.4,sign:'养和堂'}
  ]
};

function sign(board,points,index,material,name){
  const geo=new GeometryBatch(),bottom=1-(index+1)/10+.001,top=1-index/10-.001;
  const uv=[[.002,bottom],[.998,bottom],[.998,top],[.002,top]];
  for(const i of [0,1,2,0,2,3])geo.vertex(points[i],0xffffff,...uv[i]);
  const m=geo.finish(board,material,name);m.receiveShadow=true;
}
export function addHousingShops(group,building,wall,gate,model,kind,material){
  const records=storefronts[kind];if(!records)return;
  const nearStart=Math.hypot(...wall.p(0,0).filter((_,i)=>i!==1).map((v,i)=>v-gate[i])) <
    Math.hypot(...wall.p(wall.length,0).filter((_,i)=>i!==1).map((v,i)=>v-gate[i]));
  const at=d=>nearStart?d:wall.length-d;
  // 685弄公共机位可看到店铺的首层向人行道挑出，与上方住宅外墙不共面。
  const depth=kind==='685'?3.7:1.62, height=3.24;let cursor=.18;
  const board=new THREE.Group();board.name='金杨路'+kind+'弄左侧底商';group.add(board);
  for(const rec of records){
    const end=Math.min(wall.length-.12,cursor+rec.span);if(end-cursor<1)break;
    const [a,z]=[at(cursor),at(end)].sort((x,y)=>x-y),span=z-a;
    block(model,wall,a,z,.09,height,depth,0,'#7f8078');
    block(model,wall,a+.08,z-.08,.18,2.62,depth+.025,depth,'#4f5956');
    const panels=Math.max(3,Math.round(span/1.13));
    for(let k=0;k<panels;k++){
      const x=a+.10+(span-.2)*k/panels,xx=a+.10+(span-.2)*(k+1)/panels;
      const colors=['#53615d','#6c7169','#5c6967','#686e64'];
      face(model,wall,x+.03,xx-.03,.19,2.27,depth+.038,colors[k%4]);
      face(model,wall,x,xx,2.27,2.32,depth+.06,'#a4a49a');
      block(model,wall,x-.024,x+.024,.16,2.65,depth+.074,depth+.024,'#abaea2');
      if(k===Math.floor(panels/2))block(model,wall,xx-.16,xx-.12,1.00,1.40,depth+.12,depth,'#b3b3a6');
    }
    const band=records.indexOf(rec)+(kind==='785'?3:0),d=depth+.072;
    const glass=depth+.047;
    sign(board,[wall.p(a+.08,.19,glass),wall.p(z-.08,.19,glass),wall.p(z-.08,2.59,glass),wall.p(a+.08,2.59,glass)],band+5,material,'临街玻璃橱窗与陈列估配');
    sign(board,[wall.p(a,2.62,d),wall.p(z,2.62,d),wall.p(z,height,d),wall.p(a,height,d)],band,material,'按现场照片重绘的临街招牌');
    if(kind==='685'&&rec.sign==='梦珍'){
      for(const edge of [a+.21,z-.21]){
        block(model,wall,edge-.085,edge+.085,.75,2.10,depth+.19,depth+.08,'#d1d1bf');
        for(let j=0;j<8;j++){
          const y=.79+j*.16;
          model.quad(wall.p(edge-.077,y,depth+.193),wall.p(edge+.077,y+.12,depth+.193),
            wall.p(edge+.077,y+.19,depth+.193),wall.p(edge-.077,y+.07,depth+.193),j%3?'#58687e':'#aa635a');
        }
      }
      const side=nearStart?a:z,dir=nearStart?.017:-.017;
      const p=(d,y)=>wall.p(side-dir,y,d);
      sign(board,[p(.02,2.62),p(depth,2.62),p(depth,height),p(.02,height)],band,material,'美发店黑色转角招牌');
    }
    cursor=end+.028;
  }
  // 加上人能看到的凸出店面之后，碰撞也跟随临街橱窗。
  const end=Math.min(wall.length-.12,cursor),front=depth+.06;
  const points=[[at(.12),.01],[at(end),.01],[at(end),front],[at(.12),front]].map(([s,d])=>{const [x,,z]=wall.p(s,0,d);return [x,z];});
  return {id:building.id+'-front-shop',height,footprint:points};
}

export function addArchBalcony(batch,w,c,span,y,floorH,pane,index,roof){
  const r=Math.min(2.12,span*.36),h0=y+.26*floorH,h1=y+.91*floorH,n=9;
  const p=(i,h,extra=0)=>{const a=(i/n-.5)*Math.PI;return w.p(c+r*Math.sin(a),h,.11+.79*Math.cos(a)+extra);};
  const belt=(a,b,d,color)=>{for(let j=0;j<n;j++)batch.paint.quad(p(j,a,d),p(j+1,a,d),p(j+1,b,d),p(j,b,d),color);};
  // 连通的圆弧窗带下有实心连续裙板，铁锈色腰线在每层窗台位置绕过转角。
  belt(y+.035,h0,0,0xd7d4c3);belt(h0-.09,h0-.015,.018,0xb45d4b);
  for(let j=0;j<n;j++){
    const tint=[0xd2dbdd,0xd2d4c5,0xb4c0c1,0xb1c4ce,0xc9c8bd][index%5];
    pane(batch.windows,[p(j,h0),p(j+1,h0),p(j+1,h1),p(j,h1)],index%8,tint,j/n,(j+1)/n);
  }
  for(let j=0;j<=n;j+=2){
    const a=p(j,h0,.017),b=p(j,h1,.017),off=[w.tx*.035,0,w.tz*.035];
    batch.paint.quad(a,[a[0]+off[0],a[1],a[2]+off[2]],[b[0]+off[0],b[1],b[2]+off[2]],b,0x929991);
  }
  belt(h1,h1+.06,0,0xdfd7bc);
  if(roof)belt(h1+.04,h1+.16,.07,0xb3715b);
}

export function stairArch(batch,w,c,half,y0,y1,color){
  const d=.065,rise=half*.83,N=14;
  for(let i=0;i<N;i++){
    const t=i*Math.PI/N,tt=(i+1)*Math.PI/N,pt=(a,tick)=>w.p(c+(half+tick)*Math.cos(a),y1+(rise+tick)*Math.sin(a),d);
    batch.paint.quad(pt(t,0),pt(tt,0),pt(tt,.10),pt(t,.10),color);
  }
  for(const x of [c-half,c+half])face(batch.paint,w,x-.052,x+.052,y0,y1,d,color);
}