import * as THREE from '../../vendor/three.module.js'

const paints = new Map()
function material(color, metalness = 0) {
  const key = color + ':' + metalness
  if (!paints.has(key)) paints.set(key, new THREE.MeshStandardMaterial({ color, metalness, roughness: metalness ? 0.35 : 0.78 }))
  return paints.get(key)
}
function mesh(parent, shape, color, x, y, z, metalness = 0) {
  const result = new THREE.Mesh(shape, material(color, metalness))
  result.position.set(x, y, z)
  result.castShadow = true
  result.receiveShadow = true
  parent.add(result)
  return result
}
const cube = new THREE.BoxGeometry(1, 1, 1)
const ball = new THREE.SphereGeometry(1, 16, 12)
function box(parent, color, x, y, z, w, h, d, metalness = 0) {
  const result = mesh(parent, cube, color, x, y, z, metalness)
  result.scale.set(w, h, d)
  return result
}
function oval(parent, color, x, y, z, w, h, d) {
  const result = mesh(parent, ball, color, x, y, z)
  result.scale.set(w, h, d)
  return result
}
function group(parent, x, y, z) {
  const result = new THREE.Group()
  result.position.set(x, y, z)
  parent.add(result)
  return result
}
function link(parent, color, x, y, z, upper, lower, length) {
  return mesh(parent, new THREE.CylinderGeometry(upper, lower, length, 12), color, x, y, z)
}
function shadow(parent, width, length) {
  const result = new THREE.Mesh(new THREE.CircleGeometry(1, 36), new THREE.MeshBasicMaterial({
    color: 0x263339, transparent: true, opacity: 0.17, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }))
  result.rotation.x = -Math.PI / 2
  result.scale.set(width, length, 1)
  result.position.y = 0.018
  parent.add(result)
  return result
}

export function createWalker(scene) {
  const root = group(scene, 0, 0, 0)
  const contact = shadow(root, 0.33, 0.25)
  const body = group(root, 0, 0, 0)
  const jacket = 0x49746c, collar = 0x243f3d, trousers = 0x334452, skin = 0xc79470
  oval(body, jacket, 0, 1.15, 0, 0.226, 0.33, 0.133)
  link(body, collar, 0, 1.42, 0, 0.106, 0.13, 0.07)
  link(body, skin, 0, 1.46, 0, 0.06, 0.065, 0.14)
  oval(body, skin, 0, 1.602, -0.006, 0.109, 0.147, 0.106)
  oval(body, 0x292e31, 0, 1.674, 0.013, 0.114, 0.092, 0.113)
  oval(body, 0x292e31, 0, 1.602, 0.079, 0.10, 0.085, 0.04)
  oval(body, skin, 0, 1.595, -0.109, 0.027, 0.03, 0.021)
  const arms = [], hips = [], knees = []
  for (const side of [-1, 1]) {
    const arm = group(body, side * 0.206, 1.374, 0)
    link(arm, jacket, 0, -0.154, 0, 0.082, 0.055, 0.29)
    const elbow = group(arm, 0, -0.282, 0)
    elbow.rotation.x = 0.22
    link(elbow, jacket, 0, -0.087, 0, 0.055, 0.042, 0.19)
    oval(elbow, skin, 0, -0.224, -0.006, 0.045, 0.073, 0.045)
    const hip = group(body, side * 0.095, 0.88, 0)
    link(hip, trousers, 0, -0.17, 0, 0.108, 0.077, 0.39)
    const knee = group(hip, 0, -0.365, 0)
    link(knee, trousers, 0, -0.20, 0, 0.075, 0.056, 0.403)
    oval(knee, 0xe0ddd1, 0, -0.444, -0.047, 0.079, 0.068, 0.135)
    arms.push(arm)
    hips.push(hip)
    knees.push(knee)
    box(body, collar, side * 0.114, 1.238, 0.120, 0.035, 0.36, 0.042)
  }
  oval(body, 0xbf8252, 0, 1.159, 0.15, 0.153, 0.198, 0.079)
  box(body, 0x8f5e42, 0, 1.105, 0.220, 0.187, 0.082, 0.028)
  function animate(phase, moving, jump) {
    body.position.y = jump + Math.abs(Math.sin(phase)) * 0.028 * moving
    contact.material.opacity = 0.17 / (1 + jump)
    for (let i = 0; i < 2; i++) {
      const swing = Math.sin(phase + i * Math.PI)
      hips[i].rotation.x = swing * moving * 0.62
      knees[i].rotation.x = -Math.max(0, -swing) * moving * 0.78
      arms[i].rotation.x = -swing * moving * 0.50 + 0.05
    }
  }
  return { root, animate }
}

// 沿车辆纵向连接宽度、高度不同的截面，以连续面构成车头、车门、车尾。
function loft(parent, sections, color, metalness) {
  const positions = []
  const faces = []
  for (const [z, lower, upper, bottom, top] of sections) {
    positions.push(-lower, bottom, z, lower, bottom, z, upper, top, z, -upper, top, z)
  }
  for (let s = 1; s < sections.length; s++) {
    for (let a = 0; a < 4; a++) {
      const i = (s-1)*4+a, j = (s-1)*4+(a+1)%4
      faces.push(i,j,j+4, i,j+4,i+4)
    }
  }
  const end = (sections.length - 1) * 4
  faces.push(0,3,2, 0,2,1, end,end+1,end+2, end,end+2,end+3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(faces)
  const flat = geometry.toNonIndexed()
  flat.computeVertexNormals()
  geometry.dispose()
  return mesh(parent, flat, color, 0, 0, 0, metalness)
}

export function createCar(scene) {
  const root = group(scene, 0, 0, 0)
  shadow(root, 1.05, 2.23)
  const enamel = 0xd69a4b, lower = 0x38434b, glazing = 0x314c59, trim = 0xbecac8
  loft(root, [[-2.16,.78,.83,.30,.65],[-1.79,.91,.93,.27,.83],[-.58,.95,.90,.26,.89],
              [.96,.94,.90,.26,.91],[1.86,.89,.89,.28,.81],[2.12,.80,.84,.32,.73]], enamel, .43)
  loft(root, [[-.98,.875,.82,.83,.86],[-.34,.87,.69,.86,1.46],[.49,.87,.69,.86,1.47],
              [1.25,.86,.79,.86,.92]], glazing, .36)
  loft(root, [[-.36,.68,.65,1.444,1.487],[.48,.69,.66,1.455,1.50],[.55,.69,.68,1.43,1.46]], enamel, .42)
  for (const side of [-1,1]) {
    box(root, lower, side*.93,.36,.03,.045,.09,2.82)
    box(root, trim, side*.92,.869,.04,.027,.027,2.44)
    const pillar = box(root, lower, side*.78,1.16,.16,.045,.62,.105)
    pillar.rotation.z = side*.30
    box(root, enamel, side*.98,1.02,-.58,.21,.11,.18,.4)
    for (const z of [-.24,.77]) box(root, trim, side*.925,.786,z,.026,.036,.16)
    for (const z of [-1.37,1.39]) {
      const wheel = mesh(root, new THREE.CylinderGeometry(.347,.347,.191,24), 0x242b30, side*.884,.35,z)
      wheel.rotation.z = Math.PI/2
      const hub = mesh(root, new THREE.CylinderGeometry(.205,.205,.199,12), 0x93a2a5, side*.894,.35,z,.6)
      hub.rotation.z = Math.PI/2
      for (let n=0;n<5;n++) {
        const spoke=box(root, lower, side*1.000,.35+.10*Math.cos(n*2*Math.PI/5),z+.10*Math.sin(n*2*Math.PI/5),.009,.111,.044)
        spoke.rotation.x=n*2*Math.PI/5
      }
    }
    box(root, 0xffe6b1, side*.652,.653,-2.144,.322,.107,.043)
    box(root, 0xa12e2c, side*.653,.696,2.113,.331,.094,.041)
  }
  box(root, lower, 0,.418,-2.168,1.014,.14,.031)
  box(root, lower, 0,.38,2.122,1.48,.09,.042)
  box(root, 0x407197, 0,.555,2.136,.38,.105,.014)
  return root
}
