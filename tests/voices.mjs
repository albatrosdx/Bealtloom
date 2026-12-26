import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderTrack} from '../dist/synth.js';
import {canPlay} from '../dist/sampler.js';
import {styles} from '../dist/styles.js';
import {playbackEvents} from '../dist/time.js';

const cfg={genre:'gothic',pro:true,layers:3,bpm:120,mood:'dark',seed:11243,variations:Array(24).fill(0)};
const event=(track,note=57)=>({track,note,beat:.5,length:1.4,velocity:.78});
function stats(a){
  let peak=0,power=0,bias=0;
  for(const v of a){power+=v*v;peak=Math.max(peak,Math.abs(v));bias+=v}
  return {peak,rms:Math.sqrt(power/a.length),dc:bias/a.length};
}
function power(a,rate,f){
  let x=0,y=0;
  const k=2*Math.PI*f/rate;
  for(let i=0;i<a.length;i++){x+=a[i]*Math.cos(k*i);y+=a[i]*Math.sin(k*i)}
  return x*x+y*y;
}
function pitched(data,rate,hz,msg){
  const reference=Math.max(power(data,rate,hz*.863),power(data,rate,hz*1.154));
  assert.ok(power(data,rate,hz)>4*reference,msg);
}

test('24-part renderers are isolated, bounded, reproducible and play on time',()=>{
  const notes=Array.from({length:24},(_,i)=>event(i,({3:38,8:69,17:36})[i]??57));
  for(const rate of [22050,44100]){
    const attacks=new Set();
    for(const e of notes){
      const data=renderTrack(cfg,notes,e.track,rate,rate*2),at=Math.round(rate*.25);
      assert.deepEqual(data,renderTrack(cfg,[e],e.track,rate,rate*2));
      assert.equal(data.length,rate*2);
      assert.ok(data.subarray(0,at).every(x=>x===0));
      assert.ok(data.at(-1)===0);
      const {peak,rms,dc}=stats(data);
      assert.ok(peak>.02&&peak<.89&&rms>.002&&Math.abs(dc)<.001,'track '+e.track);
      assert.ok(stats(data.subarray(at,at+Math.round(rate*.022))).peak>.0002);
      attacks.add(data.subarray(at+13,at+182).join(','));
    }
    assert.equal(attacks.size,24);
  }
});

test('mapped core timbres and variable-tempo rests work across the complete ensemble',()=>{
  const rate=16000;
  for(const [genre,{base}] of Object.entries(styles)){
    const score=[event(0,66),event(4,71)];
    for(const k of [0,4])assert.deepEqual(
      renderTrack({...cfg,genre},score,k,rate,rate),renderTrack({...cfg,genre:base,pro:false},score,k,rate,rate)
    );
  }
  for(let k=0;k<24;k++){
    const note=({3:36,8:49,17:36})[k]??57;
    const song={events:[{...event(k,note),length:.46,cutAt:1},{...event(k,note),beat:2}],
      tempos:[{beat:0,bpm:120},{beat:1,bpm:240}]};
    if(k===8)song.events.forEach(e=>e.note=52);
    const score=playbackEvents(cfg,song);
    const data=renderTrack(cfg,score,k,rate,rate*2);
    assert.ok(data.subarray(rate/2,rate*.75).every(v=>v===0),'rest '+k);
    assert.ok(stats(data.subarray(rate*.75,rate*.875)).peak>.001,'return '+k);
  }
});

test('sustained instruments stay centered and plucks respond to articulation',()=>{
  const rate=32000;
  for(const k of [9,10,11,12,13,14,15,16,18,20,21,22]){
    const e=event(k), data=renderTrack(cfg,[e],k,rate,rate);
    pitched(data.subarray(rate*.31,rate*.9),rate,220,'track '+k);
    if([9,18].includes(k)){
      const slide=renderTrack(cfg,[{...e,articulation:'slide'}],k,rate,rate);
      assert.notDeepEqual(slide,data);
    }
  }
  const cello=articulation=>stats(renderTrack(cfg,[{...event(14),articulation}],14,rate,rate).subarray(rate*.64,rate*.9)).rms;
  assert.ok(cello('legato')>10*cello('spiccato'));
  const guitar=articulation=>stats(renderTrack(cfg,[{...event(9),articulation}],9,rate,rate).subarray(rate*.64,rate*.9)).rms;
  assert.ok(guitar('open')>4*guitar('mute'));
});

const makeSample=()=>({data:Float32Array.from({length:8000},(_,i)=>.8*Math.sin(2*Math.PI*220*i/32000)),rate:32000,root:57});
test('imported PCM replaces a voice, respects root/velocity, rate and sustain selection',()=>{
  const rate=44100, sample=makeSample(), saved=sample.data.slice();
  assert.ok(canPlay(sample));
  for(const k of [0,5,10,21]){
    const e={...event(k,69),beat:0,length:1.75};
    const render=(s,v=e.velocity)=>renderTrack(cfg,[{...e,velocity:v}],k,rate,rate,s);
    const dry=render(sample),loop=render({...sample,loop:true});
    pitched(dry.subarray(200,4300),rate,440);
    assert.ok(stats(dry.subarray(rate*.5)).peak<1e-8);
    assert.ok(stats(loop.subarray(rate*.5,rate*.75)).rms>.05);
    const root=render({...sample,root:69});
    pitched(root.subarray(200,8000),rate,220);
    const quiet=render(sample,e.velocity*.5);
    assert.ok(Math.abs(stats(quiet).peak-.5*stats(dry).peak)<1e-6);
    assert.deepEqual(render({...sample,rate:0}),render(undefined));
    assert.deepEqual(render({...sample,root:NaN}),render(undefined));
    assert.ok(render({...sample,data:new Float32Array(20)}).every(v=>v===0));
  }
  assert.deepEqual(sample.data,saved);
});

test('sample loop seams avoid attack retriggers and end cleanly under extreme transpositions',()=>{
  const e={...event(9,57),beat:0,cutAt:1}, rate=44100;
  const sample={...makeSample(),loop:true};
  const output=renderTrack(cfg,[e],9,rate,rate,sample);
  let jump=0;
  for(let i=1;i<rate/2;i++)jump=Math.max(jump,Math.abs(output[i]-output[i-1]));
  assert.ok(jump<.02);
  assert.ok(output.subarray(rate/2).every(v=>v===0));
  for(const root of [0,127])for(const note of [0,127]){
    const s=renderTrack(cfg,[{...e,note}],9,rate,rate,{...sample,root});
    assert.ok(stats(s).peak<.7);
  }
});
