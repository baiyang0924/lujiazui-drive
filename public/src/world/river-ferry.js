import * as T from '../../vendor/three.module.js'
import { GeometryBatch, box, beam, polygon } from './geometry.js'

const metal = '#dddcd0', rail = '#d4d4c9'
function line(batch, a, b, r = .045, color = rail) { beam(batch, a, b, r, color, 6) }
function profile(batch, shape, y, color) {
  polygon(batch, shape, [], y, color)
}
function deckEdge(batch, ring, low, high, color) {
  for (let i = 0; i < ring.length; i++) {
    const [x,z] = ring[i], [xx,zz] = ring[(i+1)%ring.length]
    batch.quad([x,low,z],[xx,low,zz],[xx,high,zz],[x,high,z],color)
  }
}
function photoSide(group, file, low, high, rear, fore, width, topRear = rear, topFore = fore) {
  const map = new T.TextureLoader().load(new URL('../../data/river-water/' + file + '.webp',import.meta.url).href)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const face = new GeometryBatch()
  for (const side of [-1,1]) {
    const x = side*width
    face.quad([x,low,rear],[x,low,fore],[x,high,topFore],[x,high,topRear],'#ffffff')
  }
  face.finish(group,new T.MeshLambertMaterial({map,side:T.DoubleSide}),file)
}

export function createFerry() {
  const group = new T.Group(), body = new GeometryBatch()
  group.name = '沿映射航线往返的示意渡船'
  const hull=[[-3.3,-15.3],[3.3,-15.3],[4.3,-12.8],[4.55,-9.4],[4.55,8.3],[4.05,11.8],[2.7,14.5],[1.2,15.5],[0,15.8],[-1.2,15.5],[-2.7,14.5],[-4.05,11.8],[-4.55,8.3],[-4.55,-9.4],[-4.3,-12.8]]
  for(let i=0;i<hull.length;i++){
    const [x,z]=hull[i],[xx,zz]=hull[(i+1)%hull.length]
    body.quad([x*.82,-.55,z*.96],[xx*.82,-.55,zz*.96],[xx,.81,zz],[x,.81,z],'#353a37')
  }
  deckEdge(body,hull,.81,1.39,'#c6c8bb')
  deckEdge(body,hull,.74,.92,'#565a54')
  profile(body,hull,1.39,'#969d91')

  // A solid forward saloon and open aft balconies match the photographed double-decker.
  box(body,0,1.36,.65,7.72,2.30,21.7,metal)
  photoSide(group,'ferry-lower',1.37,3.67,-10.19,11.50,3.88)
  const mainDeck=[[-3.55,-13.88],[3.55,-13.88],[4.03,-11.6],[4.03,9.7],[3.15,12.2],[1.6,13.8],[-1.6,13.8],[-3.15,12.2],[-4.03,9.7],[-4.03,-11.6]]
  profile(body,mainDeck,3.84,'#bcc0b4')
  deckEdge(body,mainDeck,3.68,3.86,'#5d6869')
  const upper=[[ -3.43,-.68],[3.43,-.68],[3.43,8.05],[2.35,10.0],[-2.35,10.0],[-3.43,8.05]]
  profile(body,upper,6.42,'#c9cbbd')
  photoSide(group,'ferry-upper',3.90,6.42,-.68,8.42,3.45,-.05,7.4)
  for(const side of [-1,1]){
    const x=side*3.43
    body.triangle([x,3.9,8.41],[x,6.42,7.39],[x,3.9,12.9],metal)
    body.quad([x,3.86,-4.7],[x,3.86,-.67],[x,6.4,-.04],[x,6.14,-3.3],metal)
    for(const [y,back,front,xx] of [[1.43,-14.3,-9.85,4.0],[3.88,-13.45,-3.1,3.75]]){
      for(const h of [.35,.69,1.0])line(body,[side*xx,y+h,back],[side*xx,y+h,front],.037)
      for(let z=back;z<=front;z+=1.5)line(body,[side*xx,y,z],[side*xx,y+1,z],.045)
    }
    line(body,[x,3.92,-12.0],[x,6.12,-11.65],.055)
    line(body,[x,3.92,-7.6],[x,6.21,-7.1],.055)
    for(const [z,h] of [[-5.5,4.51],[-12,2.03]])for(let i=0;i<14;i++){
      const r=.33,a=i*Math.PI/7,b=(i+1)*Math.PI/7
      line(body,[side*3.80,h+r*Math.sin(a),z+r*Math.cos(a)],[side*3.80,h+r*Math.sin(b),z+r*Math.cos(b)],.082,i%4===0?'#ebe4d2':'#b26140')
    }
  }
  // Light aft shade, raised bridge, slanted windscreens, white signal mast.
  const aftRoof=[[-3.5,-13.2],[3.5,-13.2],[3.67,-1.8],[3.44,.05],[-3.44,.05],[-3.67,-1.8]]
  profile(body,aftRoof,6.24,'#d3d3c6');deckEdge(body,aftRoof,6.13,6.24,'#9ca6a0')
  const bridge=[[-2.18,-.35],[2.18,-.35],[2.48,3.74],[1.85,5.08],[-1.85,5.08],[-2.48,3.74]]
  deckEdge(body,bridge,6.43,7.94,metal);profile(body,bridge,7.97,'#e1dfcf')
  for(const side of [-1,1]){
    body.quad([side*2.35,6.76,.3],[side*2.47,6.77,3.49],[side*2.44,7.68,3.30],[side*2.28,7.68,.18],'#596c73')
    body.quad([side*2.48,6.72,3.78],[side*1.82,6.72,5.10],[side*1.56,7.65,4.99],[side*2.44,7.65,3.80],'#4f6066')
  }
  body.quad([-1.78,6.70,5.1],[1.78,6.70,5.1],[1.61,7.64,5.09],[-1.61,7.64,5.09],'#51656b')
  line(body,[0,7.94,1.68],[0,10.92,.47],.115,'#ddded4')
  line(body,[-.84,9.67,.93],[.84,9.67,.93],.049)
  box(body,-.62,10.17,.65,1.24,.14,.24,'#a9b2ad')
  body.finish(group,new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:16}),'轮渡双层客舱、驾驶台和开放尾甲板')
  return group
}
