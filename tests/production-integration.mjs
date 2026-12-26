import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,levelsFor,scoreData,tracks} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {reorder} from '../dist/sections.js';
import {changeChords} from '../dist/takes.js';
import {humanize} from '../dist/humanize.js';
import {encodeMidi} from '../dist/midi.js';
import {readMidi} from '../dist/midi-import.js';
import {editNote} from '../dist/note-edit.js';
import {insertion} from '../dist/phrases.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {stepEdit} from '../dist/steps.js';
import {profile} from '../dist/mix-presets.js';
import {timedEvents} from '../dist/renderer.js';
import {renderTrack} from '../dist/synth.js';
import {createHistory,validProject} from '../dist/history.js';

const score=p=>compose(p.config);
const midi=p=>encodeMidi(p.config,score(p),levelsFor(p),p.title);
const audio=p=>renderTrack(p.config,timedEvents(p.config,score(p)),3,16000,Math.round(score(p).duration*16000));

test('multiple section moves relocate imported notes, steps, edits, phrases, FX, automation and chords exactly once',async()=>{
  const source=demo();
  let {project:p}=await readMidi(new File([midi(source)],'Original.mid'));
  const imported=score(p).events.find(e=>e.track===0&&e.beat<8);
  p=editNote(p,score(p),0,null,{beat:3.75,note:100,length:.25}).next;
  p=insertion(p,score(p),1,1,{name:'One',bars:1,rows:[[1.5,.125,102,.7]]},false).next;
  p=stepEdit(p,score(p),3,1,{note:39,step:7,velocity:.96,paint:true});
  p=humanize(p,score(p),3,1,1,19,10,85);
  const hit=score(p).events.find(e=>e.track===3&&e.note===39&&Math.abs(e.beat-1.75)<.1);
  const copies=structuredClone(p.config.copies);
  p=changeChords(p,score(p),{0:[2,'m7']},true);
  assert.deepEqual(p.config.copies,copies);
  Object.assign(p.config,{drumKits:{3:{39:'room'}},kickTones:{3:'deep'},instruments:{0:'koto',1:'choir'},
    automation:{3:{enabled:true,points:[[2,63],[9,72]]},reverb:{enabled:true,points:[[2,48]]}},
    transitions:[{kind:'rise',beat:1.25,length:2},{kind:'reverse',beat:7.9,length:1}]});
  p.fx=profile('透明感',{eq:tracks});
  const data=new Map(),history=createHistory(()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}));
  assert(history.save(p));
  for(const [order,delta] of [[[1,2,0,3,4,5],24],[[2,0,1,3,4,5],0],[[1,0,2,3,4,5],8]]){
    p=reorder(p,score(p),order);
    assert(history.save(p));
    p=(await readProject(projectBlob(history.load()))).project;
    const s=score(p),c=p.config;
    assert.equal(c.transitions[0].beat,1.25+delta);
    assert.deepEqual(c.transitions[1],{beat:7.75+delta,length:.25,kind:'reverse'});
    assert.deepEqual(c.chords,{[delta/4]:[2,'m7']});
    for(const [track,note,b] of [[0,imported.note,imported.beat],[0,100,3.75],[1,102,1.5],[3,39,hit.beat]]){
      assert.equal(s.events.filter(e=>e.track===track&&e.note===note&&Math.abs(e.beat-b-delta)<1e-8).length,1);
    }
    assert.deepEqual(c.automation[3].points.find(([b])=>b===2+delta),[2+delta,63]);
    assert.deepEqual(c.automation.reverb.points.find(([b])=>b===2+delta),[2+delta,48]);
  }
  const plain=structuredClone(p);
  delete plain.config.transitions;
  assert.deepEqual(midi(plain),midi(p));
  assert.deepEqual(scoreData(p,score(p),levelsFor(p)),scoreData(plain,score(plain),levelsFor(plain)));
  const dry=audio(plain),wet=audio(p);
  assert.ok(wet.some((v,i)=>Math.abs(v-dry[i])>.01));
  assert.ok(wet.every(Number.isFinite));
});

test('incompatible kit and multisample data or broken arrangements cannot overwrite a combined session',()=>{
  const p=demo();
  p.config.drumKits={3:{42:'tight'}};
  p.config.instruments={1:'pipe'};
  p.config.transitions=[{kind:'impact',beat:4,length:1}];
  p.config.chords={1:[4,'7']};
  p.config.sectionOrder=[1,0,2,3];
  const data=new Map(),h=createHistory(()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}));
  assert(h.save(p));
  const zones=[{id:'test',name:'test',root:60,low:0,high:127,soft:1,loud:127,loop:false}];
  assert(validProject({...p,samples:{0:{zones}}}));
  for(const bad of [{...p,samples:{3:{zones}}},{...p,samples:{1:{zones}}},{...p,config:{...p.config,sectionOrder:[0,1,1,2]}}]){
    assert(!h.save(bad));
    assert.throws(()=>projectBlob(bad));
    assert.deepEqual(h.load(),p);
  }
});
