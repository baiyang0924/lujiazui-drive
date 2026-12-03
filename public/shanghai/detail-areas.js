import {photoOffset} from './photo-geo.js';

// World.meta.bbox values. The unit test compares them to the generated worlds so
// opening the atlas never has to download either district's full walking mesh.
export const detailAreas=[
  {id:'lujiazui',name:'陆家嘴',bbox:[121.488,31.233,121.508,31.248],entry:'river',color:'#286d61',world:'../data/world.json'},
  {id:'jinyang',name:'金杨',bbox:[121.568,31.2465,121.5872,31.265],entry:'jinyang',color:'#92552c',world:'../data/jinyang/world.json'}
];

export function detailAreaGeometry(areas=detailAreas) {
  return {type:'FeatureCollection',features:areas.map(({id,name,color,bbox:[w,s,e,n]})=>({
    type:'Feature',id,properties:{name,color},
    geometry:{type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]}
  }))};
}
const center=({bbox:[w,s,e,n]})=>[(w+e)/2,(s+n)/2];

export function installDetailAreas(map,lib,{before,transition,onOverview}) {
  const panel=document.createElement('div');panel.className='detail-areas';
  const overview=document.createElement('button');overview.type='button';overview.textContent='精细街区总览';
  const distance=document.createElement('output');distance.className='detail-distance';
  distance.hidden=true;
  const links=document.createElement('div');links.className='detail-entry-links';
  for(const area of detailAreas){
    const a=document.createElement('a');a.href=new URL('../?view='+area.entry,location.href).href;
    a.textContent='进入'+area.name+'街面';links.append(a);
  }
  const jiufang=document.createElement('a');
  jiufang.href=new URL('../?view=jiufang',location.href).href;jiufang.textContent='进入金杨九街坊';links.append(jiufang);
  panel.append(overview,distance,links);before.replaceWith(panel);
  const labels=[];
  function syncLabels(){
    for(const label of labels)label.getElement().hidden=map.getZoom()<9||map.getZoom()>15.3;
  }
  function ready(){
    const geo=detailAreaGeometry();map.addSource('walking-areas',{type:'geojson',data:geo});
    map.addLayer({id:'walking-areas-fill',type:'fill',source:'walking-areas',paint:{
      'fill-color':['get','color'],'fill-opacity':.075}},'road-minor');
    map.addLayer({id:'walking-areas-edge',type:'line',source:'walking-areas',paint:{
      'line-color':['get','color'],'line-width':2,'line-dasharray':[4,2]}},'buildings-3d');
    for(const area of detailAreas){
      const el=document.createElement('span');el.className='detail-area-label';
      el.textContent=area.name+' · 精细街区';el.style.setProperty('--area-color',area.color);
      labels.push(new lib.Marker({element:el,anchor:'bottom'}).setLngLat([center(area)[0],area.bbox[3]]).addTo(map));
    }
    syncLabels();map.on('zoomend',syncLabels);
  }
  if(map.loaded())ready();else map.once('load',ready);
  overview.onclick=()=>{
    const bounds=new lib.LngLatBounds();
    for(const area of detailAreas){const [w,s,e,n]=area.bbox;bounds.extend([w,s]);bounds.extend([e,n]);}
    if(detailAreas.length===2){
      const km=(photoOffset(center(detailAreas[0]),center(detailAreas[1])).meters/1000).toFixed(1);
      distance.textContent='街区中心相距约 '+km+' 公里';
    }else distance.textContent='已显示 '+detailAreas.length+' 个精细街区';
    distance.hidden=false;
    const {width,height}=map.getContainer().getBoundingClientRect(),ui=panel.closest('.console').getBoundingClientRect();
    const padding=width>650 ? {top:55,right:50,bottom:50,left:ui.right+36} :
      {top:Math.min(height*.54,ui.bottom+22),right:36,left:36,bottom:65};
    onOverview(detailAreas.map(a=>a.name).join('、')+'精细街区');
    map.fitBounds(bounds,{padding,pitch:0,bearing:0,duration:transition,retainPadding:false});
  };
  map.once('remove',()=>{map.off('zoomend',syncLabels);for(const marker of labels)marker.remove();});
}
