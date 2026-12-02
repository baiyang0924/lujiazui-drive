import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as THREE from '../public/vendor/three.module.js'
import { createController } from '../public/src/player/controller.js'
import { createCollisionMap } from '../public/src/player/collision.js'
import { dist, routePointReached, targetFor } from '../public/src/ui/atlas.js'

const data = new URL('../public/data/',import.meta.url)
const world = JSON.parse(await readFile(new URL('world.json',data),'utf8'))
Object.assign(world,JSON.parse(await readFile(new URL('street-details.json',data),'utf8')))
const guide = JSON.parse(await readFile(new URL('pearl-shanghai-route.json',data),'utf8'))

test('从东方明珠出生点沿道路实走示范路线，绕开建筑与水面后抵达上海中心', () => {
  const c = createController({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),canvas:new EventTarget(),world})
  const collision = createCollisionMap(world)
  const start = c.getState()
  assert.ok(dist([start.x,start.z],guide.points[0])<0.02)
  for (const street of guide.streets) assert.ok(world.roads.some(r=>r.name===street))
  const landmark = world.landmarks.find(l=>l.type==='shanghai')
  const goal = targetFor(landmark,world.roads.filter(r=>r.name && !['footway','pedestrian','cycleway','steps','path'].includes(r.type)))
  assert.equal(goal.road.name,'花园石桥路')
  assert.ok(dist(goal.point,guide.points.at(-1))<0.02)
  c.setActive(true)
  c.setKey('KeyW',true)
  c.setKey('ShiftLeft',true)
  let meters = 0, previous=[start.x,start.z]
  for (const target of guide.points.slice(1)) {
    let remaining=dist(previous,target)
    let budget = Math.ceil((remaining+2)/6*60)
    while (remaining>0.08 && budget-->0) {
      const state = c.getState()
      const desired = Math.atan2(target[0]-state.x,state.z-target[1])
      const turn = Math.atan2(Math.sin(desired-state.heading),Math.cos(desired-state.heading))
      c.look(turn/.0043,0)
      c.update(Math.min(1/60,remaining/6))
      const {x,z} = c.getState()
      assert.equal(collision.blocked(x,z),false)
      const current=[x,z]
      meters += dist(previous,current)
      previous = current
      remaining = dist(current,target)
    }
    assert.ok(remaining <= 0.08,'未能走到 '+JSON.stringify(target))
  }
  assert.ok(routePointReached(previous,goal.point))
  assert.ok(Math.abs(guide.distance-meters)<2)
  c.dispose()
})
