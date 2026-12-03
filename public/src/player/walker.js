import * as THREE from '../../vendor/three.module.js'
import { GLTFLoader } from '../../vendor/model-loaders/GLTFLoader.js'
import { clone } from '../../vendor/model-loaders/SkeletonUtils.js'

const source = new URL('../../data/player/walker-scan.glb', import.meta.url).href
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
  function animate(phase, moving, height, dt = 0, verticalSpeed = 0, seated = false, steering = 0) {
    contact.material.opacity = .14 / (1 + height * 3)
    if (!character) return
    character.position.y = height
    contact.visible = !seated
    actions.Drive.weight = seated ? 1 : 0
    if (seated) {
      actions.Drive.time = THREE.MathUtils.clamp(.5 + steering / 2.28, .001, .999)
      actions.Idle.weight = actions.Walk.weight = actions.Run.weight = actions.Jump.weight = 0
      mixer.update(0)
      return
    }
    if (!root.visible) return

    const airborne = height > .002
    const run = moving > 1.35
    const blend = 1 - Math.exp(-17 * dt)
    walkWeight += ((moving > .03 && !run ? 1 : 0) - walkWeight) * blend
    runWeight += ((run ? 1 : 0) - runWeight) * blend
    idleTime += dt
    actions.Idle.time = idleTime % actions.Idle.getClip().duration
    // 碰撞后实际行进 1 米对应控制器中的 3.05 弧度步相位。
    const distance = phase / 3.05
    // 原始扫描动作第 2 到 69 帧的水平推进量是 2.866 米。
    actions.Walk.time = (distance * (67 / 30) / 2.866) % actions.Walk.getClip().duration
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
    // 扫描人物朝 +Z，控制器和车头以 -Z 为行进方向。
    character.rotation.y = Math.PI
    character.traverse(part => {
      if (!part.isSkinnedMesh) return
      part.castShadow = true
      part.receiveShadow = true
      for (const map of [part.material.map,part.material.normalMap,part.material.roughnessMap]) {
        if(map) map.anisotropy=8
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
