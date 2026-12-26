const number=(x,min=0)=>Number.isInteger(x)&&x>=min&&x<=127;
export const layersOf=s=>s.zones??[s];
export const recordings=p=>Object.entries(p.samples??{}).flatMap(([i,s])=>layersOf(s).map(z=>[i,z]));
export function validSample(s){
  const base=z=>typeof z?.id==='string'&&typeof z.name==='string'&&number(z.root)&&typeof z.loop==='boolean';
  if(!s?.zones)return base(s)&&s.zones===undefined;
  return Object.keys(s).length===1&&Array.isArray(s.zones)&&s.zones.length>0&&s.zones.length<=12&&
    s.zones.every(z=>base(z)&&number(z.low)&&number(z.high,z.low)&&number(z.soft,1)&&number(z.loud,z.soft));
}
export function activeBank(p,cache){
  const bank={};
  for(const [i,s] of Object.entries(p.samples??{})){
    const load=z=>({...z,...cache.get(z.id)});
    if(s.zones)bank[i]={zones:s.zones.map(load)};
    else if(cache.has(s.id))bank[i]=load(s);
  }
  return bank;
}
export function selectZone(zones,e){
  const v=Math.min(127,Math.max(1,Math.round(e.velocity*127)));
  return zones.find(z=>z.low<=e.note&&z.high>=e.note&&z.soft<=v&&z.loud>=v);
}
