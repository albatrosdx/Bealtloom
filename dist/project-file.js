import {recordings as entries} from './zones.js';
import {validProject} from './history.js';
import {compose} from './compose.js';
import {arcadeGenres,isArcade,lengths,tracks} from './project.js';
import {axes,moves} from './styles.js';

const format='beatloom-project',version=1;
const maxBytes=72*1024*1024, maxProject=1024*1024;
function check(ok,message='プロジェクトの形式または値が正しくありません。'){
  if(!ok)throw new Error(message);
}
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function fields(x,allowed){
  check(record(x)&&Object.keys(x).every(k=>allowed.includes(k)));
}
// Large files should consist mostly of base64. Bound JSON structure before
// parsing, so deeply nested arrays cannot exhaust the parser or the heap.
function preflight(text){
  let depth=0,quoted=false,tokens=0;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted&&ch==='\\'){i++;continue}
    if(ch==='"'){quoted=!quoted;continue}
    if(quoted)continue;
    if(ch==='['||ch==='{'){
      check(++depth<=10,'データの階層が深すぎます。');
      tokens++;
    }else if(ch===']'||ch==='}')depth--;
    else if(ch===','||ch===':')tokens++;
    check(tokens<=400000,'要素数が多すぎます。');
  }
}
function inspect(x,depth=0){
  check(depth<=10,'データの階層が深すぎます。');
  if(typeof x==='number')check(Number.isFinite(x));
  if(Array.isArray(x))for(const item of x)inspect(item,depth+1);
  else if(record(x))for(const [k,item] of Object.entries(x)){
    check(!['__proto__','prototype','constructor'].includes(k));
    inspect(item,depth+1);
  }
}
const short=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
const variation=n=>Number.isInteger(n)&&n>=0&&n<=0x7fffffff;
export function validate(p){
  fields(p,['title','config','volumes','muted','solo','fx','samples']);
  check(JSON.stringify(p).length<=maxProject,'曲のデータが大きすぎます。');
  check(validProject(p)&&short(p.title,128),'曲の設定・音符・ミキサーの内容を確認してください。');
  const c=p.config,n=p.volumes.length;
  // Extend this allowlist only once validProject checks the new config field.
  fields(c,['genre','mood','key','minor','bpm','complexity','bars','seed','variations','layers','pro','personality','moves','copies','automation','instruments','kickTones','drumKits','transitions','sectionOrder','chords']);
  check(n===p.muted.length&&n===c.variations.length&&variation(c.seed)&&c.variations.every(variation));
  if(!isArcade(c.genre))check(n===5&&lengths.includes(c.bars));
  else check(c.pro||arcadeGenres.includes(c.genre));
  if(c.pro!==undefined)check(typeof c.pro==='boolean');
  if(c.pro){
    check(isArcade(c.genre));
    for(const [data,schema] of [[c.personality,axes],[c.moves,moves]]){
      fields(data,Object.keys(schema));
      check(Object.keys(schema).every(k=>Object.hasOwn(data,k)));
    }
  }else check(c.moves===undefined&&c.personality===undefined);
  if(p.fx){
    fields(p.fx,['width','reverb','delay','sidechain','master','compress','eq']);
    while(p.fx.eq.length<tracks.length)p.fx.eq.push([0,0,0]);
  }
  for(const [i,s] of entries(p)){
    fields(s,p.samples[i].zones?['id','name','root','loop','low','high','soft','loud']:['id','name','root','loop']);
    check(String(+i)===i&&short(s.id,128)&&short(s.name,512));
  }
  let count=0,duration=0;
  for(const take of Object.values(c.copies??{})){
    fields(take,['voice','variation','keys','rows']);
    check(variation(take.variation));
    const {keys,rows}=take;
    count+=rows.length;
    check(count<=30000);
    for(const row of rows){
      const get=k=>row[keys.indexOf(k)];
      const len=get('length'),cut=get('cutAt'),rise=get('riser'),art=get('articulation');
      duration+=len;
      check(len>=.001&&len<=4*c.bars&&duration<=24000&&get('velocity')<=2);
      check(cut==null||cut>=0&&cut<=4*c.bars);
      check(rise==null||rise>=0&&rise<=8);
      check(get('tuplet')==null||[3,5,7].includes(get('tuplet')));
      check(art==null||['legato','mute','open','pluck','slide','spiccato'].includes(art));
    }
  }
}

function size(bytes){
  check(bytes>0&&bytes<=maxBytes,'空のファイル、または72 MBを超えるファイルです。');
}
function pcm({rate,data}){
  check(rate===44100&&data instanceof Float32Array&&data.length>=2&&data.length<=12*rate&&
    data.every(x=>Math.abs(x)<=1)&&data.some(x=>x!==0),'録音データが壊れています。');
}
function encode(sample){
  pcm(sample);
  const {data}=sample,bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
}
function decode(value){
  check(typeof value==='string'&&value.length<=44100*12*4/3*4);
  const raw=atob(value);
  check(raw.length%4===0&&btoa(raw)===value);
  const data=new Float32Array(raw.length/4),bytes=new Uint8Array(data.buffer);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const sample={rate:44100,data};
  pcm(sample);
  return sample;
}

// File-local aliases prevent a foreign project from selecting local recordings.
export function projectBlob(current,selected=new Map()){
  const project=structuredClone(current),recordings={},aliases=new Map();
  validate(project);
  let total=0;
  for(const [slot,s] of entries(project)){
    // A newly generated smaller song can inherit unused recording settings.
    if(+slot>=project.volumes.length){delete project.samples[slot];continue}
    if(!aliases.has(s.id)){
      const alias='r'+aliases.size;
      aliases.set(s.id,alias);
      if(selected.has(s.id)){
        const bytes=encode(selected.get(s.id));
        total+=bytes.length;size(total);
        recordings[alias]=bytes;
      }
    }
    s.id=aliases.get(s.id);
  }
  const blob=new Blob([JSON.stringify({format,version,project,recordings})],{type:'application/json'});
  size(blob.size);
  return blob;
}

export async function readProject(file){
  size(file.size);
  let input,text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw new Error('UTF-8のJSONファイルを選んでください。')}
  preflight(text);
  try{input=JSON.parse(text)}
  catch{throw new Error('UTF-8のJSONファイルを選んでください。')}
  inspect(input);
  check(record(input));
  const legacy=!Object.hasOwn(input,'format');
  if(!legacy){
    check(input.format===format,'譜面用JSONなどは開けません。プロジェクトを選んでください。');
    check(input.version===version,'このバージョンのプロジェクトには対応していません。');
    fields(input,['format','version','project','recordings']);
    check(record(input.recordings));
  }
  const project=legacy?input:input.project;
  validate(project);
  const bank=new Map(),missing=[];
  const audio=legacy?{}:input.recordings;
  for(const [slot,s] of entries(project)){
    if(+slot>=project.volumes.length){delete project.samples[slot];continue}
    if(!legacy)check(/^r(?:[0-9]|[1-9][0-9]{1,2})$/.test(s.id));
    if(!Object.hasOwn(audio,s.id)){
      missing.push(tracks[slot][0]+'（'+s.name+'）');
      const group=project.samples[slot];
      if(group.zones)group.zones=group.zones.filter(z=>z!==s);
      if(!group.zones?.length)delete project.samples[slot];
    }else if(!bank.has(s.id))bank.set(s.id,decode(audio[s.id]));
  }
  check(bank.size===Object.keys(audio).length);
  const song=compose(project.config);
  return {project,bank,missing,legacy,notes:song.events.length};
}
