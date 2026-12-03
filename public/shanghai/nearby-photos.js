import {loadStreetCatalog} from '../src/ui/streetview.js'
import {nearestPanorama,panoramaUrl} from '../src/ui/online-street.js'
import {closePanorama,showPanorama} from '../src/ui/reality.js'
import {wgsToWorld} from '../src/ui/coordinates.js'
import {nearby,searchKarta,baiduMarker,compassName} from './photo-geo.js'

const $=id=>document.getElementById(id)
const distanceText=p=>'楼栋'+p.direction+'侧 '+Math.round(p.meters)+' 米'
const typeName=p=>p.kind==='sphere'?'360° 全景':'定向照片'
function link(label,url){
  const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a
}
function deepLink(p,mode) {
  return '/?'+new URLSearchParams({view:mode,point:p.id})
}
const scriptURL=new URL('../vendor/pannellum/pannellum.js',import.meta.url)
let playerRequest,settingsRequest,officialPlaces
function officialCatalog() {
  if(!officialPlaces)officialPlaces=Promise.all(['/data/jiufang-online.json','/data/jiufang-facades/facades.json'].map(async url=>{
    const response=await fetch(url);if(!response.ok)throw Error('街景目录读取失败');return response.json()
  })).catch(error=>{officialPlaces=null;throw error})
  return officialPlaces
}
function panoLibrary() {
  if(window.pannellum)return Promise.resolve(window.pannellum)
  if(!playerRequest)playerRequest=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=scriptURL.href
    script.onload=()=>resolve(window.pannellum);script.onerror=()=>{script.remove();playerRequest=null;reject(Error('全景查看器读取失败'))}
    document.head.append(script)
  })
  return playerRequest
}
function localSettings() {
  if(!settingsRequest)settingsRequest=fetch('/local-settings').then(r=>r.ok?r.json():{}).catch(()=>({}))
  return settingsRequest
}
export function installNearbyPhotos() {
  const dialog=$('photoDialog'), primary=$('photoOpen'), summary=$('photoSummary'), pick=$('photoPoint')
  const stage=$('photoStage'), status=$('photoState'), credit=$('photoCredit'), online=$('photoOnline')
  let site=null,local=[],remote=[],imageRun=0,viewer,request,localLoaded=false,visibleId=null
  function stopViewer(){
    imageRun++
    if(viewer){viewer.destroy();viewer=null}
    closePanorama();stage.replaceChildren();stage.removeAttribute('data-kind');stage.removeAttribute('aria-busy');visibleId=null
  }
  function stopSearch(){request?.abort();request=null;online.disabled=false}
  function list() {return [...local,...remote]}
  function dropdown(){
    pick.replaceChildren()
    for(const [rows,name] of [[local,'本地机位 · 1 公里内'],[remote,'KartaView 在线机位 · 500 米内']]){
      if(!rows.length)continue
      const group=document.createElement('optgroup');group.label=name;pick.append(group)
      for(const p of rows)group.append(new Option(typeName(p)+' · '+distanceText(p)+' · '+p.date,p.id))
    }
    if(visibleId)pick.value=visibleId
    $('photoChoices').hidden=!pick.length
    $('photoSphere').hidden=!list().some(p=>p.kind==='sphere')
  }
  function blank(text) {
    stopViewer();stage.hidden=true;credit.replaceChildren();$('photoCaption').textContent='';status.textContent=text
  }
  function display(p){
    if(!p)return
    stopViewer();const run=imageRun;visibleId=p.id
    pick.value=p.id;stage.hidden=false;stage.dataset.kind=p.kind;stage.setAttribute('aria-busy','true')
    $('photoCaption').textContent=(p.online?'在线':'本地')+' · '+typeName(p)+' · '+distanceText(p)+' · 拍摄 '+p.date+
      (p.kind==='photo'&&Number.isFinite(p.heading)?' · 镜头约朝'+compassName(p.heading):'')
    status.textContent=''
    credit.replaceChildren(document.createTextNode(p.author+' · '),link(p.license,p.licenseUrl),' · ',link('摄影原件',p.source))
    if(!p.online){
      credit.append(' · ',link('进入此实拍机位',deepLink(p,'real')))
      if(p.kind==='sphere'&&(p.calibration||p.comparisonPose))credit.append(' · ',link('同机位三维对照',deepLink(p,'compare')))
    }
    const variants=p.online?p.variants:[p.smallUrl||p.url,p.url].filter((u,i,a)=>a.indexOf(u)===i)
    const image=document.createElement('img')
    image.alt=(p.name||typeName(p))+'，'+p.date
    let index=0
    function fail(){
      if(run!==imageRun)return
      if(++index<variants.length){image.src=variants[index];return}
      stage.replaceChildren();stage.hidden=true;status.textContent=p.online?'在线照片未能读取，可打开摄影原件或选择其他机位。':'该本地照片未能读取，请选择其他机位。'
    }
    image.onerror=fail
    image.onload=async()=>{
      if(run!==imageRun)return
      if(p.kind!=='sphere'){stage.setAttribute('aria-busy','false');stage.dataset.ready='photo';return}
      if(Math.abs(image.naturalWidth/image.naturalHeight-2)>.12){
        if(index+1<variants.length){fail();return}
        stage.dataset.kind='flat';stage.setAttribute('aria-busy','false');status.textContent='此图的画幅不符合球形全景，按原画幅显示。';return
      }
      try{
        const lib=await panoLibrary()
        if(run!==imageRun)return
        const holder=document.createElement('div');holder.className='photo-sphere';stage.replaceChildren(holder)
        const yaw=Number.isFinite(p.northOffset)?((p.bearing+180-p.northOffset+540)%360)-180:0
        viewer=lib.viewer(holder,{type:'equirectangular',panorama:image.currentSrc||image.src,autoLoad:true,showFullscreenCtrl:false,
          yaw,pitch:0,hfov:98,minHfov:40,maxHfov:120,compass:false,keyboardZoom:true,draggable:true,mouseZoom:true,
          strings:{loadingLabel:'正在读取全景…',loadButtonLabel:'打开全景',genericWebGLError:'无法启动全景图形显示。'}})
        viewer.on('load',()=>{if(run===imageRun){stage.dataset.ready='sphere';stage.setAttribute('aria-busy','false')}})
        viewer.on('error',()=>{
          if(run!==imageRun)return
          if(viewer){viewer.destroy();viewer=null}
          stage.dataset.kind='flat';stage.setAttribute('aria-busy','false');stage.replaceChildren(image);status.textContent='当前浏览器以原始展开图显示这个机位。'
        })
      }catch{if(run===imageRun){stage.replaceChildren(image);stage.dataset.kind='flat';stage.setAttribute('aria-busy','false');status.textContent='当前浏览器以原始展开图显示这个机位。'}}
    }
    stage.removeAttribute('data-ready')
    image.referrerPolicy='no-referrer';stage.replaceChildren(image);image.src=variants[0]
  }
  async function search(){
    if(!site)return
    stopSearch();const active=new AbortController();request=active
    const target=site;online.disabled=true;status.textContent='正在 KartaView 查询楼栋周围 500 米的公开机位…'
    const timeout=setTimeout(()=>active.abort('timeout'),12000)
    try {
      const rows=await searchKarta(site.center,active.signal)
      if(request!==active||site!==target||!dialog.open)return
      const ids=new Set(local.map(p=>p.id));remote=rows.filter(p=>!ids.has(p.id));dropdown()
      if(remote.length)display(remote[0])
      status.textContent=remote.length?'KartaView 返回 '+remote.length+' 个额外机位，已按直线距离排序。':
        rows.length?'KartaView 返回的机位已包含在本地列表。':'KartaView 在楼栋周围 500 米未返回可用照片。'
    }catch(e){
      if(request!==active||site!==target||!dialog.open)return
      status.textContent='在线查询未能完成'+(active.signal.reason==='timeout'?'，请求超时。':'，请检查网络后重试。')
    }finally{
      clearTimeout(timeout)
      if(request===active){request=null;online.disabled=false}
    }
  }
  async function selectSite(center,name,id){
    stopSearch();stopViewer();const target={center,name,id};site=target;local=[];remote=[];localLoaded=false
    primary.disabled=true;primary.textContent='在这栋楼附近看实拍';summary.textContent='正在匹配本地机位…'
    let error=false
    try{const c=await loadStreetCatalog();if(site!==target)return;local=nearby(c.points,center,1000)}
    catch{error=true}
    if(site!==target)return
    localLoaded=!error;primary.disabled=false
    primary.textContent=local.length?'在这栋楼附近看实拍':'查找附近实拍（在线）'
    summary.textContent=local.length?'最近本地机位 · '+distanceText(local[0])+' · '+local[0].date:
      error?'本地实拍清单未能读取。':'1 公里内没有本地机位。'
  }
  primary.onclick=()=>{
    if(!site)return
    $('photoTitle').textContent=site.name+'附近实拍'
    const baiduLink=$('photoBaiduMap');baiduLink.textContent='百度地图标点（在线）↗';baiduLink.href=baiduMarker(site.center,site.name)
    remote=[];dropdown();dialog.showModal()
    const target=site
    officialCatalog().then(([points,facades])=>{
      if(target!==site||!dialog.open)return
      const [x,z]=wgsToWorld(...site.center)
      const note=facades.buildings.find(b=>b.id===site.id)?.onlineObservation
      const match=nearestPanorama(points,{x,z})
      if(note){baiduLink.href=note.url;baiduLink.textContent='在百度全景中朝向这栋楼 ↗'}
      else if(match){
        baiduLink.href=panoramaUrl(match.point,Math.atan2(x-match.point.x,match.point.z-z))
        baiduLink.textContent='附近的百度全景 · 距楼栋约 '+Math.round(match.distance)+' 米 ↗'
      }
    }).catch(()=>{})
    $('photoBaidu').hidden=true
    localSettings().then(s=>{if(target===site&&dialog.open&&s.panoKey?.trim())$('photoBaidu').hidden=false})
    if(local.length)display(local[0])
    else{blank(localLoaded?'1 公里内没有本地实拍。':'本地实拍清单未能读取。');search()}
  }
  online.onclick=search
  pick.onchange=()=>display(list().find(p=>p.id===pick.value))
  $('photoSphere').onclick=()=>display(list().filter(p=>p.kind==='sphere').sort((a,b)=>a.meters-b.meters)[0])
  $('photoClose').onclick=()=>dialog.close()
  $('photoBaidu').onclick=async()=>{
    const target=site;if(!target)return
    const s=await localSettings();if(site!==target||!dialog.open||!s.panoKey)return
    stopSearch();stopViewer();stage.hidden=false;pick.selectedIndex=-1
    const [x,z]=wgsToWorld(...site.center)
    $('photoCaption').textContent='百度地图官方在线全景';credit.replaceChildren();status.textContent=''
    await showPanorama(stage,{x,z,heading:0},s.panoKey)
  }
  dialog.addEventListener('close',()=>{stopSearch();stopViewer();stage.removeAttribute('data-ready')})
  return {selectSite,clear(){site=null;stopSearch();if(dialog.open)dialog.close();stopViewer()}}
}
