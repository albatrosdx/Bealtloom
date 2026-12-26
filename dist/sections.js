import {plans} from './plans.js';
import {structure} from './arcade-score.js';
import {isArcade} from './project.js';
import {secondsAt} from './time.js';

const permutation=(a,n)=>Array.isArray(a)&&a.length===n&&new Set(a).size===n&&a.every(i=>Number.isInteger(i)&&i>=0&&i<n);
export function validOrder({sectionOrder,genre,bars}){
  return sectionOrder===undefined||permutation(sectionOrder,isArcade(genre)?structure(bars).length:plans[bars]?.length);
}

// Both generated scores and stored takes use the same source-to-destination map.
// Adjacent source sections that stayed together share one uninterrupted span.
function layout(sections,order){
  let start=0;
  const spans=[],result=[],bars=[];
  for(const i of order){
    const s=sections[i],from=s.start*4,end=from+s.bars*4,delta=start*4-from;
    result.push({...s,start});
    for(let j=0;j<s.bars;j++)bars.push(s.start+j);
    if(spans.at(-1)?.end===from)spans.at(-1).end=end;
    else spans.push({from,end,delta});
    start+=s.bars;
  }
  function move(e){
    const {end,delta,from}=spans.find(s=>s.from<=e.beat&&e.beat<s.end);
    const row={...e,beat:e.beat+delta};
    if(e.length!=null)row.length=Math.min(e.length,end-e.beat);
    if(e.cutAt!=null){
      if(e.cutAt<from||e.cutAt>=end)delete row.cutAt;
      else row.cutAt+=delta;
    }
    if(e.riser!=null)row.riser=Math.min(e.riser,e.beat-from);
    return row;
  }
  return {spans,sections:result,bars,move};
}
const byTime=(a,b)=>a.beat-b.beat;
export function arrangeScore({sectionOrder},song){
  if(!sectionOrder)return song;
  const {sections,spans,bars,move}=layout(song.sections,sectionOrder);
  song.sections=sections;
  song.harmony=bars.map(i=>song.harmony[i]);
  song.events=song.events.map(move).sort(byTime);
  if(song.tempos){
    for(const key of ['stops','solos'])song[key]=song[key].map(move).sort(byTime);
    for(const [key,value] of [['tempos','bpm'],['modulations','semitones']]){
      const points=song[key],out=[];
      for(const {from,end,delta} of spans){
        const initial=points.findLast(p=>p.beat<=from)?.[value]??0;
        if(initial!==(out.at(-1)?.[value]??0))out.push({beat:from+delta,[value]:initial});
        for(const p of points)if(p.beat>from&&p.beat<end)out.push({...p,beat:p.beat+delta});
      }
      song[key]=out;
    }
    song.duration=secondsAt(song,song.bars*4);
  }
  return song;
}
function relocatePoints(song,points,spans){
  const at=b=>{
    const [x,v]=points.findLast(([n])=>n<=b)??points[0];
    const [y,w]=points.find(([n])=>n>=b)??points.at(-1);
    const t=n=>secondsAt(song,n);
    return x===y?v:Math.round(v+(w-v)*(t(b)-t(x))/(t(y)-t(x)));
  };
  const out=new Map();
  for(const {from,end,delta} of spans){
    for(const b of [from,end-1])out.set(b+delta,at(b));
    for(const [b,v] of points)if(b>=from&&b<end)out.set(b+delta,v);
  }
  const last=spans.at(-1);
  out.set(last.end+last.delta,at(last.end));
  return [...out].sort(([a],[b])=>a-b);
}
export function reorder(project,song,order){
  if(!permutation(order,song.sections.length))throw new RangeError('区間を確認してください');
  const next=structuredClone(project),c=next.config;
  if(order.every((v,i)=>v===i))return next;
  const {bars,move,spans}=layout(song.sections,order);
  c.sectionOrder=order.map(i=>c.sectionOrder?.[i]??i);
  if(c.sectionOrder.every((v,i)=>v===i))delete c.sectionOrder;
  if(c.chords)c.chords=Object.fromEntries(Object.entries(c.chords).map(([i,p])=>[bars.indexOf(+i),p]));
  // FX and edited notes are already in display order, including imported MIDI,
  // pasted phrases and step edits. Move once at commit, never during playback.
  if(c.transitions)c.transitions=c.transitions.map(e=>{
    const row=move(e);
    // The FX editor requires a quarter-beat minimum. Keep that final sliver
    // inside the same section, even when a cut falls just after the attack.
    if(row.length<.25){
      row.beat=row.beat+row.length-.25;
      row.length=.25;
    }
    return row;
  }).sort(byTime);
  for(const {keys,rows} of Object.values(c.copies??{})){
    for(const row of rows){
      const e=move(Object.fromEntries(keys.map((k,j)=>[k,row[j]])));
      keys.forEach((k,j)=>row[j]=e[k]??null);
    }
    const b=keys.indexOf('beat');
    rows.sort((a,bRow)=>a[b]-bRow[b]);
  }
  for(const lane of Object.values(c.automation??{}))lane.points=relocatePoints(song,lane.points,spans);
  return next;
}
