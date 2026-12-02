import {readFile,writeFile} from 'node:fs/promises';
import {buildMap} from './maps/build.mjs';

const raw=new URL('../data/raw/jinyang/',import.meta.url);
const source='https://api.openstreetmap.org/api/0.6/map?bbox=121.5680,31.2465,121.5872,31.2650';
const xml=await readFile(new URL('jinyang.osm',raw),'utf8');
const world=buildMap(xml,source);
await writeFile(new URL('base.json',raw), JSON.stringify(world));
