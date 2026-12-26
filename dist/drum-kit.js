import {drumPart} from './kick.js';

export const drums={36:'キック',38:'スネア',39:'クラップ',42:'HH',45:'タム',46:'Open',49:'Crash',51:'Ride'};
export const colors={'':'既定',tight:'タイト',room:'ルーム'};
export const pieces=Object.keys(drums).map(Number).slice(1);
export function setKit(c,i,kit){
  if(kit&&Object.keys(kit).length){
    c.drumKits??={};
    c.drumKits[i]={...kit};
  }else if(c.drumKits){
    delete c.drumKits[i];
    if(!Object.keys(c.drumKits).length)delete c.drumKits;
  }
}
export function validKits({config:c,volumes,samples}){
  const map=x=>x&&typeof x==='object'&&!Array.isArray(x);
  return c.drumKits===undefined||map(c.drumKits)&&Object.entries(c.drumKits).every(([i,k])=>
    String(+i)===i&&Number.isInteger(+i)&&+i>=0&&+i<volumes.length&&drumPart(c,+i)&&!samples?.[i]&&
    map(k)&&Object.entries(k).every(([n,v])=>String(+n)===n&&pieces.includes(+n)&&['tight','room'].includes(v)));
}

// Always build the stock hit first so its random draws stay in sequence.
export function customHit(rate,note,color,stock){
  if(!color)return stock;
  const room=color==='room',shell=note===38||note===45,clap=note===39;
  const duration=({38:.22,39:.19,42:.075,45:.3,46:.32,49:.98,51:.55})[note]*(room?1.6:.74);
  const pcm=new Float32Array(Math.ceil(duration*rate));
  let seed=note*29,low=0,phase=0;
  const freq=({38:204,39:850,42:5920,45:126,46:4770,49:3240,51:2190})[note]*(room?.82:1.13);
  const delay=Math.round(rate*.036);
  for(let i=0;i<pcm.length;i++){
    const t=i/rate;
    seed=Math.imul(seed,1664525)+1013904223|0;
    const noise=seed/2147483648;
    low+=Math.min(.86,(shell||clap?9600:24100)/rate)*(noise-low);
    phase+=2*Math.PI*freq/rate*(1+(shell?.57:0)*Math.exp(-t*96));
    const air=noise-low;
    const body=shell?.36*Math.sin(phase)+(note===45?.046:.31)*air:
      clap?.42*low*(t<.038?Math.exp(-260*(t%.013)):1):
      .32*air+.047*(Math.sin(phase)+Math.sin(phase*1.419));
    const echo=room&&i>=delay?.24*pcm[i-delay]:0;
    pcm[i]=(body*Math.exp(-5*t/duration)+echo)*Math.min(1,i/(rate*.00045),(pcm.length-i)/(rate*.009));
  }
  return pcm;
}
