import { DOMParser } from '@xmldom/xmldom';
import polygonClipping from 'polygon-clipping';
import { areaCenter, buildingHeight, clipPolyline, inBuilding, inRing, origin, project, roadWidth, round } from './geo.mjs';

const symbol = { '东方明珠电视塔':['pearl',467.9], '上海中心大厦':['shanghai',632], '上海环球金融中心':['swfc',492], '金茂大厦':['jinmao',420.5] };
const railway = new Set(['subway_entrance','station']);
const roadTypes = new Set('motorway trunk primary secondary tertiary unclassified residential living_street service pedestrian footway cycleway'.split(' '));
const attr = (e,k) => e.getAttribute(k);
const children = (e,k) => Array.from(e.getElementsByTagName(k));
const tagsOf = e => Object.fromEntries(children(e,'tag').map(t => [attr(t,'k'), attr(t,'v')]));
function label(t) {
  const name = t['name:zh-Hans'] || t['name:zh'] || t.name || '';
  return t.railway === 'subway_entrance' && /^\d+$/.test(name) ? '地铁'+name+'号口' : name;
}
function category(t) {
  const { shop, amenity, tourism, leisure, building } = t;
  if (shop === 'mall' || shop === 'department_store') return 'mall';
  if (['restaurant','cafe','fast_food','bar','pub','food_court','ice_cream'].includes(amenity)) return 'food';
  if (shop) return 'shop';
  if (['bank','atm'].includes(amenity)) return 'bank';
  if (['hospital','clinic','pharmacy','doctors'].includes(amenity) || building === 'hospital') return 'hospital';
  if (['school','kindergarten','university','college'].includes(amenity)) return 'school';
  if (amenity === 'cinema' || amenity === 'theatre') return 'cinema';
  if (tourism === 'hotel' || building === 'hotel') return 'hotel';
  if (tourism === 'museum' || tourism === 'gallery' || building === 'museum') return 'museum';
  if (leisure === 'park' || leisure === 'garden') return 'park';
  if (tourism) return 'attraction';
  if (t.office || ['office','commercial','skyscraper'].includes(building)) return 'office';
  if (amenity || leisure || railway.has(t.railway) || t.public_transport === 'station' || (building && !['apartments','residential','house'].includes(building))) return 'other';
  return null;
}
// 多个方向的开放 way 可能组成同一道外墙。只接端点，避免人为闭合缺失的轮廓。
function stitch(parts) {
  const pending = parts.map(line => [...line]);
  const rings = [];
  while (pending.length) {
    let path = pending.pop();
    while (path[0] !== path.at(-1)) {
      const link = pending.findIndex(line => [line[0],line.at(-1)].includes(path.at(-1)) || [line[0],line.at(-1)].includes(path[0]));
      if (link === -1) break;
      const [line] = pending.splice(link,1);
      if ([line[0],line.at(-1)].includes(path[0])) path.reverse();
      if (line.at(-1) === path.at(-1)) line.reverse();
      path.push(...line.slice(1));
    }
    if (path.length >= 4 && path[0] === path.at(-1)) rings.push(path);
  }
  return rings;
}
export function buildMap(xml, source) {
  const osm = new DOMParser().parseFromString(xml,'text/xml').documentElement;
  if (osm.tagName !== 'osm') throw Error('地图文件格式错误');
  const bboxElement = children(osm,'bounds')[0];
  const bbox = ['minlon','minlat','maxlon','maxlat'].map(key => Number(attr(bboxElement,key)));
  const [minX,maxZ] = project(bbox[0],bbox[1]), [maxX,minZ] = project(bbox[2],bbox[3]);
  const bounds = { minX,maxX,minZ,maxZ };
  const inside = ([x,z]) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const clip = [[[minX,minZ],[maxX,minZ],[maxX,maxZ],[minX,maxZ],[minX,minZ]]];
  function clipPolygon(rings) {
    if (!rings[0] || rings[0].length < 4) return [];
    const multi = polygonClipping.intersection([rings],clip);
    return multi.map(polygon => polygon.map(ring => ring.slice(0,-1).map(p => p.map(round))));
  }
  const nodes = new Map(), ways = new Map(), relationMembers = new Set();
  const roads=[], buildings=[], landmarks=[], water=[], parks=[], pois=[], candidates=[];
  const position = refs => refs.map(ref => nodes.get(ref)).filter(Boolean);
  for (const e of children(osm,'node')) {
    const p = project(Number(attr(e,'lon')),Number(attr(e,'lat')));
    nodes.set(attr(e,'id'), p);
    const t = tagsOf(e);
    if (label(t) && inside(p)) candidates.push({id:'n'+attr(e,'id'), t, p});
  }
  for (const e of children(osm,'way')) {
    const t = tagsOf(e), refs = children(e,'nd').map(n => attr(n,'ref'));
    ways.set(attr(e,'id'), {t,refs});
  }
  function processArea(id,t,rings) {
    const pieces = clipPolygon(rings);
    for (const [i, [footprint,...holes]] of pieces.entries()) {
      const partId = i === 0 ? id : id+'-'+i, name = label(t), p = areaCenter(footprint);
      if (t.building && t.building !== 'no' && t.location !== 'underground' && Number(t.layer || 0) >= 0) {
        const item = {id:partId, name, type:t.building, position:p, footprint, holes,...buildingHeight(t)};
        if (Object.hasOwn(symbol,name)) {
          [item.type,item.height] = symbol[name];
          // 东方明珠外圈含三条斜撑，使用天线构件的中心定位塔轴。
          const axis = name === '东方明珠电视塔' && ways.get('524270641');
          if (axis) item.position = areaCenter(position(axis.refs));
          if (item.type === 'pearl') item.heightSource = 'landmark';
          landmarks.push(item);
        } else buildings.push(item);
      }
      if (t.natural === 'water' || t.waterway === 'riverbank') {
        water.push({id:partId,name,polygons:[footprint],holes});
      }
      if (['park','garden'].includes(t.leisure) || ['grass','forest','recreation_ground','village_green'].includes(t.landuse) || ['grassland','wood','scrub'].includes(t.natural)) {
        parks.push({id:partId,name,footprint,holes});
      }
      if (name) candidates.push({id:partId,t,p});
    }
  }
  for (const rel of children(osm,'relation')) {
    const t = tagsOf(rel);
    if (t.type !== 'multipolygon') continue;
    const members = children(rel,'member').filter(m => attr(m,'type') === 'way' && ways.has(attr(m,'ref')));
    const chains = role => stitch(members.filter(m => (attr(m,'role') || 'outer') === role).map(m => ways.get(attr(m,'ref')).refs)).map(position);
    const outer = chains('outer'), inner = chains('inner');
    if (!outer.length) continue;
    if (t.building) for (const m of members) relationMembers.add(attr(m,'ref'));
    for (const [i,line] of outer.entries()) {
      processArea('r'+attr(rel,'id')+(i ? '-'+i : ''),t,[line,...inner.filter(h => inRing(h[0],line))]);
    }
  }
  for (const [id,{t,refs}] of ways) {
    const coords = position(refs);
    if (coords.length < 2 || coords.length !== refs.length) continue;
    if (roadTypes.has((t.highway || '').replace('_link','')) && !['yes','building_passage'].includes(t.tunnel) && t.indoor !== 'yes' && t.area !== 'yes' && t.location !== 'underground' && Number(t.layer || 0) >= 0) {
      for (const [i,points] of clipPolyline(coords,bounds).entries()) {
        roads.push({id:'w'+id+(i ? '-'+i : ''),name:label(t),type:t.highway,width:roadWidth(t),bridge:t.bridge === 'yes', points});
      }
    }
    if (refs[0] === refs.at(-1) && !relationMembers.has(id)) processArea('w'+id,t,[coords]);
  }
  // 陆家嘴多座塔楼与裙楼有各自的测绘高度；保留高出裙楼的构件和真实平面。
  const buildingParts = [];
  for (const [id,{t,refs}] of ways) {
    if (!t['building:part'] || t['building:part'] === 'no' || refs[0] !== refs.at(-1)) continue;
    if (!t.height && !t['building:levels']) continue;
    const outline = position(refs);
    if (outline.length !== refs.length) continue;
    for (const [index,[footprint,...holes]] of clipPolygon([outline]).entries()) {
      const center = areaCenter(footprint);
      if (landmarks.some(landmark => inBuilding(center,landmark))) continue;
      const parent = buildings.find(building => inBuilding(center,building));
      if (!parent) continue;
      const {height,heightSource} = buildingHeight(t);
      const minHeight = Math.max(parent.height,Number.parseFloat(t.min_height) || 0);
      if (height<=minHeight+1) continue;
      buildingParts.push({id:'part'+id+(index?'-'+index:''),parentId:parent.id,type:parent.type,position:center,
        footprint,holes,minHeight,height,heightSource});
    }
  }
  const byId = new Map([...buildings,...landmarks].map(b=>[b.id,b]));
  for (const {id,t,p} of candidates) {
    const name = label(t), kind = category(t);
    if (!kind || pois.some(other=>other.name === name && Math.hypot(other.position[0]-p[0],other.position[1]-p[1]) < 10)) continue;
    // 商业综合体可能与办公塔楼叠合；门店优先归入商场轮廓。
    const owner = byId.get(id) || buildings.filter(b=>inBuilding(p,b)).sort((a,b)=>Number(!a.name.includes('商场'))-Number(!b.name.includes('商场')) || a.height-b.height)[0];
    pois.push({id,name,category:kind,subcategory:t.shop || t.amenity || t.tourism || t.leisure || t.office || t.building || t.railway || '',position:p,buildingId:owner?.id || null,source:'OSM',photo:null});
  }
  return {meta:{bbox,bounds,origin,generatedAt:new Date().toISOString(),source,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',attributionUrl:'https://www.openstreetmap.org/copyright'},roads,buildings,buildingParts,landmarks,water,parks,pois};
}
