import {chorus} from './chorus.js';
import {dimension} from './hypersaw.js';
import {envelope} from './envelope.js';
// Shared by the audio thread, browser compatibility path and offline WAV writer.
// Process at the synthesis rate, then convert the stereo result to the device rate.
export const PAN=[-.04,-.24,0,0,.34,-.41,.45,.19,-.35,-.38,.18,.32,-.27,.15,-.16,
  .35,-.29,-.07,.47,-.55,.14,.32,-.49,.54];
export function stereo(track,width=1){
  const a=((PAN[track]??0)*width+1)*Math.PI/4;
  return [Math.cos(a)*Math.SQRT2,Math.sin(a)*Math.SQRT2];
}
export function limit(x){
  const abs=Math.abs(x);
  return abs < .84 ? x : Math.sign(x)*(.84+.16*Math.tanh((abs-.84)/.16));
}

// Store independent 16-bit blocks with a floating scale factor. Long rests
// allocate no sample memory. The original float buffer can be released as
// soon as this stem leaves the worker.
const BLOCK=8192;
export class CompactStem{
  constructor(data,sampleRate,duration=data.length/sampleRate){
    this.length=data.length;
    this.sampleRate=sampleRate;
    this.duration=duration;
    this.chunks=[];
    for(let pos=0;pos<data.length;pos+=BLOCK){
      const len=Math.min(BLOCK,data.length-pos);
      let peak=0;
      for(let i=0;i<len;i++)peak=Math.max(peak,Math.abs(data[pos+i]));
      if(!(peak>1e-8)){this.chunks.push(null); continue}
      const pcm=new Int16Array(len),scale=peak/32767;
      for(let i=0;i<len;i++)pcm[i]=Math.round(data[pos+i]/scale);
      this.chunks.push({pcm,scale});
    }
  }
  copyFromChannel(dest,channel=0,start=0){
    if(channel!==0)throw new RangeError('Mono stem');
    for(let i=0;i<dest.length&&start<this.length;){
      const block=this.chunks[Math.floor(start/BLOCK)],idx=start%BLOCK;
      const len=Math.min(dest.length-i,BLOCK-idx,this.length-start);
      if(block)for(let j=0;j<len;j++)dest[i+j]=block.pcm[idx+j]*block.scale;
      else dest.fill(0,i,i+len);
      i+=len;start+=len;
    }
  }
}

const cap=(x,min,max)=>Math.max(min,Math.min(max,x));
const db=x=>10**(cap(x??0,-12,12)/20);
const pole=(rate,hz)=>1-Math.exp(-2*Math.PI*hz/rate);
const ease=(rate,time)=>1-Math.exp(-1/(time*rate));
const band=(rate,threshold,attack,release)=>({
  threshold,up:ease(rate,attack),down:ease(rate,release),peak:0
});
// Linked left/right detection in each frequency range keeps the stereo
// image stable when a transient is much louder on just one side.
function compress(b,l,r){
  const amp=Math.max(Math.abs(l),Math.abs(r));
  b.peak+=(amp-b.peak)*(amp>b.peak?b.up:b.down);
  return b.peak<=b.threshold?1:.34+.66*b.threshold/b.peak;
}
const NO_DUCK=new Set([3,8,17,20]);
const QUANTUM=128;
export function cubic(a,b,c,d,t){
  return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)));
}
// Limit after interpolation, leaving a little over 1 dB of headroom on
// mastered output. Interpolated peaks can exceed both neighboring values.
function ceiling(x){
  const v=Math.abs(x);
  return v<=.76?x:Math.sign(x)*(.76+.12*Math.tanh((v-.76)/.12));
}
export class Mixer{
  constructor(stems,levels,fx,offset=0,until=Infinity){
    this.stems=stems;
    const {sampleRate:rate,length}=stems[0];
    this.rate=rate;this.end=length;
    // Block prefetch must not meter or interpolate audio beyond the loop.
    // Retain the original song end for the file fade.
    this.readEnd=Math.min(length,Math.round(until*rate));
    this.pos=Math.round(offset*rate);
    this.low=pole(rate,185);this.hi=pole(rate,3280);
    this.slew=ease(rate,.006);
    this.channels=stems.map((_,i)=>({lo:0,full:0,l:0,r:0,duck:!NO_DUCK.has(i)}));
    this.drumsL=new Float32Array(QUANTUM); this.drumsR=new Float32Array(QUANTUM);
    this.left=new Float32Array(QUANTUM); this.right=new Float32Array(QUANTUM);
    this.fxL=new Float32Array(Math.ceil(rate*.85));
    this.fxR=new Float32Array(this.fxL.length);this.delayPos=0;
    // Unequal, damped delays feed a four-line orthogonal feedback matrix.
    this.room=[.0311,.0373,.0437,.0531].map(t=>new Float32Array(Math.round(t*rate)));
    this.head=[0,0,0,0];this.air=[0,0,0,0];this.damping=pole(rate,4400);
    this.eqL=0;this.eqR=0;this.topL=0;this.topR=0;
    this.bands=[band(rate,.22,.009,.12),band(rate,.19,.006,.09),band(rate,.12,.002,.06)];
    this.power=.16**2;this.recover=ease(rate,1.5);this.attenuate=ease(rate,.09);
    this.gain=1;this.dip=0;this.pump=ease(rate,.002);
    this.configure(levels,fx,true);
    this.index=0;this.size=0;this.phase=0;
    this.prevL=0;this.prevR=0;this.curL=0;this.curR=0;
    this.nextL=0;this.nextR=0;this.farL=0;this.farR=0;this.primed=false;
  }
  configure(levels,fx={},initial=false){
    this.width=cap((fx.width??100)/100,0,1.6);
    this.reverb=cap((fx.reverb??0)/100,0,1);
    this.wet=envelope(fx.automation?.reverb,this.rate);
    this.echo=cap((fx.delay??0)/100,0,1);
    this.duck=levels[3]>0?cap((fx.sidechain??0)/100,0,1):0;
    this.master=!!fx.master;
    this.compress=!!fx.compress;
    const beat=60/cap(fx.bpm??176,60,400);
    this.delay=Math.round(this.rate*beat*.75);
    this.release=ease(this.rate,Math.min(.12,beat*.24));
    this.kicks=(fx.kicks??[]).map(s=>Math.round(s*this.rate)).sort((a,b)=>a-b);
    this.stops=(fx.stops??[]).map(([a,b])=>[Math.round(a*this.rate),Math.round(b*this.rate)]);
    // Section levels ride after the leveller, which would otherwise even them out.
    this.rides=(fx.rides??[]).map(([s,level])=>[Math.round(s*this.rate),db(level)]);
    this.ride=0;
    while(this.rides[this.ride+1]?.[0]<=this.pos)this.ride++;
    if(initial)this.rideGain=this.rides[this.ride]?.[1]??1;
    this.stop=0;
    this.kick=0;
    while(this.kicks[this.kick]<this.pos)this.kick++;
    this.channels.forEach((ch,i)=>{
      const [l,r]=stereo(i,this.width),eq=fx.eq?.[i]??[];
      const widen=fx.lush?.includes(i)?dimension:fx.wide?.includes(i)?chorus:null;
      if(ch.widen!==widen){ch.widen=widen;ch.chorus=widen?.(this.rate)??null}
      ch.volume=envelope(fx.automation?.[i],this.rate);
      ch.targetL=l*(levels[i]??0); ch.targetR=r*(levels[i]??0);
      if(initial){ch.l=ch.targetL;ch.r=ch.targetR}
      ch.low=db(eq[0]);ch.mid=db(eq[1]);ch.high=db(eq[2]);
      ch.active=ch.low!==1||ch.mid!==1||ch.high!==1;
    });
  }
  // Read at most one block per stem. EQ uses complementary low, mid
  // and high bands, so the neutral setting is an exact bypass.
  sum(len){
    const block=Math.floor(this.pos/BLOCK),start=this.pos%BLOCK;
    this.left.fill(0);this.right.fill(0);this.drumsL.fill(0);this.drumsR.fill(0);
    for(let n=0;n<this.channels.length;n++){
      const ch=this.channels[n],src=this.stems[n].chunks[block];
      if(!src){ch.lo=ch.full=0;ch.l=ch.targetL;ch.r=ch.targetR;continue}
      if(ch.targetL===0&&ch.l<1e-6&&ch.r<1e-6)continue;
      const L=ch.duck?this.left:this.drumsL,R=ch.duck?this.right:this.drumsR;
      let l=ch.l,r=ch.r,lo=ch.lo,full=ch.full;
      const smooth=l!==ch.targetL||r!==ch.targetR;
      const {pcm,scale}=src;
      let peak=0;
      for(let j=0;j<len;j++){
        let x=pcm[start+j]*scale;
        if(ch.active){
          lo+=this.low*(x-lo);full+=this.hi*(x-full);
          x=lo*ch.low+(full-lo)*ch.mid+(x-full)*ch.high;
        }
        if(smooth){l+=this.slew*(ch.targetL-l);r+=this.slew*(ch.targetR-r)}
        if(ch.volume)x*=ch.volume(this.pos+j);
        let a=x*l,b=x*r;
        if(ch.chorus){
          const side=ch.chorus(x,this.pos+j)*Math.min(l,r)*this.width;
          a+=side;b-=side;
        }
        L[j]+=a;R[j]+=b;
        if(this.peaks)peak=Math.max(peak,Math.abs(a),Math.abs(b));
      }
      if(this.peaks)this.peaks[n]=Math.max(this.peaks[n],peak);
      ch.lo=lo;ch.full=full;
      ch.l=Math.abs(l-ch.targetL)<1e-6?ch.targetL:l;
      ch.r=Math.abs(r-ch.targetR)<1e-6?ch.targetR:r;
    }
  }
  process(){
    const len=Math.min(QUANTUM,this.readEnd-this.pos,BLOCK-this.pos%BLOCK);
    if(len<=0)return false;
    this.sum(len);
    const room=this.room,h=this.head,a=this.air;
    for(let i=0;i<len;i++){
      const now=this.pos+i;
      while(this.kicks[this.kick]<=now)this.kick++;
      const age=now-(this.kicks[this.kick-1]??-Infinity);
      this.dip+=((age<.015*this.rate?1:0)-this.dip)*(age<.015*this.rate?this.pump:this.release);
      const duck=1-.88*this.duck*this.dip;
      let l=this.left[i]*duck+this.drumsL[i],r=this.right[i]*duck+this.drumsR[i];
      if(this.echo){
        const p=this.delayPos,lenD=this.fxL.length,read=(p+lenD-this.delay)%lenD;
        const dl=this.fxL[read],dr=this.fxR[read];
        this.fxL[p]=r+.36*dr;this.fxR[p]=l+.36*dl;
        this.delayPos=(p+1)%lenD;
        l+=dl*this.echo*.64;r+=dr*this.echo*.64;
      }
      if(this.wet||this.reverb){
        const wet=this.wet?this.wet(now):this.reverb;
        for(let j=0;j<4;j++)a[j]+=this.damping*(room[j][h[j]]-a[j]);
        const sum=.5*(a[0]+a[1]+a[2]+a[3]);
        room[0][h[0]]=.47*l+.73*(sum-a[0]);
        room[1][h[1]]=.47*r+.73*(sum-a[1]);
        room[2][h[2]]=-.31*r+.73*(sum-a[2]);
        room[3][h[3]]=.31*l+.73*(sum-a[3]);
        for(let j=0;j<4;j++)if(++h[j]===room[j].length)h[j]=0;
        l+=(a[0]+a[2])*wet*.74;r+=(a[1]-a[3])*wet*.74;
      }
      if(this.compress){
        this.eqL+=this.low*(l-this.eqL);this.eqR+=this.low*(r-this.eqR);
        this.topL+=this.hi*(l-this.topL);this.topR+=this.hi*(r-this.topR);
        const low=compress(this.bands[0],this.eqL,this.eqR);
        const mid=compress(this.bands[1],this.topL-this.eqL,this.topR-this.eqR);
        const high=compress(this.bands[2],l-this.topL,r-this.topR);
        l=this.eqL*low+(this.topL-this.eqL)*mid+(l-this.topL)*high;
        r=this.eqR*low+(this.topR-this.eqR)*mid+(r-this.topR)*high;
      }
      if(this.master){
        // Aim at a consistent program level, retain dynamics and avoid
        // bringing up the noise floor in quiet passages.
        const power=(l*l+r*r)*.5;
        this.power+=(power-this.power)*(power>this.power?this.attenuate:this.recover);
        if((now&15)===0)this.gain+=.025*(cap(.268/Math.sqrt(this.power+.0001),.32,1.72)-this.gain);
        l*=this.gain;r*=this.gain;
      }
      if(this.rides.length){
        while(this.rides[this.ride+1]?.[0]<=now)this.ride++;
        this.rideGain+=this.slew*(this.rides[this.ride][1]-this.rideGain);
        l*=this.rideGain;r*=this.rideGain;
      }
      // Preserve authored stops even when a delay or room tail would
      // otherwise play through them. Fade before the cut and file end.
      while(this.stop<this.stops.length&&this.stops[this.stop][1]<=now)this.stop++;
      const toCut=(this.stops[this.stop]?.[0]??this.end)-now;
      const fade=cap(toCut/(this.rate*.008),0,1);
      this.left[i]=l*fade;this.right[i]=r*fade;
    }
    this.pos+=len;this.size=len;this.index=0;
    return true;
  }
  advance(){
    if(this.index===this.size&&!this.process()){
      this.farL=this.farR=0;return;
    }
    this.farL=this.left[this.index];this.farR=this.right[this.index++];
  }
  // Keep fractional source position across rendering and WAV block boundaries.
  read(left,right,rate,count=left.length,offset=0){
    const step=this.rate/rate;
    if(!this.primed){
      this.primed=true;this.advance();this.nextL=this.farL;this.nextR=this.farR;
      this.advance();this.phase=1;
    }
    for(let i=offset;i<offset+count;i++){
      while(this.phase>=1){
        this.prevL=this.curL;this.prevR=this.curR;
        this.curL=this.nextL;this.curR=this.nextR;
        this.nextL=this.farL;this.nextR=this.farR;this.advance();this.phase--;
      }
      const l=cubic(this.prevL,this.curL,this.nextL,this.farL,this.phase);
      const r=cubic(this.prevR,this.curR,this.nextR,this.farR,this.phase);
      if(this.peaks){
        const master=this.channels.length;
        this.peaks[master]=Math.max(this.peaks[master],Math.abs(l),Math.abs(r));
      }
      left[i]=this.master?ceiling(l):limit(l);
      right[i]=this.master?ceiling(r):limit(r);
      this.phase+=step;
    }
  }
}

// The same transport runs in AudioWorklet or, on older browsers, the
// compatibility callback. PCM is sent only when a track changes.
export class Monitor{
  constructor(rate,notify){
    this.rate=rate;this.notify=notify;this.stems=[];
  }
  message(m){
    switch(m.kind){
      case 'clear':this.mix=null;this.stems=[];break;
      case 'stem':this.stems[m.i]=m.stem;break;
      case 'stop':
        if(this.mix&&this.ramp)this.remaining=this.ramp;
        this.mix=null;break;
      case 'mix':
        this.levels=m.levels;this.fx=m.fx;
        this.mix?.configure(m.levels,m.fx);break;
      case 'start':{
        this.ticket=m.ticket;this.stems.length=m.levels.length;
        this.levels=m.levels;this.fx=m.fx;
        this.ramp=m.smooth?Math.round(this.rate*.003):0;
        this.remaining=0;this.attack=0;
        this.loop=m.loop;this.startAt=m.startAt;
        this.begin=this.loop?Math.round(this.rate*(m.loopStart??0)):0;
        const end=this.loop?(m.loopEnd??m.duration):m.duration;
        this.length=Math.max(this.begin+1,Math.round(this.rate*end));
        this.cursor=Math.min(this.length-1,Math.round(this.rate*m.offset));
        this.mix=new Mixer(this.stems,m.levels,m.fx,m.offset,this.loop?end:Infinity);
        this.frames=0;
        this.peaks=this.mix.peaks=m.meter?new Float64Array(m.levels.length+1):null;
        this.starting=true;break;
      }
    }
  }
  output(l,r,time){
    l.fill(0);r.fill(0);
    if(!this.mix){
      // Finish a stopped voice without retaining the mixer or its PCM bank.
      for(let i=0;i<l.length&&this.remaining>0;i++){
        const gain=--this.remaining/this.ramp;
        l[i]=(this.lastL??0)*gain;r[i]=(this.lastR??0)*gain;
      }
      return;
    }
    let off=0;
    if(this.starting){
      off=Math.max(0,Math.round((this.startAt-time)*this.rate));
      if(off>=l.length)return;
      this.starting=false;
      this.notify({kind:'started',ticket:this.ticket,time:time+off/this.rate});
    }
    while(off<l.length){
      const count=Math.min(l.length-off,this.length-this.cursor);
      this.mix.read(l,r,this.rate,count,off);
      // Smooth mid-note boundaries without moving the loop downbeat.
      if(this.ramp){
        for(let j=0;j<count;j++){
          const gain=Math.min(1,this.attack++/this.ramp,(this.length-this.cursor-j-1)/this.ramp);
          l[off+j]*=gain;r[off+j]*=gain;
        }
        this.lastL=l[off+count-1];this.lastR=r[off+count-1];
      }
      off+=count;this.cursor+=count;
      // Accumulate every sample, including short transients and the final partial window.
      if(this.peaks){
        this.frames+=count;
        if(this.frames>=this.rate/20||(!this.loop&&this.cursor>=this.length)){
          this.notify({kind:'peaks',ticket:this.ticket,peaks:this.peaks.slice()});
          this.peaks.fill(0);this.frames=0;
        }
      }
      if(this.cursor>=this.length){
        if(!this.loop){
          this.mix=null;
          this.notify({kind:'ended',ticket:this.ticket});
          return;
        }
        this.attack=0;this.cursor=this.begin;
        this.mix=new Mixer(this.stems,this.levels,this.fx,this.begin/this.rate,this.length/this.rate);
        this.mix.peaks=this.peaks;
      }
    }
  }
}

if(typeof AudioWorkletProcessor!=='undefined'){
  class BeatloomMonitor extends AudioWorkletProcessor{
    constructor(){
      super();
      this.bus=new Monitor(sampleRate,message=>this.port.postMessage(message));
      this.port.onmessage=event=>this.bus.message(event.data);
    }
    process(_,outputs){
      this.bus.output(outputs[0][0],outputs[0][1],currentTime);
      return true;
    }
  }
  registerProcessor('beatloom-monitor',BeatloomMonitor);
}
