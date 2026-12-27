// A brighter, layered trance stack. Nine detuned saws carry the note, with
// an octave above for air and one below for weight. The filter follows both
// velocity and a slow phrase-length sweep, so held chords keep moving.
const N=4096,M=N-1,TAU=2*Math.PI;
const sine=Float32Array.from({length:N},(_,i)=>Math.sin(TAU*i/N));
const pole=(rate,hz)=>1-Math.exp(-TAU*Math.min(hz,rate*.42)/rate);
const fall=(rate,seconds)=>Math.exp(-1/(rate*seconds));
const spread=[-.0136,-.0091,-.0056,-.0025,0,.0028,.006,.0096,.014];
const weight=[.7,.82,.92,.98,1,.98,.92,.82,.7];
const norm=1/Math.sqrt(weight.reduce((sum,w)=>sum+w*w,0));
const tables=new Map();

function saw(rate,hz){
  // Leave room for the sharpest detuned voice below Nyquist.
  const count=[96,72,56,42,32,24,18,13,9,6,4,2,1].find(n=>n*hz<rate*.44)||1;
  if(!tables.has(count)){
    const wave=new Float32Array(N);
    for(let k=1;k<=count;k++){
      const gain=.58/k**.8*(1-(k/(count+1))**4);
      for(let i=0;i<N;i++)wave[i]+=gain*sine[k*i&M];
    }
    tables.set(count,wave);
  }
  return tables.get(count);
}

export function hypersaw(out,rate,e,at,gate,noise){
  const hz=440*2**((e.note-69)/12),step=N*hz/rate,v=e.velocity;
  const wave=saw(rate,hz*1.015),upper=saw(rate,hz*2.02);
  // Held pads ring on. Rhythmic notes close quickly so every attack reads.
  const held=e.track===22||gate-at>rate*.55;
  const release=rate*(held?.17:.045),end=Math.min(out.length,Math.ceil(gate+release));
  const attack=1/Math.max(1,Math.min(rate*.0012,(gate-at)*.5));
  const phase=Float64Array.from(spread,()=>N*(1+noise())/2);
  const steps=spread.map(d=>step*(1+d));
  let high=N*(1+noise())/2,higher=N*(1+noise())/2,sub=0;
  // Eight seconds per sweep, locked to song time so chord tones move together.
  const sweep=N/(8*rate),snapFall=fall(rate,held?.14:.05),punch=held?.16:.95;
  const dc=pole(rate,Math.min(330,hz*.8));
  let snap=1,a=0,b=0,bias=0,cutoff=0;
  for(let i=at;i<end;i++){
    if((i-at&31)===0){
      const open=.74+.26*sine[i*sweep&M];
      cutoff=pole(rate,(3200+11500*v*v)*open*(1+.7*snap)+hz);
    }
    let x=0;
    for(let j=0;j<9;j++){x+=weight[j]*wave[phase[j]&M];phase[j]+=steps[j]}
    x=x*norm+.3*(upper[high&M]+upper[higher&M])+.12*sine[sub&M];
    high+=step*2.0094;higher+=step*1.9911;sub+=step*.5;
    // Two poles remove the static fizz without dulling the attack.
    a+=cutoff*(x-a);b+=cutoff*(a-b);
    bias+=dc*(b-bias);
    const tail=i<gate?1:1-(i-gate)/release;
    out[i]+=.235*v*Math.min(1,(i-at)*attack)*tail*tail*(b-bias)*(1+punch*snap)*(held?1:.86);
    snap*=snapFall;
  }
}

// Offbeat trance bass: a clean sub and second harmonic under a short, biting
// filter pluck. The fundamental never detunes, so it stays solid in mono.
export function hyperbass(out,rate,e,at,gate){
  const hz=440*2**((e.note-69)/12),step=N*hz/rate,v=e.velocity,wave=saw(rate,hz*1.01);
  const release=rate*.018,end=Math.min(out.length,Math.ceil(gate+release));
  const attack=1/Math.max(1,Math.min(rate*.0015,(gate-at)*.5)),snapFall=fall(rate,.055);
  let p=0,snap=1,a=0,b=0,cutoff=0;
  for(let i=at;i<end;i++){
    if((i-at&15)===0)cutoff=pole(rate,260+hz*2+4200*v*snap);
    const x=wave[p&M]+.7*wave[p*1.006&M]+.7*wave[p*.994&M];
    a+=cutoff*(x-a);b+=cutoff*(a-b);
    const tail=i<gate?1:1-(i-gate)/release;
    const body=.44*sine[p&M]+.62*sine[2*p&M]+.42*b;
    out[i]+=.33*v*Math.min(1,(i-at)*attack)*tail*tail*Math.tanh(1.25*body)*(1+.25*snap);
    p+=step;snap*=snapFall;
  }
}

// Three unrelated delay times decorrelate the sides across the whole stack.
// Only the difference channel is written: summing to mono restores the dry
// voice exactly. Low frequencies stay centered behind the kick and bass.
export function dimension(rate){
  const delay=new Float32Array(Math.ceil(.027*rate)+3);
  const taps=[[.0071,.0013,.31,.74],[.0127,.0019,.23,-.62],[.0213,.0024,.17,.5]];
  const lowpass=pole(rate,260);
  let head=0,last=-1,low=0;
  return (x,frame)=>{
    if(frame!==last+1){delay.fill(0);low=0}
    last=frame;
    let y=0;
    for(const [time,depth,speed,gain] of taps){
      const lag=rate*(time+depth*Math.sin(frame*TAU*speed/rate));
      const pos=(head+delay.length-lag)%delay.length,i=Math.floor(pos);
      y+=gain*(delay[i]+(delay[(i+1)%delay.length]-delay[i])*(pos-i));
    }
    delay[head]=x;
    if(++head===delay.length)head=0;
    low+=lowpass*(y-low);
    return .7*(y-low);
  };
}
