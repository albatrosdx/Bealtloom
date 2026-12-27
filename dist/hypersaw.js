// A brighter, layered trance stack. Nine detuned saws carry the note, with
// an octave above for air and one below for weight. The filter follows both
// velocity and a slow phrase-length sweep, so held chords keep moving.
const N=4096,M=N-1,TAU=2*Math.PI;
const sine=Float32Array.from({length:N},(_,i)=>Math.sin(TAU*i/N));
const pole=(rate,hz)=>1-Math.exp(-TAU*Math.min(hz,rate*.42)/rate);
const fall=(rate,seconds)=>Math.exp(-1/(rate*seconds));
const spread=[-.0118,-.0079,-.0049,-.0022,0,.0024,.0052,.0083,.0121];
const weight=[.52,.68,.82,.94,1,.94,.82,.68,.52];
const norm=1/Math.sqrt(weight.reduce((sum,w)=>sum+w*w,0));
const tables=new Map();

function saw(rate,hz){
  // Leave room for the sharpest detuned voice below Nyquist.
  const count=[96,72,56,42,32,24,18,13,9,6,4,2,1].find(n=>n*hz<rate*.44)||1;
  if(!tables.has(count)){
    const wave=new Float32Array(N);
    for(let k=1;k<=count;k++){
      const gain=.56/k**.72*(1-(k/(count+1))**4);
      for(let i=0;i<N;i++)wave[i]+=gain*sine[k*i&M];
    }
    tables.set(count,wave);
  }
  return tables.get(count);
}

export function hypersaw(out,rate,e,at,gate,noise){
  const hz=440*2**((e.note-69)/12),step=N*hz/rate,v=e.velocity;
  const wave=saw(rate,hz*1.013),upper=saw(rate,hz*2.02);
  const release=rate*.17,end=Math.min(out.length,Math.ceil(gate+release));
  const attack=1/Math.max(1,Math.min(rate*.004,(gate-at)*.5));
  const phase=Float64Array.from(spread,()=>N*(1+noise())/2);
  const steps=spread.map(d=>step*(1+d));
  let high=N*(1+noise())/2,higher=N*(1+noise())/2,sub=0;
  // Eight seconds per sweep, locked to song time so chord tones move together.
  const sweep=N/(8*rate),snapFall=fall(rate,.14);
  const dc=pole(rate,Math.min(320,hz*.8));
  let snap=1,a=0,b=0,bias=0,cutoff=0;
  for(let i=at;i<end;i++){
    if((i-at&31)===0){
      const open=.74+.26*sine[i*sweep&M];
      cutoff=pole(rate,(3200+11500*v*v)*open*(1+.7*snap)+hz);
    }
    let x=0;
    for(let j=0;j<9;j++){x+=weight[j]*wave[phase[j]&M];phase[j]+=steps[j]}
    x=x*norm+.24*(upper[high&M]+upper[higher&M])+.12*sine[sub&M];
    high+=step*2.0094;higher+=step*1.9911;sub+=step*.5;
    // Two poles remove the static fizz without dulling the attack.
    a+=cutoff*(x-a);b+=cutoff*(a-b);
    bias+=dc*(b-bias);
    const tail=i<gate?1:1-(i-gate)/release;
    out[i]+=.235*v*Math.min(1,(i-at)*attack)*tail*tail*(b-bias)*(1+.16*snap);
    snap*=snapFall;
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
