import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon} from './geometry.js';

const base=new URL('../../data/road-surfaces/',import.meta.url);
const scannedAsphalt='asphalt_04',scannedStone='pavement_03';
const specifications={
  east:['east',scannedAsphalt,3.4,.105],
  avenue:['avenue',scannedAsphalt,3.5,.105],
  junction:['junction',scannedAsphalt,5,.105],
  ring:['ring',scannedAsphalt,2.6,.105],
  asphalt_04:['asphalt_04-Diffuse',scannedAsphalt,4.04,.105],
  pavement_03:['pavement_03-Diffuse',scannedStone,2,.105],
  'path-asphalt':['asphalt_04-Diffuse',scannedAsphalt,4.04,.155],
  'dongchang-paving':['dongchang-paving',scannedStone,1.7,.192],
  footway:['pavement_03-Diffuse',scannedStone,2,.19],
  courtyard:['pavement_03-Diffuse',scannedStone,2,.014]
};
const textures=new Map();
function texture(file,color,scale=1){
  const key=file+'@'+scale;
  if(!textures.has(key)){
    const tex=new THREE.TextureLoader().load(new URL(file+'.webp',base).href);
    if(color)tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.setScalar(scale);tex.anisotropy=8;
    textures.set(key,tex);
  }
  return textures.get(key);
}

function paintTrace(batch,style,points){
  const dashed=style==='dash',width=style==='yellow'?.165:.145,color=style==='yellow'?'#e6bc54':'#e0ded3';
  let along=0;
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1],[xx,zz]=points[i],length=Math.hypot(xx-x,zz-z);
    if(length<.015)continue;
    const dx=(xx-x)/length,dz=(zz-z)/length;
    function at(d,side){return [x+dx*d-dz*side,.124,z+dz*d+dx*side];}
    let a=0;
    while(a<length-.001){
      const phase=(along+a)%8;
      const b=dashed?Math.min(length,a+Math.max(.001,(phase<3?3:8)-phase)):length;
      if(!dashed||phase<3)batch.quad(at(a,-width/2),at(a,width/2),at(b,width/2),at(b,-width/2),color);
      a=b;
    }
    along+=length;
  }
}

export async function loadRoadSurface(world){
  const response=await fetch(new URL('geometry.json',base));
  if(!response.ok)throw Error('街道路面几何数据未能载入');
  world.roadSurface=await response.json();
}

export function buildRoadSurface(scene,world){
  const data=world.roadSurface;
  for(const [kind,rings] of Object.entries(data.surfaces)){
    const [photo,scan,meters,height]=specifications[kind],batch=new GeometryBatch();
    for(const [perimeter,...holes] of rings)polygon(batch,perimeter,holes,height,'#ffffff');
    for(let i=0;i<batch.xyz.length/3;i++){
      batch.uv[i*2]=batch.xyz[i*3]/meters;
      batch.uv[i*2+1]=-batch.xyz[i*3+2]/meters;
    }
    const scanScale=meters/(scan===scannedStone?2:4.04);
    const material=new THREE.MeshStandardMaterial({map:texture(photo,true),side:THREE.DoubleSide,
      normalMap:texture(scan+'-nor_gl',false,scanScale),normalScale:new THREE.Vector2(.55,.55),
      roughnessMap:texture(scan+'-Rough',false,scanScale),roughness:.94,metalness:.02,envMapIntensity:.35});
    if(kind==='courtyard')material.color.set('#dfded9');
    batch.finish(scene,material,'路面实拍 · '+kind);
  }
  const curb=new GeometryBatch(),paint=new GeometryBatch();
  for(const points of data.curbs){
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[xx,zz]=points[i];
      curb.quad([x,.103,z],[xx,.103,zz],[xx,.19,zz],[x,.19,z],'#99988f');
    }
  }
  for(const [style,points] of data.paint)paintTrace(paint,style,points);
  const options={vertexColors:true,side:THREE.DoubleSide};
  curb.finish(scene,new THREE.MeshLambertMaterial(options),'路面实拍 · 缘石');
  paint.finish(scene,new THREE.MeshStandardMaterial({...options,roughness:.86}),'路面实拍 · 车道线');
}
export function centuryFasciaMaterial(){
  return new THREE.MeshStandardMaterial({map:texture('century-fascia',true),roughness:.52,metalness:.11,side:THREE.DoubleSide});
}
export function bridgeFloorMaterial(ring=true){
  if(!ring)return new THREE.MeshStandardMaterial({map:texture('pavement_03-Diffuse',true,.5),roughness:.84,side:THREE.DoubleSide});
  return new THREE.MeshStandardMaterial({map:texture('skywalk',true),roughness:.82,side:THREE.DoubleSide});
}
