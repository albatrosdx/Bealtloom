import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHistory,validProject} from '../dist/history.js';
import {arcadeDemo,withLayers} from '../dist/project.js';
import {duplicatePart,editParts} from '../dist/parts.js';
import {Monitor,CompactStem} from '../dist/master.js';
import {tapNative} from '../dist/native-meter.js';

test('history retains independent copies and mixer edits across reload and arrangement changes',()=>{
  const data=new Map();
  const open=()=>createHistory(()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}));
  const p=withLayers(arcadeDemo(),3),h=open();
  const events=Array.from({length:2200},(_,i)=>({track:3,beat:i/8,note:36,length:.125,velocity:.75}));
  let copy=p;
  for(let i=16;i<24;i++)copy=duplicatePart(copy,{events},3,i);
  assert.ok(JSON.stringify(copy).length>256*1024);
  assert.ok(h.save(copy));
  const edit=editParts(copy,[1,23],{volume:30,muted:true});
  assert.ok(h.save(edit));
  assert.deepEqual(open().load(),edit);
  assert.ok(data.get('beatloom.v1.history').length<100000);
  const rows=open().list();
  assert.deepEqual(rows[1].project,copy);
  assert.ok(open().restore(edit,rows[1].project));
  assert.deepEqual(open().load(),copy);
  assert.ok(validProject(withLayers(copy,0)));
  for(const bad of [null,[],{24:copy.config.copies[23]},{1:{voice:7}},
    {0:{...copy.config.copies[23],keys:['track']}},{1:{...copy.config.copies[23],rows:[null]}}]){
    assert.equal(validProject({...p,config:{...p.config,copies:bad}}),false);
  }
});

test('range wraps keep part and master metering, with no output after stop',()=>{
  const messages=[],rate=48000,bus=new Monitor(rate,e=>messages.push(e));
  const pcm=new Float32Array(rate);
  pcm[1]=3;pcm[3000]=1.2;pcm[4800]=3;
  bus.message({kind:'stem',i:0,stem:new CompactStem(pcm,rate)});
  bus.message({kind:'start',meter:true,levels:[1],ticket:2,duration:1,startAt:0,
    loop:true,loopStart:.05,loopEnd:.1,offset:.05});
  const l=new Float32Array(2400),r=l.slice();
  for(let i=0;i<6;i++){
    bus.output(l,r,i*.05);
    assert.ok(l[600]>.8);
    const {peaks,ticket}=messages.at(-1);
    assert.equal(ticket,2);
    assert.ok(peaks.length===2&&peaks.every(v=>v>1&&v<1.5));
  }
  bus.message({kind:'stop'});
  bus.output(l,r,.3);
  assert.ok(!l.some(Boolean)&&!r.some(Boolean));
  assert.equal(messages.length,7);
});

test('native meter drains the last queued block on natural end and detaches on stop',()=>{
  const node=()=>({connect:n=>n,disconnect(){}});
  const reader=node(),ctx={createChannelSplitter:node,createChannelMerger:node,createScriptProcessor:()=>reader};
  const hits=[],tap=tapNative(ctx,[node()],node(),p=>hits.push([...p]));
  const block=value=>reader.onaudioprocess({inputBuffer:{getChannelData:i=>[0,i?value/2:value]}});
  tap.finish();
  block(0);block(-1.1);
  assert.ok(hits[1].every(v=>v>=1));
  assert.equal(reader.onaudioprocess,null);
  tap.stop();
  tapNative(ctx,[node()],node(),()=>assert.fail()).stop();
  assert.equal(reader.onaudioprocess,null);
});
