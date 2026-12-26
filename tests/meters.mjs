import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Monitor,CompactStem} from '../dist/master.js';

function render(meter,levels,hit,loop=false){
  const events=[],bus=new Monitor(48000,e=>events.push(e));
  levels.forEach((_,i)=>{
    const pcm=new Float32Array(4800);
    pcm[hit]=i===23?-1.2:.6;
    bus.message({kind:'stem',i,stem:new CompactStem(pcm,48000)});
  });
  bus.message({kind:'start',meter,levels,fx:{width:0},offset:0,startAt:0,duration:.1,loop,ticket:1});
  const l=new Float32Array(loop?10000:4800),r=new Float32Array(l.length);
  for(let j=0;j<l.length;j+=128)bus.output(l.subarray(j,j+128),r.subarray(j,j+128),j/48000);
  bus.message({kind:'stop'});
  const before=events.length;
  bus.output(new Float32Array(4096),new Float32Array(4096),1);
  assert.equal(events.length,before);
  return {l,r,peaks:events.filter(e=>e.kind==='peaks').map(e=>e.peaks)};
}

test('last part transient survives peak aggregation and looping without altering PCM',()=>{
  const levels=Array(24).fill(0);levels[23]=1;
  const a=render(true,levels,3000,true),b=render(false,levels,3000,true);
  assert.deepEqual(a.l,b.l);assert.deepEqual(a.r,b.r);
  assert.equal(b.peaks.length,0);
  assert.ok(a.peaks[1][23]>1);
  assert.ok(a.peaks[1][24]>1);
  assert.ok(a.peaks[3][23]>1);
  assert.equal(a.peaks[0][0],0);
});
test('sum warns before limiting even if individual parts are safe',()=>{
  const {peaks,l}=render(true,[1,1],3000);
  assert.equal(peaks.length,2);
  assert.ok(peaks[0].every(x=>x===0));
  assert.ok(peaks[1][0]<1&&peaks[1][1]<1&&peaks[1][2]>1);
  assert.ok(l[3000]<1);
  assert.ok(render(true,[0,0],3000).peaks.every(p=>p.every(x=>x===0)));
});
