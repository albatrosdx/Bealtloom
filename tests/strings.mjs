import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderStrings} from '../dist/strings.js';
import {composeArcade} from '../dist/arcade-score.js';

const config={layers:1,genre:'artcore',key:2,minor:true,mood:'wistful',seed:712407,
  variations:Array(9).fill(0),bars:16,bpm:176,complexity:8};
function stats(samples){
  let peak=0,energy=0,dc=0;
  for(const v of samples){peak=Math.max(peak,Math.abs(v));energy+=v*v;dc+=v}
  return {rms:Math.sqrt(energy/samples.length),dc:dc/samples.length,peak};
}
function power(data,freq,rate){
  let total=0;
  // Short windows to measure the moving fundamental of a vibrato note.
  const step=2*Math.PI*freq/rate,n=Math.round(rate*.0625);
  for(let base=0;base+n<=data.length;base+=n){
    let re=0,im=0;
    for(let i=0;i<n;i++){
      const v=data[base+i];
      re+=v*Math.cos(step*i);im+=v*Math.sin(step*i);
    }
    total+=re*re+im*im;
  }
  return total;
}

test('Bowed tones sound on time with a stable center pitch and upper partials',()=>{
  const cfg={...config,bpm:120};
  for(const rate of [22050,32000,44100,48000])for(const track of [5,7]){
    const note=track===5?69:57, hz=track===5?440:220;
    const score=[{track,note,velocity:.82,beat:.5,length:1.25}];
    const a=renderStrings(cfg,score,track,rate,rate*2);
    const start=Math.round(rate*.25);
    assert.equal(a.length,rate*2);
    assert.ok(a.subarray(0,start).every(v=>v===0));
    assert.ok(stats(a.subarray(start,start+Math.round(rate*.006))).peak>.003);
    const sustain=a.subarray(start+Math.round(rate*.07),start+Math.round(rate*.60));
    const fundamental=power(sustain,hz,rate);
    assert.ok(fundamental>5*Math.max(power(sustain,hz*1.13,rate),power(sustain,hz*.88,rate)));
    assert.ok(power(sustain,2*hz,rate)+power(sustain,3*hz,rate)>.02*fundamental);
    assert.ok(Math.abs(stats(a).dc)<.001);
    assert.ok(a.at(-1)===0);
  }
});

test('Spiccato loses energy ahead of held bows, slurs differ from re-bowing',()=>{
  const cfg={...config,bpm:120},rate=22050;
  const note={track:7,note:55,beat:0,length:1,velocity:.74};
  const render=articulation=>renderStrings(cfg,[{...note,articulation}],7,rate,rate);
  const held=render('legato'), bounced=render('spiccato');
  assert.ok(stats(held.subarray(6500,10700)).rms>3*stats(bounced.subarray(6500,10700)).rms);
  const initial={...note,note:73,track:5,length:.95};
  const pair=articulation=>renderStrings(cfg,[initial,{...initial,beat:1,note:76,articulation}],5,rate,rate);
  const slur=pair('legato'), attack=pair('separate');
  assert.deepEqual(slur.subarray(0,rate/2),attack.subarray(0,rate/2));
  assert.notDeepEqual(slur.subarray(rate/2),attack.subarray(rate/2));
});

test('New string parts are isolated, bounded and silent in the lead-in rests',()=>{
  const rate=22050;
  for(const [genre,bpm,layers] of [['artcore',176,1],['happy',180,2],['hitech',196,1]]){
    const cfg={...config,genre,bpm,layers};
    const {events,duration}=composeArcade(cfg);
    const frames=Math.round(rate*duration);
    const cuts=[...new Set(events.map(e=>e.cutAt).filter(Boolean))];
    assert.ok(cuts.length>=2);
    for(const track of [5,7]){
      const all=renderStrings(cfg,events,track,rate,frames);
      const solo=renderStrings(cfg,events.filter(e=>e.track===track),track,rate,frames);
      assert.deepEqual(all,solo);
      const {rms,peak,dc}=stats(all);
      assert.ok(rms>.035&&rms<.14&&peak<.55&&Math.abs(dc)<.001);
      for(const beat of cuts){
        const from=Math.round(beat*rate*60/bpm),to=Math.round((beat+1)*rate*60/bpm);
        assert.ok(all.subarray(from,to).every(v=>v===0));
        assert.ok(stats(all.subarray(to,to+rate*.15)).peak>.01);
      }
    }
  }
});
