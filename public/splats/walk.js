import * as THREE from 'three';
import {createController} from '../src/player/controller.js';
import {preloadWalker} from '../src/player/models.js';
import {createCollisionMap} from '../src/player/collision.js';
import {loadJinyangDistrict} from '../src/world/travel-world.js';
import {gateView} from '../src/world/jiufang-gate.js';
import {jinqiaoMallViewpoints} from '../src/world/jinqiao-mall-sites.js';
import {createAerialGround} from '../src/world/aerial-ground.js';
import {nearestRoad} from '../src/ui/atlas.js';
import {drawMap} from '../src/ui/map.js';
import {createFootRouter} from './foot-route.js';

export const bounds={minX:6976,minZ:-2199,maxX:7899,maxZ:-1281};
const $=id=>document.getElementById(id);
export async function createWalkMode(scene,camera,canvas,renderer){
  const group=new THREE.Group();group.name='高斯街区';group.visible=false;
  const [{world},sky,aerial]=await Promise.all([
    loadJinyangDistrict(group,bounds),new THREE.TextureLoader().loadAsync('/vendor/textures/day-sky.webp'),
    createAerialGround(group,null,renderer.capabilities.getMaxAnisotropy(),{groundHeight:.034,opacityScale:.42}),
    preloadWalker()
  ]);
  const gate=world.jiufangSurvey.gates.find(g=>g.id==='757');
  sky.mapping=THREE.EquirectangularReflectionMapping;sky.colorSpace=THREE.SRGBColorSpace;
  const actors=new THREE.Group();group.add(actors);
  const sun=new THREE.DirectionalLight(0xfff1dc,2.15);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-44,right:44,top:44,bottom:-44,near:1,far:245});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;sun.shadow.bias=-.00025;
  group.add(sun,sun.target,new THREE.HemisphereLight(0xeaf3ff,0xb6aa94,1.65));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  world.floorsAt=()=>world.travelFloors;
  world.meta.bounds=bounds;
  world.travelCollision=createCollisionMap(world);
  const spots={estate:{...gateView(gate),name:'金杨路 757 弄'},
    lifehub:jinqiaoMallViewpoints[0],jiujin:jinqiaoMallViewpoints[1]};
  // 久金的全景观察点在马路对面；步行导航的终点取主入口外侧的铺地。
  const entrance=world.buildings.find(b=>b.id==='jinqiao-jiujin-podium').footprint;
  const [a,b]=entrance.slice(2,4),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const goals={...spots,jiujin:{...spots.jiujin,x:(a[0]+b[0])/2+5*(b[1]-a[1])/length,
    z:(a[1]+b[1])/2-5*(b[0]-a[0])/length}};
  const streets=world.roads.filter(r=>r.name&&!r.bridge);
  const mapWorld={...world,landmarks:Object.values(goals).map(p=>({position:[p.x,p.z],name:p.name.split(' · ')[0]}))};
  const entry=spots.estate;
  const parking={x:entry.x-16*Math.sin(entry.heading),z:entry.z+16*Math.cos(entry.heading),heading:entry.heading};
  const controller=createController({scene:actors,camera,world,canvas,spawn:parking,onMessage:notify});
  scene.add(group);
  const router=createFootRouter(world,bounds,controller.getState);
  let location=null,goal=null,route=null,expanded=false,lastHud=-Infinity,lastRoute=-Infinity;
  let noticeUntil=0;
  function notify(text){$('walkNotice').textContent=text;noticeUntil=performance.now()+3500;}
  function navigate(site){
    if(site){$('walkNotice').textContent='';noticeUntil=0;}
    goal=site;route=null;lastRoute=-Infinity;lastHud=-Infinity;
  }
  function spawn(site){
    const spot=spots[site];
    let placed=controller.locate(spot.x,spot.z,spot.heading);
    for(let r=1;!placed&&r<=8;r++){
      for(let i=0;!placed&&i<12;i++){
        const a=i*Math.PI/6;
        placed=controller.locate(spot.x+r*Math.cos(a),spot.z+r*Math.sin(a),spot.heading);
      }
    }
    if(!placed)controller.teleport(spot.x,spot.z,spot.heading);
    $('walkNotice').textContent='';noticeUntil=0;
    if(controller.getState().eyeView)controller.toggleEye();
    location=site;navigate(null);
  }
  function setActive(value,site){
    group.visible=value;actors.visible=value;controller.setActive(value);
    aerial.hide();
    if(value){
      actors.userData.shadowReady=false;
      if(!location)spawn(site);
      scene.background=sky;scene.backgroundRotation.y=1.98;
      canvas.focus({preventScroll:true});lastHud=-Infinity;
    }else{
      expanded=false;$('walkMapButton').classList.remove('expanded');
      scene.backgroundRotation.y=0;
    }
  }
  function orbitView(){
    group.visible=true;actors.visible=false;scene.background=sky;scene.backgroundRotation.y=1.98;
    sun.castShadow=false;sun.target.position.set(7460,0,-1760);sun.position.set(7370,122,-1827);
  }
  let lastShadowX=Infinity,lastShadowZ=Infinity;
  function update(dt,now){
    controller.update(dt);
    const s=controller.getState();
    sun.castShadow=true;
    if(Math.hypot(lastShadowX-s.x,lastShadowZ-s.z)>3||!actors.userData.shadowReady){
      sun.target.position.set(s.x,0,s.z);sun.position.set(s.x-90,122,s.z-67);
      lastShadowX=s.x;lastShadowZ=s.z;actors.userData.shadowReady=true;
    }
    if(now-lastHud<180)return;
    lastHud=now;
    const p=[s.x,s.z],dest=goals[goal],target=dest?[dest.x,dest.z]:null;
    if(dest&&Math.hypot(s.x-dest.x,s.z-dest.z)<5.5){
      notify('已到达 '+dest.name);location=goal;navigate(null);
    }else if(dest&&s.mode==='walk'&&now-lastRoute>1200){
      if(!route||!router.advance(route,p))route=router.find(p,target);
      lastRoute=now;
    }
    const road=nearestRoad(p,streets);
    const nearby=Object.values(goals).find(spot=>Math.hypot(spot.x-s.x,spot.z-s.z)<32);
    $('walkPlace').textContent=nearby?.name||(road?.distance<55?road.road.name:'金杨街区');
    $('walkState').textContent=s.mode==='drive'?'驾驶 · '+Math.round(s.speed*3.6)+' 公里/小时':s.eyeView?'第一人称':'第三人称';
    $('walkGoal').textContent=goal?dest.name+' · '+(route&&s.mode==='walk'?'沿线约 '+Math.ceil(router.length(route,p)):'直线 '+Math.round(Math.hypot(s.x-dest.x,s.z-dest.z)))+' 米':'点上方地点，查看步行路线';
    if(now>noticeUntil)$('walkNotice').textContent='';
    $('splatCar').textContent=s.mode==='drive'?'下车 F':'召车 G';
    $('splatEye').disabled=s.mode==='drive';
    // 地图的图标、街名与模型使用相同的米制坐标。
    drawMap($('walkMap'),mapWorld,s,{full:expanded,bounds:expanded?bounds:null,
      target:goal?target:null,route:goal&&route&&s.mode==='walk'?[p,...route]:null});
  }
  function action(code){
    if(!actors.visible)return;
    if(code==='KeyC')controller.toggleEye();
    if(code==='KeyF')controller.interact();
    if(code==='KeyG')controller.summonCar();
    if(code==='KeyM'){expanded=!expanded;$('walkMapButton').classList.toggle('expanded',expanded);}
    lastHud=-Infinity;
  }
  $('walkMapButton').onclick=()=>action('KeyM');
  $('splatCar').onclick=()=>action(controller.getState().mode==='drive'?'KeyF':'KeyG');
  $('splatEye').onclick=()=>action('KeyC');
  for(const button of document.querySelectorAll('[data-move]')){
    button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);controller.setKey(button.dataset.move,true);};
    button.onlostpointercapture=()=>controller.setKey(button.dataset.move,false);
  }
  window.addEventListener('keydown',e=>{
    if(actors.visible&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&['KeyM','KeyC','KeyF','KeyG'].includes(e.code)){
      e.preventDefault();action(e.code);
    }
  });
  return {setActive,update,navigate,spawn,orbitView,updateAerial:now=>aerial.update(camera,true,now)};
}
