const {chromium}=require(process.env.TRAVEL_PLAYWRIGHT||'playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.TRAVEL_CHROMIUM,args:['--use-angle=d3d11']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:760}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const origin=process.argv[2]||'http://127.0.0.1:4173',out=process.argv[3];
  await page.route(/^https?:/,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  // 只在验收页面观察实际控制器，线上不暴露测试接口。
  await page.route('**/splats/walk.js',async r=>{
   const response=await r.fetch();const body=(await response.text()).replace('return {setActive,update,navigate,spawn,', 'window.qaWalk={controller,router,goals,world};return {setActive,update,navigate,spawn,');
   await r.fulfill({response,body});
  });
  const state=()=>page.evaluate(()=>window.qaWalk.controller.getState());
  const ready=()=>page.waitForFunction(()=>document.querySelector('#loading').hidden,null,{timeout:110000});
  async function photo(name){if(out){fs.mkdirSync(out,{recursive:true});await page.waitForTimeout(800);await page.screenshot({path:path.join(out,'人物漫游-'+name+'.jpg'),quality:88});}}
  await page.goto(origin+'/splats/index.html');await ready();await photo('九街坊');
  assert.equal(await page.locator('#walkState').innerText(),'第三人称');
  const start=await state();await page.keyboard.down('w');
  await page.waitForFunction(s=>{const p=qaWalk.controller.getState();return Math.hypot(p.x-s.x,p.z-s.z)>.9},start);
  await page.keyboard.up('w');let s=await state();
  await page.keyboard.press('c');assert.equal((await state()).eyeView,true);await page.keyboard.press('c');
  await page.keyboard.press('m');assert.equal(await page.locator('#walkMapButton.expanded').count(),1);await page.keyboard.press('m');
  await page.locator('[data-kind=district]').click();await ready();await page.locator('[data-kind=walk]').click();await ready();
  assert.ok(Math.hypot(s.x-(await state()).x,s.z-(await state()).z)<.01);
  await page.locator('#reset').click();
  for(const [site,name] of [['lifehub','金桥国际'],['jiujin','久金广场']]){
   const before=await state();await page.locator('[data-site='+site+']').click();
   await page.waitForFunction(()=>document.querySelector('#walkGoal').textContent.includes('沿线约'));
   const after=await state();assert.ok(Math.hypot(after.x-before.x,after.z-before.z)<.01);
   const result=await page.evaluate(site=>{
    const {controller,router,goals}=qaWalk;
    let s=controller.getState();const target=goals[site],p=[s.x,s.z],q=[target.x,target.z];
    const route=router.find(p,q);if(!route)throw Error('未找到路线');
    const meters=router.length(route,p);let steps=0;
    controller.setKey('ShiftLeft',true);controller.setKey('KeyW',true);
    try{
     for(const waypoint of route){
      let stuck=0;
      for(;;){
       s=controller.getState();const dx=waypoint[0]-s.x,dz=waypoint[1]-s.z;
       if(Math.hypot(dx,dz)<.23)break;
       const angle=Math.atan2(dx,-dz)-s.heading;controller.look(Math.atan2(Math.sin(angle),Math.cos(angle))/.0043,0);
       controller.update(1/30);const next=controller.getState();steps++;
       stuck=Math.hypot(next.x-s.x,next.z-s.z)<.005?stuck+1:0;
       if(stuck>8||steps>22000)throw Error('路线受阻 '+JSON.stringify({site,s,waypoint,steps}));
      }
     }
    }finally{controller.setKey('KeyW',false);controller.setKey('ShiftLeft',false);}
    s=controller.getState();return {meters:Math.round(meters),error:Math.hypot(q[0]-s.x,q[1]-s.z),steps};
   },site);
   assert.ok(result.error<.3);console.log(name,result);
   await page.waitForFunction(name=>document.querySelector('#walkNotice').textContent.includes('已到达 '+name),name);
   // 抵达再转身对准门牌，保留人物路线终点。
   await page.evaluate(site=>{
    const {controller,goals}=qaWalk,s=controller.getState(),angle=goals[site].heading-s.heading;
    controller.look(Math.atan2(Math.sin(angle),Math.cos(angle))/.0043,-55);controller.update(.11);
   },site);
   await photo(name);
  }
  const bedCheck=await page.evaluate(()=>{
    const {controller,world}=qaWalk;
    // 从张杨路一侧走向有高差的绿化带，连续前进应停在石缘外。
    const from=[7529,-1960],to=[7529,-1952],heading=Math.atan2(to[0]-from[0],from[1]-to[1]);
    if(!controller.locate(...from,heading))throw Error('绿化带观察点不可用');
    controller.toggleEye();controller.setKey('KeyW',true);
    for(let i=0;i<120;i++)controller.update(1/25);
    controller.setKey('KeyW',false);
    const s=controller.getState(),obstacles=world.landmarkObstacles.filter(b=>b.id?.startsWith('jinyang-bed-'));
    return {approach:s.z-from[1],blocked:world.travelCollision.blocked(...to),free:!world.travelCollision.blocked(s.x,s.z),beds:obstacles.length};
  });
  assert.ok(bedCheck.approach>1&&bedCheck.approach<8&&bedCheck.blocked&&bedCheck.free&&bedCheck.beds>100,JSON.stringify(bedCheck));
  console.log('张杨路绿化带',bedCheck);await photo('张杨路立体绿化带');
  await page.keyboard.press('g');assert.equal((await state()).mode,'drive');
  await page.keyboard.down('w');await page.waitForFunction(()=>qaWalk.controller.getState().speed>.4);await page.keyboard.up('w');
  await page.keyboard.press('f');assert.equal((await state()).mode,'walk');
  await page.setViewportSize({width:390,height:844});await page.locator('#reset').click();
  const pad=page.locator('[data-move=KeyA]'),box=await pad.boundingBox();assert.ok(box);
  s=await state();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
  await page.waitForFunction(s=>Math.hypot(qaWalk.controller.getState().x-s.x,qaWalk.controller.getState().z-s.z)>.5,s);
  await page.mouse.up();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
