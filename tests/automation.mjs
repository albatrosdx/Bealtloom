import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,withLayers,levelsFor,demo} from '../dist/project.js';
import {validProject,createHistory} from '../dist/history.js';
import {timedAutomation} from '../dist/automation.js';
import {CompactStem,Monitor,stereo} from '../dist/master.js';
import {RATE,makeWav} from '../dist/audio.js';

const lane=(...points)=>({enabled:true,points});
test('automation is optional, bounded and retained in history across arrangement changes',()=>{
  const p=withLayers(arcadeDemo(),3);
  assert.equal(timedAutomation(p.config,{}),undefined);
  const a=p.config.automation={23:lane([0,30],[320,100]),reverb:{enabled:false,points:[[5,0]]}};
  assert.ok(validProject(p));
  const small=withLayers(p,0);
  assert.ok(validProject(small));
  assert.equal(timedAutomation(small.config,{}),undefined);
  const data=new Map(),open=()=>createHistory(()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}));
  assert.ok(open().save(p));
  assert.ok(open().save(small));
  assert.deepEqual(open().load(),small);
  assert.deepEqual(open().list()[1].project.config.automation,a);
  for(const bad of [null,[],{24:a[23]},{gain:a[23]},{0:null},{0:lane()},{0:{enabled:1,points:[[0,1]]}},
    ...[[[0,101]],[[321,0]],[[0,-1]],[[1,5],[1,2]],[[2,0],[1,5]],[[.1,0]],[[0,NaN]],[[0,'5']]].map(p=>({0:lane(...p)}))]){
    p.config.automation=bad;
    assert.equal(validProject(p),false);
  }
});
const stem=pcm=>new CompactStem(pcm,RATE);
async function wav(source,levels,fx){
  const blob=await makeWav([source],levels,undefined,fx);
  assert.equal(blob.type,'audio/wav');
  return new Int16Array(await blob.arrayBuffer(),44);
}
test('actual PCM follows tempo-mapped points, seek, loop wraps, meter, mute and stop',async()=>{
  const p=demo(),song={bars:1,duration:1.5,tempos:[{beat:0,bpm:240},{beat:2,bpm:120}]};
  p.config.automation={0:lane([1,0],[2,100],[3,50])};
  const fx={automation:timedAutomation(p.config,song)};
  assert.deepEqual(fx.automation[0],[[.25,0],[.5,1],[1,.5]]);
  const src=stem(new Float32Array(RATE*1.5).fill(.2)),levels=[.5];
  const pcm=await wav(src,levels,fx);
  for(const [t,gain] of [[.2,0],[.375,.5],[.5,1],[.75,.75],[1.2,.5]]){
    assert.equal(pcm[2*Math.round(RATE*t)],Math.round(32767*.1*gain*stereo(0)[0]));
  }
  p.solo=1;
  assert.ok((await wav(src,levelsFor(p),fx)).every(n=>n===0));
  p.solo=-1;p.muted[0]=true;
  assert.ok((await wav(src,levelsFor(p),fx)).every(n=>n===0));
  const peaks=[],bus=new Monitor(RATE,m=>{if(m.peaks)peaks.push(m.peaks)});
  bus.message({kind:'stem',i:0,stem:src});
  bus.message({kind:'start',meter:true,levels,fx,startAt:0,duration:1.5,loop:true,offset:.5,loopStart:.25,loopEnd:.75});
  const l=new Float32Array(RATE),r=l.slice();
  for(let k=0;k<RATE;k+=2205)bus.output(l.subarray(k,k+2205),r.subarray(k,k+2205),k/RATE);
  for(let i=0;i<l.length;i++){
    const j=(i+RATE/4)%(RATE/2)+RATE/4;
    assert.equal(Math.round(l[i]*32767),pcm[2*j]);
  }
  assert.ok(peaks[0][0]>.1&&peaks[5][0]<.025);
  assert.equal(Math.fround(peaks[0][0]),peaks[0][1]);
  bus.message({kind:'stop'});bus.output(l,r,1);
  assert.ok(l.every(n=>n===0));
});
test('wet return changes continuously in stereo WAV and real-time PCM even after zero wet',async()=>{
  const signal=new Float32Array(RATE);
  signal[0]=signal[RATE/2]=.6;
  const src=stem(signal),levels=[1],fx={automation:{reverb:[[0,0],[.1,0],[.5,1],[.6,0]]}};
  const full=await wav(src,levels,{reverb:100}),pcm=await wav(src,levels,fx);
  const bus=new Monitor(RATE,()=>{});
  bus.message({kind:'stem',i:0,stem:src});
  bus.message({kind:'start',levels,fx,startAt:0,duration:1,offset:0});
  const l=new Float32Array(RATE),r=l.slice();
  bus.output(l,r,0);
  assert.ok(full.slice(2,RATE/5).some(n=>n!==0));
  assert.ok(pcm.slice(2,RATE/5).every(n=>n===0));
  assert.ok(pcm.slice(RATE+2).some(n=>Math.abs(n)>1000));
  for(let i=RATE/2+1;i<RATE;i++){
    const wet=Math.max(0,1-(i/RATE-.5)*10);
    for(const [side,data] of [l,r].entries()){
      const k=2*i+side;
      assert.ok(Math.abs(full[k]*wet-pcm[k])<=1);
      assert.equal(Math.round(data[i]*32767)||0,pcm[k]);
    }
  }
});
