// Usage: node tools/qa-jiufang-browser.cjs http://127.0.0.1:4173 [screenshot-directory]
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT||'playwright-core');
const origin=new URL(process.argv[2]||'http://127.0.0.1:4173').origin;
const directory=process.argv[3];
async function main(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.TRAVEL_CHROMIUM||undefined,args:['--use-angle=d3d11']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    page.setDefaultTimeout(80000);
    // Simulate a computer without internet while allowing its loopback web server.
    await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{get:()=>false}));
    const problems=[];
    page.on('pageerror',e=>problems.push(e.message));
    page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))problems.push(r.status()+' '+r.url());});
    page.on('console',m=>{if(m.type()==='error'&&/shader|webglprogram/i.test(m.text()))problems.push(m.text());});
    await page.route(/^https?:/,r=>new URL(r.request().url()).origin===origin?r.continue():(problems.push(r.request().url()),r.abort()));
    async function photograph(name,clean=false){
      if(!directory)return;
      fs.mkdirSync(directory,{recursive:true});
      let style;if(clean)style=await page.addStyleTag({content:'body>*:not(#scene){visibility:hidden!important}'});
      await page.screenshot({path:path.join(directory,name+'.jpg'),quality:91});
      if(style)await style.evaluate(s=>s.remove());
    }
    async function position(){
      await page.locator('#panoBtn').click();
      const href=await page.getByRole('link',{name:/在百度地图打开/}).getAttribute('href');
      const [lat,lon]=new URL(href).searchParams.get('location').split(',').map(Number);
      await page.keyboard.press('Escape');
      return [(lon-121.498)*111320*Math.cos(31.2405*Math.PI/180),(31.2405-lat)*110540];
    }
    await page.goto(origin);await page.locator('#jiufangBtn').click();
    await page.waitForSelector('body[data-view="play"]');await page.waitForTimeout(700);
    await photograph('jiufang-757-entrance',true);
    await page.keyboard.press('v');assert.match(await page.getByRole('link',{name:'打开门口实拍 ↗'}).getAttribute('href'),/757/);
    await page.keyboard.press('Escape');
    const before=await position();const gate=await page.evaluate(async()=>(await(await fetch('/data/jiufang-survey/survey.json')).json()).gates.find(g=>g.id==='757'));
    const depth=p=>(p[0]-gate.p[0])*gate.inward[0]+(p[1]-gate.p[1])*gate.inward[1];
    assert.ok(depth(before)<-4,'人物应在门外');
    await page.keyboard.down('w');await page.waitForTimeout(5300);await page.keyboard.up('w');
    const after=await position();assert.ok(depth(after)>1,'行人未能穿过757弄人行口 '+depth(after));
    await page.keyboard.press('m');await page.getByRole('button',{name:'查看整个金杨街区'}).waitFor();
    await page.getByRole('button',{name:'查看资料覆盖'}).click();await photograph('jiufang-survey-map');
    const target = await page.evaluate(async () => {
      const [{boundsOfParcel}, {mapProjection}, district, survey, facades] = await Promise.all([
        import('/src/ui/jiufang-guide.js'), import('/src/ui/travel-map.js'),
        ...['jinyang/world.json','jiufang-survey/survey.json','jiufang-facades/facades.json'].map(p=>fetch('/data/'+p).then(r=>r.json()))
      ]);
      const id = 'w742851914';
      const {width,height} = document.querySelector('.map-full').getBoundingClientRect();
      const {xy} = mapProjection(width,height,district,{}, {full:true,bounds:boundsOfParcel(survey.ring)});
      const [x,y] = xy(district.buildings.find(b=>b.id===id).position);
      return {x,y,url:facades.buildings.find(b=>b.id===id).onlineObservation.url};
    });
    await page.locator('.map-full').click({position:{x:target.x, y:target.y}});
    assert.match(await page.getByRole('link',{name:/785 弄现场照片/}).getAttribute('href'),/785/);
    await page.getByRole('button',{name:'在全景中朝向这栋楼'}).click();
    const buildingUrl = await page.getByRole('link',{name:/在百度网页打开全景/}).getAttribute('href');
    const panoField=(url,key)=>new URLSearchParams(new URL(url).hash.slice(1)).get(key);
    assert.equal(panoField(buildingUrl,'panoid'),panoField(target.url,'panoid'));
    assert.ok(Math.abs(Number(panoField(buildingUrl,'heading'))-Number(panoField(target.url,'heading')))<.02);
    await page.keyboard.press('Escape');await page.keyboard.press('m');
    await page.getByRole('button',{name:'查看整个金杨街区'}).click();await page.getByRole('button',{name:'放大九街坊'}).click();
    await page.keyboard.press('Escape');await page.keyboard.press('p');await page.waitForSelector('body[data-view="air"]');
    await page.keyboard.press('p');await page.waitForSelector('body[data-view="play"]');await page.keyboard.press('g');
    await page.waitForFunction(()=>document.querySelector('#mode').textContent.includes('驾驶'));
    for(const [id,photo] of [['jiufang-785','jiufang-785-entrance'],['jiufang-shop','jiufang-shopfront']]){
      await page.goto(origin+'/?view='+id);await page.waitForSelector('body[data-view="play"]');await page.waitForTimeout(450);await photograph(photo,true);
    }
    for (const [spot, photo] of [
      ['jiufang-685','jiufang-685-entrance'],['jiufang-lattice','jiufang-785-wall'],['jiufang-hedge','jiufang-757-wall'],
      ['jiufang-kfc','jiufang-kfc-store'],['jiufang-aldi','jiufang-aldi-store'],
      ['jiufang-market','jiufang-market-lane'],['jiufang-roadfix-mall-crossing','jiufang-mall-crossing'],
      ['jiufang-roadfix-jinkou','jiufang-jinkou-crossing']
    ]) {
      await page.goto(origin+'/?view='+spot);await page.waitForSelector('body[data-view="play"]');
      await page.waitForTimeout(450);await photograph(photo,true);
    }
    await page.locator('#panoBtn').click();
    assert.match(await page.locator('.pano-offline').innerText(),/离线/);
    const official=await page.getByRole('link',{name:/在百度网页打开全景/}).getAttribute('href');
    assert.ok(official.includes('panoid=') && official.includes('panotype=street'));
    await page.getByRole('button',{name:'并排看三维'}).click();
    await page.waitForFunction(()=>document.querySelector('.pano-model canvas').width>200);
    await page.keyboard.press('Escape');
    await page.goto(origin+'/?view=compare&point=jiufang-kfc-front');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>=1280 && document.querySelector('.sv-rebuild-status')?.hidden);
    await photograph('jiufang-kfc-front-comparison');
    await page.goto(origin+'/?view=compare&point=jiufang-roadfix-mall-crossing');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>=1280 && document.querySelector('.sv-rebuild-status')?.hidden);
    await photograph('jiufang-crossing-comparison');
    await page.goto(origin+'/?view=jiufang-air');await page.waitForSelector('body[data-view="air"]');
    await page.waitForTimeout(500);await photograph('jiufang-parcel-overview',true);
    await page.goto(origin+'/?view=compare&point=jiufang-minxing-board');
    await page.waitForFunction(()=>document.querySelector('.sv-flat')?.naturalWidth>0&&document.querySelector('.sv-rebuild-status')?.hidden);
    await photograph('jiufang-highway-comparison');
    await page.getByRole('button',{name:'到三维街面',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#mode').textContent.includes('驾驶'));
    await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w');
    assert.match(await page.locator('#speed').innerText(),/[1-9]/);
    assert.deepEqual(problems,[]);
    console.log('757 弄穿门实测 '+depth(before).toFixed(1)+' → '+depth(after).toFixed(1)+' 米，九街坊地图、原图、无人机、召车、785弄、街铺和高架实拍切驾驶均通过。');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
