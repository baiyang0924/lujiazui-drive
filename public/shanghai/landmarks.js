import * as THREE from '../vendor/three.module.js'
import {GLTFLoader} from '../vendor/model-loaders/GLTFLoader.js'
import {installPhotographicEnvelope} from '../src/world/civic-facades.js'

const credits=new URL('../data/city-models/',import.meta.url)
const towerTypes={swfc:'上海环球金融中心',shanghai:'上海中心大厦',pearl:'东方明珠电视塔',jinmao:'金茂大厦'}
const origin=[121.498,31.2405]
function lighting(scene,renderer){
  scene.add(new THREE.HemisphereLight(0xe2ecf5,0xb0aa95,2.1))
  const key=new THREE.DirectionalLight(0xfff1d5,2.9);key.position.set(-500,970,480);scene.add(key)
  const sky=new THREE.Scene()
  sky.background=new THREE.Color(0xc4d7df)
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(1000,1000),new THREE.MeshBasicMaterial({color:0x858c86}))
  floor.rotation.x=-Math.PI/2;floor.position.y=-5;sky.add(floor)
  const environment=new THREE.PMREMGenerator(renderer)
  const target=environment.fromScene(sky,.1)
  scene.environment=target.texture;environment.dispose();floor.geometry.dispose();floor.material.dispose()
  return target
}
export async function installLandmarkModels(map,lib) {
  const [links,artists,flight]=await Promise.all([
    fetch(new URL('./data/landmark-links.json',import.meta.url)).then(r=>r.json()),
    new GLTFLoader().loadAsync(new URL('artist-landmarks.glb',credits).href),
    new GLTFLoader().loadAsync(new URL('flightgear.glb',credits).href)])
  const scene=new THREE.Scene(),camera=new THREE.Camera(),targets=[]
  for(const site of links){
    const asset=(site.type==='jinmao'?flight:artists).scene
    const root=asset.getObjectByName(towerTypes[site.type])
    if(!root)continue
    root.traverse(node=>{
      if(!node.isMesh)return
      node.userData.site=site;node.frustumCulled=false
      targets.push(node)
      for(const mat of Array.isArray(node.material)?node.material:[node.material]){
        installPhotographicEnvelope(mat)
        if(mat.map)mat.map.anisotropy=4
      }
    })
    scene.add(root)
  }
  if(!targets.length)return ()=>null
  const installed=links.filter(s=>targets.some(t=>t.userData.site===s))
  // Render/pick the models independently, while retaining the original GERS record as their geographic identity.
  for(const [layer,field] of [['buildings-3d','buildingIds'],['parts-3d','partIds'],['building-roof','buildingIds'],['building_part-roof','partIds']]){
    map.setFilter(layer,['!',['in',['get','id'],['literal',installed.flatMap(site=>site[field])]]])
  }
  const anchor=lib.MercatorCoordinate.fromLngLat(origin),scale=anchor.meterInMercatorCoordinateUnits()
  const model=new THREE.Matrix4().set(scale,0,0,anchor.x,0,0,scale,anchor.y,0,scale,0,anchor.z,0,0,0,1)
  let renderer,env,visible=false
  map.addLayer({id:'lujiazui-landmark-models',type:'custom',renderingMode:'3d',
    onAdd(map,gl){
      renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,alpha:true})
      renderer.autoClear=false;env=lighting(scene,renderer);renderer.resetState()
    },
    render(gl,view){
      visible=map.getZoom()>11.2&&map.getBounds().contains(origin)
      if(!visible&&map.getZoom()>11.2)visible=map.getCenter().distanceTo(origin)<2200
      if(!visible)return
      camera.projectionMatrix.fromArray(view.defaultProjectionData.mainMatrix).multiply(model)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      renderer.resetState();renderer.render(scene,camera)
    },
    onRemove(){
      scene.traverse(node=>{node.geometry?.dispose()})
      env?.dispose();renderer?.dispose()
    }
  })
  const ray=new THREE.Raycaster(),a=new THREE.Vector3(),b=new THREE.Vector3()
  map.triggerRepaint()
  return point=>{
    if(!visible)return null
    const rect=map.getCanvas().getBoundingClientRect()
    const x=point.x/rect.width*2-1,y=1-point.y/rect.height*2
    a.set(x,y,-1).applyMatrix4(camera.projectionMatrixInverse)
    b.set(x,y,1).applyMatrix4(camera.projectionMatrixInverse)
    ray.set(a,b.sub(a).normalize())
    return ray.intersectObjects(targets,false)[0]?.object.userData.site||null
  }
}
