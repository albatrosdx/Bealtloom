import {compose} from './compose.js';
import {partCount} from './project.js';

// Compare pitches and onsets, ignoring small humanization and velocity changes.
function pattern(notes){
  return notes.map(e=>Math.round(e.beat*24)+'/'+e.note).sort().join(',');
}

export function regenerateBars(project,song,track,first,last,attempt=1,previous=[]){
  const {config}=project;
  if(![track,first,last,attempt].every(Number.isInteger)||track<0||track>=partCount(config)||
    first<1||first>last||last>song.bars||attempt<1)throw new RangeError('パートと小節を確認してください');
  const start=(first-1)*4,end=last*4;
  const inside=e=>e.beat>=start&&e.beat<end;
  const original=song.events.filter(e=>e.track===track);
  const before=original.filter(inside);
  const {voice=track,variation=config.variations[track]}=config.copies?.[track]??{};
  const variations=config.variations.slice();
  variations[voice]=variation+attempt;
  // Generate with the original seed and full arrangement, even for a copied voice.
  // A copied instrument may belong to a layer that was since hidden.
  const layers=voice<partCount(config)?config.layers:voice<9?1:3;
  const score=compose({...config,layers,copies:undefined,variations});
  let notes=score.events.filter(e=>e.track===voice&&inside(e))
    .map(e=>({...e,track,length:Math.min(e.length,end-e.beat)}));
  const excluded=new Set(['',pattern(before),pattern(previous)]);
  if(excluded.has(pattern(notes))){
    // Some instruments have fixed rhythms. Re-articulate their accents.
    // In a rest, use the local harmony and the instrument's usual register.
    const base=notes.length?notes:before;
    const accents=base.filter((e,i)=>!i||Math.floor(e.beat/4)!==Math.floor(base[i-1].beat/4));
    if(!accents.length){
      const harmony=[1,2,0].map(id=>score.events.find(e=>e.track===id&&inside(e))).find(Boolean);
      const center=original[0]?.note??60;
      const pitch=harmony?.note??60+config.key;
      const note=[3,8,17,19,23].includes(voice)?original[0]?.note??36:
        Math.max(0,Math.min(127,pitch+12*Math.round((center-pitch)/12)));
      accents.push({beat:start,track,note,length:.4,velocity:.55});
    }
    for(let i=0;i<4;i++){
      const delay=[.5,.75,.25,1][(attempt+i-1)%4];
      const echoes=accents.map(e=>{
        const down=Math.floor(e.beat/4)*4;
        return {...e,beat:down+delay,length:.18,velocity:Math.min(.85,e.velocity*.85)};
      }).filter(e=>!base.some(n=>n.note===e.note&&Math.abs(e.beat-n.beat)<.04));
      notes=[...base,...echoes].sort((a,b)=>a.beat-b.beat);
      if(!excluded.has(pattern(notes)))break;
    }
    // A dense roll can already occupy every accent. Omit one hit.
    if(excluded.has(pattern(notes))){
      for(let i=0;i<base.length;i++){
        notes=base.filter((_,j)=>j!==(attempt+i)%base.length);
        if(!excluded.has(pattern(notes)))break;
      }
    }
    // Keep retriggers from producing overlapping MIDI notes.
    const starts=new Map();
    notes=notes.map(e=>({...e}));
    for(let i=notes.length-1;i>=0;i--){
      const e=notes[i],limit=starts.get(e.note)??end;
      if(limit>e.beat)e.length=Math.min(e.length,limit-e.beat);
      starts.set(e.note,e.beat);
    }
  }
  const events=[...original.filter(e=>!inside(e)),...notes].sort((a,b)=>a.beat-b.beat);
  const keys=[...new Set(events.flatMap(Object.keys))].filter(k=>k!=='track');
  const next=structuredClone(project);
  next.config.copies??={};
  next.config.copies[track]={voice,variation,keys,rows:events.map(e=>keys.map(k=>e[k]??null))};
  return {next,notes};
}
