import {ensembleNote} from './ensemble.js';
import {hypersaw,hyperbass} from './hypersaw.js';
import {violin} from './strings.js';
import {unison,windAndBow,source} from './voices.js';

const N=4096,M=N-1;
const sin=Float32Array.from({length:N},(_,i)=>Math.sin(2*Math.PI*i/N));

// The struck tine rings longer than the metal attack. Hard strokes
// excite more upper partials. Tremolo runs continuously across chords.
function tine(out,rate,e,at,gate){
  const f=440*2**((e.note-69)/12),step=N*f/rate,v=e.velocity;
  const fall=t=>Math.exp(-1/(rate*t));
  const decay=fall(2.8/(1+f/1200)),strike=fall(.092),body=fall(.65);
  const release=.28*rate,end=Math.min(out.length,Math.ceil(gate+release));
  const partial=(ratio,gain)=>f*ratio<rate*.44?gain:0;
  const second=partial(2,.12+.32*v),third=partial(3.003,.29*v*v);
  const bell=partial(5.97,.63*v*v),pulse=N*4.35/rate;
  let p=0,env=1,edge=1,ring=1;
  for(let i=at;i<end;i++){
    const tail=i<gate?1:1-(i-gate)/release;
    const tone=sin[p&M]+ring*(second*sin[2*p&M]+third*sin[3.003*p&M])+bell*edge*sin[5.97*p&M];
    const gain=.185*v*Math.min(1,(i-at)/(.002*rate))*env*tail*tail;
    out[i]+=gain*tone*(1+.095*sin[i*pulse&M]);
    p+=step;env*=decay;edge*=strike;ring*=body;
  }
}

// Render all layers directly into a single stem, including the release.
// No spare track, sample bank or song-length scratch buffers required.
export function renderTone(config,notes,track,rate,frames,tone){
  const out=new Float32Array(frames),spb=rate*60/config.bpm;
  const noise=source(config.seed^Math.imul(track+1,0x6a39bb1d));
  for(const e of notes){
    if(e.track!==track||e.velocity<=0||e.length<=0)continue;
    const at=Math.max(0,Math.round(e.beat*spb)),gate=Math.round((e.beat+e.length)*spb);
    if(at>=gate||at>=frames)continue;
    const target=e.cutAt>e.beat?out.subarray(0,Math.round(e.cutAt*spb)):out;
    if(tone==='epiano')tine(target,rate,e,at,gate);
    else if(tone==='strings'){
      violin(target,rate,e,at,gate,null,noise,1);
      windAndBow(target,rate,{...e,track:14,note:e.note>=48?e.note-12:e.note,velocity:e.velocity*.42},at,gate,noise);
      unison(target,rate,{...e,track:22,note:e.note+.04},at,gate,noise);
    }else if(tone==='supersaw'){
      unison(target,rate,{...e,track:12},at,gate,noise);
    }else if(tone==='hypersaw'){
      hypersaw(target,rate,e,at,gate,noise);
    }else if(tone==='hyperbass')hyperbass(target,rate,e,at,gate);
    else ensembleNote(target,rate,e,at,gate,tone,noise);
  }
  return out;
}
