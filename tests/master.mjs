import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CompactStem,Mixer,Monitor} from '../dist/master.js';
import {Player,RATE,makeWav,makeStemWav,renderingRate} from '../dist/audio.js';
import {settings,styles} from '../dist/styles.js';
import {createProject,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {secondsAt} from '../dist/time.js';
import {timedEvents} from '../dist/renderer.js';
import {renderTrack} from '../dist/synth.js';

const sr=22050;
const signal=(len,fn)=>new CompactStem(Float32Array.from({length:len},(_,i)=>fn(i)),sr);
const play=(stems,levels,fx,rate=sr)=>{
  const m=new Mixer(stems,levels,fx);
  const l=new Float32Array(Math.round(stems[0].duration*rate)),r=new Float32Array(l.length);
  m.read(l,r,rate);return [l,r];
};
const power=x=>x.reduce((s,v)=>s+v*v,0)/x.length;
const tone=(hz,g=.2)=>signal(sr,i=>g*Math.sin(2*Math.PI*hz*i/sr));
const fx={width:100,sidechain:34,reverb:21,delay:14,master:true,compress:true,bpm:180};

test('sparse PCM, dry mono and mastered stereo WAV have exact sample counts and onsets',async()=>{
  const input=signal(sr,i=>i===10000?.93:0);
  assert.equal(input.chunks[0],null);
  const out=new Float32Array(sr);
  input.copyFromChannel(out);
  assert.ok(Math.abs(out[10000]-.93)<.0001);
  const mono=new DataView(await (await makeStemWav(input)).arrayBuffer());
  assert.equal(mono.byteLength,44+RATE*2);
  assert.equal(mono.getUint16(22,true),1);
  assert.equal(mono.getUint32(24,true),RATE);
  assert.ok(Math.abs(mono.getInt16(44+20000*2,true)/32767-.93)<.0001);
  const stereo=new DataView(await (await makeWav([input],[1],undefined,fx)).arrayBuffer());
  assert.equal(stereo.byteLength,44+RATE*4);
  assert.equal(stereo.getUint16(22,true),2);
  assert.equal(stereo.getUint32(24,true),RATE);
  await assert.rejects(makeStemWav(input,()=>false),{name:'AbortError'});
  await assert.rejects(makeWav([input],[1],()=>false,fx),{name:'AbortError'});
});

test('three EQ bands, stereo width, dynamic compression and automatic gain affect signal',()=>{
  for(const [i,freq] of [55,750,7200].entries()){
    const eq=[0,0,0];eq[i]=9;
    const input=tone(freq,.12);
    const [original]=play([input],[1],{});
    const [boost]=play([input],[1],{eq:[eq]});
    assert.ok(power(boost)>3*power(original));
  }
  const sine=tone(1000,.65);
  const [left,right]=play([sine],[1],{width:0});
  assert.deepEqual(left,right);
  const [l,r]=play([sine],[1],{width:155});
  assert.ok(power(l)>power(r));
  const [compressed]=play([sine],[1],{compress:true});
  assert.ok(power(compressed)<.75*power(left));
  const [master]=play([sine],[1],{master:true});
  assert.ok(power(master)<.6*power(left));
  assert.ok(power(play([sine],[.1],{master:true})[0])>power(left)*.014);
});

test('delay/reverb, kick-triggered ducking and authored stops are audible at the intended times',()=>{
  const click=signal(sr,i=>Number(i===0)*.4);
  const [echo]=play([click],[1],{delay:100,bpm:180});
  assert.ok(Math.abs(echo[Math.round(sr*.25)])>.1);
  const [room]=play([click],[1],{reverb:70});
  assert.ok(power(room.subarray(400))>1e-8);
  const constant=signal(sr,()=>.24),silent=signal(sr,()=>0);
  const [duck]=play([constant,silent,silent,silent],[1,1,1,1],{sidechain:90,kicks:[.2]});
  assert.ok(duck[Math.round(sr*.21)]<duck[Math.round(sr*.19)]*.4);
  assert.ok(duck[Math.round(sr*.6)]>duck[Math.round(sr*.21)]*2);
  const [stops]=play([constant],[1],{...fx,stops:[[.3,.5]]});
  assert.ok(stops.subarray(Math.ceil(sr*.3),Math.floor(sr*.5)).every(v=>v===0));
  assert.ok(stops[Math.round(sr*.55)]>.1);
});

test('audio thread and export produce the same samples across variable output block sizes',async()=>{
  const stems=[tone(550),tone(620)],levels=[.58,.9],messages=[];
  const bus=new Monitor(RATE,e=>messages.push(e));
  stems.forEach((stem,i)=>bus.message(structuredClone({kind:'stem',stem,i})));
  bus.message({kind:'start',startAt:1,ticket:7,levels,fx,duration:1,offset:0,loop:false});
  const file=new DataView(await (await makeWav(stems,levels,undefined,fx)).arrayBuffer());
  const l=new Float32Array(128),r=new Float32Array(128);
  bus.output(l,r,.5);assert.equal(messages.length,0);
  for(let i=0;i<RATE;i+=128){
    bus.output(l,r,1+i/RATE);
    for(let j=0;j<128&&j+i<RATE;j++){
      assert.equal(file.getInt16(44+4*(i+j),true),Math.round(l[j]*32767)||0);
      assert.equal(file.getInt16(46+4*(i+j),true),Math.round(r[j]*32767)||0);
    }
  }
  assert.deepEqual(messages.map(e=>e.kind),['started','ended']);
  bus.message({kind:'start',startAt:0,ticket:8,levels,fx,duration:1,offset:.999,loop:true});
  bus.output(l,r,2);
  assert.ok(power(l)>.001);
  bus.message({kind:'stop'});bus.output(l,r,3);
  assert.equal(power(l),0);
});

test('24-track rhythm excerpts retain dynamics, stereo detail, and headroom',()=>{
  for(const genre of Object.keys(styles)){
    const p=createProject({...settings(genre),bars:8});
    p.config.seed=712407;
    const c=p.config,song=compose(c),events=timedEvents(c,song),levels=levelsFor(p);
    const rate=renderingRate(c,110,24,true);
    assert.ok(rate>=22050&&rate<44100);
    const stems=levels.map((_,i)=>new CompactStem(renderTrack(c,events,i,rate,Math.round(rate*song.duration)),rate,song.duration));
    assert.equal(stems.length,24);
    const kicks=song.events.filter(e=>e.note===36&&e.track===3).map(e=>secondsAt(song,e.beat));
    const stops=song.stops.map(s=>[secondsAt(song,s.beat),secondsAt(song,s.beat+s.beats)]);
    const [l,r]=play(stems,levels,{...fx,bpm:c.bpm,kicks,stops},RATE);
    let peak=0,hot=0,mid=0,side=0;
    for(let j=0;j<l.length;j++){
      const a=Math.max(Math.abs(l[j]),Math.abs(r[j]));
      peak=Math.max(peak,a);hot+=a>=.999;mid+=(l[j]+r[j])**2;side+=(l[j]-r[j])**2;
    }
    const rms=Math.sqrt((power(l)+power(r))/2);
    console.log({genre,peak:+peak.toFixed(3),rmsDB:+(20*Math.log10(rms)).toFixed(1),hot});
    assert.ok(peak<.881&&hot===0);
    assert.ok(rms>.045&&rms<.32);
    assert.ok(side/mid>.001);
  }
});

test('player full refresh and layer change preserve position and replace all pro stems',async()=>{
  const c={...settings('artcore'),seed:7627,bars:8,variations:Array(24).fill(0)};
  let done;
  const player=new Player(event=>{if(event==='ready'||event==='failed')done(event)});
  const render=async track=>{
    const song=compose(c);
    const ready=new Promise(res=>{done=res});
    player.render(c,song,track);
    assert.equal(await ready,'ready');
  };
  await render(null);
  assert.equal(player.stems.length,24);
  player.seek(.25);const t=player.time;
  const old=player.stems[0];
  await render(3);assert.equal(player.stems[0],old);
  c.layers=1;await render('layers');
  assert.equal(player.stems.length,9);
  assert.notEqual(player.stems[0],old);
  assert.equal(player.time,t);
  const next=player.stems[0];await render('refresh');
  assert.notEqual(player.stems[0],next);
  assert.equal(player.time,t);
});
