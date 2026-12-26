import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo,arcadeDemo,withLayers,levelsFor,scoreData} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {duplicatePart} from '../dist/parts.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {validProject,createHistory} from '../dist/history.js';
import {encodeMidi} from '../dist/midi.js';
import {renderTrack} from '../dist/synth.js';
import {makeWav,RATE} from '../dist/audio.js';

const pattern=events=>events.map(e=>[e.beat,e.note]);
test('range proposals retain every other event and project setting across reload',()=>{
  const full=withLayers(arcadeDemo(),3);
  full.config.bars=8;
  const p=duplicatePart(full,compose(full.config),0,23);
  p.config.copies[23].rows[0][p.config.copies[23].keys.indexOf('length')]=6;
  const original=structuredClone(p),song=compose(p.config);
  for(const track of p.volumes.keys()){
    for(const [first,last] of [[1,1],[2,5],[8,8]]){
      const inside=e=>e.track===track&&e.beat>=(first-1)*4&&e.beat<last*4;
      const a=regenerateBars(p,song,track,first,last);
      const b=regenerateBars(p,song,track,first,last,2,a.notes);
      assert.notDeepEqual(pattern(a.notes),pattern(song.events.filter(inside)));
      assert.notDeepEqual(pattern(a.notes),pattern(b.notes));
      assert.ok(a.notes.every(e=>inside(e)&&e.beat+e.length<=last*4));
      assert.ok(validProject(a.next)&&validProject(b.next));
      const update=structuredClone(p);
      update.config.copies[track]=a.next.config.copies[track];
      assert.deepEqual(a.next,update);
      if(track===23)assert.equal(update.config.copies[track].voice,0);
      const data=new Map(),open=()=>createHistory(()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}));
      assert.ok(open().save(a.next));
      const result=compose(open().load().config);
      assert.deepEqual(result.events.filter(inside),a.notes);
      assert.deepEqual({...result,events:result.events.filter(e=>!inside(e))},
        {...song,events:song.events.filter(e=>!inside(e))});
      assert.deepEqual(p,original);
    }
  }
});

test('partial take reaches playback PCM, WAV, score JSON and MIDI',async()=>{
  const p=demo();
  p.config.bars=8;
  const song=compose(p.config),levels=levelsFor(p);
  const {next}=regenerateBars(p,song,0,1,1);
  const edited=compose(next.config);
  assert.notDeepEqual(scoreData(next,edited,levels).events,scoreData(p,song,levels).events);
  assert.notDeepEqual(encodeMidi(next.config,edited,levels,p.title),encodeMidi(p.config,song,levels,p.title));
  async function audio(project,score){
    const samples=renderTrack(project.config,score.events,0,RATE,Math.round(score.duration*RATE));
    const stem={length:samples.length,copyFromChannel:(dest,channel,start)=>dest.set(samples.subarray(start,start+dest.length))};
    const wav=await makeWav([stem],[1]);
    return {samples,bytes:new Uint8Array(await wav.arrayBuffer())};
  }
  const a=await audio(p,song),b=await audio(next,edited);
  assert.ok(a.samples.some((v,i)=>v!==b.samples[i]));
  assert.ok(a.bytes.some((v,i)=>v!==b.bytes[i]));
  assert.throws(()=>regenerateBars(p,song,0,0,1),RangeError);
  assert.throws(()=>regenerateBars(p,song,5,1,1),RangeError);
});

test('a copy remains editable after the source layer is hidden',()=>{
  const full=withLayers(arcadeDemo(),3);
  full.config.bars=8;
  const p=withLayers(duplicatePart(full,compose(full.config),10,2),0);
  const song=compose(p.config);
  const {next,notes}=regenerateBars(p,song,2,1,8);
  assert.ok(validProject(next));
  assert.equal(next.config.copies[2].voice,10);
  assert.equal(next.config.layers,0);
  assert.ok(notes.length);
  assert.deepEqual(compose(next.config).events.filter(e=>e.track===2),notes);
});
