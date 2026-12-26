import {playPreview} from './tone-preview.js';
import {renderTrack} from './synth.js';

// Dry audition, starting at the first attack, with no transport changes.
export function audition(player,config,events,samples={}){
  const rate=24000,mix=new Float32Array(rate*6);
  const offset=Math.min(...events.map(e=>e.beat));
  const notes=events.filter(e=>e.beat-offset<config.bpm/10).map(e=>({...e,beat:e.beat-offset}));
  for(const i of new Set(notes.map(e=>e.track))){
    const data=renderTrack(config,notes,i,rate,mix.length,samples[i]);
    for(let j=0;j<data.length;j++)mix[j]+=data[j];
  }
  return playPreview(player,mix,rate,()=>{});
}
