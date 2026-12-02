import { readFile, writeFile, rename } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';
import { gcjToWgs, wgsToGcj } from '../public/src/ui/coordinates.js';
import { retrieve } from './maps/retrieve.mjs';
import { project, inBuilding } from './maps/geo.mjs';

const dataDir = new URL('../public/data/',import.meta.url);
const groups = ['050000','060000','070000','080000','090000','100000','110000','120000','130000','140000','150000','160000','170000'];
const groupKinds = { '05':'food','06':'shop','09':'hospital','10':'hotel','11':'attraction','12':'office','16':'bank','17':'office' };

function category(type, typecode) {
  for (const [word,value] of [['购物中心','mall'],['商场','mall'],['学校','school'],['幼儿园','school'],['博物馆','museum'],['公园','park'],['影剧院','cinema'],['电影院','cinema']]) {
    if (type.includes(word)) return value;
  }
  return groupKinds[typecode.slice(0,2)] || 'other';
}
export function amapPolygon([west,south,east,north]) {
  return [[west,north],[east,north],[east,south],[west,south],[west,north]].map(corner =>
    wgsToGcj(...corner).map(n=>n.toFixed(6)).join(',')).join('|');
}
function imageUrl(photos) {
  for (const photo of Array.isArray(photos) ? photos : []) {
    if (!URL.canParse(photo?.url)) continue;
    const url = new URL(photo.url);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.searchParams.has('key')) continue;
    url.protocol='https:';
    return url.href;
  }
  return null;
}
export function convertPlace(poi,world) {
  if (!poi.id || typeof poi.name !== 'string' || !poi.name.trim() || typeof poi.location !== 'string') return null;
  const gcj = poi.location.split(',').map(Number);
  if (gcj.length !== 2 || !gcj.every(Number.isFinite)) return null;
  const [lon,lat] = gcjToWgs(...gcj);
  const [west,south,east,north] = world.meta.bbox;
  if (lon<west || lon>east || lat<south || lat>north) return null;
  const position = project(lon,lat), name = poi.name.trim();
  const nearby = world.pois.filter(entry=>entry.name === name || (Math.min(entry.name.length,name.length)>=2 && (entry.name.includes(name)||name.includes(entry.name))))
    .map(entry=>({entry,meters:Math.hypot(entry.position[0]-position[0],entry.position[1]-position[1])}))
    .filter(candidate=>candidate.meters<30)
    .sort((a,b)=>Number(b.entry.name===name)-Number(a.entry.name===name) || a.meters-b.meters);
  const osm = nearby[0]?.entry;
  const type = String(poi.type || ''), typecode = String(poi.typecode || '');
  return {id:'amap-'+poi.id,name,category:category(type,typecode),subcategory:type,position,
    buildingId:osm?.buildingId || world.buildings.find(building=>inBuilding(position,building))?.id || null,
    source:'高德地图',photo:imageUrl(poi.photos),osmId:osm?.id || null};
}
async function refresh() {
  let config = {};
  try {config = parseEnv(await readFile(new URL('../.env',import.meta.url),'utf8'));}
  catch (error) {if(error.code!=='ENOENT') throw error;}
  const key = process.env.AMAP_KEY?.trim() || config.AMAP_KEY?.trim();
  if (!key) {console.log('未填写高德密钥，跳过高德图层。');return;}
  const world = JSON.parse(await readFile(new URL('world.json',dataDir),'utf8'));
  const polygon = amapPolygon(world.meta.bbox);
  const places = new Map();
  for (const types of groups) {
    // 高德对同一查询最多提供 200 条结果，每页最多 25 条。
    for (let page=1; page<=8; page++) {
      const url = new URL('https://restapi.amap.com/v5/place/polygon');
      url.search = new URLSearchParams({polygon,types,key,show_fields:'photos',page_size:'25',page_num:String(page)});
      const data = JSON.parse(await retrieve(url));
      if(data.status!=='1' || !Array.isArray(data.pois)) throw Error('高德查询未完成，请检查密钥、服务权限和额度。返回码 '+String(data.infocode).replace(/[^0-9]/g,''));
      for (const raw of data.pois) {
        const poi = convertPlace(raw,world);
        if (poi) places.set(poi.id,poi);
      }
      if(data.pois.length<25) break;
      await new Promise(done=>setTimeout(done,350));
    }
    await new Promise(done=>setTimeout(done,350));
  }
  const out = new URL('amap.json',dataDir), tmp = new URL('amap-'+process.pid+'.tmp',dataDir);
  await writeFile(tmp,JSON.stringify([...places.values()]));
  await rename(tmp,out);
  console.log('已更新 '+places.size+' 个高德地点。');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  refresh().catch(error=>{console.error(error.message); process.exitCode=1;});
}
