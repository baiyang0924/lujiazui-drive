import * as THREE from '../../vendor/three.module.js'
import {GLTFLoader} from '../../vendor/model-loaders/GLTFLoader.js'
import {preloadWalker as loadWalker} from './walker.js'
export {createWalker} from './walker.js'

const base = new URL('../../data/player/', import.meta.url)
let vehicleAsset

function loadVehicle() {
  if (!vehicleAsset) {
    vehicleAsset = Promise.all([
      new GLTFLoader().loadAsync(new URL('car-458.glb', base).href),
      new THREE.TextureLoader().loadAsync(new URL('car-shadow.png', base).href),
    ]).catch(error => {
      vehicleAsset = undefined
      throw error
    })
  }
  return vehicleAsset
}

export function preloadWalker() {
  // 进入街区时并行下载。第一次召车时可复用加载中的资源。
  void loadVehicle().catch(() => {})
  return loadWalker()
}

export function createCar(scene) {
  const root = new THREE.Group()
  root.name = '可驾驶车辆 · 458 Italia'
  scene.add(root)

  const wheels = []
  const wheelAxis = new THREE.Vector3(0, 1, 0)
  const steeringRotation = new THREE.Quaternion()
  let steeringWheel, wheelRest, brakeLight, contact
  let disposed = false, roll = 0, steer = 0, braking = false

  function pose(distance, turnAngle, brake, dt) {
    // 轮胎半径取自模型。绕轮轴滚动，再绕垂直主销转向。
    roll = (roll - distance / .358) % (2 * Math.PI)
    steer += (turnAngle - steer) * (1 - Math.exp(-16 * dt))
    braking = brake
    for (const wheel of wheels) {
      wheel.mesh.rotation.x = wheel.rest + roll
      if (wheel.front) wheel.pivot.rotation.y = -steer
    }
    if (steeringWheel) {
      steeringRotation.setFromAxisAngle(wheelAxis, steer * 1.86)
      steeringWheel.quaternion.copy(wheelRest).multiply(steeringRotation)
    }
    if (brakeLight) brakeLight.emissiveIntensity = braking ? 2.7 : .27
  }

  const ready = typeof document === 'undefined' ? Promise.resolve() : loadVehicle().then(([gltf, shadow]) => {
    if (disposed) return
    const model = gltf.scene.clone(true)
    model.traverse(part => {
      if (!part.isMesh) return
      part.castShadow = part.name !== 'glass'
      part.receiveShadow = true
      if (part.name === 'glass') part.material.depthWrite = false
    })
    steeringWheel = model.getObjectByName('steering_wheel')
    wheelRest = steeringWheel.quaternion.clone()
    const lamps = model.getObjectByName('brakes')
    brakeLight = lamps.material.clone()
    brakeLight.emissive.setHex(0xe92417)
    lamps.material = brakeLight

    for (const id of ['fl', 'fr', 'rl', 'rr']) {
      const mesh = model.getObjectByName('wheel_' + id)
      const pivot = new THREE.Group()
      pivot.name = '转向节 ' + id
      pivot.position.copy(mesh.position)
      mesh.parent.add(pivot)
      mesh.position.set(0, 0, 0)
      pivot.add(mesh)
      wheels.push({mesh, pivot, front: id.startsWith('f'), rest: mesh.rotation.x})
    }

    shadow.colorSpace = THREE.SRGBColorSpace
    contact = new THREE.Mesh(new THREE.PlaneGeometry(2.62, 5.2), new THREE.MeshBasicMaterial({
      map: shadow, blending: THREE.MultiplyBlending, transparent: true, premultipliedAlpha: true,
      toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    }))
    contact.rotation.x = -Math.PI / 2
    contact.position.y = .008
    root.add(model, contact)
    pose(0, steer, braking, 0)
  })
  ready.catch(error => console.error('车辆模型载入失败', error))

  function dispose() {
    disposed = true
    root.removeFromParent()
    brakeLight?.dispose()
    contact?.geometry.dispose()
    contact?.material.dispose()
  }
  return {root, pose, ready, dispose, get steeringAngle() { return steer * 1.86 }}
}
