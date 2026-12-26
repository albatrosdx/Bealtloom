import {renderTrack} from './synth.js';

import {playbackEvents} from './time.js';
export function timedEvents(config,song){
  if(!config.transitions?.length)return playbackEvents(config,song);
  const extra=config.transitions.map(({kind,beat,length})=>({transition:kind,beat,length,track:-1}));
  return playbackEvents(config,{...song,events:song.events.concat(extra)});
}

export function peaks(data, n=2048) {
  const bins=new Float32Array(n);
  for(let i=0;i<n;i++){
    const end=Math.floor((i+1)*data.length/n);
    let peak=0, sum=0;
    const from=Math.floor(i*data.length/n);
    for(let j=from;j<end;j+=3){
      const v=Math.abs(data[j]);
      peak=Math.max(peak,v);
      sum+=v*v;
    }
    bins[i] = peak*.3 + Math.sqrt(sum*3/(end-from))*.7;
  }
  return bins;
}

if(typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope){
  self.onmessage=({data:{config, song, indexes, rate, samples:bank={}}})=>{
    const length=Math.round(rate*song.duration);
    const events=timedEvents(config,song);
    for(const i of indexes){
      const samples=renderTrack(config,events,i,rate,length,bank[i]);
      const wave=peaks(samples);
      self.postMessage({i,samples,wave},[samples.buffer,wave.buffer]);
    }
  };
}

