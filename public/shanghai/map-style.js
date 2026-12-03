const roadClass = ['get','class']
const highway = ['in',roadClass,['literal',['motorway','trunk','primary','secondary']]]
const atSurface=['!=',['get','structure'],'tunnel']
const width = (low,high) => ['interpolate',['exponential',1.45],['zoom'],7,low,12,Math.max(.5,low*1.6),16,high,19,high*5]
const buildingHeight = ['max',.5,['to-number',['get','height'],3.2]]
const buildingColor = ['case',['==',['get','method'],'unknown'],'#aebcb1',
  ['interpolate',['linear'],buildingHeight,3,'#d9d2bd',20,'#d6c9a6',55,'#c8ab7d',140,'#b48862',320,'#986f55']]
const homes = layer => ({
  id:layer==='building'?'buildings-3d':'parts-3d',type:'fill-extrusion',source:'buildings','source-layer':layer,
  minzoom:11.2,paint:{
    'fill-extrusion-color':['case',['boolean',['feature-state','selected'],false],'#d8763b',buildingColor],
    'fill-extrusion-height':buildingHeight,
    'fill-extrusion-base':['max',0,['to-number',['get','min_height'],0]],
    'fill-extrusion-opacity':.96,'fill-extrusion-vertical-gradient':true,
  },
})
const roof = layer => ({
  id:layer+'-roof',type:'fill-extrusion',source:'buildings','source-layer':layer,minzoom:14.35,
  paint:{'fill-extrusion-base':buildingHeight,'fill-extrusion-height':['+',buildingHeight,.15],
    'fill-extrusion-opacity':1,'fill-extrusion-color':['case',['boolean',['feature-state','selected'],false],'#e29c62',
      ['case',['has','roof_color'],['to-color',['get','roof_color']],
      ['interpolate',['linear'],buildingHeight,3,'#babdb2',18,'#bfbbb1',55,'#bab5a9',200,'#c4c2b5']]]}
})
export function mapStyle(cityBoundary, cityMask) {
  const sources = {}
  for (const [id,maxzoom] of [['base',13],['transportation',14],['buildings',14]]) {
    sources[id]={type:'vector',tiles:['atlas://'+id+'/{z}/{x}/{y}'],minzoom:7,maxzoom,
      bounds:[120.82,30.63,123.25,31.91],promoteId:'id'}
  }
  sources.boundary={type:'geojson',data:cityBoundary}
  sources.mask={type:'geojson',data:cityMask}
  return {version:8,sources,
    light:{anchor:'viewport',color:'#fff6e3',intensity:.49,position:[1.45,215,37]},
    layers:[
      {id:'land',type:'background',paint:{'background-color':'#e2e5db'}},
      {id:'green',type:'fill',source:'base','source-layer':'land_use',paint:{'fill-color':'#b0c9aa','fill-opacity':.72}},
      {id:'tunnels',type:'line',source:'transportation','source-layer':'segment',filter:['==',['get','structure'],'tunnel'],
        paint:{'line-color':'#a9ad9f','line-width':width(.3,1.5),'line-dasharray':[2,3]}},
      {id:'water-fill',type:'fill',source:'base','source-layer':'water',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':'#85abb0'}},
      {id:'rivers',type:'line',source:'base','source-layer':'water',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#84a8ad','line-width':width(.35,2)}},
      {id:'road-minor',type:'line',source:'transportation','source-layer':'segment',filter:['all',atSurface,['==',['get','subtype'],'road'],['!',highway]],
        paint:{'line-color':'#f8f8ea','line-width':width(.22,3.3)}},
      {id:'road-case',type:'line',source:'transportation','source-layer':'segment',filter:['all',atSurface,highway],paint:{'line-color':'#c4bba2','line-width':width(.7,6.8)}},
      {id:'road-major',type:'line',source:'transportation','source-layer':'segment',filter:['all',atSurface,highway],paint:{'line-color':'#f5eccb','line-width':width(.5,5.1)}},
      {id:'rail',type:'line',source:'transportation','source-layer':'segment',filter:['all',atSurface,['==',['get','subtype'],'rail']],
        paint:{'line-color':'#9ba49b','line-width':width(.25,1.35),'line-dasharray':[3,2]}},
      {id:'city-outline',type:'line',source:'boundary',paint:{'line-color':'#52796c','line-width':1.7,'line-dasharray':[3,2]}},
      homes('building'),homes('building_part'),roof('building'),roof('building_part'),
      {id:'outside',type:'fill',source:'mask',paint:{'fill-color':'#dce2d9','fill-opacity':.84}},
    ]}
}
