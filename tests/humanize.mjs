import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,levelsFor} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {humanize} from '../dist/humanize.js';
import {encodeMidi} from '../dist/midi.js';
import {makeStemWav,RATE} from '../dist/audio.js';
import {renderTrack} from '../dist/synth.js';
import {projectBlob,readProject} from '../dist/project-file.js';

test('timing and dynamics are bounded, repeatable, survive reload and change MIDI and WAV',async()=>{
  const p=demo();p.config.bars=8;
  const s=compose(p.config),run=seed=>humanize(p,s,3,2,8,30,30,seed);
  const q=run(24),next=compose(q.config);
  assert.deepEqual(run(24),q);
  assert.notDeepEqual(run(25),q);
  assert.deepEqual(humanize(p,s,3,1,8,0,0,1),p);
  assert.deepEqual((await readProject(projectBlob(q))).project,q);
  const keep=e=>e.track!==3||e.beat<4;
  assert.deepEqual(next.events.filter(keep),s.events.filter(keep));
  const hits=score=>score.events.filter(e=>!keep(e));
  const old=hits(s),now=hits(next);
  assert.ok(now.some((e,i)=>old[i].beat!==e.beat));
  now.forEach((e,i)=>{
    assert.equal(old[i].note,e.note);
    assert.ok(e.velocity<=1&&e.velocity>=0&&e.beat+e.length<=32);
    assert.ok(Math.abs(old[i].beat-e.beat)<=.03*p.config.bpm/60);
    if(Number.isInteger(old[i].beat))assert.equal(e.beat,old[i].beat);
    if(i&&old[i].beat===old[i-1].beat)assert.equal(e.beat,now[i-1].beat);
  });
  const midi=(project,score)=>encodeMidi(project.config,score,levelsFor(project),project.title);
  assert.notDeepEqual(midi(p,s),midi(q,next));
  async function wav(project,score){
    const pcm=renderTrack(project.config,score.events,3,RATE,Math.round(score.duration*RATE));
    const blob=await makeStemWav({length:pcm.length,copyFromChannel:(dest,_,start)=>dest.set(pcm.subarray(start,start+dest.length))});
    return Buffer.from(await blob.arrayBuffer());
  }
  assert.ok(!(await wav(p,s)).equals(await wav(q,next)));
});
