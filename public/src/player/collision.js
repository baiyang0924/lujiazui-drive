const CELL = 72
const DEFAULT_BOUNDS = { minX: -952, maxX: 952, minZ: -829, maxZ: 829 }
const WALK_ONLY = new Set(['footway', 'pedestrian', 'path', 'steps', 'cycleway', 'bridleway'])

function distanceToSegmentSquared(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
  return (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2
}

export function insideRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

function nearEdge(x, z, ring, radius) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (distanceToSegmentSquared(x, z, ring[j], ring[i]) <= radius * radius) return true
  }
  return false
}

export function createCollisionMap(world, {openEdges=false}={}) {
  const bounds = world.meta?.bounds ?? DEFAULT_BOUNDS
  const cells = new Map()
  const cityBridges=world.meta?.cityTile?(world.roads||[]).filter(r=>r.bridge):[];
  function overWaterCrossing(x,z,floor,radius){
    if(world.travelFloors?.onBridge(x,z,floor,radius))return true;
    if(Math.abs(floor)>.35)return false;
    return cityBridges.some(r=>r.points.some((p,i)=>i>0&&distanceToSegmentSquared(x,z,r.points[i-1],p)<(r.width*.5)**2));
  }
  const key = (ix, iz) => ix + ',' + iz
  function insert(outer, holes = [], height = Infinity, id, water=false) {
    if (!outer || outer.length < 3) return
    const box = { x1: Infinity, x2: -Infinity, z1: Infinity, z2: -Infinity }
    for (const [x, z] of outer) {
      box.x1 = Math.min(box.x1, x)
      box.x2 = Math.max(box.x2, x)
      box.z1 = Math.min(box.z1, z)
      box.z2 = Math.max(box.z2, z)
    }
    const obstacle = { outer, holes, height, box, id, water }
    // 把边界向外扩两米，人物或车轮贴近相邻网格的墙面时仍能查到它。
    const x1 = Math.floor((Math.max(box.x1, bounds.minX) - 2) / CELL)
    const x2 = Math.floor((Math.min(box.x2, bounds.maxX) + 2) / CELL)
    const z1 = Math.floor((Math.max(box.z1, bounds.minZ) - 2) / CELL)
    const z2 = Math.floor((Math.min(box.z2, bounds.maxZ) + 2) / CELL)
    for (let ix = x1; ix <= x2; ix++) {
      for (let iz = z1; iz <= z2; iz++) {
        const id = key(ix, iz)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(obstacle)
      }
    }
  }
  for (const building of [...(world.buildings ?? []), ...(world.landmarks ?? []), ...(world.landmarkObstacles ?? [])]) {
    if(world.openRoofs?.has(building.id))continue;
    insert(building.footprint, building.holes ?? [], building.height,building.id)
  }
  for (const water of world.water ?? []) {
    for (const outer of water.polygons ?? []) insert(outer, water.holes??[], 0.25, water.id, true)
  }
  function blocked(x, z, radius = 0.35, elevation = 0, travelFloor = 0) {
    if (!openEdges && (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius)) return true
    if (world.gradeRoads?.isInterior(x,z,travelFloor)) return false
    const obstacles = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []
    for (const { outer, holes, height, box,id,water } of obstacles) {
      if(water&&overWaterCrossing(x,z,travelFloor,radius))continue;
      if (elevation > height || x < box.x1 - radius || x > box.x2 + radius || z < box.z1 - radius || z > box.z2 + radius) continue
      if(world.gradeRoads?.stationDoor(id,x,z,elevation,radius))continue
      if (nearEdge(x, z, outer, radius)) return true
      if (!insideRing(x, z, outer)) continue
      if (!holes.some(hole => insideRing(x, z, hole) && !nearEdge(x, z, hole, radius))) return true
    }
    return false
  }
  function carBlocked(x, z, heading, floor = 0) {
    const fx = Math.sin(heading), fz = -Math.cos(heading)
    // 五个重叠的圆覆盖车身，在转弯时一并检查车头、车尾与两侧。
    return [-1.5,-.75,0,.75,1.5].some(offset => {
      const px=x+fx*offset,pz=z+fz*offset
      const level=world.gradeRoads ? world.gradeRoads.sample(px,pz,floor,'drive',1.02) : floor
      return level===null || blocked(px,pz,1.02,level+.13,level)
    })
  }

  function findParking(x, z, heading, {maxDistance=Infinity,roadOnly=false}={}) {
    const candidates = []
    for (const road of world.roads ?? []) {
      if(world.gradeRoads?.ids.has(String(road.id).split(':')[0]))continue
      if (WALK_ONLY.has(road.type) || Number(road.layer) > 0 || road.bridge === true || road.bridge === 'yes') continue
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i]
        const dx = b[0] - a[0], dz = b[1] - a[1]
        const size = dx * dx + dz * dz
        if (size < 0.01) continue
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / size))
        const px = a[0] + t * dx, pz = a[1] + t * dz
        const distance=(x-px)**2+(z-pz)**2;
        if(distance<=maxDistance**2)candidates.push({x:px,z:pz,heading:Math.atan2(dx,-dz),distance,oneway:road.oneway});
      }
    }
    candidates.sort((a, b) => a.distance - b.distance)
    // 一起寻找车辆停靠点和相邻的安全步行点，保证出生后能直接上车。
    function spot(cx, cz, yaw) {
      if (carBlocked(cx, cz, yaw)) return null
      for (const side of [-1, 1]) {
        const px = cx + side * Math.cos(yaw) * 2.4, pz = cz + side * Math.sin(yaw) * 2.4
        if (!blocked(px, pz) && (!world.gradeRoads || world.gradeRoads.sample(px,pz,0,'walk',.35)===0)) return { x: px, z: pz, carX: cx, carZ: cz, carHeading: yaw, heading: heading ?? yaw }
      }
      return null
    }
    for (const candidate of candidates) {
      let yaw = candidate.heading
      if (!candidate.oneway && heading !== undefined && Math.cos(yaw - heading) < 0) yaw += Math.PI
      const result = spot(candidate.x, candidate.z, yaw)
      if (result) return result
    }
    if(roadOnly)return null;
    for (let radius = 0; radius < Math.min(2500,maxDistance); radius += 4) {
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12
        const result = spot(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, heading ?? 0)
        if (result) return result
      }
    }
    throw new Error('这张地图里没有可用的起点。')
  }
  return { blocked, carBlocked, findParking }
}
