import * as THREE from '../../vendor/three.module.js';
import {GeometryBatch,beam} from './geometry.js';
import {hasShopTree} from './jiufang-roadfix.js';

const TWO_PI=Math.PI*2, SIDES=12, SLOTS=64, SLOT=32, CELL=240;
// 树冠横剖面由底部到梢端。侧面上下封口，正上方看不到三张相交的平面。
const sections=[[.29,.28],[.39,.69],[.54,.95],[.70,1],[.83,.81],[.935,.49]];
const up=new THREE.Vector3(0,1,0);

function texture(name,colour=true,repeat=false){
  const t=new THREE.TextureLoader().load(new URL('../../data/jinyang/'+name+'.webp',import.meta.url).href);
  if(colour)t.colorSpace=THREE.SRGBColorSpace;
  if(repeat){t.wrapS=THREE.RepeatWrapping;t.wrapT=THREE.RepeatWrapping;}
  t.anisotropy=8;
  return t;
}

function crownMaterial() {
  const material=new THREE.MeshBasicMaterial({map:texture('canopy-tops'),vertexColors:true,side:THREE.FrontSide,toneMapped:false});
  const grain=texture('canopy-leaf-detail',false,true);
  // 远处保留每棵树所在处的实际树冠颜色；步行靠近时叠入从浦东叶片实拍分离的细节。
  material.onBeforeCompile=shader=>{
    shader.uniforms.leafGrain={value:grain};
    shader.vertexShader='varying vec3 vCrownWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vCrownWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vCrownWorld;\nuniform sampler2D leafGrain;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 eyeOffset=cameraPosition-vCrownWorld;
      float dist=length(eyeOffset), nearLeaves=1.-smoothstep(23.,104.,dist);
      if(nearLeaves>.001){
        // 街面眼高要透过真实叶缘看到分枝；俯视时保留正射照片的完整冠顶。
        float fromAbove=smoothstep(.15,.75,eyeOffset.y/max(.001,dist));
        float replaceSide=nearLeaves*(1.-fromAbove);
        vec3 cell=floor(vCrownWorld*17.);
        float phase=fract(sin(dot(cell,vec3(12.9898,78.233,32.315)))*43758.5453);
        if(replaceSide>.995 || phase<replaceSide)discard;
        vec2 uvGrain=vec2(vCrownWorld.x+.37*vCrownWorld.z,vCrownWorld.z+.83*vCrownWorld.y)*.77;
        float detail=texture2D(leafGrain,uvGrain).r-.5;
        diffuseColor.rgb*=1.+nearLeaves*detail*1.18;
      }`);
  };
  return material;
}

function edgeMaterial(){
  const material=new THREE.MeshBasicMaterial({map:texture('canopy-foliage'),alphaTest:.38,side:THREE.DoubleSide,vertexColors:true,toneMapped:false});
  // 叶簇仅给近处边缘增加离散枝叶。无人机高度离开树梢后完全由实体树冠与顶部影像组成。
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float vCrownNear;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vCrownNear=1.-smoothstep(62.,117.,length(mvPosition.xyz));');
    shader.fragmentShader='varying float vCrownNear;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a*=vCrownNear;\n #include <alphatest_fragment>');
  };
  return material;
}

function seedOf(x,z){
  const a=(Math.round(x*10)*73856093)>>>0,b=(Math.round(z*10)*19349663)>>>0;
  return ((a^b)>>>0)/4294967296;
}

function ringPoint(angle,phase,aspect){
  const theta=angle+phase;
  const lobe=1+.085*Math.sin(theta*3+.30)+.062*Math.cos(theta*5-.37)+.047*Math.sin(theta*7+1.19);
  return [Math.cos(angle)*lobe*aspect,Math.sin(angle)*lobe/aspect];
}

function crownChunk(){
  return {positions:[],colors:[],uvs:[],indices:[],trees:[]};
}

function writeTree(chunk,x,z,h,w,index,rows) {
  const seed=seedOf(x,z),phase=seed*TWO_PI, aspect=.88+.24*((seed*1327)%1), radius=Math.max(3,w)*.44;
  const twist=.25*Math.sin(phase*4),start=chunk.positions.length/3;
  const column=index%SLOTS,row=Math.floor(index/SLOTS);
  const vertex=(dx,dy,dz,shade)=>{
    chunk.positions.push(x+dx,dy,z+dz);chunk.colors.push(shade,shade,shade);
    // 两像素边缘留给 mipmap。UV 按世界正北定向，绕树观察时树冠纹理仍留在原处。
    const u=THREE.MathUtils.clamp(.50+dx/w,.01,.99),v=THREE.MathUtils.clamp(.50+dz/w,.01,.99);
    chunk.uvs.push((column+(2.5+27*u)/SLOT)/SLOTS,1-(row+(2.5+27*v)/SLOT)/rows);
  };
  for(const [j,[height,span]] of sections.entries()){
    for(let k=0;k<SIDES;k++){
      const angle=phase+k*TWO_PI/SIDES+(j-2)*twist*.135;
      const [vx,vz]=ringPoint(angle,phase,aspect),lift=Math.sin(2*angle-phase+j*.67)*.026+Math.cos(3*angle+phase*.68)*.020;
      // 中心偏移和非对称分枝让相邻遥感冠幅仍有各自轮廓。
      const dx=radius*(span*vx+.085*Math.sin(phase)*height),dz=radius*(span*vz+.065*Math.cos(phase+.68)*height);
      const shade=.67+.32*height+span*(.045*Math.cos(angle)-.02*Math.sin(angle));
      vertex(dx,h*(height+lift),dz,shade);
      if(j){
        const a=start+(j-1)*SIDES+k,b=start+(j-1)*SIDES+(k+1)%SIDES,c=b+SIDES,d=a+SIDES;
        chunk.indices.push(a,d,b,b,d,c);
      }
    }
  }
  const bottom=chunk.positions.length/3;vertex(0,h*.265,0,.67);
  const top=chunk.positions.length/3;vertex(radius*.103*Math.sin(phase),h,radius*.081*Math.cos(phase),1);
  const last=start+(sections.length-1)*SIDES;
  for(let k=0;k<SIDES;k++){
    const next=(k+1)%SIDES;
    chunk.indices.push(bottom,start+k,start+next,last+k,top,last+next);
  }

  chunk.trees.push([x,z,h,phase,radius,aspect]);
}

function branchLeaves() {
  const b=new GeometryBatch();
  // 三层枝团各围绕不同的分杈。投影方向彼此错开；近处的树缘由摄影透明通道给出。
  for(const [j,[count,radial,base,width,height]] of [[7,.64,.27,.70,.45],[6,.48,.46,.73,.44],[4,.27,.63,.65,.35]].entries()){
    for(let k=0;k<count;k++){
      const angle=k*TWO_PI/count+j*1.86, wave=Math.sin(k*3.73+j*1.24);
      const cx=Math.cos(angle)*radial*(1+.09*wave),cz=Math.sin(angle)*radial*(1-.06*wave);
      for(const skew of [-.54,.68]){
        const a=angle+skew,tx=-Math.sin(a),tz=Math.cos(a),nx=Math.cos(angle),nz=Math.sin(angle);
        const w=width*(1+.12*wave),y=base+.031*wave;
        const pos=(along,push,h)=>[cx+tx*along+nx*push,h,cz+tz*along+nz*push];
        b.quad(pos(-w,.11,y),pos(w,.095,y+.014),pos(w*.74,-.11,y+height),
          pos(-w*.82,-.10,y+height+.02*wave),['#f1f2e8','#e1e6d8','#fbfaee'][(k+j)%3]);
      }
    }
  }
  return b.finish(new THREE.Group(),null,'近地叶簇').geometry;
}

function trunkGeometry(){
  const b=new GeometryBatch();
  beam(b,[0,.007,0],[.012,.53,.005],.018,'#888475',6,.009);
  beam(b,[.006,.31,.003],[.145,.55,.043],.013,'#8f8a77',4,.005);
  beam(b,[.007,.35,0],[-.12,.59,-.11],.011,'#827f71',4,.004);
  const temp=new THREE.Group(),material=new THREE.MeshLambertMaterial({vertexColors:true});
  return [b.finish(temp,material,'枝干').geometry,material];
}

export function buildJinyangCanopy(group,points) {
  if(!Array.isArray(points)||!points.length)return;
  // 顶纹按归档数据行号配准。编辑器中的临时数据、其他地区和测试场景都采用独立的实体几何，
  // 无需请求金杨纹理，也不会把截短样本错当成完整图集。
  const first=points[0],last=points.at(-1),slotCount=4340;
  const original=points.length===slotCount && first?.[0]===8127.5 && first[1]===-1984.6 &&
    last?.[0]===8300 && last[1]===-697;
  const validSlot=slot=>Number.isInteger(slot)&&slot>=0&&slot<slotCount;
  const referenced=original || points.every(p=>Array.isArray(p)&&validSlot(p[4]));
  const surveyed=referenced&&typeof document!=='undefined';
  const rows=Math.ceil(slotCount/SLOTS),chunks=new Map();
  for(const [i,point] of points.entries()){
    if(!Array.isArray(point)||point.length<4||!point.slice(0,4).every(Number.isFinite))continue;
    const [x,z,h,w]=point;
    if(h<=0||w<=0||hasShopTree(x,z))continue;
    const key=Math.floor(x/CELL)+','+Math.floor(z/CELL);
    if(!chunks.has(key))chunks.set(key,crownChunk());
    writeTree(chunks.get(key),x,z,h,w,validSlot(point[4])?point[4]:i,rows);
  }
  if(!chunks.size)return;
  const top=surveyed?crownMaterial():new THREE.MeshBasicMaterial({color:'#697e55',vertexColors:true});
  const edges=surveyed?edgeMaterial():null, edgeGeometry=surveyed?branchLeaves():null, [wood,woodMaterial]=trunkGeometry();
  const axis=new THREE.Quaternion(),location=new THREE.Vector3(),scale=new THREE.Vector3(),matrix=new THREE.Matrix4();
  for(const chunk of chunks.values()){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(chunk.positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(chunk.uvs,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(chunk.colors,3));
    geo.setIndex(chunk.indices);geo.computeBoundingSphere();
    const shell=new THREE.Mesh(geo,top);shell.name='金杨逐树实景立体树冠';shell.castShadow=true;group.add(shell);
    const leaves=edges?new THREE.InstancedMesh(edgeGeometry,edges,chunk.trees.length):null;
    const trunks=new THREE.InstancedMesh(wood,woodMaterial,chunk.trees.length);
    for(const [i,[x,z,h,phase,radius,aspect]] of chunk.trees.entries()){
      axis.setFromAxisAngle(up,phase);location.set(x,0,z);scale.setScalar(h);
      matrix.compose(location,axis,scale);trunks.setMatrixAt(i,matrix);
      if(leaves){
        scale.set(radius*aspect,h,radius/aspect);
        matrix.compose(location,axis,scale);leaves.setMatrixAt(i,matrix);
      }
    }
    if(leaves){
      leaves.computeBoundingSphere();leaves.name='金杨近地枝梢 · 浦东实拍叶缘';
      // 按空间网格剔除远处的高精叶簇，网格内由着色器继续平滑过渡。
      const center=leaves.boundingSphere.center;
      const lod=new THREE.LOD();lod.name='金杨近景枝叶';lod.position.copy(center);
      leaves.position.copy(center).multiplyScalar(-1);
      lod.addLevel(leaves,0);lod.addLevel(new THREE.Object3D(),leaves.boundingSphere.radius+120);group.add(lod);
    }
    trunks.computeBoundingSphere();trunks.name='金杨街巷树干和分枝';group.add(trunks);
  }
}
