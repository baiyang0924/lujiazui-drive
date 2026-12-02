export async function loadStreetDetails(world){
  const load=async name=>{
    const response=await fetch(new URL('../../data/'+name+'.json',import.meta.url));
    if(!response.ok)throw Error('无法读取地区资料 '+name);
    return response.json();
  };
  const [streets,survey,audit,bridges]=await Promise.all([load('street-details'),load('survey-heights'),load('building-audit'),load('skywalks')]);
  world.buildingAudit=audit;
  world.buildings.push(...audit.buildings);
  Object.assign(world,streets);
  world.walkways.push(...bridges.walkways);
  for(const building of world.buildings){
    const entry=survey.heights[building.id];
    if(entry&&building.heightSource==='estimate'){
      building.height=entry.meters;building.heightSource='CNBH 2020';
    }
  }
}
