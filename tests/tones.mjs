import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderTone} from '../dist/tones.js';

const rate=24000,config={bpm:120,seed:42};
const note={track:0,note:69,velocity:.85,beat:.1,length:1};
const render=(tone,e=note)=>renderTone(config,[e],0,rate,rate,tone);
const energy=a=>a.reduce((sum,x)=>sum+x*x,0)/a.length;
for(const tone of ['supersaw','hypersaw','hyperbass','strings','epiano']){
  test(tone+' renders repeatable attacks and finite releases respecting hard rests',()=>{
    const a=render(tone);
    assert.deepEqual(a,render(tone));
    assert.equal(energy(a.slice(0,1200)),0);
    assert.ok(energy(a.slice(1800,12000))>.0005);
    assert.ok(energy(a.slice(13200,14400))>.00001);
    assert.equal(energy(render(tone,{...note,cutAt:.8}).slice(9600)),0);
    assert.ok(a.every(Number.isFinite));
  });
}
test('hard tine strokes brighten relative to the fundamental',()=>{
  function brightness(velocity){
    const a=render('epiano',{...note,velocity}).slice(1320,2520);
    const power=k=>[0,Math.PI/2].reduce((sum,phase)=>sum+
      a.reduce((s,x,i)=>s+x*Math.sin(phase+i*2*Math.PI*440*k/rate),0)**2,0);
    return power(5.97)/power(1);
  }
  assert.ok(brightness(.95)>10*brightness(.35));
});

import {demo,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {renderTrack} from '../dist/synth.js';
import {duplicatePart,setInstrument,wideParts} from '../dist/parts.js';
import {createHistory} from '../dist/history.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {encodeMidi} from '../dist/midi.js';
import {editNote} from '../dist/note-edit.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {CompactStem,Mixer} from '../dist/master.js';
import {makeWav} from '../dist/audio.js';

for(const [id,program] of Object.entries({supersaw:81,hypersaw:81,strings:48,epiano:4})){
  test(id+' survives edits, take duplication, history and file export and resets exactly',async()=>{
    const p=demo(),c=p.config,s=compose(c);
    const pcm=()=>renderTrack(c,s.events,0,rate,rate*3);
    const original=pcm();
    setInstrument(c,0,id);
    const samples=pcm();
    assert.notDeepEqual(samples,original);
    assert.deepEqual(compose(c),s);
    const copy=duplicatePart(p,s,0,3);
    assert.deepEqual(renderTrack(copy.config,compose(copy.config).events,3,rate,rate*3),samples);
    const edit=editNote(copy,compose(copy.config),3,null,{beat:1,note:59,length:.25}).next;
    const {next}=regenerateBars(edit,compose(edit.config),3,2,3);
    const data=new Map(),history=createHistory(()=>({setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}));
    assert.ok(history.save(next));
    const {project}=await readProject(projectBlob(history.load()));
    assert.deepEqual(project.config.instruments,{0:id,3:id});
    const midi=Buffer.from(encodeMidi(c,s,levelsFor(p),p.title));
    assert.ok(midi.includes(Buffer.from([0xc0,program])));
    const wav=await makeWav([new CompactStem(samples,rate)],[1],undefined,wideParts(c,5));
    assert.ok(new Int16Array(await wav.arrayBuffer(),44).some(x=>Math.abs(x)>1000));
    setInstrument(c,0,null);
    assert.deepEqual(original,pcm());
    assert.equal(c.instruments,undefined);
  });
}

for(const [id,key] of [['supersaw','wide'],['hypersaw','lush']])test(id+' stereo movement leaves the mono sum intact',()=>{
  const stem=new CompactStem(render(id),rate);
  function mix(wide){
    const l=new Float32Array(rate),r=l.slice();
    new Mixer([stem],[1],{[key]:wide}).read(l,r,rate);
    return {mid:l.map((x,i)=>x+r[i]),side:l.map((x,i)=>x-r[i])};
  }
  const dry=mix([]),wet=mix([0]);
  assert.ok(energy(wet.side)>5*energy(dry.side));
  assert.ok(wet.mid.every((x,i)=>Math.abs(x-dry.mid[i])<1e-6));
});
