import * as T from '../../vendor/three.module.js';

const root=new URL('../../data/road-surfaces/',import.meta.url);
const scans=new Map();

export function streetSurface(map,walk=false) {
  const kind=walk?'pavement_03':'asphalt_04';
  if(!scans.has(kind)){
    const maps=['nor_gl','Rough'].map(channel=>{
      const t=new T.TextureLoader().load(new URL(kind+'-'+channel+'.webp',root).href);
      t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;
      return t;
    });
    scans.set(kind,maps);
  }
  const [normalMap,roughnessMap]=scans.get(kind);
  const scale=walk?.45:.27;
  return new T.MeshStandardMaterial({map,normalMap,normalScale:new T.Vector2(scale,scale),roughnessMap,
    roughness:.95,metalness:0,vertexColors:true,side:T.DoubleSide});
}
