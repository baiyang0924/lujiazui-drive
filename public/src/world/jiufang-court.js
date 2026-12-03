import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch} from './geometry.js';

// 校园位于街坊西南边界外。三期 Sentinel-2 春季影像的绿色场芯聚类中心为
// [7376.6,-1477.4]，球场的长轴平行于现有校园边界。尺寸按影像比例估计。
const center=[7376.6,-1477.4],along=[.7978,.6030],side=[-.6030,.7978];
export const obsoleteCourtBuilding='jy-a05438d7-2fd6-457b-abce-180e956508ad';
function at(u,v,h){
  return [center[0]+along[0]*u+side[0]*v,h,center[1]+along[1]*u+side[1]*v];
}
export function addJiufangCourt(group){
  const ground=new GeometryBatch(),paint=new GeometryBatch();
  const grass='#506c47',rubber='#ac6051',lines='#d5d1bb',straight=23.2,outer=22.2,lanes=4;
  function loop(radius){
    const result=[];
    for(const end of [1,-1])for(let i=0;i<=48;i++){
      const a=Math.PI*(i/48-.5)+(end===1?0:Math.PI);
      result.push([end*straight+radius*Math.cos(a),radius*Math.sin(a)]);
    }
    return result;
  }
  function band(batch,inside,outside,h,color){
    const a=loop(inside),b=loop(outside);
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      batch.quad(at(...a[i],h),at(...a[j],h),at(...b[j],h),at(...b[i],h),color);
    }
  }
  const inner=outer-lanes*.99,edge=loop(inner);
  for(let i=0;i<edge.length;i++)ground.triangle(at(0,0,.064),at(...edge[(i+1)%edge.length],.064),at(...edge[i],.064),grass);
  band(ground,inner,outer,.066,rubber);
  for(let lane=0;lane<=lanes;lane++){
    const r=inner+lane*.99;band(paint,r-.035,r+.035,.073,lines);
  }
  function stripe(ax,ay,bx,by,width=.11,color=lines){
    const len=Math.hypot(bx-ax,by-ay);if(!len)return;
    const u=-(by-ay)*width/(2*len),v=(bx-ax)*width/(2*len);
    paint.quad(at(ax+u,ay+v,.075),at(bx+u,by+v,.075),at(bx-u,by-v,.075),at(ax-u,ay-v,.075),color);
  }
  function box(u,v,a,b){stripe(u,v,a,v);stripe(a,v,a,b);stripe(a,b,u,b);stripe(u,b,u,v);}
  // 交替草坪色带和实际可见的半场线、中圈、两重禁区。
  for(let i=-4;i<4;i+=2){
    const u=i*5.8;ground.quad(at(u,-17.8,.067),at(u+5.8,-17.8,.067),at(u+5.8,17.8,.067),at(u,17.8,.067),'#57784e');
  }
  box(-24.1,-17.8,24.1,17.8);stripe(0,-17.8,0,17.8);
  for(const end of [-1,1]){
    box(end*24.1,-10.6,end*16.9,10.6);box(end*24.1,-5.3,end*21.8,5.3);
  }
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24,b=(i+1)*Math.PI/24;stripe(4.1*Math.cos(a),4.1*Math.sin(a),4.1*Math.cos(b),4.1*Math.sin(b));
  }
  const root=new THREE.Group();root.name='金陆小学 · 临街运动场';
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  for(const [batch,name] of [[ground,'田径跑道与草坪'],[paint,'跑道分道及足球场线']]){
    const surface=batch===paint?mat.clone():mat;
    if(batch===paint){surface.polygonOffset=true;surface.polygonOffsetFactor=-2;surface.polygonOffsetUnits=-4;}
    const m=batch.finish(root,surface,name);m.receiveShadow=true;
  }
  group.add(root);
}
