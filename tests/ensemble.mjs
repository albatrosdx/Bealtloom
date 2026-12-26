import test from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,withLayers,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {duplicatePart,setInstrument,canUseInstrument} from '../dist/parts.js';
import {validProject} from '../dist/history.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {renderTrack} from '../dist/synth.js';
import {encodeMidi} from '../dist/midi.js';
import {CompactStem,Monitor} from '../dist/master.js';
import {makeWav} from '../dist/audio.js';

const programs={sub:38,wobble:39,acoustic:25,clean:27,overdrive:29,choir:52,pipe:19,drawbar:16,koto:107,shakuhachi:77,taiko:116};
const rate=24000,frames=rate*2;
const score=track=>[24,60,64,67,96,127,48,48,48].map((note,i)=>({
  track,note,beat:[0,1,1,1,2,2.5,3,3.125,3.25][i],velocity:.9,length:.5
}));
const power=a=>a.reduce((s,x)=>s+x*x,0)/a.length;

for(const [id,program] of Object.entries(programs)){
  test(id+' handles chords, register, dynamics, retriggers, cuts and project transport',async()=>{
    const p=withLayers(arcadeDemo(),3),c=p.config;
    c.bars=8;
    setInstrument(c,0,id);
    const notes=score(0);
    const render=events=>renderTrack({...c,bpm:120},events,0,rate,frames);
    const a=render(notes);
    assert.deepEqual(a,render(notes));
    assert.ok(a.every(x=>Math.abs(x)<.66));
    for(const t of [0,.5,1,1.25,1.5])assert.ok(power(a.slice(rate*t,rate*(t+.23)))>.00001);
    assert.ok(power(a)>power(render(notes.map(e=>({...e,velocity:.3}))))*2);
    assert.ok(render([{...notes[0],length:3,cutAt:1,cutEnd:2}]).slice(rate/2).every(x=>Math.abs(x)<1e-6));
    const song=compose(c),copy=duplicatePart(p,song,0,3);
    const {project}=await readProject(projectBlob(copy));
    assert.equal(project.config.instruments[3],id);
    assert.deepEqual(renderTrack(c,song.events,0,rate,frames),
      renderTrack(project.config,compose(project.config).events,3,rate,frames));
    assert.ok(Buffer.from(encodeMidi(c,song,levelsFor(p),p.title)).includes(Buffer.from([0xc0,program])));
    setInstrument(c,3,id);
    assert.equal(validProject(p),false);
  });
}

test('24 stems mix through a repeating loop and WAV without clipping',async()=>{
  const p=withLayers(arcadeDemo(),3),c=p.config,levels=levelsFor(p).map(()=>.72);
  c.bpm=120;
  assert.equal(levels.length,24);
  const ids=Object.keys(programs),bus=new Monitor(rate,()=>{});
  let n=0;
  const stems=levels.map((_,i)=>{
    if(canUseInstrument(c,i))setInstrument(c,i,ids[n++%ids.length]);
    const stem=new CompactStem(renderTrack(c,score(i),i,rate,frames),rate);
    bus.message({kind:'stem',i,stem});
    return stem;
  });
  const fx={master:true,compress:true};
  bus.message({kind:'start',smooth:true,levels,fx,duration:2,offset:0,startAt:0,loop:true,loopStart:0,loopEnd:1});
  const l=new Float32Array(frames),r=l.slice();
  bus.output(l,r,0);
  for(const a of [l,r]){
    assert.ok(power(a)>.001&&a.every(x=>Math.abs(x)<1));
    assert.deepEqual(a.slice(0,rate),a.slice(rate));
  }
  const samples=new Int16Array(await (await makeWav(stems,levels,undefined,fx)).arrayBuffer(),44);
  assert.ok(samples.some(x=>Math.abs(x)>1000)&&samples.every(x=>Math.abs(x)<32767));
});
