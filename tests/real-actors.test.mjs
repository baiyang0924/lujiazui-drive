import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const directory = new URL('../public/data/player/', import.meta.url)

async function readGlb(name) {
  const file = await readFile(new URL(name, directory))
  assert.equal(file.toString('ascii', 0, 4), 'glTF')
  assert.equal(file.readUInt32LE(8), file.length)
  const jsonEnd = 20 + file.readUInt32LE(12)
  const doc = JSON.parse(file.toString('utf8', 20, jsonEnd))
  assert.equal(doc.buffers.length, 1)
  assert.equal(doc.buffers[0].uri, undefined)
  return {doc, binary: file.subarray(jsonEnd + 8)}
}

function triangles(doc) {
  return doc.meshes.flatMap(m => m.primitives).reduce((sum, p) => sum + doc.accessors[p.indices].count / 3, 0)
}

function jpegDimensions(bytes) {
  assert.equal(bytes.readUInt16BE(), 0xffd8)
  let offset = 2
  while (offset < bytes.length) {
    const marker = bytes.readUInt16BE(offset)
    if (marker === 0xffc0 || marker === 0xffc2) {
      return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)]
    }
    offset += 2 + bytes.readUInt16BE(offset + 2)
  }
  assert.fail('JPEG 没有尺寸信息')
}

test('Nathan 走路、跑步、跳跃、转动方向盘全部使用同一具扫描人物骨骼和内嵌原生材质', async () => {
  const {doc, binary} = await readGlb('walker-scan.glb')
  assert.equal(triangles(doc), 21506)
  assert.equal(doc.skins[0].joints.length, 88)
  const material = doc.materials[0]
  const pbr = material.pbrMetallicRoughness
  for (const [slot, size] of [[pbr.baseColorTexture, 4096], [material.normalTexture, 4096], [pbr.metallicRoughnessTexture, 2048]]) {
    const image = doc.images[doc.textures[slot.index].source]
    assert.equal(image.mimeType, 'image/jpeg')
    const view = doc.bufferViews[image.bufferView]
    assert.deepEqual(jpegDimensions(binary.subarray(view.byteOffset, view.byteOffset + view.byteLength)), [size, size])
  }
  assert.deepEqual(doc.animations.map(clip => clip.name).sort(), ['Drive', 'Idle', 'Jump', 'Run', 'Walk'])
  for (const clip of doc.animations) {
    assert.ok(new Set(clip.channels.map(channel => channel.target.node)).size >= 50)
  }
  const walk = doc.animations.find(clip => clip.name === 'Walk')
  assert.ok(walk.samplers.every(sampler => Math.abs(doc.accessors[sampler.input].max[0] - 67 / 30) < .00001))
  const root = walk.channels.find(({target}) => doc.nodes[target.node].name === 'root' && target.path === 'translation')
  const translation = doc.accessors[walk.samplers[root.sampler].output]
  const start = doc.bufferViews[translation.bufferView].byteOffset + (translation.byteOffset || 0)
  for (let i = 0; i < translation.count * 3; i++) assert.ok(Math.abs(binary.readFloatLE(start + i * 4)) < 0.001)
  const drive = doc.animations.find(clip => clip.name === 'Drive')
  for (const key of ['upperarm_l','upperarm_r','lowerarm_l','lowerarm_r']) {
    const channel = drive.channels.find(({target}) => doc.nodes[target.node].name === key && target.path === 'rotation')
    assert.ok(doc.accessors[drive.samplers[channel.sampler].output].count > 3)
  }
})

test('458 的车体、透明座舱、四个车轮和转向轴可独立驱动，普通 WebGL 可直接读取', async () => {
  const {doc} = await readGlb('car-458.glb')
  assert.equal(triangles(doc), 358788)
  assert.equal(doc.meshes.length, 51)
  assert.ok(!doc.extensionsRequired?.includes('KHR_draco_mesh_compression'))
  const nodes = new Map(doc.nodes.map(node => [node.name, node]))
  const body = doc.meshes[nodes.get('body').mesh].primitives[0]
  assert.equal(doc.materials[body.material].extensions.KHR_materials_clearcoat.clearcoatFactor, 1)
  const glass = doc.meshes[nodes.get('glass').mesh].primitives[0]
  assert.equal(doc.materials[glass.material].alphaMode, 'BLEND')
  assert.ok(doc.materials[glass.material].pbrMetallicRoughness.baseColorFactor[3] < .4)
  for (const name of ['wheel_fl','wheel_fr','wheel_rl','wheel_rr']) {
    assert.ok(nodes.get(name).children.length >= 4)
    assert.ok(Math.abs(nodes.get(name).translation[1] - .358) < .01)
  }
  assert.ok(Math.abs(nodes.get('wheel_rl').translation[2] - nodes.get('wheel_fl').translation[2] - 2.65) < .01)
  assert.ok(nodes.get('steering_wheel').children.length > 4)
  assert.ok(Number.isInteger(nodes.get('brakes').mesh))
})
