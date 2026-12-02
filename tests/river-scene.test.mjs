import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as THREE from '../public/vendor/three.module.js'
import { addConvention } from '../public/src/world/convention.js'
import { createController } from '../public/src/player/controller.js'

const world = JSON.parse(await readFile(new URL('../public/data/world.json', import.meta.url), 'utf8'))

test('会议中心双球位于 OSM 弧段中心，截断面覆盖在各自圆形底座上', () => {
  const group = addConvention(new THREE.Scene(), world)
  for (const [name, x, z, apex] of [
    ['会议中心北侧玻璃地球', -516.19, -157.57, 51],
    ['会议中心南侧玻璃地球', -589.82, -58.06, 45.9],
  ]) {
    const globe = group.getObjectByName(name)
    assert.deepEqual([globe.position.x, globe.position.z], [x,z])
    const box = new THREE.Box3().setFromObject(globe)
    assert.ok(Math.abs(box.max.y - apex) < .005)
    assert.ok(box.min.y > 10)
  }
  assert.ok(group.getObjectByName('沿江拱窗与石柱'))
  assert.ok(group.getObjectByName('北端酒店窗墙'))
})

test('从第三人称转到滨江第一人称机位时水平线保持正立', () => {
  const camera = new THREE.PerspectiveCamera()
  const controller = createController({ scene:new THREE.Scene(), camera, world, canvas:new EventTarget() })
  controller.setActive(true)
  camera.rotation.set(.1, .07, Math.PI, 'XYZ')
  assert.ok(controller.locate(-613, -153, 2.217, 0, -.26, 86))
  const up = new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion)
  assert.ok(up.y > .95)
  assert.equal(camera.rotation.z, 0)
  controller.dispose()
})
