import test from 'node:test'
import assert from 'node:assert/strict'
import { closePanorama, showPanorama } from '../public/src/ui/reality.js'

class Element {
  style = {}
  children = []
  setAttribute() {}
  replaceChildren(...children) { this.children = children }
}
function setup(t) {
  const savedDocument = globalThis.document, savedWindow = globalThis.window
  const history = { searches:[], views:[] }
  class Point {
    constructor(lng, lat) { this.lng = lng; this.lat = lat }
  }
  class PanoramaService {
    getPanoramaByLocation(point, radius, reply) { history.searches.push({point,radius,reply}) }
  }
  class Panorama {
    events = {}
    constructor() { history.views.push(this) }
    addEventListener(name, listener) { this.events[name] = listener }
    setId(id) { this.id = id }
    setPov(pov) { this.pov = pov }
    destroy() { this.destroyed = true }
  }
  globalThis.document = {createElement:() => new Element()}
  globalThis.window = {BMap:{Point, PanoramaService, Panorama}}
  t.after(() => {
    closePanorama()
    globalThis.document = savedDocument
    globalThis.window = savedWindow
  })
  return { container:new Element(), state:{x:0,z:0,heading:0,viewHeading:Math.PI/2}, history }
}

test('未配置街景或附近没有拍摄点时显示原因', async t => {
  const { container, state, history } = setup(t)
  await showPanorama(container,state,'')
  assert.match(container.children[0].textContent,/密钥/)
  assert.equal(history.searches.length,0)
  await showPanorama(container,state,'local-test-placeholder')
  history.searches[0].reply(null)
  assert.match(container.children[0].textContent,/80 米/)
  assert.equal(container.children[1].hidden,true)
})

test('按镜头朝向对齐拍摄点；关闭后销毁实例并丢弃过期的应答', async t => {
  const { container, state, history } = setup(t)
  await showPanorama(container,state,'local-test-placeholder')
  const stale = history.searches[0]
  await showPanorama(container,state,'local-test-placeholder')
  stale.reply({id:'expired',position:stale.point})
  assert.equal(history.views.length,0)
  const fresh = history.searches[1]
  assert.equal(fresh.radius,80)
  assert.ok(fresh.point.lng > 121.50 && fresh.point.lng < 121.52)
  fresh.reply({id:'street',position:{lng:fresh.point.lng,lat:fresh.point.lat+0.0004}})
  const view = history.views[0]
  assert.equal(view.id,'street')
  assert.equal(view.pov.heading,90)
  view.events.dataload()
  assert.match(container.children[0].textContent,/44 米/)
  closePanorama()
  assert.equal(view.destroyed,true)
  assert.equal(container.children.length,0)
})
