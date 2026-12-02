import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const directory = new URL('../public/data/player/', import.meta.url)
const bytes = await readFile(new URL('walker.glb', directory))
const jsonLength = bytes.readUInt32LE(12)
const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength))
const binaryStart = 28 + jsonLength

test('步行人物内嵌皮肤、衣料、头发及完整蒙皮骨架', () => {
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  assert.equal(gltf.buffers[0].uri, undefined)
  assert.equal(gltf.images.length, 7)
  assert.ok(gltf.images.every(image => Number.isInteger(image.bufferView)))
  assert.equal(gltf.skins[0].joints.length, 80)
  for (const mesh of gltf.meshes) {
    for (const { attributes } of mesh.primitives) {
      for (const attr of ['NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
        assert.ok(Number.isInteger(attributes[attr]))
      }
    }
  }
})

test('站走跑跳四段骨骼动画保持原地，角色的位移由游戏控制', () => {
  assert.deepEqual(gltf.animations.map(a => a.name), ['Idle', 'Walk', 'Run', 'Jump'])
  for (const animation of gltf.animations) {
    const movingBones = new Set(animation.channels.map(c => c.target.node))
    assert.ok(movingBones.size > 35)
    const pelvis = animation.channels.find(c =>
      gltf.nodes[c.target.node].name === 'mixamorig:Hips' && c.target.path === 'translation')
    if (!pelvis) continue
    const positions = gltf.accessors[animation.samplers[pelvis.sampler].output]
    const view = gltf.bufferViews[positions.bufferView]
    const start = binaryStart + (positions.byteOffset || 0) + (view.byteOffset || 0)
    for (let sample = 0; sample < positions.count; sample++) {
      for (const offset of [0, 8]) {
        assert.ok(Math.abs(bytes.readFloatLE(start + sample * 12 + offset)) < .1,
          animation.name + ' 的骨盆应留在控制器附近')
      }
    }
  }
})
