// 根据球图横向像素观测多栋地标，在地图天桥中心线上拟合相机平面位置与中心朝向。
// 文件内始终保留采集者的原始经纬度。平面与高程的误差来源见 docs/STREETVIEW.md。
import {readFile,writeFile} from 'node:fs/promises';

const worldPath=new URL('../public/data/world.json',import.meta.url);
const catalogPath=new URL('../public/data/streetview/index.json',import.meta.url);
const world=JSON.parse(await readFile(worldPath,'utf8'));
const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
const deg=180/Math.PI;
const wrap=angle=>(angle%360+360)%360;
const shortest=angle=>wrap(angle+180)-180;
const observed=[
  {name:'东方明珠塔心',position:world.landmarks.find(l=>l.type==='pearl').position,f:[.086,.144,.960]},
  {name:'国金中心二期',position:world.buildings.find(b=>b.id==='w423304682').position,f:[.465,.617,.506]},
  {name:'汇丰银行大楼',position:world.buildings.find(b=>b.id==='w164968674').position,f:[.538,.690,.610]},
  {name:'浦东海关圆塔',position:world.buildingParts.find(b=>b.id==='part165166861').position,f:[.814,.921,.810]},
  {name:'环岛中心花坛',position:[-178.3,26],f:[.450,.755,null]},
  {name:'中银大厦塔身',position:world.buildingParts.find(b=>b.id==='part164957792').position,f:[.375,.500,.359]}
];
const walks=['w48876367','w104439072'].map(id=>world.roads.find(r=>r.id===id));
function fit(anchors){
  let best=null;
  for(const walk of walks)for(let k=1;k<walk.points.length;k++){
    const a=walk.points[k-1],b=walk.points[k];
    const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.18));
    for(let j=0;j<=n;j++){
      const x=a[0]+j/n*(b[0]-a[0]),z=a[1]+j/n*(b[1]-a[1]);
      const offsets=anchors.map(anchor=>Math.atan2(anchor.position[0]-x,z-anchor.position[1])*deg-anchor.yaw);
      const north=wrap(Math.atan2(offsets.reduce((s,o)=>s+Math.sin(o/deg),0),offsets.reduce((s,o)=>s+Math.cos(o/deg),0))*deg);
      const errors=offsets.map(o=>shortest(o-north));
      const rms=Math.sqrt(errors.reduce((s,n)=>s+n*n,0)/errors.length);
      if(!best||rms<best.rms)best={x,z,north,rms,errors,way:walk.id};
    }
  }
  return best;
}
const round=v=>Number(v.toFixed(2));
for(const p of catalog.points.filter(p=>p.track==='circle'&&p.kind==='sphere')){
  const i=p.sequenceIndex;
  const anchors=observed.filter(a=>a.f[i]!=null).map(a=>({name:a.name,position:a.position,yaw:(a.f[i]-.5)*360}));
  const result=fit(anchors);
  const leaveOneOut=anchors.map((_,j)=>fit(anchors.filter((_,k)=>j!==k)));
  const variation=Math.max(...leaveOneOut.map(v=>Math.hypot(v.x-result.x,v.z-result.z)));
  const source=p.captureCoordinates??{lon:p.lon,lat:p.lat,x:p.x,z:p.z};
  p.captureCoordinates=source;p.x=round(result.x);p.z=round(result.z);
  p.lon=Number((world.meta.origin.lon+p.x/(111320*Math.cos(world.meta.origin.lat/deg))).toFixed(7));
  p.lat=Number((world.meta.origin.lat-p.z/110540).toFixed(7));
  p.bridgeWayId=result.way;p.level='bridge';p.northOffset=round(result.north);p.heading=Number((wrap(p.northOffset+p.yaw)/deg).toFixed(5));
  p.calibration={method:'多地标水平角拟合至开放街图天桥中心线',rmsDegrees:round(result.rms),maxDegrees:round(Math.max(...result.errors.map(Math.abs))),
    sourceDisplacementM:round(Math.hypot(p.x-source.x,p.z-source.z)),leaveOneOutMaxShiftM:round(variation),
    anchors:anchors.map((a,j)=>({name:a.name,yawDegrees:round(a.yaw),residualDegrees:round(result.errors[j])}))};
  console.log(p.id,p.bridgeWayId,p.x,p.z,p.northOffset,p.calibration.rmsDegrees,p.calibration.leaveOneOutMaxShiftM,p.calibration.sourceDisplacementM);
}
await writeFile(catalogPath,JSON.stringify(catalog,null,1)+'\n');
