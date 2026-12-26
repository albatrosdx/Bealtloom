import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,createProject} from '../dist/project.js';
import {settings} from '../dist/styles.js';
import {compose} from '../dist/compose.js';
import {changeChords} from '../dist/takes.js';
import {editNote} from '../dist/note-edit.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {validProject} from '../dist/history.js';

test('chord changes respect rolled voicings, fixed melody, manual edits and partial regeneration',()=>{
  const p=demo(),s=compose(p.config);
  assert.deepEqual(s.harmony[0],[9,'m7']);
  const q=changeChords(p,s,{0:[1,'m7']});
  const next=compose(q.config);
  const outside=e=>e.beat>=4||![1,2,4].includes(e.track);
  assert.deepEqual(next.events.filter(outside),s.events.filter(outside));
  const keys=next.events.filter(e=>e.track===1&&e.beat<.1);
  assert.deepEqual(keys.map(e=>e.note%12),[1,4,8,11]);
  assert.equal(new Set(keys.map(e=>e.beat)).size,4);
  assert.ok(regenerateBars(q,next,2,1,1).notes.every(e=>e.note%12===1));
  assert.deepEqual(changeChords(q,next,{}),p);
  const hand=editNote(p,s,2,null,{beat:6,note:34,length:.25}).next;
  const keep=changeChords(hand,compose(hand.config),{0:[1,'major']});
  assert.deepEqual(keep.config.copies,hand.config.copies);
  const replace=changeChords(hand,compose(hand.config),{0:[1,'major']},true);
  const edited=compose(replace.config).events;
  assert.ok(edited.some(e=>e.track===2&&e.beat===6&&e.note===34));
  assert.ok(edited.filter(e=>e.track===2&&e.beat<4).every(e=>e.note%12===1));
});

test('generated root follows actual modulation and invalid overrides are rejected',()=>{
  const p=createProject({...settings('gothic','boss'),bars:32});
  p.config.seed=124;p.config.moves.modulate=true;
  const s=compose(p.config),m=s.modulations[0];
  const flat=compose({...p.config,moves:{...p.config.moves,modulate:false}});
  for(let i=m.beat/4;i<s.bars;i++)assert.equal(s.harmony[i][0],(flat.harmony[i][0]+m.semitones)%12);
  for(const chords of [null,[],{32:[2,'m']},{0:[12,'m']},{0:[1,'constructor']},{0:[1,'major',true]}])
    assert.equal(validProject({...p,config:{...p.config,chords}}),false);
});
