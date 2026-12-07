import * as THREE from '../../vendor/three.module.js'
import { createWalker, createCar } from './models.js'
import { walkSegments, walkSurface } from '../world/skywalk.js'
import { createCollisionMap } from './collision.js'

const accepted = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space'])
const clamp = THREE.MathUtils.clamp
const floorY = 0.14
const deltaAngle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const normalAngle = angle => (angle % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)

export function createController({ scene, camera, world, canvas, spawn, onMessage = () => {} }) {
  const collision = world.travelCollision ?? createCollisionMap(world)
  const surfaces=walkSegments(world.walkways)
  let deckHeight=0, carFloor=0, carPitch=0, eyeView=false, eyeFov=69
  let carWay=null,walkWay=null
  const walker = createWalker(scene)
  const vehicle = createCar(scene)
  const car = vehicle.root
  const keys = new Set()
  const tower = world.landmarks?.find(feature => /东方明珠/.test(feature.name))
  const skyline = world.landmarks?.find(feature => /上海中心/.test(feature.name))
  const [baseX, baseZ] = tower?.position ?? [0, 0]
  const [skyX, skyZ] = skyline?.position ?? [baseX + 1, baseZ]
  const target = new THREE.Vector3(), boom = new THREE.Vector3(), lookTarget = new THREE.Vector3()
  let active = false, mode = 'walk', followDistance = 4.55, chaseDistance = 5.75
  let x = 0, z = 0, carX = 0, carZ = 0, carHeading = 0, yaw = 0, pitch = 0.08
  let face = 0, velocity = 0, walkingSpeed = 0, jump = 0, jumpSpeed = 0, stride = 0
  let drag = null, jumpQueued = false, cameraReady = false, orbitDelay = 0
  let lastX = 0, lastY = 0
  function nearCar() { return Math.abs(deckHeight-carFloor)<.4 && Math.hypot(carX - x, carZ - z) <= 3.1 }
  function nearCarBody(px, pz) {
    const dx = px - carX, dz = pz - carZ
    return Math.abs(dx * Math.cos(carHeading) + dz * Math.sin(carHeading)) < 1.32 &&
      Math.abs(dx * Math.sin(carHeading) - dz * Math.cos(carHeading)) < 2.48
  }
  function clearDrag() {
    if (drag !== null && canvas.hasPointerCapture?.(drag)) canvas.releasePointerCapture(drag)
    drag = null
  }
  function clearInput() {
    keys.clear()
    jumpQueued = false
    walkingSpeed = 0
    clearDrag()
  }
  function setKey(code, down) {
    if (!accepted.has(code) || !active) return false
    if (down) {
      if (code === 'Space' && !keys.has(code)) jumpQueued = true
      keys.add(code)
    } else {
      keys.delete(code)
    }
    return true
  }
  function keyboard(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName)) return
    if (event.code === 'Space' && event.target?.tagName === 'BUTTON' && event.detail !== undefined) return
    if (setKey(event.code, event.type === 'keydown')) event.preventDefault()
  }
  function look(dx, dy) {
    if (!active) return
    yaw += dx * 0.0043
    pitch = clamp(pitch + dy * 0.0032, -1.10, 0.85)
    orbitDelay = 1.3
  }
  function pointerDown(event) {
    if (!active || event.button !== 0 || drag !== null) return
    drag = event.pointerId
    lastX = event.clientX
    lastY = event.clientY
    canvas.setPointerCapture?.(drag)
    canvas.focus?.({ preventScroll: true })
  }
  function pointerMove(event) {
    if (event.pointerId !== drag) return
    look(event.clientX - lastX, event.clientY - lastY)
    lastX = event.clientX
    lastY = event.clientY
  }
  function pointerEnd(event) { if (event.pointerId === drag) clearDrag() }
  const win = canvas.ownerDocument?.defaultView ?? globalThis.window
  win?.addEventListener('keydown', keyboard)
  win?.addEventListener('keyup', keyboard)
  win?.addEventListener('blur', clearInput)
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointermove', pointerMove)
  canvas.addEventListener('pointerup', pointerEnd)
  canvas.addEventListener('pointercancel', pointerEnd)
  canvas.addEventListener('lostpointercapture', pointerEnd)

  function floorAt(nx,nz,previous){
    const local=world.floorsAt?.(nx,nz);
    if(local)return local.floorAt(nx,nz,previous,'walk',.32);
    const bridge=walkSurface(surfaces,nx,nz,previous);
    if(bridge>0)return bridge;
    const plaza=world.plazaFloor?.(nx,nz)??0;
    if(plaza===0&&previous<=.28&&world.gradeRoads)return world.gradeRoads.sample(nx,nz,previous,'walk',.32);
    if(Math.abs(previous-plaza)<.32)return plaza;
    return null;
  }
  function stepWalk(dt) {
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'))
    const strafe = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
    yaw += (Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))) * 1.85 * dt
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 2.5
    const scale = speed * dt / Math.max(1, Math.hypot(strafe, forward))
    const dx = (Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * scale
    const dz = (-Math.cos(yaw) * forward + Math.sin(yaw) * strafe) * scale
    const oldX = x, oldZ = z
    function moveTo(nx,nz){
      let y=floorAt(nx,nz,deckHeight),nextWay=null;
      if(y!==null&&y<=0&&world.gradeRoads&&!world.floorsAt?.(nx,nz)){
        const level=world.gradeRoads.advance(nx,nz,deckHeight,'walk',.32,walkWay);
        y=level?.y??null;nextWay=level?.id??null;
      }
      if(y===null||collision.blocked(nx,nz,.35,y+.1,y)||(Math.abs(y-carFloor)<1.5&&nearCarBody(nx,nz)))return;
      x=nx;z=nz;deckHeight=y;walkWay=nextWay;
    }
    if(dx)moveTo(x+dx,z);
    if(dz)moveTo(x,z+dz);
    walkingSpeed = Math.hypot(x - oldX, z - oldZ) / dt
    if (dx || dz) {
      const desired = Math.atan2(dx, -dz)
      face += deltaAngle(face, desired) * (1 - Math.exp(-16 * dt))
      stride += walkingSpeed * dt * 3.05
    }
    if (jumpQueued && jump === 0) jumpSpeed = 5
    jumpQueued = false
    jump = Math.max(0, jump + jumpSpeed * dt - 4.9 * dt * dt)
    if(jump && deckHeight<0){
      const cover=world.gradeRoads?.candidates(x,z).find(c=>c.segment.covered&&c.segment.way.id===walkWay)
      if(cover&&jump>cover.segment.clear-1.82){jump=cover.segment.clear-1.82;jumpSpeed=Math.min(0,jumpSpeed)}
    }
    jumpSpeed = jump === 0 ? 0 : jumpSpeed - 9.8 * dt
  }
  function driveLevel(nx,nz,previous){
    const local=world.floorsAt?.(nx,nz);
    if(local){const y=local.floorAt(nx,nz,previous,'drive',1.02);return y===null?null:{y,id:null};}
    return world.gradeRoads?world.gradeRoads.advance(nx,nz,previous,'drive',1.02,carWay):{y:0,id:null};
  }
  function stepDrive(dt) {
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'))
    const steer = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
    const braking = keys.has('Space')
    jumpQueued = false
    if (braking || forward === 0) {
      const deceleration = braking ? 25 : 1.9 + Math.abs(velocity) * 0.09
      velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - deceleration * dt)
    } else {
      const rate = forward * velocity < 0 ? 14 : forward > 0 ? 9 : 5
      velocity = clamp(velocity + forward * rate * dt, -8, 25)
    }
    const turnAngle = THREE.MathUtils.degToRad(35 - 27 * Math.abs(velocity) / 25)
    const nextHeading = carHeading + steer * velocity * Math.tan(turnAngle) / 2.65 * dt
    const dx = Math.sin(nextHeading) * velocity * dt, dz = -Math.cos(nextHeading) * velocity * dt
    const level=driveLevel(carX+dx,carZ+dz,carFloor)
    const nextLevel=level?.y??null
    if (nextLevel===null || collision.carBlocked(carX + dx, carZ + dz, nextHeading,nextLevel)) {
      velocity = 0
    } else {
      carHeading = nextHeading
      carX += dx
      carZ += dz
      carFloor=nextLevel
      carWay=level.id
      const nose=driveLevel(carX+Math.sin(carHeading),carZ-Math.cos(carHeading),carFloor)?.y
      if(nose!=null)carPitch+=((Math.atan(nose-carFloor))-carPitch)*(1-Math.exp(-8*dt))
    }
    vehicle.pose(velocity*dt,steer*turnAngle,braking || forward*velocity<0,dt)
    deckHeight=carFloor
    x = carX
    z = carZ
    orbitDelay = Math.max(0, orbitDelay - dt)
    if (drag === null && orbitDelay === 0 && Math.abs(velocity) > 0.65) {
      yaw += deltaAngle(yaw, carHeading) * (1 - Math.exp(-3.8 * dt))
    }
  }
  function pose(dt = 0) {
    car.position.set(carX, .101+carFloor, carZ)
    if(mode==='walk')vehicle.pose(0,0,false,dt)
    car.rotation.set(carPitch,-carHeading,0,'YXZ')
    const seated = mode === 'drive'
    walker.root.visible = seated || !eyeView
    if (seated) {
      if (walker.root.parent !== car) car.add(walker.root)
      walker.root.position.set(-.345, -.62, .15)
      walker.root.rotation.y = 0
    } else {
      if (walker.root.parent !== scene) scene.add(walker.root)
      walker.root.position.set(x, floorY + deckHeight, z)
      walker.root.rotation.y = -face
    }
    walker.animate(stride, walkingSpeed / 2.5, jump, dt, jumpSpeed, seated, vehicle.steeringAngle)
  }
  function updateCamera(dt, snap = false) {
    const driving = mode === 'drive'
    if(eyeView&&!driving){
      camera.position.set(x,deckHeight+1.68+jump,z);
      camera.rotation.set(-pitch, -yaw, 0, 'YXZ');
      if(Math.abs(camera.fov-eyeFov)>.001){camera.fov=eyeFov;camera.updateProjectionMatrix();}cameraReady=false;return;
    }
    const distance = driving ? chaseDistance + Math.abs(velocity) * 0.073 : followDistance
    const height = driving ? .76 : 1.32 + jump * 0.8
    target.set(x, floorY + deckHeight + height, z)
    // 摄像机从肩部向后探测。视线遇到墙就缩短镜臂，同时保持镜头在地面上方。
    const azimuthX = Math.sin(yaw), azimuthZ = -Math.cos(yaw)
    const horizontal = Math.cos(pitch) * distance
    boom.set(-azimuthX * horizontal, Math.sin(pitch) * distance + (driving ? 1.08 : .34), -azimuthZ * horizontal)
    if (target.y + boom.y < deckHeight+.55) boom.y = deckHeight+.55 - target.y
    let fraction = 1
    const samples = Math.ceil(boom.length() / 0.27)
    for (let i = 1; i <= samples; i++) {
      const t = i / samples
      const px=target.x+boom.x*t,pz=target.z+boom.z*t,cy=target.y+boom.y*t
      if ((world.gradeRoads&&!world.gradeRoads.cameraAllowed(px,pz,cy,deckHeight,mode)) || collision.blocked(px,pz,.16,cy,deckHeight)) {
        fraction = Math.max(0.04, (i - 1) / samples)
        break
      }
    }
    boom.multiplyScalar(fraction).add(target)
    if (snap || !cameraReady || fraction < 1) camera.position.copy(boom)
    else camera.position.lerp(boom, 1 - Math.exp(-13 * dt))
    cameraReady = true
    // 俯仰控制也作用于注视点；仰视高楼时即使镜头降到地面附近仍能看到楼顶。
    lookTarget.copy(target)
    const lookAhead = driving ? Math.min(1.35, distance * .14) : 1.35
    lookTarget.x += azimuthX * lookAhead
    lookTarget.z += azimuthZ * lookAhead
    lookTarget.y += Math.max(0, -pitch) * 10 - Math.max(0, pitch) * 0.28
    camera.lookAt(lookTarget)
    const fov = driving ? 68 + Math.abs(velocity) * 0.28 : 63
    if (Math.abs(camera.fov - fov) > 0.04) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  }
  function teleport(toX, toZ, heading) {
    const spot = collision.findParking(toX, toZ, heading)
    x = spot.x
    z = spot.z
    carX = spot.carX
    carZ = spot.carZ
    carHeading = spot.carHeading
    face = yaw = spot.heading
    mode = 'walk';deckHeight=carFloor=carPitch=0;walkWay=carWay=null
    velocity = walkingSpeed = jump = jumpSpeed = stride = 0
    pitch = 0.07
    clearInput()
    pose()
    cameraReady = false
    if (active) updateCamera(0, true)
    return getState()
  }
  function locate(nx,nz,heading=0,level=0,tilt=0,fov=69){
    // 到实拍机位只移动步行者。下车后车辆留在原处，避免临时停车挡住楼梯。
    if(!Number.isFinite(nx)||!Number.isFinite(nz))return null;
    const actual=floorAt(nx,nz,level);
    if(actual===null||collision.blocked(nx,nz,.35,actual+.2,actual)||(Math.abs(actual-carFloor)<1.5&&nearCarBody(nx,nz)))return null;
    clearInput();mode='walk';velocity=walkingSpeed=jump=jumpSpeed=stride=0;cameraReady=false;
    x=nx;z=nz;deckHeight=actual;walkWay=world.gradeRoads?.advance(x,z,actual,'walk',.32)?.id??null;yaw=face=heading;pitch=tilt;eyeView=true;eyeFov=clamp(fov,32,120);
    pose();if(active)updateCamera(0,true);return getState();
  }
  function zoomCamera(event) {
    if (!active) return
    event.preventDefault()
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1)
    if (mode === 'drive') chaseDistance = clamp(chaseDistance * Math.exp(pixels * .0012), 3.65, 10)
    else if (eyeView) eyeFov = clamp(eyeFov + pixels * .035, 32, 100)
    else followDistance = clamp(followDistance * Math.exp(pixels * .0012), 1.55, 7)
  }
  canvas.addEventListener('wheel', zoomCamera, { passive: false })
  function toggleEye(){
    if(mode==='drive')return;
    eyeView=!eyeView;pitch=.03;pose();if(active)updateCamera(0,true);
  }
  function startRoadDrive(nx,nz,heading,level=0){
    if(![nx,nz,heading,level].every(Number.isFinite))return null
    const actual=driveLevel(nx,nz,level)?.y??null
    if(actual===null||collision.carBlocked(nx,nz,heading,actual))return null
    clearInput();mode='drive';eyeView=false;carFloor=deckHeight=actual;carPitch=0
    carWay=world.gradeRoads?.advance(nx,nz,actual,'drive',1.02)?.id??null;walkWay=null
    x=carX=nx;z=carZ=nz;yaw=carHeading=heading;pitch=.065
    velocity=walkingSpeed=jump=jumpSpeed=stride=orbitDelay=0;cameraReady=false
    pose();if(active)updateCamera(0,true);return getState()
  }
  function summonCar(){
    if(mode==='drive')return getState();
    const spot=collision.findParking(x,z,yaw,{maxDistance:450,roadOnly:true});
    if(!spot){onMessage('附近 450 米内没有可停靠的已知道路，可用地图选一条路召车。');return null;}
    const distance=Math.round(Math.hypot(x-spot.carX,z-spot.carZ));
    const state=startRoadDrive(spot.carX,spot.carZ,spot.carHeading);
    if(state)onMessage('已上车 · 停靠点距原位 '+distance+' 米，W 加速，F 下车。');
    else onMessage('这里没有足够的停车空间，请在旁边的路段召车。');
    return state;
  }
  function interact() {
    if (!active) return false
    if (mode === 'walk') {
      if (!nearCar()) { onMessage('靠近你的车，再按 F 上车。'); return false }
      mode = 'drive'
      deckHeight=carFloor
      x = carX
      z = carZ
      yaw = carHeading
      pitch = 0.08
      jump = jumpSpeed = 0
      onMessage('已上车，按 W 加速，A / D 转向。')
    } else {
      if(carFloor<-.20){onMessage('这是机动车地道，请驶回街面后下车。');return false}
      let exit
      for (const side of [-1, 1]) {
        for (const offset of [0, 1.25, -1.25]) {
          const ex = carX + side * Math.cos(carHeading) * 1.86 + Math.sin(carHeading) * offset
          const ez = carZ + side * Math.sin(carHeading) * 1.86 - Math.cos(carHeading) * offset
          const level=floorAt(ex,ez,carFloor)
          if (level!==null&&!collision.blocked(ex,ez,.35,level+.1,level)) { exit = [ex, ez,level]; break }
        }
        if (exit) break
      }
      if (!exit) { onMessage('车门旁边空间太小，挪一下车再下车。'); return false }
      ;[x, z,deckHeight] = exit
      face = yaw = carHeading
      mode = 'walk'
      velocity = 0
      onMessage('已下车，按住鼠标拖动可以看四周。')
    }
    clearInput()
    pose()
    updateCamera(1 / 60, true)
    return true
  }
  function reset() {
    teleport(x, z, mode === 'drive' ? carHeading : yaw)
    onMessage('已回到附近安全的道路，车停在身边。')
  }
  function setActive(value) {
    clearInput()
    active = Boolean(value)
    if (active) updateCamera(0, true)
  }
  function update(dt) {
    if (!active || !Number.isFinite(dt) || dt <= 0) return
    const elapsed = Math.min(dt, 0.12)
    // 用较短的物理步检查整段移动，低帧率或高速驾驶时也不能直接跨过一面墙。
    const steps = Math.ceil(elapsed / 0.012)
    for (let i = 0; i < steps; i++) {
      if (mode === 'walk') stepWalk(elapsed / steps)
      else stepDrive(elapsed / steps)
    }
    pose(elapsed)
    updateCamera(elapsed)
  }
  function getState() {
    return { x, z, elevation:deckHeight, eyeView, heading: normalAngle(mode === 'drive' ? carHeading : yaw), mode,
      speed: mode === 'drive' ? Math.abs(velocity) : walkingSpeed, carX, carZ,
      carHeading: normalAngle(carHeading), viewHeading: normalAngle(yaw), canInteract: mode === 'drive' || nearCar(), jump }
  }
  function dispose() {
    setActive(false)
    win?.removeEventListener('keydown', keyboard)
    win?.removeEventListener('keyup', keyboard)
    win?.removeEventListener('blur', clearInput)
    canvas.removeEventListener('wheel', zoomCamera)
    canvas.removeEventListener('pointerdown', pointerDown)
    canvas.removeEventListener('pointermove', pointerMove)
    canvas.removeEventListener('pointerup', pointerEnd)
    canvas.removeEventListener('pointercancel', pointerEnd)
    canvas.removeEventListener('lostpointercapture', pointerEnd)
    walker.dispose()
    vehicle.dispose()
  }
  if (spawn) teleport(spawn.x, spawn.z, spawn.heading)
  else teleport(baseX, baseZ + 60, Math.atan2(skyX - baseX, -(skyZ - baseZ - 60)))
  return { update, reset, interact, summonCar, setActive, getState, teleport, locate, startRoadDrive, toggleEye, look, setKey, dispose }
}
