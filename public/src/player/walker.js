import * as THREE from '../../vendor/three.module.js'
import { GLTFLoader } from '../../vendor/model-loaders/GLTFLoader.js'
import { clone } from '../../vendor/model-loaders/SkeletonUtils.js'

const source = new URL('../../data/player/walker.glb', import.meta.url).href
let asset

export function preloadWalker() {
  if (!asset) {
    asset = new GLTFLoader().loadAsync(source).catch(error => {
      asset = undefined
      throw error
    })
  }
  return asset
}

export function createWalker(scene) {
  const root = new THREE.Group()
  root.name = '街头行人'
  scene.add(root)
  const contact = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({
    color: 0x263339, transparent: true, opacity: 0.14, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  }))
  contact.rotation.x = -Math.PI / 2
  contact.scale.set(.32, .24, 1)
  contact.position.y = .018
  root.add(contact)

  let character, mixer, actions, disposed = false
  let idleTime = 0, walkWeight = 0, runWeight = 0
  function animate(phase, moving, height, dt = 0, verticalSpeed = 0) {
    contact.material.opacity = .14 / (1 + height * 3)
    if (!character) return
    character.position.y = height
    if (!root.visible) return

    const airborne = height > .002
    const run = moving > 1.35
    const blend = 1 - Math.exp(-17 * dt)
    walkWeight += ((moving > .03 && !run ? 1 : 0) - walkWeight) * blend
    runWeight += ((run ? 1 : 0) - runWeight) * blend
    idleTime += dt
    actions.Idle.time = idleTime % actions.Idle.getClip().duration
    // The controller accumulates 3.05 radians of stride per metre actually travelled.
    const distance = phase / 3.05
    actions.Walk.time = (distance * 1.37 / 2.5) % actions.Walk.getClip().duration
    actions.Run.time = (distance * 1.48 / 6) % actions.Run.getClip().duration
    actions.Jump.time = THREE.MathUtils.clamp((5 - verticalSpeed) / 10, 0, .999)
    const jumpWeight = airborne ? Math.min(1, height * 12) : 0
    const groundWeight = 1 - jumpWeight
    actions.Idle.weight = groundWeight * Math.max(0, 1 - walkWeight - runWeight)
    actions.Walk.weight = groundWeight * walkWeight
    actions.Run.weight = groundWeight * runWeight
    actions.Jump.weight = jumpWeight
    mixer.update(0)
  }
  const ready = typeof document === 'undefined' ? Promise.resolve() : preloadWalker().then(gltf => {
    if (disposed) return
    character = clone(gltf.scene)
    // glTF faces +Z. The controller uses -Z as the forward direction.
    character.rotation.y = Math.PI
    character.traverse(part => {
      if (!part.isSkinnedMesh) return
      part.castShadow = true
      part.receiveShadow = true
      if (part.name === 'Hair') {
        part.material.alphaTest = .3
        part.material.depthWrite = true
      }
    })
    root.add(character)
    mixer = new THREE.AnimationMixer(character)
    actions = Object.fromEntries(gltf.animations.map(clip => {
      const action = mixer.clipAction(clip)
      action.play()
      action.weight = clip.name === 'Idle' ? 1 : 0
      return [clip.name, action]
    }))
    mixer.update(0)
  })
  ready.catch(error => console.error('街头人物模型载入失败', error))
  function dispose() {
    disposed = true
    if (character) {
      mixer.stopAllAction()
      mixer.uncacheRoot(character)
      const skeletons = new Set()
      character.traverse(part => { if (part.isSkinnedMesh) skeletons.add(part.skeleton) })
      for (const skeleton of skeletons) skeleton.dispose()
    }
    contact.geometry.dispose()
    contact.material.dispose()
    root.removeFromParent()
  }
  return { root, ready, animate, dispose }
}
