import * as THREE from '../../vendor/three.module.js';

const folder=new URL('../../data/jiufang-roofs/',import.meta.url);

export function roofUV(x,z,house,index){
  const [dx,dz]=house.axis;
  const east=x-house.center[0],south=z-house.center[1];
  const u=(east*dx+south*dz-house.origin[0])/index.pitch;
  const v=(-east*dz+south*dx-house.origin[1])/index.pitch;
  // 图集上方是首行，Three.js 默认纹理的 v 轴向上。
  return [(house.rect[0]+u)/index.atlas[0],1-(house.rect[1]+v)/index.atlas[1]];
}

export async function loadRoofImagery(loader){
  const [response,texture]=await Promise.all([
    fetch(new URL('index.json',folder)),loader.loadAsync(new URL('roofs.webp',folder).href)
  ]);
  if(!response.ok)throw Error('九街坊屋面航片索引读取失败');
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=8;
  return {index:await response.json(),texture};
}

export function aerialRoofMaterial(base,atlas,observed){
  const material=base.clone();
  // 原屋脊和分块屋瓦的 UV 不动，逐栋正射地址放在单独的坐标中。
  material.onBeforeCompile=shader=>{
    shader.uniforms.roofAtlas={value:atlas};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec2 roofCoord; varying vec2 vRoofCoord;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\n vRoofCoord = roofCoord;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform sampler2D roofAtlas; varying vec2 vRoofCoord;')
      .replace('#include <color_fragment>',`
        vec3 tileColor = diffuseColor.rgb;
        #include <color_fragment>
        vec4 roofPhoto = texture2D(roofAtlas, vRoofCoord);
        vec3 roofColor = mix(vColor.rgb, roofPhoto.rgb, roofPhoto.a);
        float distanceBlend = smoothstep(15.0, 55.0, length(vViewPosition));
        float relief = clamp(dot(tileColor, vec3(.2126,.7152,.0722)) / .60, .46, 1.54);
        vec3 closeColor = ${observed?'tileColor':'roofColor * relief'};
        diffuseColor.rgb = mix(closeColor, roofColor, distanceBlend);
      `);
  };
  material.customProgramCacheKey=()=>observed?'jiufang-surveyed-roof-with-eave-photo':'jiufang-surveyed-roof';
  return material;
}
