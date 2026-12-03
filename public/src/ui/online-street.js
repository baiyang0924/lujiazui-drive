// 百度官网分享页保存其自己的相机坐标。当地街景更新后可替换链接，三维建筑 ID 无需变动。
export function nearestPanorama(points, state, maxDistance = 170) {
  let nearest = null;
  for (const point of points) {
    const distance = Math.hypot(point.x - state.x, point.z - state.z);
    if (distance <= maxDistance && (!nearest || distance < nearest.distance)) nearest = {point, distance};
  }
  return nearest;
}

export function panoramaUrl(point, heading) {
  const url = new URL(point.url);
  if (!Number.isFinite(heading)) return url.href;
  const degrees = ((heading * 180 / Math.PI) % 360 + 360) % 360;
  const params = new URLSearchParams(url.hash.slice(1));
  params.set('heading', degrees.toFixed(2));
  params.set('pitch', '0');
  url.hash = params.toString();
  const center = url.pathname.split(',').slice(0, 2).join(',');
  url.pathname = center + ',21z,87t,' + (-degrees).toFixed(2) + 'h';
  return url.href;
}

// 从实有机位寻找可见的楼面。树冠、停放车辆以及拍摄后发生的变化仍需看原片确认。
export function panoramaForBuilding(points, building, collision) {
  const ring = building.footprint;
  if (!ring?.length) return null;
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], width = Math.hypot(dx, dz);
    if (width < 3) continue;
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    for (const point of points) {
      const vx = x - point.x, vz = z - point.z, distance = Math.hypot(vx, vz);
      if (distance < 3 || distance > 52) continue;
      const cosine = Math.abs(dx * vz - dz * vx) / (width * distance);
      if (cosine < .28) continue;
      const score = distance / cosine + 24 / width;
      if (score >= (best?.score ?? Infinity)) continue;
      let visible = true;
      for (let d = 0; d < distance - .4; d += .65) {
        if (collision.blocked(point.x + vx * d / distance, point.z + vz * d / distance, .04, 2.2)) {
          visible = false;
          break;
        }
      }
      if (visible) best = {point, distance, heading: Math.atan2(vx, -vz), score};
    }
  }
  return best;
}

export function showPublicPanorama(container, match, {heading, renderComparison, onLocate, mobileDevice = false}) {
  const {point} = match;
  const url = panoramaUrl(point, heading);
  const description = document.createElement('p');
  description.className = 'pano-location';
  description.textContent = point.name + ' · ' + (match.targetName
    ? '镜头朝向' + match.targetName + '，距模型楼面约 ' : '拍摄点距当前位置约 ') + Math.round(match.distance) + ' 米';
  const frame = document.createElement('iframe');
  frame.title = '百度地图官方在线全景';
  frame.referrerPolicy = 'no-referrer';
  frame.allowFullscreen = true;
  const stage = document.createElement('div');
  stage.className = 'pano-stage';
  const comparison = document.createElement('figure');
  comparison.hidden = true;
  comparison.className = 'pano-model';
  const preview = document.createElement('canvas');
  preview.setAttribute('aria-label','同一机位的三维街面');
  const caption = document.createElement('figcaption');
  caption.textContent = '三维街面 · 初始机位与朝向';
  comparison.append(preview, caption);
  const controls = document.createElement('div');
  controls.className = 'pano-controls';
  const compare = document.createElement('button');
  compare.textContent = '并排看三维';
  compare.setAttribute('aria-pressed','false');
  const move = document.createElement('button');
  move.textContent = '到这个拍摄点步行';
  move.onclick = () => onLocate({x:point.x, z:point.z, heading, cleanView:true, fov:68});
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '在百度网页打开全景 ↗';
  controls.append(compare, move, link);
  stage.append(frame, comparison);
  container.append(description, controls, stage);
  const render = () => {
    if (!comparison.hidden) renderComparison(preview, {x:point.x,z:point.z,eyeY:2.35,
      heading,pitch:0,hfov:80 * Math.PI/180});
  };
  const observer = new ResizeObserver(render);
  observer.observe(preview);
  compare.onclick = () => {
    comparison.hidden = !comparison.hidden;
    stage.classList.toggle('side-by-side', !comparison.hidden);
    compare.setAttribute('aria-pressed', String(!comparison.hidden));
    compare.textContent = comparison.hidden ? '并排看三维' : '仅看全景';
    render();
  };
  // 仅在玩家选择在线全景时访问百度，完整保留官网控件、署名和时光机。
  if (navigator.onLine === false || mobileDevice) {
    const offline = document.createElement('p');
    offline.className = 'pano-offline';
    offline.textContent = navigator.onLine === false ? '当前处于离线状态。联网后重新打开即可查看百度全景。' : '百度会将手机浏览器转到移动地图。请在浏览器菜单选择「桌面版网站」，再点「在百度网页打开全景」。';
    frame.replaceWith(offline);
  } else frame.src = url;
  return () => { observer.disconnect(); frame.remove(); };
}
