// These viewpoints aim the game camera at an identified entrance. The source photo keeps its own heading metadata.
export function jinyangViewpoints(points,features){
  const edge=features.mall.commercialEdge;
  function storefront(meters){
    for(let i=1;i<edge.length;i++){
      const a=edge[i-1],b=edge[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!len)continue;
      if(meters<len)return [a[0]+(b[0]-a[0])*meters/len,a[1]+(b[1]-a[1])*meters/len];
      meters-=len;
    }
    return edge.at(-1);
  }
  const shopTargets=new Map([['jinyang-mall',68],['jinyang-mall-door',90],['jinyang-mall-arc',101],['jinyang-post',117]]);
  return points.map(p=>{
    if(p.gameCamera)return {...p,...p.gameCamera,cleanView:true,hint:p.caption};
    const destination=features.gates.find(g=>g.photo===p.id)?.p||(shopTargets.has(p.id)?storefront(shopTargets.get(p.id)):null);
    const heading=destination?Math.atan2(destination[0]-p.x,p.z-destination[1]):p.heading??p.travelHeading??0;
    const number=Number(p.id.match(/exit-(\d+)$/)?.[1]);
    const entrance=features.exits.find(e=>e.number===number)?.viewpoint;
    if(entrance){
      const {x,z,heading,tilt,fov}=entrance;
      return {...p,x,z,heading,tilt,fov,hfovDegrees:2*Math.atan(Math.tan(fov*Math.PI/360)*4/3)*180/Math.PI,
        hint:p.caption,cleanView:true};
    }
    return {...p,heading,hint:p.caption,cleanView:true,fov:66,tilt:-.055};
  });
}
