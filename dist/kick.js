export const kickNames={punch:'パンチ',deep:'ディープ',trance:'トランス',core:'ハードコア'};
export const drumPart=(c,i)=>(c.copies?.[i]?.voice??i)===3;

export function setKick(c,i,tone){
  if(tone){
    c.kickTones??={};
    c.kickTones[i]=tone;
  }else if(c.kickTones){
    delete c.kickTones[i];
    if(!Object.keys(c.kickTones).length)delete c.kickTones;
  }
}

// Build one kick per drum stem. Leave both existing kits' PRNG draws intact
// so swapping kick never changes the sample chosen for a hat, snare or riser.
export function kickPlayer(tone,events,rate,spb){
  if(!tone)return;
  const core=tone==='core',deep=tone==='deep',hard=tone==='trance'||core;
  const duration=core?.34:deep?.55:hard?.31:.19;
  const pcm=new Float32Array(Math.round(duration*rate));
  const base=core?56:deep?44:hard?51:66,drive=core?3.4:deep?.32:hard?2.45:.83;
  let phase=0,dc=0,seed=321,air=0;
  for(let i=0;i<pcm.length;i++){
    const t=i/rate;
    const bend=Math.exp(-t/(deep?.021:hard?.013:.008));
    const snap=Math.exp(-t/(hard?.0031:.0019));
    phase+=2*Math.PI/rate*(base+(hard?174:103)*bend+(hard?620:330)*snap);
    seed=Math.imul(seed,1664525)+1013904223|0;
    const noise=seed/2147483648;
    air+=Math.min(.9,15800/rate)*(noise-air);
    const shell=Math.sin(phase)+(deep?.18:.11)*Math.sin(phase*2)*Math.exp(-t*9);
    const body=Math.tanh(shell*drive)/Math.tanh(drive);
    const click=snap*((noise-air)*.62+.42*Math.sin(4*phase));
    const env=Math.exp(-t/(core?.165:deep?.158:hard?.106:.057));
    const x=(core?.54:deep?.42:hard?.49:.61)*(body*env+(deep?.32:1)*click);
    dc+=54/rate*(x-dc);
    pcm[i]=(x-dc)*Math.min(1,t/.00063,(duration-t)/.024);
  }
  // Close the old sub tail before a retrigger. Scale coincident hits
  // together so that overlapping notes retain their relative velocities.
  const hits=new Map();
  for(const e of events){
    if(e.track!==3||e.note!==36||e.velocity<=0||e.length<=0)continue;
    const at=Math.round(e.beat*spb);
    if(!hits.has(at))hits.set(at,{sum:0,span:Infinity});
    hits.get(at).sum+=e.velocity;
  }
  const frames=[...hits.keys()].sort((a,b)=>a-b);
  for(let i=1;i<frames.length;i++)hits.get(frames[i-1]).span=frames[i]-frames[i-1];
  return (out,at,velocity)=>{
    const {span,sum}=hits.get(at);
    const end=Math.min(pcm.length,out.length-at,span);
    const fade=Math.max(1,Math.min(rate*.006,span*.3));
    const gain=velocity/Math.max(1,sum/1.15);
    for(let i=0;i<end;i++)out[at+i]+=pcm[i]*gain*Math.min(1,(span-i)/fade);
  };
}
