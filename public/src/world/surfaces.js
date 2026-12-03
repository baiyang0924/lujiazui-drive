import * as THREE from '../../vendor/three.module.js';

export function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value,1664525)+1013904223) >>> 0;
    return value/4294967296;
  };
}

export function facadeTexture(masonry = false) {
  const cvs=document.createElement('canvas');
  cvs.width=cvs.height=512;
  const ctx=cvs.getContext('2d');
  const rand=rng(masonry?19:225);
  ctx.fillStyle=masonry?'#d4d0bf':'#8c9b9c';
  ctx.fillRect(0,0,512,512);
  for(let y=0; y<8;y++) {
    for(let x=0;x<10;x++){
      const left=x*51.2, top=y*64;
      const lumen=rand()>.89?25:0;
      const cloud=13*Math.sin((x+.4)*.65+y*.25)+8*Math.cos(y*.6);
      const level=Math.floor(168+cloud*.65+rand()*10+lumen*.65);
      const g=ctx.createLinearGradient(left,top,left+15,top+64);
      g.addColorStop(0,`rgb(${level+6},${level+18},${level+22})`);
      g.addColorStop(.82,`rgb(${level-12},${level+0},${level+8})`);
      g.addColorStop(1,`rgb(${level-24},${level-10},${level-2})`);
      ctx.fillStyle=g;
      if(masonry){
        ctx.fillRect(left+7,top+7,37,41);
        ctx.fillStyle='#adb0a6';
        ctx.fillRect(left+3,top+49,45,2);
        ctx.fillStyle='#c7c7b9';
        ctx.fillRect(left+26,top+7,2,41);
      }else{
        ctx.fillRect(left+1,top+1,49,58);
        ctx.fillStyle='#b2bfc0';
        ctx.fillRect(left,top+60,51.2,2.6);
        ctx.fillStyle='rgba(225,235,225,.26)';
        ctx.fillRect(left+.5,top,1.2,59);
      }
    }
  }
  const texture=new THREE.CanvasTexture(cvs);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.anisotropy=8;
  return texture;
}

export function streetMaterial(options){
  const grain=new THREE.TextureLoader().load(new URL('../../vendor/textures/ground-surfaces.jpg',import.meta.url).href);
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;grain.anisotropy=8;
  const mat=new THREE.MeshLambertMaterial(options);
  mat.onBeforeCompile=shader=>{
    shader.uniforms.surfaces={value:grain};
    shader.vertexShader='varying vec3 streetPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nstreetPosition=position;');
    shader.fragmentShader='uniform sampler2D surfaces;varying vec3 streetPosition;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      if(streetPosition.y<.11){
        if(streetPosition.y>.1){
          float grain=texture2D(surfaces,streetPosition.xz*.24).r;
          diffuseColor.rgb*=.54+grain*.92;
        }else if(streetPosition.y>.04){
          float paving=texture2D(surfaces,streetPosition.xz*.39).g;
          diffuseColor.rgb*=.60+.78*paving;
        }else{
          float grass=texture2D(surfaces,streetPosition.xz*.12).b;
          diffuseColor.rgb*=.72+.63*grass;
        }
      }`);
  };
  return mat;
}

export function shopfrontTexture(){
  const c=document.createElement('canvas');c.width=768;c.height=256;
  const g=c.getContext('2d'),rand=rng(4195);
  const wall=g.createLinearGradient(0,18,0,256);
  wall.addColorStop(0,'#77898a');wall.addColorStop(.16,'#43545a');
  wall.addColorStop(.67,'#898779');wall.addColorStop(1,'#55564f');
  g.fillStyle=wall;g.fillRect(0,0,768,256);
  // 橱窗隔着玻璃可见室内灯带与陈列架，街景反光叠加在最外层。
  for(const offset of [12,496]){
    g.fillStyle='#666557';g.fillRect(offset+9,93,193,91);
    for(let row=0;row<3;row++){
      for(let i=0;i<10;i++){
        const h=6+rand()*11;
        g.fillStyle=['#898875','#b5aa90','#7a8983','#a49783'][Math.floor(rand()*4)];
        g.fillRect(offset+12+i*18,116+row*27-h,7+rand()*8,h);
      }
      g.fillStyle='#ac9c80';g.fillRect(offset+8,117+row*27,194,3);
    }
  }
  g.fillStyle='#3c494a';g.fillRect(286,51,171,147);
  g.fillStyle='#878a77';g.fillRect(300,72,137,98);
  g.fillStyle='#d8c8a6';g.fillRect(303,80,128,2);
  for(let i=0;i<6;i++){
    g.fillStyle='#e6d2a9';g.fillRect(i*132+20,30,84,3);
  }
  const glaze=g.createLinearGradient(0,0,160,256);
  glaze.addColorStop(0,'rgba(157,198,210,.51)');glaze.addColorStop(.55,'rgba(127,171,188,.17)');
  glaze.addColorStop(1,'rgba(103,153,170,.34)');
  g.fillStyle=glaze;g.fillRect(0,0,768,256);
  for(let i=-1;i<8;i++){
    const x=i*124;
    g.fillStyle='rgba(186,210,209,.085)';g.beginPath();g.moveTo(x,0);
    g.lineTo(x+28,0);g.lineTo(x+126,256);g.lineTo(x+79,256);g.fill();
  }
  for(const x of [0,132,260,350,434,555,676,765]){
    g.fillStyle='#4a5454';g.fillRect(x,0,5,256);
    g.fillStyle='#aeb6ae';g.fillRect(x+1,0,1.5,256);
  }
  g.fillStyle='#485458';g.fillRect(0,55,768,4);g.fillRect(0,243,768,13);
  g.fillStyle='#c5c8bc';g.fillRect(339,133,3,37);g.fillRect(359,133,3,37);
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

export function glassMaterial(options){
  return new THREE.MeshStandardMaterial({...options,map:facadeTexture(),roughness:.24,metalness:.51,envMapIntensity:.95});
}

export async function addSky(scene){
  const sky=await new THREE.TextureLoader().loadAsync(new URL('../../vendor/textures/day-sky.webp',import.meta.url).href);
  sky.mapping=THREE.EquirectangularReflectionMapping;
  sky.colorSpace=THREE.SRGBColorSpace;
  const response=await fetch(new URL('../../vendor/textures/daylight-rgba16.bin',import.meta.url));
  if(!response.ok)throw Error('日光反射材质读取失败');
  const light=new THREE.DataTexture(new Uint16Array(await response.arrayBuffer()),512,256,THREE.RGBAFormat,THREE.HalfFloatType);
  light.mapping=THREE.EquirectangularReflectionMapping;
  light.colorSpace=THREE.LinearSRGBColorSpace;light.magFilter=light.minFilter=THREE.LinearFilter;light.needsUpdate=true;
  scene.background=sky;scene.environment=light;
  scene.backgroundRotation.y=scene.environmentRotation.y=1.98;
  scene.environmentIntensity=.42;
  scene.fog=new THREE.FogExp2('#bbd0da',.000155);
  const sun=new THREE.DirectionalLight('#fff2d9',2.15);
  sun.position.set(-900,1220,-670);
  sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);
  Object.assign(sun.shadow.camera,{left:-1220,right:1220,top:1250,bottom:-1250,near:60,far:3600});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00009;sun.shadow.normalBias=.35;
  scene.add(sun,new THREE.HemisphereLight('#e2eef9','#b7a18a',1.32));
}
