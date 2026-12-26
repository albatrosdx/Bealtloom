// Render each key once per stem. Two excitation spectra share the same
// string modes, so interpolating hammer hardness never cancels the attack.
function strike(note,rate,length){
  const f=440*2**((note-69)/12),low=1/(1+(f/156)**2);
  const soft=new Float32Array(length),edge=new Float32Array(length);
  const stiffness=.000105+.00024*low+.00012*(f/440)**1.7;
  const strings=note<31?[0]:note<43?[0,-.0014]:[0,-.00083,.00112];
  const life=2.95/(1+(f/370)**.92);
  for(let n=1;n<=32;n++){
    const hz=f*n*Math.sqrt((1+stiffness*n*n)/(1+stiffness));
    if(hz>rate*.46)break;
    // Hammer position suppresses every eighth mode. The soundboard
    // radiates bass fundamentals less efficiently than their overtones.
    const weight=Math.sin(n*.395)*2.6/n**1.34*Math.min(1,hz/89);
    const dull=weight/(1+((n-1)/(1.65+low*3))**2);
    const bright=weight/(1+((n-1)/(5+low*7))**2)-dull;
    const sustain=life/(1+.24*(n-1)**1.45);
    for(let k=0;k<(n>7?1:strings.length);k++){
      const phase=2*Math.PI*hz*(1+strings[k])/rate;
      const tau=sustain*(k===0?.76:1.38);
      const decay=Math.exp(-1/(rate*tau)),a=2*Math.cos(phase)*decay,b=decay*decay;
      const end=Math.min(length,Math.ceil(rate*tau*9));
      let prev=0,y=Math.sin(phase)*(n>7?1:k===0?.54+.46/strings.length:.46/strings.length);
      for(let j=0;j<end;j++){
        soft[j]+=dull*y;
        edge[j]+=bright*y;
        const next=a*y-b*prev;
        prev=y;y=next;
      }
    }
  }
  // Felt contact and low bridge knock, with a deterministic noise burst.
  let seed=note+1,noise=0;
  for(let j=0;j<Math.min(length,rate*.09);j++){
    seed=Math.imul(seed,1664525)+1013904223|0;
    noise+=Math.min(.85,12500/rate)*(seed/2147483648-noise);
    const t=j/rate;
    edge[j]+=.36*noise*Math.exp(-t*210)+.17*Math.sin(2*Math.PI*124*t)*Math.exp(-t*69);
  }
  return {soft,edge};
}

export function renderPiano(notes,rate,frames,spb){
  const out=new Float32Array(frames),keys=new Map(),chord=new Map();
  for(const e of notes){
    const at=Math.round(e.beat*spb);
    if(at>=frames)continue;
    if(!keys.has(e.note))keys.set(e.note,[]);
    const stop=e.cutAt>e.beat?Math.round(e.cutAt*spb):frames;
    keys.get(e.note).push({at,stop,gate:Math.max(rate*.022,Math.round(e.length*spb)),v:Math.min(1,e.velocity)});
    chord.set(at,(chord.get(at)??0)+1);
  }
  for(const [note,hits] of keys){
    const release=.23+.16*Math.max(0,(60-note)/39)+.32*Math.max(0,Math.min(1,(note-74)/14));
    const tail=Math.ceil(rate*release);
    const length=hits.reduce((max,h)=>Math.max(max,Math.min(frames-h.at,h.gate+tail,rate*24)),0);
    const {soft,edge}=strike(note,rate,length);
    for(const {at,stop,gate,v} of hits){
      const gain=.246*v**1.13/chord.get(at)**.31;
      const attack=1/(rate*(.006-.0045*v)),hardness=v*v;
      const end=Math.min(frames-at,stop-at,gate+tail,length);
      for(let j=0;j<end;j++){
        const damper=Math.min(1,(Math.min(gate+tail,length)-j)/tail);
        out[at+j]+=gain*Math.min(1,j*attack)*damper**3*(soft[j]+hardness*edge[j]);
      }
    }
  }
  // Short, diffuse reflections from the case, before the shared room FX.
  for(const [ms,gain] of [[7.3,.103],[12.7,-.086],[23.1,.068],[37.4,.051]]){
    const lag=Math.round(rate*ms/1000);
    for(let j=lag;j<frames;j++)out[j]+=gain*out[j-lag];
  }
  return out;
}
