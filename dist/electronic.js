// New rhythm voices: an independently scored unison hook and an auxiliary kit.
// The only state shared by takes is the read-only oscillator table bank.
const SIZE=8192, MASK=SIZE-1, TAU=Math.PI*2;
const sine=Float32Array.from({length:SIZE},(_,x)=>Math.sin(x*TAU/SIZE));
const fall=(rate,seconds)=>Math.exp(-1/(rate*seconds));
const lp=(rate,hz)=>1-Math.exp(-TAU*hz/rate);
const tables=new Map();

function noiseSource(seed){
  let s=seed|0 || 0x67b4e2c3;
  return ()=>{
    s^=s<<13;s^=s>>>17;s^=s<<5;
    return s/2147483648;
  };
}

// Saw/pulse hybrids with different harmonic weights by genre. Restrict even
// the fastest oscillator's highest partial to below Nyquist on mobile.
function waveFor(genre,rate,hz){
  const count=[48,36,28,21,16,12,9,7,5,4,3,2,1].find(n=>n*hz<rate*.435)||1;
  const key=genre+count;
  if(!tables.has(key)){
    const wave=new Float32Array(SIZE);
    for(let k=1;k<=count;k++){
      let gain=.77/k;
      if(genre==='artcore')gain*=k===2 ? 1.27 : k>3 ? .74 : 1;
      if(genre==='happy')gain*=k%2 ? 1.04 : 1.17;
      if(genre==='hitech')gain*=1.33*Math.sin(k*1.02);
      gain*=1-(k/(count+1))**3;
      for(let i=0;i<SIZE;i++)wave[i]+=gain*sine[(k*i)&MASK];
    }
    tables.set(key,wave);
  }
  return tables.get(key);
}

function hook(out,e,rate,start,gate,genre,noise,brightness){
  const tech=genre==='hitech',happy=genre==='happy';
  const hz=440*2**((e.note-69)/12),step=SIZE*hz/rate;
  const wave=waveFor(genre,rate,hz);
  const onset=1/Math.min(.42*(gate-start),rate*(tech ? .0018 : happy ? .0038 : .0055));
  const release=rate*(tech ? .032 : happy ? .078 : .135);
  const stop=Math.min(out.length,Math.floor(gate+release));
  const snapDecay=fall(rate,tech ? .026 : happy ? .089 : .052);
  const steady=tech ? .68 : happy ? .84 : .61;
  const bend=tech ? .039 : .009;
  const bendDecay=fall(rate,.005);
  const speed=SIZE/rate*(4.8+.38*noise());
  const spread=(tech ? .0045 : happy ? .0061 : .0035)*(1+.077*noise());
  const innerA=1-spread,innerB=1+spread*1.05;
  const outerA=1-spread*2.12,outerB=1+spread*2.28;
  const a=SIZE*(.084+.045*noise()),b=SIZE*(.196+.042*noise());
  const gain=e.velocity*(tech ? .339 : happy ? .289 : .302);
  const cutoff=lp(rate,hz*1.8+(tech ? 1650 : happy ? 2480 : 1320)*brightness);
  const bite=lp(rate,7200*brightness)-cutoff;
  const edgeGain=Math.min(1,rate*.027/hz);
  let phase=0,lfo=SIZE*noise(),snap=1,punch=1,env=0,body=0;
  for(let i=start;i<stop;i++){
    phase+=step*(1+bend*punch+.002*(1-snap)*sine[lfo&MASK]);
    lfo+=speed;
    const inner=wave[(phase*innerA+a)&MASK]+wave[(phase*innerB-a)&MASK];
    const outer=wave[(phase*outerA-b)&MASK]+wave[(phase*outerB+b)&MASK];
    const unison=.40*wave[phase&MASK]+.196*inner+.138*outer;
    // The stable center survives when the detuned voices cycle out of phase.
    // A short metallic transient contrasts with the longer harmonic shimmer.
    const center=sine[phase&MASK];
    const edge=tech
      ? .35*sine[(phase*2+SIZE/TAU*edgeGain*(.47+1.47*snap)*sine[(3*phase)&MASK])&MASK]
      : (.18+.13*snap)*sine[(phase*2.003)&MASK]+(happy ? .105 : .14)*sine[(phase*2.996)&MASK];
    body+=(cutoff+bite*snap)*(unison+.26*center+edge*edgeGain-body);
    env=Math.min(1,env+onset);
    const tail=i<gate?1:1-(i-gate)/release;
    out[i]+=gain*env*(steady+(1-steady)*snap)*tail*tail*body;
    snap*=snapDecay;punch*=bendDecay;
  }
}

// Two alternating strokes per instrument prevent machine-gun repetition.
// Values are shell or bell frequency, body decay constant, amplitude.
const shells={
  35:[61,.109,.42],37:[482,.032,.365],40:[204,.047,.33],
  41:[93,.108,.402],43:[118,.097,.39],47:[143,.089,.39],
  48:[169,.085,.395],50:[201,.079,.40],
  56:[555,.072,.22],75:[2460,.023,.205],76:[865,.035,.28]
};
const metals={
  52:[670,.235,.42],54:[1880,.056,.57],55:[1550,.11,.40],57:[1090,.285,.39],
  69:[2850,.025,.65],70:[3470,.032,.57]
};
function strike(rate,note,genre,noise){
  const isMetal=!!metals[note],shaker=note===69||note===70;
  const [freq,tau,amp]=metals[note]||shells[note];
  const freqRatio=genre==='hitech' ? 1.13 : genre==='happy' ? 1.04 : .98;
  const hz=freq*freqRatio*(1+.016*noise());
  const sample=new Float32Array(Math.ceil(rate*tau*5));
  const bass=note===35,tom=note===41||note===43||note===47||note===48||note===50;
  const rim=note===37, snare=note===40, bell=note===56;
  const attack=1/(rate*(shaker ? .004 : isMetal ? .0015 : .0006));
  const damp=fall(rate,tau),transient=fall(rate,.004),slide=fall(rate,tom ? .024 : .009);
  const low=lp(rate,isMetal ? shaker ? 3750 : 1740 : snare ? 975 : 1350);
  const high=lp(rate,isMetal ? 12000 : bass ? 4800 : 8900);
  const scale=SIZE/rate;
  const pitchDrop=bass ? 1.85 : tom ? .65 : snare ? .38 : .065;
  const hiRatio=bell ? 1.49 : rim ? 3.07 : 1.83;
  const bandGain=rate<30000 ? 1.32 : 1;
  let phase=0,env=1,bend=1,snap=1,lo=0,hi=0;
  for(let i=0;i<sample.length;i++){
    const n=noise();
    lo+=low*(n-lo);hi+=high*(n-hi);
    const band=(hi-lo)*bandGain;
    phase+=scale*hz*(1+pitchDrop*bend);
    const fundamental=sine[phase&MASK];
    let value;
    if(isMetal){
      const shimmer=fundamental*sine[(phase*1.363)&MASK]+sine[(phase*.747)&MASK]*sine[(phase*1.12)&MASK];
      value=(shaker ? 1.18 : .85)*band+shimmer*(shaker ? .065 : .21)+.38*band*snap;
    }else{
      const over=sine[(phase*hiRatio)&MASK];
      if(bass||tom){
        value=(fundamental+.29*over*(bend+.32)+.46*band*snap);
      }else if(snare){
        value=.69*fundamental+.28*over+(1.46+snap)*band;
      }else{
        value=.73*fundamental+(bell ? .74 : .43)*over+.54*band*snap;
      }
    }
    sample[i]=value*amp*env*Math.min(1,i*attack,(sample.length-1-i)*attack);
    env*=damp;bend*=slide;snap*=transient;
  }
  return sample;
}

function finish(out,track,rate,spb,genre){
  const hook=track===6;
  const echo=hook ? (genre==='artcore' ? .21 : genre==='happy' ? .16 : .077) : 0;
  const wet=hook ? .115 : .052;
  const a=Math.round(rate*.0231),b=Math.round(rate*.0369),d=Math.round(spb*.75);
  const hp=lp(rate,hook ? 97 : 29);
  let dc=0,tap=0;
  for(let i=0;i<out.length;i++){
    let v=out[i];
    if(i>=b)v+=wet*(out[i-a]-out[i-b]);
    if(echo&&i>=d){
      tap+=.38*(out[i-d]-tap);
      v+=tap*echo;
    }
    dc+=hp*(v-dc);
    v-=dc;
    const excess=Math.abs(v)-.34;
    out[i]=excess>0 ? Math.sign(v)*(.34+excess/(1+excess*5)) : v;
  }
  if(hook){
    const duck=genre==='happy' ? .46 : genre==='hitech' ? .26 : .17;
    const pre=Math.round(rate*.005),span=spb*.57;
    for(let beat=0;beat*spb<out.length;beat++){
      const now=Math.round(beat*spb),end=Math.min(out.length,now+span);
      for(let i=Math.max(0,now-pre);i<now;i++)out[i]*=1-duck*(1-(now-i)/pre);
      for(let i=now;i<end;i++)out[i]*=1-duck*(1-(i-now)/span)**2;
    }
  }
}

export function renderElectronic(config,events,track,sampleRate,frames){
  const {genre,seed,bpm,variations=[],mood}=config;
  const out=new Float32Array(frames);
  const spb=sampleRate*60/bpm;
  const noise=noiseSource(seed^Math.imul(track,0x653a11a9)^Math.imul(variations[track]||0,0x4309a1d1));
  const brightness={dark:.78,chill:.88,dream:.91,bright:1.06,intense:1.12,wistful:.98}[mood]||1;
  const kit=new Map(),cuts=new Set();
  for(const e of events){
    if(e.track!==track||e.velocity<=0||e.length<=0)continue;
    if(e.cutAt>0)cuts.add(e.cutAt);
    const at=Math.max(0,Math.round(e.beat*spb));
    if(at>=frames)continue;
    if(track===6){
      hook(out,e,sampleRate,at,Math.round((e.beat+e.length)*spb),genre,noise,brightness);
    }else if(track===8&&(shells[e.note]||metals[e.note])){
      const id=e.note*2+(noise()>0?1:0);
      if(!kit.has(id))kit.set(id,strike(sampleRate,e.note,genre,noise));
      const sample=kit.get(id),end=Math.min(sample.length,frames-at);
      for(let i=0;i<end;i++)out[at+i]+=e.velocity*sample[i];
    }
  }
  finish(out,track,sampleRate,spb,genre);
  // Apply authored hard stops to all tails after processing, with a tiny
  // preceding ramp that leaves the returning downbeat intact.
  const ramp=Math.round(sampleRate*.004);
  for(const beat of cuts){
    const end=Math.round(beat*spb);
    if(end>frames)continue;
    for(let i=Math.max(0,end-ramp);i<end;i++)out[i]*=(end-i)/ramp;
    out.fill(0,end,Math.min(frames,Math.round((beat+1)*spb)));
  }
  const fade=Math.min(frames,Math.ceil(sampleRate*.024));
  for(let j=0;j<fade;j++)out[frames-1-j]*=j/fade;
  return out;
}
