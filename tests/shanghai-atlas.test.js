import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile, stat} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {installLocalTiles} from '../public/shanghai/tile-source.js'
import {mapStyle} from '../public/shanghai/map-style.js'

const data=new URL('../public/shanghai/data/',import.meta.url)
const json=async filename=>JSON.parse(await readFile(new URL(filename,data),'utf8'))
const index=await json('index.json')
const coords=(lon,lat,z)=>[Math.floor((lon+180)*2**z/360),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2**(z-1))]
function sourceAt(theme,z,point) {
  const [x,y]=coords(...point,z)
  return index.index[[theme,z,x,y].join('/')]
}
async function tileBytes(entry){
  const [i,start,length]=entry
  const file=await readFile(new URL('packs/'+index.packs[i],data))
  return gunzipSync(file.subarray(start,start+length))
}
test('the offline Shanghai index is contiguous and exactly accounts for every packed tile',async()=>{
  assert.equal(index.release,'2026-11-18.0')
  assert.equal(index.tiles,Object.keys(index.index).length)
  assert.ok(index.tiles>6000)
  const ends=index.packs.map(()=>[])
  for(const [key,[i,start,size]] of Object.entries(index.index)){
    assert.match(key,/^(base|buildings|transportation)\/\d+\/\d+\/\d+$/)
    assert.ok(size>0)
    ends[i].push([start,size])
  }
  let total=0
  for(const [i,spans] of ends.entries()){
    let pos=0
    for(const [start,size] of spans.sort((a,b)=>a[0]-b[0])){assert.equal(start,pos);pos+=size}
    assert.equal((await stat(new URL('packs/'+index.packs[i],data))).size,pos)
    total+=pos
  }
  assert.equal(total,Object.values(index.packBytes).reduce((a,b)=>a+b,0))
})
test('all sixteen official district centres have locally decodable buildings, roads and a base map',async()=>{
  const districts=await json('districts.json')
  assert.equal(districts.length,16)
  for(const d of districts){
    for(const [theme,z] of [['buildings',14],['transportation',14],['base',13]]){
      const entry=sourceAt(theme,z,d.center)
      assert.ok(entry,d.name+' '+theme)
      const data=await tileBytes(entry)
      assert.ok(data.length>200)
      if(theme==='buildings'){
        assert.ok(data.includes(Buffer.from('building')))
        assert.ok(data.includes(Buffer.from('@geometry_source')))
      }
      if(theme==='transportation')assert.ok(data.includes(Buffer.from('segment')))
    }
  }
  const summary=await json('coverage.json')
  assert.equal(summary.uniqueBuildings,Object.values(summary.buildingsByHeight).reduce((a,b)=>a+b,0))
  assert.ok(summary.uniqueBuildings>1700000)
  const point=[121.497,31.237]
  assert.ok((await tileBytes(sourceAt('transportation',14,point))).includes(Buffer.from('tunnel')))
  const water=await tileBytes(sourceAt('base',13,point))
  assert.ok(water.includes(Buffer.from('water')))
})
test('the local protocol inflates a real tile, shares pack loads, and returns an empty unindexed tile',async()=>{
  let handler,reads=0
  const original=globalThis.fetch
  globalThis.fetch=async url=>{reads++;return new Response(await readFile(url))}
  try{
    installLocalTiles({addProtocol:(name,cb)=>{assert.equal(name,'atlas');handler=cb}},index)
    const entry=Object.entries(index.index).find(([k])=>k.startsWith('buildings/14/'))
    const [a,b]=await Promise.all([handler({url:'atlas://'+entry[0]}),handler({url:'atlas://'+entry[0]})])
    assert.equal(reads,1);assert.deepEqual(Buffer.from(a.data),await tileBytes(entry[1]));assert.equal(a.data.byteLength,b.data.byteLength)
    assert.equal((await handler({url:'atlas://buildings/14/0/0'})).data.byteLength,0)
  }finally{globalThis.fetch=original}
})
test('the cartographic style keeps tunnels below water, supports picking and uses separate close-scale roof caps',()=>{
  const style=mapStyle({type:'FeatureCollection',features:[]},{type:'FeatureCollection',features:[]})
  const ids=style.layers.map(l=>l.id)
  assert.ok(ids.indexOf('tunnels')<ids.indexOf('water-fill'))
  assert.ok(ids.indexOf('water-fill')<ids.indexOf('road-major'))
  assert.ok(ids.includes('buildings-3d')&&ids.includes('parts-3d')&&ids.includes('building-roof'))
  assert.equal(style.sources.buildings.promoteId,'id')
})
