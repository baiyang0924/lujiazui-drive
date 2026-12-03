import {GLTFLoader} from '../../vendor/model-loaders/GLTFLoader.js';

export const gateAlbum='https://www.taiwu.com/xiaoqu/E00113983.html';
export const gatePhotos={
  '685':'https://image2a.5i5j.com/bdir/section/40/406452/acpleiilcd945dea.jpg',
  '757':'https://minioread.taiwu.com/property/estate/estateFile/2025-5-8/九街坊757门_1746669333254.jpg',
  '785':'https://minioread.taiwu.com/property/estate/estateFile/2025-5-8/金杨路785弄门_1746669357824.jpg'
};

// 模型横向为进门时的右侧，纵向为从金杨路走向小区。
export function gatePoint(gate,right,inside){
  const [dx,dz]=gate.inward;
  return [gate.p[0]-dz*right+dx*inside,gate.p[1]+dx*right+dz*inside];
}
export function gateView(gate){
  const is757=gate.id==='757';
  const is685=gate.id==='685';
  const [x,z]=gatePoint(gate,is757?2.60:is685?-1.8:1.4,is757?-5.2:is685?-11:-6.3);
  const target=gatePoint(gate,is757?2.34:is685?-.4:1.8,1.6);
  return {id:is757?'jiufang':'jiufang-'+gate.id,name:'金杨路 '+gate.id+' 弄入口',
    hint:is757?'沿金杨路找灰石金字的“九街坊”，从旁边的人行口进小区。':is685?'看竖排弄号、左侧理发店和临街门房。':'看横排金字石墙，往右走可看镂空花栏。',x,z,
    heading:Math.atan2(target[0]-x,z-target[1]),tilt:.045,fov:66,cleanView:true};
}
export async function addGate757(group,world,gate){
  const {scene:model}=await new GLTFLoader().loadAsync(new URL('../../data/jiufang-gate/gate757.glb',import.meta.url).href);
  model.name='金杨路757弄 · 九街坊石牌与门房';
  model.position.set(gate.p[0],.14,gate.p[1]);
  model.rotation.y=Math.atan2(-gate.inward[0],-gate.inward[1]);
  model.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;}});
  group.add(model);
  world.landmarkObstacles??=[];
  // 碰撞与导出的米制几何共用上述局部轴；净空的机动车道和人行入口可通行。
  for(const [id,x,y,w,d,h] of [
    ['guard',-4.13,.8,4.1,2.8,2.95],['stone',6.33,.18,4.35,.44,2.1],
    ['stone-bed',6.35,-.42,4.4,.64,.45],['divider',1.72,.23,.58,2.29,1.55],
    ['card',3.96,.57,.2,.24,1.40],['notice',1.04,-1.03,1.46,.11,1.5],
    ['parking',.97,.38,.39,.44,1.27]]){
    const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>gatePoint(gate,x+a*w/2,y+b*d/2));
    world.landmarkObstacles.push({id:'jiufang-757-'+id,height:h+.14,footprint});
  }
  return model;
}
