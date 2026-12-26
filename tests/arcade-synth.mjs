import {composeArcade} from '../dist/arcade-score.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderArcade} from '../dist/arcade-synth.js';

const defaults={seed:339129,variations:[0,0,0,0,0],key:2,minor:true,complexity:8,bars:16};
const presets=[
  {...defaults,genre:'artcore',mood:'wistful',bpm:176},
  {...defaults,genre:'happy',mood:'bright',bpm:180,key:7,minor:false},
  {...defaults,genre:'hitech',mood:'intense',bpm:196}
];
const stats=pcm=>{
  let dc=0,sum=0,peak=0;
  for(let i=0;i<pcm.length;i++){
    peak=Math.max(peak,Math.abs(pcm[i]));
    dc+=pcm[i];sum+=pcm[i]*pcm[i];
  }
  return {rms:Math.sqrt(sum/pcm.length),peak,dc:dc/pcm.length};
};

test('time alignment, pitch, silence, and clean end samples across sample rates',()=>{
  const event={beat:.5,track:0,note:69,velocity:.89,length:2};
  for(const preset of presets){
    const config={...preset,bpm:120};
    for(const rate of [32000,44100,48000]){
      const start=rate/4;
      const mono=renderArcade(config,[event],0,rate,rate);
      assert.equal(mono.length,rate);
      assert.ok(mono[rate-1]===0);
      assert.ok(mono.subarray(0,start).every(v=>v===0));
      assert.ok(mono.subarray(start,start+rate*.003).some(v=>Math.abs(v)>.005));
      assert.ok(renderArcade(config,[event],3,rate,rate).every(v=>v===0));
      // Compare neighboring semitones to the target A4 fundamental.
      function energy(hz){
        const k=2*Math.PI*hz/rate;
        let re=0,im=0;
        for(let i=start;i<rate*.8;i++){
          re+=Math.cos(i*k)*mono[i];im+=Math.sin(i*k)*mono[i];
        }
        return re*re+im*im;
      }
      assert.ok(energy(440)>4*Math.max(energy(415.30),energy(466.16)),preset.genre);
    }
  }
});

test('sweep ends one beat before impact, without a pre-echo at the start',()=>{
  const rate=32000;
  const crash={track:3,note:49,beat:6,length:1,velocity:.7,riser:4};
  const pcm=renderArcade({...presets[0],bpm:120},[crash],3,rate,4*rate);
  assert.ok(pcm.subarray(0,rate).every(x=>x===0));
  assert.ok(stats(pcm.subarray(2*rate,2.5*rate)).rms>.018);
  assert.ok(stats(pcm.subarray(2.8*rate,3*rate)).peak<.001);
  assert.ok(stats(pcm.subarray(3*rate,3.25*rate)).rms>.01);
});

test('all drum voices remain independently playable, with repeatable seeded transients',()=>{
  for(const c of presets){
    for(const note of [36,38,39,42,45,46,49,51]){
      const events=[{note,track:3,beat:0,length:.25,velocity:1}];
      const a=renderArcade(c,events,3,44100,4410);
      assert.deepEqual(a,renderArcade(c,events,3,44100,4410));
      const {peak,rms}=stats(a);
      assert.ok(peak<1&&rms>.01);
    }
  }
});

for(const config of presets)test(config.genre+' rhythm mix levels and isolated stem reproducibility',()=>{
  const {events,duration}=composeArcade(config);
  const rate=44100,frames=Math.round(duration*rate);
  const sum=new Float32Array(frames);
  const stems=[];
  const start=performance.now();
  for(let part=0;part<5;part++){
    const a=renderArcade(config,events,part,rate,frames);
    assert.equal(a.length,frames);
    const slice=renderArcade(config,events.filter(e=>e.track===part),part,rate,rate);
    assert.deepEqual(slice.subarray(0,rate/2),a.subarray(0,rate/2));
    const {peak,rms,dc}=stats(a);
    assert.ok(peak<1&&rms>.008&&Math.abs(dc)<.001,config.genre+' '+part);
    stems.push(rms.toFixed(3));
    for(let j=0;j<frames;j++)sum[j]+=.8*a[j];
  }
  const cuts=new Set(events.map(event=>event.cutAt).filter(Boolean));
  assert.ok(cuts.size);
  for(const cut of cuts){
    const spb=rate*60/config.bpm;
    const from=Math.round(cut*spb),to=Math.round((cut+1)*spb);
    assert.ok(sum.subarray(from,to).every(sample=>sample===0),'all effects and drums should cut');
    assert.ok(stats(sum.subarray(to,to+Math.round(rate*.012))).peak>.1,'next downbeat lands');
  }
  const {peak,rms}=stats(sum);
  console.log(config.genre,{stems,peak,rms,ms:Math.round(performance.now()-start)});
  assert.ok(peak<1.26&&rms>.091&&rms<.216);
});
