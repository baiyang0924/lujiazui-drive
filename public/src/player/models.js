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

function box(parent, color, x, y, z, w, h, d, metalness = 0) {
  const result = mesh(parent, cube, color, x, y, z, metalness)
  result.scale.set(w, h, d)
  return result
}
function group(parent, x, y, z) {
  const result = new THREE.Group()
  result.position.set(x, y, z)
  parent.add(result)
  return result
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

export { createWalker, preloadWalker } from './walker.js'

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
