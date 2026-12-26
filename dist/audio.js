import {loopRange} from './loop.js';
import {partCount,baseCount} from './project.js';
import {renderTrack} from './synth.js';
import {peaks,timedEvents} from './renderer.js';
import {CompactStem,Mixer,Monitor,stereo,PAN,limit,cubic} from './master.js';
import {tapNative} from './native-meter.js';
export {stereo,limit};

export const RATE=44100;
// The compact, sparse PCM bank is duplicated between the main thread and
// the audio thread. Lower its rate only for arrangements with many frames.
export function renderingRate(config,seconds,count,small=false){
  if(!config.pro)return RATE;
  const frames=seconds*count;
  const budget=small?62e6:88e6;
  return [RATE,32000,24000,22050].find(rate=>rate*frames<=budget)??16000;
}
function compact(buffer){
  if(buffer.chunks)return buffer;
  const data=new Float32Array(buffer.length);
  buffer.copyFromChannel(data,0,0);
  return new CompactStem(data,buffer.sampleRate??RATE);
}
const clamp=x=>Math.max(0,Math.min(1,x));
function ramp(node,level,ctx){
  node.gain.setTargetAtTime(level,ctx.currentTime,.008);
}
const yieldForUI=()=>new Promise(resolve=>setTimeout(resolve,0));

export class Player {
  constructor(update){
    this.update=update;
    this.stems=[];
    this.waves=[];
    this.offset=0;
    this.master=.8;
    this.levels=Array(baseCount).fill(1);
    this.loop=false;
    this.playing=false;
    this.duration=0;
    this.busTicket=0;
    this.sent=[];
  }
  unlock(){
    if(!this.ctx){
      const ctx=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      const post=ctx.createWaveShaper();
      // StereoPanner performs constant-power panning. Undo its center
      // attenuation in the transfer function before soft peak limiting.
      const input=this.preLimit=ctx.createGain();
      input.gain.value=.5;
      post.curve=Float32Array.from({length:8193},(_,i)=>limit((i/4096-1)*2*Math.SQRT2));
      this.volume=ctx.createGain();
      this.volume.gain.value=this.master;
      input.connect(post).connect(this.volume).connect(ctx.destination);
      this.channels=PAN.slice(0,9).map((p,i)=>{
        const g=ctx.createGain(),pan=ctx.createStereoPanner();
        g.gain.value=this.levels[i]??0;pan.pan.value=p;
        g.connect(pan).connect(input);
        return g;
      });
    }
    if(this.ctx.state!=='running') this.ctx.resume().catch(()=>this.update('error'));
  }
  async initBus(){
    const ctx=this.ctx;
    const notify=({kind,ticket,time,peaks})=>{
      if(this.sources!=='bus'||ticket!==this.busTicket)return;
      if(kind==='peaks'){this.onPeaks?.(peaks);return}
      if(kind==='started'){this.started=time;return}
      if(kind==='ended'){
        this.sources=null;this.playing=false;this.offset=0;
        this.update('transport');
      }
    };
    try{
      await ctx.audioWorklet.addModule(new URL('./master.js',import.meta.url));
      const node=new AudioWorkletNode(ctx,'beatloom-monitor',{
        numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]
      });
      node.port.onmessage=e=>notify(e.data);
      node.connect(this.volume);
      this.send=m=>node.port.postMessage(m);
      this.monitor=node;
    }catch{
      // Embedded webviews may not expose AudioWorklet. Keep processing
      // local, with exactly the same DSP and timeline in the fallback.
      const bus=new Monitor(ctx.sampleRate,notify);
      const node=ctx.createScriptProcessor(2048,0,2);
      node.onaudioprocess=e=>bus.output(e.outputBuffer.getChannelData(0),
        e.outputBuffer.getChannelData(1),e.playbackTime||ctx.currentTime);
      node.connect(this.volume);
      this.send=m=>bus.message(m);
      this.monitor=node;
    }
  }
  sendStem(i){
    if(this.sent[i]===this.stems[i])return;
    this.send({kind:'stem',i,stem:compact(this.stems[i])});
    this.sent[i]=this.stems[i];
  }
  startBus(){
    const ticket=++this.busTicket;
    this.sources='bus';this.started=Infinity;
    this.busReady??=this.initBus();
    this.busReady.then(()=>{
      if(ticket!==this.busTicket||this.sources!=='bus')return;
      this.stems.forEach((_,i)=>this.sendStem(i));
      this.started=this.ctx.currentTime+.02;
      this.send({kind:'start',ticket,meter:!!this.onPeaks,levels:this.levels,fx:this.fx,
        smooth:this.customVoices,duration:this.duration,offset:this.offset,loop:this.loop,loopStart:this.loopStart,loopEnd:this.loopEnd,startAt:this.started});
    }).catch(()=>{
      if(ticket!==this.busTicket)return;
      this.busReady=null;this.sources=null;
      this.update('error');
    });
  }
  get time(){
    if(!this.sources)return this.offset;
    const current=this.offset+Math.max(0,this.ctx.currentTime-this.started);
    if(!this.loop)return Math.min(this.duration,current);
    return this.loopStart+(current-this.loopStart)%(this.loopEnd-this.loopStart);
  }
  halt(){
    this.nativeMeter?.stop();this.nativeMeter=null;
    if(!this.sources)return;
    this.offset=this.time;
    if(this.sources==='bus'){
      this.busTicket++;this.send?.({kind:'stop'});this.sources=null;return;
    }
    const t=this.ctx.currentTime;
    for(const {source,fade} of this.sources){
      source.onended=null;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setTargetAtTime(0,t,.004);
      source.stop(t+.024);
    }
    this.sources=null;
  }
  pause(){
    this.halt();this.playing=false;
    this.update('transport');
  }
  play(){
    this.unlock();
    this.playing=true;
    if(this.offset>=this.duration-.001)this.offset=0;
    if(!this.pending&&!this.sources)this.start();
    this.update('transport');
  }
  get useBus(){return !!(this.pro||this.fx||(this.loop&&this.customVoices))}
  start(){
    this.nativeMeter?.stop();this.nativeMeter=null;
    if(this.loop){
      // Use the same frame boundaries as the active playback backend.
      const rate=this.useBus?this.ctx.sampleRate:this.stems[0].sampleRate;
      this.loopStart=Math.round(this.range.start*rate)/rate;
      this.loopEnd=Math.round(this.range.end*rate)/rate;
      this.offset=Math.round(this.offset*rate)/rate;
      if(this.offset<this.loopStart||this.offset>=this.loopEnd)this.offset=this.loopStart;
    }
    if(this.useBus){this.startBus();return}
    const ctx=this.ctx;
    if(this.onPeaks)this.nativeMeter=tapNative(ctx,this.channels.slice(0,this.stems.length),this.preLimit,peaks=>{
      this.onPeaks(peaks);
      if(!this.playing)this.onPeaks([]);
    });
    this.started=ctx.currentTime+.012;
    this.sources=this.stems.map((buffer,i)=>{
      const source=ctx.createBufferSource(),fade=ctx.createGain();
      source.buffer=buffer; source.loop=this.loop;
      if(this.loop){source.loopStart=this.loopStart;source.loopEnd=this.loopEnd}
      source.connect(fade).connect(this.channels[i]);
      fade.gain.value=0;
      fade.gain.setTargetAtTime(1,this.started,.002);
      if(i===0)source.onended=()=>{
        if(this.sources?.[0].source===source){
          this.nativeMeter?.finish();
          this.playing=false;this.sources=null;this.offset=0;
          this.update('transport');
        }
      };
      source.start(this.started,this.offset);
      return {source,fade};
    });
  }
  seek(fraction){
    this.halt();
    this.offset=clamp(fraction)*this.duration;
    this.constrain();
    if(this.playing&&!this.pending){
      if(fraction>=1)this.offset=0;
      this.start();
    }
    this.update('transport');
  }
  constrain(){
    if(this.loop&&(this.offset<this.range.start||this.offset>=this.range.end))this.offset=this.range.start;
  }
  setLoop(enabled,range=this.range){
    this.halt();this.loop=enabled;this.range=range;
    this.constrain();
    if(this.playing&&!this.pending)this.start();
    this.update('transport');
  }
  setMaster(volume){
    this.master=volume;
    if(this.ctx)ramp(this.volume,volume,this.ctx);
  }
  mix(levels,fx){
    this.levels=levels;
    this.fx=fx;
    this.channels?.forEach((g,i)=>ramp(g,levels[i]??0,this.ctx));
    if(this.sources&&this.useBus!==(this.sources==='bus')){
      this.halt();this.start();
    }else if(this.sources==='bus')this.send?.({kind:'mix',levels,fx});
  }
  render(config,song,track=null,samples={}){
    this.halt();
    const count=partCount(config);
    const memory=globalThis.navigator?.deviceMemory;
    const small=memory?memory<=4:/Mobile|Android|iPhone|iPad/i.test(globalThis.navigator?.userAgent??'');
    const rate=renderingRate(config,song.duration,count,small);
    const reuse=track!==null&&track!=='refresh'&&!(config.pro&&track==='layers')&&
      !!config.pro===this.pro&&!this.pending&&!this.failed&&this.duration===song.duration&&
      this.rate===rate&&(track==='layers'||this.stems.length===count);
    this.customVoices=[config.instruments,config.kickTones,config.drumKits,config.transitions?.length?{3:true}:null].some(map=>Object.keys(map??{}).some(i=>+i<count));
    this.pro=!!config.pro;this.rate=rate;
    const all=Array.from({length:count},(_,i)=>i);
    const indexes=!reuse?all:track==='layers'?all.slice(baseCount):[track];
    if(!reuse||track==='layers'){this.sent=[];this.send?.({kind:'clear'})}
    const bank=samples??{};
    this.stopWorkers?.();
    const ticket=this.ticket=Symbol();
    const full=!this.range||(this.range.first===1&&this.range.last===this.song.bars);
    this.song=song;
    this.range=full?loopRange(song):loopRange(song,this.range.first,this.range.last);
    this.duration=song.duration;
    if(track===null||this.offset>=song.duration)this.offset=0;
    this.constrain();
    if(!reuse){this.stems=[];this.waves=[]}
    else{
      this.stems.length=count;
      this.waves.length=count;
      for(const i of indexes){delete this.stems[i];delete this.waves[i]}
    }
    this.pending=this.renderCount=indexes.length;
    this.failed=false;
    if(!indexes.length){
      if(this.playing)this.start();
      this.update('ready');
      return;
    }
    const workers=[];
    this.stopWorkers=()=>{for(const w of workers)w.terminate();workers.length=0};
    const fail=()=>{
      if(ticket!==this.ticket)return;
      this.ticket=null;
      this.stopWorkers();
      this.failed=true;this.playing=false;this.pending=0;
      this.stems=[];this.waves=[];this.sent=[];this.send?.({kind:'clear'});
      this.update('failed');
    };
    const receive=({i,samples,wave})=>{
      if(ticket!==this.ticket)return;
      if(this.pro){
        this.stems[i]=new CompactStem(samples,rate,song.duration);
        if(this.send)this.sendStem(i);
      }else{
        const buffer=new AudioBuffer({numberOfChannels:1,length:samples.length,sampleRate:rate});
        buffer.copyToChannel(samples,0);
        this.stems[i]=buffer;
      }
      this.waves[i]=wave;
      if(--this.pending===0){
        this.stopWorkers();
        if(this.playing)this.start();
        this.update('ready');
      }else this.update('progress');
    };
    const fallback=async()=>{
      this.stopWorkers();
      const missing=indexes.filter(i=>!this.stems[i]);
      this.pending=missing.length;
      const events=timedEvents(config,song);
      for(const i of missing){
        await yieldForUI();
        if(ticket!==this.ticket)return;
        const samples=renderTrack(config,events,i,rate,Math.round(song.duration*rate),bank[i]);
        receive({i,samples,wave:peaks(samples)});
      }
    };
    let retrying=false;
    const retry=()=>{
      if(!retrying&&ticket===this.ticket){retrying=true;fallback().catch(fail)}
    };
    try{
      // Split expensive voices across workers. For unusually long
      // projects keep only one temporary PCM stem in flight.
      const cores=globalThis.navigator?.hardwareConcurrency??2;
      const parallel=indexes.length>=4&&count>baseCount&&song.duration<165&&cores>=4;
      const queues=Array.from({length:parallel?(!small&&cores>=8&&count>9?3:2):1},()=>[]);
      indexes.forEach((i,j)=>queues[j%queues.length].push(i));
      for(const group of queues){
        const worker=new Worker(new URL('./renderer.js',import.meta.url),{type:'module'});
        workers.push(worker);
        worker.onmessage=({data})=>{if(!retrying)try{receive(data)}catch{fail()}};
        worker.onerror=e=>{e.preventDefault();retry()};
        const subset={};
        for(const i of group)if(bank[i])subset[i]=bank[i];
        worker.postMessage({config,song,indexes:group,rate,samples:subset});
      }
    }catch{retry()}
    this.update('loading');
  }
}

// Write stereo PCM in slices to keep memory bounded for long songs and allow
// the browser to repaint. Monitor volume is intentionally independent of export.
export async function makeWav(stems,levels,progress=()=>{},fx){
  if(fx||stems[0].chunks)return renderPCM(stems,levels,progress,fx);
  const len=stems[0].length;
  const parts=[wavHeader(len,2)];
  const chunk=131072;
  // getChannelData can duplicate an entire playing buffer. Reuse a
  // bounded window for each stem, including multi-minute arcade charts.
  const sources=stems.map((stem,i)=>({
    stem, samples:new Float32Array(chunk),
    gains:stereo(i).map(gain=>gain*levels[i])
  }));
  for(let start=0;start<len;start+=chunk){
    const size=Math.min(chunk,len-start);
    for(const {stem,samples} of sources)stem.copyFromChannel(samples,0,start);
    const pcm=new DataView(new ArrayBuffer(size*4));
    for(let j=0;j<size;j++){
      let l=0,r=0;
      for(let k=0;k<sources.length;k++){
        const {samples,gains}=sources[k];
        const v=samples[j];
        l+=gains[0]*v;r+=gains[1]*v;
      }
      pcm.setInt16(4*j,Math.round(limit(l)*32767),true);
      pcm.setInt16(4*j+2,Math.round(limit(r)*32767),true);
    }
    parts.push(new Blob([pcm]));
    if(progress((start+size)/len)===false)throw new DOMException('Cancelled','AbortError');
    await yieldForUI();
  }
  return new Blob(parts,{type:'audio/wav'});
}


function wavHeader(frames,count){
  const header=new DataView(new ArrayBuffer(44)),bytes=count*2;
  const text=(p,s)=>[...s].forEach((c,i)=>header.setUint8(p+i,c.charCodeAt(0)));
  text(0,'RIFF');text(8,'WAVEfmt ');text(36,'data');
  for(const [p,v] of [[4,36+frames*bytes],[16,16],[24,RATE],[28,RATE*bytes],[40,frames*bytes]])header.setUint32(p,v,true);
  for(const [p,v] of [[20,1],[22,count],[32,bytes],[34,16]])header.setUint16(p,v,true);
  return header;
}

// Stems are mono and pre-fader, with no mix effects. Each is aligned at
// sample zero even if its first event comes much later in the song.
export async function makeStemWav(stem,progress=()=>{}){
  const rate=stem.sampleRate??RATE,step=rate/RATE;
  const frames=Math.round((stem.duration??stem.length/rate)*RATE);
  const chunks=[wavHeader(frames,1)],size=262144;
  // Read a short overlap for cubic resampling at every chunk boundary.
  const input=new Float32Array(Math.ceil(size*step)+5);
  for(let pos=0;pos<frames;pos+=size){
    const count=Math.min(size,frames-pos);
    const block=new DataView(new ArrayBuffer(count*2));
    const start=Math.max(0,Math.floor(pos*step)-1);
    input.fill(0);stem.copyFromChannel(input,0,start);
    for(let i=0;i<count;i++){
      const at=(pos+i)*step-start,k=Math.floor(at);
      const sample=step===1?input[k]:cubic(input[k-1]??0,input[k],input[k+1],input[k+2],at-k);
      block.setInt16(2*i,Math.round(32767*Math.min(1,Math.max(-1,sample))),true);
    }
    chunks.push(new Blob([block]));
    if(progress((pos+count)/frames)===false)throw new DOMException('Cancelled','AbortError');
    await yieldForUI();
  }
  return new Blob(chunks,{type:'audio/wav'});
}

async function renderPCM(stems,levels,progress,fx){
  const rate=stems[0].sampleRate??RATE;
  const frames=Math.round((stems[0].duration??stems[0].length/rate)*RATE);
  const chunks=[wavHeader(frames,2)];
  const mixer=new Mixer(stems.map(compact),levels,fx);
  const size=32768,l=new Float32Array(size),r=new Float32Array(size);
  for(let pos=0;pos<frames;pos+=size){
    const n=Math.min(size,frames-pos),block=new DataView(new ArrayBuffer(n*4));
    mixer.read(l,r,RATE,n);
    for(let i=0;i<n;i++){
      block.setInt16(i*4,Math.round(l[i]*32767),true);
      block.setInt16(i*4+2,Math.round(r[i]*32767),true);
    }
    chunks.push(new Blob([block]));
    if(progress((pos+n)/frames)===false)throw new DOMException('Cancelled','AbortError');
    await yieldForUI();
  }
  return new Blob(chunks,{type:'audio/wav'});
}
