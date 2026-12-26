import {partCount} from './project.js';
import {saveTake} from './takes.js';

export function humanize(project,song,track,first,last,ms,amount,seed){
  const next=structuredClone(project),c=next.config;
  if(![track,first,last,ms,amount,seed].every(Number.isSafeInteger)||track<0||track>=partCount(c)||
    first<1||last<first||last>song.bars||ms<0||ms>30||amount<0||amount>30||seed<1||seed>9999)
    throw new RangeError('範囲と揺れの値を確認してください');
  if(!ms&&!amount)return next;
  let state=(seed^c.seed^Math.imul(track+1,0x9e3779b9))>>>0;
  const jitter=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2147483648)-1;
  const events=song.events.filter(e=>e.track===track);
  const starts=[...new Set(events.map(e=>e.beat))],offset=new Map();
  // Share timing within each attack. Keep exact downbeats and protect close flams.
  starts.forEach((b,i)=>{
    const bpm=song.tempos?.findLast(t=>t.beat<=b)?.bpm??c.bpm;
    const drift=jitter()*ms*bpm/60000;
    if(b<(first-1)*4||b>=last*4||Number.isInteger(b))return;
    const space=Math.min(.09,(b-(starts[i-1]??0))*.35,((starts[i+1]??last*4)-b)*.35,
      (b%1)*.8,(1-b%1)*.8);
    offset.set(b,Math.trunc(Math.max(-space,Math.min(space,drift))*960)/960);
  });
  // A sustained note from outside the range must not be shortened by an early hit.
  const tails=new Map();
  for(const e of events){
    if(e.beat<(first-1)*4)tails.set(e.note,Math.max(tails.get(e.note)??0,e.beat+e.length));
    else if(offset.has(e.beat)&&e.beat+offset.get(e.beat)<tails.get(e.note))offset.delete(e.beat);
  }
  let changed=false;
  const notes=events.map(e=>{
    if(e.beat<(first-1)*4||e.beat>=last*4)return e;
    const beat=e.beat+(offset.get(e.beat)??0);
    const velocity=amount?Math.min(1,Math.round(e.velocity*(1+jitter()*amount/100)*1e5)/1e5):e.velocity;
    if(beat===e.beat&&velocity===e.velocity)return e;
    changed=true;
    return {...e,beat,velocity,length:Math.min(e.length,song.bars*4-beat)};
  });
  if(changed){
    const seen=new Map();
    for(let i=notes.length-1;i>=0;i--){
      const e=notes[i],after=seen.get(e.note);
      if(after&&after.beat>e.beat&&e.beat+e.length>after.beat&&
        (e.beat!==events[i].beat||after.beat!==events[after.index].beat)){
        if(e.beat>=(first-1)*4)notes[i]={...e,length:after.beat-e.beat};
      }
      seen.set(e.note,{beat:e.beat,index:i});
    }
    saveTake(c,track,notes);
  }
  return next;
}
