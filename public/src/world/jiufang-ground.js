import * as THREE from '../../vendor/three.module.js';

export async function addJiufangGround(group){
  const root=new URL('../../data/',import.meta.url);
  const loader=new THREE.TextureLoader();
  const names=['jiufang-ground/ground.png','jinyang-pavement/zaozhuang-asphalt.webp',
    'road-surfaces/pavement_03-Diffuse.webp','median-gardens/groundcover.webp'];
  const [grid,...maps]=await Promise.all([
    fetch(new URL('jiufang-ground/grid.json',root)).then(r=>{if(!r.ok)throw Error('九街坊地面范围读取失败');return r.json();}),
    ...names.map(name=>loader.loadAsync(new URL(name,root).href))
  ]);
  for(const texture of maps.slice(1)){
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  }
  const width=grid.east-grid.west,depth=grid.south-grid.north;
  const material=new THREE.MeshLambertMaterial({map:maps[0]});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{roadGrain:{value:maps[1]},pavers:{value:maps[2]},
      groundcover:{value:maps[3]},extent:{value:new THREE.Vector2(width,depth)}});
    shader.fragmentShader='uniform sampler2D roadGrain,pavers,groundcover;uniform vec2 extent;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 cover = texture2D(map,vMapUv);
      if(cover.a < 0.5) discard;
      vec2 meters = vMapUv*extent;
      vec3 paverSample=texture2D(pavers,meters/3.8).rgb;
      float luma=dot(paverSample,vec3(.21,.72,.07));
      vec3 pavement=mix(vec3(luma),paverSample,.13)*vec3(1.13,1.12,1.10);
      vec3 asphalt=texture2D(roadGrain,meters/3.2).rgb;
      vec3 planting=texture2D(groundcover,meters/2.7).rgb*vec3(.64,.70,.54);
      vec3 hardscape=mix(pavement,asphalt,cover.g);
      diffuseColor.rgb*=mix(hardscape,planting,cover.r)*(1.0-.34*cover.b);
    `);
  };
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(width,depth),material);
  surface.name='九街坊 · 按遥感地类铺设的庭院与树池';surface.receiveShadow=true;
  surface.rotation.x=-Math.PI/2;surface.position.set((grid.west+grid.east)/2,.018,(grid.north+grid.south)/2);
  group.add(surface);
}
