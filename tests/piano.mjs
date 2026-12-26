import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {renderTrack} from '../dist/synth.js';
import {duplicatePart,setPiano} from '../dist/parts.js';
import {validProject,createHistory} from '../dist/history.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {encodeMidi} from '../dist/midi.js';
import {editNote} from '../dist/note-edit.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {Monitor,CompactStem} from '../dist/master.js';

const rate=24000;
const note={track:0,note:60,velocity:.8,beat:0,length:1};
const render=(events,c={})=>renderTrack({bpm:120,instruments:{0:'piano'},...c},events,0,rate,rate*2);
const power=a=>a.reduce((sum,x)=>sum+x*x,0)/a.length;
test('piano attack, spectrum, release, repeats and global cuts',()=>{
  const hard=render([note]),soft=render([{...note,velocity:.28}]);
  const brightness=a=>power(a.slice(1,2000).map((x,i)=>x-a[i]))/power(a.slice(0,1999));
  assert.ok(brightness(hard)>brightness(soft)*1.15);
  assert.ok(power(hard)>power(soft)*5);
  assert.ok(power(hard.slice(12000,13000))>1e-5);
  assert.ok(power(hard.slice(rate))<1e-10);
  const repeated=render(Array.from({length:48},(_,i)=>({...note,note:36+i%6*10,length:.003,beat:Math.floor(i/6)*.09})));
  assert.ok(power(repeated)>.0001&&repeated.every(x=>Math.abs(x)<.65));
  const cut=render([note,{...note,track:2,cutAt:.5,cutEnd:1.5}]);
  assert.ok(!cut.slice(rate/4,3*rate/4).some(Boolean));
  assert.ok(hard.at(-1)===0);
});

test('opt-in tone preserves score and original PCM on reset, exports GM 0',()=>{
  const p=demo(),c=p.config,s=compose(c);
  const pcm=()=>renderTrack(c,s.events,0,rate,rate*4);
  const initial=pcm();
  setPiano(c,0,true);
  assert.deepEqual(compose(c),s);
  assert.notDeepEqual(pcm(),initial);
  assert.ok(Buffer.from(encodeMidi(c,s,levelsFor(p),p.title)).includes(Buffer.from([0xc0,0])));
  setPiano(c,0,false);
  assert.deepEqual(pcm(),initial);
  assert.equal(c.instruments,undefined);
  for(const instruments of [{0:'bad'},{3:'piano'},{5:'piano'},{'01':'piano'},[]])
    assert.ok(!validProject({...p,config:{...c,instruments}}));
});

test('duplicate, piano roll, bar regeneration, automation, history and file round trip',async()=>{
  const p=demo();
  setPiano(p.config,0,true);
  p.config.automation={0:{enabled:true,points:[[0,70],[12,100]]}};
  const s=compose(p.config),copy=duplicatePart(p,s,0,3);
  const c=copy.config,events=compose(c).events;
  assert.deepEqual(renderTrack(c,events,0,rate,rate*4),renderTrack(c,events,3,rate,rate*4));
  const edited=editNote(copy,compose(c),3,null,{beat:1,note:59,length:.25}).next;
  const {next}=regenerateBars(edited,compose(edited.config),3,2,3);
  const data=new Map(),history=createHistory(()=>({setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}));
  assert.ok(history.save(next));
  const {project}=await readProject(projectBlob(history.load()));
  assert.deepEqual(project.config.instruments,{0:'piano',3:'piano'});
  assert.deepEqual(project.config.automation,p.config.automation);
  assert.deepEqual(compose(project.config).events,compose(next.config).events);
  assert.deepEqual(duplicatePart(project,compose(project.config),1,3).config.instruments,{0:'piano'});
});

test('piano loop wraps mid-note at zero and transport stop ramps down',()=>{
  const bus=new Monitor(rate,()=>{}),data=render([note]);
  bus.message({kind:'stem',i:0,stem:new CompactStem(data,rate)});
  bus.message({kind:'start',smooth:true,levels:[1],duration:2,startAt:0,offset:.1,loop:true,loopStart:.1,loopEnd:.2});
  const l=new Float32Array(2600),r=l.slice();
  bus.output(l,r,0);
  assert.ok(power(l)>.0001&&Math.abs(l[2399])+Math.abs(l[2400])===0);
  bus.message({kind:'stop'});bus.output(l,r,1);
  assert.ok(!l.slice(72).some(Boolean));
});
