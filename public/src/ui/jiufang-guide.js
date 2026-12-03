import {worldToWgs} from './coordinates.js';

export function boundsOfParcel(ring,pad=54){
  const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
  return {minX:Math.min(...xs)-pad,maxX:Math.max(...xs)+pad,minZ:Math.min(...zs)-pad,maxZ:Math.max(...zs)+pad};
}
export function inParcelMap(s,bounds){
  return s.x>=bounds.minX&&s.x<=bounds.maxX&&s.z>=bounds.minZ&&s.z<=bounds.maxZ;
}
export function baiduPosition(state){
  const [lon,lat]=worldToWgs(state.x,state.z);
  const url=new URL('https://api.map.baidu.com/marker');
  url.search=new URLSearchParams({location:lat.toFixed(7)+','+lon.toFixed(7),coord_type:'wgs84',
    title:'三维漫游中的位置',content:'在百度地图查看附近街景覆盖',output:'html',src:'webapp.shanghaicitywalk.local'});
  return url.href;
}
export function externalLink(text,href){
  const a=document.createElement('a');a.textContent=text;a.href=href;a.target='_blank';a.rel='noreferrer';return a;
}
export function highwaySpot(photo){
  const pose=photo.comparison;
  const toRadians=Math.PI/180;
  const fov=2*Math.atan(Math.tan(pose.hfovDegrees*toRadians/2)/(innerWidth/innerHeight))/toRadians;
  return {id:photo.id,name:photo.name,hint:photo.caption,x:pose.x,z:pose.z,level:pose.level,drive:pose.level>0,
    heading:pose.headingDegrees*toRadians,tilt:-pose.pitchDegrees*toRadians,fov,cleanView:true};
}
