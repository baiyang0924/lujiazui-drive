import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {footprintReference,photoOffset,nearby,kartaPoint,searchKarta,baiduMarker} from '../public/shanghai/photo-geo.js'
const center=[121.2635588,31.3732718]
const realMetadata={id:'51098485',lat:'31.373801',lng:'121.262097',sequenceId:'474413',sequenceIndex:'44',
  projection:'PLANE',heading:'214.28',status:'active',visibility:'public',imageProcUrl:'https://cdn.kartaview.org/sample',
  shotDate:'2017-06-27 03:25:38.000'}
test('photo distances start at a representative point on the building including holes and multipart footprints',()=>{
  const outer=[[0,0],[10,0],[10,10],[0,10],[0,0]]
  const courtyard=[[3,3],[7,3],[7,7],[3,7],[3,3]]
  assert.deepEqual(footprintReference({type:'Polygon',coordinates:[outer]}),[5,5])
  const point=footprintReference({type:'MultiPolygon',coordinates:[[[[20,20],[21,20],[21,21],[20,20]]],[outer,courtyard]]})
  assert.equal(point[1],5);assert.ok(point[0]<3||point[0]>7)
  assert.equal(photoOffset(center,[center[0],center[1]+.001]).direction,'北')
  assert.equal(photoOffset(center,[center[0]+.001,center[1]]).direction,'东')
})
test('local checks place calibrated spherical captures within 1 km of Shanghai Tower and omit them in Jiading',async()=>{
  const {points}=JSON.parse(await readFile(new URL('../public/data/streetview/index.json',import.meta.url),'utf8'))
  const local=nearby(points,[121.5012706,31.2355547],1000)
  assert.ok(local.length>4);assert.equal(local[0].meters.toFixed(0),'104')
  assert.ok(local.some(p=>p.kind==='sphere'&&p.calibration))
  assert.equal(nearby(points,center,1000).length,0)
})
test('KartaView search requests documented parameters, filters private/distant/wrong-domain media, and preserves the projection',async()=>{
  const original=globalThis.fetch;let requestUrl
  globalThis.fetch=async url=>{requestUrl=new URL(url);return Response.json({status:{apiCode:600},result:{data:[
    realMetadata,{...realMetadata,id:'51098486',projection:'SPHERE',imageLthUrl:'https://cdn.kartaview.org/pano'},
    {...realMetadata,id:'51098487',visibility:'private'},{...realMetadata,id:'51098488',lng:'121.9'},
    {...realMetadata,id:'51098489',imageProcUrl:'https://unrelated.example/image.jpg'}]}})}
  try{
    const results=await searchKarta(center)
    assert.equal(requestUrl.hostname,'api.kartaview.org');assert.equal(requestUrl.searchParams.get('radius'),'500')
    assert.equal(results.length,2);assert.equal(results[0].kind,'photo');assert.equal(results[1].kind,'sphere')
    assert.equal(results[1].variants[0],'https://cdn.kartaview.org/pano')
    assert.equal(results[0].date,'2017-06-27');assert.equal(results[0].license,'CC BY-SA 4.0')
  }finally{globalThis.fetch=original}
  assert.equal(kartaPoint({...realMetadata,projection:'UNKNOWN'}),null)
})
test('Baidu opens an official map marker with latitude first and explicit WGS84',()=>{
  const u=new URL(baiduMarker(center,'嘉定'))
  assert.equal(u.origin,'https://api.map.baidu.com');assert.equal(u.pathname,'/marker');assert.equal(u.searchParams.get('title'),'嘉定')
  assert.equal(u.searchParams.get('location'),'31.3732718,121.2635588');assert.equal(u.searchParams.get('coord_type'),'wgs84')
})
