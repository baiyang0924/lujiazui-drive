import * as T from '../../vendor/three.module.js';

const folder = new URL('../../data/aerial-ground/', import.meta.url);
const clamp = T.MathUtils.clamp;
const limits = {9:Infinity,13:26000,16:12500,18:3300};

// 江面比街道低约两米。对江面开孔，保留三维水面的波光、岸线和渡船。
export function shoreMask(river) {
  const points=river.flatMap(rings=>rings[0]);
  const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
  const x0=Math.min(...xs)-36,z0=Math.min(...zs)-36,x1=Math.max(...xs)+36,z1=Math.max(...zs)+36;
  const page = document.createElement('canvas');
  page.width=1024;page.height=1536;
  const ctx = page.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0,0,page.width,page.height);
  ctx.fillStyle = 'black';
  for (const rings of river) {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach(([x,z], i) => ctx[i ? 'lineTo' : 'moveTo']((x-x0)/(x1-x0)*page.width,(z-z0)/(z1-z0)*page.height));
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  const texture=new T.CanvasTexture(page);texture.channel=1;
  return {texture,x0,z0,x1,z1};
}

export async function createAerialGround(scene, river, maxAnisotropy, {groundHeight=.38,opacityScale=1}={}) {
  const response = await fetch(new URL('index.json', folder));
  if (!response.ok) throw Error('本地正射影像索引读取失败');
  const data = await response.json();
  const shore=river ? river.shore ?? shoreMask(river.rings) : null;
  const group = new T.Group();
  group.name = '上海 '+data.year+' 正射影像';
  scene.add(group);
  const tiles = data.tiles.map(t => {
    const [x,z,e,s]=t.bounds;
    return {...t, box:new T.Box3(new T.Vector3(x,0,z),new T.Vector3(e,.5,s)),seen:0};
  });
  const loader = new T.TextureLoader();
  const frustum = new T.Frustum(), matrix = new T.Matrix4();
  let pending = 0, last = -1000, stamp = 0, drawn = 0, regional=false, city=false;
  const uvEdge = data.border/(data.pixels+2*data.border);
  function start(tile) {
    tile.loading=true;
    pending++;
    loader.load(new URL(tile.file,folder).href, map=>{
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=Math.min(8,maxAnisotropy);
      map.offset.set(uvEdge,uvEdge);
      map.repeat.set(1-2*uvEdge,1-2*uvEdge);
      const [x,z,e,s]=tile.bounds;
      const geometry=new T.PlaneGeometry(e-x,s-z);
      tile.meetsRiver=!!shore&&x<shore.x1&&e>shore.x0&&z<shore.z1&&s>shore.z0;
      if(tile.meetsRiver){
        const uv=geometry.getAttribute('uv'),riverUv=uv.clone();
        for(let i=0;i<uv.count;i++){
          const wx=x+(e-x)*uv.getX(i),wz=s-(s-z)*uv.getY(i);
          riverUv.setXY(i,(wx-shore.x0)/(shore.x1-shore.x0),1-(wz-shore.z0)/(shore.z1-shore.z0));
        }
        geometry.setAttribute('uv1',riverUv);
      }
      const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
      const mesh=new T.Mesh(geometry,mat);
      mesh.name='正射地面 '+tile.file;
      mesh.rotation.x=-Math.PI/2;
      mesh.position.set((x+e)/2,groundHeight,(s+z)/2);
      mesh.renderOrder=-100+tile.level;
      mesh.visible=false;
      group.add(mesh);
      tile.mesh=mesh;
      tile.loading=false;
      pending--;
      last=-1000;
    },undefined,()=>{tile.loading=false;tile.retry=performance.now()+10000;pending--;});
  }
  return {
    update(camera, active, now) {
      const {x,y,z}=camera.position;
      group.visible=active&&y>18;
      if (!group.visible) {last=-1000;return false;}
      if (now-last<180) return drawn>0;
      last=now;
      stamp++;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const opacityByLevel={9:T.MathUtils.smoothstep(y,800,5500),13:T.MathUtils.smoothstep(y,100,800),
        16:T.MathUtils.smoothstep(y,35,145),18:T.MathUtils.smoothstep(y,18,68)};
      const wanted=[];
      drawn=0;regional=false;city=false;
      for (const tile of tiles) {
        const b=tile.bounds;
        const distance=Math.hypot(x-clamp(x,b[0],b[2]),z-clamp(z,b[1],b[3]),y*.4);
        const opacity=opacityByLevel[tile.level];
        const visible=opacity>.005&&distance<limits[tile.level]&&frustum.intersectsBox(tile.box);
        if (visible) {
          tile.seen=stamp;
          if (!tile.mesh&&!tile.loading&&!(tile.retry>now)) wanted.push({tile,distance});
        }
        if (tile.mesh) {
          tile.mesh.visible=visible;
          const mask=tile.meetsRiver&&river.visible()?shore.texture:null;
          if(tile.mesh.material.alphaMap!==mask){tile.mesh.material.alphaMap=mask;tile.mesh.material.needsUpdate=true;}
          tile.mesh.material.opacity=opacity*opacityScale;
          if (visible) {drawn++;if(tile.level<=13)city=true;else regional=true;}
        }
      }
      // 先让眼前有连续底图，再解码临近街坊的原始细节。旧区域纹理用完后释放。
      wanted.sort((a,b)=>a.tile.level-b.tile.level || a.distance-b.distance);
      for (const {tile} of wanted.slice(0,Math.max(0,4-pending))) start(tile);
      const cached=tiles.filter(t=>t.mesh).sort((a,b)=>a.seen-b.seen);
      let excess=cached.length-60;
      for (const tile of cached) {
        if (excess<=0 || tile.seen===stamp) break;
        const m=tile.mesh;
        group.remove(m);m.geometry.dispose();m.material.map.dispose();m.material.dispose();
        tile.mesh=null;excess--;
      }
      return drawn>0;
    },
    hide(){group.visible=false;last=-1000;},
    get regional(){return group.visible&&regional;},
    get city(){return group.visible&&city;},
    get visibleTiles(){return group.visible?drawn:0;}
  };
}
