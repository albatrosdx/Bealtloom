import test from 'node:test';
import assert from 'node:assert/strict';
import {loopRange} from '../dist/loop.js';
import {Monitor,CompactStem} from '../dist/master.js';
import {Player} from '../dist/audio.js';

test('inclusive bars follow tempo changes, reversal and song length',()=>{
  const song={bars:4,duration:10,tempos:[{beat:0,bpm:120},{beat:8,bpm:80}]};
  assert.deepEqual(loopRange(song,3,2),{first:2,last:3,start:2,end:7});
  assert.deepEqual(loopRange(song,6,8),{first:4,last:4,start:7,end:10});
  assert.deepEqual(loopRange(song),{first:1,last:4,start:0,end:10});
});

test('monitor wraps within a block, with no missing or duplicate samples',()=>{
  const rate=44100,bus=new Monitor(rate,()=>{});
  const samples=new Float32Array(rate);
  samples[101]=.2;samples[167]=-.2;samples[168]=.8;
  bus.message({kind:'stem',i:0,stem:new CompactStem(samples,rate)});
  bus.message({kind:'start',levels:[1],duration:1,startAt:0,offset:101/rate,
    loop:true,loopStart:101/rate,loopEnd:168/rate});
  const l=new Float32Array(128),r=l.slice();
  for(let block=0;block<100;block++){
    bus.output(l,r,block*128/rate);
    for(let i=0;i<128;i++){
      const phase=(block*128+i)%67;
      assert.equal(Math.sign(l[i]),phase===0?1:phase===66?-1:0);
    }
  }
  bus.message({kind:'stop'});bus.output(l,r,1);
  assert.ok(!l.some(Boolean)&&!r.some(Boolean));
});

test('native loop clock, seek, pause, resume and release share frame boundaries',()=>{
  const p=new Player(()=>{});
  const gain={cancelScheduledValues(){},setTargetAtTime(){}};
  p.ctx={state:'running',currentTime:0,createGain:()=>({gain,connect(){}}),
    createBufferSource:()=>({connect:()=>({connect(){}}),start(){},stop(){}})};
  p.channels=[{}];p.stems=[{sampleRate:44100}];p.duration=8;
  p.setLoop(true,loopRange({bars:4,duration:8},2,2));
  p.play();
  const {source}=p.sources[0];
  assert.equal(source.loopStart,2);assert.equal(source.loopEnd,4);
  p.ctx.currentTime=p.started+200.5;
  p.pause();assert.equal(p.time,2.5);
  p.play();p.ctx.currentTime=p.started+1.75;
  assert.equal(p.time,2.25);
  p.seek(1);assert.equal(p.time,2);
  p.setLoop(false);p.ctx.currentTime=p.started+3;
  assert.equal(p.time,5);assert.equal(p.sources[0].source.loop,false);
});
