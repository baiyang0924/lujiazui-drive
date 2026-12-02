import * as THREE from '../../vendor/three.module.js';

const assetRoot = new URL('../../data/photo-fronts/', import.meta.url);

// An index with a fractional part locates a point on the next edge of the OSM ring.
function onRim(building, index) {
  const ring = building.footprint, i = Math.floor(index), t = index - i;
  const a = ring[i], b = ring[(i + 1) % ring.length];
  return new THREE.Vector2().fromArray(a).lerp(new THREE.Vector2().fromArray(b), t);
}

function shell(group, name, ring, bottom, heights, wallColor, roofColor) {
  const vertices = [], colors = [], wall = new THREE.Color(wallColor), roof = new THREE.Color(roofColor);
  const vertex = (i, y) => [ring[i].x, y, ring[i].y];
  function triangle(a, b, c, color) {
    vertices.push(...a, ...b, ...c);
    for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
  }
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    triangle(vertex(i, bottom), vertex(j, bottom), vertex(j, heights[j]), wall);
    triangle(vertex(i, bottom), vertex(j, heights[j]), vertex(i, heights[i]), wall);
  }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) {
    triangle(vertex(a, heights[a]), vertex(b, heights[b]), vertex(c, heights[c]), roof);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide}));
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}

function raisedWing(group, building, start, end, topA, topB, base, depth, name) {
  const a = onRim(building, start), b = onRim(building, end);
  const length = a.distanceTo(b), back = new THREE.Vector2(b.y - a.y, a.x - b.x).multiplyScalar(depth / length);
  shell(group, name, [a, b, b.clone().add(back), a.clone().add(back)], base,
    [topA, topB, topB, topA], '#ccd1cd', '#bdc4c5');
}

function architecturalTops(group, buildings) {
  const mall = buildings.get('w40779113');
  if (mall) {
    const front = [10.32, 11, 12, 13, 13.75].map(i => onRim(mall, i));
    front.push(new THREE.Vector2(-239.5, 201.8), new THREE.Vector2(-268.7, 160.5));
    shell(group, '正大广场环岛侧高区', front, 21.69, front.map(() => 48), '#ab8b7c', '#b1a998');
    // The upper facade has pale horizontal courses visible on all three photographed faces.
    for (const y of [24, 27.3, 30.6, 33.9, 37.2, 40.5, 43.8, 46.6]) {
      shell(group, '正大广场高区横向石带', front, y, front.map(() => y + .28), '#c6b197', '#c6b197');
      // These courses sit within the corrected roof envelope. Avoid coplanar surfaces.
      const course = group.children.at(-1);
      course.material.polygonOffset = true;
      course.material.polygonOffsetFactor = -.5;
      course.material.polygonOffsetUnits = -1;
      course.castShadow = false;
    }
  }
  const aquarium = buildings.get('w404676268');
  if (aquarium) {
    raisedWing(group, aquarium, 0, 4, 28.0, 9.0, 8.8, 10.5, '水族馆西南斜向翼墙');
    raisedWing(group, aquarium, 2.91, 2, 12.5, 20.9, 9.85, 8.7, '水族馆临街入口翼墙');
  }
  const museum = buildings.get('w803292747');
  if (museum) raisedWing(group, museum, 3.18, 3, 43, 43, 29.8, 11.5, '浦东美术馆广场标志塔');
}

function panelGeometry(building, face, stand = .075) {
  const path = face.path.map(i => onRim(building, i)), distances = [0], normals = [];
  for (let i = 1; i < path.length; i++) {
    const d = path[i].clone().sub(path[i - 1]);
    distances.push(distances.at(-1) + d.length());
    normals.push(new THREE.Vector2(-d.y, d.x).normalize());
  }
  const vertices = [], uv = [], triangles = [], [base, top] = face.elevation;
  for (let i = 0; i < path.length; i++) {
    const normal = (normals[i] ?? normals.at(-1)).clone().add(normals[i - 1] ?? normals[0]).normalize();
    const p = path[i].clone().addScaledVector(normal, stand);
    const u = distances[i] / distances.at(-1);
    vertices.push(p.x, base, p.y, p.x, top, p.y);
    uv.push(u, 0, u, 1);
    if (i > 0) {
      const prev = (i - 1) * 2;
      triangles.push(prev, prev + 2, prev + 3, prev, prev + 3, prev + 1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(triangles);
  shape.computeVertexNormals();
  return shape;
}

function backing(group, building, path, elevation, color, seam, tile) {
  // Wall behind a masked photograph. Cladding colors and joint spacing are taken
  // from the same frontage. Vehicles and pedestrians remain separate from the wall.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, 1.6, 128);
  ctx.fillRect(0, 0, 128, 1.6);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const points = path.map(i => onRim(building, i));
  const width = points.slice(1).reduce((sum, p, i) => sum + p.distanceTo(points[i]), 0);
  map.repeat.set(width / tile[0], (elevation[1] - elevation[0]) / tile[1]);
  const mesh = new THREE.Mesh(panelGeometry(building, {path,elevation}, .042), new THREE.MeshBasicMaterial({map}));
  mesh.name = building.name + ' · 衔接缝板';
  group.add(mesh);
}

function frontageMaterials(group, buildings) {
  const mall = buildings.get('w40779113');
  if (mall) {
    backing(group, mall, [14,13], [.1,11.3], '#b5a795', '#927f6e', [1.7, .87]);
    backing(group, mall, [14,13.73], [11.3,21.7], '#615c71', '#4a475a', [1.4, 1.4]);
    backing(group, mall, [13.43,13.35], [.1,3], '#3a3a37', '#555650', [1.25,2.9]);
  }
  const ifc = buildings.get('w526005642');
  if (ifc) {
    backing(group, ifc, [22,21,20,19], [.1,10.8], '#827857', '#635f4d', [1.55,2.15]);
    backing(group, ifc, [22,21,20,19], [10.8,19.35], '#a4b5b8', '#788d92', [1.8,2.1]);
  }
  const aquarium = buildings.get('w404676268');
  if (aquarium) backing(group, aquarium, [0,4], [.15,9.96], '#b6b8ae', '#8b9694', [1.5,1.5]);
  const museum = buildings.get('w803292747');
  if (museum) backing(group, museum, [4,3], [.1,29.95], '#c7c9c5', '#a2a4a0', [1.2,1.2]);
}

async function addCinemaFront(group, building, samples, loader) {
  if (!building) return;
  const maps = new Map();
  await Promise.all(samples.map(async sample => {
    try {
      const map = await loader.loadAsync(new URL(sample.id + '.webp', assetRoot).href);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      maps.set(sample.id, map);
    } catch { /* A missing crop leaves the underlying frontage visible. */ }
  }));
  function material(key, u, v, color = '#ffffff') {
    const source = maps.get('east-' + key);
    if (!source) return new THREE.MeshBasicMaterial({color});
    const map = source.clone();
    map.repeat.set(u, v);
    map.needsUpdate = true;
    return new THREE.MeshBasicMaterial({map,color});
  }
  const corner = onRim(building,13), other = onRim(building,14);
  const tangent = other.clone().sub(corner).normalize(), normal = new THREE.Vector2(tangent.y, -tangent.x);
  function wall(from,to,low,high,key,width,textureHeight,stand) {
    const path = [from,to], distance = onRim(building,from).distanceTo(onRim(building,to));
    const geometry = panelGeometry(building,{path,elevation:[low,high]},stand);
    const mesh = new THREE.Mesh(geometry,material(key,distance/width,(high-low)/textureHeight));
    mesh.name = '正大广场东墙同面取样 · ' + key;
    group.add(mesh);
  }
  wall(14,13,.07,11.35,'stone',3.7,1.18,.049);
  wall(13.735,13.165,1.05,4.82,'window',4.8,3.77,.054);
  wall(13.735,13.165,5.9,9.4,'window',4.8,3.5,.054);
  wall(13.995,13.008,8.93,10.05,'eave',9.0,1.12,.057);
  wall(13.735,13,11.25,21.56,'brick',2.75,1.4,.05);
  for (const edge of [13.24,13.36,13.48,13.60,13.71]) {
    wall(edge,edge-.051,12.1,20.7,'window',4.48,4.3,.055);
  }
  wall(13.433,13.345,.10,2.25,'door',3.78,2.15,.065);
  const stone = material('planter',2.4,1), hedge = material('hedge',2.8,1);
  const stepStone = material('steps',3.2,1), frame = new THREE.MeshStandardMaterial({color:'#aab2b2',roughness:.44});
  const glass = new THREE.MeshStandardMaterial({color:'#b9ced0',metalness:.22,roughness:.32,transparent:true,opacity:.74});
  const unit = new THREE.BoxGeometry(1,1,1);
  function block(name,from,to,near,depth,y,height,mat) {
    const a = onRim(building,from), b = onRim(building,to);
    const length = a.distanceTo(b), center = a.lerp(b,.5).addScaledVector(normal,near+depth/2);
    const mesh = new THREE.Mesh(unit,mat);
    mesh.name = name;
    mesh.position.set(center.x,y+height/2,center.y);
    mesh.scale.set(depth,height,length);
    mesh.rotation.y = Math.atan2(tangent.x,tangent.y);
    group.add(mesh);
  }
  for (const [a,b] of [[13.19,13.345],[13.437,13.69],[13.75,13.84]]) {
    block('入口外侧石质花池',a,b,.25,.95,.07,.67,stone);
    block('沿街低绿篱',a+.003,b-.003,.32,.81,.74,.54,hedge);
  }
  for (let i=0; i<7; i++) {
    block('影院入口阶梯',13.347,13.433,.12,2.84-i*.345,.08+i*.17,.17,stepStone);
  }
  block('影院玻璃雨篷',13.19,13.655,.07,1.55,6.54,.12,glass);
  block('影院雨篷铝合金前缘',13.19,13.655,1.56,.12,6.48,.23,frame);
  for (let i=0; i<13; i++) {
    const at=13.19+i*.038;
    block('雨篷分格',at,at+.0012,.07,1.55,6.49,.13,frame);
  }
}

export async function addPhotoFronts(scene, world) {
  const name = '陆家嘴实拍立面';
  const existing = scene.getObjectByName(name);
  if (existing) return existing;
  const response = await fetch(new URL('index.json', assetRoot));
  if (!response.ok) throw Error('实拍立面索引读取失败');
  const { faces, sources, samples } = await response.json();
  const buildings = new Map(world.buildings.map(b => [b.id, b]));
  const loader = new THREE.TextureLoader(), group = new THREE.Group();
  group.name = name;
  group.userData.sources = sources;
  architecturalTops(group, buildings);
  frontageMaterials(group, buildings);
  const finishes = addCinemaFront(group,buildings.get('w40779113'),samples ?? [],loader);
  await Promise.all([finishes,...faces.map(async face => {
    const building = buildings.get(face.building);
    if (!building) return;
    let texture;
    try { texture = await loader.loadAsync(new URL(face.id + '.webp', assetRoot).href); }
    catch { return; }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const material = new THREE.MeshBasicMaterial({map:texture, alphaTest:face.hasMask ? .5 : 0, fog:true});
    const mesh = new THREE.Mesh(panelGeometry(building, face), material);
    mesh.name = face.title;
    mesh.userData = { photoFront:face.id, building:face.building, source:sources[face.source],
      additionalSources:(face.additionalSources ?? []).map(id => sources[id]) };
    group.add(mesh);
  })]);
  scene.add(group);
  return group;
}

