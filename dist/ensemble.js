// Per-note oscillators share bounded tables. The two spectra of a patch
// use the same phases so a moving filter never resets the waveform.
const size=2048,mask=size-1;
const sine=Float32Array.from({length:size},(_,i)=>Math.sin(2*Math.PI*i/size));
const tables=new Map();
function spectrum(rate,f,name,weight){
  const key=[rate,f,name].join('/');
  if(tables.has(key))return tables.get(key);
  const wave=new Float32Array(size);
  let power=0;
  for(let k=1;k<=40&&k*f<rate*.46;k++){
    const a=weight(k,k*f);
    if(!a)continue;
    power+=a*a;
    for(let i=0;i<size;i++)wave[i]+=a*sine[i*k&mask];
  }
  const gain=1/Math.sqrt(power||1);
  for(let i=0;i<size;i++)wave[i]*=gain;
  if(tables.size>=512)tables.delete(tables.keys().next().value);
  tables.set(key,wave);
  return wave;
}
const peak=(x,center,width)=>1/(1+((x-center)/width)**2);

function bass({rate,f,v,id}){
  const wobble=id==='wobble';
  // Sweep between two low-pass responses, emphasizing the cutoff.
  const dark=spectrum(rate,f,id+'Low',k=>1/(k*(1+(k/1.6)**4)));
  const bright=spectrum(rate,f,id,k=>(1+3*peak(k,wobble?7:4,1.3))/(k*(1+(k/(wobble?15:6))**4)));
  let p=0;
  return t=>{
    p+=size*f/rate;
    const sweep=wobble?.5+.49*sine[2.2*t*size&mask]:Math.exp(-t*9);
    const mix=sweep*(.35+.65*v);
    return .76*(dark[p&mask]*(1-mix)+bright[p&mask]*mix)+.51*sine[p/2&mask];
  };
}

function pluck({rate,f,v,id,noise}){
  const koto=id==='koto',wood=id==='acoustic',drive=id==='overdrive';
  const body=spectrum(rate,f,id+'Body',(k,h)=>
    (1+(wood?2*peak(h,210,70):0))*Math.abs(Math.sin(k*(koto?.38:wood?.57:.84)))/k**1.8);
  const pick=spectrum(rate,f,id,k=>Math.sin(k*(koto?.24:wood?.41:.7))/k**(koto?.48:.76));
  // Soften saturation near Nyquist and omit the second string when
  // its partial would fold back into the audible band.
  const grit=Math.min(1,rate/(12*f));
  const ring=2.008*f<rate*.46?.31:0;
  const decay=(koto?1.55:wood?.88:1.85)/(1+f/1500);
  let p=0;
  return t=>{
    p+=size*f/rate*(1+(koto?.035:.009)*v*Math.exp(-t*30));
    const edge=Math.exp(-t*(koto?4:wood?7:3));
    const x=(body[p&mask]+v*(drive?.38:.82)*pick[p&mask]*edge)*Math.exp(-t/decay)
      +noise()*.48*v*Math.exp(-t*145);
    if(drive)return .86*Math.tanh(x*(1+grit*(1+5*v)));
    if(koto)return .81*x+ring*sine[2.008*p&mask]*Math.exp(-t/1.45);
    return wood?.85*x:x;
  };
}

function choir({rate,f,v,noise}){
  const vowel=(name,a,b)=>spectrum(rate,f,name,(k,h)=>
    (.6+4*peak(h,a,100)+6*peak(h,b,155)+3*peak(h,2650,225))/k**.83);
  const oo=vowel('oo',360,820),ah=vowel('ah',790,1210);
  const singers=[-.006,-.002,.003,.006].map(detune=>({
    p:size*noise(),step:size*f/rate*(1+detune),speed:size*(4.9+.7*noise()),offset:size*noise()
  }));
  return t=>{
    const open=(.47+.49*v)*(1-Math.exp(-t*5));
    let sum=0;
    for(const s of singers){
      s.p+=s.step*(1+.004*sine[s.speed*t+s.offset&mask]+.002*sine[s.speed*t*.13+s.offset&mask]);
      sum+=oo[s.p&mask]*(1-open)+ah[s.p&mask]*open;
    }
    return .52*sum;
  };
}

function flute({rate,f,v,noise}){
  const air=spectrum(rate,f,'flute',k=>[0,1,.46,.25,.09,.13][k]);
  let p=0,low=0,high=0;
  return t=>{
    const breath=noise();
    low+=Math.min(1,23000/rate)*(breath-low);
    high+=Math.min(1,4800/rate)*(low-high);
    p+=size*f/rate*(1-.057*Math.exp(-t*27)+.009*Math.min(1,t*3)*sine[t*size*5&mask]+.009*low);
    return (air[p&mask]*(.72+.28*v)+(.28+.96*Math.exp(-t*19))*(low-high))*(1+.07*sine[t*size*5&mask]);
  };
}

function drum({rate,f,v,noise}){
  // Compress keyboard pitches into the resonant range of a large shell.
  const step=size*Math.min(215,Math.max(43,78*(f/220)**.34))/rate;
  let p=0;
  return t=>{
    p+=step*(1+.55*v*Math.exp(-t*30));
    return 1.6*(sine[p&mask]*Math.exp(-t*3.6)+.56*sine[p*1.51&mask]*Math.exp(-t*6)
      +v*(.44*sine[p*3.17&mask]*Math.exp(-t*13)+noise()*.74*Math.exp(-t*105)));
  };
}

function organ({rate,f,id,noise}){
  const church=id==='pipe';
  const stops=church?[0,1,.69,.23,.48,.08,.19,0,.21]:[0,1,.42,.71,.19,.36,.08];
  const wave=spectrum(rate,f,id,k=>stops[k]);
  let p=size*noise(),q=size*noise();
  return t=>{
    p+=size*f/rate;
    q+=size*f/rate*(church?1.002:1+.005*sine[t*size*5.8&mask]);
    return (.74*wave[p&mask]+.44*wave[q&mask]+(church?.44:.27)*sine[p/2&mask])
      *(church?1:1+.14*sine[t*size*5.8&mask])+noise()*.24*Math.exp(-t*150);
  };
}

// Attack and release in seconds, followed by the per-note signal factory.
const patches={
  sub:[.006,.13,bass],wobble:[.004,.11,bass],
  acoustic:[.001,.22,pluck],clean:[.002,.31,pluck],overdrive:[.002,.16,pluck],
  choir:[.16,.72,choir],koto:[.001,.85,pluck],shakuhachi:[.025,.21,flute],
  taiko:[.0008,.75,drum],pipe:[.045,.46,organ],drawbar:[.005,.095,organ]
};
export function ensembleNote(out,rate,e,at,gate,id,noise){
  if(!Object.hasOwn(patches,id))return;
  const [attack,release,make]=patches[id],v=e.velocity;
  const sample=make({rate,f:440*2**((e.note-69)/12),v,id,noise});
  const end=Math.min(out.length,Math.ceil(gate+release*rate));
  const rise=Math.max(1,Math.min(attack*rate,gate-at));
  for(let i=at;i<end;i++){
    const tail=i<gate?1:1-(i-gate)/(release*rate);
    out[i]+=.179*v*Math.min(1,(i-at)/rise)*tail*tail*sample((i-at)/rate);
  }
}
