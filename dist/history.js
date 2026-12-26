import {genres,moods,partCount,tracks,arcadeLengths} from './project.js';

const integer=(n,low,high)=>Number.isInteger(n)&&n>=low&&n<=high;
const list=(a,min,check)=>Array.isArray(a)&&a.length>=min&&a.length<=tracks.length&&a.every(check);
const flag=v=>typeof v==='boolean';
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);

// Five-part sessions predate layers, effects and recorded instruments.
export function validProject(p){
  const c=p?.config;
  if(!record(c)||typeof p.title!=='string'||typeof c.genre!=='string'||!Object.hasOwn(genres,c.genre)||
    typeof c.mood!=='string'||!Object.hasOwn(moods,c.mood)||!arcadeLengths.includes(c.bars)||
    !integer(c.bpm,60,350)||!integer(c.key,0,11)||!flag(c.minor)||!integer(c.complexity,1,10)||
    !Number.isSafeInteger(c.seed)||(c.layers!==undefined&&!integer(c.layers,0,3)))return false;
  if(c.pro&&(!record(c.personality)||!Object.values(c.personality).every(n=>integer(n,1,10))||
    !record(c.moves)||!Object.values(c.moves).every(flag)))return false;
  const count=partCount(c),fx=p.fx;
  if(!integer(p.solo,-1,count-1)||!list(p.volumes,count,n=>integer(n,0,100))||
    !list(p.muted,p.volumes.length,flag)||!list(c.variations,p.volumes.length,Number.isSafeInteger))return false;
  if(fx!==undefined&&(!record(fx)||!integer(fx.width,0,160)||!flag(fx.master)||!flag(fx.compress)||
    ![fx.reverb,fx.delay,fx.sidechain].every(n=>integer(n,0,100))||
    !list(fx.eq,count,row=>Array.isArray(row)&&row.length===3&&row.every(n=>integer(n,-12,12)))))return false;
  return p.samples===undefined||(record(p.samples)&&Object.entries(p.samples).every(([i,s])=>
    integer(+i,0,tracks.length-1)&&typeof s?.id==='string'&&typeof s.name==='string'&&integer(s.root,0,127)&&flag(s.loop)));
}

export const sameTake=(a,b)=>a.config.seed===b.config.seed&&a.config.genre===b.config.genre;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const session='beatloom.v1.session',history='beatloom.v1.history';
const maxChars=256*1024;
const failure='自動保存できません。ブラウザの保存設定と空き容量を確認し、必要な曲を書き出してください。';

export function createHistory(storage=()=>localStorage){
  let warning='',error='';
  function read(key,valid,fallback,recover=()=>fallback){
    const raw=storage().getItem(key);
    if(raw===null)return fallback;
    let data;
    try{data=JSON.parse(raw)}catch{}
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
    if(same(rows[0]?.project,project)&&rows.length<=60&&JSON.stringify(rows).length<=maxChars)return;
    let count=1;
    const next=[{time:Date.now(),project},...rows.filter(e=>!sameTake(e.project,project)||++count<=15)].slice(0,60);
    let raw=JSON.stringify(next);
    while(raw.length>maxChars&&next.length>1){
      next.pop();raw=JSON.stringify(next);
    }
    if(raw.length>maxChars)throw new Error();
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
      if(!validProject(target)||JSON.stringify([current,target]).length+100>maxChars){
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
