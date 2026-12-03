import * as maplibregl from './vendor/maplibre-gl.js'
import {installLocalTiles} from './tile-source.js'
import {mapStyle} from './map-style.js'
import {installPhotoWalls} from './walls.js'
import {footprintReference} from './photo-geo.js'
import {installNearbyPhotos} from './nearby-photos.js'
import {containsTravelPoint,installAtlasTravel} from '../src/ui/travel-map.js'
import {installDetailAreas} from './detail-areas.js'

const $ = id => document.getElementById(id)
const status = $('status'), select = $('district')
const core = [121.497,31.237]
const provider = value => {
  if (value === 'doi:10.5281/zenodo.8174931') return '东亚建筑轮廓数据集'
  return value || 'Overture Maps'
}
async function json(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw new Error('未能读取 ' + path)
  return response.json()
}
function label(text, cls) {
  const el=document.createElement('span')
  el.className=cls;el.textContent=text
  return el
}
function row(parent, title, detail) {
  const field=document.createElement('dt'), value=document.createElement('dd')
  field.textContent=title;value.textContent=detail;parent.append(field,value)
}
async function start() {
  const [index,boundary,mask,districts,corrections]=await Promise.all([
    json('./data/index.json'),json('./data/boundary.geojson'),json('./data/mask.geojson'),json('./data/districts.json'),json('./data/jiufang/index.json')])
  installLocalTiles(maplibregl,index,corrections.tiles)
  maplibregl.setWorkerUrl(new URL('./vendor/maplibre-worker.js',import.meta.url).href)
  const map=new maplibregl.Map({container:'map',style:mapStyle(boundary,mask),center:core,zoom:14.8,
    pitch:55,bearing:-23,minZoom:7,maxZoom:20,maxPitch:70,attributionControl:false,
    maxBounds:[[119.9,30.03],[124.1,32.53]],canvasContextAttributes:{antialias:true}})
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'top-right')
  map.addControl(new maplibregl.ScaleControl({unit:'metric',maxWidth:110}),'bottom-left')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const transition=reduced?0:640
  const districtsById=new Map(districts.map(d=>[d.id,d]))
  for(const district of districts)select.add(new Option(district.name,district.id))
  let current=null, pickedPoint=null, markers=[], viewInfo='陆家嘴', labelTimer=0, landmarkAt=()=>null
  const photos=installNearbyPhotos()
  function clearPick() {
    photos.clear()
    if(current)map.removeFeatureState(current,'selected')
    current=null;pickedPoint=null;$('picked').hidden=true
  }
  const travel=installAtlasTravel({map,maplibregl,before:$('picked'),transition,
    accepts:point=>containsTravelPoint(point,boundary.geometry),
    onFocusPoint:()=>{clearPick();select.value='';viewInfo='我的标记'}})
  map.once('remove',()=>travel.dispose())
  function viewStatus() {
    status.textContent=map.getZoom()<11.3?'全市路网与水系 · 放大到街区查看楼栋':
      viewInfo+' · 点选建筑查看高度与来源'
    const tilted=map.getPitch()>8
    $('pitch').setAttribute('aria-pressed',String(tilted))
    $('pitch').textContent=tilted?'切到俯视':'切到三维'
  }
  function setView(center, name) {
    clearPick();viewInfo=name
    map.easeTo({center,zoom:14.9,pitch:54,bearing:-18,duration:transition})
  }
  installDetailAreas(map,maplibregl,{before:document.querySelector('a.core'),transition,onOverview:name=>{
    clearPick();select.value='';viewInfo=name;status.textContent=name;
  }})
  select.addEventListener('change',()=>{
    const d=districtsById.get(select.value)
    if(d)setView(d.center,d.name)
  })
  $('whole').onclick=()=>{
    clearPick();select.value='';viewInfo='上海'
    map.fitBounds([[120.849,30.68],[122.08,31.872]],{
      padding:{left:innerWidth>650?258:20,right:28,top:innerWidth>650?45:138,bottom:40},
      pitch:0,bearing:0,duration:transition})
  }
  $('pitch').onclick=()=>map.easeTo({pitch:map.getPitch()>8?0:55,duration:transition})
  $('near').onclick=()=>map.easeTo({center:pickedPoint||map.getCenter(),zoom:17.6,pitch:64,duration:transition})
  $('unpick').onclick=clearPick
  map.on('click',e=>{
    if(travel.handleClick(e.lngLat))return
    const landmark=landmarkAt(e.point)
    if(landmark){
      clearPick();pickedPoint=landmark.center
      $('pickName').textContent=landmark.name
      const details=$('details');details.replaceChildren()
      row(details,'地标楼高',landmark.height+' 米 · 项目登记高度')
      row(details,'外观来源','独立校准三维模型')
      row(details,'建筑位置 · WGS84',landmark.center[0].toFixed(5)+'° E, '+landmark.center[1].toFixed(5)+'° N')
      row(details,'Overture GERS 编号',landmark.buildingIds.join('，'))
      const credit=document.createElement('a');credit.href='../data/city-models/credits.html';credit.textContent='模型作者、原件与许可';credit.target='_blank';credit.rel='noreferrer';details.append(credit)
      photos.selectSite(landmark.center,landmark.name)
      $('picked').hidden=false;return
    }
    const f=map.queryRenderedFeatures(e.point,{layers:['parts-3d','buildings-3d']})[0]
    if(!f){clearPick();return}
    const sitePoint=footprintReference(f.geometry)
    if(!containsTravelPoint({lon:sitePoint[0],lat:sitePoint[1]},boundary.geometry)){clearPick();return}
    clearPick()
    const p=f.properties
    pickedPoint=sitePoint
    const meters=Number(p.height).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 米'
    current={source:'buildings',sourceLayer:f.sourceLayer,id:f.id}
    map.setFeatureState(current,{selected:true})
    $('pickName').textContent=p['@name'] || (f.sourceLayer==='building_part'?'建筑分体':'未命名建筑')
    const details=$('details');details.replaceChildren()
    if(p.method==='district'){
      const heightLabel={'estimate':'按建筑类型估算','levels':'按地图层数估算','CNBH 2020':'2020 年 CNBH 遥感估高'}
      row(details,'楼高',meters+' · '+(heightLabel[p['@height_basis']]||p['@height_basis']))
      if(p.num_floors)row(details,'地图记录层数',p.num_floors+' 层')
    }
    else if(p.method==='cnbh') row(details,'楼高',meters+' · 2020 年遥感估高')
    else if(p.method==='floors') row(details,'楼高',meters+' · '+p.num_floors+' 层 × 3.1 米估算')
    else if(p.method==='record') row(details,'楼高',meters+' · 上游记录')
    else row(details,'楼高','缺少可靠高度 · 地图以 3.2 米示意')
    if(p.method==='cnbh')row(details,'估高依据','轮廓内 '+p.pixels+' 个有效的 10 米像元')
    if(p['@height_source']&&p.method==='record')row(details,'高度字段来源',provider(p['@height_source']))
    row(details,'轮廓来源',provider(p['@geometry_source']))
    row(details,'近景外墙',p.walk_facade||'按用途与楼高匹配的参考照片')
    row(details,'楼栋参考点 · WGS84',sitePoint[0].toFixed(5)+'° E, '+sitePoint[1].toFixed(5)+'° N')
    if(p.district_id==='jinqiao-malls'){
      const link=document.createElement('a');link.href='../?view='+p.walk_view
      link.textContent='走到这座商场的街面';details.append(link)
    }else if(p.district_id==='jinyang-retail'){
      const link=document.createElement('a');link.href='../?view='+(p.walk_view||'jiufang-kfc')
      link.textContent=p.walk_view?'走到金杨路枣庄路口':'走到金杨路524号看店面';details.append(link)
      if(p.gers)row(details,'Overture GERS 编号',p.gers)
    }else if(p.district_id==='jiufang'){
      row(details,'街区核查编号',p.id)
      if(p.gers)row(details,'Overture GERS 编号',p.gers)
      const credit=document.createElement('a');credit.href='../data/jiufang-facades/credits.html';credit.textContent='逐栋核查与住宅建模依据';credit.target='_blank';credit.rel='noreferrer';details.append(credit)
    }else row(details,'Overture GERS 编号',p.id)
    $('picked').hidden=false
    photos.selectSite(sitePoint,$('pickName').textContent,p.id)
  })
  map.on('mousemove',e=>{
    const picked=map.getZoom()>11.2&&map.queryRenderedFeatures(e.point,{layers:['parts-3d','buildings-3d']}).length
    map.getCanvas().style.cursor=picked?'pointer':''
  })
  function arrangeLabels() {
    for(const marker of markers)marker.remove()
    markers=[]
    const bounds=map.getBounds(),occupied=[], width=map.getContainer().clientWidth,height=map.getContainer().clientHeight
    function add(text,coord,cls,gapX,gapY) {
      if(!text||!bounds.contains(coord))return
      const p=map.project(coord)
      if(p.x<32||p.x>width-38||p.y<22||p.y>height-22||occupied.some(([x,y])=>Math.abs(p.x-x)<gapX&&Math.abs(p.y-y)<gapY))return
      occupied.push([p.x,p.y]);markers.push(new maplibregl.Marker({element:label(text,cls)}).setLngLat(coord).addTo(map))
    }
    if(map.getZoom()<12.7) {
      for(const d of districts) add(d.name,d.center,'area-tag',58,22)
      return
    }
    const seen=new Set()
    for(const f of map.queryRenderedFeatures({layers:['road-major','road-minor']})){
      const name=f.properties['@name']
      if(!name||name.length>15||seen.has(name))continue
      const lines=f.geometry.type==='MultiLineString'?f.geometry.coordinates:[f.geometry.coordinates]
      for(const line of lines){
        if(line.length<2)continue
        const mid=line[Math.floor(line.length/2)]
        const prior=occupied.length;add(name,mid,'road-tag',140,64)
        if(occupied.length!==prior){seen.add(name);break}
      }
      if(markers.length>=17)break
    }
  }
  function requestLabels() {
    clearTimeout(labelTimer)
    labelTimer=setTimeout(arrangeLabels,95)
  }
  map.on('moveend',()=>{viewStatus();requestLabels()})
  map.on('sourcedata',e=>{if(e.isSourceLoaded)requestLabels()})
  map.on('error',e=>{status.textContent='地图读取失败：'+e.error.message})
  map.on('load',async()=>{
    viewStatus();requestLabels()
    installPhotoWalls(map).catch(e=>{status.textContent=e.message;console.error(e)})
    import('./landmarks.js').then(x=>x.installLandmarkModels(map,maplibregl)).then(pick=>{landmarkAt=pick}).catch(e=>console.warn('地标模型加载失败',e))
    try{
      const {installBridgeTour}=await import('../src/ui/shanghai-bridges.js')
      await installBridgeTour(map,{container:$('bridgeTours'),maplibregl})
    }catch(e){const msg=document.createElement('small');msg.textContent='桥梁专题载入失败';$('bridgeTours').append(msg);console.error(e)}
  })
}
start().catch(e=>{status.textContent='地图无法启动：'+e.message;console.error(e)})
