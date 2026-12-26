import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../dist/project.js';
import {capture,insertion,library} from '../dist/phrases.js';
import {compose} from '../dist/compose.js';
import {validProject} from '../dist/history.js';

test('cross-part placement keeps rests and dynamics, clipping the source only',()=>{
  const song={bars:8,events:[{track:0,beat:5,note:48,length:4,velocity:.43}]};
  const p=capture(song,0,2,2,'a');
  const project=demo(),target=compose(project.config);
  const {next}=insertion(project,target,1,target.bars,p,true);
  assert(validProject(next));
  assert.deepEqual(compose(next.config).events.filter(e=>e.track===1).at(-1),
    {track:1,beat:target.bars*4-3,note:48,length:3,velocity:.43});
  assert.throws(()=>insertion(project,target,1,target.bars+1,p,false));
});
test('phrase storage refuses corruption, concurrent edits, full disk and duplicate names',()=>{
  const p={name:'x',bars:1,rows:[[0,1,64,.4]]};
  let raw=null,full=false;
  const storage={getItem:()=>raw,setItem:(k,v)=>{if(full)throw Error();raw=v}};
  const a=library(storage),b=library(storage);
  a.write([p]);
  assert.throws(()=>b.write([]));assert.throws(()=>a.write([p,p]));
  full=true;assert.throws(()=>a.write([]));assert.deepEqual(library(storage).data,[p]);
  raw='[{}]';assert.throws(()=>library(storage));
});
