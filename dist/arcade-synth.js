import {customHit} from './drum-kit.js';
import {kickPlayer} from './kick.js';
// Local instrumental synthesis for Beatloom's rhythm-game scores.
// Per-part randomness keeps a solo render identical to that stem in the mix.
const N=8192, MASK=N-1, TAU=2*Math.PI;
const sin=Float32Array.from({length:N},(_,i)=>Math.sin(i*TAU/N));
const lowpass=(rate,hz)=>1-Math.exp(-TAU*hz/rate);
const pitch=note=>440*2**((note-69)/12);
const fall=(rate,time)=>Math.exp(-1/(rate*time));
function noiseSource(seed){
  let n=seed|0 || 0x3657d101;
  return ()=>{
    n^=n<<13;n^=n>>>17;n^=n<<5;
    return n/2147483648;
  };
}

// Build octave-safe harmonic tables once per register. Switching tables
// between notes avoids folding high harmonics back into the melody.
const bank=new Map();
function table(shape,rate,hz){
  const count=[40,30,22,16,12,9,7,5,4,3,2,1].find(k=>k*hz<rate*.434)||1;
  const key=shape+count;
  if(!bank.has(key)){
    const wave=new Float32Array(N);
    for(let h=1;h<=count;h++){
      let a=.74/h;
      if(shape==='bow')a*=h===2?1.25 : h===4 ? .6 : h===6?1.26 : .91;
      if(shape==='pulse')a=1.02*Math.sin(h*1.21)/h;
      if(shape==='hammer')a=[0,0,.25,.30,.14,.16,.18,.065,.042,.04,.024,.034,.026][h]||0;
      if(!a)continue;
      a*=1-(h/(count+1))**3;
      for(let j=0;j<N;j++)wave[j]+=sin[(h*j)&MASK]*a;
    }
    bank.set(key,wave);
  }
  return bank.get(key);
}

// Artcore: a hammer transient, three slightly detuned strings, and
// inharmonic high partials that ring for less time than the body.
function piano(out,rate,event,at,gate,air,noise){
  const hz=pitch(event.note),step=hz*N/rate;
  const harmonics=table('hammer',rate,hz);
  const level=.207*event.velocity;
  const stop=Math.min(out.length,gate+Math.round(rate*.245));
  const onset=1/(rate*.0024),release=1/(rate*.245);
  const ring=fall(rate,.55),bright=fall(rate,.092),hammer=fall(rate,.006);
  let x=0,env=0,body=1,edge=1,hit=1;
  for(let i=at;i<stop;i++){
    x+=step;
    const voice=.60*sin[x&MASK]+.22*sin[(x*.9983)&MASK]+.18*sin[(x*1.0022)&MASK]
      +.32*sin[(2.0007*x)&MASK]+.10*sin[(3.003*x)&MASK];
    const strike=air*(harmonics[x&MASK]*edge+(hit>.001 ? .135*hit*noise() : 0));
    env=Math.min(1,env+onset);
    const tail=i<gate?1:1-(i-gate)*release;
    out[i]+=level*env*tail*tail*(voice*body+strike);
    body*=ring;edge*=bright;hit*=hammer;
  }
}

// Leads, strings, stabs and arps share an envelope but use distinct
// oscillator stacks. Extra modulation is restricted in the top register.
function synth(out,rate,event,at,gate,genre,air,noise){
  const {track,velocity,note}=event;
  const arp=track===4,chord=track===1;
  const glass=genre==='artcore',tech=genre==='hitech';
  const hz=pitch(note),step=N*hz/rate;
  const wave=table(glass?'bow':tech?'pulse':'saw',rate,hz);
  const attack=chord?(glass ? .032 : tech ? .002 : .007):arp ? .0017 : .003;
  const onset=1/Math.min(rate*attack,(gate-at)*.76);
  const release=rate*(tech?(arp ? .019 : .028):glass?(arp ? .105 : .25):chord ? .056 : .08);
  const stop=Math.min(out.length,Math.ceil(gate+release));
  const damp=fall(rate,arp?(tech ? .046 : .082):chord&&!glass ? .24 : 1.6);
  const snap=fall(rate,tech ? .039 : .077);
  const level=velocity*(arp?(glass ? .175 : tech ? .232 : .26)
    :chord?(glass ? .17 : tech ? .173 : .231)
    :tech ? .18 : .313);
  const spread=glass ? .0036 : .0065;
  const offset=N*(.11+noise()*.036);
  const speed=N*(5.4+.35*noise())/rate;
  const vibrato=chord ? .0024 : arp?0:.0035;
  const fmScale=Math.min(1,rate*.028/hz)*N/TAU;
  let phase=0,lfo=offset,env=0,energy=1,spark=1;
  for(let i=at;i<stop;i++){
    lfo+=speed;
    phase+=step*(1+vibrato*(1-spark)*sin[lfo&MASK]);
    const fundamental=sin[phase&MASK];
    let voice;
    if(arp){
      if(glass){
        voice=fundamental+.3*spark*sin[(phase*3.987)&MASK]+.165*sin[(phase*2.004)&MASK];
      }else if(tech){
        voice=.73*wave[phase&MASK]+.27*sin[(phase+fmScale*spark*sin[phase*3&MASK])&MASK];
      }else{
        voice=.52*wave[phase&MASK]+.23*wave[(phase*1.005+offset)&MASK]+.29*fundamental;
      }
    }else if(tech&&!chord){
      // The FM index drops quickly, preserving pitch between attacks.
      const mod=fmScale*air*(.29+spark*.98)*sin[(2*phase)&MASK];
      voice=.74*sin[(phase+mod)&MASK]+.26*wave[(phase*1.003)&MASK];
    }else{
      // Three detuned voices, plus a wider pair for the happy-hardcore lead.
      const unison=wave[(phase*(1-spread)-offset)&MASK]+wave[(phase*(1+spread)+offset)&MASK];
      voice=.51*wave[phase&MASK]+.245*unison;
      if(!chord)voice=.77*voice+.13*(wave[(phase*.987+.19*N)&MASK]+wave[(phase*1.014-.19*N)&MASK]);
      const mix=glass ? .78 : tech ? .53+.4*spark:.88;
      voice=voice*mix+fundamental*(1-mix+.12);
    }
    env=Math.min(1,env+onset);
    const tail=i<gate?1:1-(i-gate)/release;
    out[i]+=level*env*energy*tail*tail*voice;
    energy*=damp;spark*=snap;
  }
}

// Hold the fundamental steady below the moving midrange of each bass.
function bass(out,rate,event,at,gate,genre,spb){
  const tech=genre==='hitech',happy=genre==='happy';
  const step=N*pitch(event.note)/rate;
  const level=(tech ? .237 : .225)*event.velocity;
  const wave=table('saw',rate,pitch(event.note));
  const release=rate*(tech ? .012 : .022),stop=Math.min(out.length,Math.ceil(gate+release));
  const snap=fall(rate,.049),onset=1/(rate*.0027);
  const wobble=N*2/spb;
  let x=0,edge=1,env=0;
  for(let i=at;i<stop;i++){
    x+=step;
    const f=sin[x&MASK];
    let voice;
    if(tech){
      const motion=.48+.43*sin[(i*wobble)&MASK]+.24*edge;
      const mod=N/TAU*motion*sin[(x*3)&MASK];
      voice=.86*f+.38*sin[(x*2+mod)&MASK]+.24*sin[(x*4+mod*1.96)&MASK];
    }else if(happy){
      voice=.76*f+(.54+.26*edge)*wave[x&MASK]+.12*sin[(x*3)&MASK];
    }else{
      const detune=wave[(x*2.014)&MASK]+wave[(x*1.985)&MASK];
      voice=.92*f+.205*detune+.16*sin[(x*3)&MASK];
    }
    const tail=i<gate?1:1-(i-gate)/release;
    env=Math.min(1,env+onset);
    out[i]+=level*env*tail*tail*voice*1.37/(1+.43*Math.abs(voice));
    edge*=snap;
  }
}

function percussion(rate,note,genre,noise){
  const happy=genre==='happy',tech=genre==='hitech';
  const kick=note===36,snare=note===38,clap=note===39,tom=note===45,crash=note===49,ride=note===51;
  const duration=kick?(happy ? .325 : .242):tom ? .235 : clap||snare ? .205 : crash ? .94 : ride ? .41 : note===46 ? .205 : .064;
  const sample=new Float32Array(Math.round(duration*rate));
  const pitchDecay=fall(rate,kick ? .012 : .028),clickDecay=fall(rate,.0034);
  const bodyDecay=fall(rate,kick?(happy ? .107 : tech ? .067 : .081):tom ? .066 : .034);
  const airDecay=fall(rate,clap ? .035 : snare ? .042 : duration/(ride?3.5 : 4.4));
  const low=lowpass(rate,kick?860:clap||snare?1150:crash?2400:4550);
  const high=lowpass(rate,kick?5200:clap||snare?8900:12800);
  const hz=(kick?(happy?52:tech?48:57):tom?115:snare?196:335)*(1+noise()*.006);
  const scale=N/rate, ramp=1/(rate*.0007);
  let phase=0,bend=1,body=1,click=1,air=1,s1=0,s2=0;
  for(let i=0;i<sample.length;i++){
    const white=noise();
    s1+=low*(white-s1);s2+=high*(white-s2);
    const band=s2-s1;
    let value;
    if(kick||tom){
      phase+=scale*(hz+(tom?46:128)*bend+225*click);
      const f=sin[phase&MASK];
      const drive=tom ? .4 : happy?1.65 : tech?1:.47;
      const shell=f*(1+drive)/(1+drive*Math.abs(f));
      value=(tom ? .34 : happy ? .496 : .535)*(shell*body+.91*click*band+.085*bend*sin[(2*phase)&MASK]);
    }else if(snare||clap){
      if(clap&&(i===Math.round(rate*.009)||i===Math.round(rate*.017)))air=1;
      phase+=scale*(hz+99*bend);
      value=(clap ? .056 : .263)*body*(sin[phase&MASK]+.43*sin[(phase*1.785)&MASK])
        +(.49*air+.26*click)*band;
    }else{
      const metal=sin[(i*scale*3640)&MASK]*sin[(i*scale*5481)&MASK];
      const bell=ride ? .098*sin[(i*scale*3011)&MASK]:0;
      value=air*((crash ? .27 : .39)*band+.072*metal+bell)+.19*band*click;
    }
    sample[i]=value*Math.min(1,i*ramp,(sample.length-1-i)*ramp*.18);
    bend*=pitchDecay;body*=bodyDecay;click*=clickDecay;air*=airDecay;
  }
  return sample;
}

// A band of noise sweeps upward, then cuts a beat early for the drop.
function sweep(out,rate,noise,at,beats,spb){
  const start=Math.max(0,at-Math.round(beats*spb));
  const stop=Math.min(out.length,at-Math.round(spb));
  const len=stop-start;
  const k=TAU/rate,fade=1/(rate*.015);
  let lp=0,hp=0;
  for(let i=start;i<stop;i++){
    const f=(i-start)/len;
    const cutoff=Math.min(.81,k*(320+5000*f*f));
    lp+=cutoff*(noise()-lp);
    hp+=cutoff*.34*(lp-hp);
    out[i]+=.185*(lp-hp)*f*Math.min(1,(stop-i)*fade);
  }
}

// Short reflections and a filtered dotted-eighth echo. Hi-tech has
// almost no trails so that the rests sound like real stops.
function finish(out,rate,track,genre,spb,air){
  const tech=genre==='hitech',happy=genre==='happy';
  const delta=Math.round(spb*.75);
  const delay=tech?0:[.19,0,0,0,.133][track];
  const room=(tech ? .16 : happy ? .31 : .46)*[1,.87,0,.19,.85][track];
  const a=Math.round(rate*.0193),b=Math.round(rate*.0319),c=Math.round(rate*.0437),d=Math.round(rate*.0571);
  const cutoff=lowpass(rate,[9200,5850,2220,12500,7980][track]*air);
  const dc=lowpass(rate,track===2||track===3?11:55);
  let signal=0,bias=0,field=0,tap=0;
  for(let i=0;i<out.length;i++){
    signal+=cutoff*(out[i]-signal);
    if(room&&i>=d){
      const echo=(out[i-a]+out[i-b]-out[i-c]+out[i-d])*.25;
      field+=.57*(echo-field);
    }
    if(delay&&i>=delta)tap+=.39*(out[i-delta]-tap);
    let v=signal+room*field+delay*tap;
    bias+=dc*(v-bias);v-=bias;
    if(Math.abs(v)>.62){
      const excess=Math.abs(v)-.62;
      v=Math.sign(v)*(.62+excess/(1+3.6*excess));
    }
    out[i]=v;
  }
  if(happy&&track!==3){
    const duck=[.22,.61,.54,0,.34][track];
    const attack=rate*.006,span=spb*.56;
    for(let beat=0;beat*spb<out.length;beat++){
      const t=Math.round(beat*spb),end=Math.min(out.length,t+span);
      for(let i=Math.max(0,Math.ceil(t-attack));i<t;i++)out[i]*=1-duck*(1-(t-i)/attack);
      for(let i=t;i<end;i++)out[i]*=1-duck*(1-(i-t)/span)**2;
    }
  }
  const fade=Math.min(out.length,Math.ceil(rate*.021));
  for(let i=0;i<fade;i++)out[out.length-1-i]*=i/fade;
}

export function renderArcade(config,events,track,sampleRate,frames,tone,kitTones){
  const {genre,seed,bpm,variations=[],mood}=config;
  const noise=noiseSource(seed^Math.imul(track+1,0x5922e765)^Math.imul(variations[track]||0,0x31334e29));
  const out=new Float32Array(frames),spb=sampleRate*60/bpm;
  const air={chill:.88,dream:.91,bright:1.09,wistful:.93,dark:.79,intense:1.12}[mood]||1;
  const kick=kickPlayer(track===3&&tone,events,sampleRate,spb);
  const kit=new Map(),cuts=new Set();
  for(const event of events){
    const {beat,note,length,velocity}=event;
    if(event.track!==track||velocity<=0||length<=0)continue;
    const at=Math.max(0,Math.round(beat*spb)),gate=Math.round((beat+length)*spb);
    if(at>=frames||gate<=at)continue;
    if(event.cutAt>0)cuts.add(event.cutAt);
    if(track===3){
      const id=note*2+(noise()>0?1:0);
      if(!kit.has(id))kit.set(id,customHit(sampleRate,note,kitTones?.[note],percussion(sampleRate,note,genre,noise)));
      const hit=kit.get(id),end=Math.min(hit.length,frames-at);
      if(kick&&note===36)kick(out,at,velocity);
      else for(let j=0;j<end;j++)out[at+j]+=hit[j]*velocity;
      if(event.riser>1)sweep(out,sampleRate,noise,at,event.riser,spb);
    }else if(track===2)bass(out,sampleRate,event,at,gate,genre,spb);
    else if(track===0&&genre==='artcore')piano(out,sampleRate,event,at,gate,air,noise);
    else synth(out,sampleRate,event,at,gate,genre,air,noise);
  }
  finish(out,sampleRate,track,genre,spb,air);
  // Cut the effects returns too. A fast ramp closes before the authored
  // stop so the next downbeat can hit cleanly without a discontinuity.
  const ramp=Math.round(sampleRate*.005);
  for(const beat of cuts){
    const end=Math.round(beat*spb);
    if(end>frames)continue;
    for(let i=Math.max(0,end-ramp);i<end;i++)out[i]*=(end-i)/ramp;
    out.fill(0,end,Math.min(frames,Math.round((beat+1)*spb)));
  }
  return out;
}
