import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {stepEdit} from '../dist/steps.js';
import {editNote} from '../dist/note-edit.js';
import {projectBlob,readProject} from '../dist/project-file.js';

test('grid and piano roll share notes, copy preserves unrelated and swung events',async()=>{
  const hit=(note,beat)=>({track:3,note,beat,length:.125,velocity:.7});
  const song={events:[hit(39,0),hit(39,4.001),hit(45,4),hit(99,4),hit(36,6)],bars:16};
  const p=demo();
  let next=stepEdit(p,song,3,2,{source:1});
  const read=()=>compose(next.config).events.filter(e=>e.track===3);
  assert.deepEqual(read(),[hit(39,0),hit(45,4),hit(99,4),hit(39,4),hit(39,4.001)]);
  const edit={note:39,step:0,velocity:.35};
  next=stepEdit(next,compose(next.config),3,2,{...edit,paint:true});
  assert.equal(read()[3].velocity,.35);
  next=editNote(next,compose(next.config),3,3,hit(39,4.5)).next;
  next=stepEdit(next,compose(next.config),3,2,{...edit,step:2});
  assert.equal(read().length,4);
  next=stepEdit(next,compose(next.config),3,2,edit);
  assert.deepEqual((await readProject(projectBlob(next))).project,next);
  assert.throws(()=>stepEdit(next,song,1,2,edit));
  assert.throws(()=>stepEdit(next,song,3,17,edit));
  assert.equal(p.config.copies,undefined);
});
