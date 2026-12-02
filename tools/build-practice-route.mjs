import { readFile, writeFile } from 'node:fs/promises'
import * as THREE from '../public/vendor/three.module.js'
import { createCollisionMap } from '../public/src/player/collision.js'
import { createController } from '../public/src/player/controller.js'
import { dist, targetFor } from '../public/src/ui/atlas.js'

const dataFolder = new URL('../public/data/', import.meta.url)
const world = JSON.parse(await readFile(new URL('world.json', dataFolder), 'utf8'))
const game = createController({ scene:new THREE.Scene(), camera:new THREE.PerspectiveCamera(), canvas:new EventTarget(), world })
const start = game.getState()
game.dispose()
const goal = targetFor(world.landmarks.find(l => l.type === 'shanghai'), world.roads.filter(r => r.name && !['steps','path','footway','cycleway','pedestrian'].includes(r.type)))
const collision = createCollisionMap(world)
const vertices = new Map()
const vertex = p => {
  const key = p.map(v => v.toFixed(2)).join(',')
  if (!vertices.has(key)) vertices.set(key, {p, links:[]})
  return vertices.get(key)
}
function free(p) {
  if (collision.blocked(...p,0.40)) return false
  const dx = p[0]-start.carX, dz = p[1]-start.carZ
  return Math.abs(dx*Math.cos(start.carHeading)+dz*Math.sin(start.carHeading))>1.42 ||
    Math.abs(dx*Math.sin(start.carHeading)-dz*Math.cos(start.carHeading))>2.58
}
function join(a,b,name='',penalty=1) {
  const length = dist(a.p,b.p)
  if (length < 0.05) return
  const count = Math.ceil(length/.45)
  for (let i=0; i<=count; i++) {
    const t = i/count
    if (!free([a.p[0]+(b.p[0]-a.p[0])*t, a.p[1]+(b.p[1]-a.p[1])*t])) return
  }
  a.links.push({node:b, name, cost:length*penalty})
  b.links.push({node:a, name, cost:length*penalty})
}
for (const road of world.roads) {
  if (road.bridge || ['motorway','trunk','motorway_link','trunk_link'].includes(road.type)) continue
  for (let i=1; i<road.points.length; i++) {
    const a = road.points[i-1], b = road.points[i]
    const count = Math.ceil(dist(a,b)/5)
    let previous = vertex(a)
    for (let j=1; j<=count; j++) {
      const t = j/count
      const next = vertex([a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t])
      // 倾向选择图上标明的人行段，并避免为抄近路横越建筑或水面。
      const penalty = ['footway','pedestrian','living_street'].includes(road.type) ? 1 : 1.15
      join(previous,next,road.name,penalty)
      previous = next
    }
  }
}
const origin = vertex([start.x,start.z])
const destination = vertex(goal.point)
for (const node of vertices.values()) {
  if (dist(origin.p,node.p) < 12) join(origin,node)
  if (dist(destination.p,node.p) < 8) join(destination,node)
}

// 使用到目的地的直线距离作为最小剩余路程；只沿地图上实际连通的路段扩展。
const open = new Set([origin])
origin.cost = 0
origin.estimate = dist(origin.p,destination.p)
while (open.size) {
  let current
  for (const candidate of open) {
    if (!current || candidate.estimate < current.estimate) current = candidate
  }
  if (current === destination) break
  open.delete(current)
  for (const edge of current.links) {
    const cost = current.cost + edge.cost
    if (cost >= (edge.node.cost ?? Infinity)) continue
    Object.assign(edge.node, { cost, estimate:cost+dist(edge.node.p,destination.p), previous:current, via:edge.name })
    open.add(edge.node)
  }
}
if (!destination.previous) throw new Error('没有找到沿已知道路可抵达的路线。')
const path = []
for (let n=destination; n; n=n.previous) path.push(n)
path.reverse()
const points = [], streets = []
for (const node of path) {
  const p = node.p
  if (node.via && streets.at(-1) !== node.via) streets.push(node.via)
  // 只合并同一直线上的取样点，路口和拐角继续保留。
  if (points.length>1) {
    const [a,b] = points.slice(-2)
    const cross = (b[0]-a[0])*(p[1]-b[1])-(b[1]-a[1])*(p[0]-b[0])
    if (Math.abs(cross)<0.001 && dist(a,p)>dist(a,b)) points.pop()
  }
  points.push(p)
}
const distance = points.reduce((sum,p,i) => sum+(i?dist(p,points[i-1]):0),0)
const route = {points:points.map(p=>p.map(v=>Number(v.toFixed(3)))),streets,distance:Math.round(distance)}
await writeFile(new URL('pearl-shanghai-route.json',dataFolder),JSON.stringify(route)+'\n')
console.log(route.streets.join(' → '), route.distance+' 米', route.points.length+' 个转折点',JSON.stringify(goal.point))
