import * as THREE from 'three';
import {SparkRenderer,SplatMesh} from '../vendor/spark-2.4.0/spark.module.min.js';
import {OrbitControls} from '../vendor/spark-2.4.0/OrbitControls.js';

const sites = {
  estate:{target:[105,7,95],eye:[-30,205,325],walk:'jiufang',name:'金杨九街坊',street:'crossing',photo:'金杨路与枣庄路口',year:'2019',aspect:4/3,hfov:64.8},
  lifehub:{target:[-178,10,-217],eye:[-6,165,-50],walk:'jinqiao-lifehub',name:'金桥国际商业广场',street:'clock',photo:'七座钟楼广场',year:'2026',aspect:3/4,hfov:84},
  jiujin:{target:[75,15,-132],eye:[-58,116,-265],walk:'jinqiao-jiujin',name:'久金广场',street:'crown',photo:'高架旁的久金楼冠',year:'2018',aspect:16/9,hfov:89,crop:[.635,.012,.355,.59]}
};
const $ = name=>document.getElementById(name);
const params = new URLSearchParams(location.search);
let site=Object.hasOwn(sites,params.get('site'))?params.get('site'):'estate';
let kind=['street','district'].includes(params.get('kind'))?params.get('kind'):'walk';
let walker,walkPromise,playing=false,previousTime=0;
const backdrop=new THREE.Color();
let renderer,scene,camera,orbit,current,loaded='',generation=0,pending;
const stage=$('stage'), canvas=$('model'), loading=$('loading');
function frame(){
  const s=sites[site],street=kind==='street';
  let w=stage.clientWidth,h=stage.clientHeight;
  if(street){
    // 画框略收进照片边缘，横移时避免直接露出画幅外的空白。
    const ratio=s.crop?s.aspect*s.crop[2]/s.crop[3]:s.aspect;
    w=Math.min(w,h*ratio);h=w/ratio;
  }
  renderer.setSize(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
  camera.aspect=w/h;
  if(kind!=='walk')camera.fov=street?THREE.MathUtils.radToDeg(2*Math.atan(.92*Math.tan(THREE.MathUtils.degToRad(s.hfov/2))/s.aspect)):46;
  camera.clearViewOffset();
  if(street&&s.crop){
    const [left,top,width,height]=s.crop;
    camera.aspect=s.aspect;
    camera.setViewOffset(s.aspect,1,s.aspect*left,top,s.aspect*width,height);
  }
  camera.near=street?.012:kind==='walk'?.09:.5;camera.far=street?42:3000;camera.updateProjectionMatrix();
}
function reset(){
  const s=sites[site],street=kind==='street';
  orbit.reset();
  orbit.enablePan=!street;
  orbit.minDistance=street?.78:70;orbit.maxDistance=street?1.01:1050;
  orbit.minPolarAngle=street?Math.PI/2-.046:.075;
  orbit.maxPolarAngle=street?Math.PI/2+.046:Math.PI*.415;
  orbit.minAzimuthAngle=street?-.075:-Infinity;orbit.maxAzimuthAngle=street?.075:Infinity;
  orbit.rotateSpeed=street?.22:.65;orbit.zoomSpeed=street?.18:.75;
  if(street){
    orbit.target.set(0,0,-1);camera.position.set(0,0,0);

  }else{
    orbit.target.fromArray(s.target);camera.position.fromArray(s.eye);
    if(stage.clientWidth/stage.clientHeight<.85)camera.position.sub(orbit.target).multiplyScalar(1.5).add(orbit.target);
  }
  if(!street){
    const origin=new THREE.Vector3(7460,0,-1760);camera.position.add(origin);orbit.target.add(origin);
  }
  orbit.update();frame();
}
function label(){
  const s=sites[site],street=kind==='street';
  document.body.dataset.kind=kind;
  $('reset').textContent=kind==='walk'?'从所选地点出发':'复位';
  for(const b of document.querySelectorAll('[data-site]'))b.setAttribute('aria-pressed',b.dataset.site===site);
  for(const b of document.querySelectorAll('button[data-kind]'))b.setAttribute('aria-pressed',b.dataset.kind===kind);
  $('subject').textContent=street?s.photo:s.name;
  $('description').textContent=street?s.year+' 年现场摄影 · 原机位附近可小幅移动':'2026 年航片 · 楼高、屋顶与树冠按街区资料重建';
  $('hint').textContent=street?'拖动换个角度，滚轮拉近':kind==='walk'?(matchMedia('(pointer:coarse)').matches?'方向键移动 · 划动画面转身':'WASD 移动 · 拖动转身 · Shift 跑 · 空格跳 · M 地图'):'拖动环绕，滚轮缩放，右键或双指平移';
  $('source').href='/data/jinyang-splats/credits.html#'+(street?s.street:'district');
  $('walk').href='/?view='+s.walk;
  history.replaceState(null,'','?site='+site+'&kind='+kind);
}
async function prepareWalk(){
  if(!walkPromise)walkPromise=import('./walk.js').then(m=>m.createWalkMode(scene,camera,canvas,renderer))
    .then(w=>walker=w).catch(e=>{walkPromise=null;throw e;});
  return walkPromise;
}
async function show(){
  const id=++generation,walking=kind==='walk';
  pending?.abort();pending=new AbortController();
  const district=kind!=='street',name=district?'walk':sites[site].street;
  playing=false;walker?.setActive(false);orbit.enabled=!walking;
  scene.background=backdrop.setHex(kind==='street'?0x20302d:0xdfe4d7);
  label();if(walking)frame();else reset();
  loading.hidden=false;loading.textContent=walking?'正在载入街区和人物…':'正在载入高斯模型…';
  if(current)current.visible=false;
  try{
    const ready=district?prepareWalk():null;
    async function loadMesh(){
      if(loaded===name&&current)return current;
      const response=await fetch('/data/jinyang-splats/'+name+'.splat.gz',{signal:pending.signal});
      if(!response.ok)throw Error('没有找到模型文件');
      const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(id!==generation)return null;
      const mesh=new SplatMesh({fileBytes:new Uint8Array(bytes),fileType:'splat',lod:false,raycastable:false});
      await mesh.initialized;
      if(id!==generation){mesh.dispose();return null;}
      if(current){scene.remove(current);current.dispose();}
      current=mesh;current.visible=false;loaded=name;scene.add(mesh);return mesh;
    }
    const [mesh]=await Promise.all([loadMesh(),ready]);
    if(id!==generation||!mesh)return;
    if(district)mesh.position.set(7460,0,-1760);
    if(walking){
      walker.setActive(true,site);playing=true;previousTime=performance.now();
      walker.update(.001,previousTime);
    }
    if(district&&!walking)walker.orbitView();
    mesh.visible=true;loading.hidden=true;
  }catch(e){
    if(id===generation){loading.textContent='载入失败，点下方的复位或出发按钮重试。';console.error(e);}
  }
}
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  scene=new THREE.Scene();scene.background=new THREE.Color();camera=new THREE.PerspectiveCamera();
  scene.add(new SparkRenderer({renderer,enableLod:false}));
  orbit=new OrbitControls(camera,canvas);
  for(const b of document.querySelectorAll('[data-site]'))b.onclick=()=>{site=b.dataset.site;if(playing){walker.navigate(site);label();canvas.focus();}else show();};
  for(const b of document.querySelectorAll('button[data-kind]'))b.onclick=()=>{if(kind!==b.dataset.kind){kind=b.dataset.kind;show();}};
  $('reset').onclick=()=>{if(playing){walker.spawn(site);canvas.focus();}else show();};
  new ResizeObserver(frame).observe(stage);
  renderer.setAnimationLoop(now=>{
    if(playing){walker.update((now-previousTime)/1000,now);previousTime=now;}
    else if(orbit.enabled){orbit.update();if(kind==='district'&&loading.hidden)walker?.updateAerial(now);}
    renderer.render(scene,camera);
  });
  show();
}catch(e){loading.textContent='三维显示未能启动，请用开启图形加速的 Chrome 或 Edge 打开。';console.error(e);}
