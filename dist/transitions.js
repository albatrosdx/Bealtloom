export const effects={rise:'ライザー',impact:'インパクト',reverse:'逆再生シンバル'};
export function validTransitions(c){
  const rows=c.transitions;
  return rows===undefined||Array.isArray(rows)&&rows.length<=128&&rows.every(e=>
    e&&typeof e==='object'&&Object.keys(e).length===3&&typeof e.kind==='string'&&Object.hasOwn(effects,e.kind)&&
    Number.isFinite(e.beat)&&e.beat>=0&&Number.isFinite(e.length)&&e.length>=.25&&e.length<=16&&e.beat+e.length<=4*c.bars)&&
    rows.reduce((sum,e)=>sum+e.length,0)<=512;
}

export function transitionPCM(kind,rate,size){
  const pcm=new Float32Array(size);
  let seed=733,low=0,phase=0;
  for(let j=0;j<size;j++){
    const t=j/rate,x=j/size;
    seed=Math.imul(seed,1664525)+1013904223|0;
    const noise=seed/2147483648;
    low+=(.08+.56*x)*(noise-low);
    let v;
    if(kind==='rise'){
      phase+=2*Math.PI*165*2**(3*x)/rate;
      v=x*x*(.125*Math.sin(phase)+.063*Math.sin(phase*1.012)+.25*low);
    }else if(kind==='impact'){
      phase+=2*Math.PI*(48+153*Math.exp(-36*t))/rate;
      v=Math.exp(-5*x)*(.39*Math.sin(phase)+.26*noise*Math.exp(-12*t)+.16*low);
    }else{
      v=Math.exp(-4.5*x)*(.32*(noise-low)+.045*(Math.sin(t*21043)+Math.sin(t*29700)));
    }
    pcm[kind==='reverse'?size-1-j:j]=v*Math.min(1,t/.004,(size-1-j)/(.018*rate));
  }
  return pcm;
}
