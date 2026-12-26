// One musical clock for PCM rendering, chart onsets, transport and export.
export function secondsAt(song,beat) {
  const map=song.tempos;
  if(!map?.length)return beat*song.duration/(song.bars*4);
  let t=0;
  for(let i=0;i<map.length;i++){
    const {bpm,beat:start}=map[i];
    if(beat<=start)break;
    t+=(Math.min(map[i+1]?.beat??beat,beat)-start)*60/bpm;
  }
  return t;
}
export const position=(song,beat)=>secondsAt(song,beat)/song.duration;
export const msAt=(song,beat)=>Math.round(secondsAt(song,beat)*1e6)/1e3;
export function playbackEvents(config,song){
  if(!song.tempos?.length)return song.events;
  const map=b=>secondsAt(song,b)*config.bpm/60;
  return song.events.map(e=>{
    const beat=map(e.beat);
    const row={...e,beat,length:map(e.beat+e.length)-beat};
    if(e.cutAt){row.cutAt=map(e.cutAt);row.cutEnd=map(e.cutAt+1)}
    return row;
  });
}
