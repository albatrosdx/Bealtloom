import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo,arcadeDemo,withLayers} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {editNote} from '../dist/note-edit.js';
import {regenerateBars} from '../dist/bar-regen.js';
import {timedAutomation} from '../dist/automation.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {createHistory,validProject} from '../dist/history.js';

const lane=enabled=>({enabled,points:[[0,30],[8,95]]});
function history(){
  const data=new Map();
  return createHistory(()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}));
}

test('manual notes and an empty slot survive bar proposals, recordings, automation, transfer and restore',async()=>{
  const p=withLayers(arcadeDemo(),3);
  p.config.bars=8;
  p.config.automation={0:lane(true),23:lane(false),reverb:lane(true)};
  p.samples={0:{id:'test',name:'pulse.wav',root:60,loop:true}};
  p.volumes[0]=63;p.muted[5]=true;
  p.fx={width:110,delay:20,reverb:10,sidechain:50,master:true,compress:false,eq:p.volumes.map(()=>[1,-2,0])};
  const single={bars:8,events:[{track:23,beat:0,note:62,length:.5,velocity:.7}]};
  const empty=editNote(p,single,23,0,null).next;
  const manual=editNote(empty,compose(empty.config),0,null,{beat:3.5,note:72,length:2}).next;
  const song=compose(manual.config),old=structuredClone(manual);
  const {next}=regenerateBars(manual,song,0,2,2);
  assert.deepEqual(manual,old);
  const keep=e=>e.track!==0||e.beat<4||e.beat>=8;
  const sample={rate:44100,data:Float32Array.of(.2,-.1,0,.1)};
  const {project,bank}=await readProject(projectBlob(next,new Map([['test',sample]])));
  assert.deepEqual(bank.get(project.samples[0].id),sample);
  const h=history();
  assert(h.restore(manual,project));
  assert(h.save(project));
  assert(h.restore(project,demo()));
  assert(h.restore(demo(),h.list().find(r=>r.project.samples?.[0].id==='r0').project));
  const loaded=h.load(),after=compose(loaded.config);
  assert.deepEqual(loaded,project);
  assert.deepEqual(loaded.config.automation,p.config.automation);
  assert.deepEqual(Object.keys(timedAutomation(loaded.config,after)),['0','reverb']);
  assert.deepEqual(loaded.fx,p.fx);
  assert.equal(loaded.config.copies[0].voice,0);
  assert.equal(loaded.config.copies[0].variation,p.config.variations[0]);
  assert.deepEqual(loaded.config.copies[23].rows,[]);
  assert.deepEqual(after.events.filter(keep),song.events.filter(keep));
  assert.notDeepEqual(after.events.filter(e=>!keep(e)),song.events.filter(e=>!keep(e)));
  assert.equal(after.events.some(e=>e.track===23),false);
});

test('invalid active and disabled point lists cannot replace a saved edit',async()=>{
  const p=demo(),h=history();
  p.config.automation={reverb:lane(false)};
  assert(h.save(p));
  for(const bad of [{...lane(true),extra:'unexpected'}, {...lane(false),points:[[0,101]]},
    {...lane(true),points:[[3,40],[3,70]]}]){
    const input=JSON.parse(await projectBlob(p).text());
    input.project.config.automation.reverb=bad;
    await assert.rejects(readProject(new Blob([JSON.stringify(input)])));
    assert.equal(validProject(input.project),false);
    assert.equal(h.restore(p,input.project),false);
    assert.deepEqual(h.load(),p);
  }
});

test('a rest in the generator does not carry a manual note into the replacement',()=>{
  const p=withLayers(arcadeDemo(),3);
  p.config.bars=8;
  const manual=editNote(p,compose(p.config),0,null,{beat:1.125,note:72,length:4}).next;
  const song=compose(manual.config);
  const {notes,next}=regenerateBars(manual,song,0,1,1);
  assert(notes.length);
  assert(!notes.some(e=>e.beat===1.125));
  assert(notes.every(e=>e.beat+e.length<=4));
  assert.deepEqual(compose(next.config).events.filter(e=>e.beat>=4),song.events.filter(e=>e.beat>=4));
});
