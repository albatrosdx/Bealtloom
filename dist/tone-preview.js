import {playbackEvents} from './time.js';
import {renderTrack} from './synth.js';
import {setPiano} from './parts.js';

// Audition the same phrase dry, leaving the project and transport position intact.
export function previewTone(player,config,song,index,piano,done){
  const rate=32000,span=4*config.bpm/60;
  const events=playbackEvents(config,song);
  const start=events.find(e=>e.track===index)?.beat;
  if(start===undefined)return;
  const phrase=events.filter(e=>e.beat>=start&&e.beat<start+span).map(e=>({
    ...e,beat:e.beat-start,cutAt:e.cutAt&&e.cutAt-start,cutEnd:e.cutEnd&&e.cutEnd-start
  }));
  const c={...config,instruments:{...config.instruments}};
  setPiano(c,index,piano);
  return playPreview(player,renderTrack(c,phrase,index,rate,4*rate),rate,done);
}

export function playPreview(player,data,rate,done){
  player.unlock();
  player.pause();
  const ctx=player.ctx,source=ctx.createBufferSource(),level=ctx.createGain();

  let power=0,peak=0;
  for(const x of data){power+=x*x;peak=Math.max(peak,Math.abs(x))}
  level.gain.value=Math.min(.62/peak,.088*Math.sqrt(data.length/power),4);
  source.buffer=ctx.createBuffer(1,data.length,rate);
  source.buffer.copyToChannel(data,0);
  source.connect(level).connect(player.volume);
  source.onended=()=>{level.disconnect();done()};
  source.start();
  return ()=>{
    source.onended=()=>level.disconnect();
    level.gain.setTargetAtTime(0,ctx.currentTime,.004);
    source.stop(ctx.currentTime+.025);
  };
}
