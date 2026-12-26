import {validOrder} from './sections.js';
import {validChords} from './chords.js';
import {validKits} from './drum-kit.js';
import {validTransitions} from './transitions.js';
import {drumPart,kickNames} from './kick.js';
import {canUseInstrument,instruments} from './parts.js';
import {validAutomation} from './automation.js';
import {genres,moods,partCount,tracks,arcadeLengths} from './project.js';

const integer=(n,low,high)=>Number.isInteger(n)&&n>=low&&n<=high;
const list=(a,min,check)=>Array.isArray(a)&&a.length>=min&&a.length<=tracks.length&&a.every(check);
const flag=v=>typeof v==='boolean';
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);

const columns=['beat','length','note','velocity','articulation','tuplet','cutAt','riser'];
function validCopy(copy,slots,bars){
  if(!record(copy)||!integer(copy.voice,0,slots-1)||!Number.isSafeInteger(copy.variation))return false;
  const {keys,rows}=copy;
  if(!Array.isArray(keys)||keys.length>columns.length||new Set(keys).size!==keys.length||
    !keys.every(k=>columns.includes(k))||!columns.slice(0,4).every(k=>keys.includes(k))||
    !Array.isArray(rows))return false;
  const [beat,length,note,velocity]=columns.map(k=>keys.indexOf(k));
  return rows.every(row=>Array.isArray(row)&&row.length===keys.length&&
    row.every((v,i)=>keys[i]==='articulation'?v==null||typeof v==='string':v==null||Number.isFinite(v))&&
    Number.isFinite(row[beat])&&row[beat]>=0&&row[beat]<bars*4&&row[length]>0&&
    integer(row[note],0,127)&&Number.isFinite(row[velocity])&&row[velocity]>=0);
}

// Five-part sessions predate layers, effects and recorded instruments.
export function validProject(p){
  const c=p?.config;
  if(!record(c)||typeof p.title!=='string'||typeof c.genre!=='string'||!Object.hasOwn(genres,c.genre)||
    typeof c.mood!=='string'||!Object.hasOwn(moods,c.mood)||!arcadeLengths.includes(c.bars)||
    !integer(c.bpm,60,350)||!integer(c.key,0,11)||!flag(c.minor)||!integer(c.complexity,1,10)||
    !Number.isSafeInteger(c.seed)||(c.layers!==undefined&&!integer(c.layers,0,3)))return false;
  if(c.pro&&(!record(c.personality)||!Object.values(c.personality).every(n=>integer(n,1,10))||
    !record(c.moves)||!Object.values(c.moves).every(flag)))return false;
  if(!validOrder(c)||!validChords(c))return false;
  const count=partCount(c),fx=p.fx;
  if(!integer(p.solo,-1,count-1)||!list(p.volumes,count,n=>integer(n,0,100))||
    !list(p.muted,p.volumes.length,flag)||!list(c.variations,p.volumes.length,Number.isSafeInteger))return false;
  if(!validKits(p)||!validTransitions(c))return false;
  if(c.kickTones!==undefined&&(!record(c.kickTones)||!Object.entries(c.kickTones).every(([i,id])=>
    String(+i)===i&&integer(+i,0,p.volumes.length-1)&&typeof id==='string'&&Object.hasOwn(kickNames,id)&&
    drumPart(c,+i)&&!p.samples?.[i])))return false;
  if(c.instruments!==undefined&&(!record(c.instruments)||!Object.entries(c.instruments).every(([i,id])=>
    String(+i)===i&&integer(+i,0,p.volumes.length-1)&&typeof id==='string'&&Object.hasOwn(instruments,id)&&canUseInstrument(c,+i)&&!p.samples?.[i])))return false;
  if(c.automation!==undefined&&!validAutomation(c.automation,c.bars,p.volumes.length))return false;
  // Smaller arrangements keep the inactive slots for later expansion.
  if(c.copies!==undefined&&(!record(c.copies)||!Object.entries(c.copies).every(([key,copy])=>
    String(+key)===key&&integer(+key,0,p.volumes.length-1)&&validCopy(copy,p.volumes.length,c.bars))))return false;
  if(fx!==undefined&&(!record(fx)||!integer(fx.width,0,160)||!flag(fx.master)||!flag(fx.compress)||
    ![fx.reverb,fx.delay,fx.sidechain].every(n=>integer(n,0,100))||
    !list(fx.eq,count,row=>Array.isArray(row)&&row.length===3&&row.every(n=>integer(n,-12,12)))))return false;
  return p.samples===undefined||(record(p.samples)&&Object.entries(p.samples).every(([i,s])=>
    integer(+i,0,tracks.length-1)&&typeof s?.id==='string'&&typeof s.name==='string'&&integer(s.root,0,127)&&flag(s.loop)));
}

export const sameTake=(a,b)=>a.config.seed===b.config.seed&&a.config.genre===b.config.genre;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const session='beatloom.v1.session',history='beatloom.v1.history';
// Session and library records stay self-contained. In the history array,
// repeated immutable takes can point to an earlier occurrence in that array.
function encodeHistory(rows){
  const seen=new Map();
  return JSON.stringify(rows,(key,value)=>{
    if(key!=='copies'||!record(value))return value;
    return Object.fromEntries(Object.entries(value).map(([slot,copy])=>{
      const raw=JSON.stringify(copy);
      if(seen.has(raw))return [slot,seen.get(raw)];
      seen.set(raw,seen.size);
      return [slot,copy];
    }));
  });
}
function expandHistory(rows){
  if(!Array.isArray(rows))return;
  const seen=[];
  for(const row of rows){
    const copies=row?.project?.config?.copies;
    if(!record(copies))continue;
    for(const [slot,copy] of Object.entries(copies)){
      if(record(copy))seen.push(copy);
      else if(integer(copy,0,seen.length-1))copies[slot]=seen[copy];
    }
  }
}
const limit=rows=>rows.some(r=>Object.keys(r.project.config.copies??{}).length)?1024*1024:256*1024;
const failure='自動保存できません。ブラウザの保存設定と空き容量を確認し、必要な曲を書き出してください。';

export function createHistory(storage=()=>localStorage){
  let warning='',error='';
  function read(key,valid,fallback,recover=()=>fallback){
    const raw=storage().getItem(key);
    if(raw===null)return fallback;
    let data;
    try{data=JSON.parse(raw)}catch{}
    if(key===history)expandHistory(data);
    if(valid(data))return data;
    // Never overwrite unreadable data unless the exact original is backed up.
    const backup=key+'.unreadable';
    warning='読み込めない保存データがあります。履歴から曲を確認してください。';
    const old=storage().getItem(backup);
    if(old===null)storage().setItem(backup,raw);
    else if(old!==raw)throw new Error();
    return recover(data);
  }
  const validEntry=e=>integer(e?.time,0,8640000000000000)&&validProject(e.project);
  function entries(){
    return read(history,a=>Array.isArray(a)&&a.every(validEntry),[],
      a=>Array.isArray(a)?a.filter(validEntry):[]);
  }
  function attempt(fn,fallback){
    try{return fn()}catch{error=failure;return fallback}
  }
  function checkpoint(project){
    const rows=entries();
    if(same(rows[0]?.project,project)&&rows.length<=60&&encodeHistory(rows).length<=limit(rows))return;
    let count=1;
    const next=[{time:Date.now(),project},...rows.filter(e=>!sameTake(e.project,project)||++count<=15)].slice(0,60);
    let raw=encodeHistory(next);
    while(raw.length>limit(next)&&next.length>1){
      next.pop();raw=encodeHistory(next);
    }
    if(raw.length>limit(next))throw new Error();
    storage().setItem(history,raw);
  }
  function save(project,continuous=false){
    return attempt(()=>{
      if(!validProject(project))throw new Error();
      const raw=JSON.stringify(project);
      if(storage().getItem(session)!==raw){
        read(session,validProject,null);
        storage().setItem(session,raw);
      }
      if(!continuous){checkpoint(project);error=''}
      return true;
    },false);
  }
  return {
    get message(){return error||warning},
    load:()=>attempt(()=>read(session,validProject,null),null),
    list:()=>attempt(entries,[]),
    save,
    restore(current,target){
      // The old take must be durable before changing the live editor.
      const pair=[{project:target},{project:current}];
      if(!validProject(target)||!validProject(current)||encodeHistory(pair).length+100>limit(pair)){
        error='履歴の形式または容量を確認してください。';
        return false;
      }
      if(!save(current))return false;
      return attempt(()=>{
        const raw=JSON.stringify(target);
        storage().setItem(session,raw);
        return true;
      },false);
    }
  };
}
