import {chorus} from './chorus.js';
import {dimension} from './hypersaw.js';
import {playbackEvents} from './time.js';
import {renderTrack} from './synth.js';
import {setInstrument} from './parts.js';

// Audition the same phrase dry, leaving the project and transport position intact.
export function previewTone(player,config,song,index,tone,done){
  const rate=32000,span=4*config.bpm/60;
  const events=playbackEvents(config,song);
  const start=events.find(e=>e.track===index)?.beat;
  if(start===undefined)return;
  const phrase=events.filter(e=>e.beat>=start&&e.beat<start+span).map(e=>({
    ...e,beat:e.beat-start,cutAt:e.cutAt&&e.cutAt-start,cutEnd:e.cutEnd&&e.cutEnd-start
  }));
  const c={...config,instruments:{...config.instruments}};
  setInstrument(c,index,tone);
  return playPreview(player,renderTrack(c,phrase,index,rate,4*rate),rate,done,{supersaw:chorus,hypersaw:dimension}[tone]);
}

export function playPreview(player,data,rate,done,wide){
  player.unlock();
  player.pause();
  const ctx=player.ctx,source=ctx.createBufferSource(),level=ctx.createGain();
  const side=wide?wide(rate):null;
  source.buffer=ctx.createBuffer(wide?2:1,data.length,rate);
  const left=source.buffer.getChannelData(0),right=wide?source.buffer.getChannelData(1):left;
  let power=0,peak=0;
  for(let i=0;i<data.length;i++){
    const d=side?side(data[i],i)*Math.min(1,(data.length-1-i)/(.008*rate)):0;
    left[i]=data[i]+d;right[i]=data[i]-d;
    power+=data[i]**2+d*d;peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
  }
  level.gain.value=Math.min(.62/peak,.088*Math.sqrt(data.length/power),4);
  source.connect(level).connect(player.volume);
  source.onended=()=>{level.disconnect();done()};
  source.start();
  return ()=>{
    source.onended=()=>level.disconnect();
    level.gain.setTargetAtTime(0,ctx.currentTime,.004);
    source.stop(ctx.currentTime+.025);
  };
}
