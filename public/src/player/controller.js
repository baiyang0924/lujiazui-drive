import * as THREE from '../../vendor/three.module.js'
import { createWalker, createCar } from './models.js'
import { walkSegments, walkSurface } from '../world/skywalk.js'
import { createCollisionMap } from './collision.js'

const accepted = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space'])
const clamp = THREE.MathUtils.clamp
const floorY = 0.14
const deltaAngle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const normalAngle = angle => (angle % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)

export function createController({ scene, camera, world, canvas, onMessage = () => {} }) {
  const collision = createCollisionMap(world)
  const surfaces=walkSegments(world.walkways)
  let deckHeight=0, eyeView=false, eyeFov=69
  const walker = createWalker(scene)
  const car = createCar(scene)
  const keys = new Set()
  const tower = world.landmarks?.find(feature => /东方明珠/.test(feature.name))
  const skyline = world.landmarks?.find(feature => /上海中心/.test(feature.name))
  const [baseX, baseZ] = tower?.position ?? [0, 0]
  const [skyX, skyZ] = skyline?.position ?? [baseX + 1, baseZ]
  const target = new THREE.Vector3(), boom = new THREE.Vector3(), lookTarget = new THREE.Vector3()
  let active = false, mode = 'walk'
  let x = 0, z = 0, carX = 0, carZ = 0, carHeading = 0, yaw = 0, pitch = 0.08
  let face = 0, velocity = 0, walkingSpeed = 0, jump = 0, jumpSpeed = 0, stride = 0
  let drag = null, jumpQueued = false, cameraReady = false, orbitDelay = 0
  let lastX = 0, lastY = 0
  function nearCar() { return deckHeight<.4 && Math.hypot(carX - x, carZ - z) <= 3.1 }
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
    const bridge=walkSurface(surfaces,nx,nz,previous);
    if(bridge>0)return bridge;
    const plaza=world.plazaFloor?.(nx,nz)??0;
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
      const y=floorAt(nx,nz,deckHeight);
      if(y===null||collision.blocked(nx,nz,.35,y+.1)||(y<1.5&&nearCarBody(nx,nz)))return;
      x=nx;z=nz;deckHeight=y;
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
    jumpSpeed = jump === 0 ? 0 : jumpSpeed - 9.8 * dt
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
    const nextHeading = carHeading + steer * velocity * Math.tan(turnAngle) / 2.78 * dt
    const dx = Math.sin(nextHeading) * velocity * dt, dz = -Math.cos(nextHeading) * velocity * dt
    if (collision.carBlocked(carX + dx, carZ + dz, nextHeading)) {
      velocity = 0
    } else {
      carHeading = nextHeading
      carX += dx
      carZ += dz
    }
    x = carX
    z = carZ
    orbitDelay = Math.max(0, orbitDelay - dt)
    if (drag === null && orbitDelay === 0 && Math.abs(velocity) > 0.65) {
      yaw += deltaAngle(yaw, carHeading) * (1 - Math.exp(-3.8 * dt))
    }
  }
  function pose() {
    car.position.set(carX, floorY, carZ)
    car.rotation.y = -carHeading
    walker.root.visible = mode === 'walk' && !eyeView
    walker.root.position.set(x, floorY+deckHeight, z)
    walker.root.rotation.y = -face
    walker.animate(stride, Math.min(1.25, walkingSpeed / 2.5), jump)
  }
  function updateCamera(dt, snap = false) {
    const driving = mode === 'drive'
    if(eyeView&&!driving){
      camera.position.set(x,deckHeight+1.68+jump,z);
      camera.rotation.order='YXZ';camera.rotation.y=-yaw;camera.rotation.x=-pitch;
      if(Math.abs(camera.fov-eyeFov)>.001){camera.fov=eyeFov;camera.updateProjectionMatrix();}cameraReady=false;return;
    }
    const distance = driving ? 8.2 + Math.abs(velocity) * 0.065 : 4.55
    const height = driving ? 1.42 : 1.32 + jump * 0.8
    target.set(x, floorY + deckHeight + height, z)
    // 摄像机从肩部向后探测。视线遇到墙就缩短镜臂，同时保持镜头在地面上方。
    const azimuthX = Math.sin(yaw), azimuthZ = -Math.cos(yaw)
    const horizontal = Math.cos(pitch) * distance
    boom.set(-azimuthX * horizontal, Math.sin(pitch) * distance + (driving ? 1.31 : 0.34), -azimuthZ * horizontal)
    if (target.y + boom.y < deckHeight+.55) boom.y = deckHeight+.55 - target.y
    let fraction = 1
    const samples = Math.ceil(boom.length() / 0.27)
    for (let i = 1; i <= samples; i++) {
      const t = i / samples
      if (collision.blocked(target.x + boom.x * t, target.z + boom.z * t, 0.16, target.y + boom.y * t)) {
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
    lookTarget.x += azimuthX * 1.35
    lookTarget.z += azimuthZ * 1.35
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
    mode = 'walk';deckHeight=0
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
    if(actual===null||collision.blocked(nx,nz,.35,actual+.2)||(actual<1.5&&nearCarBody(nx,nz)))return null;
    clearInput();mode='walk';velocity=walkingSpeed=jump=jumpSpeed=stride=0;cameraReady=false;
    x=nx;z=nz;deckHeight=actual;yaw=face=heading;pitch=tilt;eyeView=true;eyeFov=clamp(fov,32,120);
    pose();if(active)updateCamera(0,true);return getState();
  }
  function zoomEye(event){if(active&&eyeView&&mode==='walk'){event.preventDefault();eyeFov=clamp(eyeFov+event.deltaY*.035,32,100);}}
  canvas.addEventListener('wheel',zoomEye,{passive:false});
  function toggleEye(){
    if(mode==='drive')return;
    eyeView=!eyeView;pitch=.03;pose();if(active)updateCamera(0,true);
  }
  function interact() {
    if (!active) return false
    if (mode === 'walk') {
      if (!nearCar()) { onMessage('靠近你的车，再按 F 上车。'); return false }
      mode = 'drive'
      x = carX
      z = carZ
      yaw = carHeading
      pitch = 0.08
      jump = jumpSpeed = 0
      onMessage('已上车，按 W 加速，A / D 转向。')
    } else {
      let exit
      for (const side of [-1, 1]) {
        for (const offset of [0, 1.25, -1.25]) {
          const ex = carX + side * Math.cos(carHeading) * 1.86 + Math.sin(carHeading) * offset
          const ez = carZ + side * Math.sin(carHeading) * 1.86 - Math.cos(carHeading) * offset
          if (!collision.blocked(ex, ez)) { exit = [ex, ez]; break }
        }
        if (exit) break
      }
      if (!exit) { onMessage('车门旁边空间太小，挪一下车再下车。'); return false }
      ;[x, z] = exit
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
    pose()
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
    canvas.removeEventListener('wheel',zoomEye)
    canvas.removeEventListener('pointerdown', pointerDown)
    canvas.removeEventListener('pointermove', pointerMove)
    canvas.removeEventListener('pointerup', pointerEnd)
    canvas.removeEventListener('pointercancel', pointerEnd)
    canvas.removeEventListener('lostpointercapture', pointerEnd)
    scene.remove(walker.root, car)
  }
  teleport(baseX, baseZ + 60, Math.atan2(skyX - baseX, -(skyZ - baseZ - 60)))
  return { update, reset, interact, setActive, getState, teleport, locate, toggleEye, look, setKey, dispose }
}
