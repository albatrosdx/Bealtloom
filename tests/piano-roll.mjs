import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,demo,withLayers,levelsFor} from '../dist/project.js';
import {editNote,lanes,tick} from '../dist/note-edit.js';
import {duplicatePart} from '../dist/parts.js';
import {compose} from '../dist/compose.js';
import {validProject,createHistory} from '../dist/history.js';
import {renderTrack} from '../dist/synth.js';
import {makeWav,RATE} from '../dist/audio.js';
import {encodeMidi} from '../dist/midi.js';

const notes=(s,i)=>s.events.filter(e=>e.track===i);
const tone={beat:0,note:61,length:.5,velocity:.75};

test('24 parts: editing a copied unison retains synthesis metadata and unrelated events',()=>{
  const p=withLayers(arcadeDemo(),3),s=compose(p.config);
  const pair=[0,1].map(tuplet=>({...tone,track:0,tuplet,articulation:'accent'}));
  const copy=duplicatePart(p,{events:pair},0,23);
  copy.config.variations[0]++;
  const before=compose(copy.config);
  const {next,selected}=editNote(copy,before,23,0,{...tone,beat:1,note:62});
  assert.equal(selected,1);
  assert.equal(next.config.copies[23].voice,0);
  assert.equal(next.config.copies[23].variation,p.config.variations[0]);
  const after=compose(next.config);
  assert.deepEqual(notes(after,23),[{...pair[1],track:23},{...pair[0],track:23,beat:1,note:62}]);
  assert.deepEqual(after.events.filter(e=>e.track!==23),before.events.filter(e=>e.track!==23));
  assert(validProject(editNote(p,s,0,null,tone).next));
  assert.deepEqual(next.volumes,copy.volumes);
  assert.equal(p.config.copies,undefined);
});

test('remove final event, restore empty part from history and insert at song boundaries',()=>{
  const p=demo(),s={bars:p.config.bars,events:[{...tone,track:0}]};
  const {next}=editNote(p,s,0,0,null);
  const store=new Map(),open=()=>createHistory(()=>({getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}));
  assert(open().save(next));
  const restored=open().load(),empty=compose(restored.config);
  assert.deepEqual(notes(empty,0),[]);
  for(const [beat,note,length] of [[-1,-1,0],[999,150,5]]){
    const out=editNote(restored,empty,0,null,{beat,note,length});
    const [e]=notes(compose(out.next.config),0);
    assert.equal(e.note,beat<0?0:127);
    assert.equal(e.beat,beat<0?0:s.bars*4-tick);
    assert(e.length>0&&e.length+e.beat<=s.bars*4);
  }
  assert.throws(()=>editNote(restored,empty,0,null,{...tone,length:NaN}));
});

test('drum lanes honor source instrument and sampled overrides',()=>{
  const p=withLayers(arcadeDemo(),3),s=compose(p.config);
  for(const track of [3,8]){
    const copy=duplicatePart(p,s,track,10);
    assert.deepEqual(lanes(copy,10),lanes(p,track));
    assert(notes(s,track).every(e=>lanes(copy,10).includes(e.note)));
    assert.throws(()=>editNote(copy,compose(copy.config),10,null,tone));
    copy.samples={10:{id:'test'}};
    assert.equal(lanes(copy,10).length,128);
  }
});

test('reloaded edit drives actual synth, stereo WAV and MIDI attacks',async()=>{
  const p=demo(),s={bars:p.config.bars,events:[]};
  const a=editNote(p,s,0,null,tone).next;
  const b=editNote(a,compose(a.config),0,0,{beat:1,note:67,length:.25}).next;
  const render=async project=>{
    const {config,title}=JSON.parse(JSON.stringify(project)),song=compose(config);
    const pcm=renderTrack(config,song.events,0,RATE,RATE*2);
    const blob=await makeWav([{length:pcm.length,copyFromChannel:(d,c,i)=>d.set(pcm.subarray(i,i+d.length))}],[1]);
    const midi=encodeMidi(config,song,levelsFor(project),title);
    return {wav:new Int16Array(await blob.arrayBuffer(),44),midi};
  };
  const x=await render(a),y=await render(b);
  assert(x.wav.subarray(0,10000).some(Boolean));
  assert(!y.wav.subarray(0,10000).some(Boolean));
  assert(y.wav.some(Boolean));
  assert(Buffer.from(y.midi).includes(Buffer.from([0x87,0x40,0x90,67,95,0x81,0x70,0x80,67])));
});
