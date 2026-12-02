import * as THREE from '../../vendor/three.module.js'
import { GeometryBatch, polygon } from './geometry.js'

const north = { x: -516.19, z: -157.57, radius: 24.75, top: 51, drum: 16.9, baseRadius: 25.70 }
const south = { x: -589.82, z: -58.06, radius: 19.8, top: 45.9, drum: 11.7, baseRadius: 21.11 }
const cladding = '#e9e4d9'
const paleTrim = '#eeeade'

function arc(center, a, b, radius, pieces) {
  const start = Math.atan2(a[1] - center.z, a[0] - center.x)
  let end = Math.atan2(b[1] - center.z, b[0] - center.x)
  if (end > start) end -= 2 * Math.PI
  return Array.from({ length: pieces - 1 }, (_, i) => {
    const angle = start + (end - start) * (i + 1) / pieces
    return [center.x + radius * Math.cos(angle), center.z + radius * Math.sin(angle)]
  })
}

function pathSampler(path) {
  const edges = [], lengths = [0]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b[0] - a[0], dz = b[1] - a[1]
    const length = Math.hypot(dx, dz)
    edges.push({ a, dx, dz, length })
    lengths.push(lengths[i - 1] + length)
  }
  const total = lengths.at(-1)
  return (fraction, offset = 0) => {
    const d = fraction * total
    let i = 0
    while (i < edges.length - 1 && lengths[i + 1] < d) i++
    const { a, dx, dz, length } = edges[i], s = (d - lengths[i]) / length
    return [a[0] + dx * s + dz / length * offset, a[1] + dz * s - dx / length * offset]
  }
}

function panel(batch, a, b, bottom, top, u0 = 0, u1 = 1, color = '#ffffff') {
  const points = [[a[0], bottom, a[1]], [b[0], bottom, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]]
  for (const i of [0, 1, 2, 0, 2, 3]) {
    batch.vertex(points[i], color, i === 0 || i === 3 ? u0 : u1, i < 2 ? 0 : 1)
  }
}

function band(batch, path, bottom, top, width, color) {
  for (let i = 1; i < path.length; i++) {
    const locate = pathSampler([path[i - 1], path[i]])
    const innerA = locate(0), innerB = locate(1), outerA = locate(0, width), outerB = locate(1, width)
    panel(batch, outerA, outerB, bottom, top, 0, 1, color)
    batch.quad([innerA[0], top, innerA[1]], [innerB[0], top, innerB[1]],
      [outerB[0], top, outerB[1]], [outerA[0], top, outerA[1]], color)
  }
}

function surfaceTexture(file, repeatX = false) {
  if (typeof document === 'undefined') return null
  const map = new THREE.TextureLoader().load(new URL('../../data/convention/' + file + '.webp', import.meta.url).href)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  map.anisotropy = 8
  return map
}

function photographicSurface(map, specular = false) {
  // Preserve the photographed glass and stone within shaded recesses.
  return new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, roughness: specular ? .24 : .84, metalness: specular ? .12 : .01,
    emissive: specular ? 0x777777 : 0x636363, emissiveMap: map, emissiveIntensity: .54,
  })
}

function addGlobe(group, end, name, glazing, stone) {
  const { x, z, radius, drum, top, baseRadius } = end
  const centerY = top - radius, lat = Math.acos((drum - centerY) / radius)
  const glass = photographicSurface(surfaceTexture(name + '-globe'), true)
  const shell = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 60, 0, Math.PI * 2, 0, lat), glass)
  // SphereGeometry spans the full 0..1 UV domain even for a truncated sphere.
  // Restore true latitudes so the photographed continents and pane lines retain their shape.
  const uv = shell.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (1 - uv.getY(i)) * lat / Math.PI)
  shell.name = name === 'north' ? '会议中心北侧玻璃地球' : '会议中心南侧玻璃地球'
  shell.position.set(x, centerY, z)
  shell.castShadow = true
  group.add(shell)
  const ring = Array.from({ length: 81 }, (_, i) => {
    const a = 2 * Math.PI * i / 80
    return [x + baseRadius * Math.cos(a), z + baseRadius * Math.sin(a)]
  })
  for (let i = 1; i < ring.length; i++) {
    panel(stone, ring[i - 1], ring[i], .11, 3.5, 0, 1, cladding)
    for (let level = 0; level < 3; level++) {
      const y0 = 3.5 + (drum - 3.5) * level / 3, y1 = 3.5 + (drum - 3.5) * (level + 1) / 3
      panel(glazing, ring[i - 1], ring[i], y0, y1, (i - 1) * .46, i * .46)
    }
  }
  for (let i = 0; i < 4; i++) {
    const h = 3.5 + (drum - 3.5) * i / 3
    band(stone, ring, h - .26, h + .12, .77, paleTrim)
  }
}

function addCanopy(group, path) {
  const at = pathSampler(path), panes = new GeometryBatch(), frames = new GeometryBatch()
  const count = 28
  function edge(t) {
    const a = at(.08 + t * .82, .3), b = at(.08 + t * .82, 4.8)
    return [[a[0], 6.2, a[1]], [b[0], 5.25, b[1]]]
  }
  for (let i = 0; i < count; i++) {
    const [a, b] = edge(i / count), [c, d] = edge((i + 1) / count)
    panes.quad(a, c, d, b, '#c4d6d4')
    const [e, f] = edge((i + .045) / count)
    frames.quad(a, e, f, b, '#b4c0bd')
  }
  panes.finish(group, new THREE.MeshStandardMaterial({ color: 0xa8c8c3, roughness: .23,
    transparent: true, opacity: .68, side: THREE.DoubleSide }), '临街入口玻璃雨篷')
  frames.finish(group, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), '雨篷金属肋')
}

export function addConvention(scene, world) {
  const source = world.buildings.find(b => b.id === 'w40778072')
  if (!source) return
  const p = source.footprint
  const group = new THREE.Group()
  group.name = '上海国际会议中心'
  scene.add(group)
  const stone = new GeometryBatch(), arches = new GeometryBatch(), windows = new GeometryBatch()
  const endWall = new GeometryBatch(), signing = new GeometryBatch()
  const front = p.slice(3, 8), back = [p[29], p[30]], endWallPath = p.slice(26, 30)
  const northInset = [p[9], ...arc(north, p[9], p[25], north.baseRadius - .2, 20), p[25]]
  const southInset = [p[30], ...arc(south, p[30], p[3], south.baseRadius - .15, 16), p[3]]
  const main = [...p.slice(3, 9), ...northInset, ...p.slice(26, 30), ...southInset.slice(0, -1)]
  polygon(stone, main, [], 39.7, '#d7d6d0')
  for (const path of [p.slice(7, 10), northInset, p.slice(25, 27), southInset]) {
    for (let i = 1; i < path.length; i++) panel(stone, path[i - 1], path[i], .11, 39.7, 0, 1, cladding)
  }
  // The river elevation has ten bays. The long street elevation repeats the same
  // carved arch-and-pier detail above a glazed entrance canopy, visible from the tower.
  const rear = pathSampler(back)
  const recess = [[0, .2], [.08, .34], [.20, -.18], [.79, -.18], [.93, .34], [1, .2]]
  for (const [line, count, low] of [[front, 10, 1.6], [[rear(.061), rear(.974)], 13, 5.9]]) {
    const at = pathSampler(line)
    for (let bay = 0; bay < count; bay++) {
      for (let i = 1; i < recess.length; i++) {
        const [t, offset] = recess[i - 1], [u, nextOffset] = recess[i]
        panel(arches, at((bay + t) / count, offset), at((bay + u) / count, nextOffset), low, 39.7, t, u)
      }
    }
  }
  panel(signing, rear(0), rear(.061), .11, 39.7, 1, 0)
  panel(windows, rear(.061), rear(.974), .11, 5.9, 0, 33)
  panel(stone, rear(.974), rear(1), .11, 39.7, 0, 1, cladding)
  for (let i = 1; i < front.length; i++) panel(stone, front[i - 1], front[i], .11, 1.6, 0, 1, cladding)
  const northEnd = pathSampler(endWallPath)
  for (let i = 0; i < 28; i++) panel(endWall, northEnd(i / 28), northEnd((i + 1) / 28), .11, 39.7, i / 28, (i + 1) / 28)
  band(stone, [...main, main[0]], 39.6, 40.05, .29, paleTrim)
  band(stone, front, 37.82, 38.10, .44, '#dcd6ca')
  addGlobe(group, north, 'north', windows, stone)
  addGlobe(group, south, 'south', windows, stone)
  addCanopy(group, back)
  stone.finish(group, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82,
    side: THREE.DoubleSide }), '乳白外墙、主屋面与双球底座悬挑')
  for (const [batch, file, title, repeat] of [
    [arches, 'arch-bay', '沿江拱窗与石柱', false], [windows, 'drum-window', '双球底座窗带', true],
    [endWall, 'street-end', '北端酒店窗墙', false], [signing, 'street-sign', '临街竖式中心铭牌', false],
  ]) {
    const mesh = batch.finish(group, photographicSurface(surfaceTexture(file, repeat)), title)
    mesh.castShadow = true
  }
  return group
}
