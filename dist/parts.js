import {setKit} from './drum-kit.js';
import {drumPart,setKick} from './kick.js';
import {partCount} from './project.js';

function check(project,i){
  if(!Number.isInteger(i)||i<0||i>=partCount(project.config))throw new RangeError('編成外のパート');
}

// Store the actual take, not a reference to a generator or another slot.
// Column names are shared across events to keep library entries small.
export function duplicatePart(project,song,from,to){
  check(project,from);check(project,to);
  const notes=song.events.filter(e=>e.track===from);
  if(from===to||!notes.length)throw new RangeError('複製元または複製先が無効です');
  const p=structuredClone(project),c=p.config;
  c.copies??={};
  const keys=[...new Set(notes.flatMap(Object.keys))].filter(k=>k!=='track');
  c.copies[to]=structuredClone(c.copies[from]??{
    voice:from,variation:c.variations[from],keys,rows:notes.map(e=>keys.map(k=>e[k]))
  });
  setKit(c,to,c.drumKits?.[from]);
  setKick(c,to,c.kickTones?.[from]);
  setInstrument(c,to,c.instruments?.[from]);
  p.volumes[to]=p.volumes[from];
  p.muted[to]=p.muted[from];
  if(p.fx)p.fx.eq[to]=p.fx.eq[from].slice();
  if(p.samples?.[from])p.samples[to]=structuredClone(p.samples[from]);
  else if(p.samples)delete p.samples[to];
  return p;
}

export function applyCopies(config,song){
  if(!config.copies)return song;
  const events=song.events.filter(e=>!config.copies[e.track]);
  for(const [index,{keys,rows}] of Object.entries(config.copies)){
    if(+index>=partCount(config))continue;
    for(const row of rows){
      const e={track:+index};
      keys.forEach((key,j)=>{if(row[j]!=null)e[key]=row[j]});
      events.push(e);
    }
  }
  return {...song,events:events.sort((a,b)=>a.beat-b.beat||a.track-b.track)};
}

export function editParts(project,ids,{volume,muted}){
  if(volume!==undefined&&(!Number.isInteger(volume)||volume<0||volume>100))throw new RangeError('音量は0〜100%');
  const p=structuredClone(project);
  for(const i of ids){
    check(p,i);
    if(volume!==undefined)p.volumes[i]=volume;
    if(muted!==undefined){
      p.solo=-1;
      p.muted[i]=muted;
      if(!muted&&volume===undefined&&!p.volumes[i])p.volumes[i]=80;
    }
  }
  return p;
}

export function canUseInstrument(config,i){
  return ![3,8,17,19,23].includes(config.copies?.[i]?.voice??i);
}

// A full regeneration uses the slot's original instrument family again.
// A copied drum kit can sit on a pitched slot and vice versa.
export function resetPartVoice(config,i){
  if(config.copies)delete config.copies[i];
  if(!canUseInstrument(config,i))setInstrument(config,i);
  if(!drumPart(config,i)){setKick(config,i);setKit(config,i)}
}

export function setPiano(config,i,on){
  setInstrument(config,i,on?'piano':undefined);
}

export const instruments={
  piano:{label:'グランドピアノ',program:0},
  supersaw:{label:'スーパーソウ',program:81},
  hypersaw:{label:'トランスソウ',program:81},
  strings:{label:'ストリングス',program:48},
  epiano:{label:'エレキピアノ',program:4},
  sub:{label:'サブベース',program:38,group:'シンセベース'},
  hyperbass:{label:'トランスベース',program:38,group:'シンセベース'},
  wobble:{label:'ウォブルベース',program:39,group:'シンセベース'},
  acoustic:{label:'アコースティック',program:25,group:'ギター'},
  clean:{label:'クリーンエレキ',program:27,group:'ギター'},
  overdrive:{label:'歪みギター',program:29,group:'ギター'},
  choir:{label:'幻想コーラス',program:52,group:'合唱・オルガン'},
  pipe:{label:'パイプオルガン',program:19,group:'合唱・オルガン'},
  drawbar:{label:'ドローバーオルガン',program:16,group:'合唱・オルガン'},
  koto:{label:'琴',program:107,group:'和楽器'},
  shakuhachi:{label:'尺八',program:77,group:'和楽器'},
  taiko:{label:'和太鼓',program:116,group:'和楽器'}
};

// Stereo voices keep a mono stem and widen in the mixer.
export function wideParts({instruments:tones={}},count){
  const slots=id=>Object.keys(tones).map(Number).filter(i=>i<count&&tones[i]===id);
  return {wide:slots('supersaw'),lush:slots('hypersaw')};
}

export function setInstrument(config,i,id){
  if(id){
    config.instruments??={};
    config.instruments[i]=id;
  }else if(config.instruments){
    delete config.instruments[i];
    if(!Object.keys(config.instruments).length)delete config.instruments;
  }
}
