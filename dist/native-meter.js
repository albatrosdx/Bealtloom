import {stereo} from './master.js';

// Basic playback uses browser nodes, bypassing Mixer. Read a parallel copy
// of the mono faders and the actual stereo sum. Never write to the output.
export function tapNative(ctx,channels,input,report){
  const n=channels.length;
  const split=ctx.createChannelSplitter(2),merge=ctx.createChannelMerger(n+2);
  const reader=ctx.createScriptProcessor(2048,n+2,1);
  const gains=channels.map((_,i)=>Math.max(...stereo(i)));
  const peaks=new Float64Array(n+1);
  let remaining=Infinity,timeout;
  reader.onaudioprocess=({inputBuffer})=>{
    peaks.fill(0);
    for(let i=0;i<n+2;i++){
      const data=inputBuffer.getChannelData(i);
      let peak=0;
      for(let j=0;j<data.length;j++)peak=Math.max(peak,Math.abs(data[j]));
      // Undo the shaper input attenuation and constant-power panning.
      if(i<n)peaks[i]=peak*gains[i];
      else peaks[n]=Math.max(peaks[n],peak*2*Math.SQRT2);
    }
    report(peaks);
    if(--remaining===0)stop();
  };
  channels.forEach((channel,i)=>channel.connect(merge,0,i));
  input.connect(split);
  split.connect(merge,0,n);
  split.connect(merge,1,n+1);
  merge.connect(reader).connect(ctx.destination);
  function stop(){
    if(!reader.onaudioprocess)return;
    clearTimeout(timeout);
    reader.onaudioprocess=null;
    channels.forEach(channel=>channel.disconnect(merge));
    input.disconnect(split);
    split.disconnect();merge.disconnect();reader.disconnect();
  }
  return {
    stop,
    finish(){
      // onended can precede the callback containing the final partial block.
      // Allow one queued block and the tail, even for very short playback.
      remaining=2;
      timeout=setTimeout(stop,500);
    }
  };
}
