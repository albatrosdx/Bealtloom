import test from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,withLayers,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {editNote} from '../dist/note-edit.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {setInstrument,duplicatePart,resetPartVoice} from '../dist/parts.js';
import {setKick,kickNames} from '../dist/kick.js';
import {createHistory,validProject} from '../dist/history.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {timedAutomation} from '../dist/automation.js';
import {playbackEvents} from '../dist/time.js';
import {renderTrack} from '../dist/synth.js';
import {CompactStem,Monitor} from '../dist/master.js';
import {makeWav} from '../dist/audio.js';

function ensemble(){
  const p=withLayers(arcadeDemo(),3);
  const c=p.config;
  c.bars=8;
  c.instruments={0:'supersaw',1:'epiano',4:'piano',7:'strings'};
  c.automation={4:{enabled:true,points:[[0,40],[8,100]]}};
  setKick(c,3,'trance');
  return p;
}

test('cross-family copies replace incompatible patches and regeneration restores slot roles',()=>{
  const p=ensemble(),s=compose(p.config);
  for(const [from,to] of [[0,3],[3,1],[3,4],[7,3]]){
    const copy=duplicatePart(p,s,from,to);
    const c=copy.config;
    assert.ok(validProject(copy));
    assert.equal(c.instruments?.[to],p.config.instruments?.[from]);
    assert.equal(c.kickTones?.[to],p.config.kickTones?.[from]);
    resetPartVoice(c,to);
    assert.ok(validProject(copy));
    assert.equal(c.instruments?.[to],undefined);
    assert.equal(c.kickTones?.[to],undefined);
  }
  const invalid=structuredClone(p);
  setInstrument(invalid.config,3,'strings');
  assert.equal(validProject(invalid),false);
});

test('all instruments coexist through roll edits, partial generation, history and file round trip',async()=>{
  const p=ensemble();
  const edit=editNote(p,compose(p.config),3,null,{note:36,beat:.375,length:.25}).next;
  const next=regenerateBars(edit,compose(edit.config),4,2,3).next;
  const db=new Map(),history=createHistory(()=>({getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)}));
  assert.ok(history.save(p)&&history.save(next));
  const {project}=await readProject(projectBlob(history.load()));
  const c=project.config;
  assert.deepEqual(c.instruments,p.config.instruments);
  assert.deepEqual(c.kickTones,p.config.kickTones);
  assert.deepEqual(c.automation,p.config.automation);
  assert.ok(compose(c).events.some(e=>e.track===3&&e.note===36&&e.beat===.375));
  assert.ok(history.restore(project,p));
  assert.deepEqual(history.load(),p);
});

test('kick variants leave all other stems intact and combined loop and WAV remain audible',async()=>{
  const p=ensemble(),c=p.config,s=compose(c),events=playbackEvents(c,s);
  const rate=24000,frames=rate*2,levels=levelsFor(p);
  const pcm=i=>renderTrack(c,events,i,rate,frames);
  const initial=levels.map((_,i)=>pcm(i));
  for(const id of Object.keys(kickNames)){
    setKick(c,3,id);
    for(const i of [0,1,4,7,8])assert.deepEqual(pcm(i),initial[i]);
  }
  const fx={wide:[0],automation:timedAutomation(c,s)};
  const stems=initial.map(a=>new CompactStem(a,rate));
  const bus=new Monitor(rate,()=>{});
  stems.forEach((stem,i)=>bus.message({kind:'stem',i,stem}));
  bus.message({kind:'start',smooth:true,levels,fx,duration:2,offset:0,startAt:0,loop:true,loopStart:0,loopEnd:1});
  const l=new Float32Array(frames),r=l.slice();
  bus.output(l,r,0);
  assert.ok(l.some(x=>Math.abs(x)>.01)&&r.every(Number.isFinite));
  assert.deepEqual(l.slice(0,rate),l.slice(rate));
  const wav=await makeWav(stems,levels,undefined,fx);
  const samples=new Int16Array(await wav.arrayBuffer(),44);
  assert.ok(samples.some(x=>Math.abs(x)>500)&&samples.every(x=>Math.abs(x)<32767));
});

test('a held voice cut by an authored stop cannot reappear after the rest',()=>{
  const c=ensemble().config;
  const events=[{track:0,beat:0,note:57,length:4,velocity:.85,cutAt:1,cutEnd:2}];
  c.bpm=120;
  for(const id of ['piano','supersaw','strings','epiano']){
    setInstrument(c,0,id);
    const pcm=renderTrack(c,events,0,24000,48000);
    assert.ok(pcm.slice(0,12000).some(x=>Math.abs(x)>.01),id);
    assert.ok(pcm.slice(12000).every(x=>Math.abs(x)<1e-6),id);
  }
});
