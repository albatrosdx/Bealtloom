import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,arcadeDemo,withLayers,createProject,preset,genres} from '../dist/project.js';
import {createHistory,sameTake,validProject} from '../dist/history.js';

const session='beatloom.v1.session',history='beatloom.v1.history';
function setup(){
  const data=new Map();
  const store={
    getItem:key=>data.get(key)??null,
    setItem(key,value){
      if(key===this.fail)throw new Error('Quota exceeded');
      data.set(key,value);
    }
  };
  const open=()=>createHistory(()=>store);
  return {data,store,open,h:open()};
}

test('legacy five-track projects and all current presets round trip without changing library data',()=>{
  const {data,open,h}=setup();
  data.set('beatloom.v1.library','untouched');
  for(const p of [demo(),withLayers(arcadeDemo(),3),...Object.keys(genres).map(g=>createProject(preset(g)))]){
    assert.ok(h.save(p),p.config.genre);
    assert.deepEqual(open().load(),p);
  }
  assert.equal(data.get('beatloom.v1.library'),'untouched');
});

test('continuous edits save immediately and checkpoints survive multiple restores',()=>{
  const {open,h}=setup(),p=demo();
  h.save(p);
  for(let i=0;i<50;i++){p.volumes[0]=i;h.save(p,true)}
  assert.deepEqual(open().load(),p);
  assert.equal(h.list().length,1);
  h.save(p);h.save(p);
  p.title='new';h.save(p);
  const rows=open().list();
  assert.equal(rows.length,3);
  assert.ok(rows.every(e=>sameTake(e.project,p)));
  assert.ok(h.restore(p,rows[2].project));
  assert.deepEqual(open().load(),demo());
  assert.ok(open().restore(demo(),rows[1].project));
  assert.equal(open().load().volumes[0],49);
  assert.ok(open().list().some(e=>e.project.title==='new'));
});

test('same title across takes stays separate and count and storage bounds hold',()=>{
  const {data,h}=setup(),p=demo();
  for(let i=0;i<25;i++){p.volumes[0]=i;h.save(p)}
  assert.equal(h.list().length,15);
  for(let i=0;i<70;i++){p.config.seed++;h.save(p)}
  assert.equal(h.list().length,60);
  assert.equal(h.list().filter(e=>sameTake(e.project,p)).length,1);
  for(let i=0;i<8;i++){p.extra='x'.repeat(60000);p.config.seed++;h.save(p)}
  assert.ok(data.get(history).length<=256*1024);
  assert.deepEqual(h.list()[0].project,p);
});

test('quota errors leave the current session and prior checkpoints intact',()=>{
  const {data,store,h,open}=setup(),p=demo();
  h.save(p);
  const original=data.get(history);
  p.title='in progress';
  h.save(p,true);
  store.fail=history;
  assert.equal(h.restore(p,demo()),false);
  assert.ok(h.message);
  assert.equal(data.get(history),original);
  assert.deepEqual(open().load(),p);
  store.fail=session;
  assert.equal(h.restore(p,demo()),false);
  assert.deepEqual(open().load(),p);
  assert.equal(h.list()[0].project.title,p.title);
  assert.ok(createHistory(()=>{throw new Error()}).save(p)===false);
});

test('malformed records are isolated, backed up and never applied',()=>{
  const {data,h}=setup(),p=demo();
  data.set(session,'{');
  const broken={...p,config:{...p.config,bars:1e9}};
  const raw=JSON.stringify([{time:1,project:p},null,{time:2,project:broken}]);
  data.set(history,raw);
  assert.equal(h.load(),null);
  assert.equal(h.list().length,1);
  assert.ok(h.message);
  assert.ok(h.save(p));
  assert.equal(data.get(session+'.unreadable'),'{');
  assert.equal(data.get(history+'.unreadable'),raw);
  assert.equal(h.restore(p,broken),false);
  assert.deepEqual(h.load(),p);
  assert.equal(validProject({...p,fx:{eq:[null]}}),false);
});
