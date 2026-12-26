import {partCount} from './project.js';

const key='beatloom.v1.phrases';
const check=(ok,message='フレーズの保存データが不正です。')=>{if(!ok)throw new Error(message)};
const integer=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const nameOK=s=>typeof s==='string'&&s.trim()&&s.length<=60&&!/[\x00-\x1f]/.test(s);
function valid(p){
  return nameOK(p?.name)&&integer(p.bars,1,96)&&Array.isArray(p.rows)&&integer(p.rows.length,1,5000)&&
    p.rows.every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]>=0&&r[0]<4*p.bars&&
      r[1]>=.001&&r[1]+r[0]<=4*p.bars+1e-8&&integer(r[2],0,127)&&r[3]>=0&&r[3]<=2);
}
export function library(storage=localStorage){
  let raw=storage.getItem(key);
  check(!raw||raw.length<=1000000);
  const data=JSON.parse(raw??'[]');
  check(Array.isArray(data)&&data.every(valid));
  return {data,write(items){
    check(items.every(valid),'名前は1〜60文字、1件あたり5,000音までです。');
    check(new Set(items.map(p=>p.name)).size===items.length,'同名のフレーズがあります。');
    check(storage.getItem(key)===raw,'他の画面で変更されました。開き直してください。');
    const text=JSON.stringify(items);
    check(text.length<=1000000,'フレーズの容量上限です。');
    storage.setItem(key,text);
    raw=text;
    data.splice(0,data.length,...items);
  }};
}
export function capture(song,track,start,end,name){
  check(integer(start,1,song.bars)&&integer(end,start,song.bars),'小節範囲を確認してください。');
  const first=4*(start-1),last=4*end;
  const rows=song.events.filter(e=>e.track===track&&e.beat>=first&&e.beat<last)
    .map(e=>[e.beat-first,Math.min(e.length,last-e.beat),e.note,e.velocity]);
  check(rows.length,'範囲内に音符がありません。');
  return {name:name.trim(),bars:end-start+1,rows};
}
export function insertion(project,song,track,start,p,overwrite){
  check(valid(p)&&integer(track,0,partCount(project.config)-1));
  check(integer(start,1,song.bars-p.bars+1),'曲末を超えます。開始小節を確認してください。');
  const first=(start-1)*4,end=first+p.bars*4;
  const notes=song.events.filter(e=>e.track===track);
  const kept=notes.filter(e=>e.beat<first||e.beat>=end);
  const events=p.rows.map(([beat,length,note,velocity])=>({beat:beat+first,length,note,velocity,track}));
  const combined=(overwrite?kept:notes).concat(events).sort((a,b)=>a.beat-b.beat);
  const next=structuredClone(project),c=next.config;
  c.copies??={};
  const {voice=track,variation=c.variations[track]}=c.copies[track]??{};
  const keys=[...new Set(combined.flatMap(Object.keys))].filter(k=>k!=='track');
  c.copies[track]={voice,variation,keys,rows:combined.map(e=>keys.map(k=>e[k]??null))};
  return {next,events,existing:notes.length-kept.length};
}
