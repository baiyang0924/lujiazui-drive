import gcoord from '../../vendor/gcoord-1.0.8.js';

export const origin = { lat:31.2405, lon:121.498 };
const northMeters = 110540;
const eastMeters = 111320 * Math.cos(origin.lat * Math.PI / 180);

export function worldToWgs(x,z) {
  return [origin.lon + x / eastMeters, origin.lat - z / northMeters];
}
export function wgsToWorld(lon,lat) {
  return [(lon-origin.lon) * eastMeters,(origin.lat-lat) * northMeters];
}
export const wgsToGcj = (lon,lat) => gcoord.transform([lon,lat],gcoord.WGS84,gcoord.GCJ02);
export const gcjToWgs = (lon,lat) => gcoord.transform([lon,lat],gcoord.GCJ02,gcoord.WGS84);
export const gcjToBd = (lon,lat) => gcoord.transform([lon,lat],gcoord.GCJ02,gcoord.BD09);
