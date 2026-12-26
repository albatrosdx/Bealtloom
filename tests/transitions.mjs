import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../dist/project.js';
import {effects} from '../dist/transitions.js';
import {timedEvents} from '../dist/renderer.js';
import {renderTrack} from '../dist/synth.js';
import {CompactStem,Mixer} from '../dist/master.js';
import {makeWav} from '../dist/audio.js';
import {projectBlob,readProject} from '../dist/project-file.js';

test('transitions span tempo changes and appear mid-seek and in WAV only on slot 4',async()=>{
  const p=demo(),c=p.config,rate=24000;
  c.bpm=120;
  const song={events:[],tempos:[{beat:0,bpm:120},{beat:2,bpm:60}]};
  const render=i=>renderTrack(c,timedEvents(c,song),i,rate,3*rate);
  const sounds=[];
  for(const kind of Object.keys(effects)){
    c.transitions=[{kind,beat:1,length:2}];
    assert.deepEqual((await readProject(projectBlob(p))).project.config.transitions,c.transitions);
    const data=render(3);
    for(const other of sounds)assert.notDeepEqual(data,other);
    sounds.push(data);
    assert.ok(!render(0).some(Boolean)&&!data.slice(0,rate/2).some(Boolean)&&!data.slice(2*rate).some(Boolean));
    const stem=new CompactStem(data,rate,3),out=new Float32Array(2048);
    new Mixer([stem],[1],{},1).read(out,new Float32Array(out.length),rate);
    assert.ok(out.some(x=>Math.abs(x)>.001));
    const wav=await makeWav([stem],[1]);
    assert.ok(new Int16Array(await wav.arrayBuffer(),44+44100*4,4096).some(Boolean));
  }
  delete c.transitions;
  assert.ok(!render(3).some(Boolean));
  for(const bad of [null,[],{kind:'x',beat:0,length:1},{kind:'rise',beat:63,length:2},{kind:'impact',beat:0,length:0}]){
    c.transitions=[bad];assert.throws(()=>projectBlob(p));
  }
});
