import * as T from '../../vendor/three.module.js';

// 从车旁拍摄六个方向，让漆面、轮毂和挡风玻璃反映所在街段的楼和树。
export function streetReflections(scene,renderer) {
  const daylight=scene.environment, rotation=scene.environmentRotation.clone(), intensity=scene.environmentIntensity;
  const ignored=[];
  scene.traverse(node=>{if(node.isWater||node.name==='黄浦江实时倒影')ignored.push(node);});
  const eye=new T.CubeCamera(.25,235,new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType}));
  let x=Infinity,z=Infinity,updateAfter=0;
  function restore(){
    scene.environment=daylight;scene.environmentRotation.copy(rotation);scene.environmentIntensity=intensity;
  }
  return (state,enabled,now)=>{
    if(!enabled || state.mode!=='drive'){
      if(scene.environment!==daylight)restore();
      return;
    }
    const distance=Math.hypot(state.x-x,state.z-z);
    if(distance<145){
      if(scene.environment===daylight){scene.environment=eye.renderTarget.texture;scene.environmentRotation.set(0,0,0);scene.environmentIntensity=.83;}
      return;
    }
    if(now<updateAfter)return;
    updateAfter=now+3000;
    restore();
    const omit=[...ignored,...scene.children.filter(n=>n.name==='街头行人'||n.name.startsWith('可驾驶车辆'))];
    const saved=omit.map(n=>n.visible);
    try{
      for(const n of omit)n.visible=false;
      eye.position.set(state.x,(state.elevation||0)+1.45,state.z);
      eye.update(renderer,scene);
      x=state.x;z=state.z;
      scene.environment=eye.renderTarget.texture;scene.environmentRotation.set(0,0,0);scene.environmentIntensity=.83;
    }finally{omit.forEach((n,i)=>{n.visible=saved[i];});}
  };
}
