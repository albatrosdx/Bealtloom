import {selectZone} from './zones.js';
// The host decodes recordings to mono PCM and stores them separately from
// the score. Each note starts from the same attack at its transposed rate.
// Optional sustain loops crossfade two middle portions of the recording,
// preserving a distinctive attack without repeatedly retriggering it.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function canPlay(sample){
  if(Array.isArray(sample?.zones))return true;
  return sample?.data instanceof Float32Array && sample.data.length>1 &&
    Number.isFinite(sample.rate) && sample.rate>0 &&
    Number.isFinite(sample.root) && sample.root>=0 && sample.root<=127;
}

// Interpolate between neighboring PCM samples. When the pitch goes up by
// more than an octave, first halve the source with a small low-pass filter.
// The cache lives only for this render, never retaining a user's recording.
function octaveBank(original){
  const levels=[original];
  return step=>{
    let octave=0;
    while(step>=2 && levels[octave].length>=64){
      if(!levels[octave+1]){
        const a=levels[octave],n=Math.floor(a.length/2);
        const half=new Float32Array(n);
        for(let j=1;j<n-1;j++){
          const k=j*2;
          half[j]=(a[k-2]+4*a[k-1]+6*a[k]+4*a[k+1]+a[k+2])/16;
        }
        levels.push(half);
      }
      octave++;step*=.5;
    }
    return {data:levels[octave],step};
  };
}

function read(data,p){
  const i=p|0;
  return data[i]+(p-i)*(data[i+1]-data[i]);
}

export function renderSample(config,events,track,rate,frames,sample,out=new Float32Array(frames)){
  if(sample?.zones){
    const groups=new Map();
    for(const e of events){
      const z=selectZone(sample.zones,e);
      if(!z)continue;
      if(!groups.has(z))groups.set(z,[]);
      groups.get(z).push(e);
    }
    for(const [z,notes] of groups)renderSample(config,notes,track,rate,frames,z,out);
    return out;
  }
  if(!canPlay(sample))return out;
  const bank=octaveBank(sample.data);
  const spb=rate*60/config.bpm;
  let peak=0;
  for(const value of sample.data)if(Number.isFinite(value))peak=Math.max(peak,Math.abs(value));
  if(peak<.00001)return out;
  const level=(track===3||track===17 ? .44:track===2 ? .294:.23)/Math.max(peak,.06);
  for(const e of events){
    if(e.track!==track||e.length<=0||e.velocity<=0)continue;
    const start=Math.max(0,Math.round(e.beat*spb)),gate=Math.round((e.beat+e.length)*spb);
    if(start>=frames||gate<=start)continue;
    const ratio=2**((e.note-sample.root)/12);
    const {data,step}=bank(ratio*sample.rate/rate);
    const loop=sample.loop===true&&data.length>=64;
    const boundary=loop?Math.floor(data.length*.84):data.length-1;
    const back=Math.floor(data.length*.29);
    const fade=Math.max(2,Math.min(Math.floor(data.length*.18),Math.round(.041*rate*step)));
    const span=boundary-back-fade;
    const attack=Math.max(1,rate*.001), release=rate*.073;
    const end=Math.min(frames,Math.ceil(gate+release),e.cutAt>0?Math.round(e.cutAt*spb):frames);
    const amp=e.velocity*level;
    let p=0;
    for(let j=start;j<end;j++){
      if(p>=boundary){
        if(!loop)break;
        p=back+fade+(p-boundary)%span;
      }
      let value=read(data,p);
      if(loop&&p>boundary-fade){
        const distance=p-boundary+fade;
        const x=clamp(distance/fade,0,1);
        value+=(read(data,back+distance)-value)*x*x*(3-2*x);
      }
      const envelope=Math.min(1,(j-start)/attack,(gate+release-j)/release,
        loop?1:(boundary-p)/(step*rate*.004));
      out[j]+=amp*envelope*(Number.isFinite(value)?value:0);
      p+=step;
    }
  }
  return out;
}
