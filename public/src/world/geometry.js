import * as THREE from '../../vendor/three.module.js';

const colors = new Map();
function linearColor(color) {
  if (!colors.has(color)) colors.set(color, new THREE.Color(color));
  return colors.get(color);
}

// 把具有相同材质的路面、幕墙、构件分别写进大缓冲区，避免每扇窗都产生绘制调用。
export class GeometryBatch {
  constructor() {
    this.xyz = [];
    this.rgb = [];
    this.uv = [];
    this.origin(0, 0);
  }
  origin(x, z, angle = 0) {
    this.x = x;
    this.z = z;
    this.sin = Math.sin(angle);
    this.cos = Math.cos(angle);
  }
  vertex(p, color, u, v) {
    this.xyz.push(this.x + p[0] * this.cos + p[2] * this.sin, p[1],
      this.z + p[2] * this.cos - p[0] * this.sin);
    const c = linearColor(color);
    this.rgb.push(c.r, c.g, c.b);
    this.uv.push(u, v);
  }
  triangle(a, b, c, color) {
    this.vertex(a, color, 0, 0);
    this.vertex(b, color, 1, 0);
    this.vertex(c, color, 0, 1);
  }
  quad(a, b, c, d, color, width = 1, height = 1, offset = 0) {
    this.vertex(a, color, 0, offset);
    this.vertex(b, color, width, offset);
    this.vertex(c, color, width, offset + height);
    this.vertex(a, color, 0, offset);
    this.vertex(c, color, width, offset + height);
    this.vertex(d, color, 0, offset + height);
  }
  finish(parent, material, name) {
    if (!this.xyz.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    parent.add(mesh);
    this.xyz = this.rgb = this.uv = null;
    return mesh;
  }
}

export function polygon(batch, outline, holes, y, color) {
  if (!outline || outline.length < 3) return;
  const loops = [outline, ...(holes || [])].map(ring => {
    const points = ring.map(p => new THREE.Vector2(p[0], p[1]));
    if (points.length > 1 && points[0].equals(points.at(-1))) points.pop();
    return points;
  }).filter(ring => ring.length >= 3);
  if (!loops.length) return;
  const triangles = THREE.ShapeUtils.triangulateShape(loops[0], loops.slice(1));
  const points = loops.flat().map(v => [v.x, y, v.y]);
  for (const [a, b, c] of triangles) batch.triangle(points[a], points[c], points[b], color);
}

export function box(batch, x, y, z, w, h, d, color) {
  const a = [x-w/2,y,z-d/2], b = [x+w/2,y,z-d/2];
  const c = [x+w/2,y,z+d/2], e = [x-w/2,y,z+d/2];
  const raised = p => [p[0], p[1]+h, p[2]];
  const top = [a,b,c,e].map(raised);
  for (const [i,p] of [a,b,c,e].entries()) {
    const j = (i+1)%4;
    batch.quad(p, [a,b,c,e][j], top[j], top[i], color);
  }
  batch.quad(top[3],top[2],top[1],top[0],color);
}

export function beam(batch, a, b, radius, color, segments = 6, topRadius = radius) {
  const axis = new THREE.Vector3(b[0]-a[0], b[1]-a[1], b[2]-a[2]).normalize();
  const ref = Math.abs(axis.y) < .9 ? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0);
  const across = new THREE.Vector3().crossVectors(axis,ref).normalize();
  const up = new THREE.Vector3().crossVectors(axis,across);
  const edge = (p,r,i) => {
    const ang = 2*Math.PI*i/segments;
    const u = Math.cos(ang)*r, v = Math.sin(ang)*r;
    return [p[0]+across.x*u+up.x*v, p[1]+across.y*u+up.y*v, p[2]+across.z*u+up.z*v];
  };
  for (let i=0; i<segments; i++) {
    batch.quad(edge(a,radius,i),edge(a,radius,i+1),edge(b,topRadius,i+1),edge(b,topRadius,i),color);
  }
}

export function ring(count, radius, y, rotation = 0, stretch = 1) {
  return Array.from({length:count},(_,i) => {
    const a = i*Math.PI*2/count+rotation;
    return [Math.cos(a)*radius, y, Math.sin(a)*radius*stretch];
  });
}
export function skin(batch, low, high, color) {
  for (let i=0; i<low.length; i++) {
    const j=(i+1)%low.length;
    const w = Math.hypot(low[j][0]-low[i][0],low[j][2]-low[i][2]);
    batch.quad(low[i],low[j],high[j],high[i],Array.isArray(color)?color[i%color.length]:color,
      w/24, (high[i][1]-low[i][1])/25, low[i][1]/25);
  }
}
export function drum(batch, y0, y1, r0, r1, color, count = 16, rotation = 0) {
  const low = ring(count,r0,y0,rotation), high = ring(count,r1,y1,rotation);
  skin(batch,low,high,color);
  const cap = Array.isArray(color) ? color[0] : color;
  for (let i=0; i<count; i++) batch.triangle([0,y1,0],high[(i+1)%count],high[i],cap);
}

export function inside(x,z,ring) {
  let result = false;
  for (let i=0,j=ring.length-1; i<ring.length; j=i++) {
    const [xi,zi]=ring[i], [xj,zj]=ring[j];
    if ((zi>z)!==(zj>z) && x < (xj-xi)*(z-zi)/(zj-zi)+xi) result=!result;
  }
  return result;
}
