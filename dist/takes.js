import {compose} from './compose.js';
import {validChords} from './chords.js';

export function saveTake(c,track,notes){
  c.copies??={};
  const {voice=track,variation=c.variations[track]}=c.copies[track]??{};
  const keys=[...new Set(['beat','length','note','velocity',...notes.flatMap(Object.keys)])].filter(k=>k!=='track');
  c.copies[track]={voice,variation,keys,rows:notes.map(e=>keys.map(k=>e[k]??null))};
}
export function changeChords(project,song,chords,replace=false){
  const next=structuredClone(project),c=next.config;
  if(!validChords({...c,chords})||!chords)throw new RangeError('コードを確認してください');
  const changed=new Set(Array.from({length:c.bars},(_,i)=>i).filter(i=>String(c.chords?.[i])!==String(chords[i])));
  if(!changed.size)return next;
  if(Object.keys(chords).length)c.chords=structuredClone(chords);
  else delete c.chords;
  // Copies (including hand edits) are absolute. Opt in only for native voices.
  if(replace){
    const score=compose({...c,copies:undefined});
    for(const i of [1,2,4]){
      if(c.copies?.[i]?.voice!==i)continue;
      const keep=song.events.filter(e=>e.track===i&&!changed.has(Math.floor(e.beat/4)));
      const insert=score.events.filter(e=>e.track===i&&changed.has(Math.floor(e.beat/4)));
      saveTake(c,i,[...keep,...insert].sort((a,b)=>a.beat-b.beat));
    }
  }
  return next;
}
