// Usage: node tools/verify-portable.cjs <clean extraction> [available port] [proof directory]
const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT || 'playwright-core');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const folder=process.argv[2],port=Number(process.argv[3]||44373),base='http://127.0.0.1:'+port;
const reportDir=process.argv[4] || fs.mkdtempSync(path.join(os.tmpdir(),'shanghai-offline-'));
fs.mkdirSync(reportDir,{recursive:true});
const sys=process.env.SystemRoot;
const env={...process.env,LUJIAZUI_PORT:String(port),LUJIAZUI_NO_OPEN:'1',BAIDU_MAP_AK:'',AMAP_KEY:''};
for(const k of Object.keys(env))if(k.toLowerCase()==='path')delete env[k];
env.Path=path.join(sys,'System32');
const cmd=path.join(sys,'System32','cmd.exe');
const assert=(condition,why)=>{if(!condition)throw Error(why)};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const report={standalone:folder,hostname:'127.0.0.1',blocked:[],errors:[],checks:{},atlasPacks:0};
  assert(fs.existsSync(path.join(folder,'先读我.txt')),'No package');
  for(const dependency of ['node.exe','py.exe','python.exe']){
    const r=require('node:child_process').spawnSync(path.join(sys,'System32','where.exe'),[dependency],{env,cwd:folder,windowsHide:true});
    assert(r.status!==0,'Unexpected runtime '+dependency);
  }
  const server=spawn(cmd,['/d','/c','start.bat'],{cwd:folder,env,stdio:['ignore','pipe','pipe'],windowsHide:true});
  let output='';server.stdout.on('data',d=>output+=d.toString());server.stderr.on('data',d=>output+=d.toString());
  let browser;
  try{
    let ready=false;
    for(let n=0;n<65;n++){
      try{const res=await fetch(base+'/local-settings');if(res.ok){const cfg=await res.json();assert(!cfg.panoKey&&!cfg.photos.length,'Private settings found');ready=true;break;}}catch{}
      if(server.exitCode!==null)throw Error('Launcher exited '+server.exitCode+' '+output);
      await pause(250);
    }
    assert(ready,'No local server '+output);
    const owner=execFileSync(path.join(sys,'System32','WindowsPowerShell','v1.0','powershell.exe'),[
      '-NoProfile','-Command','(Get-CimInstance Win32_Process -Filter "ParentProcessId='+server.pid+'").Name'
    ],{windowsHide:true,encoding:'utf8'}).trim();
    assert(/powershell.exe/i.test(owner),'Unexpected fallback '+owner);report.server=owner;
    for(const [key,uri,type] of [['boundary','/shanghai/data/boundary.geojson','application/geo+json'],['bridge','/data/bridge-structures/dragon-profile.bin','application/octet-stream']]){
      const res=await fetch(base+uri);assert(res.ok&&res.headers.get('content-type').includes(type),uri+' '+res.status);
      const bytes=await res.arrayBuffer();assert(bytes.byteLength>100,uri+' empty');
      report.checks[key]=bytes.byteLength;
    }
    for(const asset of ['/data/jinyang/world.json','/data/jinyang/canopy.json','/data/jinyang-places/views.json','/data/jinyang-places/credits.html','/vendor/map-vector.js','/data/jiufang-gate/gate757.glb','/data/jiufang-survey/survey.json','/data/jiufang-facades/facades.json','/data/jiufang-streets/views.json','/data/jiufang-online.json','/data/jiufang-roadfix/views.json','/data/jiufang-retail/views.json']){
      const r=await fetch(base+asset);
      assert(r.ok&&(await r.arrayBuffer()).byteLength>100,'Missing user-facing Jinyang or streamed map data '+asset);
    }
    const c=await fetch(base+'/shanghai/data/index.json').then(r=>r.json());
    for(const file of [c.packs[0],c.packs[Math.floor(c.packs.length/2)],c.packs.at(-1)]){
      const r=await fetch(base+'/shanghai/data/packs/'+file);assert(r.ok&&r.headers.get('content-type').includes('application/octet-stream'),'Pack MIME '+file);assert((await r.arrayBuffer()).byteLength>100,'Empty pack');
    }
    const daylight=await fetch(base+'/vendor/textures/daylight-rgba16.bin');
    assert(daylight.ok&&(await daylight.arrayBuffer()).byteLength===512*256*8,'Missing HDR daylight binary');
    console.log('PowerShell-only start.bat and binary resources passed');
    browser=await chromium.launch({executablePath:process.env.TRAVEL_CHROMIUM||undefined,headless:true,args:[
      '--use-angle=d3d11','--disable-background-networking','--disable-quic','--proxy-server=http://127.0.0.1:9',
      '--proxy-bypass-list=localhost;127.0.0.1','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'
    ]});
    const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    const packURLs=new Set();
    await context.route(/^https?:\/\//,async route=>{
      const u=new URL(route.request().url());
      if(u.origin===base)return route.continue();
      report.blocked.push(u.hostname);return route.abort('internetdisconnected');
    });
    function observe(page){
      page.setDefaultTimeout(75000);
      page.on('pageerror',e=>report.errors.push(e.message));
      page.on('response',r=>{
        const u=new URL(r.url());
        if(u.pathname.includes('/data/packs/')&&r.ok())packURLs.add(u.pathname);
        if(u.origin===base&&r.status()>=400&&u.pathname!=='/favicon.ico')report.errors.push(u.pathname+' '+r.status());
      });
    }
    const page=await context.newPage();observe(page);
    await page.goto(base,{waitUntil:'domcontentloaded'});
    const blocked=await page.evaluate(async()=>{try{await fetch('https://example.invalid/offline-probe');return false;}catch{return true;}});
    assert(blocked,'Network filter failed');report.probeBlocked=report.blocked.includes('example.invalid');report.blocked=[];
    await page.getByRole('button',{name:'走进金杨九街坊'}).click();
    await page.waitForFunction(()=>document.body.dataset.view==='play');
    await page.keyboard.press('v');await page.getByRole('link',{name:'打开门口实拍 ↗'}).waitFor();
    report.checks.jiufangGate=await page.getByRole('link',{name:'打开门口实拍 ↗'}).getAttribute('href');
    await page.keyboard.press('Escape');
    await page.goto(base+'/?view=compare&point=jiufang-kfc-front');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>=1280&&document.querySelector('.sv-rebuild-status')?.hidden);
    report.checks.kfcComparison=await page.locator('.sv-info').innerText();
    await page.goto(base+'/?view=compare&point=jiufang-minxing-board');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>=1280&&document.querySelector('.sv-rebuild-status')?.hidden);
    report.checks.jiufangComparison=await page.locator('.sv-info').innerText();
    await page.goto(base);await page.getByRole('button',{name:'走进东昌路'}).click();await page.waitForFunction(()=>document.body.dataset.view==='play');
    report.checks.dongchang=true;console.log('Dongchang normal HUD reached');
    await page.keyboard.press('v');await page.getByLabel('切换实拍街段').selectOption('dongchang');
    await page.getByLabel('跳到沿途认路点').selectOption({label:'东泰路路名牌'});await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>=1280);
    const before=await page.locator('.sv-info').innerText();await page.getByRole('button',{name:/下一机位/}).click();
    assert(await page.locator('.sv-info').innerText()!==before,'No street progression');report.checks.street=before;
    await page.getByLabel('切换实拍街段').selectOption('jinyang-streets');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.complete && document.querySelector('.sv-flat')?.naturalWidth>700);
    report.checks.jinyangPhoto=await page.locator('.sv-info').innerText();
    await page.getByLabel('切换实拍街段').selectOption('bund-sphere');await page.getByRole('button',{name:'同向三维对照'}).click();
    await page.getByRole('button',{name:'看陆家嘴三件套'}).click();await page.waitForFunction(()=>{const c=document.querySelector('.sv-rebuild-canvas');return c?.width>100&&document.querySelector('.sv-rebuild-status')?.hidden});
    report.checks.sphere=await page.locator('.sv-badge').innerText();console.log('Dongchang sequence and Bund 360 comparison passed');
    const atlas=await context.newPage();observe(atlas);
    await atlas.goto(base,{waitUntil:'domcontentloaded'});await atlas.getByRole('link',{name:/浏览上海全市建筑/}).click();
    await atlas.waitForFunction(()=>document.querySelector('#district')?.options.length>=17&&document.querySelector('#status')?.textContent.includes('点选建筑'));
    await atlas.locator('#bridgeTours h2').waitFor();await atlas.waitForTimeout(600);
    await atlas.getByRole('button',{name:'全市总览'}).click();await atlas.waitForFunction(()=>document.querySelector('#status').textContent.includes('全市路网'));
    await atlas.locator('#district').selectOption({label:'青浦区'});await atlas.waitForFunction(()=>document.querySelector('#status').textContent.includes('青浦区'));
    await atlas.getByRole('button',{name:'查看街区近景'}).click();await atlas.waitForTimeout(1800);
    const rect=await atlas.locator('#map').boundingBox();let selected=false;
    for(const x of [.61,.58,.65,.68,.51,.77]){for(const y of [.52,.47,.60,.65,.43]){
      await atlas.mouse.click(rect.width*x,rect.height*y);if(await atlas.locator('#picked').isVisible()){selected=true;break;}
    }if(selected)break;}
    assert(selected,'Could not pick any rendered building');report.checks.district=await atlas.locator('#status').innerText();
    report.checks.feature=(await atlas.locator('#details').innerText()).slice(0,160);
    report.checks.districts=await atlas.locator('#district option').count()-1;
    assert(report.checks.districts===16&&report.checks.feature.includes('轮廓'),'Missing geographic building data');
    report.atlasPacks=packURLs.size;console.log('Verified local packs', [...packURLs]);assert(packURLs.size>=2&&[...packURLs].some(u=>u.includes('/buildings-'))&&[...packURLs].some(u=>u.includes('/transportation-')),'No building/road tile payloads');
    await atlas.screenshot({path:path.join(reportDir,'offline-atlas.jpg'),quality:85});
    await page.screenshot({path:path.join(reportDir,'offline-sphere.jpg'),quality:85});
    assert(!report.errors.length&&!report.blocked.length,JSON.stringify({errors:report.errors,external:report.blocked}));
    await browser.close();browser=null;
    execFileSync(process.execPath,[path.join(folder,'tools','qa-travel-browser.cjs'),base],{env:process.env,windowsHide:true,stdio:'inherit',timeout:300000});
    report.checks.crossDistrictTravel=['desktop','touch'];
    fs.writeFileSync(path.join(reportDir,'verified.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }finally{
    if(browser)await browser.close();
    if(server.exitCode===null){
      try{execFileSync(path.join(sys,'System32','taskkill.exe'),['/PID',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}catch{}
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});



