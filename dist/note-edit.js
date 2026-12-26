import {partCount,isArcade} from './project.js';

const pitches=Array.from({length:128},(_,i)=>127-i);
function instrument(project,i){
  const c=project.config,voice=c.copies?.[i]?.voice??i;
  if(!project.samples?.[i]){
    if(voice===8)return [76,75,70,69,57,56,55,54,52,50,48,47,43,41,40,37,35];
    if(voice===3)return isArcade(c.genre)?[51,49,46,45,42,39,38,36]:[49,46,42,39,38,36];
  }
  return pitches;
}

// Keep existing pitches reachable after a recorded sample is detached.
export function lanes(project,i,song){
  const rows=instrument(project,i);
  if(!song||rows.length===128)return rows;
  const previous=song.events.filter(e=>e.track===i).map(e=>e.note);
  return [...new Set([...rows,...previous])].sort((a,b)=>b-a);
}

export const tick=1/960;
export const clamp=(v,max,min=0)=>Math.max(min,Math.min(max,v));
export function bounded({beat,note,length},end){
  if(![beat,note,length].every(Number.isFinite))throw new RangeError('数値を入力してください');
  beat=clamp(beat,end-tick);
  return {beat,note:clamp(Math.round(note),127),length:clamp(length,end-beat,Math.min(tick,end-beat))};
}

// Index within the part, so even two identical attacks are independently editable.
// A null index inserts, a null value removes. Keep all synthesis metadata.
export function editNote(project,song,i,index,value){
  const notes=song.events.filter(e=>e.track===i);
  if(!Number.isInteger(i)||i<0||i>=partCount(project.config)||
    (index!==null&&(!Number.isInteger(index)||!notes[index])))throw new RangeError('対象外の音符');
  let selected=null;
  if(value===null){
    if(index===null)throw new RangeError('音符を選択してください');
    notes.splice(index,1);
  }else{
    const patch=bounded(value,song.bars*4);
    const old=index===null?{velocity:.75}:notes[index];
    if(!lanes(project,i,song).includes(patch.note))throw new RangeError('未対応の打楽器');
    if(Object.keys(patch).every(k=>old[k]===patch[k]))return null;
    const event={...old,...patch};
    if(index===null)notes.push(event);
    else notes[index]=event;
    notes.sort((a,b)=>a.beat-b.beat);
    selected=notes.indexOf(event);
  }
  return {next:writeNotes(project,i,notes),selected};
}

export function writeNotes(project,i,notes){
  const next=structuredClone(project),c=next.config;
  c.copies??={};
  const {voice=i,variation=c.variations[i]}=c.copies[i]??{};
  const keys=[...new Set(['beat','length','note','velocity',...notes.flatMap(Object.keys)])].filter(k=>k!=='track');
  c.copies[i]={voice,variation,keys,rows:notes.map(e=>keys.map(k=>e[k]??null))};
  return next;
}
