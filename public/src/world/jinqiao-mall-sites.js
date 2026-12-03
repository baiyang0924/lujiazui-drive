// 金桥路／张杨路的两座商业体。米制坐标沿用陆家嘴世界原点。
export const lifeHubBuildings = [
  [1,'w275404650',18.2], [2,'w275404651',16.5], [3,'w275404653',17.5],
  [5,'jy-ca0b2456-13b1-46fb-b830-36e37d783ee6',9.0], [6,'w275404656',16.4],
  [7,'w275404655',14.2], [8,'w275404652',17], [9,'w275404657',7.0],
  [10,'w275404658',6.7], [11,'w275404740',6.8], [12,'w275404741',10.8]
];
export const bridgeIds=['w275404654','w275404744'];
const formerJiujin=[
  'jy-3d44a893-69b8-4568-bb32-6790e7682259','jy-3a023acf-664f-4234-97e9-575d631afdc4',
  'jy-ab4e621b-e5aa-4fcc-aec4-851b0f0b1f3e','jy-dbf40160-929c-46ad-b7bf-97631dc5be14'
];
export const jinqiaoMallRetiredIds=[...bridgeIds,...formerJiujin];
export const jiujinId='jinqiao-jiujin-podium', jiujinTowerId='jinqiao-jiujin-tower';
export const officeId='jinqiao-lifehub-6-tower';
export const courtPhoto='https://commons.wikimedia.org/wiki/File:金橋國際廣場.jpg';
export const stonePhoto='https://kartaview.org/details/1298871/2127/track-info';
export const jiujinStreet='https://map.baidu.com/@13535204.11,3644481.57,21z,87t,-135h#panoid=09000300122002201122358103K&panotype=street&heading=135&pitch=0&pid=09000300122002201122358103K';
export const lifeHubStreet='https://map.baidu.com/@13535111.3,3644421.8,21z,87t,-330h#panoid=09000300122002201123077303K&panotype=street&heading=330&pitch=0&pid=09000300122002201123077303K';
// 久金：由用地 w727187877 的道路、退界位置和斜切入口对位，轮廓与高度是估计值。
const jiujinPodium=[[7457.7,-1879.3],[7488.3,-1919.0],[7504,-1921],[7534,-1936],
  [7585,-1921],[7615.4,-1911.5],[7608.8,-1881.65],[7582,-1879.9],[7540,-1863.7],
  [7510,-1844.8],[7499,-1844.5],[7472,-1867]];
// 2026 影像的楼顶有倾倒。先从连续的窗墙估计屋檐至地面的位移，再回投塔身。
// 久金的两翼在东南侧内凹，6座单独的条形办公室落在商业裙楼上。
const jiujinTower=[[7490.6, -1875.7], [7518.4, -1902.9], [7531.2, -1909.1], [7542.8, -1910.1], [7576.0, -1899.1], [7571.4, -1877.5], [7553.0, -1881.1], [7541.4, -1884.7], [7538.4, -1891.7], [7529.2, -1887.3], [7529.4, -1878.7], [7510.2, -1860.1]];
const officeTower=[[7320.53, -1899.3], [7355.2, -1928.63], [7377.87, -1907.63], [7340.2, -1875.97]];
const additions=[
  [jiujinId,'久金广场',[7533,-1897],jiujinPodium,17.4,0],
  [jiujinTowerId,'久金广场 · 转角塔楼',[7531,-1904],jiujinTower,43.8,17.4],
  [officeId,'金桥国际商业广场 · 6座办公楼',[7347,-1900],officeTower,43.4,16.4]
];

const innerStreet='https://sh.people.com.cn/n2/2020/1009/c134768-34338697.html';
const references={
  [jiujinId]:[
    {name:'石材供应方的入口近照 · 楣板和历史店招',url:'https://www.easyjobmaterials.com/cases/detail/id/28.html'},
    {name:'久金广场张杨路正门 · 在线全景',url:jiujinStreet}
  ],
  [officeId]:[{name:'华为官网 · 六座办公楼楼层地址',url:'https://consumer.huawei.com/cn/support/service-center/detail/c32359004/'}],
  w275404653:[{name:'张杨路望向金桥国际主广场 · 在线全景',url:lifeHubStreet},{name:'内街彩色商业楼现场',url:innerStreet}],
  w275404655:[{name:'内街活动现场 · 钟楼立面与相邻商铺',url:innerStreet}],
  'jy-ca0b2456-13b1-46fb-b830-36e37d783ee6':[{name:'内街活动现场 · 白色商业门廊',url:innerStreet}]
};

export function prepareJinqiaoMalls(world){
  const byId=new Map(world.buildings.map(b=>[b.id,b]));
  // 连桥对应的旧轮廓只用于桥面。移除地面体块后行人可以在桥下穿过。
  world.jinqiaoMallBridges??=bridgeIds.map(id=>byId.get(id)?.footprint).filter(Boolean);
  const retired=new Set(jinqiaoMallRetiredIds);
  world.buildings=world.buildings.filter(b=>!retired.has(b.id));
  for(const [number,id,height] of lifeHubBuildings){
    const b=byId.get(id);
    if(b){
      Object.assign(b,{name:'金桥国际商业广场 · '+number+'座',height,type:'retail',
        heightSource:'参考楼号示意图、现场影像和层数估计；6座上部办公楼单独建模'});
    }
  }
  for(const [id,name,position,footprint,height,minHeight] of additions){
    if(!byId.has(id))world.buildings.push({id,name,type:minHeight?'commercial':'retail',position,footprint,holes:[],height,minHeight,
      geometrySource:'OSM 商业地块、现场照片和楼层轮廓对位，边线近似',
      heightSource:'现场影像中窗轴、层间和相邻建筑比例估计'});
  }
  for(const b of world.buildings)if(references[b.id])b.facadeReferences=references[b.id];
  const pois=[
    ['jinqiao-jiujin-door','久金广场 · 张杨路主入口',[7518.7,-1930.1],jiujinId],
    ['jinqiao-lifehub-clock','金桥国际 · 七座钟楼',[7312,-1994.8],'w275404655'],
    ['jinqiao-lifehub-plaza','金桥国际 · 张杨路入口广场',[7390,-1935],'w275404653']
  ];
  const ids=new Set((world.pois??=[]).map(p=>p.id));
  for(const [id,name,position,buildingId] of pois)if(!ids.has(id))world.pois.push({id,name,position,buildingId,category:'mall',subcategory:'entrance'});
  return [...lifeHubBuildings.map(([,id])=>id),...additions.map(([id])=>id),...jinqiaoMallRetiredIds];
}

function view(id,name,hint,[x,z],[tx,tz],tilt,fov){
  return {id,name,hint,x,z,heading:Math.atan2(tx-x,z-tz),tilt,fov,cleanView:true};
}
export const jinqiaoMallViewpoints=[
  {...view('jinqiao-lifehub','金桥国际 · 七座钟楼','对照方钟、波司登玻璃转角和右侧紫红色自行车广告',
    [7335.11093,-1997.12618],[7310.14,-1995.99],.08726646,100.51),
    get tilt(){return (this.fov/2-45.255)*Math.PI/180;},
    get fov(){
      const aspect=(globalThis.innerWidth||1000)/(globalThis.innerHeight||1333);
      return Math.min(100.51,2*Math.atan(Math.tan(47*Math.PI/180)/aspect)*180/Math.PI);
    }},
  view('jinqiao-jiujin','久金广场 · 张杨路正门','斜切入口的大屏、雨棚与石材塔楼；越过张杨路可到金桥国际',
    [7483.3,-1966.4],[7520,-1928.8],-.33,70),
  view('jinqiao-lifehub-entry','金桥国际 · 张杨路入口','从商场一侧人行道进入广场，可以走到七座钟楼',
    [7413,-1923],[7385,-1951],-.065,71)
];