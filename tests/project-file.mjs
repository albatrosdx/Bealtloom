import test from 'node:test';
import assert from 'node:assert/strict';
import {readProject,projectBlob} from '../dist/project-file.js';
import {demo,createProject,withLayers,scoreData,levelsFor} from '../dist/project.js';
import {settings} from '../dist/styles.js';
import {duplicatePart} from '../dist/parts.js';
import {compose} from '../dist/compose.js';
import {createHistory} from '../dist/history.js';

const file=value=>new Blob([JSON.stringify(value)]);
const copy=p=>duplicatePart(p,compose(p.config),0,1);

test('raw autosave and versioned project reproduce generated and edited notes across arrangements',async()=>{
  const full=createProject({...settings('metal'),bars:8});
  full.config.seed=431;
  full.config.variations[0]=70;
  full.fx={width:123,master:true,compress:false,reverb:42,delay:4,sidechain:5,
    eq:full.volumes.map(()=>[1,2,-4])};
  const first=copy(full);
  const edited=duplicatePart(first,compose(first.config),0,23);
  edited.config.copies[1].rows[0][edited.config.copies[1].keys.indexOf('note')]=66;
  edited.muted[1]=true;
  edited.solo=2;
  for(const p of [demo(),copy(demo()),edited,withLayers(edited,1),withLayers(edited,0)]){
    const raw=await readProject(file(p));
    assert.equal(raw.legacy,true);
    const saved=await readProject(projectBlob(raw.project));
    // Optional columns in a take use JSON null for absent cells.
    assert.deepEqual(saved.project,JSON.parse(JSON.stringify(p)));
    assert.equal(saved.legacy,false);
    assert.deepEqual(compose(saved.project.config),compose(p.config));
  }
});

test('only selected recordings referenced by this project travel, once, without local identifiers',async()=>{
  const p=demo(),s={id:'private-id',name:'test.wav',root:61,loop:true};
  p.samples={0:s,1:{...s,loop:false},2:{...s,id:'omitted'}};
  const signal={rate:44100,data:Float32Array.of(.3,-.1,0,.9)};
  const blob=projectBlob(p,new Map([[s.id,signal],['other-song',signal]]));
  assert.doesNotMatch(await blob.text(),/private-id|omitted|other-song/);
  const {project,bank,missing}=await readProject(blob);
  assert.equal(bank.size,1);
  assert.deepEqual(bank.get(project.samples[0].id),signal);
  assert.equal(project.samples[1].loop,false);
  assert.equal(project.samples[2],undefined);
  assert.equal(missing.length,1);
  assert.equal((await readProject(file(p))).missing.length,3);
  assert.equal((await readProject(projectBlob(p))).bank.size,0);
  assert.equal(p.samples[0].id,'private-id');
  for(const value of ['???','AAAA',btoa('\x00\x00\x80\x7f'.repeat(2))]){
    const input=JSON.parse(await blob.text());
    input.recordings.r0=value;
    await assert.rejects(readProject(file(input)));
  }
});

test('reject foreign, oversized, unsupported, malformed and unsafe projects before editing',async()=>{
  const p=copy(demo()),data=JSON.parse(await projectBlob(p).text());
  for(const edit of [
    x=>x.version++,x=>x.history=[],x=>x.project.config.seed=.3,
    x=>x.project.config.bpm=0,x=>x.project.volumes[0]=101,
    x=>x.project.config.copies[1].rows[0][1]=1e12,
    x=>x.project.config.copies[1].keys[0]='__proto__',
    x=>x.project.config.copies[1].rows[0][3]=-1,
    x=>x.project.config.copies[1].voice=20,x=>x.project.config.pro=true,
    x=>x.recordings.unused='bad',x=>x.project.samples={'00':{}}
  ]){
    const bad=structuredClone(data);edit(bad);
    await assert.rejects(readProject(file(bad)));
  }
  await assert.rejects(readProject(file(scoreData(p,compose(p.config),levelsFor(p)))),/譜面/);
  await assert.rejects(readProject({size:73*1024*1024}),/72 MB/);
  await assert.rejects(readProject(new Blob(['['.repeat(50000)+']'.repeat(50000)])),/階層/);
  for(const raw of ['{"__proto__":{}}','{','null','{"x":1e500}',new Uint8Array([255])])
    await assert.rejects(readProject(new Blob([raw])));
});

test('failed session write keeps previous edit and library readable',async()=>{
  const p=demo(),next=(await readProject(projectBlob(copy(p)))).project;
  const rows=new Map([['beatloom.v1.library','unchanged']]);
  let fail=false;
  const h=createHistory(()=>({getItem:k=>rows.get(k)??null,setItem(k,v){
    if(fail&&k.endsWith('.session'))throw Error('quota');
    rows.set(k,v);
  }}));
  assert.ok(h.save(p));
  fail=true;
  assert.equal(h.restore(p,next),false);
  assert.deepEqual(h.load(),p);
  assert.equal(rows.get('beatloom.v1.library'),'unchanged');
  fail=false;
  assert.ok(h.restore(p,next));
  assert.deepEqual(h.load(),next);
  assert.deepEqual(h.list()[0].project,p);
});
