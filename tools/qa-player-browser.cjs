// node tools/qa-player-browser.cjs http://127.0.0.1:4173 [截图目录]
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.TRAVEL_PLAYWRIGHT || 'playwright-core')
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4173').origin
const directory = process.argv[3]

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.TRAVEL_CHROMIUM || undefined,
    headless: true, args: ['--use-angle=d3d11'],
  })
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}})
    page.setDefaultTimeout(90000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    page.on('response', res => {
      if (res.status() >= 400 && !res.url().endsWith('favicon.ico')) errors.push(res.status() + ' ' + res.url())
    })
    // 在正式入口末尾读取场景，仅观察模型。所有行走、拍摄和召车均走正式输入路径。
    await page.route('**/src/main.js', async route => {
      const response = await route.fetch()
      const script = await response.text()
      await route.fulfill({response, body: script + '\nwindow.playerReview = () => ({state:controller.getState(), scene});'})
    })
    await page.goto(origin + '/?view=jinqiao-jiujin')
    await page.waitForSelector('body[data-view=play]')
    await page.waitForFunction(() => {
      const {scene} = playerReview()
      return scene.getObjectByName('Nathan_scan') && scene.getObjectByName('wheel_fl')
    })
    async function inspect() {
      return page.evaluate(() => {
        const {scene, state} = playerReview()
        const actor = scene.getObjectByName('街头行人')
        const car = scene.getObjectByName('可驾驶车辆 · 458 Italia')
        const skin = actor.getObjectByName('Nathan_scan')
        const wrist = car.worldToLocal(actor.getObjectByName('hand_l').getWorldPosition(car.position.clone()))
        return {
          eye: state.eyeView, mode: state.mode, speed: state.speed, height: state.jump,
          seated: actor.parent === car, visible: actor.visible, bones: skin.skeleton.bones.length,
          color: skin.material.map.image.width, normal: skin.material.normalMap.image.width,
          wheel: car.getObjectByName('wheel_fl').rotation.x,
          steer: car.getObjectByName('转向节 fl').rotation.y,
          brake: car.getObjectByName('brakes').material.emissiveIntensity,
          wristY: wrist.y,
        }
      })
    }
    async function photograph(name) {
      if (!directory) return
      fs.mkdirSync(directory, {recursive: true})
      await page.screenshot({path: path.join(directory, name + '.jpg'), quality: 93})
    }
    if ((await inspect()).eye) await page.keyboard.press('c')
    await page.addStyleTag({content: 'body>*:not(#scene){visibility:hidden!important}'})
    // 转身面对镜头，保留对面久金广场作为背景。
    await page.keyboard.down('s')
    await page.waitForTimeout(370)
    await page.keyboard.up('s')
    await page.mouse.wheel(0, -1100)
    await page.waitForTimeout(450)
    const walking = await inspect()
    assert.deepEqual([walking.visible, walking.seated, walking.bones, walking.color, walking.normal],
                     [true, false, 88, 4096, 4096])
    await photograph('jinqiao-walker-scan')
    await page.keyboard.down('w')
    await page.keyboard.down('Shift')
    await page.waitForFunction(() => playerReview().state.speed > 5)
    await page.keyboard.up('w')
    await page.keyboard.up('Shift')
    await page.keyboard.press('Space')
    await page.waitForFunction(() => playerReview().state.jump > .1)
    await page.waitForFunction(() => playerReview().state.jump === 0)
    await page.keyboard.press('g')
    await page.waitForFunction(() => playerReview().state.mode === 'drive')
    const parked = await inspect()
    assert.equal(parked.seated, true)
    assert.ok(Math.abs(parked.wristY - .805) < .04)
    await page.keyboard.down('w')
    await page.keyboard.down('d')
    await page.waitForFunction(() => playerReview().state.speed > 4)
    const driving = await inspect()
    assert.notEqual(parked.wheel, driving.wheel)
    assert.ok(Math.abs(driving.steer) > .1)
    assert.ok(Math.abs(driving.wristY - parked.wristY) > .05)
    await page.keyboard.up('d')
    await page.keyboard.up('w')
    await page.keyboard.down('Space')
    await page.waitForFunction(() => playerReview().state.speed === 0)
    assert.equal((await inspect()).brake, 2.7)
    await page.keyboard.up('Space')
    await page.mouse.move(410, 510)
    await page.mouse.down()
    await page.mouse.move(950, 532, {steps: 16})
    await page.mouse.up()
    await page.mouse.wheel(0, -1100)
    await page.waitForTimeout(450)
    await photograph('jinqiao-car-458')
    await page.keyboard.press('f')
    await page.waitForFunction(() => playerReview().state.mode === 'walk')
    assert.equal((await inspect()).seated, false)
    assert.deepEqual(errors, [])
    console.log('久金广场第三人称、步跑跳、召车、转向、刹车、下车通过。')
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
