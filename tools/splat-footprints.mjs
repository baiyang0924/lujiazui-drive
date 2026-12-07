import fs from 'node:fs';
import {applyJiufangSurvey} from '../public/src/world/jiufang-boundary.js';
import {prepareJiufangRetail} from '../public/src/world/jiufang-retail.js';
import {prepareJinqiaoMalls} from '../public/src/world/jinqiao-mall-sites.js';
import {obsoleteCourtBuilding} from '../public/src/world/jiufang-court.js';
import {addJiufangFacades} from '../public/src/world/jiufang-facades.js';
import {addJinqiaoMalls} from '../public/src/world/jinqiao-malls.js';
import {Group, Texture, TextureLoader} from '../public/vendor/three.module.js';
import roofs from '../public/src/world/jinqiao-roof-data.js';

const read = file => JSON.parse(fs.readFileSync(new URL('../public/data/'+file, import.meta.url)));
const world = read('jinyang/world.json');
const survey = read('jiufang-survey/survey.json');
applyJiufangSurvey(world, survey);
prepareJinqiaoMalls(world);
if(process.argv.includes('--planting')){
  prepareJiufangRetail(world);
  console.log(JSON.stringify(world.buildings.filter(b=>b.id!==obsoleteCourtBuilding).map(b=>b.footprint)));
  process.exit(0);
}
const buildings = world.buildings.filter(b => b.id !== obsoleteCourtBuilding);
// 离线转换只读取材质名，像素由 Python 读取本地 WebP，无需浏览器或网络。
TextureLoader.prototype.load = function(url,onLoad) {
  const texture = new Texture();
  texture.name = new URL(url).pathname.split('/').pop();
  onLoad?.(texture);
  return texture;
};
const parent = new Group();
addJinqiaoMalls(parent, world);
const housing = read('jiufang-facades/facades.json').buildings.filter(row => row.photoMatch || row.photoSurface);
await addJiufangFacades(parent,world,{buildings:housing});
const surfaces = [];
parent.traverse(mesh => {
  if (!mesh.isMesh || mesh.isInstancedMesh) return;
  const mall = mesh.name.startsWith('金桥商业街 · ');
  const folder = mall?'jinqiao-malls':'jiufang-facades';
  const {geometry,material} = mesh;
  const key = mall?mesh.name.split(' · ').pop():mesh.name.split(' ').pop();
  if (key==='roof-atlas' || key==='clear' || key==='roof' || key==='observedRoof') return;
  const packed = name => {
    const a = geometry.getAttribute(name).array;
    return Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
  };
  if (!geometry.getAttribute('color') || !geometry.getAttribute('uv')) return;
  surfaces.push({key,folder,map:material.map?.name,position:packed('position'),color:packed('color'),uv:packed('uv')});
});
console.log(JSON.stringify({buildings,surfaces,housingIds:housing.map(row=>row.id),roofs:roofs.roofs, decks:world.districtGeometry.decks}));
