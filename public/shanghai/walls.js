// Registered at a different display pixel ratio per zoom level to keep window bays in metres.
const names=['brick','sand','balcony','office','glass','low','service']
const ids=['buildings-3d','parts-3d']
function material(zoom) {
  const id=name=>'wall-'+name+'-'+zoom
  const varied=['in',['slice',['to-string',['get','id']],-1],['literal',['0','2','4','6','8','a','c','e']]]
  const h=['to-number',['get','height'],3.2]
  const cls=['coalesce',['get','class'],'']
  return ['image',['case',
    ['in',cls,['literal',['industrial','warehouse','shed','garage']]],id('service'),
    ['in',cls,['literal',['school','hospital','civic','education']]],id('low'),
    ['in',cls,['literal',['office','commercial','retail']]],['case',varied,id('glass'),id('office')],
    ['==',cls,'residential'],['case',['>',h,40],id('balcony'),varied,id('brick'),id('sand')],
    ['>',h,55],['case',varied,id('office'),id('glass')],
    ['>',h,24],['case',varied,id('balcony'),id('brick')],
    varied,id('sand'),id('low')]]
}
export async function installPhotoWalls(map) {
  const res=await fetch(new URL('./data/facade-swatches.webp',import.meta.url))
  if(!res.ok)throw new Error('外墙照片样本读取失败')
  const image=await createImageBitmap(await res.blob()), tile=document.createElement('canvas')
  tile.width=tile.height=128
  const context=tile.getContext('2d',{willReadFrequently:true})
  const preview=document.createElement('canvas'), small=preview.getContext('2d')
  for(let i=0;i<names.length;i++){
    context.drawImage(image,i*128,0,128,128,0,0,128,128)
    const pixels=context.getImageData(0,0,128,128)
    for(let z=14;z<=20;z++){
      let swatch=pixels
      if(z<17){
        preview.width=preview.height=2**(z-11)
        small.drawImage(image,i*128,0,128,128,0,0,preview.width,preview.height)
        context.drawImage(preview,0,0,128,128)
        context.fillStyle='rgba(179,189,181,'+(.13*(17-z))+')';context.fillRect(0,0,128,128)
        swatch=context.getImageData(0,0,128,128)
      }
      map.addImage('wall-'+names[i]+'-'+z,swatch,{pixelRatio:2**(19-z)})
    }
  }
  image.close()
  const pattern=['step',['zoom'],material(14)]
  for(let z=15;z<=20;z++)pattern.push(z,material(z))
  let active=false
  function toggle(){
    const next=map.getZoom()>=14.35
    if(next===active)return
    active=next
    for(const id of ids)map.setPaintProperty(id,'fill-extrusion-pattern',active?pattern:null)
  }
  map.on('zoomend',toggle);toggle()
}
