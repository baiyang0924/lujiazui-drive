import {worldToWgs, wgsToWorld} from './coordinates.js';
import {insideRing} from '../player/collision.js';

const storageKey = 'shanghai-travel-pin-v1';

// Both the scene and the Shanghai atlas use WGS84. Keep the actual click,
// including water and building interiors, even when landing needs a nearby street.
function normalizePoint(value) {
  if (!value || !Number.isFinite(value.lon) || !Number.isFinite(value.lat) ||
      Math.abs(value.lon) > 180 || Math.abs(value.lat) > 90) return null;
  return {lon: Number(value.lon.toFixed(7)), lat: Number(value.lat.toFixed(7))};
}

export function containsTravelPoint({lon,lat}, geometry) {
  const polygons=geometry.type==='MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  return polygons.some(rings=>insideRing(lon,lat,rings[0]) && !rings.slice(1).some(r=>insideRing(lon,lat,r)));
}

let cityBoundary;
export async function isShanghaiPoint(point) {
  if (!cityBoundary) cityBoundary=fetch(new URL('../../shanghai/data/boundary.geojson',import.meta.url))
    .then(response=>{
      if (!response.ok) throw new Error('上海边界读取失败');
      return response.json();
    }).catch(error=>{cityBoundary=null;throw error;});
  return containsTravelPoint(point,(await cityBoundary).geometry);
}

export function createPinStore(storage) {
  const subscribers = new Set();
  let point = null;
  function notify(next) {
    if (point?.lat === next?.lat && point?.lon === next?.lon) return;
    point = next;
    subscribers.forEach(fn => fn(point));
  }
  function reload() {
    if (!storage) return;
    try { notify(normalizePoint(JSON.parse(storage.getItem(storageKey)))); }
    catch { /* A blocked storage backend leaves the in-memory point available. */ }
  }
  function save(next) {
    try {
      if (next) storage?.setItem(storageKey, JSON.stringify(next));
      else storage?.removeItem(storageKey);
    } catch { /* Current-tab markers also work when storage is unavailable. */ }
    notify(next);
  }
  reload();
  return {
    get: () => point, reload,
    set(value) { const next = normalizePoint(value); if (next) save(next); return next; },
    clear() { save(null); },
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); }
  };
}

let storage;
try { storage = globalThis.localStorage; } catch { /* Browser privacy settings. */ }
const pinStore = createPinStore(storage);
globalThis.addEventListener?.('storage', event => {
  if (event.key === storageKey || event.key === null) pinStore.reload();
});
globalThis.addEventListener?.('pageshow', () => pinStore.reload());
export const getTravelPin = pinStore.get;
export const clearTravelPin = pinStore.clear;
export const setTravelPin = pinStore.set;

export function travelUrl(point, mode, path = '/') {
  const pin = normalizePoint(point);
  if (!pin || !['walk','drone'].includes(mode)) return null;
  return path + '?' + new URLSearchParams({view:'travel',lon:pin.lon,lat:pin.lat,mode});
}

export function readTravelRequest(search) {
  const params = new URLSearchParams(search), mode = params.get('mode');
  const lon = params.get('lon')?.trim(), lat = params.get('lat')?.trim();
  if (params.get('view') !== 'travel' || !['walk','drone'].includes(mode) || !lon || !lat) return null;
  const pin = normalizePoint({lon:Number(lon),lat:Number(lat)});
  return pin && {...pin,mode};
}

// A newly opened share link may set a pin. Reloading that same history entry
// restores the destination while keeping any subsequent pin edits or deletion.
export function rememberTravelRequest(request,{history=globalThis.history,
  path=globalThis.location.pathname,store=pinStore}={}) {
  const href=travelUrl(request,request.mode,path);
  if (!href || history.state?.shanghaiTravel===href) return;
  store.set(request);
  history.replaceState({...history.state,shanghaiTravel:href},'',href);
}

export function mapProjection(w, h, world, state, {full=false, photoPoints=[], bounds}={}) {
  const b = {...(bounds||world.meta.bounds)};
  if (full&&!bounds) for (const p of photoPoints) {
    b.minX = Math.min(b.minX,p.x); b.maxX = Math.max(b.maxX,p.x);
    b.minZ = Math.min(b.minZ,p.z); b.maxZ = Math.max(b.maxZ,p.z);
  }
  const scale = full ? Math.min(Math.max(1,w-38)/Math.max(1,b.maxX-b.minX),
    Math.max(1,h-30)/Math.max(1,b.maxZ-b.minZ)) : w/570;
  const cx = full ? (b.maxX+b.minX)/2 : state.x, cz = full ? (b.maxZ+b.minZ)/2 : state.z;
  return {
    scale,
    xy: ([x,z]) => [w/2 + (x-cx)*scale, h/2 + (z-cz)*scale],
    world: (x,y) => [cx + (x-w/2)/scale, cz + (y-h/2)/scale]
  };
}

export function drawTravelPin(ctx, xy, w, h, full) {
  const pin = getTravelPin();
  if (!pin) return;
  const [x,y] = xy(wgsToWorld(pin.lon,pin.lat));
  if (x < -10 || y < -10 || x > w+10 || y > h+20) return;
  ctx.save(); ctx.translate(x,y);
  if (!full) ctx.scale(.77,.77);
  ctx.fillStyle='#ff8a72';ctx.strokeStyle='#3b2828';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(-3,-4,-9,-10,-9,-16);
  ctx.arc(0,-16,9,Math.PI,Math.PI*2);ctx.bezierCurveTo(9,-10,3,-4,0,0);
  ctx.fill();ctx.stroke();ctx.beginPath();ctx.arc(0,-16,3.2,0,Math.PI*2);
  ctx.fillStyle='#39272a';ctx.fill();ctx.restore();
}

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, fn) {
  const node = element('button',text);
  node.type = 'button';node.addEventListener('click',fn);
  return node;
}
function loadStyles() {
  if (document.getElementById('travel-map-css')) return;
  const link = element('link');
  link.id = 'travel-map-css';link.rel='stylesheet';link.href=new URL('./travel-map.css',import.meta.url).href;
  document.head.append(link);
}

function installControls({before, type, onPin, onArmed, onTravel, onFocus, getCenter, accepts}) {
  loadStyles();
  const group = element('section',null,'travel-controls travel-'+type);
  group.setAttribute('aria-label','地图标记与传送');
  const bar = element('div',null,'travel-row');
  const status = element('output',null,'travel-status');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const actions = element('div',null,'travel-row travel-actions');
  const entry = element('details',null,'travel-entry'), summary = element('summary','输入经纬度');
  const form = element('form'), input = element('input');
  input.type='text';input.placeholder='经度, 纬度';input.setAttribute('aria-label','WGS84 经度, 纬度');
  const submit = element('button','保存坐标');submit.type='submit';
  form.append(input,submit);entry.append(summary,form);
  let armed = false, disposed = false, revision = 0;
  function setArmed(value) {
    revision++;
    armed = value;
    group.classList.toggle('armed',value);mark.setAttribute('aria-pressed',String(value));
    mark.textContent = value ? '取消选点' : '地图选点';
    center.hidden = entry.hidden = !value;
    if (!value) entry.open=false;
    onArmed?.(value);render();
  }
  async function choose(value) {
    const pin = normalizePoint(value);
    const pending=++revision;
    let accepted=false;
    try { accepted=pin && await accepts(pin); }
    catch { if (!disposed && pending===revision) status.textContent='未能读取上海市域边界，请再选一次。';return; }
    if (disposed || pending!==revision) return;
    if (!accepted) {
      status.textContent='请选择上海市域内的位置。';return;
    }
    setTravelPin(pin);setArmed(false);
    walk.focus({preventScroll:true});
  }
  const mark = button('地图选点',()=>setArmed(!armed));
  const center = button('标记地图中心',()=>choose(getCenter()));
  const walk = button('传送到街面',()=>travel('walk'));
  const drone = button('无人机俯瞰',()=>travel('drone'));
  const clear = button('清除标记',()=>{clearTravelPin();setArmed(false);mark.focus({preventScroll:true});});
  function travel(mode) {
    const point = getTravelPin();
    if (!point) return;
    Promise.resolve().then(()=>onTravel({...point,mode})).catch(()=>{
      if (!disposed) status.textContent='未能打开这个位置，请重试。';
    });
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const parts=input.value.trim().split(/[\s,，]+/);
    if (parts.length!==2 || !parts.every(s=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s))) {
      status.textContent='请输入经度和纬度，中间用逗号分隔。';return;
    }
    choose({lon:Number(parts[0]),lat:Number(parts[1])});
  });
  bar.append(mark,center,entry);
  if (type==='local') {
    const atlas = element('a','打开全市地图 ↗','travel-atlas-link');
    atlas.href = new URL('../../shanghai/index.html?pin=1',import.meta.url).href;bar.append(atlas);
  }
  actions.append(walk,drone);
  if (onFocus) actions.append(button('定位标记',()=>{const p=getTravelPin();if(p)onFocus(p);}));
  actions.append(clear);group.append(bar,status,actions);before.before(group);
  function render() {
    const point = getTravelPin();
    actions.hidden = !point || armed;
    status.textContent = armed ? '点击地图上的目的地，或输入 WGS84 经纬度。' :
      point ? '已标记 · '+point.lon.toFixed(6)+'° E, '+point.lat.toFixed(6)+'° N' : '';
  }
  const unsubscribe = pinStore.subscribe(point=>{render();onPin?.(point);});
  setArmed(false);onPin?.(getTravelPin());
  return {get armed(){return armed;}, choose, dispose(){
    disposed=true;unsubscribe();onArmed?.(false);group.remove();
  }};
}

export function installLocalTravel({canvas,world,getState,photoPoints=[],onTravel,redraw,getBounds}) {
  function resolve(x,y) {
    const r=canvas.getBoundingClientRect();
    const project=mapProjection(r.width,r.height,world,getState(),{full:true,photoPoints,bounds:getBounds?.()});
    const [lon,lat]=worldToWgs(...project.world(x??r.width/2,y??r.height/2));
    return {lon,lat};
  }
  const controls=installControls({
    before:canvas,type:'local',getCenter:()=>resolve(),
    onTravel:async request=>{
      const result=await onTravel(request);
      if(result!==false)rememberTravelRequest(request);
    },
    accepts:isShanghaiPoint,
    onPin:()=>{if(canvas.isConnected)requestAnimationFrame(()=>{if(canvas.isConnected)redraw?.();});},
    onArmed:value=>canvas.classList.toggle('travel-picking',value)
  });
  function click(event) {
    if (!controls.armed) return;
    event.stopImmediatePropagation();event.preventDefault();
    const r=canvas.getBoundingClientRect();
    controls.choose(resolve(event.clientX-r.left,event.clientY-r.top));
  }
  canvas.addEventListener('click',click,true);
  return {dispose(){canvas.removeEventListener('click',click,true);controls.dispose();}};
}

export function installAtlasTravel({map,maplibregl,before,accepts,transition,onFocusPoint}) {
  let marker;
  function focus(p,duration=transition) {
    onFocusPoint?.();
    map.easeTo({center:[p.lon,p.lat],zoom:Math.max(15,map.getZoom()),duration});
  }
  const controls = installControls({
    before,type:'atlas',accepts,getCenter:()=>{const p=map.getCenter();return {lon:p.lng,lat:p.lat};},
    onPin:point=>{
      marker?.remove();marker=null;
      if (!point) return;
      marker=new maplibregl.Marker({color:'#ef775f',scale:.9,subpixelPositioning:true})
        .setLngLat([point.lon,point.lat]).addTo(map);
      marker.getElement().classList.add('travel-map-marker');
      marker.getElement().setAttribute('aria-label','我的地图标记');
    },
    onFocus:focus,onArmed:value=>map.getCanvas().classList.toggle('travel-picking',value),
    onTravel:({lon,lat,mode})=>location.assign(travelUrl({lon,lat},mode,new URL('../',location.href).pathname))
  });
  if (getTravelPin()) focus(getTravelPin(),0);
  return {
    handleClick(lngLat) {
      if (!controls.armed) return false;
      controls.choose({lon:lngLat.lng,lat:lngLat.lat});return true;
    },
    dispose() {controls.dispose();marker?.remove();}
  };
}
