import test from 'node:test';
import assert from 'node:assert/strict';
import {CompactStem,Mixer} from '../dist/master.js';
import {profile} from '../dist/mix-presets.js';

test('mix profiles yield distinct bounded stereo PCM and leave source EQ untouched',()=>{
  const rate=24000,stem=new CompactStem(Float32Array.from({length:rate},(_,j)=>.35*Math.sin(j*.022)+.16*Math.sin(j*1.26)),rate,1);
  const fx={eq:[[3,2,1]]},sounds=[];
  for(const name of ['透明感','重低音','迫力','ライブ感']){
    const settings=profile(name,fx);
    const left=new Float32Array(rate),right=new Float32Array(rate);
    new Mixer([stem],[1],settings).read(left,right,rate);
    for(const pcm of [left,right])assert.ok(pcm.every(x=>Math.abs(x)<=1)&&pcm.some(x=>Math.abs(x)>.05));
    for(const other of sounds)assert.notDeepEqual(other,left);
    sounds.push(left);
  }
  assert.deepEqual(fx,{eq:[[3,2,1]]});
});
