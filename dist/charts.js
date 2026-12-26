import {secondsAt,position} from './time.js';
export const difficulties=['EASY','NORMAL','HARD','EXPERT'];
const primary=new Set([0,5,9,10,18]);
const round=t=>Math.round(1e6*t)/1e6;
function candidates(song,levels) {
  const hits=new Map();
  for(const e of song.events){
    if(!(levels[e.track]>0))continue;
    const tick=Math.round(e.beat*960);
    const score=levels[e.track]*e.velocity+(primary.has(e.track)?.65:0)+
      (e.track===3&&[36,38].includes(e.note)?.8:0);
    const existing=hits.get(tick);
    const v={e,score,time:round(secondsAt(song,e.beat)),length:secondsAt(song,e.beat+e.length)-secondsAt(song,e.beat),tick};
    if(!existing||existing.score<score)hits.set(tick,v);
  }
  return [...hits.values()].sort((a,b)=>a.tick-b.tick);
}
function makeNotes(hits,d,duration,bpm){
  // Use the exact onsets we rendered. Keep each hand on one side, including
  // through the entire path of a slide. Delay the first input for readability.
  const min=[Math.max(.368,63/bpm),.216,.123,.076][d],w=[5,4,3,3][d];
  const free=[0,0], notes=[];
  let last=-1,side=0, sustained=0;
  for(const {time,tick,e,length,score} of hits){
    if(time<Math.min(.9,duration*.12)||time>=duration-.15||time-last<min-.000001)continue;
    const grid=tick%960===0?0:tick%480===0?1:tick%240===0?2:3;
    if(grid>d&&time-last<min*2.3)continue;
    if(grid>=2&&score<.58&&time-last<min*1.55)continue;
    if(free[side]>time)side=1-side;
    if(free[side]>time)continue;
    const slot=(e.note+Math.floor(tick/960))%(9-w);
    const lane=side*8+slot;
    const n={time,lane,width:w,type:'tap'};
    const hold=Math.min(.86,length,duration-time-.11);
    if(d>0&&hold>=.23&&notes.length%5===2&&free[1-side]<=time){
      n.duration=round(hold);
      n.type=d>=2&&sustained++%2===1?'slide':'hold';
      if(n.type==='slide')n.endLane=side*8+(slot<3?5:0);
    }else if(d>=2&&notes.length%[1,1,13,9][d]===7&&score>.66)n.type='flick';
    notes.push(n);
    free[side]=time+(n.duration??0)+(n.type==='flick'?.2:.115);
    side=1-side;
    last=time;
  }
  return notes;
}
export function charts(project,song,levels){
  const {title,config}=project, hits=candidates(song,levels);
  const bpm=song.tempos?.[0].bpm??config.bpm;
  const beatMap=Array.from({length:song.bars*4},(_,b)=>({
    time:round(secondsAt(song,b)),period:round(secondsAt(song,b+1)-secondsAt(song,b)),confidence:1
  }));
  const result=difficulties.map((mode,d)=>({
    version:2,title,mode:mode.toLowerCase(),duration:song.duration,bpm,beatOffset:0,beatPeriod:60/bpm,
    beatMap,notes:makeNotes(hits,d,song.duration,bpm)
  }));
  // At certain tempos two spacing constraints snap to the same subdivision.
  // Keep stronger musical accents in each evenly spaced window of the easier chart.
  const strength=new Map(hits.map(h=>[h.time,h.score+(h.tick%960===0?1.1:h.tick%480===0?.4:0)]));
  for(let i=result.length-2;i>=0;i--){
    const a=result[i].notes,n=result[i+1].notes.length;
    if(n<2||a.length<n*.94)continue;
    const keep=Math.max(1,Math.floor(n*.85));
    result[i].notes=Array.from({length:keep},(_,k)=>{
      const lo=Math.floor(k*a.length/keep),hi=Math.floor((k+1)*a.length/keep);
      let best=a[lo];
      for(let j=lo+1;j<hi;j++)if(strength.get(a[j].time)>strength.get(best.time))best=a[j];
      return best;
    });
  }
  return result;
}
export function intensity(song,levels){
  // RMS-style note energy with short decay. Every column represents the
  // same elapsed time, so the scrubber, arrangement and chart line up.
  const bins=new Float32Array(128);
  for(const e of song.events){
    const x=Math.min(127,Math.floor(position(song,e.beat)*128));
    const n=Math.max(1,Math.ceil(position(song,e.beat+e.length)*128)-x);
    const v=(e.velocity*(levels[e.track]??0))**2;
    for(let k=x;k<Math.min(128,x+n);k++)bins[k]+=v/(1+(k-x)*2);
  }
  const a=bins.map((v,i)=>Math.sqrt(v*.6+(bins[i-1]??v)*.2+(bins[i+1]??v)*.2));
  const peak=Math.max(.0001,...a);
  return Array.from(a,v=>v/peak);
}
