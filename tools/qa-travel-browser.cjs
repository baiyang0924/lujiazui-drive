// A running local server and Playwright are needed only for this browser check.
// Usage: node tools/qa-travel-browser.cjs http://127.0.0.1:4173 [screenshot-directory]
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT || 'playwright-core');
const origin=new URL(process.argv[2] || 'http://127.0.0.1:4173').origin;
const pictures=process.argv[3];
const key='shanghai-travel-pin-v1';
const fumin={lon:121.4451751,lat:31.2234471}; // Centre of an Overture 富民路 segment outside both detailed districts.

async function verify(browser,mobile) {
  const device=mobile?'phone':'desktop';
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:820},
    hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',serviceWorkers:'block'});
  const external=[], errors=[];
  await context.route(/^https?:/,route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue();
    external.push(route.request().url());return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(45000);
  page.on('pageerror',err=>errors.push(err.message));
  const press=async selector=>mobile?selector.tap():selector.click();
  const button=name=>page.getByRole('button',{name,exact:true});
  const readPin=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const openMap=async()=>{
    if(mobile)await press(page.locator('#miniBtn'));
    else await page.keyboard.press('m');
    await page.locator('.map-full').waitFor();
  };
  async function capture(name) {
    if(pictures)await page.screenshot({path:path.join(pictures,name+'-'+device+'.jpg'),type:'jpeg',quality:85});
  }
  try {
    await page.goto(origin+'/?view=dongchang');
    await page.waitForSelector('body[data-view="play"]');await openMap();
    await press(button('地图选点'));await press(button('取消选点'));
    if(!mobile){
      // The normal click handlers must still be usable immediately after selection is cancelled.
      const mapHits=await page.evaluate(async()=>{
        const [{mapProjection},{insideRing},world,index]=await Promise.all([
          import('/src/ui/travel-map.js'),import('/src/player/collision.js'),
          fetch('/data/world.json').then(r=>r.json()),fetch('/data/streetview/index.json').then(r=>r.json())]);
        const r=document.querySelector('.map-full').getBoundingClientRect();
        const {xy}=mapProjection(r.width,r.height,world,{}, {full:true,photoPoints:index.points});
        const photos=index.points.map(p=>xy([p.x,p.z]));
        const building=world.buildings.map(b=>{
          const ring=b.footprint,mid=ring.reduce(([x,y],[a,c])=>[x+a/ring.length,y+c/ring.length],[0,0]);
          return insideRing(...mid,ring) ? xy(mid) : null;
        }).find(p=>p && photos.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>18));
        return {photo:photos[0],building};
      });
      await page.locator('.map-full').click({position:{x:mapHits.photo[0],y:mapHits.photo[1]}});
      await page.getByRole('heading',{name:'实景认路',exact:true}).waitFor();
      await press(page.locator('#closeBtn'));await openMap();
      await press(button('查看资料覆盖'));
      await page.locator('.map-full').click({position:{x:mapHits.building[0],y:mapHits.building[1]}});
      await page.waitForFunction(()=>!document.querySelector('.coverage-detail strong').textContent.includes('建筑轮廓'));
      await press(button('返回认路地图'));
    }
    await press(button('地图选点'));
    const rect=await page.locator('.map-full').boundingBox();
    const x=rect.x+rect.width*.48,y=rect.y+rect.height*.58;
    if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
    await button('传送到街面').waitFor();const core=await readPin();
    assert.ok(core.lon>121.47&&core.lon<121.52&&core.lat>31.22&&core.lat<31.27);
    await press(page.getByRole('link',{name:'打开全市地图'}));
    await page.waitForURL('**/shanghai/index.html?pin=1');await page.locator('.travel-map-marker').waitFor();
    assert.deepEqual(await readPin(),core);
    await press(button('精细街区总览'));
    await page.waitForFunction(()=>[...document.querySelectorAll('.detail-area-label')].filter(n=>!n.hidden).length===2);
    await page.waitForFunction(()=>document.querySelector('.detail-distance').textContent.includes('公里'));
    await capture('travel-area-overview');
    for(const name of ['进入陆家嘴街面','进入金杨街面'])assert.ok(await page.getByRole('link',{name}).isVisible());
    await press(button('地图选点'));await press(page.locator('.travel-entry summary'));
    await page.getByRole('textbox',{name:'WGS84 经度, 纬度'}).fill([fumin.lon,fumin.lat].join(','));
    await press(button('保存坐标'));assert.deepEqual(await readPin(),fumin);
    await press(button('无人机俯瞰'));await page.waitForURL('**/?view=travel&**');
    await page.waitForSelector('body[data-view="air"]');await page.locator('#flightReadout:not(:empty)').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('mode'),'drone');await capture('travel-fumin-drone');
    await press(page.locator('#landDrone'));await page.waitForSelector('body[data-view="play"]');
    assert.deepEqual(await readPin(),fumin);
    await press(page.locator('#summonBtn'));await page.waitForFunction(()=>document.querySelector('#mode').textContent.includes('驾驶'));
    await capture('travel-fumin-drive');await openMap();
    assert.ok((await page.locator('.travel-status').innerText()).includes(fumin.lon.toFixed(6)));
    await press(button('传送到街面'));await page.waitForURL(url=>url.searchParams.get('mode')==='walk');
    await page.reload();await page.waitForSelector('body[data-view="play"]');await openMap();
    assert.deepEqual(await readPin(),fumin);await press(button('清除标记'));
    await page.reload();await page.waitForSelector('body[data-view="play"]');await openMap();
    assert.equal(await readPin(),null);assert.ok(await button('传送到街面').isHidden());
    await press(page.getByRole('link',{name:'打开全市地图'}));
    await button('地图选点').waitFor();assert.equal(await page.locator('.travel-map-marker').count(),0);
    await press(page.getByRole('link',{name:'进入金杨街面'}));await page.waitForSelector('body[data-view="play"]');await openMap();
    assert.ok((await page.locator('#modalKicker').innerText()).includes('金杨'));
    await press(button('地图选点'));await press(button('标记地图中心'));
    await button('传送到街面').waitFor();
    const jinyang=await readPin();assert.ok(jinyang.lon>121.56&&jinyang.lon<121.60);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log(device+': core pin → city overview → Fumin drone, landed, summoned car → restore and clear → Jinyang');
  } finally {await context.close();}
}

async function main(){
  const browser=await chromium.launch({executablePath:process.env.TRAVEL_CHROMIUM||undefined,
    headless:true,args:['--use-angle=d3d11']});
  try {await verify(browser,false);await verify(browser,true);}finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
