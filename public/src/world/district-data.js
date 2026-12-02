export async function loadStreetDetails(world){
  const load=async name=>{
    const response=await fetch(new URL('../../data/'+name+'.json',import.meta.url));
    if(!response.ok)throw Error('无法读取地区资料 '+name);
    return response.json();
  };
  const [streets,survey]=await Promise.all([load('street-details'),load('survey-heights')]);
  Object.assign(world,streets);
  for(const building of world.buildings){
    const entry=survey.heights[building.id];
    if(entry&&building.heightSource==='estimate'){
      building.height=entry.meters;building.heightSource='CNBH 2020';
    }
  }
}
