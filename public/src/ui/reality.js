import { worldToWgs, wgsToGcj, gcjToBd } from './coordinates.js'

const waitMs = 12000
let libraryRequest
let serial = 0
let panel

function loadBaidu(key) {
  if (window.BMap?.PanoramaService && window.BMap?.Panorama) return Promise.resolve(window.BMap)
  if (libraryRequest) return libraryRequest
  libraryRequest = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const callback = '__lujiazuiMapReady' + (++serial)
    const endpoint = new URL('https://api.map.baidu.com/api')
    endpoint.search = new URLSearchParams({ v: '4.0', ak: key, callback })
    const finish = (error) => {
      clearTimeout(timer)
      script.remove()
      delete window[callback]
      if (error) reject(new Error(error))
      else resolve(window.BMap)
    }
    const timer = setTimeout(() => finish('百度地图连接超时，请检查网络、密钥和允许访问的网址。'), waitMs)
    window[callback] = () => {
      finish(window.BMap?.PanoramaService && window.BMap?.Panorama ? '' : '当前密钥没有返回街景服务，请核对全景权限。')
    }
    script.async = true
    script.onerror = () => finish('百度地图加载失败，请检查网络后重新打开。')
    script.src = endpoint.href
    document.head.append(script)
  }).catch(error => {
    libraryRequest = undefined
    throw error
  })
  return libraryRequest
}

function distanceInMeters(a, b) {
  const lat = (a.lat + b.lat) * Math.PI / 360
  return Math.round(Math.hypot((b.lng - a.lng) * 111320 * Math.cos(lat), (b.lat - a.lat) * 110540))
}

export function closePanorama() {
  if (!panel) return
  const oldPanel = panel
  panel = null
  clearTimeout(oldPanel.timer)
  oldPanel.view?.destroy()
  oldPanel.container.replaceChildren()
}

export async function showPanorama(container, state, key, world) {
  closePanorama()
  const status = document.createElement('p')
  status.setAttribute('role','status')
  status.className = 'pano-status'
  const viewport = document.createElement('div')
  viewport.style.cssText = 'width:100%;height:clamp(210px,48vh,540px);overflow:hidden;border-radius:8px;'
  viewport.hidden = true
  container.replaceChildren(status, viewport)
  const request = { container, view:null, timer:undefined }
  panel = request
  const fail = message => {
    if (panel !== request) return
    clearTimeout(request.timer)
    // 结束等待后丢弃迟到的定位结果，防止重新打开时被上一次的回调覆盖。
    request.failed = true
    status.textContent = message
    viewport.hidden = true
    const oldView = request.view
    request.view = null
    oldView?.destroy()
  }
  const watch = message => {
    clearTimeout(request.timer)
    request.timer = setTimeout(() => fail(message), waitMs)
  }
  if (!key?.trim()) { fail('设置百度浏览器密钥并开通全景服务后，即可在这里查看街景。'); return }
  status.textContent = '正在连接百度街景…'
  try {
    const api = await loadBaidu(key.trim())
    if (panel !== request) return
    const gps = worldToWgs(state.x, state.z, world?.meta?.origin)
    const point = new api.Point(...gcjToBd(...wgsToGcj(...gps)))
    const heading = (((state.viewHeading ?? state.heading) * 180 / Math.PI) % 360 + 360) % 360
    status.textContent = '正在查找附近的拍摄点…'
    watch('街景查询超时，请检查网络和百度全景权限。')
    const service = new api.PanoramaService()
    service.getPanoramaByLocation(point, 80, data => {
      if (panel !== request || request.failed) return
      if (!data?.id || !data.position) { fail('附近 80 米没有返回可用街景。可以换到主路，或核对全景权限。'); return }
      try {
        const distance = distanceInMeters(point, data.position)
        const caption = distance > 30 ? '最近街景拍摄点距你约 ' + distance + ' 米' : '当前位置附近的真实街景'
        viewport.hidden = false
        status.textContent = '正在打开街景画面…'
        const view = new api.Panorama(viewport, { linksControl:false, albumsControl:false, indoorSceneSwitchControl:false })
        request.view = view
        const ready = () => {
          if (panel !== request || request.failed) return
          clearTimeout(request.timer)
          status.textContent = caption
        }
        view.addEventListener('dataload', ready)
        view.addEventListener('scene_change_end', ready)
        view.addEventListener('pano_error', () => fail('百度未能打开这张街景，请检查网络和全景权限。'))
        watch('拍摄点已找到，街景画面加载超时。请检查网络后重试。')
        view.setId(data.id)
        view.setPov({heading, pitch:0}, {animation:false})
      } catch { fail('无法显示百度街景，请检查浏览器和全景权限。') }
    })
  } catch (error) { fail(error.message || '百度街景暂时不可用。') }
}
