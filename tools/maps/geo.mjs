import { origin, wgsToWorld } from '../../public/src/ui/coordinates.js';
export { origin };
export const round = value => Math.round(value * 100) / 100;
export const project = (lon, lat) => wgsToWorld(lon,lat).map(round);

export function inRing([x,z], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax,az] = ring[j], [bx,bz] = ring[i];
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) inside = !inside;
  }
  return inside;
}
export function inBuilding(point, building) {
  return inRing(point, building.footprint) && !building.holes?.some(hole => inRing(point, hole));
}
export function areaCenter(ring) {
  let weight = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax,az] = ring[i], [bx,bz] = ring[(i + 1) % ring.length];
    const cross = ax * bz - bx * az;
    weight += cross;
    x += (ax + bx) * cross;
    z += (az + bz) * cross;
  }
  return Math.abs(weight) > 0.001 ? [round(x / (3 * weight)), round(z / (3 * weight))] : ring[0];
}
const widths = { motorway:20, trunk:18, primary:16, secondary:13, tertiary:11, residential:8, unclassified:7,
  living_street:6, service:5, pedestrian:6, footway:2.5, cycleway:2.5 };
export function roadWidth(tags) {
  const lanes = Number.parseInt(tags.lanes);
  return lanes > 0 ? Math.min(35, lanes * 3.5) : widths[tags.highway.replace('_link','')] ?? 6;
}
const heights = { skyscraper:150, office:40, commercial:40, hotel:60, residential:30, apartments:30, retail:12, house:8, yes:8, garage:3 };
export function buildingHeight(tags) {
  const height = Number.parseFloat(tags.height), levels = Number.parseFloat(tags['building:levels']);
  const calculated = height > 0 ? height : levels > 0 ? levels * 3.3 + 2 : heights[tags.building] ?? 10;
  return { height:round(Math.max(3, Math.min(700, calculated))), heightSource:height > 0 ? 'height' : levels > 0 ? 'levels' : 'estimate' };
}
const same = (a,b) => a[0] === b[0] && a[1] === b[1];
// 用矩形的四条边限制每段的参数区间，避免把地图外绕回的道路错误连成直线。
export function clipPolyline(points, bounds) {
  const segments = [];
  for (let i=1; i<points.length; i++) {
    const [x,z] = points[i-1], dx = points[i][0]-x, dz = points[i][1]-z;
    let start=0, end=1;
    for (const [p,q] of [[-dx,x-bounds.minX],[dx,bounds.maxX-x],[-dz,z-bounds.minZ],[dz,bounds.maxZ-z]]) {
      if (p === 0 && q < 0) { start = 2; break; }
      if (p < 0) start = Math.max(start,q/p);
      if (p > 0) end = Math.min(end,q/p);
    }
    if (start >= end) continue;
    const a = [round(x+start*dx),round(z+start*dz)], b = [round(x+end*dx),round(z+end*dz)];
    if (same(a,b)) continue;
    if (segments.length && same(segments.at(-1).at(-1), a)) segments.at(-1).push(b);
    else segments.push([a,b]);
  }
  return segments;
}
