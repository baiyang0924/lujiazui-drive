import {Vector3} from '../../vendor/three.module.js';

export function createAerial(canvas,camera,bounds){
  const aim=new Vector3(), keys=new Set();let active=false,yaw=.25,tilt=.62,range=420,pointer=null;
  function pose(){
    const h=Math.cos(tilt)*range;
    camera.position.set(aim.x-Math.sin(yaw)*h,aim.y+Math.sin(tilt)*range,aim.z+Math.cos(yaw)*h);
    camera.lookAt(aim);camera.updateMatrixWorld();
  }
  function move(e){
    if(!active||pointer!==e.pointerId)return;
    yaw+=e.movementX*.006;tilt=Math.max(.2,Math.min(1.43,tilt+e.movementY*.004));pose();
  }
  canvas.addEventListener('pointerdown',e=>{if(active){pointer=e.pointerId;canvas.setPointerCapture(pointer);}});
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('lostpointercapture',()=>{pointer=null;});
  canvas.addEventListener('wheel',e=>{if(active){e.preventDefault();range=Math.max(75,Math.min(1700,range*Math.exp(e.deltaY*.001)));pose();}},{passive:false});
  function start(s){active=true;keys.clear();aim.set(s.x,35,s.z);yaw=s.heading;range=420;tilt=.62;camera.fov=50;camera.updateProjectionMatrix();pose();}
  function tick(dt){
    const v=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
    const h=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
    const s=dt*175;aim.x=Math.min(bounds.maxX,Math.max(bounds.minX,aim.x+(Math.sin(yaw)*v+Math.cos(yaw)*h)*s));
    aim.z=Math.min(bounds.maxZ,Math.max(bounds.minZ,aim.z+(-Math.cos(yaw)*v+Math.sin(yaw)*h)*s));
    aim.y=Math.max(0,Math.min(680,aim.y+((keys.has('KeyE')?1:0)-(keys.has('KeyQ')?1:0))*s));pose();
  }
  function key(e,down){
    if(!active)return;const allowed=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];if(!allowed.includes(e.code))return;
    e.preventDefault();if(down)keys.add(e.code);else keys.delete(e.code);
  }
  window.addEventListener('keyup',e=>key(e,false));window.addEventListener('blur',()=>keys.clear());
  return {start,tick,key,clear:()=>keys.clear(),stop:()=>{active=false;keys.clear();pointer=null;}};
}
