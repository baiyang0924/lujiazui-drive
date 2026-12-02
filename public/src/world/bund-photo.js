import * as T from '../../vendor/three.module.js';

// 分层远景只在浦东步道高度启用。通过实测楼座校准近层，远层按拍摄方向回推，
// 江边侧移可看到楼群间的视差；上升到楼顶或靠近浦西后转为独立三维楼座。
const stops=[
  [0,-1010,832],[155,-1058,710],[500,-1130,462],[683,-1164,319],
  [830,-1174,237],[836,-1178,225],[898,-1182,189],[1100,-1200,21],
  [1190,-1203,-59],[1229,-1204,-79],[1250,-1206,-93],
];
function frontage(u){
  let i=0;while(i<stops.length-2&&u>stops[i+1][0])i++;
  const [a,x,z]=stops[i],[b,xx,zz]=stops[i+1],t=(u-a)/(b-a);
  return [x+t*(xx-x),z+t*(zz-z)];
}
function ribbon(scene,far){
  const layer=far?'skyline':'frontage';
  const texture=new T.TextureLoader().load(new URL('../../data/river-photos/bund-'+layer+'.webp',import.meta.url).href);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  const material=new T.MeshBasicMaterial({map:texture,alphaTest:.38,side:T.DoubleSide,transparent:true});
  const xyz=[],uv=[],indices=[];
  for(let i=0;i<=180;i++){
    const u=1250*i/180,[fx,fz]=frontage(u),ratio=far?1.33:1;
    const x=-537+(fx+537)*ratio+(far?0:2.5),z=432+(fz-432)*ratio;
    const ground=519-14*Math.pow(u/1250,1.65),metersPerPixel=.705+u*.000018;
    for(const [v,py] of [[0,522],[1,268]]){
      const y=(ground-py)*metersPerPixel*ratio+(far?-.4:0);
      xyz.push(x,y,z);uv.push(i/180,v);
    }
    if(i<180){const n=i*2;indices.push(n,n+2,n+1,n+2,n+3,n+1);}
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geom.setIndex(indices);geom.computeBoundingSphere();
  const mesh=new T.Mesh(geom,material);mesh.name=far?'浦西天际线实拍远景层':'外滩沿街实拍近景层';mesh.renderOrder=far?0:1;scene.add(mesh);return mesh;
}
function northFront(scene){
  const texture=new T.TextureLoader().load(new URL('../../data/river-photos/bund-north.webp',import.meta.url).href);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  const anchors=[[118,-1204,-92],[175,-1202,-111],[243,-1204,-143],[396,-1210,-188],
    [541,-1216,-239],[657,-1207,-282],[740,-1193,-314],[812,-1176,-343]];
  const xyz=[],uv=[],idx=[];
  for(let i=0;i<=90;i++){
    const t=i/90,u=118+694*t;let j=0;while(j<anchors.length-2&&u>anchors[j+1][0])j++;
    const [a,x,z]=anchors[j],[b,xx,zz]=anchors[j+1],p=(u-a)/(b-a);
    const ground=230+5*t,heightScale=.42-.060*t;
    for(const [v,y] of [[0,237],[1,0]]){xyz.push(x+(xx-x)*p,(ground-y)*heightScale,z+(zz-z)*p);uv.push(t,v);}
    if(i<90){const n=2*i;idx.push(n,n+2,n+1,n+2,n+3,n+1);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map:texture,alphaTest:.24,transparent:true,side:T.DoubleSide}));
  mesh.name='中国银行大楼与外滩北段实拍';mesh.renderOrder=1;scene.add(mesh);return mesh;
}
export function makePhotoBank(scene){
  const meshes=[ribbon(scene,true),ribbon(scene,false),northFront(scene)];
  const covered=scene.getObjectByName('实拍画幅覆盖的外滩建筑');
  function blend(x,z,y){
    const smooth=(a,b,v)=>T.MathUtils.smoothstep(v,a,b);
    return smooth(-940,-740,x)*(1-smooth(-220,80,x))*(1-smooth(12,42,y))*smooth(-670,-260,z)*(1-smooth(575,910,z));
  }
  const clipAmount={value:0},eye={value:new T.Vector2()};
  if(covered)covered.traverse(obj=>{
    if(!obj.isMesh)return;
    const m=obj.material.clone();
    m.onBeforeCompile=sh=>{
      sh.uniforms.photoClip=clipAmount;sh.uniforms.photoEye=eye;
      sh.vertexShader='varying vec3 bankModelPosition;\n'+sh.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\n bankModelPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader='uniform float photoClip;uniform vec2 photoEye;varying vec3 bankModelPosition;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        if(photoClip>.5){
          float slope=(bankModelPosition.z-photoEye.y)/max(.1,photoEye.x-bankModelPosition.x);
          float leftStop=(832.-photoEye.y)/(photoEye.x+1010.);
          float rightStop=(-343.-photoEye.y)/(photoEye.x+1176.);
          if(slope<leftStop-.009&&slope>rightStop+.009)discard;
        }`);
    };
    obj.material=m;
  });
  // 两层采用相同的透明度，以保持最佳观察范围边缘过渡连续。
  return camera=>{
    const amount=blend(camera.position.x,camera.position.z,camera.position.y);
    clipAmount.value=amount;eye.value.set(camera.position.x,camera.position.z);
    for(const mesh of meshes){mesh.visible=amount>.02;mesh.material.opacity=amount;mesh.material.alphaTest=.10*amount;mesh.material.depthWrite=amount>.72;}
  };
}
