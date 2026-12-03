// 正常首页、航片分辨率、升降、切换、召车与街面返回。可在断网的离线包上运行。
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT||'playwright-core');
const origin=new URL(process.argv[2]||'http://127.0.0.1:4173').origin;
const out=process.argv[3];
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.TRAVEL_CHROMIUM||undefined,args:['--use-angle=d3d11']});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1000},reducedMotion:'reduce'});
    page.setDefaultTimeout(100000);
    await page.addInitScript(()=>performance.setResourceTimingBufferSize(4096));
    const errors=[],images=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&/shader|webgl/i.test(m.text()))errors.push(m.text());});
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());if(/aerial-ground.*\.jpg$/.test(r.url()))images.add(r.url());});
    await page.route(/^https?:/,r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push(r.request().url()),r.abort()));
    const shot=async name=>{
      if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,name+'.jpg'),quality:93});}
    };
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('#airStartBtn:enabled').waitFor();
    assert.equal(images.size,0);
    await page.locator('#airStartBtn').click();
    await page.waitForSelector('body[data-view="air"]');
    await page.locator('#orthoCredit').waitFor();
    await page.waitForFunction(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('2026-18-')).length>=6);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(850);
    await shot('01-jinqiao-orthophoto');
    await page.locator('#nadirBtn').click();await page.waitForTimeout(300);
    await shot('04-jinqiao-nadir');await page.locator('#nadirBtn').click();
    await page.locator('#orthoToggle').click();
    await page.locator('#orthoCredit').waitFor({state:'hidden'});
    await shot('02-jinqiao-ground-without-photo');
    await page.locator('#orthoToggle').click();
    await page.locator('#orthoCredit').waitFor();
    const before=await page.locator('#flightReadout').innerText();
    await page.keyboard.down('KeyE');await page.waitForTimeout(400);await page.keyboard.up('KeyE');
    assert.notEqual(await page.locator('#flightReadout').innerText(),before);
    await page.locator('#backToStreet').click();await page.waitForSelector('body[data-view="play"]');
    await page.locator('#orthoCredit').waitFor({state:'hidden'});
    await page.locator('#viewpointsBtn').click();
    await page.locator('button.choice').filter({hasText:'久金广场 · 张杨路正门'}).click();
    await page.waitForSelector('body[data-view="play"]');
    await page.locator('#summonBtn').click();
    await page.waitForTimeout(1600);
    await shot('03-jiujin-car');
    await page.goto(origin+'/?view=travel&lon=121.3805&lat=31.649556&mode=drone',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('body[data-view="air"]');
    await page.locator('#nadirBtn').click();
    await page.mouse.move(800,400);await page.mouse.wheel(0,-1800);
    await page.keyboard.down('Shift');await page.keyboard.down('KeyE');
    await page.waitForFunction(()=>Number((document.querySelector('#flightReadout').textContent.match(/高度 (\d+)/)||[])[1])>2250);
    await page.keyboard.up('KeyE');await page.keyboard.up('Shift');
    await page.locator('#cityCredit').waitFor();
    await page.locator('#orthoCredit').waitFor({state:'hidden'});
    const distantReadout=await page.locator('#flightReadout').innerText();
    assert.ok(/高度/.test(distantReadout));
    await page.waitForLoadState('networkidle');
    await shot('05-city-satellite');
    assert.deepEqual(errors,[]);
    console.log('通过：首页载入、离线航拍、图层开关、实际升高、返回街面、商场机位和召车；已载入 '+images.size+' 张航片。');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
