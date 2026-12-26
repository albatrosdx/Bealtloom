import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,arcadeDemo,withLayers} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {pieces,setKit} from '../dist/drum-kit.js';
import {duplicatePart,resetPartVoice} from '../dist/parts.js';
import {renderTrack} from '../dist/synth.js';
import {projectBlob,readProject} from '../dist/project-file.js';

for(const {config:c} of [demo(),arcadeDemo()]){
  test(c.genre+' retains kick and unrelated drum sounds for every replacement',()=>{
    c.kickTones={3:'deep'};
    const render=notes=>renderTrack(c,notes.map((note,j)=>({track:3,note,beat:j/4,velocity:.87,length:.125})),3,24000,24000);
    for(const n of pieces){
      const others=[36,...pieces.filter(k=>k!==n)];
      const original=render([n]),rest=render(others);
      const hits=[original];
      for(const tone of ['tight','room']){
        setKit(c,3,{[n]:tone});
        const pcm=render([n]);
        assert.ok(pcm.every(v=>Math.abs(v)<1)&&pcm.some(v=>Math.abs(v)>.04));
        for(const x of hits)assert.notDeepEqual(x,pcm);
        hits.push(pcm);
        assert.deepEqual(rest,render(others));
      }
      setKit(c,3);
      assert.deepEqual(original,render([n]));
    }
  });
}

test('24-part kits survive file round trip, invalid overrides rejected',async()=>{
  const p=withLayers(arcadeDemo(),3);
  setKit(p.config,3,{38:'tight'});
  const copy=duplicatePart(p,compose(p.config),3,23);
  const {project}=await readProject(projectBlob(copy));
  assert.deepEqual(project.config.drumKits[23],{38:'tight'});
  resetPartVoice(project.config,23);
  assert.ok(!project.config.drumKits[23]);
  for(const bad of [{3:{36:'tight'}},{2:{38:'room'}},{3:{39:'loud'}},null]){
    project.config.drumKits=bad;
    assert.throws(()=>projectBlob(project));
  }
});
