import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';

const publicRoot=new URL('../public/',import.meta.url);
const data=JSON.parse(await readFile(new URL('data/streetview/index.json',publicRoot)));
const world=JSON.parse(await readFile(new URL('data/world.json',publicRoot)));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('所有离线机位具有独立编号、本地影像、逐图署名和拍摄日期',async()=>{
  assert.ok(data.points.length>=300);
  assert.equal(new Set(data.points.map(p=>p.id)).size,data.points.length);
  const routes=new Set(data.tracks.map(t=>t.id));
  for(const p of data.points){
    assert.ok(routes.has(p.track));
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(p.date));
    assert.ok(p.author&&p.license&&p.source.startsWith('https://')&&p.licenseUrl.startsWith('https://'));
    assert.ok(p.url.startsWith('/data/streetview/'));
    assert.ok((await stat(new URL(p.url.slice(1),publicRoot))).size>1000);
    if(p.kind==='sphere'){
      assert.equal(p.width,p.height*2);
      assert.ok((await stat(new URL(p.smallUrl.slice(1),publicRoot))).size>1000);
    }else assert.equal(p.kind,'photo');
  }
});
test('三处球形全景以多地标校准到真实天桥中心线，保留原上传定位',()=>{
  const spherical=data.points.filter(p=>p.track==='circle'&&p.kind==='sphere');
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
test('街面连拍保留采集顺序，路程与前进方向均由相邻机位计算',()=>{
  let total=0;
  const tracks=data.tracks.filter(t=>t.sequenceTrack);
  assert.ok(tracks.length>=7);
  for(const track of tracks){
    const pts=data.points.filter(p=>p.track===track.id);
    assert.ok(pts.filter(p=>p.cue).length>=3);
    assert.ok(pts.every(p=>p.kind==='photo'));
    let sum=0;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      assert.equal(a.sequence,b.sequence);
      assert.ok(b.sequenceIndex>a.sequenceIndex);
      const meters=distance(a,b);
      assert.ok(meters>2&&meters<=40);
      const heading=Math.atan2(b.x-a.x,a.z-b.z);
      assert.ok(Math.abs(Math.atan2(Math.sin(heading-a.travelHeading),Math.cos(heading-a.travelHeading)))<1e-5);
      sum+=meters;
    }
    assert.equal(track.meters,Math.round(sum));
    assert.ok(track.medianSpacing<22);
    total+=sum;
  }
  assert.ok(total>5000);
});
test('外滩原生球图按相机原坐标定位，并由浦东三栋天际线地标核定方向',()=>{
  const frame=data.points.find(p=>p.id==='ph-shanghai-bund');
  assert.equal(frame.kind,'sphere');
  assert.equal(frame.license,'CC0 1.0');
  assert.equal(frame.walkable,false);
  assert.ok(frame.x<world.meta.bounds.minX);
  const {eyeY,platformHeight,cameraHeightEstimate,platformWay}=frame.comparisonPose;
  assert.equal(platformWay,'w160033736');
  assert.equal(platformHeight,3.5);
  assert.ok(cameraHeightEstimate>1&&cameraHeightEstimate<2.1);
  assert.equal(eyeY,platformHeight+cameraHeightEstimate);
  const anchors=frame.comparisonPose.controls;
  assert.ok(anchors.length>=3);
  for(const anchor of anchors){
    const [x,z]=anchor.target;
    const bearing=Math.atan2(x-frame.x,frame.z-z)*180/Math.PI;
    assert.ok(Math.abs(bearing-frame.northOffset-anchor.yawDegrees)<.4);
  }
});
