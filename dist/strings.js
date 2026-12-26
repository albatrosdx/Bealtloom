// Bowed-string voices. The same score can be bounced as isolated stems or
// mixed with the arcade synth without changing any bowing or tuning.
const N=4096, MASK=N-1, TAU=2*Math.PI;
const sine=Float32Array.from({length:N},(_,i)=>Math.sin(i*TAU/N));
const hz=n=>440*2**((n-69)/12);
const decay=(rate,seconds)=>Math.exp(-1/(rate*seconds));
const pole=(rate,f)=>1-Math.exp(-TAU*f/rate);
function random(seed){
  let x=seed|0 || 0x24cb5bee;
  return ()=>{
    x^=x<<13;x^=x>>>17;x^=x<<5;
    return x/2147483648;
  };
}

// Approximate the air, top/back plate and bridge modes with band-shaped
// boosts in the harmonic domain. The lower strings have a larger body.
function resonance(hz,solo){
  const f=hz/(solo?1:.63);
  const bump=(center,band)=>1/(1+((f-center)/band)**2);
  return (.47+.48*bump(280,32)+.62*bump(453,54)+.45*bump(553,40)
    +.35*bump(708,76)+.52*bump(1030,150)+.34*bump(1530,190)
    +.91*bump(2510,450)+.58*bump(3410,520)+.29*bump(4640,620))
    /(1+(hz/(solo?5420:4170))**2);
}

// At a fixed pitch, interpolate between two bow positions/pressures as
// the string speaks. The bridge accentuates different partials in each
// register. Each bank is band limited with headroom for pitch motion.
const banks=new Map();
function bowed(note,solo,rate){
  const id=rate+':'+note+':'+Number(solo);
  if(banks.has(id))return banks.get(id);
  const root=hz(note),limit=Math.min(10500,rate*.435);
  const body=new Float32Array(N),edge=new Float32Array(N);
  let energy=0;
  for(let h=1;h<=46&&root*h<limit;h++){
    const freq=root*h;
    const mode=resonance(freq,solo)*(.87+.13*Math.sin(13.17+h*1.93+freq*.014));
    const rolloff=1-(freq/limit)**5;
    const bridge=solo&&h>1?1.19+.46*Math.min(1,(h-2)/3):1;
    const base=rolloff*(mode*bridge+(h===1?(solo ? .22:.34):0))/h**.82;
    const soft=base*(.33+.67*Math.cos(h*.177)**2)/(1+(freq/4220)**2);
    const firm=base*(.44+.56*Math.cos(h*.103)**2)*(.92+.79*freq/(freq+1550));
    const offset=Math.round(N*(.21*Math.sin(freq*.0021)+.096*Math.sin(h*4.17+freq*.008)));
    energy+=((soft+firm)/2)**2;
    for(let j=0;j<N;j++){
      const partial=sine[(j*h+offset)&MASK];
      body[j]+=soft*partial;edge[j]+=firm*partial;
    }
  }
  const norm=1/Math.sqrt(energy||1);
  for(let j=0;j<N;j++){
    edge[j]=(edge[j]-body[j])*norm;
    body[j]*=norm;
  }
  const tables={body,edge};
  if(banks.size>=160)banks.clear();
  banks.set(id,tables);
  return tables;
}

// A single bowed principal. Pitch settles differently on a bow change
// and on a slurred finger shift. Vibrato widens over the sustained portion.
export function violin(out,rate,event,start,gate,previous,rng,color){
  const {note,velocity,articulation}=event;
  const {body,edge}=bowed(note,true,rate);
  const held=(gate-start)/rate;
  const slur=previous && start-previous.gate<rate*.07 &&
    (articulation==='legato'||(!articulation&&start-previous.gate<rate*.003));
  const run=held<.115;
  const onset=Math.min(held*.45,slur ? .008:run ? .012:.023);
  const tail=rate*(slur ? .057:run ? .065:.119);
  const end=Math.min(out.length,Math.ceil(gate+tail));
  const bow=decay(rate,run ? .016:.036);
  const glide=decay(rate,slur ? .009:.008);
  const shift=slur?Math.max(-.045,Math.min(.045,(previous.note-note)*.011)):-.011;
  const amp=.156*velocity*(1-.009*Math.max(0,note-78));
  const step=N*hz(note)/rate,attack=1/(rate*onset);
  const speed=N*(5.73+.54*rng())/rate;
  const drift=1.74*N/rate,shimmer=11.4*N/rate;
  const depth=.0124+.002*rng(),develop=1/(rate*.165);
  const bowLo=pole(rate,1480),bowHi=pole(rate,6550);
  const tint=.15+.39*velocity*color;
  let phase=N*(1+rng()),vib=N*rng(),motion=N*rng(),resin=N*rng();
  let env=0,pressure=1,settle=1,intensity=slur ? .28:-.32;
  let lo=0,hi=0,x=(rng()*2147483647)|0;
  for(let i=start;i<end;++i){
    // Bow friction is strongest while the note catches. Use a separate
    // generator so a stem sounds consistent at different output rates.
    x^=x<<13;x^=x>>>17;x^=x<<5;
    const white=x/2147483648;
    lo+=bowLo*(white-lo);hi+=bowHi*(white-hi);
    const noise=hi-lo;
    const wander=sine[motion&MASK],ripple=sine[resin&MASK];
    motion+=drift;resin+=shimmer;
    vib+=speed*(1+.066*wander);
    intensity=Math.min(1,intensity+develop);
    const shake=Math.max(0,intensity)*sine[vib&MASK];
    phase+=step*(1+shift*settle+shake*depth+.00175*wander+.00055*ripple+.002*noise);
    const k=phase&MASK;
    const brightness=tint+.46*pressure+.059*ripple+.12*shake+.073*wander;
    const next=(k+1)&MASK;
    const left=body[k]+edge[k]*brightness;
    const right=body[next]+edge[next]*brightness;
    const tone=left+(right-left)*(phase-Math.floor(phase));
    const air=noise*(.052+pressure*(slur ? .10:.37));
    env=Math.min(1,env+attack);
    const release=i<gate?1:1-(i-gate)/tail;
    const swell=1+.06*wander+.025*ripple+.045*shake+.12*pressure;
    out[i]+=amp*env*(2-env)*swell*release*release*(tone+air);
    pressure*=bow;settle*=glide;
  }
}

// A small section with independent starts, phases and slow pitch drift.
// Spiccato bows bounce off the string, losing brilliance ahead of volume.
function ensemble(out,rate,event,start,gate,rng,color){
  const {note,velocity,articulation}=event;
  const {body,edge}=bowed(note,false,rate);
  const held=(gate-start)/rate;
  const short=articulation==='spiccato'||(!articulation&&held<.175);
  const level=.20*velocity*(short?1.37:1);
  const step=N*hz(note)/rate;
  const attack=1/Math.min((gate-start)*.52,rate*(short ? .007:.036));
  const tail=rate*(short ? .102:.197);
  const end=Math.min(out.length,Math.ceil(gate+tail));
  const fade=decay(rate,short ? .101:.78),bow=decay(rate,short ? .021:.085);
  const vibStep=N*(4.99+.56*rng())/rate;
  const detune=.0045+.0017*rng();
  const tint=.15+.39*velocity*color;
  const offset=.06*rng();
  let ph1=rng()*N,ph2=rng()*N,ph3=rng()*N;
  let vibr=N*rng(),mod=N*rng(),env=0,ring=1,bite=1;
  for(let i=start;i<end;i++){
    vibr+=vibStep;mod+=vibStep*.828;
    const v1=sine[vibr&MASK],v2=sine[mod&MASK];
    ph1+=step*(1+.004*v1);
    ph2+=step*(1+detune+.006*v2);
    ph3+=step*(1-detune-.003*(v1+v2));
    const j=ph1&MASK,k=ph2&MASK,l=ph3&MASK;
    const c=tint+.53*bite+offset;
    const a=body[j]+edge[j]*(c+.08*v1);
    const b=body[k]+edge[k]*(c+.11*v2);
    const d=body[l]+edge[l]*(c-.06*v2);
    env=Math.min(1,env+attack);
    const release=i<gate?1:1-(i-gate)/tail;
    const sound=.61*a+.56*b*Math.min(1,1.55*env)+.55*d*env;
    out[i]+=level*env*release*release*(short?ring:.72+.28*ring)*sound;
    ring*=fade;bite*=bow;
  }
}

// Damped four-delay room. Clearing the returns at a cut prevents any
// residual ringing during the authored one-beat stops or the next attack.
function hall(out,rate,solo,genre,cuts,spb){
  const mix=(solo ? .23:.195)*(genre==='hitech' ? .7:1);
  const a=Math.round(rate*.0297),b=Math.round(rate*.0371);
  const c=Math.round(rate*.0437),d=Math.round(rate*.0531);
  const A=new Float32Array(a),B=new Float32Array(b),C=new Float32Array(c),D=new Float32Array(d);
  const damp=pole(rate,4260);
  const ramp=Math.round(rate*.006),fade=Math.round(rate*.022);
  let p=0,q=0,r=0,s=0,one=0,two=0,three=0,four=0;
  let start=0;
  for(let cut=0;cut<=cuts.length;++cut){
    const end=Math.min(out.length,cut===cuts.length?out.length:Math.round(cuts[cut]*spb));
    for(let i=start;i<end;i++){
      const v=out[i];
      one+=damp*(A[p]-one);two+=damp*(B[q]-two);
      three+=damp*(C[r]-three);four+=damp*(D[s]-four);
      const u=(one+two+three+four)*.5;
      A[p]=v+.65*(one-u);B[q]=v+.65*(two-u);
      C[r]=-v+.65*(three-u);D[s]=v+.65*(four-u);
      if(++p===a)p=0;if(++q===b)q=0;if(++r===c)r=0;if(++s===d)s=0;
      const wet=v+mix*(one-two+three+four)*.5;
      const abs=Math.abs(wet),over=abs-.355;
      out[i]=abs>.355?Math.sign(wet)*(.355+over/(1+5.2*over)):wet;
    }
    const duration=end===out.length?fade:ramp;
    for(let i=Math.max(start,end-duration);i<end;++i)out[i]*=(end-1-i)/duration;
    if(end===out.length)return;
    start=Math.min(out.length,Math.round((cuts[cut]+1)*spb));
    out.fill(0,end,start);
    A.fill(0);B.fill(0);C.fill(0);D.fill(0);
    one=two=three=four=0;
  }
}

export function renderStrings(config,events,track,sampleRate,frames){
  const {bpm,seed,variations=[],genre,mood}=config;
  const solo=track===5;
  const out=new Float32Array(frames);
  const spb=sampleRate*60/bpm;
  const rng=random(seed^Math.imul(track+1,0x5354f955)^Math.imul(variations[track]||0,0x614194e5));
  const color={bright:1.14,chill:.78,dark:.76,wistful:.95,intense:1.19,dream:.84}[mood]||1;
  let previous;
  const cuts=[];
  for(const event of events){
    if(event.track!==track||event.velocity<=0||event.length<=0)continue;
    const start=Math.max(0,Math.round(event.beat*spb));
    const gate=Math.round((event.beat+event.length)*spb);
    if(start>=frames||gate<=start)continue;
    if(event.cutAt>0&&cuts.at(-1)!==event.cutAt)cuts.push(event.cutAt);
    if(solo)violin(out,sampleRate,event,start,gate,previous,rng,color);
    else ensemble(out,sampleRate,event,start,gate,rng,color);
    previous={note:event.note,gate};
  }
  if(previous)hall(out,sampleRate,solo,genre,cuts,spb);
  return out;
}
