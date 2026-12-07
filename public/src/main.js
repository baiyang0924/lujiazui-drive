import * as THREE from '../vendor/three.module.js';
import {buildCity} from './world/scene.js';
import {cornerBlockId,cornerPodiumId} from './world/jiufang-corner-block.js';
import {createController} from './player/controller.js';
import {preloadWalker} from './player/models.js';
import {categories, filters, profiles, glyph, dist, nearestRoad, targetFor, headingName, routePointReached, boundaryDistance} from './ui/atlas.js';
import {createAerial} from './ui/aerial.js';
import {coverageIndex,describeBuilding} from './ui/coverage.js';
import {insideRing} from './player/collision.js';
import {drawMap} from './ui/map.js';
import {loadStreetCatalog} from './ui/streetview.js';
import {installLocalTravel,readTravelRequest,rememberTravelRequest} from './ui/travel-map.js';
import {wgsToWorld,worldToWgs} from './ui/coordinates.js';
import {jinyangViewpoints} from './ui/jinyang-views.js';
import {createStreetPass} from './world/contact-shading.js';
import {streetReflections} from './world/street-reflections.js';
import {createAerialGround} from './world/aerial-ground.js';
import {connectDistricts} from './world/travel-world.js';
import {jinqiaoMallViewpoints} from './world/jinqiao-malls.js';
import {retailViewpoints} from './world/jiufang-retail.js';
import {gateView,gatePhotos,gateAlbum} from './world/jiufang-gate.js';
import {boundsOfParcel,inParcelMap,baiduPosition,externalLink,highwaySpot} from './ui/jiufang-guide.js';

import {nearestPanorama, panoramaForBuilding, panoramaUrl, showPublicPanorama} from './ui/online-street.js';

const $=id=>document.getElementById(id);
const canvas=$('scene'), modal=$('dialog'), body=$('modalBody');
let world, renderer, scene, camera, controller, namedRoads, targets;
const buildingsWithPhotos = new WeakMap();
let settings={photos:[],panoKey:''}, view='title', panel='', objective=null, filter='all', nearby=[], currentBuilding=null;
let lastFrame=0, lastHud=0, elapsed=0, toastTimer, cleanupPanel=()=>{}, goals={};
let onlinePoints = [];
let streetPass, reflections, aerialGround, showOrtho=true;
let guide, aerial, river, travelWorld, streetCatalog, landmarkPhotos=[],travelOrder=0;
const stateNow=()=>view==='air'?aerial.getState():controller.getState();
const mapAt=s=>travelWorld.districtAt(s.x,s.z).world;
const activeTags=new Map();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const order=['pearl','jinmao','swfc','shanghai'];
try{goals=JSON.parse(localStorage.getItem('lujiazui-practice-v1'))||{};}catch{}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;}
function button(txt,fn,cls='plain'){const n=el('button',cls,txt);n.addEventListener('click',fn);return n;}
function toast(txt){$('toast').textContent=txt;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3000);}
function open(title,key,kicker=''){
  cleanupPanel();cleanupPanel=()=>{};panel=key;
  controller?.setActive(false);aerial?.clear(); modal.className=key==='map'?'map':'';
  $('modalTitle').textContent=title;$('modalKicker').textContent=kicker;body.replaceChildren();
  if(!modal.open)modal.showModal();
}
function close(){
  if(!modal.open)return;cleanupPanel();cleanupPanel=()=>{};modal.close();panel='';
  if(view==='play'&&controller){controller.setActive(true);canvas.focus({preventScroll:true});}
}
$('closeBtn').onclick=close;
modal.addEventListener('cancel',e=>{e.preventDefault();close();});
modal.addEventListener('click',e=>{const r=modal.getBoundingClientRect();if(e.target===modal&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))close();});
function play(){
  if(!controller)return;
  close();view='play';document.body.dataset.view=view;controller.setActive(true);canvas.focus();lastHud=-1000;
}
function explore(){aerial?.stop();play();toast(controller.getState().canInteract?'按 W A S D 移动，拖动画面看四周。在车旁按 F 上车。':'按 W A S D 移动。按 R 可回到安全街道并找到你的车。');}
function toggleAerial(){
  if(view==='air'){aerial.stop();play();return;}
  if(view!=='play')return;
  close();if(objective)objective.usedHint=true;controller.setActive(false);view='air';document.body.dataset.view='air';aerial.start(controller.getState());canvas.focus();lastHud=-1000;
}
$('nadirBtn').onclick=()=>aerial?.toggleNadir();
$('orthoToggle').onclick=()=>{showOrtho=!showOrtho;$('orthoToggle').setAttribute('aria-pressed',String(showOrtho));$('orthoToggle').textContent=showOrtho?'航拍地面 · 开':'航拍地面 · 关';};
$('backToStreet').onclick=toggleAerial;$('droneBtn').onclick=toggleAerial;$('landDrone').onclick=landDrone;
function title(){close();aerial?.stop();objective=null;controller.setActive(false);view='title';document.body.dataset.view=view;lastHud=-1000;resize();}
const viewpoints=[
  {id:'jinyang',name:'金桥路地铁站 2 号口',hint:'从张杨北路地铁口出发，往金杨第一商城走',...place(121.577569,31.258811),heading:.77,tilt:-.065,fov:67,cleanView:true},

  {id:'dongchang',name:'东昌路住宅底商',hint:'沿东昌新村的临街店面走，找米线店和便利店',x:846.1,z:674,heading:-.42,level:0,tilt:-.052,fov:58,cleanView:true},
  {id:'roads',name:'世纪大道西行车道',hint:'从陆家嘴环路路口沿林荫大道向环岛走',x:265.17,z:185.15,heading:-1.14,level:0,tilt:-.05,fov:73,cleanView:true},
  {id:'tunnel',name:'银城中路下穿车道',hint:'在南行入口开车，经地道返回街面',x:231.15,z:-76.11,heading:Math.atan2(-4.34,-5.08),level:0,drive:true,cleanView:true},
  {id:'gantry',name:'东泰路地道指路门架',hint:'对照驾驶员实拍的三块指示牌，辨认地道入口和地面分流',x:468.94,z:634.5,heading:1.22,level:0,tilt:-.078,fov:57,cleanView:true},
  {id:'skyway',name:'世纪大道空中连廊',hint:'上桥辨认玻璃雨棚、车道和三件套',x:368.07,z:293.98,heading:-1.13,level:7.2,tilt:-.1,fov:70,cleanView:true},
  {id:'station',name:'陆家嘴站一号口',hint:'沿真实出入口的位置下楼，走到地下通道',x:-82.39,z:-24.42,heading:Math.atan2(5.67,-2.1),level:0,tilt:.02,fov:70,cleanView:true},
  {id:'convention',name:'国际会议中心双球',hint:'沿岸看双球、柱廊和玻璃幕墙',x:-613,z:-153,heading:2.217,level:0,tilt:-.26,fov:86,cleanView:true},
  {id:'river',name:'滨江步道',hint:'面向黄浦江和对岸的海关钟楼',x:-681.8,z:118,heading:-1.744,level:0,tilt:-.022,fov:54},
  {id:'bridge',name:'明珠环桥面',hint:'俯看环岛，再沿楼梯走到街面',x:-163.11,z:93.11,heading:-.39,level:7.2,tilt:-.24},
  {id:'ferry',name:'东金线渡口附近',hint:'从浦东岸看渡船沿航道驶向外滩',x:-366,z:529,heading:-2.708,level:0,tilt:-.018,fov:51},
  {id:'homes',name:'汤臣一品滨江侧',hint:'从西侧辨认成排阳台和浅色塔冠',cleanView:true,x:-210,z:643,heading:1.07,level:0,tilt:-.50,fov:74},
  {id:'facades',name:'正大广场环岛正门',hint:'站在明珠环看商场正门和双屏，沿桥可步行',x:-137.29,z:74.4,heading:-2.0623,level:7.2,tilt:-.1478,fov:45,cleanView:true,thirdPerson:true},
  {id:'storefront',name:'正大广场东侧',hint:'沿街辨认影院窗带、入口和商场转角',cleanView:true,x:-166,z:155,heading:-1.88,level:0,tilt:-.13,fov:68,thirdPerson:true},
  {id:'ifc',name:'国金中心沿街商铺',hint:'观察银城中路的玻璃橱窗与转角',cleanView:true,x:105,z:274,heading:-1.55,level:0,tilt:-.15,fov:68},
  {id:'aquarium',name:'上海海洋水族馆',hint:'从陆家嘴环路辨认墙上的鱼群和入口',cleanView:true,x:-116.5,z:-197.7,heading:.88,level:0,tilt:-.32,fov:70},
  {id:'museum',name:'浦东美术馆东侧',hint:'看浅色石墙、长窗和标志塔',cleanView:true,x:-510.9,z:-2.9,heading:-2.105,level:0,tilt:-.30,fov:69},
  {id:'towers',name:'花园石桥路',hint:'在东泰路口抬头辨认三件套',x:399.4,z:467,heading:-.81,level:0,tilt:-.52},
];
function place(lon,lat){const [x,z]=wgsToWorld(lon,lat);return {x,z};}
function flyAt(x,z,heading,altitude,tilt){
  close();controller.setActive(false);view='air';document.body.dataset.view=view;
  aerial.start({x,z,heading,altitude,tilt});canvas.focus();lastHud=-1000;
}
async function travelTo({lon,lat,mode},heading=stateNow().heading){
  const task=++travelOrder,[x,z]=wgsToWorld(lon,lat);
  if(objective)objective.usedHint=true;
  try{await travelWorld.ready(x,z);}catch{if(task===travelOrder)toast('该位置的本地地图未能读取，请再试一次。');return false;}
  if(task!==travelOrder)return false;
  if(mode==='drone'){flyAt(x,z,heading,travelWorld.flightHeight(x,z));return true;}
  const angles=16;
  for(const radius of [0,1,3,6,12,24]){
    for(let i=0;i<(radius?angles:1);i++){
      const a=i*2*Math.PI/angles;
      if(controller.locate(x+Math.sin(a)*radius,z+Math.cos(a)*radius,heading,0,0,70)){
        aerial.stop();play();hud();
        if(radius)toast('已落在标点旁 '+radius+' 米的可通行地面。');
        return true;
      }
    }
  }
  const spot=world.travelCollision.findParking(x,z,heading,{maxDistance:90,roadOnly:true});
  if(spot&&controller.locate(spot.x,spot.z,heading)){
    aerial.stop();play();hud();toast('已落在距标点 '+Math.round(Math.hypot(x-spot.x,z-spot.z))+' 米的街道。');return true;
  }
  flyAt(x,z,heading,travelWorld.flightHeight(x,z));toast('标点附近没有可落脚的地面，已到达标点正上方。');return true;
}
function landDrone(){
  const s=aerial.getState(),[lon,lat]=worldToWgs(s.x,s.z);
  return travelTo({lon,lat,mode:'walk'},s.heading);
}
function visitSpot(spot){
  if(!controller){toast('三维城区仍在载入，请稍候。');return false;}
  if(objective)objective.usedHint=true;
  if(spot.altitude){flyAt(spot.x,spot.z,spot.heading,spot.altitude,spot.tilt);return true;}
  if(spot.drive){
    if(!controller.startRoadDrive(spot.x,spot.z,spot.heading,spot.level)){toast('该机位未找到可停靠的高架车道。');return false;}
    if(view==='air')aerial.stop();
    if(spot.cleanView)filter='none';
    play();hud();return true;
  }
  let found=null;
  // 街景定位可能在楼内或江面边缘。只在机位附近校正，超出范围清楚提示。
  for(const radius of [0,1.8,4,8,12]){
    const count=radius?12:1;
    for(let i=0;i<count&&!found;i++){
      const angle=2*Math.PI*i/count;
      const x=spot.x+Math.sin(angle)*radius,z=spot.z+Math.cos(angle)*radius;
      found=controller.locate(x,z,spot.heading??0,spot.level??0,spot.tilt??0,spot.fov);
    }
    if(found)break;
  }
  if(!found){toast('这个拍摄位置位于当前步行范围外，可继续查看实景。');return false;}
  if(view==='air')aerial.stop();
  if(spot.cleanView)filter='none';
  play();
  if(spot.thirdPerson){controller.toggleEye();controller.look(0,((spot.tilt??0)-.03)/.0032);}
  hud();return true;
}
function viewpointsMenu(){
  open('选择街面机位','viewpoints');
  for(const spot of viewpoints){
    const b=button('',()=>visitSpot(spot),'choice');
    const label=el('span');label.append(el('strong','',spot.name),el('small','',spot.hint));b.append(label,el('b','action-text','到这里'));body.append(b);
  }
}
const comparisonCamera=new THREE.PerspectiveCamera();
function renderComparison(output,pose){
  if(!controller||!scene||!output.isConnected)return false;
  const rect=output.getBoundingClientRect();if(rect.width<1||rect.height<1)return false;
  const width=Math.round(rect.width*renderer.getPixelRatio()),height=Math.round(rect.height*renderer.getPixelRatio());
  if(output.width!==width||output.height!==height){output.width=width;output.height=height;}
  comparisonCamera.aspect=width/height;
  comparisonCamera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(pose.hfov/2)/comparisonCamera.aspect));
  comparisonCamera.near=.12;comparisonCamera.far=9000;
  comparisonCamera.position.set(pose.x,pose.eyeY,pose.z);
  comparisonCamera.rotation.set(pose.pitch,-pose.heading,0,'YXZ');
  comparisonCamera.updateProjectionMatrix();
  aerialGround?.hide();
  travelWorld?.update(pose.x,pose.z,renderer,pose.eyeY);
  river?.update(0,comparisonCamera);
  const oldSize=renderer.getSize(new THREE.Vector2());
  try {
    renderer.setSize(rect.width,rect.height,false);
    streetPass(scene,comparisonCamera,pose.eyeY<35);
    output.getContext('2d').drawImage(canvas,0,0,width,height);
  } finally {renderer.setSize(oldSize.x,oldSize.y,false);}
  return true;
}
async function realStreets(initialId,startComparing=false){
  if(objective)objective.usedHint=true;
  open('实景认路','streets');modal.className='streets';const box=el('div');body.append(box);
  try{
    const mod=await import('./ui/streetview.js');if(!box.isConnected)return;
    const dispose=await mod.showStreetView(box,{world,state:view==='title'?null:controller?.getState(),initialId,renderComparison,startComparing,cityTravel:true,
      getPhotoPose:p=>{if(p.comparison){
        const q=p.comparison,d=Math.PI/180;
        return {x:q.x,z:q.z,eyeY:q.eyeY,heading:q.headingDegrees*d,pitch:q.pitchDegrees*d,hfov:q.hfovDegrees*d};
      }const spot=viewpoints.find(s=>s.id===p.id)||(p.id==='jinyang-exit-2'&&viewpoints[0]);
        return spot?{x:spot.x,z:spot.z,eyeY:1.68,heading:spot.heading,pitch:-(spot.tilt??0),hfov:(spot.hfovDegrees??70)*Math.PI/180}:null;},
      onLocate:p=>{
        const section=streetCatalog?.points?.find(i=>i.id===p.id);
        if(section?.walkable===false){const [lon,lat]=worldToWgs(p.x,p.z);return travelTo({lon,lat,mode:'walk'},p.heading??0);}
        const fov=p.hfov?THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(p.hfov/2)/(innerWidth/innerHeight))):undefined;
        const facing=viewpoints.find(spot=>spot.id===p.id)||(p.id==='jinyang-exit-2'&&viewpoints[0]);
        return visitSpot({...p,x:facing?.x??p.x,z:facing?.z??p.z,heading:facing?.heading??p.heading,drive:facing?.drive,level:facing?.level??(p.level==='bridge'||section?.level==='bridge'?7.2:0),tilt:facing?.tilt??-(p.pitch||0),fov:facing?.fov??fov});
      }});
    if(!box.isConnected){dispose?.();return;}cleanupPanel=dispose||(()=>{});
  }catch(error){if(box.isConnected)box.append(el('p','dialog-text','未能加载本地实拍资料。'),el('p','muted',error.message));}
}
$('realBtn').onclick=()=>realStreets('kv-1188115489');$('realNearbyBtn').onclick=nearbyStreets;$('viewpointsBtn').onclick=viewpointsMenu;
$('jinyangBtn').onclick=()=>visitSpot(viewpoints[0]);
$('splatModeBtn').onclick=()=>{
  const {x,z}=controller.getState();
  const nearest=[['estate',7565,-1665],['jiujin',7535,-1892],['lifehub',7282,-1977]]
    .sort((a,b)=>Math.hypot(x-a[1],z-a[2])-Math.hypot(x-b[1],z-b[2]))[0];
  location.href='/splats/index.html?site='+nearest[0];
};
$('mallStartBtn').onclick=()=>{open('选择商场机位','mall');for(const spot of jinqiaoMallViewpoints){const b=button('',()=>visitSpot(spot),'choice');const label=el('span');label.append(el('strong','',spot.name),el('small','',spot.hint));b.append(label,el('b','action-text','到这里'));body.append(b);}};
$('airStartBtn').onclick=()=>visitSpot(viewpoints.find(p=>p.id==='jinqiao-air'));
$('kfcBtn').onclick=()=>visitSpot(retailViewpoints.find(p=>p.id==='jiufang-kfc'));
$('jiufangBtn').onclick=()=>visitSpot(viewpoints.find(p=>p.id==='jiufang'));
$('summonBtn').onclick=()=>{controller.summonCar();hud();};
$('dongchangBtn').onclick=()=>visitSpot(viewpoints.find(p=>p.id==='dongchang'));
$('facadesBtn').onclick=()=>visitSpot(viewpoints.find(p=>p.id==='facades'));
$('eyeBtn').onclick=()=>controller.toggleEye();
function help(){
  open('操作帮助','help','城市漫游');
  const dl=el('dl','keytable');
  const rows=[['W A S D / 方向键','步行移动，驾驶时前进、倒车或转向'],['拖动画面','转动视角，抬头看地标'],['Shift / 空格','步行时奔跑或跳跃，车内按空格手刹'],['F','在车旁上车，或从车内下车'],['M / E','查看城区地图，或查看附近地点'],['Tab','切换地点标签类别，可隐藏标签'],['R','回到最近的安全道路，车停在身旁'],['P','无人机起飞，再按回到人物。WASD 飞行，E / Q 升降，Shift 加速，滚轮调速，L 在当前位置落地'],['G','在附近可行车道路召车并坐进驾驶座'],['Esc / F1','暂停、关闭面板或查看操作帮助']];
  rows.push(['C','步行时切换平视与第三人称视角'],['街面机位','直接到肯德基、商城路口、三个弄口或陆家嘴地标']);
  rows.push(['V','查看附近离线实拍或进入百度在线全景，可并排看同一机位的三维街面']);
  if(settings.photos.length||world?.pois.some(p=>p.photo))rows.push(['Q','查看附近地点有来源的照片']);
  for(const [a,b] of rows)dl.append(el('dt','',a),el('dd','',b));body.append(dl);
}
function pause(){
  open('已暂停','pause','街区探索');const actions=el('div','actions');
  actions.append(button('继续漫游',close,'primary'),button('街区俯瞰',toggleAerial),button('认路练习',chooser),button('回到全景',title));body.append(actions);
}
function nearbyStreets(){
  const refs=gateReference(stateNow());
  const position = stateNow(), nearbyPoint = nearestPanorama(onlinePoints, position);
  if (!refs && !nearbyPoint) return realStreets();
  open(refs ? '门口实拍' : '路口实拍', 'streets');
  if (refs) body.append(refs);
  if (nearbyPoint) body.append(button('打开百度在线全景', () => panorama(), 'primary'));
  const here = mapAt(position);
  if (here.streetPhotos?.length) {
    const closest = here.streetPhotos.reduce((a,b) => dist([a.x,a.z],[position.x,position.z]) < dist([b.x,b.z],[position.x,position.z]) ? a : b);
    body.append(button('查看附近离线实拍', () => realStreets(closest.id), 'plain'));
  }
}
function gateReference(current){
  const gate=travelWorld?.jinyang.jiufangSurvey.gates.filter(g=>gatePhotos[g.id])
    .map(g=>({g,d:dist(g.p,[current.x,current.z])})).sort((a,b)=>a.d-b.d)[0];
  if(!gate||gate.d>48)return null;
  const section=el('div','facade-references');
  section.append(el('strong','','金杨路 '+gate.g.id+' 弄门口'),
    externalLink('打开门口实拍 ↗',gatePhotos[gate.g.id]),gate.g.id==='685' ? externalLink('原相册 · 我爱我家 ↗','https://m.5i5j.com/sh/xiaoqu/406452.html') : externalLink('原相册 · 太平洋房屋 ↗',gateAlbum),
    el('small','muted',gate.g.precision||'门口按实拍重建，构件尺寸为估算。'));
  return section;
}
function mapPanel(initialCoverage=false){
  if(!controller)return;
  if(panel==='map'){close();return;}
  const mapState=stateNow(),mapWorld=mapAt(mapState),mapPhotos=mapWorld.streetPhotos||[];
  open('城区地图','map',travelWorld.detailAt(mapState.x,mapState.z)?.name||'上海市域');const map=el('canvas','map-full');
  map.setAttribute('aria-label','真实城区道路、当前位置及地标示意图');
  const legend=el('div','map-legend');legend.append(el('span','legend-dot','▲ 你的位置'),el('span','legend-place','● 地标'),el('span','legend-car','■ 车辆'));
  if(objective?.hint)legend.append(el('span','legend-dot','◎ 目标路段'));
  legend.append(el('span','photo-legend','● 点击蓝点看实景'));body.append(map,legend);
  const parcel=mapWorld.jiufangSurvey&&boundsOfParcel(mapWorld.jiufangSurvey.ring);
  let focusParcel=Boolean(parcel&&inParcelMap(mapState,parcel));
  let markers=[],showCoverage=initialCoverage===true;
  const coverage=coverageIndex(mapWorld),summary=el('div','coverage-detail'),key=el('div','coverage-key');
  key.append(el('span','cv-photo','■ 含本楼实拍'),el('span','cv-standard','■ 轮廓与参考材质'),el('span','cv-survey','■ 遥感补录'),el('span','cv-review','┄ 待核轮廓'),el('span','cv-street','━ 本街路面取样'),el('span','cv-walk','━ 人行桥'),el('span','cv-tunnel','┄ 地下通道'));
  if(parcel)key.prepend(el('span','cv-gate-model','■ 门口实拍外形匹配'),el('span','cv-observed','■ 有本楼街景观察'),el('span','cv-street','━ 人行道护栏'),el('span','cv-photo','━ 已建围墙'),el('span','cv-review','┄ 街坊用地边界'));
  const notes=()=>{
    const photos=focusParcel?mapPhotos.filter(p=>inParcelMap(p,parcel)):mapPhotos;
    const buildings=focusParcel?mapWorld.buildings.filter(b=>mapWorld.jiufangBuildings.has(b.id)).length:mapWorld.buildings.length;
    summary.replaceChildren(el('strong','',(focusParcel?'九街坊 · ':'当前街区 ')+buildings+' 个建筑轮廓'),
      el('span','',photos.length+' 个离线实拍机位，其中 '+photos.filter(p=>p.kind==='sphere').length+' 个支持 360°。'+(mapWorld.jiufangSurvey?onlinePoints.filter(p=>!focusParcel||inParcelMap(p,parcel)).length+' 个百度在线机位。':'')+'点楼查看高度和外墙依据。'));
  };
  const toggle=button('查看资料覆盖',()=>{showCoverage=!showCoverage;refresh();});body.insertBefore(toggle,map);body.append(key,summary);
  if(parcel){
    const zoom=button(focusParcel?'查看整个金杨街区':'放大九街坊',()=>{
      focusParcel=!focusParcel;zoom.textContent=focusParcel?'查看整个金杨街区':'放大九街坊';refresh();
    });body.insertBefore(zoom,toggle);
  }
  const nearGate=gateReference(mapState);if(nearGate)body.append(nearGate);
  const refresh=()=>{key.hidden=summary.hidden=!showCoverage;toggle.textContent=showCoverage?'返回认路地图':'查看资料覆盖';toggle.setAttribute('aria-pressed',String(showCoverage));notes();draw();};
  const draw=()=>{markers=drawMap(map,mapWorld,stateNow(),{full:true,target:objective?.hint?objective.target.point:null,route:objective?.hint&&objective.guide?guide.points:null,photoPoints:mapPhotos,coverage:showCoverage?coverage:null,bounds:focusParcel?parcel:null})||[];};
  map.onclick=e=>{const r=map.getBoundingClientRect(),p=[e.clientX-r.left,e.clientY-r.top];let best=null,min=14;
    for(const m of markers){if(!m.screen)continue;const d=dist(m.screen,p);if(d<min){min=d;best=m;}}
    const hit=showCoverage&&markers.find(m=>m.screenRing&&insideRing(...p,m.screenRing));
    if(hit&&min>5){
      const [name,origin,material]=describeBuilding(mapWorld,hit.building,coverage);
      summary.replaceChildren(el('strong','',name),el('span','',origin),el('span','',material));
      appendBuildingView(summary, hit.building, mapWorld);
      appendBuildingPhotos(summary, hit.building, mapWorld);
    }
    else if(best)realStreets(best.id);
  };
  if(objective){objective.usedHint=true;if(objective.guide)body.append(el('p','muted','示范路线 · '+guide.streets.join(' → ')+' · 约 1 公里'));}
  const travel=installLocalTravel({canvas:map,world:mapWorld,getState:stateNow,photoPoints:mapPhotos,onTravel:travelTo,redraw:draw,getBounds:()=>focusParcel?parcel:null});
  const observer=new ResizeObserver(draw);observer.observe(map);cleanupPanel=()=>{observer.disconnect();travel.dispose();};refresh();
}
function chooser(){
  if(!world)return;open('选择要找的地标','practice','认路练习');body.append(el('p','dialog-text','先观察建筑的外形，再从街面找到它。独立练习默认收起地图和标签。想先熟悉路线，可以选上海中心并跟随示范。'));
  for(const l of world.landmarks){
    const row=button('',()=>detail(l),'choice');row.append(glyph(l.type));const t=el('span');t.append(el('strong','',profiles[l.type].short),el('small','',goals[l.type]?'已独立找到 '+goals[l.type]+' 次':'查看辨认线索'));row.append(t,el('b','action-text','选择'));body.append(row);
  }
}
function detail(l){
  open(l.name,'landmark','地标图鉴');const intro=el('p','dialog-text',profiles[l.type].hint);
  const row=el('div','choice');const t=el('span');t.append(el('strong','',l.height+' 米'),el('small','','临近道路 · '+targets.get(l.id).road.name));row.append(glyph(l.type),t);
  const photo=landmarkPhotos.find(item=>item.type===l.type);
  if(photo){
    const figure=el('figure','reference'), img=el('img');img.src=photo.url;img.alt=l.name+'的真实照片';figure.append(img);
    const caption=el('figcaption'), note=el('div','',photo.caption);
    const credit=el('a','',photo.author),license=el('a','',photo.license);
    credit.href=photo.source;license.href=photo.licenseUrl;
    for(const link of [credit,license]){link.target='_blank';link.rel='noreferrer';}
    caption.append(note,document.createTextNode(photo.captured.slice(0,4)+' 年实拍 · '),credit,document.createTextNode(' · '),license);
    figure.append(caption);body.append(figure);
  }
  const actions=el('div','actions');actions.append(button('出发找这栋楼',()=>beginPractice(l),'primary'));
  if(l.type==='shanghai'&&guide)actions.append(button('跟示范路线走',()=>beginPractice(l,true)));
  else actions.append(button('换一栋',chooser));
  body.append(row,intro,actions);
}
function beginPractice(l,guided=false){
  const target=targets.get(l.id);const s=controller.getState();
  if(guided){const [start,next]=guide.points;controller.teleport(...start,Math.atan2(next[0]-start[0],start[1]-next[1]));}
  else if(dist([s.x,s.z],target.point)<160){
    const other=world.landmarks.find(t=>t.type===(l.type==='pearl'?'shanghai':'pearl'));
    const entry=targets.get(other.id).point;controller.teleport(...entry);
  }
  objective={l,target,hint:guided,usedHint:guided,guide:guided};play();toast('练习开始，找到'+l.name+'旁的'+target.road.name+'。');hud();if(guided)mapPanel();
}
function finish(){
  const {l,target,hint,usedHint}=objective;objective=null;
  if(!hint&&!usedHint){goals[l.type]=(goals[l.type]||0)+1;try{localStorage.setItem('lujiazui-practice-v1',JSON.stringify(goals));}catch{}}
  open('找到'+profiles[l.type].short+'了','result','已抵达');
  body.append(el('p','dialog-text','你已到达'+target.road.name+'上的目标路段。'+profiles[l.type].hint),
    el('p','muted',!hint&&!usedHint?'这次独立认路已记入地标图鉴。':'再试一次，凭记忆找到这里。'));
  const a=el('div','actions');a.append(button('再找一栋',chooser,'primary'),button('继续漫游',close));body.append(a);
}
function info(){
  if(panel==='near'){close();return;}if(view!=='play')return;
  const building=currentBuilding?.b;
  const district=mapAt(stateNow());
  const entry=district.jiufangBuildings?.get(building?.id);
  open(building?.name||district.facadeInfo?.get(building?.id)?.estate||(entry?'金杨九街坊住宅':'附近地点'),'near', building?'楼内与周边':'街区探索');
  const gate=gateReference(stateNow());if(gate)body.append(gate);
  if(entry){const details=describeBuilding(district,building,coverageIndex(district));body.append(el('p','dialog-text',details[1]),el('p','muted',details[2]));}
  if(building){
    appendBuildingView(body, building, district);
    const hasPhotos = appendBuildingPhotos(body, building, district);
    if(!hasPhotos && world.facadeInfo?.has(building.id)){
      const record=world.facadeInfo.get(building.id);body.append(el('p','muted',record.source));
    }
    body.append(el('p','muted','地图中标在这栋建筑内的地点')); const entries=mapAt(stateNow()).pois.filter(p=>p.buildingId===building.id&&p.name!==building.name);
    if(entries.length)body.append(placeList(entries.map(p=>({p}))));
    else body.append(el('p','dialog-text','地图暂未收录楼内商户。'));
  }
  body.append(el('p','muted','你周围 180 米内的地点'));
  if(nearby.length)body.append(placeList(nearby.slice(0,14)));else body.append(el('p','dialog-text','附近暂无已收录的具名地点。'));
}
function placeList(rows){
  const list=el('ul','place-list');for(const {p,d} of rows){
    const li=el('li');li.append(el('span','',p.name),el('small','',(categories[p.category]||'地点')+(d==null?'':' · '+Math.round(d)+' 米')));list.append(li);
  }return list;
}
function photoFor(p){
  const file=settings.photos.find(n=>n.replace(/\.[^.]+$/,'')===p.name);
  if(file)return {url:'/data/user-photos/'+encodeURIComponent(file),source:'本机照片'};
  const remote=typeof p.photo==='string'?p.photo:p.photo?.url;
  if(remote&&/^https:\/\//.test(remote))return {url:remote,source:'高德地点照片'};
  return null;
}
function nearestPhoto(){return nearby.find(({p,d})=>d<=60&&photoFor(p));}
function photo(){
  if(panel==='photo'){close();return;}const found=nearestPhoto();if(!found)return;
  const detail=photoFor(found.p);open(found.p.name,'photo',detail.source);const img=el('img','photo');img.alt=found.p.name;img.src=detail.url;img.onerror=()=>img.replaceWith(el('p','dialog-text','照片暂时无法载入。'));body.append(img);
}
function appendBuildingPhotos(container, building, district) {
  const sources = new Map();
  if(district.jiufangRoofImagery?.buildings?.[building.id]||district.aerialRoofIds?.has(building.id)){
    sources.set('/data/aerial-ground/credits.html','这栋楼的屋顶航片与对位依据');
  }
  const gate = district.jiufangFacades?.get(building.id)?.photoMatch?.gate;
  if (gatePhotos[gate]) sources.set(gatePhotos[gate], gate + ' 弄现场照片 · 查看相邻楼面');
  for (const shot of district.photoFronts || []) {
    if (shot.userData.building === building.id) sources.set(shot.userData.source.url, shot.name);
  }
  for(const {name,url} of building.facadeReferences||[])sources.set(url,name);
  if (!sources.size) return false;
  const section=el('div','facade-references');
  section.append(el('p','muted','这栋楼的实拍依据'));
  for (const [url,name] of sources) section.append(externalLink(name + ' ↗',url));
  container.append(section);
  return true;
}
function appendBuildingView(container, building, district) {
  if (district !== travelWorld?.jinyang) return;
  const observed = district.jiufangFacades.get(building.id)?.onlineObservation;
  let match;
  if (observed) {
    const fields = new URLSearchParams(new URL(observed.url).hash.slice(1));
    const point = onlinePoints.find(p=>new URLSearchParams(new URL(p.url).hash.slice(1)).get('panoid')===fields.get('panoid'));
    if (point) match={point,heading:Number(fields.get('heading'))*Math.PI/180,distance:boundaryDistance([point.x,point.z],building.footprint)};
  }
  match ??= panoramaForBuilding(onlinePoints, building, travelWorld.districtAt(...building.position).collision);
  if (!match) return;
  match.targetName = building.name || '所选楼面';
  container.append(button('在全景中朝向这栋楼', () => panorama(match), 'plain'));
}
async function panorama(selected){
  if(panel==='pano'){close();return;}
  const position=stateNow();
  const match = selected?.point ? selected : nearestPanorama(onlinePoints, position);
  open('百度在线全景','pano','真实街景对照');
  const box = el('div','pano');
  body.append(box);
  const mobileDevice = navigator.userAgentData?.mobile || /Android|iPhone|iPod/i.test(navigator.userAgent);
  const online = navigator.onLine !== false;
  const usePublicPage = match && (!mobileDevice || !settings.panoKey || !online);
  const heading = match?.heading ?? position.viewHeading ?? position.heading ?? 0;
  if (usePublicPage) {
    modal.className = 'online-pano';
    cleanupPanel = showPublicPanorama(box, match, {heading,
      renderComparison, onLocate:visitSpot, mobileDevice});
  } else if (!online) {
    box.append(el('p','dialog-text','当前处于离线状态。附近的本地实拍可按 V 打开。'));
  } else if (!settings.panoKey) {
    box.append(el('p','dialog-text','这里还没有核过的全景机位。可在百度地图中选择「全景」查看附近有拍摄的道路。'));
  }
  const refs=el('div','facade-references');
  if(match && !usePublicPage)refs.append(externalLink('在百度网页打开全景 ↗',panoramaUrl(match.point,heading)));
  refs.append(externalLink('在百度地图打开这个位置 ↗',baiduPosition(position)),el('small','muted','地图的全景图层可查看当地已开放的机位。'));
  body.append(refs);const gate=gateReference(position);if(gate)body.append(gate);
  if(usePublicPage || !settings.panoKey || !online)return;
  try{const mod=await import('./ui/reality.js');if(!box.isConnected)return;cleanupPanel=mod.closePanorama;await mod.showPanorama(box,selected?.point ? {...selected.point,heading:selected.heading} : position,settings.panoKey,world);}
  catch{if(box.isConnected)box.textContent='街景服务暂时无法连接。';}
}
function filterNext(){
  filter=filters[(filters.indexOf(filter)+1)%filters.length];toast('地点标签 · '+filterLabel());hud();
}
function filterLabel(){return filter==='all'?'全部':filter==='none'?'关闭':categories[filter];}
function hud(){
  const s=controller.getState(),here=mapAt(s),p=[s.x,s.z],road=nearestRoad(p,here===world?namedRoads:here.roads.filter(r=>r.name));
  $('splatModeBtn').hidden=!(s.x>=6975&&s.x<=7900&&s.z>=-2200&&s.z<=-1280);
  const underground=s.elevation<-.28?world.gradeRoads.candidates(s.x,s.z).filter(c=>c.segment.way.mode===s.mode&&Math.abs(c.y-s.elevation)<.65).sort((a,b)=>a.lateral-b.lateral)[0]?.segment.way:null;
  $('roadName').textContent=underground?.name||(road&&road.distance<270?(road.distance>road.road.width*.6+5?road.road.name+'附近':road.road.name):travelWorld.detailAt(s.x,s.z)?.name||'上海市域');
  const level=underground?' · 地下层':s.elevation>6&&s.mode==='walk'?' · 天桥上层':'';
  $('mode').textContent=(s.mode==='drive'?'驾驶':'步行')+level;
  $('speed').textContent=s.mode==='drive'?' · '+Math.round(s.speed*3.6)+' 公里/小时':'';
  $('eyeBtn').hidden=s.mode==='drive';$('eyeBtn').textContent=s.eyeView?'第三人称 C':'平视 C';
  $('summonBtn').hidden=s.mode==='drive';
  $('carBtn').textContent=s.mode==='drive'?'下车 F':'上车 F';$('carBtn').hidden=!s.canInteract;
  const radius=180;
  nearby=here.pois.map(poi=>({p:poi,d:dist(p,poi.position)})).filter(e=>e.d<radius).sort((a,b)=>a.d-b.d);
  currentBuilding=here.buildings.filter(b=>(b.name||here.facadeInfo?.get(b.id)?.estate||here.jiufangBuildings?.has(b.id)||buildingsWithPhotos.get(here)?.has(b.id))&&dist(p,b.position)<230).map(b=>({b,d:boundaryDistance(p,b.footprint)})).filter(item=>item.d<30).sort((a,b)=>a.d-b.d)[0];
  $('nearBtn').textContent=currentBuilding?'楼内地点 E':'附近地点 E';
  $('photoBtn').hidden=!nearestPhoto();$('panoBtn').hidden=false;$('filterStatus').textContent='地点标签 · '+(objective&&!objective.hint?'练习中隐藏':filterLabel());
  $('objective').hidden=!objective;$('miniBtn').hidden=!!objective&&!objective.hint;
  if(objective){
    const o=objective, goal=o.target.point;
    if(routePointReached(p,goal)){finish();return;}
    const card=$('objective');
    if(card.dataset.id!==o.l.id||!card.querySelector('.hint-btn')){
      card.dataset.id=o.l.id;
      card.replaceChildren(el('div','muted','认路练习'),el('b','',profiles[o.l.type].short),el('div','cue'),button('',()=>{if(!objective.hint)objective.usedHint=true;objective.hint=!objective.hint;hud();},'hint-btn'),button('结束练习',()=>{objective=null;hud();},''));
    }
    const dir=headingName(p,goal),meters=Math.round(dist(p,goal));
    card.querySelector('.cue').textContent=o.hint?o.target.road.name+' · '+dir+'方向 · 直线 '+meters+' 米':'目的地在'+o.target.road.name+'，试着自己找到它。';
    card.querySelector('.hint-btn').textContent=o.hint?'收起提示':'查看方向';
  }
  if(!$('miniBtn').hidden)drawMap($('minimap'),here,s,{target:objective?.hint?objective.target.point:null,route:objective?.hint&&objective.guide?guide.points:null});
}
function tags(){
  const items=[];
  if(view==='title'){
    for(const l of world.landmarks.filter(l=>dist(l.position,[camera.position.x,camera.position.z])<2000))items.push({id:l.id,name:profiles[l.type].short,p:l.position,y:l.height+6,land:true});
  }else if(view==='play'&&(!objective||objective.hint)){
    const s=controller.getState(),range=s.mode==='drive'?250:120;
    if(filter==='all')for(const l of world.landmarks)if(dist([s.x,s.z],l.position)<1300)items.push({id:l.id,name:profiles[l.type].short,p:l.position,y:l.height*.88,land:true});
    for(const {p,d} of nearby)if(d<=range&&(filter==='all'||p.category===filter)&&!world.landmarks.some(l=>p.name===l.name))items.push({id:p.id,name:p.name,p:p.position,y:5.5});
  }
  const used=new Set(),rects=[];
  for(const item of items){
    const v=new THREE.Vector3(item.p[0],item.y,item.p[1]).project(camera);
    if(v.z<=-1||v.z>=1||Math.abs(v.x)>.94||Math.abs(v.y)>.84)continue;
    const x=(v.x+1)*innerWidth/2,y=(1-v.y)*innerHeight/2;
    if(view==='title'&&x<innerWidth*.38&&y>innerHeight*.28)continue;
    const half=Math.min(135,item.name.length*7+10);
    if(rects.some(r=>Math.abs(r.y-y)<25&&Math.abs(r.x-x)<half+r.half))continue;
    if(view==='play'&&items.length>0&&used.size>=7)break;
    rects.push({x,y,half});let n=activeTags.get(item.id);
    if(!n){n=el('div','tag'+(item.land?' land':''),item.name);$('tags').append(n);activeTags.set(item.id,n);}
    n.style.left=x+'px';n.style.top=y+'px';used.add(item.id);
  }
  for(const [id,n] of activeTags)if(!used.has(id)){n.remove();activeTags.delete(id);}
}
function resize(){
  if(!renderer)return;renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
function tick(now){
  requestAnimationFrame(tick);if(document.hidden||modal.open)return;
  const dt=Math.min(.12,(now-lastFrame)/1000||0);lastFrame=now;
  if(view==='title'){
    if(!modal.open&&!reducedMotion)elapsed+=dt;
    const narrow=innerWidth/innerHeight<1.1;
    const fov=narrow?78:59;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    const entrance=viewpoints.find(s=>s.id==='jiufang');
    const dx=Math.sin(entrance.heading),dz=-Math.cos(entrance.heading),offset=Math.sin(elapsed*.06)*.5;
    camera.position.set(entrance.x-2.1*dx+offset*dz,1.95,entrance.z-2.1*dz-offset*dx);
    camera.lookAt(entrance.x+7*dx,1.63,entrance.z+7*dz);
    camera.updateMatrixWorld();
  }else if(view==='air')aerial.tick(dt);
  else controller.update(dt);
  const flying=view==='air',height=camera.position.y;
  const near=flying?Math.max(.18,Math.min(60,height*.003)):.18,far=flying?Math.max(9000,height*6):9000;
  if(camera.near!==near||camera.far!==far){camera.near=near;camera.far=far;camera.updateProjectionMatrix();}
  scene.fog.density=flying?.000155/(1+height/950):.000155;
  travelWorld.update(camera.position.x,camera.position.z,renderer,camera.position.y);
  reflections(controller.getState(),view==='play',now);
  const photoVisible=aerialGround.update(camera,view==='air'&&showOrtho,now);
  $('orthoCredit').hidden=!photoVisible||!aerialGround.regional;
  $('cityCredit').hidden=!photoVisible||!aerialGround.city;
  $('roofCredit').hidden=photoVisible||travelWorld.detailAt(camera.position.x,camera.position.z)?.world!==travelWorld.jinyang;
  if(!modal.open&&now-lastHud>170){
    lastHud=now;if(view==='play')hud();
    if(view==='air'){const s=aerial.getState();$('flightReadout').textContent='高度 '+Math.round(s.elevation)+' 米 · 巡航 '+Math.round(s.baseSpeed)+' 米/秒';}
    tags();
  }
  river?.update(dt,camera);streetPass(scene,camera,view!=='air'&&camera.position.y<35);
}
$('startBtn').onclick=explore;$('practiceBtn').onclick=chooser;$('mapBtn').onclick=mapPanel;$('miniBtn').onclick=mapPanel;$('helpBtn').onclick=help;$('pauseBtn').onclick=pause;$('carBtn').onclick=()=>controller.interact();$('nearBtn').onclick=info;$('panoBtn').onclick=panorama;$('photoBtn').onclick=photo;
document.addEventListener('keydown',e=>{
  const k=e.code;if(e.repeat)return;
  if(modal.open){if(k==='Escape'||(k==='KeyM'&&panel==='map')||(k==='F1'&&panel==='help')||(k==='KeyE'&&panel==='near')||(k==='KeyV'&&(panel==='streets'||panel==='pano'))||(k==='KeyQ'&&panel==='photo')){e.preventDefault();close();}return;}
  if(k==='F1'){e.preventDefault();help();return;}if(k==='KeyM'){e.preventDefault();mapPanel();return;}if(view==='air'){if(k==='KeyL'){e.preventDefault();landDrone();}else if(k==='KeyP'||k==='Escape'){e.preventDefault();toggleAerial();}else aerial.key(e,true);return;}if(view!=='play')return;
  const actions={KeyC:()=>controller.toggleEye(),KeyP:toggleAerial,KeyG:()=>$('summonBtn').click(),KeyF:()=>controller.interact(), KeyR:()=>controller.reset(), Escape:pause, KeyE:info, KeyV:nearbyStreets, KeyQ:photo, Tab:filterNext};
  if(actions[k]){e.preventDefault();actions[k]();}
});
for(const b of document.querySelectorAll('[data-key]')){
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);(view==='air'?aerial:controller)?.setKey(b.dataset.key,true);});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>(view==='air'?aerial:controller)?.setKey(b.dataset.key,false));
}
window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&view==='play'&&!modal.open)pause();});
async function init(){
  world=await fetch('./data/world.json').then(r=>{if(!r.ok)throw Error('地图数据未载入');return r.json();});
  const [config,extra]=await Promise.all([fetch('/local-settings').then(r=>r.json()).catch(()=>({})),fetch('./data/amap.json').then(r=>r.json()).catch(()=>[])]);
  settings={...settings,...config};
  [guide,landmarkPhotos]=await Promise.all([fetch('./data/pearl-shanghai-route.json').then(r=>r.json()),fetch('./data/landmark-photos/index.json').then(r=>r.json()).catch(()=>[])]);
  world.userPhotos=Object.fromEntries(settings.photos.map(file=>[file.replace(/\.[^.]+$/,''),'/data/user-photos/'+encodeURIComponent(file)]));
  if(Array.isArray(extra))for(const p of extra){const old=world.pois.find(o=>o.id===p.osmId||(o.name===p.name&&dist(o.position,p.position)<30));if(old){if(p.photo)old.photo=p.photo;}else world.pois.push(p);}
  world.landmarks.sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type));namedRoads=world.roads.filter(r=>r.name);
  const streets=namedRoads.filter(r=>r.width>=7&&!r.bridge);targets=new Map(world.landmarks.map(l=>[l.id,targetFor(l,streets)]));
  [streetCatalog, onlinePoints]=await Promise.all([loadStreetCatalog(),fetch('./data/jiufang-online.json').then(r=>{
    if (!r.ok) throw Error('在线机位目录读取失败');
    return r.json();
  })]);
  const wallPhotos=await fetch('./data/jiufang-survey/barrier-evidence.json').then(r=>r.json());
  onlinePoints.push(...Object.entries(wallPhotos).map(([id,p])=>({id:'barrier-'+id,...p})));
  const inJinyang=p=>p.track==='jinyang-streets'||p.track.startsWith('jiufang-highway-')||p.track.startsWith('jinqiao-');
  world.streetPhotos=streetCatalog.points.filter(p=>!inJinyang(p));
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(8294400/(innerWidth*innerHeight))));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.NeutralToneMapping;renderer.toneMappingExposure=1.06;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(44,1,.18,9000);resize();
  [river]=await Promise.all([buildCity(scene,world),preloadWalker().catch(()=>null)]);travelWorld=await connectDistricts(scene,world,toast);
  streetPass=createStreetPass(renderer);
  reflections=streetReflections(scene,renderer);
  aerialGround=await createAerialGround(scene,river,renderer.capabilities.getMaxAnisotropy());
  travelWorld.jinyang.streetPhotos=streetCatalog.points.filter(inJinyang);
  const localFurniture=travelWorld.furniture;
  (travelWorld.jinyang.photoFronts??=[]).push(...travelWorld.jinyang.streetPhotos.filter(p=>['jinyang-mall','jinyang-mall-door','jinyang-mall-arc','jinyang-post'].includes(p.id)).map(p=>({name:p.name,userData:{building:localFurniture.mall.osm,source:{url:p.source}}})));
  for (const building of [cornerBlockId,cornerPodiumId]) {
    for (const [name,frame] of [['枣庄路口的住宅凸窗和临街店招','3389917/120'],['转角店面和蓝色百叶近照','3389277/81']]) {
      travelWorld.jinyang.photoFronts.push({name,userData:{building,source:{url:'https://kartaview.org/details/'+frame}}});
    }
  }
  for(const district of [world,travelWorld.jinyang]) buildingsWithPhotos.set(district,coverageIndex(district).photographed);
  for(const stop of localFurniture.stops){
    const district=travelWorld.jinyang;
    if(!district.pois.some(p=>p.id===stop.osm))district.pois.push({id:stop.osm,name:stop.name+'公交站',position:stop.p,category:'other'});
  }
  const bus=localFurniture.stops.find(s=>s.name==='金杨路枣庄路');
  if(bus){const front=bus.frontBearing*Math.PI/180;
    viewpoints.splice(1,0,{id:'jinyang-bus',name:'金杨路枣庄路公交站',hint:'读候车站名与线路方向',cleanView:true,
      x:bus.p[0]+Math.sin(front)*3.8,z:bus.p[1]-Math.cos(front)*3.8,heading:front+Math.PI,tilt:.01,fov:55});}
  const streetSpots=jinyangViewpoints(travelWorld.jinyang.streetPhotos.filter(p=>p.track==='jinyang-streets'&&!p.comparison),localFurniture);
  const stationTwo=streetSpots.find(s=>s.id==='jinyang-exit-2');
  if(stationTwo)Object.assign(viewpoints[0],stationTwo,{id:'jinyang'});
  viewpoints.splice(1,0,...streetSpots.filter(s=>!s.id.startsWith('jinyang-exit')), ...streetSpots.filter(s=>s.id.startsWith('jinyang-exit')&&s.id!=='jinyang-exit-2'));
  viewpoints.splice(1,0,...travelWorld.jinyang.jiufangSurvey.gates.filter(g=>gatePhotos[g.id]).map(gateView),...jinqiaoMallViewpoints,...retailViewpoints,...travelWorld.jinyang.jiufangSurvey.wallViews,...travelWorld.jinyang.jiufangFacadeViews,...travelWorld.jinyang.streetPhotos.filter(p=>p.comparison).map(highwaySpot));
  viewpoints.splice(1,0,{id:'jinqiao-air',name:'从航拍看两座商场',hint:'向北俯看九街坊、金桥路高架与两侧商场。',x:7400,z:-1440,altitude:515,heading:.15,tilt:1.03});
  viewpoints.splice(2,0,{id:'jiufang-rooftops',name:'九街坊的逐栋屋顶',hint:'近看住宅屋脊、顶窗和沿街坊排布的屋面。',x:7453,z:-1455,altitude:102,heading:.10,tilt:1.00});
  viewpoints.splice(2,0,{id:'jiufang-air',name:'从运动场上空看九街坊',hint:'对照金杨路、三个弄口与成排屋脊的位置。',x:7285,z:-1300,altitude:191,heading:.62,tilt:.54});
  renderer.shadowMap.needsUpdate=true;controller=createController({scene,camera,world,canvas,onMessage:toast});controller.setActive(false);aerial=createAerial(canvas,camera,world.meta.bounds);
  namedRoads=namedRoads.filter(r=>!r.bridge&&!world.gradeRoads.ids.has(r.id.replace(/[:-]\d+$/,'')));
  for(const l of world.landmarks){
    const b=button('',()=>detail(l),'landmark');b.append(glyph(l.type));const t=el('span');t.append(el('strong','',profiles[l.type].short),el('small','',l.height+' m'));b.append(t);$('landmarkList').append(b);
  }
  $('mallStartBtn').disabled=$('airStartBtn').disabled=$('kfcBtn').disabled=$('jiufangBtn').disabled=$('jinyangBtn').disabled=$('dongchangBtn').disabled=$('facadesBtn').disabled=$('viewpointsBtn').disabled=false;$('startBtn').textContent='自由步行与驾驶';$('startBtn').disabled=$('practiceBtn').disabled=false;
  requestAnimationFrame(tick);
  const entry=new URLSearchParams(location.search).get('view');
  const spot=viewpoints.find(p=>p.id===entry);
  const requested=readTravelRequest(location.search);
  if(requested){rememberTravelRequest(requested);await travelTo(requested);}
  else if(spot||entry==='jinyang-exit-2')visitSpot(spot||viewpoints[0]);
  else if(entry==='coverage'){explore();mapPanel(true);}
}
const entryMode=new URLSearchParams(location.search).get('view');
if(entryMode==='real'||entryMode==='compare')realStreets(new URLSearchParams(location.search).get('point')||'kv-1188115489',entryMode==='compare');
init().catch(e=>{console.error(e);$('startBtn').textContent='三维城区载入失败';if(panel==='streets')return;open('无法载入三维城区','error','启动提示');body.append(el('p','dialog-text','请通过项目里的 start.bat 启动，并在已开启图形加速的 Chrome 或 Edge 浏览器中打开。'),el('p','muted',e.message),button('进入实景认路',()=>realStreets('kv-1188115489'),'primary'),button('重新载入',()=>location.reload(),'primary'));});
