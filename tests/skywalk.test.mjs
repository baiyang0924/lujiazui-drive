import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as THREE from '../public/vendor/three.module.js'
import { createController } from '../public/src/player/controller.js'
import { walkSegments, walkSurface } from '../public/src/world/skywalk.js'
import { pearlPlazaFloor } from '../public/src/world/pearl-plaza.js'

const data = new URL('../public/data/', import.meta.url)
const read = async file => JSON.parse(await readFile(new URL(file, data), 'utf8'))
const [world, streets, photos] = await Promise.all([
  read('world.json'), read('street-details.json'), read('streetview/index.json'),
])
Object.assign(world, streets, {plazaFloor: pearlPlazaFloor})
const segments = walkSegments(streets.walkways)
const deckHeight = 7.2
const walkingSpeed = 2.5

function game(t) {
  const camera = new THREE.PerspectiveCamera()
  const controller = createController({ scene: new THREE.Scene(), camera, canvas: new EventTarget(), world })
  controller.setActive(true)
  t.after(() => controller.dispose())
  return { controller, camera }
}

function walkToward(controller, [x, z], check = () => {}) {
  const start = controller.getState()
  const distance = Math.hypot(x - start.x, z - start.z)
  const angle = Math.atan2(x - start.x, start.z - z) - start.heading
  controller.look(Math.atan2(Math.sin(angle), Math.cos(angle)) / 0.0043, 0)
  controller.setKey('KeyW', true)
  const frames = Math.ceil(distance / walkingSpeed * 60)
  for (let i = 0; i < frames; i++) {
    controller.update(Math.min(1 / 60, distance / walkingSpeed - i / 60))
    check(controller.getState())
  }
  controller.setKey('KeyW', false)
  return controller.getState()
}

function arrived(state, [x, z]) {
  assert.ok(Math.hypot(state.x - x, state.z - z) < 0.03, '未能步行到达 [' + x + ', ' + z + ']')
}

test('从地面穿过明珠环北侧桥面投影，全程保持在桥下', t => {
  const { controller } = game(t)
  const { x, z } = photos.points.find(p => p.id === 'kv-1188117113')
  const entrance = [x, z - 8], exit = [x, z + 8]
  assert.equal(walkSurface(segments, ...entrance, deckHeight), null)
  assert.equal(walkSurface(segments, x, z, deckHeight), deckHeight)
  assert.equal(walkSurface(segments, ...exit, deckHeight), null)
  assert.equal(controller.locate(...entrance, Math.PI, 0).elevation, 0)
  for (const target of [[x, z], exit]) {
    arrived(walkToward(controller, target, state => assert.equal(state.elevation, 0)), target)
  }
})

test('东方明珠入口从广场经露天台阶上到城市环廊，再走回广场', t => {
  const {controller} = game(t)
  const foot = [-208.85, -74.39], terrace = [-224.64, -98.71]
  assert.equal(controller.locate(...foot, 0, 0).elevation, 0)
  let previous = 0
  function check({elevation}) {
    assert.ok(Math.abs(elevation - previous) < 0.20)
    previous = elevation
  }
  const top = walkToward(controller, terrace, check)
  arrived(top, terrace)
  assert.equal(top.elevation, 4.2)
  const end = walkToward(controller, foot, check)
  arrived(end, foot)
  assert.equal(end.elevation, 0)
})

for (const stairId of ['w63127625', 'w166125933', 'w166125934']) test(stairId + ' 从人行道逐级登上环桥再原路返回，车辆留在原处', t => {
  const { controller } = game(t)
  const stair = streets.walkways.find(way => way.id === stairId)
  const ring = streets.walkways.find(way => way.kind === 'ring')
  const steps = stair.points[0][2] > stair.points.at(-1)[2] ? [...stair.points].reverse() : stair.points
  const [foot, bend] = steps
  const top = steps.at(-1)
  const join = ring.points.findIndex(p => p[0] === top[0] && p[1] === top[1])
  assert.ok(join >= 0)
  const length = Math.hypot(foot[0] - bend[0], foot[1] - bend[1])
  const pavement = [0, 1].map(i => foot[i] + 3 * (foot[i] - bend[i]) / length)
  const ringPoint = ring.points[join + 1]
  const parked = controller.getState()
  const start = controller.locate(...pavement, 0, 0)
  assert.equal(start.elevation, 0)
  assert.deepEqual([start.carX, start.carZ], [parked.carX, parked.carZ])
  let previous = 0
  function visit(point, direction) {
    const state = walkToward(controller, point, ({ elevation }) => {
      const rise = direction * (elevation - previous)
      assert.ok(rise >= -0.001 && rise < 0.1, '每次步进都应沿梯段连续升降')
      previous = elevation
    })
    arrived(state, point)
    assert.ok(Math.abs(state.elevation - point[2]) < 0.03, '步行高度应与该处的楼梯或平台一致')
  }
  for (const point of [...steps, ringPoint]) visit(point, 1)
  for (const point of [...steps].reverse()) visit(point, -1)
  visit([...pavement, 0], -1)
})

test('从行驶中的车辆定位至桥面，车辆停在跳转前的位置', t => {
  const { controller } = game(t)
  assert.equal(controller.interact(), true)
  controller.setKey('KeyW', true)
  for (let i = 0; i < 18; i++) controller.update(1 / 60)
  const driving = controller.getState()
  assert.equal(driving.mode, 'drive')
  assert.ok(driving.speed > 0)
  const photo = photos.points.find(p => p.id === 'kv-1188115489')
  const walker = controller.locate(photo.x, photo.z, photo.heading, deckHeight)
  assert.deepEqual([walker.mode, walker.elevation, walker.speed], ['walk', deckHeight, 0])
  for (let i = 0; i < 60; i++) controller.update(1 / 60)
  const stopped = controller.getState()
  assert.deepEqual([stopped.carX, stopped.carZ, stopped.carHeading], [driving.carX, driving.carZ, driving.carHeading])
  arrived(stopped, [photo.x, photo.z])
})

// 各机位正东或正南 15 米处均在桥外。固定方向防止检查沿着栏杆滑动而掩盖越界。
for (const [id, axis] of [
  ['kv-1188115489', [1, 0]],
  ['kv-1188117113', [0, 1]],
  ['kv-1188117197', [0, 1]],
]) {
  test(id + ' 全景落在对应桥面，持续向桥外行走止于护栏内', t => {
    const { controller, camera } = game(t)
    const photo = photos.points.find(p => p.id === id)
    const { x, z, heading } = photo
    assert.equal(photo.level, 'bridge')
    const ownWay = segments.filter(s => s.way.id === photo.bridgeWayId)
    assert.equal(walkSurface(ownWay, x, z, deckHeight), deckHeight)
    const start = controller.locate(x, z, heading, deckHeight)
    assert.deepEqual([start.x, start.z, start.elevation], [x, z, deckHeight])
    assert.ok(Math.abs(start.heading - heading) < 1e-6)
    assert.ok(Math.abs(camera.position.y - 8.88) < 1e-6)

    const outside = [x + 15 * axis[0], z + 15 * axis[1]]
    assert.equal(walkSurface(segments, ...outside, deckHeight), null)
    assert.equal(controller.locate(...outside, heading, deckHeight), null)
    assert.deepEqual(controller.getState(), start)
    const stop = walkToward(controller, outside, s => assert.equal(s.elevation, deckHeight))
    const traveled = Math.hypot(stop.x - x, stop.z - z)
    assert.ok(traveled > 1 && traveled < 10, '应能走到桥边但不可走到桥外')
    assert.equal(walkSurface(ownWay, stop.x, stop.z, deckHeight), deckHeight)
    assert.equal(walkSurface(segments, stop.x + 0.15 * axis[0], stop.z + 0.15 * axis[1], deckHeight), null)
    const retry = walkToward(controller, outside)
    assert.ok(Math.hypot(retry.x - stop.x, retry.z - stop.z) < 0.01)
    assert.equal(retry.elevation, deckHeight)
  })
}
