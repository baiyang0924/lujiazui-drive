import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPinStore, mapProjection, travelUrl, readTravelRequest, containsTravelPoint, rememberTravelRequest,
  drawTravelPin, getTravelPin, setTravelPin, clearTravelPin} from '../public/src/ui/travel-map.js';
import {worldToWgs, wgsToWorld} from '../public/src/ui/coordinates.js';
import {detailAreas,detailAreaGeometry} from '../public/shanghai/detail-areas.js';
import {photoOffset} from '../public/shanghai/photo-geo.js';

const destination={lon:121.5698743,lat:31.2460751};
const limits={minX:6150,maxX:7700,minZ:-1550,maxZ:650};
const player={x:6300,z:-420};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} should equal ${b}`);

test('全市精细区边界匹配实际两区街面几何，两中心相距约 7.8 公里',async()=>{
  const {features}=detailAreaGeometry();const centers=[];
  for(const [i,area] of detailAreas.entries()){
    const {meta}=JSON.parse(await readFile(new URL('../public/shanghai/'+area.world,import.meta.url)));
    assert.deepEqual(area.bbox,meta.bbox);
    const [w,s,e,n]=area.bbox;assert.deepEqual(features[i].geometry.coordinates,[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
    centers.push([(w+e)/2,(s+n)/2]);
  }
  const separation=photoOffset(...centers).meters;assert.ok(separation>7600&&separation<8050);
});

test('两张地图采用离线行政边界，包含崇明岛与黄浦江并排除市外',async()=>{
  const {geometry}=JSON.parse(await readFile(new URL('../public/shanghai/data/boundary.geojson',import.meta.url)));
  for(const [lon,lat] of [[121.487,31.239],[121.57,31.24],[121.39,31.64]])assert.ok(containsTravelPoint({lon,lat},geometry));
  for(const [lon,lat] of [[120.615,31.31],[116.40,39.9]])assert.equal(containsTravelPoint({lon,lat},geometry),false);
});

test('市域街面和无人机链接往返相同的 WGS84 标记，并支持子目录部署',()=>{
  for(const mode of ['walk','drone']){
    const link=travelUrl(destination,mode,'/offline/');
    assert.ok(link.startsWith('/offline/?view=travel'));
    assert.deepEqual(readTravelRequest(new URL(link,'http://localhost').search),{...destination,mode});
  }
  for(const bad of ['?view=real&lon=121&lat=31&mode=walk',
    '?view=travel&lon=&lat=31&mode=walk','?view=travel&lon=121&lat=x&mode=walk',
    '?view=travel&lon=121&lat=95&mode=drone','?view=travel&lon=121&lat=31&mode=car']){
    assert.equal(readTravelRequest(bad),null);
  }
  assert.equal(travelUrl({lon:NaN,lat:31},'drone'),null);
});

test('刷新、打开另一地图和清除都读取同一个点，写入损坏值不能覆盖有效坐标',()=>{
  const saved=new Map(), storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
  const a=createPinStore(storage),b=createPinStore(storage),events=[];
  const unsubscribe=b.subscribe(pin=>events.push(pin));
  assert.deepEqual(a.set(destination),destination);
  assert.deepEqual(createPinStore(storage).get(),destination);
  b.reload();assert.deepEqual(b.get(),destination);
  assert.equal(a.set({lon:null,lat:31}),null);
  assert.deepEqual(a.get(),destination);
  b.set(destination);assert.equal(events.length,1);
  a.clear();b.reload();assert.equal(b.get(),null);
  unsubscribe();a.set(destination);b.reload();assert.deepEqual(events,[destination,null]);
  const offline=createPinStore({getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}});
  offline.set(destination);offline.reload();assert.deepEqual(offline.get(),destination);offline.clear();assert.equal(offline.get(),null);
});

test('刷新分享链接恢复原机位，同时保留后来清除或移动的图钉',()=>{
  const history={state:{},replaceState(state,_,href){this.state=state;this.href=href;}};
  const store=createPinStore(),opts={history,store,path:'/game/'},request={...destination,mode:'drone'};
  rememberTravelRequest(request,opts);assert.deepEqual(store.get(),destination);
  assert.deepEqual(readTravelRequest(new URL(history.href,'http://localhost').search),request);
  store.clear();rememberTravelRequest(request,opts);assert.equal(store.get(),null);
  const moved={lon:121.49,lat:31.22};store.set(moved);rememberTravelRequest(request,opts);
  assert.deepEqual(store.get(),moved);
  rememberTravelRequest({...moved,mode:'walk'},opts);assert.ok(history.href.endsWith('mode=walk'));
});

test('区图反投影和绘制同源，包括核心区外滩机位、金杨与不同手机尺寸',async()=>{
  const world=JSON.parse(await readFile(new URL('../public/data/world.json',import.meta.url)));
  const sites=[{world,photos:[{x:-1900,z:900}],target:[-1900,900]},
    {world:{meta:{bounds:limits}},photos:[],target:wgsToWorld(destination.lon,destination.lat)}];
  for(const {world,photos,target} of sites){
    for(const [w,h] of [[724,409],[314,350],[185,185]]){
      for(const full of [false,true]){
        const projection=mapProjection(w,h,world,player,{full,photoPoints:photos});
        const [px,py]=projection.xy(target), [x,z]=projection.world(px,py);
        near(x,target[0]);near(z,target[1]);
        const [lon,lat]=worldToWgs(x,z);
        const roundtrip=wgsToWorld(lon,lat);
        near(roundtrip[0],target[0]);near(roundtrip[1],target[1]);
        if(full&&photos.length)assert.ok(px>=0&&px<=w&&py>=0&&py<=h);
      }
    }
  }
});

test('地图图钉尖端位于所选地理坐标，异地小地图不绘错点',()=>{
  clearTravelPin();const position=wgsToWorld(destination.lon,destination.lat),calls=[];
  const ctx=new Proxy({},{get:(_,name)=>(...args)=>calls.push([name,...args]),set:()=>true});
  const projection=mapProjection(400,250,{meta:{bounds:limits}},player,{full:true});
  const pixel=projection.xy(position);
  drawTravelPin(ctx,projection.xy,400,250,true);assert.equal(calls.length,0);
  setTravelPin(destination);
  drawTravelPin(ctx,projection.xy,400,250,true);
  const [,x,y]=calls.find(([name])=>name==='translate');near(x,pixel[0]);near(y,pixel[1]);
  calls.length=0;
  drawTravelPin(ctx,()=>[-5000,0],400,250,false);assert.equal(calls.length,0);
  clearTravelPin();assert.equal(getTravelPin(),null);
});
