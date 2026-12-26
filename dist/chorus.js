// A moving fractional delay feeds only the stereo difference. The mono
// sum retains the original seven oscillators, even at maximum width.
export function chorus(rate){
  const delay=new Float32Array(Math.ceil(.016*rate)+2);
  let head=0,last=-1;
  return (x,frame)=>{
    // Sparse stems and muted channels can skip entire blocks.
    if(frame!==last+1)delay.fill(0);
    last=frame;
    const lag=rate*(.012+.003*Math.sin(frame*2*Math.PI*.37/rate));
    const pos=(head+delay.length-lag)%delay.length,i=Math.floor(pos);
    const y=delay[i]+(delay[(i+1)%delay.length]-delay[i])*(pos-i);
    delay[head]=x;
    if(++head===delay.length)head=0;
    return .42*y;
  };
}
