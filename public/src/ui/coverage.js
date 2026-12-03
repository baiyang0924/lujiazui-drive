const siteTextures=new Map([
  ['w164957811','中银大厦实拍幕墙'],['w165166879','浦东海关实拍石材窗列'],
  ['w164968674','国金中心实拍幕墙'],['w423304682','国金中心实拍幕墙'],
  ['w40778072','国际会议中心双球与柱廊实拍取样']
]);
export function coverageIndex(world){
  const photographed=new Map(siteTextures);
  for(const front of world.photoFronts||[])photographed.set(front.userData.building,'可查到原图的实拍立面');
  for(const [id,info] of world.facadeInfo||[])if(info.key==='tomson-balcony')photographed.set(id,info.source);
  const sampledRoads=new Set(Object.entries(world.roadSurface?.roadMaterial||{}).filter(([,v])=>['ring','east','junction','avenue'].includes(v)).map(([id])=>id));
  return {photographed,sampledRoads};
}
export function describeBuilding(world,b,index){
  const survey=world.jiufangBuildings?.get(b.id),facade=world.jiufangFacades?.get(b.id);
  let material=facade?[facade.modelLabel,facade.evidence,facade.roofEvidence].filter(Boolean).join('。'):index.photographed.get(b.id)||world.facadeInfo?.get(b.id)?.source||'建筑模型或按类别匹配的外墙材料';
  const roofRecord=world.jiufangRoofImagery?.buildings?.[b.id];
  if(roofRecord||world.aerialRoofIds?.has(b.id))material+='。屋顶使用这栋楼的 2026 年航片，已按檐口对位';
  const withheld=world.jiufangRoofImagery?.withheld?.[b.id];
  if(withheld)material+='。此栋屋顶航片未通过对位，保留原模型';
  const observation = facade?.onlineObservation;
  if (observation?.note && !material.includes(observation.note)) material += '。对应机位可见：' + observation.note;
  const geometry=survey?.geometrySource|| (b.geometrySource?.includes('8174931')?'Overture / 东亚建筑数据集的卫星轮廓':b.geometrySource||(b.gers?'Overture 建筑轮廓':'OpenStreetMap 建筑轮廓'));
  const height=({height:'地图高度记录',levels:'地图楼层数换算',estimate:'建筑类型估高','photo estimate':'现场照片估高','CNBH 2020':'2020 年 10 米栅格遥感估高'})[b.heightSource]||b.heightSource;
  const share=typeof survey?.roofShare==='number'?' · 1 米遥感建筑类别占比 '+Math.round(survey.roofShare*100)+'%':'';
  return [b.name||world.facadeInfo?.get(b.id)?.estate||(survey?'九街坊建筑 · '+b.id:'未具名建筑'),
    geometry+' · '+b.height+' 米'+(height?'（'+height+'）':'')+share+(survey?.action?' · '+survey.action:''),material];
}
