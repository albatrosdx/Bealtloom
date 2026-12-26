// Additional pitched and percussion voices for the 24-part arrangement.
// All note attacks are scheduled at their exact score sample. Their tails
// may overlap, but the stem is faded and hard rests are applied in synth.js.
const N=4096, M=N-1, TAU=2*Math.PI;
const sine=Float32Array.from({length:N},(_,i)=>Math.sin(TAU*i/N));
const hz=note=>440*2**((note-69)/12);
const lp=(rate,f)=>1-Math.exp(-TAU*f/rate);
const fall=(rate,seconds)=>Math.exp(-1/(rate*seconds));
const shape=x=>x/(1+Math.abs(x));
export function source(seed){
  let x=seed|0||0x43477f9d;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x/2147483648};
}

// Pitch-dependent formants for vowels, a flared bell and the body of a
// cello. Cache normalized, band-limited spectra in the rendering worker.
const spectra=new Map();
function bank(rate,root,voice){
  const key=[rate,root,voice].join('.');
  if(spectra.has(key))return spectra.get(key);
  const wave=new Float32Array(N);
  const limit=Math.min(15000,.425*rate);
  let energy=0;
  for(let k=1;k<=56&&root*k<=limit;k++){
    const f=k*root;
    const bump=(center,width)=>1/(1+((f-center)/width)**2);
    let amp=1/k;
    if(voice==='ah'||voice==='oo'||voice==='ee'){
      const formant=voice==='ah' ? 2.1*bump(805,135)+1.8*bump(1280,127)+.84*bump(2810,200)
        : voice==='ee' ? 2.7*bump(375,85)+2.4*bump(2290,160)+1.4*bump(3170,222)
        : 2.45*bump(441,118)+1.4*bump(900,128)+.47*bump(2380,145);
      amp=(.14+formant)/(1+(f/1730)**1.1)/Math.sqrt(k);
    }else if(voice==='brass'){
      amp=(.5+1.4*bump(950,475)+.8*bump(2050,630))/(k**.7*(1+(f/4100)**2));
    }else if(voice==='cello'){
      amp=(.6+.96*bump(133,34)+.86*bump(273,62)+.65*bump(555,48)+1.24*bump(1680,405))*
          (.78+.22*Math.cos(k*.83))/(k**.76*(1+(f/3540)**2));
    }else if(voice==='organ'){
      amp=({1:1,2:.74,3:.17,4:.56,6:.32,8:.24,12:.1,16:.13}[k]||0);
    }else if(voice==='pad')amp*=k%2?1/(1+(f/1400)**2):.23;
    if(!amp)continue;
    amp*=1-(f/limit)**4;
    const phase=voice==='saw'?0:Math.round(N*.18*Math.sin(4.13*k));
    energy+=amp**2;
    for(let j=0;j<N;j++)wave[j]+=amp*sine[(j*k+phase)&M];
  }
  const norm=1/Math.sqrt(energy||1);
  for(let i=0;i<N;i++)wave[i]*=norm;
  if(spectra.size>=360)spectra.clear();
  spectra.set(key,wave);
  return wave;
}

// Grand piano and music box. A stretched string duplex and two slightly
// detuned unisons decay at different speeds. Only the first few milliseconds
// contain the hammer contact. The music box uses inharmonic tine modes.
function struck(out,rate,e,at,gate,noise){
  const box=e.track===15, f=hz(e.note),step=f*N/rate;
  const velocity=e.velocity, amp=velocity*(box ? .194:.208);
  const release=rate*(box ? .58:.22), end=Math.min(out.length,Math.ceil(gate+release));
  const decayRate=fall(rate,(box ? .54:1.86)/(1+f/1450));
  const hammer=fall(rate,.006),bright=fall(rate,box ? .112:.158),mid=fall(rate,box ? .32:.61);
  const d=box ? .00086:.0016+noise()*.0003;
  const stiff=box?0:.00017+.00005*f/440;
  const partial=(ratio,gain)=>ratio*f<.45*rate?gain:0;
  const f2=box?2.76:2+stiff*3, f3=box?5.39:3+stiff*12, f4=box?8.93:4+stiff*30;
  const g2=partial(f2,box ? .35:.49), g3=partial(f3,box ? .18:.25), g4=partial(f4,box ? .1:.33);
  const g5=box?0:partial(6.015,.14), start=1/(rate*(box ? .0008:.0018));
  let p=0, env=1,snap=1,edge=1,ring=1;
  for(let i=at;i<end;i++){
    const decay=i<gate?1:1-(i-gate)/release;
    const sustain=.55*sine[p&M]+.24*sine[(p*(1-d))&M]+.21*sine[(p*(1+d*1.19))&M];
    const body=ring*(g2*sine[(p*f2)&M]+g3*sine[(p*f3)&M]);
    const overtones=velocity*edge*(g4*sine[(p*f4)&M]+g5*sine[(p*6.015)&M]);
    out[i]+=amp*Math.min(1,(i-at)*start)*env*decay*decay*(sustain+body+overtones+.18*snap*noise());
    env*=decayRate;
    p+=step; snap*=hammer; edge*=bright; ring*=mid;
  }
}

// A plucked delay line, with fractional compensation for the damping filter
// and pick location. The shamisen uses a narrow bridge rattle, while the
// electric guitar has a saturating amp followed by a cabinet low pass.
function pluck(out,rate,e,at,gate,noise){
  const shamisen=e.track===18, pitch=hz(e.note);
  const mute=!shamisen&&(e.articulation==='mute'||(!e.articulation&&(gate-at)<rate*.102));
  const slide=e.articulation==='slide';
  const period=rate/pitch, damp=shamisen ? .21:mute ? .43:.29;
  const delay=Math.max(2,period-damp);
  const size=Math.ceil(delay*1.25)+4;
  const string=new Float32Array(size);
  const bend=slide ? .186:shamisen ? .043:.009;
  const settling=fall(rate,slide ? .026:.006);
  const loss=Math.exp(-1/(pitch*(shamisen ? .29:mute ? .093:1.1)));
  const release=rate*(shamisen ? .13:mute ? .028:.071);
  const end=Math.min(out.length,Math.ceil(gate+release));
  const attack=1/(rate*(shamisen ? .0007:.0016));
  const pick=shamisen ? .19:.26;
  for(let j=0;j<size;j++){
    const p=((j-size)/period+4)%1;
    string[j]=1.4*(Math.min(p/pick,(1-p)/(1-pick))-.5)+noise()*(shamisen ? .45:.14);
  }
  const cabinet=lp(rate,shamisen?7140:3480), hp=lp(rate,shamisen?130:68);
  const transient=fall(rate,.015), lift=e.velocity*(shamisen ? .28:.207);
  let head=0,bendEnv=1,last=0,pre=0,dc=0,click=1;
  for(let i=at;i<end;i++){
    let x=head-delay*(1+bend*bendEnv);
    if(x<0)x+=size;
    const n=x|0, value=string[n]+(string[(n+1)%size]-string[n])*(x-n);
    string[head]=loss*(value+damp*(last-value));
    if(++head===size)head=0;
    const tail=i<gate?1:1-(i-gate)/release;
    const attackNoise=noise()*click;
    const raw=shamisen
      ? 1.05*value+.31*Math.abs(value)+.31*attackNoise+.36*(value-last)
      : shape((value+.035*attackNoise)*(4.2+e.velocity*6));
    pre+=cabinet*(raw-pre);
    dc+=hp*(pre-dc);
    out[i]+=lift*Math.min(1,(i-at)*attack)*tail*tail*(pre-dc);
    click*=transient; last=value; bendEnv*=settling;
  }
}

function choir(out,rate,e,at,gate,noise){
  const chop=e.track===21;
  const f=hz(e.note),step=f*N/rate;
  const a=bank(rate,f,chop?'ee':'oo'),b=bank(rate,f,'ah');
  const volume=e.velocity*(chop ? .222:.179), release=rate*(chop ? .073:.28);
  const attack=1/Math.min((gate-at)*.42,rate*(chop ? .006:.086));
  const end=Math.min(out.length,Math.ceil(gate+release));
  const onset=fall(rate,chop ? .019:.145),vowel=fall(rate,chop ? .04:.42);
  const speed=(chop?5.7:4.8)*N/rate, lfoStart=noise()*N;
  const glide=chop?(noise()>.25 ? .092:-.085):.019;
  let p=0,breath=1,morph=1,lfo=lfoStart,air=0;
  for(let i=at;i<end;i++){
    const t=i-at,tail=i<gate?1:1-(i-gate)/release;
    p+=step*(1-glide*breath+.004*(1-breath)*sine[lfo&M]);
    lfo+=speed;
    const mix=.23+.72*morph;
    const left=(p*1.0052+.144*N)&M,right=(p*.9933-.206*N)&M;
    const lead=a[p&M]*mix+b[p&M]*(1-mix);
    const support=chop ? .13*b[(2*p)&M]:.25*(a[left]+b[right]);
    const hiss=noise();
    air+=.5*(hiss-air);
    const sound=(chop?1:.71)*lead+support+(hiss-air)*(.021+.21*breath);
    out[i]+=volume*Math.min(1,t*attack)*tail*tail*sound;
    breath*=onset; morph*=vowel;
  }
}

// Seven oscillators sharing a center frequency. The pad has a slower
// opening filter and a gentler, hollow spectrum.
export function unison(out,rate,e,at,gate,noise){
  const pad=e.track===22,f=hz(e.note);
  const wave=bank(rate,f,pad?'pad':'saw');
  const attack=1/Math.min(rate*(pad ? .166:.009),(gate-at)*.64);
  const release=rate*(pad ? .46:.144), end=Math.min(out.length,Math.ceil(gate+release));
  const step=N*f/rate, amp=(pad ? .148:.264)*e.velocity;
  const a=N*(.065+.045*noise()),b=N*(.174+.071*noise()),c=N*(.355+.101*noise());
  const spread=pad ? .0035:.0069;
  const cutoff=lp(rate,pad?830+f:3000+2*f),edge=lp(rate,pad?3200:8700)-cutoff;
  let p=0,v=0,sweep=1;
  const decay=fall(rate,pad ? .4:.11);
  for(let i=at;i<end;i++){
    const tail=i<gate?1:1-(i-gate)/release;
    const d=p*spread;
    const narrow=wave[(p+d+a)&M]+wave[(p-d*.94-a)&M];
    const medium=wave[(p+d*1.87-b)&M]+wave[(p-d*2.18+b)&M];
    const wide=wave[(p+d*3.26+c)&M]+wave[(p-d*3.05-c)&M];
    const sound=.419*wave[p&M]+.205*narrow+.168*medium+.147*wide;
    v+=(cutoff+edge*(pad?1-sweep:sweep))*(sound-v);
    out[i]+=amp*Math.min(1,(i-at)*attack)*tail*tail*v;
    p+=step; sweep*=decay;
  }
}

export function windAndBow(out,rate,e,at,gate,noise){
  const brass=e.track===13,cello=e.track===14;
  const f=hz(e.note),step=f*N/rate;
  const wave=bank(rate,f,brass?'brass':cello?'cello':'organ');
  const spiccato=cello&&e.articulation==='spiccato', slur=cello&&e.articulation==='legato';
  const attack=1/Math.min((gate-at)*.38,rate*(brass ? .028:spiccato ? .009:cello ? .034:.012));
  const release=rate*(brass ? .106:spiccato ? .055:cello ? .155:.25);
  const end=Math.min(out.length,Math.ceil(gate+release));
  const volume=e.velocity*(brass ? .226:cello ? .218:.148);
  const fade=fall(rate,brass ? .031:cello ? .052:.012);
  const trem=N/rate*((cello?5.25:4.8)+noise()*.31);
  const cutoff=lp(rate,f+520),width=lp(rate,f+6300)-cutoff;
  const pressure=spiccato?fall(rate,.084):1;
  let p=0,tongue=slur ? .4:1,lfo=0,filter=0,bow=1;
  for(let i=at;i<end;i++){
    const tail=i<gate?1:1-(i-gate)/release;
    const vib=sine[lfo&M]*(1-tongue);
    p+=step*(1+(cello ? .006:brass ? .0027:.00052)*vib-tongue*(brass ? .075:cello ? .016:.002));
    const base=wave[p&M];
    const color=brass ? .77*base+.25*wave[(p*1.0049)&M]+.12*sine[(2*p)&M]
      :cello?base+(.013+.115*tongue)*noise()
      :base+.35*sine[(.5*p)&M]+.238*wave[(p*.9981+.11*N)&M];
    const open=brass ? .14+e.velocity*.82*(1-tongue):cello ? .61+.22*tongue:.94;
    filter+=(cutoff+width*open)*(color-filter);
    out[i]+=volume*Math.min(1,(i-at)*attack)*tail*tail*filter*bow;
    tongue*=fade; lfo+=trem; bow*=pressure;
  }
}

function membrane(out,rate,e,at,gate,noise){
  const taiko=e.track===17;
  const f=taiko?({36:65,43:85,48:131,52:206}[e.note]||98):hz(e.note);
  const step=N*f/rate*(1+.004*noise()), amp=(taiko ? .33:.27)*e.velocity;
  const time=taiko ? .113:.27;
  const release=rate*(taiko ? .29:.53),end=Math.min(out.length,Math.ceil(gate+release));
  const fade=fall(rate,time),hit=fall(rate,taiko ? .006:.012),pitch=fall(rate,.026);
  const onset=1/(rate*(taiko ? .00084:.0038));
  const f2=taiko?1.59:1.498, f3=taiko?2.14:1.984;
  let p=0,skin=1,snap=1,bend=1,smooth=0;
  for(let i=at;i<end;i++){
    const tail=i<gate?1:1-(i-gate)/release;
    p+=step*(1+(taiko ? .74:.18)*bend);
    smooth+=.52*(noise()-smooth);
    const body=sine[p&M]+(.31+.28*bend)*sine[(p*f2)&M]+.225*skin*sine[(p*f3)&M];
    const stick=snap*(smooth*1.69+.37*sine[(4.27*p)&M]);
    out[i]+=amp*Math.min(1,(i-at)*onset)*tail*skin*(body+stick);
    skin*=fade; snap*=hit; bend*=pitch;
  }
}

function glitch(out,rate,e,at,gate,noise){
  const f=hz(e.note), step=N*f/rate, end=Math.min(out.length,gate+Math.round(rate*.01));
  const stutter=Math.max(8,Math.round((gate-at)/(e.length>.15?4:2)));
  const hold=Math.max(1,Math.round(rate/(5300+1900*noise())));
  const ramp=1/Math.min(stutter*.16,rate*.0019);
  let p=0,value=0;
  for(let i=at;i<end;i++){
    const j=i-at,t=j%stutter;
    const octave=(Math.floor(j/stutter)%3);
    p+=step*(octave===0?1:octave===1?2:.5);
    if(j%hold===0)value=Math.round(14*sine[(p+N*.19*sine[(p*3.012)&M])&M])/14;
    out[i]+=.155*e.velocity*Math.min(1,ramp*t,ramp*(stutter-t),ramp*(end-i))*value;
  }
}

function transition(out,rate,e,at,gate,noise){
  const rise=e.note>=60, f=hz(e.note),step=N*f/rate, span=Math.max(1,gate-at);
  const end=Math.min(out.length,gate);
  let low=0,high=0,p=0;
  for(let i=at;i<end;i++){
    const t=(i-at)/span, x=rise?t:1-t;
    const cf=Math.min(.95,TAU*(190+6500*x*x)/rate);
    low+=cf*(noise()-low);
    high+=cf*.3*(low-high);
    p+=step*(rise ? .34+1.25*x*x:.6+2*x**8);
    const amp=Math.min(1,(i-at)/(.002*rate),(gate-i)/(.012*rate));
    const tone=rise ? .19*sine[p&M]:.66*sine[p&M];
    out[i]+=.185*e.velocity*amp*(rise?x:x*x)*(tone+1.72*(low-high));
  }
}

const voices=[pluck,struck,choir,unison,windAndBow,windAndBow,struck,windAndBow,
  membrane,pluck,glitch,membrane,choir,unison,transition];

export function renderVoice(config,events,track,rate,frames){
  const out=new Float32Array(frames);
  const voice=voices[track-9];
  if(!voice)return out;
  const spb=rate*60/config.bpm;
  const rng=source(config.seed^Math.imul(track,0x7a1c20d7)^Math.imul(config.variations?.[track]||0,0x6f2b652d));
  // Short plucks and chopped voices need slightly more headroom in
  // arrangements where they carry the melody over a busy kit.
  const lead=(track===9&&config.genre==='metal')||(track===18&&config.genre==='wa');
  const accent=(track===15&&config.genre==='kawaii')||(track===21&&config.genre==='future')||
    (track===19&&['neuro','breakcore','speedcore'].includes(config.genre));
  const gain=lead?1.47:accent?1.29:1;
  for(const e of events){
    if(e.track!==track||e.velocity<=0||e.length<=0)continue;
    const at=Math.max(0,Math.round(e.beat*spb)), gate=Math.round((e.beat+e.length)*spb);
    if(at>=frames||gate<=at)continue;
    // Do not let a long release resurface after an authored stop.
    const target=e.cutAt>0 ? out.subarray(0,Math.round(e.cutAt*spb)) : out;
    voice(target,rate,gain===1?e:{...e,velocity:e.velocity*gain},at,gate,rng);
  }
  return out;
}
