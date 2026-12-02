import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/vendor/three.module.js'
import { createCollisionMap } from '../public/src/player/collision.js'
import { createController } from '../public/src/player/controller.js'

const rect = (x, z, w, h) => [[x,z], [x+w,z], [x+w,z+h], [x,z+h]]
function fixture() {
  return {
    meta: { bounds: { minX:-100, maxX:100, minZ:-100, maxZ:100 } },
    landmarks: [{name:'东方明珠电视塔', position:[0,0]}, {name:'上海中心大厦', position:[0,-60]}],
    roads: [{type:'secondary', points:[[0,90],[0,-90]]}],
    buildings: [{height:24, footprint:rect(-60,6,120,0.6),holes:[]}],
    water: [{polygons: [rect(48,12,25,25)]}],
  }
}
function game(world = fixture()) {
  const controller = createController({scene:new THREE.Scene(), camera:new THREE.PerspectiveCamera(60, 1, 0.1, 2000), world, canvas:new EventTarget()})
  controller.setActive(true)
  return controller
}
function advance(c, seconds) {
  for (let i=0; i<Math.round(seconds*60); i++) c.update(1/60)
}

test('碰撞考虑建筑内院、岸线、建筑高度和地图边界', () => {
  const world = fixture()
  world.buildings.push({height:8, footprint:rect(-80,40,30,30), holes:[rect(-70,48,10,10)]})
  const map = createCollisionMap(world)
  assert.equal(map.blocked(-65,50), false)
  assert.equal(map.blocked(-69.9,50), true)
  assert.equal(map.blocked(-75,50), true)
  assert.equal(map.blocked(-75,50,0.2,11), false)
  assert.equal(map.blocked(47.9,18), true)
  assert.equal(map.blocked(54,18), true)
  assert.equal(map.blocked(100.3, 0), true)
})

test('步行、快跑、跳跃、暂停和重置', () => {
  const c = game()
  const start = c.getState()
  assert.ok(start.canInteract)
  c.setKey('KeyW',true)
  advance(c, 1)
  assert.ok(Math.abs(start.z-c.getState().z-2.5) < 0.01)
  c.setKey('ShiftLeft',true)
  advance(c, 1)
  assert.ok(Math.abs(start.z-c.getState().z-8.5) < 0.01)
  c.setKey('Space',true)
  advance(c,0.5)
  assert.ok(c.getState().jump>1)
  advance(c,1)
  assert.equal(c.getState().jump,0)
  c.setActive(false)
  const frozen = c.getState().z
  advance(c, 1)
  assert.equal(c.getState().z,frozen)
  c.setActive(true)
  assert.equal(c.interact(),false)
  c.reset()
  assert.ok(c.getState().canInteract)
  c.dispose()
})

test('车辆在薄墙前停车、倒车、下车，停放的车辆保留原位置', () => {
  const c = game()
  assert.ok(c.interact())
  assert.equal(c.getState().mode,'drive')
  c.setKey('KeyW',true)
  advance(c, 12)
  const stopped = c.getState()
  assert.equal(stopped.speed,0)
  assert.ok(stopped.z>8 && stopped.z<10)
  c.setKey('KeyW',false)
  c.setKey('KeyS',true)
  advance(c,2)
  assert.ok(c.getState().z > stopped.z + 5)
  assert.ok(c.interact())
  const out = c.getState()
  assert.equal(out.mode,'walk')
  assert.ok(Math.abs(out.x-out.carX)>1.4)
  c.setKey('KeyW',true)
  advance(c,2)
  assert.equal(c.getState().carZ,out.carZ)
  c.dispose()
})

test('传送到道路并重新放置车辆，转向及鼠标环视改变朝向', () => {
  const c = game()
  const start = c.teleport(3,-39,Math.PI)
  assert.equal(start.carZ,-39)
  assert.ok(start.canInteract)
  c.look(50,0)
  assert.ok(c.getState().heading>start.heading)
  c.interact()
  c.setKey('KeyW',true)
  c.setKey('KeyD',true)
  advance(c,1)
  assert.ok(c.getState().heading>Math.PI)
  c.setKey('KeyD',false)
  c.setKey('KeyW',false)
  c.setKey('Space',true)
  advance(c,2)
  assert.equal(c.getState().speed,0)
  c.dispose()
})
