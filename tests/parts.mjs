import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,withLayers,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {renderTrack} from '../dist/synth.js';
import {duplicatePart,editParts} from '../dist/parts.js';

const full=()=>withLayers(arcadeDemo(),3);
const notes=(song,i)=>song.events.filter(e=>e.track===i).map(({track,...e})=>e);

test('24 slots: take, EQ, sample and mix survive independent edits and storage',()=>{
  const p=full(),song=compose(p.config);
  p.samples={0:{id:'tone',root:60,loop:true},23:{id:'old'}};
  p.fx={eq:p.volumes.map(()=>[1,2,3])};
  p.muted[0]=true;
  const copy=duplicatePart(p,song,0,23);
  assert.equal(p.samples[23].id,'old');
  assert.equal(copy.volumes.length,24);
  assert.equal(copy.volumes[23],p.volumes[0]);
  assert.equal(copy.muted[23],true);
  copy.samples[0].root=72;
  copy.fx.eq[0][1]=0;
  copy.config.variations[0]++;
  const restored=JSON.parse(JSON.stringify(copy)),next=compose(restored.config);
  assert.deepEqual(restored.samples[23],p.samples[0]);
  assert.deepEqual(restored.fx.eq[23],p.fx.eq[0]);
  assert.deepEqual(notes(next,23),notes(song,0));
  assert.notDeepEqual(notes(next,0),notes(song,0));
  assert.deepEqual(notes(next,7),notes(song,7));
  const small=withLayers(copy,0);
  assert.equal(notes(compose(small.config),23).length,0);
  assert.deepEqual(notes(compose(withLayers(small,3).config),23),notes(song,0));
  for(const target of [-1,0,24])assert.throws(()=>duplicatePart(p,song,0,target),RangeError);
  assert.throws(()=>duplicatePart(small,song,0,5),RangeError);
});

test('a copied single tone uses the source synthesizer even after copying again',()=>{
  const p=full(),song={events:[{track:0,beat:0,note:60,length:1,velocity:.7}]};
  const a=duplicatePart(p,song,0,23);
  const b=duplicatePart(a,{events:[{...song.events[0],track:23}]},23,8);
  b.config.variations[0]++;
  const tone=renderTrack(p.config,song.events,0,22050,11025);
  assert(tone.some(Boolean));
  assert.deepEqual(renderTrack(b.config,[{...song.events[0],track:8}],8,22050,11025),tone);
});

test('bulk edits preserve unselected settings and volume-only edits preserve solo',()=>{
  const p=full();
  p.solo=2;p.muted[1]=true;p.muted[5]=true;
  const a=editParts(p,[1,23],{volume:0});
  assert.equal(a.solo,2);
  assert.deepEqual(a.muted,p.muted);
  const b=editParts(a,[1,23],{muted:false});
  assert.equal(b.solo,-1);
  assert.equal(levelsFor(b)[1],.8);
  assert.equal(levelsFor(b)[23],.8);
  assert.equal(levelsFor(b)[5],0);
  const c=editParts(b,[1,23],{volume:25,muted:true});
  const expected=structuredClone(p);
  expected.solo=-1;
  for(const i of [1,23]){expected.volumes[i]=25;expected.muted[i]=true}
  assert.deepEqual(c,expected);
  assert.throws(()=>editParts(p,[0,24],{volume:70}),RangeError);
});
