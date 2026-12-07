const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT||'playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.TRAVEL_CHROMIUM,args:['--use-angle=d3d11']});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[];page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,550));}});
 await page.route(/^https?:/,r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const origin=process.argv[2]||'http://127.0.0.1:4173',out=process.argv[3];
 await page.goto(origin,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'人物漫游 · 金杨高斯街区'}).click();
 for(const [site,kind] of [['estate','district'],['lifehub','district'],['jiujin','district'],['lifehub','street'],['jiujin','street'],['estate','street']]){
  await page.locator('button[data-site="'+site+'"]').click();await page.locator('button[data-kind="'+kind+'"]').click();
  await page.waitForFunction(()=>document.querySelector('#loading').hidden,{},{timeout:80000});
  await page.waitForTimeout(1500);
  if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,site+'-'+kind+'.jpg'),quality:88});}
  console.log(site,kind,await page.locator('#subject').innerText());
 }
 const before=await page.locator('#model').screenshot();
 await page.mouse.move(620,435);await page.mouse.down();await page.mouse.move(720,420,{steps:8});await page.mouse.up();
 await page.waitForTimeout(550);
 const after=await page.locator('#model').screenshot();
 assert.ok(!before.equals(after),'移动观察位置后画面应产生视差');
 await page.setViewportSize({width:390,height:844});await page.locator('#reset').click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('#walk').click();await page.waitForSelector('body[data-view="play"]',{timeout:100000});
 await page.locator('#splatModeBtn').click();await page.waitForURL('**/splats/index.html?site=estate**');
 await page.waitForFunction(()=>document.querySelector('#loading').hidden,{},{timeout:80000});
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
