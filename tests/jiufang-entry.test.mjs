import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gatePoint,gateView} from '../public/src/world/jiufang-gate.js';
import {boundsOfParcel,baiduPosition} from '../public/src/ui/jiufang-guide.js';
import {mapProjection} from '../public/src/ui/travel-map.js';
import {worldToWgs} from '../public/src/ui/coordinates.js';
const file=path=>readFile(new URL('../public/data/'+path,import.meta.url));
test('757 弄入口的相机朝向门内，门房和门牌分别落在进门左、右',()=>{
  const gate={id:'757',p:[7584,-1519],inward:[-1,0]};
  assert.deepEqual(gatePoint(gate,-4,1),[7583,-1515]);
  assert.deepEqual(gatePoint(gate,6,1),[7583,-1525]);
  const pose=gateView(gate);
  assert.ok(pose.x>gate.p[0]&&Math.sin(pose.heading)<-.98);
  const url=new URL(baiduPosition(pose)),[lon,lat]=worldToWgs(pose.x,pose.z);
  assert.equal(url.searchParams.get('coord_type'),'wgs84');
  assert.equal(url.searchParams.get('location'),lat.toFixed(7)+','+lon.toFixed(7));
});
test('九街坊局部地图的点击与绘制投影相同，远方的照片不会把门口缩小',()=>{
  const ring=[[7266,-1889],[7852,-1889],[7852,-1407],[7266,-1407]];
  const bounds=boundsOfParcel(ring),world={meta:{bounds:{minX:0,minZ:-2400,maxX:9000,maxZ:900}}};
  const focus=mapProjection(720,420,world,{},{full:true,bounds,photoPoints:[{x:0,z:0}]});
  const point=[7520,-1535],screen=focus.xy(point);
  assert.deepEqual(focus.world(...screen),point);
  assert.ok(focus.scale>mapProjection(720,420,world,{},{full:true}).scale*6);
});
test('757 弄的字、石材和分弄号牌全部封在同一米制 GLB 中',async()=>{
  const bytes=await file('jiufang-gate/gate757.glb');
  assert.equal(bytes.toString('utf8',0,4),'glTF');
  const d=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  for(const glyph of '九街坊'){
    const node=d.nodes.find(n=>n.name===glyph);
    assert.ok(node&&node.scale.every(v=>v>.2&&v<1.5));
  }
  assert.ok(d.images.length>=7&&d.images.every(img=>Number.isInteger(img.bufferView)&&!img.uri));
  assert.ok(d.materials.some(m=>m.name==='分弄号牌'));
});