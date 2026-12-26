import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderElectronic} from '../dist/electronic.js';
import {composeArcade} from '../dist/arcade-score.js';
import {arcadeGenres,preset} from '../dist/project.js';

const base={layers:1,seed:712407,variations:Array(9).fill(0)};
const ctx={...base,...preset('artcore'),bpm:120};
function stats(a){
  let peak=0,energy=0,sum=0;
  for(const x of a){
    peak=Math.max(Math.abs(x),peak);
    sum+=x;energy+=x*x;
  }
  return {peak,rms:Math.sqrt(energy/a.length),dc:sum/a.length};
}
function power(a,rate,f){
  let re=0,im=0;
  const scale=2*Math.PI*f/rate;
  for(let i=0;i<a.length;i++){
    re+=a[i]*Math.cos(scale*i);
    im+=a[i]*Math.sin(scale*i);
  }
  return re*re+im*im;
}

test('electronic ensemble holds center pitch and respects the stop at both sample rates',()=>{
  for(const rate of [22050,44100])for(const genre of arcadeGenres){
    const e={track:6,beat:.5,length:1.5,velocity:.9,note:69,cutAt:2};
    const data=renderElectronic({...ctx,genre},[e],6,rate,rate*2);
    assert.equal(data.length,rate*2);
    assert.ok(data.subarray(0,Math.round(rate/4)).every(x=>x===0));
    assert.ok(stats(data.subarray(Math.round(rate/4),Math.round(.26*rate))).peak>.03);
    const tone=data.slice(Math.round(rate*.25),rate);
    assert.ok(power(tone,rate,440)>10*Math.max(power(tone,rate,415.3),power(tone,rate,466.16)));
    assert.ok(data.subarray(rate,rate*1.5).every(x=>x===0));
  }
});

test('each auxiliary percussion note has a unique reproducible sound, with no bleed across mutes',()=>{
  for(const rate of [22050,44100]){
    const played=new Set();
    for(const note of [35,37,40,41,43,47,48,50,52,54,55,56,57,69,70,75,76]){
      const e={track:8,beat:0,length:.15,velocity:.82,note,cutAt:.25};
      const a=renderElectronic(ctx,[e],8,rate,rate);
      assert.ok(stats(a).peak>.03&&stats(a).peak<.55);
      assert.ok(a.subarray(Math.round(rate*.125),Math.round(rate*.625)).every(x=>x===0));
      assert.deepEqual(a,renderElectronic(ctx,[e],8,rate,rate));
      played.add(a.slice(40,64).join(','));
    }
    assert.equal(played.size,17);
    assert.ok(renderElectronic(ctx,[{track:6,note:69,beat:0,length:1,velocity:1}],8,rate,rate).every(x=>x===0));
  }
});

for(const genre of arcadeGenres)test(genre+' dynamic balance, track independence and stop markers',()=>{
  const cfg={...base,...preset(genre),bars:24};
  const song=composeArcade(cfg);
  const rate=44100;
  for(const track of [6,8]){
    const all=song.events;
    const stem=all.filter(e=>e.track===track);
    const frames=Math.round(rate*song.duration);
    const data=renderElectronic(cfg,all,track,rate,frames);
    const {peak,rms,dc}=stats(data);
    assert.ok(peak<.55&&Math.abs(dc)<.001);
    assert.ok(track===6 ? rms>.04&&rms<.15 : rms>.017&&rms<.095);
    const short=renderElectronic(cfg,stem,track,rate,rate);
    assert.deepEqual(data.subarray(0,rate*.9),short.subarray(0,rate*.9));
    const cuts=new Set(all.map(e=>e.cutAt).filter(Boolean));
    const spb=rate*60/cfg.bpm;
    for(const beat of cuts)assert.ok(data.subarray(Math.round(beat*spb),Math.round((beat+1)*spb)).every(x=>x===0));
  }
});
