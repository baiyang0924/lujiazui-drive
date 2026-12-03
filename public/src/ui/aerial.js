const accepted=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ShiftLeft','ShiftRight','Space','ControlLeft','ControlRight']);

export function createAerial(canvas,camera){
  const keys=new Set();let active=false,pointer=null,lastX=0,lastY=0,x=0,y=28,z=0,yaw=0,pitch=.24,speed=45,velocity=0;
  const win=canvas.ownerDocument?.defaultView??globalThis.window;
  const pressed=(...codes)=>codes.some(code=>keys.has(code))?1:0;
  function pose(){
    camera.position.set(x,y,z);camera.rotation.set(-pitch,-yaw,0,'YXZ');camera.updateMatrixWorld();
  }
  function start(s){
    active=true;keys.clear();velocity=0;x=s.x;z=s.z;y=Math.max(1,s.altitude??((s.elevation||0)+16));
    yaw=s.viewHeading??s.heading??0;pitch=s.tilt??.22;camera.fov=72;camera.updateProjectionMatrix();pose();
  }
  function toggleNadir(){if(!active)return false;pitch=pitch>1.5?.62:1.535;pose();return pitch>1.5;}
  function setKey(code,down){
    if(!active||!accepted.has(code))return false;
    if(down)keys.add(code);else keys.delete(code);return true;
  }
  function key(e,down){if(setKey(e.code,down))e.preventDefault();}
  function tick(dt){
    const forward=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown'),side=pressed('KeyD')-pressed('KeyA');
    const rise=pressed('KeyE','Space')-pressed('KeyQ','ControlLeft','ControlRight');
    yaw+=(pressed('ArrowRight')-pressed('ArrowLeft'))*1.75*dt;
    const rate=speed*(pressed('ShiftLeft','ShiftRight')?4:1),step=dt*rate/Math.max(1,Math.hypot(forward,side,rise));
    x+=(Math.sin(yaw)*Math.cos(pitch)*forward+Math.cos(yaw)*side)*step;
    z+=(-Math.cos(yaw)*Math.cos(pitch)*forward+Math.sin(yaw)*side)*step;
    y=Math.max(.65,y+(rise-Math.sin(pitch)*forward)*step);velocity=forward||side||rise?rate:0;pose();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button!==0||pointer!==null)return;
    pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture?.(pointer);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active||e.pointerId!==pointer)return;
    yaw+=(e.clientX-lastX)*.004;pitch=Math.max(-1.53,Math.min(1.53,pitch+(e.clientY-lastY)*.0035));
    lastX=e.clientX;lastY=e.clientY;pose();
  });
  const release=()=>{pointer=null;};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,release);
  canvas.addEventListener('wheel',e=>{if(active){e.preventDefault();speed=Math.max(5,Math.min(250,speed*Math.exp(-e.deltaY*.0018)));}},{passive:false});
  win?.addEventListener('keyup',e=>key(e,false));win?.addEventListener('blur',()=>keys.clear());
  return {start,tick,key,toggleNadir,setKey,clear:()=>keys.clear(),stop:()=>{active=false;keys.clear();pointer=null;},
    getState:()=>({x,z,elevation:y,altitude:y,speed:velocity,baseSpeed:speed,heading:yaw,viewHeading:yaw,mode:'drone'})};
}
