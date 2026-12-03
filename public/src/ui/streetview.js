// 图像、拍摄点坐标和授权信息都从本地清单加载。切换机位时只解码正在看的照片。
const assets = '/data/streetview/';
const vendor = '/vendor/pannellum/';
let catalogRequest;
let playerRequest;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function control(text, action) {
  const item = element('button', 'sv-button', text);
  item.type = 'button';
  item.addEventListener('click', action);
  return item;
}

function link(text, url) {
  const a = element('a', '', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function css(href) {
  if (document.querySelector('link[href="' + href + '"]')) return;
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = href;
  document.head.append(sheet);
}

function loadPlayer() {
  if (window.pannellum) return Promise.resolve(window.pannellum);
  if (!playerRequest) {
    css(vendor + 'pannellum.css');
    playerRequest = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = vendor + 'pannellum.js';
      script.onload = () => resolve(window.pannellum);
      script.onerror = () => {
        playerRequest = null;
        script.remove();
        reject(new Error('全景查看器未能载入。'));
      };
      document.head.append(script);
    });
  }
  return playerRequest;
}

export function loadStreetCatalog() {
  if (!catalogRequest) {
    catalogRequest = Promise.all(['streetview/index.json','jinyang-places/views.json','jiufang-streets/views.json','jiufang-roadfix/views.json','jiufang-retail/views.json','jinqiao-malls/views.json'].map(async path=>{
      const response=await fetch('/data/'+path);
      if(!response.ok)throw Error('街景资料未能载入 · '+path);
      return response.json();
    })).then(([base,local,highway,atGrade,retail,malls])=>{
      const track='jinyang-streets';
      const points=[...[...local.points,...atGrade.points,...retail.points,...malls.points].map(p=>({...p,track})),...highway.points.map(p=>({...p,track:p.comparison?.level>0?(p.direction==='northwest'?'jiufang-highway-nw':'jiufang-highway-se'):track}))].map(p=>({...p,original:p.original||p.source,
        travelHeading:Number.isFinite(p.travelHeading)?p.travelHeading*Math.PI/180:null,
        heading:Number.isFinite(p.headingDegrees??p.heading)?(p.headingDegrees??p.heading)*Math.PI/180:null}));
      return {...base,tracks:[...base.tracks,{id:track,name:'金桥路地铁站与金杨街面'},{id:'jiufang-highway-nw',name:'九街坊北侧 · 中环西北向'},{id:'jiufang-highway-se',name:'九街坊北侧 · 中环东南向'}],points:[...base.points,...points]};
    }).catch(error => {
      catalogRequest = null;
      throw error;
    });
  }
  return catalogRequest;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function translateStrings() {
  return {
    loadingLabel: '读取全景中…', bylineLabel: '%s',
    loadButtonLabel: '进入全景', genericWebGLError: '浏览器暂时无法绘制全景。',
    noWebGLError: '此浏览器未启用三维图形加速。',
    fileAccessError: '无法打开本地全景文件。', textureSizeError: '全景尺寸超出显卡支持范围。',
    unknownError: '暂时无法显示全景。', iOS8WebGLError: '当前设备未能载入全景。',
    badConfigError: '全景配置有误。'
  };
}

// 平面照片保持自己的视场。放大后拖动直接平移图像，图像边缘不会被循环拼接。
function flatPhoto(stage, point, captions, onError) {
  let zoom = 1, x = 0, y = 0, drag = null;
  const img = element('img', 'sv-flat');
  img.alt = point.name + '实拍';
  img.draggable = false;
  img.src = point.url;
  const tools = element('div', 'sv-image-tools');
  function fit(value) {
    zoom = Math.min(5, Math.max(1, value));
    const naturalScale = Math.min(stage.clientWidth / (img.naturalWidth || 1), stage.clientHeight / (img.naturalHeight || 1));
    const xLimit = Math.max(0, (img.naturalWidth * naturalScale * zoom - stage.clientWidth) / 2);
    const yLimit = Math.max(0, (img.naturalHeight * naturalScale * zoom - stage.clientHeight) / 2);
    x = Math.max(-xLimit, Math.min(xLimit, x));
    y = Math.max(-yLimit, Math.min(yLimit, y));
    img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')';
    stage.classList.toggle('sv-can-pan', zoom > 1);
  }
  tools.append(control('放大', () => fit(zoom * 1.5)), control('缩小', () => fit(zoom / 1.5)), control('原画幅', () => fit(1)));
  stage.append(img, captions, tools);
  img.onerror = onError;
  const handlers = {
    pointerdown(e) {
      if (zoom <= 1 || e.target.closest('button')) return;
      drag = [e.clientX, e.clientY, x, y];stage.setPointerCapture(e.pointerId);
    },
    pointermove(e) {
      if (!drag) return;
      x = drag[2] + e.clientX - drag[0]; y = drag[3] + e.clientY - drag[1]; fit(zoom);
    },
    pointerup() { drag = null; }, pointercancel() { drag = null; },
    wheel(e) { e.preventDefault(); fit(zoom * Math.exp(-e.deltaY * 0.0015)); }
  };
  for (const [type, fn] of Object.entries(handlers)) stage.addEventListener(type, fn, {passive:false});
  const observer = new ResizeObserver(() => fit(zoom));observer.observe(stage);
  return () => {
    observer.disconnect();img.onerror = null;
    for (const [type, fn] of Object.entries(handlers)) stage.removeEventListener(type, fn);
    stage.classList.remove('sv-can-pan');
  };
}

export async function showStreetView(container, {state, onLocate, initialId, renderComparison, getPhotoPose, cityTravel=false, startComparing=false} = {}) {
  css('/src/ui/streetview.css');
  const {points, tracks} = await loadStreetCatalog();
  if (!container.isConnected) return () => {};
  const root = element('section', 'sv-root');
  root.setAttribute('aria-label', '街面实拍');
  const line = element('div', 'sv-toolbar');
  const select = element('select', 'sv-select');
  select.setAttribute('aria-label', '切换实拍街段');
  const routes = new Map(tracks.map(t => [t.id,t]));
  for (const track of tracks) {
    const count=points.filter(p=>p.track===track.id).length;
    select.add(new Option(track.name+' · '+count+' 机位',track.id));
  }
  line.append(select);
  const compare = control('同向三维对照', () => comparison ? stopComparison() : startComparison());
  compare.hidden = true;
  compare.setAttribute('aria-pressed','false');
  line.append(compare);
  const locate = control('到三维街面', () => {
    if (!onLocate || (!cityTravel&&current.walkable===false)) return;
    const pose = {id:current.id,x:current.x, z:current.z, level:current.level, bridgeWayId:current.bridgeWayId};
    if (viewer && Number.isFinite(current.northOffset)) Object.assign(pose, cameraPose());
    else if (Number.isFinite(current.heading)) pose.heading = current.heading;
    else if (Number.isFinite(current.travelHeading)) pose.heading = current.travelHeading;
    onLocate(pose);
  });
  if (onLocate) line.append(locate);
  const stage = element('div', 'sv-stage');
  stage.tabIndex = -1;
  stage.addEventListener('pointerdown', e => {
    if (!e.target.closest('button,a,input,select')) stage.focus({preventScroll:true});
  });
  const caption = element('p','sv-caption');
  const info = element('div','sv-info');
  const previous = control('上一个机位', () => step(-1));
  const next = control('下一个机位', () => step(1));
  const jump = element('input','sv-progress');
  jump.type = 'range';jump.min = '0';jump.step = '1';jump.setAttribute('aria-label','选择沿线机位');
  const navigation = element('div','sv-navigation');
  navigation.append(previous,jump,next);
  const cues = element('select','sv-select sv-cues');
  cues.setAttribute('aria-label','跳到沿途认路点');
  line.append(cues);
  const credits = element('div','sv-credits');
  root.append(line,stage,info,navigation,caption,credits);
  container.replaceChildren(root);

  let current, group = [], viewer, release = () => {}, epoch = 0;
  let comparison = null, timer = 0;
  function cameraPose() {
    const radians=Math.PI/180;
    return {x:current.x,z:current.z,eyeY:current.comparisonPose?.eyeY??8.88,
      heading:((viewer.getYaw()+current.northOffset)%360+360)%360*radians,
      pitch:viewer.getPitch()*radians,hfov:viewer.getHfov()*radians};
  }
  function stopComparison() {
    clearInterval(timer);timer=0;
    if(comparison){comparison.remove();comparison=null;}
    stage.classList.remove('sv-split');compare.textContent='同向三维对照';compare.setAttribute('aria-pressed','false');
    viewer?.resize();
  }
  function startComparison() {
    const fixed=current.kind==='photo'&&(current.track==='jinyang-streets'||current.comparison)&&getPhotoPose;
    if(!renderComparison||(!fixed&&(!viewer||!(current.calibration||current.comparisonPose))))return;
    comparison=element('div','sv-rebuild');
    if(fixed){comparison.classList.add('sv-static-rebuild');comparison.style.setProperty('--photo-aspect',current.width/current.height);}
    const canvas=element('canvas','sv-rebuild-canvas');
    canvas.setAttribute('aria-label','与左侧实拍相同朝向的三维重建');
    const status=element('span','sv-rebuild-status');
    const retry=control('重新载入三维',()=>refresh(true));retry.hidden=true;
    comparison.append(canvas,element('div','sv-rebuild-title',fixed?'近机位三维 · 视角估配':'同向三维重建'),status,retry);
    stage.append(comparison);stage.classList.add('sv-split');
    compare.textContent='关闭三维对照';compare.setAttribute('aria-pressed','true');
    viewer?.resize();
    let lastKey='', retryAfter=0;
    function refresh(force=false){
      if(!comparison||(!fixed&&!viewer))return;
      const pose=fixed?getPhotoPose(current):cameraPose();
      if(!pose){status.hidden=false;status.textContent='正在载入对应的街面…';return;}
      const key=[canvas.clientWidth,canvas.clientHeight,pose.heading.toFixed(5),pose.pitch.toFixed(5),pose.hfov.toFixed(5)].join('/');
      if(!force&&(key===lastKey||performance.now()<retryAfter))return;
      let ready=false;
      try{ready=renderComparison(canvas,pose)!==false;}catch{ready=false;}
      if(ready)lastKey=key;else retryAfter=performance.now()+1000;
      status.textContent=ready?'':'三维场景尚未就绪，可稍后重试。';status.hidden=ready;retry.hidden=ready;
    }
    refresh(true);timer=setInterval(refresh,90);
  }
  const supportedTexture = (() => {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    const size = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 0;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return size;
  })();
  function step(offset) {
    const i = group.indexOf(current) + offset;
    if (i >= 0 && i < group.length) display(group[i]);
  }
  function sourceLine(p) {
    credits.replaceChildren(document.createTextNode(p.author + ' · '), link(p.license,p.licenseUrl),
      document.createTextNode(' · '),link('来源',p.source),document.createTextNode(' · '),link('原图',p.original));
  }
  function compassPoint(heading) {
    const names=['北','东北','东','东南','南','西南','西','西北'];
    return names[Math.round(heading*4/Math.PI)%8];
  }
  async function display(p) {
    const run = ++epoch;
    // 相邻球图的图像零度各不相同。转站先保存地理航向，再换成目标球图的本地角度。
    const sight=viewer&&current?.calibration&&p.calibration&&p.track===current.track?cameraPose():null;
    const keepComparison=Boolean(comparison&&(sight||((p.track==='jinyang-streets'||p.comparison)&&p.track===current?.track)));
    stopComparison();compare.hidden=true;
    release();release=()=>{};
    if (viewer) {viewer.destroy();viewer = null;}
    stage.replaceChildren();
    const newTrack=current?.track!==p.track;
    current=p;
    select.value=p.track;
    if(newTrack) {
      group=points.filter(q=>q.track===p.track);
      const marked=group.filter(q=>q.cue);
      cues.replaceChildren(new Option('跳到沿途认路点',''));
      for(const q of marked)cues.add(new Option(q.cue,q.id));
      cues.hidden=marked.length===0;
    }
    cues.value=p.cue?p.id:'';
    locate.disabled=!cityTravel&&p.walkable===false;
    locate.textContent=locate.disabled?'浦西对岸观察点':'到三维街面';
    locate.title=locate.disabled?'位于步行边界之外，可打开同向三维对照。':'';
    const i=group.indexOf(p);
    navigation.hidden=group.length<2;
    jump.max=String(group.length-1);jump.value=String(i);jump.setAttribute('aria-valuetext',(i+1)+' / '+group.length);
    previous.disabled=i===0;next.disabled=i===group.length-1;
    function directionLabel(base,q) {
      return base+(q?' · '+Math.round(distance(p,q))+' 米':'');
    }
    previous.textContent=directionLabel('上一机位',group[i-1]);next.textContent=directionLabel('下一机位',group[i+1]);
    const milestone=element('strong','',p.cue || p.name);
    const details=['机位 '+(i+1)+' / '+group.length];
    if(state&&Number.isFinite(state.x)&&distance(state,p)>1000)details.push('距当前位置 '+(distance(state,p)/1000).toFixed(1)+' 公里');
    const track=routes.get(p.track);
    if(track?.meters)details.push((track.meters/1000).toFixed(2)+' 公里');
    if(Number.isFinite(p.travelHeading))details.push('行进向'+compassPoint(p.travelHeading));
    if(p.kind==='photo' && Number.isFinite(p.heading))details.push('镜头约朝'+compassPoint(p.heading));
    const count=element('span','',details.join(' · '));
    info.replaceChildren(milestone,count);
    caption.textContent=p.caption;
    sourceLine(p);
    const badge=element('div','sv-badge',(p.kind==='sphere'?'360° 全景':'定向照片')+' · '+p.date+' · '+p.width+' × '+p.height);
    const warn=()=>{if(run===epoch)stage.replaceChildren(element('p','sv-error','图像暂时无法载入，可切换其他机位。'));};
    if(p.kind!=='sphere'||!supportedTexture){
      if(p.kind==='sphere')badge.textContent='全景展开图 · '+p.date;
      const slot=element('div','sv-photo-slot');stage.append(slot);
      release=flatPhoto(slot,p.kind==='sphere'?{...p,url:p.smallUrl||p.url}:p,badge,warn);
      compare.hidden=!(renderComparison&&getPhotoPose&&(p.track==='jinyang-streets'||p.comparison));
      if(!compare.hidden&&(keepComparison||(startComparing&&run===1)))startComparison();return;
    }
    const pano=element('div','sv-sphere');stage.append(pano,badge);
    try{
      const library=await loadPlayer();
      if(run!==epoch||!root.isConnected)return;
      const localYaw=bearing=>((bearing-p.northOffset+540)%360)-180;
      const hotSpots=[];
      for(const [delta,label] of [[-1,'上一站'],[1,'下一站']]){
        const target=group[i+delta];
        if(!target?.calibration)continue;
        const meters=distance(p,target);
        const bearing=Math.atan2(target.x-p.x,p.z-target.z)*180/Math.PI;
        hotSpots.push({type:'info',cssClass:'sv-waypoint',
          yaw:localYaw(bearing),pitch:-Math.atan2(1.68,meters)*180/Math.PI,
          createTooltipFunc(host){
            const btn=control(label+' · '+Math.round(meters)+' 米',event=>{
              event.stopPropagation();
              if(run===epoch)display(target);
            });
            btn.setAttribute('aria-label',label+'，'+target.name+'，相距约 '+Math.round(meters)+' 米');
            for(const type of ['pointerdown','mousedown','touchstart'])btn.addEventListener(type,e=>e.stopPropagation());
            host.append(btn);
          }});
      }
      const initialTarget=startComparing&&run===1?p.targets?.find(t=>t.name==='东方明珠'):null;
      viewer=library.viewer(pano,{type:'equirectangular',autoLoad:true,
        panorama:supportedTexture>=p.width?p.url:p.smallUrl,
        yaw:sight?localYaw(sight.heading*180/Math.PI):(initialTarget?.yaw??p.yaw??0),
        pitch:sight?sight.pitch*180/Math.PI:(initialTarget?.pitch??p.pitch??14),hfov:sight?sight.hfov*180/Math.PI:(initialTarget?.hfov??112),
        minHfov:32,maxHfov:118,hotSpots,
        compass:Number.isFinite(p.northOffset),northOffset:p.northOffset||0,
        showFullscreenCtrl:false,disableKeyboardCtrl:true,escapeHTML:true,
        strings:translateStrings(),ignoreGPanoXMP:true});
      viewer.on('load',()=>{
        if(run!==epoch)return;
        compare.hidden=!(renderComparison&&(p.calibration||p.comparisonPose));
        if(keepComparison||(startComparing&&run===1))startComparison();
      });
      const landmarks=element('div','sv-image-tools');
      for (const target of p.targets || []) {
        landmarks.append(control('看'+target.name,()=>viewer?.lookAt(target.pitch,target.yaw,target.hfov,700)));
      }
      stage.append(landmarks);
      viewer.on('error',()=>{
        if(run!==epoch)return;
        // 没有图形加速时保留原始展开图，并明确投影形式。
        stopComparison();compare.hidden=true;if(viewer){viewer.destroy();viewer=null;}
        stage.replaceChildren();badge.textContent='全景展开图 · '+p.date;
        release=flatPhoto(stage,{...p,url:p.smallUrl||p.url},badge,warn);
      });
    }catch{if(run===epoch){stage.replaceChildren();badge.textContent='全景展开图 · '+p.date;release=flatPhoto(stage,{...p,url:p.smallUrl||p.url},badge,warn);}}
  }
  select.onchange=()=>display(points.find(p=>p.track===select.value));
  cues.onchange=()=>{const point=group.find(p=>p.id===cues.value);if(point)display(point);};
  jump.oninput=()=>display(group[Number(jump.value)]);
  const keyHandler = e => {
    if(!root.isConnected || e.target.closest('select,input') || e.altKey || e.ctrlKey || e.metaKey)return;
    const direction={ArrowUp:1,ArrowRight:1,KeyW:1,ArrowDown:-1,ArrowLeft:-1,KeyS:-1}[e.code];
    if(!direction)return;
    e.preventDefault();e.stopPropagation();if(!e.repeat)step(direction);
  };
  document.addEventListener('keydown',keyHandler,true);
  const nearest=state&&Number.isFinite(state.x)?points.reduce((best,p)=>distance(state,p)<distance(state,best)?p:best):points[0];
  await display(points.find(p=>p.id===initialId)||nearest);
  return () => {
    epoch++;stopComparison();release();viewer?.destroy();viewer=null;
    document.removeEventListener('keydown',keyHandler,true);
    root.remove();
  };
}
