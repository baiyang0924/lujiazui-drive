import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { retrieve } from './maps/retrieve.mjs';
import { buildMap } from './maps/build.mjs';
const root = fileURLToPath(new URL('../',import.meta.url));
const {values} = parseArgs({ options: {bbox:{type:'string',default:'121.4880,31.2330,121.5080,31.2480'},input:{type:'string'}} });
const bbox = values.bbox.split(',').map(Number);
if (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw Error('请输入西、南、东、北四个坐标，以英文逗号分隔');
const endpoint = 'https://api.openstreetmap.org/api/0.6/map?bbox=';
const raw = resolve(root,'data/raw/lujiazui.osm'), output = resolve(root,'public/data/world.json');
const tmpSuffix = '.'+process.pid+'.tmp';
let xml;
if (values.input) xml = await readFile(resolve(values.input),'utf8');
else xml = await retrieve(endpoint+bbox.join(','));
const world = buildMap(xml,endpoint+bbox.join(','));
// 读取已有文件时，来源范围按原始文件里的声明记录。
world.meta.source = endpoint+world.meta.bbox.join(',');
await mkdir(dirname(output),{recursive:true});
if (!values.input) {
  await mkdir(dirname(raw),{recursive:true});
  await writeFile(raw+tmpSuffix,xml);
  await rename(raw+tmpSuffix,raw);
}
await writeFile(output+tmpSuffix,JSON.stringify(world));
await rename(output+tmpSuffix,output);
console.log('更新地图完成', Object.fromEntries(Object.entries(world).filter(([k])=>k!=='meta').map(([k,v])=>[k,v.length])));
