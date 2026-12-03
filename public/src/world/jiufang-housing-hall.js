import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon} from './geometry.js';

// 实拍中，757弄支路口这栋建筑沿主路是银白无窗商业面板，侧巷则有窄拱窗和连续蓝玻璃。
// 所有几何只使用已核对的开放轮廓，墙高、面板宽度及不可见的后墙为估算。
export function addLaneCommercialHall(group,building,makeWall){
  const rows=building.footprint.slice();
  const area=rows.reduce((s,p,i)=>{const q=rows[(i+1)%rows.length];return s+p[0]*q[1]-q[0]*p[1];},0);
  if(area>0)rows.reverse();
  const shell=new GeometryBatch(),glazing=new GeometryBatch(),h=building.height;
  const face=(b,w,x1,x2,y1,y2,d,c)=>b.quad(w.p(x1,y1,d),w.p(x2,y1,d),w.p(x2,y2,d),w.p(x1,y2,d),c);
  const wallTrim=(w,x,y,width,height,color)=>face(shell,w,x,x+width,y,y+height,.065,color);
  const streetside=w=>w.nx*.62+w.nz*.78>.73,laneside=w=>w.nx*.60-w.nz*.80>.70;
  for(const [i,p] of rows.entries()){
    const w=makeWall(p,rows[(i+1)%rows.length]),L=w.length,front=streetside(w),side=laneside(w);
    if(L<.1)continue;
    face(shell,w,0,L,.06,h,0,front?0xdcdddd:side?0xacaeae:0xaaaba5);
    const main=front||side;
    if(main){
      // 临街首层的深色商铺凹廊，侧面拱窗按每个洞口单独起拱。
      face(glazing,w,.28,L-.28,.20,3.20,.03,0x485552);
      const bays=Math.max(3,Math.round(L/3.75));
      for(let j=0;j<=bays;j++)wallTrim(w,L*j/bays-.055,.14,.12,3.24,0x9ca3a1);
      if(side)for(let j=1;j<=bays;j+=2){
        const x=L*(j-.5)/bays,ry=.90,hw=.68,y=7.08;
        face(glazing,w,x-hw,x+hw,y-1.25,y,.028,0x4d6477);
        for(let k=0;k<12;k++){
          const a=k*Math.PI/12,b=(k+1)*Math.PI/12,tip=(v,r,d)=>w.p(x+(hw+r)*Math.cos(v),y+(ry+r)*Math.sin(v),d);
          glazing.triangle(w.p(x,y,.03),tip(a,0,.03),tip(b,0,.03),0x4e6373);
          shell.quad(tip(a,0,.045),tip(b,0,.045),tip(b,.09,.045),tip(a,.09,.045),0x727779);
        }
        wallTrim(w,x-.024,y-1.27,.048,2.10,0x93938e);
      }
      const panes=Math.max(6,Math.floor(L/1.46));
      for(let j=0;j<panes;j++){
        const d=L/panes;
        face(glazing,w,j*d+.05,(j+1)*d-.05,h-2.0,h-.07,.02,[0x526d7f,0x667f8b,0x4d687f,0x7a939c][(i+j)%4]);
      }
      // 分缝压在银色铝板上，形成与旁边住宅截然不同的连续大面。
      for(let j=1;j<Math.ceil(L/1.68);j++)wallTrim(w,j*1.68,3.38,.017,h-5.42,0x979b99);
      for(let y=3.37;y<h-1.96;y+=1.22)face(shell,w,0,L,y,y+.017,.055,0x777d7c);
      if(front){
        face(shell,w,0,L,3.06,3.36,.055,0x596466);
        face(shell,w,L-3.9,L-.22,3.38,h-2,.056,0x545355);
        face(shell,w,L-4.4,L-.32,.27,1.34,.061,0xa04640);
      }
    }
  }
  polygon(shell,building.footprint,[],h,0x777c78);
  const solid=shell.finish(group,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.72}),'757弄口商业楼 · 银灰大面板、侧巷拱窗和底层凹廊');
  const glass=glazing.finish(group,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.28,metalness:.22}),'757弄口商业楼 · 蓝色顶窗带');
  solid.castShadow=solid.receiveShadow=true;glass.receiveShadow=true;
}