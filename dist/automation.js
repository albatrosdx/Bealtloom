import {secondsAt} from './time.js';
import {partCount} from './project.js';

// Optional map keyed by zero-based part slot or the shared reverb return.
// Each point is [quarter-note position, percent], including the end downbeat.
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function validAutomation(data,bars,slots){
  return record(data)&&Object.entries(data).every(([key,lane])=>{
    if(key!=='reverb'&&!(String(+key)===key&&Number.isInteger(+key)&&+key>=0&&+key<slots))return false;
    if(!record(lane)||Object.keys(lane).length!==2||typeof lane.enabled!=='boolean')return false;
    const p=lane.points;
    return Array.isArray(p)&&p.length>0&&p.length<=bars*4+1&&p.every((row,i)=>
      Array.isArray(row)&&row.length===2&&row.every(Number.isInteger)&&
      row[0]>=0&&row[0]<=bars*4&&(!i||row[0]>p[i-1][0])&&row[1]>=0&&row[1]<=100);
  });
}

export function timedAutomation(config,song){
  const data=config.automation;
  if(!data)return;
  const lanes={};
  for(const [key,{enabled,points}] of Object.entries(data)){
    if(enabled&&(key==='reverb'||+key<partCount(config)))
      lanes[key]=points.map(([beat,value])=>[secondsAt(song,beat),value/100]);
  }
  if(Object.keys(lanes).length)return lanes;
}
