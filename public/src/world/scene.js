import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,polygon,box,inside} from './geometry.js';
import {addLandmarks} from './landmarks.js';
import {makeStreets,plantTrees,SignAtlas} from './streets.js';
import {addSky,addGroundShadows,facadeTexture,streetMaterial,glassMaterial,shopfrontTexture,rng} from './surfaces.js';

const towerColors=['#a5bac0','#b7c6c3','#97b4c1','#adc0c4','#c0c5ba','#91a7b0','#b5b4a8'];
const houseColors=['#d7cbbb','#d7cbb0','#ced0c3','#d7d5ca','#c2c7bb','#c8baaa'];
const shopCategories=new Set(['food','shop','bank','mall','cinema']);

function exterior(batch,ring,h,color,base=0){
  for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i], [xx,zz]=ring[(i+1)%ring.length],w=Math.hypot(xx-x,zz-z);
    if(w<.02)continue;
    batch.quad([x,base,z],[xx,base,zz],[xx,h,zz],[x,h,z],color,w/24,(h-base)/25,base/25);
  }
}

function nearRoad(center,segments){
  let best=Infinity,point=center;
  for(const r of segments){
    const dx=center[0]-r.p[0], dz=center[1]-r.p[1], t=Math.min(r.len,Math.max(0,dx*r.dx+dz*r.dz));
    const x=r.p[0]+r.dx*t,z=r.p[1]+r.dz*t,d=(x-center[0])**2+(z-center[1])**2;
    if(d<best){best=d;point=[x,z];}
  }
  return point;
}

function frontage(building,segments) {
  const poly=building.footprint,target=nearRoad(building.position??poly[0],segments);
  let best=Infinity,side=null;
  for(let i=0;i<poly.length;i++){
    const [x0,z0]=poly[i],[x1,z1]=poly[(i+1)%poly.length];
    const w=Math.hypot(x1-x0,z1-z0);if(w<5)continue;
    let dx=(x1-x0)/w,dz=(z1-z0)/w;
    const x=(x0+x1)/2,z=(z0+z1)/2;
    if(inside(x-dz*.2,z+dx*.2,poly)){dx=-dx;dz=-dz;}
    const toward=(-dz)*(target[0]-x)+dx*(target[1]-z);
    const score=Math.hypot(target[0]-x,target[1]-z)+(toward<0?50:0)-Math.min(26,w)*.5;
    if(score<best){best=score;side={x,z,dx,dz,w};}
  }
  return side;
}
function putSign(signs,text,kind,side,y,maxWidth,maxHeight,shift=0,stand=.23){
  const w=Math.min(maxWidth,text.length*maxHeight*1.12+maxHeight);
  const h=Math.min(maxHeight,w/Math.max(3.5,text.length*.92));
  const {x,z,dx,dz}=side;
  signs.add(text,kind,x+shift*dx-stand*dz,y,z+shift*dz+stand*dx,dx,dz,w,h);
}

function placePhoto(scene,url,side,maxHeight,shift=0,maxWidth=side.w,shop=false){
  if(typeof url!=='string'||!url.startsWith('/data/user-photos/'))return;
  new THREE.TextureLoader().load(url,texture=>{
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
    const aspect=texture.image.width/texture.image.height;
    const limit=shop||aspect<1.5?Math.min(maxHeight,2.8):maxHeight;
    const w=Math.min(maxWidth*.94,limit*aspect),h=w/aspect;
    const photo=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:texture}));
    // 平面正面朝街。按照片原始宽高比缩放，上缘留出楼名牌，底部稍高于地面。
    const {x,z,dx,dz}=side;
    const offset=shop?.36:.17;
    photo.position.set(x+shift*dx-offset*dz,.2+h/2,z+shift*dz+offset*dx);
    photo.rotation.y=Math.atan2(-dz,dx);
    scene.add(photo);
  },undefined,()=>{});
}

function buildings(scene,world,solid,glass,masonry,shopWindows,segments,signs) {
  const occupants=new Map(),random=rng(1411);
  for(const poi of world.pois){
    if(!poi.buildingId||!poi.name)continue;
    if(!occupants.has(poi.buildingId))occupants.set(poi.buildingId,[]);
    occupants.get(poi.buildingId).push(poi);
  }
  for(const b of world.buildings){
    if(!b.footprint?.length)continue;
    const h=b.height,sites=occupants.get(b.id)||[];
    const smooth=h>75||b.type==='office'||b.type==='commercial';
    const cladding=smooth?glass:masonry, palette=smooth?towerColors:houseColors;
    const c=palette[Math.floor(random()*palette.length)];
    exterior(cladding,b.footprint,h,c);
    for(const hole of b.holes??[]) exterior(cladding,hole,h,c);
    polygon(solid,b.footprint,b.holes,h,smooth?'#adb5b1':'#bcb5a6');
    // 屋顶封边和通风设备在俯瞰时提供尺度。只在设备四角均落入屋面时摆放。
    const [cx,cz]=b.position??b.footprint[0];
    if(h>=8&&[[-4,-4],[4,-4],[-4,4],[4,4]].every(([a,d])=>
      inside(cx+a,cz+d,b.footprint)&&!b.holes?.some(hole=>inside(cx+a,cz+d,hole)))) {
      box(solid,cx,h,cz,6.5,1.25,5.7,'#a5aaa3');
      box(solid,cx+1,h+1.26,cz,2.1,.26,2.7,'#89918d');
    }
    if(h>45){
      for(let i=0;i<b.footprint.length;i++){
        const p=b.footprint[i],q=b.footprint[(i+1)%b.footprint.length];
        solid.quad([p[0],h-.65,p[1]],[q[0],h-.65,q[1]],[q[0],h+.45,q[1]],[p[0],h+.45,p[1]],'#c2c3b5');
      }
    }
    if(!b.name&&!sites.length)continue;
    const side=frontage(b,segments);if(!side)continue;
    const title=b.name||sites.find(p=>['office','mall','hotel','school','hospital','museum'].includes(p.category))?.name;
    if(title)putSign(signs,title,'building',side,Math.min(h-2.1,7.4),side.w*.9,2.1);
    if(title&&h>90)putSign(signs,title,'building',side,h-8,side.w*.88,3.5);
    const facadePhoto=world.userPhotos?.[title];
    if(facadePhoto)placePhoto(scene,facadePhoto,side,Math.max(2,h-1));
    const shops=sites.filter(p=>shopCategories.has(p.category)&&p.name!==title).slice(0,Math.min(4,Math.floor(side.w/6)));
    const cellWidth=Math.min(12,side.w/Math.max(1,shops.length));
    shops.forEach((shop,i)=>{
      const shift=(i-(shops.length-1)/2)*cellWidth;
      const [dx,dz]=[side.dx,side.dz], x=side.x+dx*shift-.26*dz,z=side.z+dz*shift+.26*dx;
      const point=(u,y,front=0)=>[x+u*dx-front*dz,y,z+u*dz+front*dx];
      shopWindows.quad(point(-cellWidth*.47,.13),point(cellWidth*.47,.13),point(cellWidth*.47,3.1),point(-cellWidth*.47,3.1),'#ffffff');
      putSign(signs,shop.name,'shop',side,3.1,cellWidth*.95,1.34,shift,.31);
      if(!facadePhoto&&world.userPhotos?.[shop.name])
        placePhoto(scene,world.userPhotos[shop.name],side,2.8,shift,cellWidth,true);
    });
  }
  for(const part of world.buildingParts??[]){
    const base=part.minHeight??0;
    if(!part.footprint?.length||part.height<=base)continue;
    const color=towerColors[Math.floor(random()*towerColors.length)];
    exterior(glass,part.footprint,part.height,color,base);
    for(const hole of part.holes??[])exterior(glass,hole,part.height,color,base);
    polygon(solid,part.footprint,part.holes,part.height,'#acb7b5');
  }
}

function waterMaterial(){
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    fog:true,
    vertexShader:`varying vec2 waterPos;
      #include <fog_pars_vertex>
      void main(){
        waterPos=position.xz;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`varying vec2 waterPos;
      #include <fog_pars_fragment>
      void main(){
        vec2 p=waterPos;
        float band=sin(p.y*1.48+sin(p.x*.041+sin(p.y*.04)*2.2)*2.7+sin(p.x*.21)*.6);
        float spark=smoothstep(.80,1.,band)*smoothstep(.15,.88,sin(p.x*.29+p.y*.065));
        spark*=1.-smoothstep(.15,1.7,fwidth(p.y));
        float broad=.5+.5*sin(p.x*.016+p.y*.033+sin(p.y*.033)*1.4);
        vec3 base=mix(vec3(.145,.273,.27),vec3(.205,.367,.35),broad*.65);
        gl_FragColor=vec4(base+vec3(.145,.125,.095)*spark,1.);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

export function buildCity(scene,world) {
  addSky(scene);
  const solid=new GeometryBatch(),glass=new GeometryBatch(),masonry=new GeometryBatch();
  const terrain=new GeometryBatch(),surface=new GeometryBatch(),boards=new GeometryBatch(),shopWindows=new GeometryBatch();
  const signs=new SignAtlas(boards);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(22000,22000),new THREE.MeshLambertMaterial({color:'#b9beaa'}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.14;scene.add(floor);
  for(const p of world.parks)polygon(terrain,p.footprint,p.holes,.02,'#9aad86');
  for(const w of world.water)for(const ring of w.polygons)polygon(surface,ring,w.holes,.036,'#ffffff');
  const {trees,segments}=makeStreets(world,terrain,solid,signs);
  buildings(scene,world,solid,glass,masonry,shopWindows,segments,signs);
  addLandmarks(world,solid,glass);
  const opt={vertexColors:true,side:THREE.DoubleSide};
  terrain.finish(scene,streetMaterial(opt),'道路与绿地');
  solid.finish(scene,new THREE.MeshLambertMaterial(opt),'城市构件与地标');
  glass.finish(scene,glassMaterial(opt),'玻璃幕墙');
  masonry.finish(scene,new THREE.MeshLambertMaterial({...opt,map:facadeTexture(true)}),'普通建筑外墙');
  boards.finish(scene,new THREE.MeshBasicMaterial({side:THREE.DoubleSide,map:signs.texture()}),'建筑店铺与路名牌');
  shopWindows.finish(scene,new THREE.MeshBasicMaterial({side:THREE.DoubleSide,map:shopfrontTexture()}),'临街橱窗');
  surface.finish(scene,waterMaterial(),'黄浦江与水面');
  plantTrees(scene,trees);
  addGroundShadows(scene,world,trees);
}
