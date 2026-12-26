import test from 'node:test';
import assert from 'node:assert/strict';
import {readMidi} from '../dist/midi-import.js';
import {encodeMidi} from '../dist/midi.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {compose} from '../dist/compose.js';
import {levelsFor,arcadeDemo,withLayers} from '../dist/project.js';

const smf=(body)=>new File([Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,body.length+4,...body,0,255,47,0])],'test.mid');
test('SMF0 running status, special data and Ch10',async()=>{
  const r=await readMidi(smf([0,240,2,1,247,0,255,88,4,3,2,24,8,48,144,60,88,96,60,0,0,153,36,127,48,36,0]));
  assert.match(r.midi,/SysEx/);assert.match(r.midi,/拍子/);
  assert.deepEqual(r.project.config.copies[0].rows,[[.5,1,60,88/127]]);
  assert.equal(compose(r.project.config).events[1].track,3);
});
test('SMF1 exports roundtrip to a portable editable take',async()=>{
  const p=withLayers(arcadeDemo(),3);p.config.bars=8;
  const song=compose(p.config);
  const r=await readMidi(new File([encodeMidi(p.config,song,levelsFor(p),p.title)],'song.midi'));
  assert.equal((await readProject(projectBlob(r.project))).notes,r.notes);
  assert.equal(compose(r.project.config).events.length,r.notes);
});
test('reject malformed, excess and hanging notes',async()=>{
  for(const input of [smf([0,144,60,88]),smf([0,144,60,255]),smf([0x83,0x80,0,144,60,88]),{size:5000000},
    smf(Array.from({length:25},(_,i)=>[0,255,33,1,i,0,144,60,80]).flat())])await assert.rejects(readMidi(input));
});
test('report variable tempo and reject validly framed excess before opening',async()=>{
  const tempo=[0,255,81,3,7,161,32];
  const r=await readMidi(smf([...tempo,0,144,60,80,24,255,81,3,6,0,0,24,128,60,0]));
  assert.equal(r.project.config.bpm,120);
  assert.match(r.midi,/途中のテンポ変更/);
  const ports=Array.from({length:25},(_,i)=>[0,255,33,1,i,0,144,60,80]).flat();
  await assert.rejects(readMidi(smf(ports)),/24パート/);
  await assert.rejects(readMidi(smf([0x83,0x80,0,144,60,88])),/96小節/);
});
