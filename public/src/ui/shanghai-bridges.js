import * as THREE from '../../vendor/three.module.js';
import {buildElevatedRoadways} from '../world/shanghai-roadways.js';
import {buildBridgeStructures} from '../world/nanpu-structures.js';
const dir=new URL('../../data/',import.meta.url);
const button=(name,handler)=>{const b=document.createElement('button');b.textContent=name;b.addEventListener('click',handler);return b;};
function coords(site,p){
  return [site.origin[0]+p[0]/(111320*Math.cos(site.origin[1]*Math.PI/180)),site.origin[1]-p[1]/110540];
}
export function routeMeasure(route){
  let length=0;
  const stations=route.map((p,i)=>{if(i)length+=Math.hypot(p[0]-route[i-1][0],p[1]-route[i-1][1]);return length;});
  function at(meters){
    const d=Math.min(length,Math.max(0,meters));let lo=0,hi=stations.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(stations[m]<=d)lo=m;else hi=m;}
    const t=(d-stations[lo])/(stations[hi]-stations[lo]||1);
    return route[lo].map((v,i)=>v+(route[hi][i]-v)*t);
  }
  return {length,at};
}
function bridgeLayer(site,lib){
  const id='bridge-model-'+site.id;
  let renderer,scene,camera;
  const anchor=lib.MercatorCoordinate.fromLngLat(site.origin,0),s=anchor.meterInMercatorCoordinateUnits();
  const model=new THREE.Matrix4().set(s,0,0,anchor.x,0,0,s,anchor.y,0,s,0,anchor.z,0,0,0,1);
  return {id,type:'custom',renderingMode:'3d',
    onAdd(map,gl){
      this.map=map;scene=new THREE.Scene();camera=new THREE.Camera();
      scene.userData.repaint=()=>map.triggerRepaint();scene.add(new THREE.HemisphereLight('#f0f6ff','#b8a995',1.75));
      const sunlight=new THREE.DirectionalLight('#fff0d4',2);sunlight.position.set(-550,1050,800);scene.add(sunlight);
      buildElevatedRoadways(scene,site);buildBridgeStructures(scene,site);
      scene.traverse(obj=>{if(obj.isMesh)obj.frustumCulled=false;});
      renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,alpha:true});renderer.autoClear=false;
    },
    render(gl,view){
      if(this.map.getZoom()<12||!this.map.getBounds().contains(site.origin)&&this.map.getCenter().distanceTo(site.origin)>3200)return;
      camera.projectionMatrix.fromArray(view.defaultProjectionData.mainMatrix).multiply(model);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();renderer.render(scene,camera);
    },
    onRemove(){scene?.traverse(obj=>{obj.geometry?.dispose();});renderer?.dispose();}
  };
}

export async function installBridgeTour(map,{container,maplibregl}){
  const res=await fetch(new URL('shanghai-bridges/network.json',dir));if(!res.ok)throw Error('高架路网载入失败');
  const {sites}=await res.json();
  const photoResponse=await fetch(new URL('bridge-structures/photos.json',dir));const photos=photoResponse.ok?await photoResponse.json():{};
  container.classList.add('bridge-tour');
  const title=document.createElement('h2');title.textContent='高架与跨江路线';
  const buttons=document.createElement('div'),controls=document.createElement('div'),photosBar=document.createElement('div');
  controls.className='bridge-route-controls';controls.hidden=true;buttons.className='bridge-spots';photosBar.className='bridge-examples';
  const meter=document.createElement('input');meter.type='range';meter.min=0;meter.max=1000;meter.value=0;meter.setAttribute('aria-label','桥面路线进度');
  const status=document.createElement('output');
  let selected,measure,travel=0,playing=false,request=0,last=0;
  function pause(){playing=false;cancelAnimationFrame(request);go.textContent='沿桥前行';}
  const go=button('沿桥前行',()=>{
    if(playing){pause();return;}if(travel>=measure.length-12)travel=0;
    playing=true;last=performance.now();go.textContent='暂停跟拍';request=requestAnimationFrame(tick);
  });
  function place(){
    const p=measure.at(travel),lead=measure.at(Math.min(measure.length,travel+45));
    const prior=measure.at(Math.max(0,travel-22)),heading=Math.atan2(lead[0]-prior[0],prior[1]-lead[1]);
    const cam=[p[0]-Math.sin(heading)*22,p[1]+Math.cos(heading)*22];
    // The map clamps its centre to ground. Extend the camera-to-deck sightline to zero elevation.
    const eye=p[2]+32,ratio=eye/Math.max(12,eye-lead[2]-.8);
    const target=[cam[0]+(lead[0]-cam[0])*ratio,cam[1]+(lead[1]-cam[1])*ratio];
    const from=maplibregl.LngLat.convert(coords(selected,cam)),to=maplibregl.LngLat.convert(coords(selected,target));
    const view=map.calculateCameraOptionsFromTo(from,eye,to,0);
    map.jumpTo(view);
    meter.value=Math.round(1000*travel/measure.length);status.textContent=Math.round(travel)+' / '+Math.round(measure.length)+' 米';
  }
  function tick(now){
    if(!playing)return;
    travel=Math.min(measure.length,travel+Math.min(.16,(now-last)/1000)*19);last=now;
    place();if(travel>=measure.length){pause();return;}request=requestAnimationFrame(tick);
  }
  function overview(){
    const sitesView=selected.id==='nanpu'?{zoom:15.5,pitch:61,bearing:56}:{zoom:16.3,pitch:60,bearing:-36};
    map.jumpTo({center:coords(selected,selected.anchor.center),...sitesView});
  }
  function select(site){
    pause();selected=site;measure=routeMeasure(site.route);travel=0;meter.value=0;controls.hidden=false;
    status.textContent='路线 '+Math.round(measure.length)+' 米';
    for(const b of buttons.children)b.setAttribute('aria-pressed',String(b.dataset.id===site.id));
    photosBar.replaceChildren();
    for(const p of photos[site.id]||[]){
      const link=document.createElement('a'),img=document.createElement('img');img.src=p.url;img.alt=p.title;
      link.href=p.url;link.target='_blank';link.rel='noreferrer';link.title=p.caption||p.title;link.append(img);photosBar.append(link);
    }
    overview();
  }
  for(const site of sites){
    map.addLayer(bridgeLayer(site,maplibregl));const b=button(site.name,()=>select(site));b.dataset.id=site.id;buttons.append(b);
  }
  const manage=document.createElement('div');manage.className='bridge-actions';manage.append(go,button('俯看立交',()=>{pause();overview();}));
  const sources=document.createElement('a');sources.href='/data/bridge-structures/credits.html';sources.target='_blank';sources.rel='noreferrer';sources.textContent='实拍与尺寸来源';
  controls.append(manage,meter,status,photosBar,sources);container.append(title,buttons,controls);
  meter.addEventListener('input',()=>{pause();travel=measure.length*Number(meter.value)/1000;place();});
  map.getCanvas().addEventListener('pointerdown',pause);map.getCanvas().addEventListener('wheel',pause,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  map.on('remove',pause);
  const key=new URLSearchParams(location.search).get('bridge');const direct=sites.find(s=>s.id===key);
  if(direct)select(direct);
}
