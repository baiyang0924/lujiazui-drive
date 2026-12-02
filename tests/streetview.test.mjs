import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';

const publicRoot=new URL('../public/',import.meta.url);
const data=JSON.parse(await readFile(new URL('data/streetview/index.json',publicRoot)));
const world=JSON.parse(await readFile(new URL('data/world.json',publicRoot)));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('55 个实拍机位都带可读取的本地影像、逐图署名和有效拍摄日期',async()=>{
  assert.equal(data.points.length,55);
  assert.equal(new Set(data.points.map(p=>p.id)).size,55);
  for(const p of data.points){
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(p.date));
    assert.ok(p.author&&p.license&&p.source.startsWith('https://')&&p.licenseUrl.startsWith('https://'));
    assert.ok(p.url.startsWith('/data/streetview/'));
    assert.ok((await stat(new URL(p.url.slice(1),publicRoot))).size>1000);
    if(p.kind==='sphere')assert.ok((await stat(new URL(p.smallUrl.slice(1),publicRoot))).size>1000);
  }
});
test('三处球形全景以多地标校准到真实天桥中心线，保留原上传定位',()=>{
  const spherical=data.points.filter(p=>p.kind==='sphere');
  assert.equal(spherical.length,3);
  for(const p of spherical){
    assert.deepEqual([p.width,p.height],[7776,3888]);
    assert.ok(p.calibration.anchors.length>=5);
    assert.ok(p.calibration.rmsDegrees<3.5);
    assert.ok(distance(p,p.captureCoordinates)>45);
    const bridge=world.roads.find(r=>r.id===p.bridgeWayId);
    assert.ok(bridge.bridge);
    const distances=bridge.points.slice(1).map((b,i)=>{
      const a=bridge.points[i],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.min(1,Math.max(0,((p.x-a[0])*dx+(p.z-a[1])*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(p.x-a[0]-t*dx,p.z-a[1]-t*dz);
    });
    assert.ok(Math.min(...distances)<.02);
  }
});
test('三条街面实拍走廊保留原序列顺序与实际采集点距离',()=>{
  let sum=0;
  for(const track of ['ring','avenue','south']){
    const pts=data.points.filter(p=>p.track===track);
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      assert.equal(a.sequence,b.sequence);
      assert.ok(b.sequenceIndex>a.sequenceIndex);
      assert.ok(distance(a,b)>25&&distance(a,b)<60);
      sum+=distance(a,b);
    }
  }
  assert.ok(sum>2100&&sum<2200);
});
