import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,withLayers} from '../dist/project.js';
import {settings} from '../dist/styles.js';
import {compose} from '../dist/compose.js';
import {reorder} from '../dist/sections.js';
import {editNote} from '../dist/note-edit.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {validProject} from '../dist/history.js';
import {secondsAt} from '../dist/time.js';
import {loopRange} from '../dist/loop.js';

test('move finale to start with tempo, harmony, inactive take, clipped sustain and automation',async()=>{
  let p=createProject({...settings('hybrid','boss'),bars:32});
  p.config.seed=89;p.config.moves.tempo=true;p.config.moves.modulate=true;
  const order=[6,0,1,2,3,4,5];
  const last=compose(p.config).sections[6],b=last.start*4;
  p.config.chords={[last.start]:[11,'sus4']};
  const lane={enabled:true,points:[[0,50],[b,3],[b+1,90],[128,80]]};
  p.config.automation={reverb:lane,23:structuredClone(lane)};
  p=editNote(p,compose(p.config),23,null,{beat:b-1,note:61,length:5}).next;
  p=withLayers(p,0);
  const s=compose(p.config),q=reorder(p,s,order),m=compose(q.config);
  assert.equal(m.sections[0].name,last.name);
  assert.equal(m.modulations[0].beat,0);
  assert.deepEqual(m.modulations[1],{beat:4*last.bars,semitones:0});
  assert.deepEqual(m.harmony[0],s.harmony[last.start]);
  assert.deepEqual(q.config.chords[0],[11,'sus4']);
  assert.ok(Math.abs(m.duration-s.duration)<1e-8);
  assert.ok(Math.abs(loopRange(m,1,last.bars).end-(secondsAt(s,b+4*last.bars)-secondsAt(s,b)))<1e-8);
  for(const key of ['reverb','23'])assert.deepEqual(q.config.automation[key].points.slice(0,2),[[0,3],[1,90]]);
  const full=withLayers(q,3);
  assert.ok(compose(full.config).events.some(e=>e.track===23&&e.beat===b-1+last.bars*4&&e.note===61&&e.length===1));
  assert.deepEqual((await readProject(projectBlob(q))).project,q);
  assert.deepEqual(reorder(q,m,[1,2,3,4,5,6,0]).config.chords,p.config.chords);
  for(const sectionOrder of [[0,0],[],[0,1,2,3,4,5,7],null])
    assert.equal(validProject({...p,config:{...p.config,sectionOrder}}),false);
});
