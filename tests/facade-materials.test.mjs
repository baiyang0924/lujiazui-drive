import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {setTowerHeights,wallSelection} from '../public/src/world/facade-library.js'

const data=new URL('../public/data/',import.meta.url)
const world=JSON.parse(await readFile(new URL('world.json',data),'utf8'))
const hints=JSON.parse(await readFile(new URL('facades/buildings.json',data),'utf8'))

test('普通建筑及独立构件的各类窗墙均可从离线文件着色',async()=>{
  const used=new Set()
  for(const b of [...world.buildings,...world.buildingParts]){
    const kind=wallSelection(b,{...hints[b.parentId],...hints[b.id]})
    assert.equal(typeof kind,'string');used.add(kind)
  }
  assert.ok(used.size>=14)
  for(const kind of used){
    const names=kind.startsWith('Facade')?[kind,kind+'-normal',kind+'-surface']:[kind]
    for(const n of names){
      const bytes=await readFile(new URL('facades/'+n+'.webp',data))
      assert.equal(bytes.toString('ascii',8,12),'WEBP')
      assert.equal(bytes.readUInt32LE(4)+8,bytes.length)
    }
  }
})

test('四栋汤臣住宅用本组团的采样与楼高，保留已有的明确测量高度',()=>{
  const towers=['r12966760','r12966761','w964405391','w964405392'].map(id=>structuredClone(world.buildings.find(b=>b.id===id)))
  for(const b of towers){
    assert.equal(hints[b.id].estate,'汤臣一品')
    assert.equal(wallSelection(b,hints[b.id]),'tomson-balcony')
  }
  setTowerHeights({buildings:towers})
  assert.deepEqual(towers.map(b=>b.height),[137,137,153,153])
  Object.assign(towers[0],{height:147,heightSource:'height'})
  setTowerHeights({buildings:towers})
  assert.equal(towers[0].height,147)
})
