import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,inside,polygon} from './geometry.js';

const base=new URL('../../data/facades/',import.meta.url);
const textures=new Map(),textureLoads=[];
export function facadeImage(name,color=true){
  if(!textures.has(name)){
    let complete,failed;
    const ready=new Promise((resolve,reject)=>{complete=resolve;failed=reject;});
    textureLoads.push(ready);
    const map=new THREE.TextureLoader().load(new URL(name+'.webp',base).href,complete,undefined,failed);
    if(color)map.colorSpace=THREE.SRGBColorSpace;
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.anisotropy=8;
    textures.set(name,map);
  }
  return textures.get(name);
}

// 图集一幅覆盖的建筑宽度（米）与楼层数。每段外墙在米制坐标中连续取样。
const sheets={
  Facade001:[19,7], Facade005:[28,12], Facade018A:[13,4], Facade019A:[13,4], Facade020A:[13,4],
  'balcony-light':[20,5], 'balcony-sand':[29,7], 'balcony-tall':[18,8], 'balcony-brick':[20,8], 'balcony-green':[20,7],
  'masonry-grid':[18,6], 'concrete-ribbon':[24,7], 'blue-ribbon':[21,3], 'ribbon-silver':[18,5],
  institutional:[22,4], service:[13,3], garage:[13,1], 'retail-glazing':[8,1],
  'stone-panel':[11,3], 'blank-plaster':[13,1], 'tomson-balcony':[23,9],'tomson-crown':[29,9]
};
const office=['Facade001','Facade005','Facade019A','Facade020A','Facade018A','ribbon-silver'];
const modest=['concrete-ribbon','institutional','masonry-grid','blue-ribbon','service'];
const housing=['balcony-light','balcony-sand','balcony-tall','balcony-green','balcony-brick'];
const neighborhood={
  '东昌新村':'balcony-light','东园一村':'balcony-sand','东园二村':'balcony-light','东园四村':'balcony-sand',
  '三航小区':'balcony-green','浦江茗园':'balcony-sand','中粮·海景壹号':'balcony-tall','盛大金磐花园':'balcony-brick','仁恒滨江园':'balcony-tall'
};
const tomsonTowers=new Map([['r12966760',40],['r12966761',40],['w964405391',44],['w964405392',44]]);
const fixed={
  w803292747:'stone-panel',w404676268:'stone-panel',w165168180:'blank-plaster',
  w281580982:'masonry-grid',w281583582:'ribbon-silver',w40778072:'concrete-ribbon',
  w40778736:'institutional',w965004722:'institutional',w427786590:'stone-panel',
  w958766046:'stone-panel',w526005642:'Facade001',w40779113:'stone-panel'
};
function hash(key){
  let h=2166136261;
  for(const c of key)h=Math.imul(h^c.codePointAt(0),16777619);
  return h>>>0;
}
export function wallSelection(building,hints={}){
  const key=building.id,seed=hash(building.parentId||key),type=building.type,name=building.name||'';
  if(tomsonTowers.has(key))return 'tomson-balcony';
  if(fixed[key])return fixed[key];
  if(hints.material==='glass'||hints.material==='mirror')return office[seed%office.length];
  const residential=type==='residential'||type==='apartments'||/公寓|住宅/.test(name);
  if(residential||(!name&&hints.estate&&building.height>10))return neighborhood[hints.estate]||housing[seed%housing.length];
  if(type==='hospital'||type==='kindergarten'||/医院|学校|管理楼/.test(name))return 'institutional';
  if(type==='retail'&&building.height<15)return 'stone-panel';
  if(building.height<6)return 'service';
  if(building.height>62||type==='office'||/银行|金融|大厦/.test(name))return office[seed%office.length];
  return modest[seed%modest.length];
}

export function setTowerHeights(world){
  for(const b of world.buildings){
    const floors=tomsonTowers.get(b.id);
    if(floors&&['estimate','CNBH 2020'].includes(b.heightSource)){
      b.height=floors===44?153:137;b.heightSource='汤臣组团楼层与高度资料';
    }
  }
}
function face(batch,a,b,y0,y1,u0,u1,v0,v1,color){
  const p=[a[0],y0,a[1]],q=[b[0],y0,b[1]],s=[a[0],y1,a[1]],r=[b[0],y1,b[1]];
  batch.vertex(p,color,u0,v0);batch.vertex(q,color,u1,v0);batch.vertex(r,color,u1,v1);
  batch.vertex(p,color,u0,v0);batch.vertex(r,color,u1,v1);batch.vertex(s,color,u0,v1);
}
function matFor(name){
  const options={map:facadeImage(name),vertexColors:true,side:THREE.DoubleSide};
  if(!name.startsWith('Facade'))return new THREE.MeshStandardMaterial({...options,roughness:.75,metalness:.05});
  const surface=facadeImage(name+'-surface',false);
  return new THREE.MeshStandardMaterial({...options,normalMap:facadeImage(name+'-normal',false),
    normalScale:new THREE.Vector2(.7,.7),roughnessMap:surface,metalnessMap:surface,roughness:.86,metalness:.72,envMapIntensity:.98});
}

export async function districtFacades(world,scene){
  const response=await fetch(new URL('buildings.json',base));
  if(!response.ok)throw Error('街区立面属性未能载入');
  const properties=await response.json(),batches=new Map(), roof=new GeometryBatch();
  const ordinary=new Map();
  world.facadeInfo=ordinary;
  function batchFor(key){
    if(!batches.has(key))batches.set(key,new GeometryBatch());
    return batches.get(key);
  }
  function roofAt(b,y){
    const start=roof.uv.length;
    polygon(roof,b.footprint,b.holes,y,'#e0dbce');
    // 三角化仅决定覆盖范围，屋面的铺装坐标在相邻三角形间保持连续。
    for(let i=start;i<roof.uv.length;i+=2){
      const vertex=i/2*3;roof.uv[i]=roof.xyz[vertex]/12;roof.uv[i+1]=roof.xyz[vertex+2]/12;
    }
  }
  function wrap(b,y0=0){
    const props={...properties[b.parentId],...properties[b.id]},key=wallSelection(b,props);
    const h=b.height;if(h<=y0)return;
    const home=housing.includes(key)||tomsonTowers.has(b.id);
    const levels=tomsonTowers.get(b.id)||props.levels||Math.max(1,Math.round((h-y0)/(home?3.05:3.8)));
    const floor=(h-y0)/Math.max(1,levels),[sheetWidth,rows]=sheets[key];
    const isTower=tomsonTowers.has(b.id),phase=(hash(b.id)%997)/997;
    const lowRise=key==='service'||key==='stone-panel'||key==='blank-plaster';
    const plinthHeight=y0||h<4||isTower?0:Math.min(h,home?Math.min(floor,3.5):Math.min(floor*1.2,5));
    const plinthKey=home?'masonry-grid':b.type==='retail'?'retail-glazing':lowRise?'service':'Facade001';
    const tint=props.colour||'#ffffff';
    for(const ring of [b.footprint,...(b.holes||[])]){
      let along=0;
      for(let i=0;i<ring.length;i++){
        const a=ring[i],next=ring[(i+1)%ring.length],width=Math.hypot(next[0]-a[0],next[1]-a[1]);
        if(width<.025)continue;
        const u0=along/sheetWidth+phase,u1=(along+width)/sheetWidth+phase;
        if(plinthHeight){
          const bays=sheets[plinthKey][0],factor=plinthKey==='Facade001'?1/7:1/sheets[plinthKey][1];
          face(batchFor(plinthKey),a,next,0,plinthHeight,along/bays,(along+width)/bays,0,factor,'#e3e3dd');
        }
        const start=y0+plinthHeight,end=isTower?h-19:h;
        if(end>start){
          face(batchFor(key),a,next,start,end,u0,u1,start/(floor*rows),end/(floor*rows),tint);
        }
        if(isTower){
          // 四栋住宅采用组团自身的临江阳台与塔冠采样。每层阳台唇口向外挑出，转角可见厚度。
          face(batchFor('tomson-crown'),a,next,end,h,along/29,(along+width)/29,0,1,'#ffffff');
          const dx=(next[0]-a[0])/width,dz=(next[1]-a[1])/width;
          let nx=-dz,nz=dx;
          if(inside((a[0]+next[0])/2+nx*.12,(a[1]+next[1])/2+nz*.12,ring)){nx=-nx;nz=-nz;}
          if(width>5&&nx<.15){
            const ao=[a[0]+nx*.46,a[1]+nz*.46],bo=[next[0]+nx*.46,next[1]+nz*.46],shelf=batchFor('stone-panel');
            for(let story=2;story<levels-5;story++){
              const y=story*floor;
              face(shelf,ao,bo,y,y+.16,0,width/7,0,.055,'#c7b794');
              shelf.quad([a[0],y+.16,a[1]],[next[0],y+.16,next[1]],[bo[0],y+.16,bo[1]],[ao[0],y+.16,ao[1]],'#d5c9b8');
            }
          }
        }
        along+=width;
      }
    }
    roofAt(b,h);
    ordinary.set(b.id,{key,estate:props.estate||'',source:isTower?'汤臣一品实拍阳台与塔冠取样':'按建筑用途选取的材质参考'});
  }
  function finish(){
    for(const [key,batch] of batches)batch.finish(scene,matFor(key),'街区外墙 · '+key);
    const roofMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88,side:THREE.DoubleSide});
    const grain=new THREE.TextureLoader().load(new URL('../../vendor/textures/ground-surfaces.jpg',import.meta.url).href);
    grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    roofMaterial.onBeforeCompile=shader=>{
      shader.uniforms.roofGrain={value:grain};
      shader.vertexShader='varying vec2 roofUV;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nroofUV=uv;');
      shader.fragmentShader='uniform sampler2D roofGrain;varying vec2 roofUV;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=.53+.62*texture2D(roofGrain,roofUV).g;');
    };
    roof.finish(scene,roofMaterial,'街区屋顶铺装');
    return Promise.all(textureLoads);
  }
  return {wrap,finish};
}
