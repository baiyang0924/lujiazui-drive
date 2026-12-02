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
  const mat=new THREE.MeshPhongMaterial({...options,map:facadeTexture(),shininess:58,specular:'#65777f'});
  // 用观察方向和建筑高度混合天光反射，让玻璃在街面仰视及高处俯视时有不同的明暗。
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float facadeHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfacadeHeight=position.y;');
    shader.fragmentShader='varying float facadeHeight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 direction=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float high=smoothstep(-.22,.45,direction.y+min(facadeHeight/1400.,.34));
      float band=.5+.5*sin(atan(direction.x,direction.z)*5.3+facadeHeight*.006);
      vec3 sky=mix(vec3(.10,.155,.19),vec3(.40,.63,.77),high);
      float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      outgoingLight=mix(outgoingLight,sky*(.74+.40*band),.19+.22*fresnel);
      #include <opaque_fragment>`);
  };
  return mat;
}

export function addSky(scene) {
  const haze = '#c9dce1';
  scene.background=new THREE.Color(haze);
  scene.fog=new THREE.FogExp2(haze,.000205);
  const hemi=new THREE.HemisphereLight('#ebf3fa','#c2bb9f',1.7);
  const sun=new THREE.DirectionalLight('#ffefcf',2.0);
  sun.position.set(-900,1250,-650);
  scene.add(hemi,sun);
  // 天空随相机平移，防止在可漫游地图边缘露出球体边缘。
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,18),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false,
    uniforms:{
      horizon:{value:new THREE.Color(haze)},zenith:{value:new THREE.Color('#528db8')},
      middle:{value:new THREE.Color('#83b7d4')},cloud:{value:new THREE.Color('#f4f4ed')}
    },
    vertexShader:`varying vec3 direction;
      void main(){
        direction=position;
        vec4 pos=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=pos.xyww;
      }`,
    fragmentShader:`uniform vec3 horizon;uniform vec3 middle;uniform vec3 zenith;uniform vec3 cloud;
      varying vec3 direction;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(direction);
        float y=max(d.y,0.);
        vec3 col=mix(horizon,middle,smoothstep(-.015,.22,y));
        col=mix(col,zenith,smoothstep(.23,1.,y));
        vec2 p=d.xz/max(.055,y)*vec2(2.1,3.1);
        float cloudMass=noise(p)*.54+noise(p*2.14)*.29+noise(p*4.1)*.12+noise(p*8.4)*.05;
        float opacity=smoothstep(.48,.74,cloudMass)*smoothstep(.025,.22,y);
        col=mix(col,cloud,opacity*.46);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder=-100;
  sky.frustumCulled=false;
  scene.add(sky);
}

// 将静态建筑的地面投影烘焙到一张透明图上，让道路和人行道在街面视角都有阴影。
export function addGroundShadows(scene,world,trees) {
  const {minX,maxX,minZ,maxZ}=world.meta.bounds;
  const width=maxX-minX, height=maxZ-minZ;
  const cvs=document.createElement('canvas');
  cvs.width=cvs.height=2048;
  const ctx=cvs.getContext('2d');
  ctx.setTransform(cvs.width/width,0,0,cvs.height/height,-minX*cvs.width/width,-minZ*cvs.height/height);
  const fill = ring => {
    if(!ring?.length) return;
    ctx.beginPath();
    ctx.moveTo(ring[0][0],ring[0][1]);
    for(const [x,z] of ring.slice(1)) ctx.lineTo(x,z);
    ctx.closePath();ctx.fill();
  };
  ctx.fillStyle='#465464';
  for(const b of [...world.buildings,...(world.buildingParts??[]),...world.landmarks]){
    let poly=b.footprint;
    if(!poly?.length) continue;
    const dx=b.height*.51, dz=b.height*.32;
    const projected=poly.map(([x,z])=>[x+dx,z+dz]);
    fill(poly);fill(projected);
    for(let i=0;i<poly.length;i++){
      const j=(i+1)%poly.length;
      fill([poly[i],poly[j],projected[j],projected[i]]);
    }
  }
  for(const [x,z,r] of trees){
    ctx.beginPath();ctx.ellipse(x+2.5,z+1.7,r*1.12,r*.83,.4,0,Math.PI*2);ctx.fill();
  }
  const tex=new THREE.CanvasTexture(cvs);
  tex.colorSpace=THREE.SRGBColorSpace;
  const layer=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({
    map:tex,transparent:true,opacity:.26,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  }));
  layer.rotation.x=-Math.PI/2;
  layer.position.set((minX+maxX)/2,.15,(minZ+maxZ)/2);
  scene.add(layer);
}
