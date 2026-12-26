import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../dist/project.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {selectZone,validSample,activeBank} from '../dist/zones.js';
import {renderSample} from '../dist/sampler.js';

const a={id:'a',name:'soft',root:60,low:48,high:60,soft:1,loud:64,loop:false};
const b={...a,id:'b',soft:64,loud:127};
const zones=[a,b];
const bank=new Map(zones.map(({id},i)=>[id,{rate:44100,data:Float32Array.from({length:4410},(_,k)=>Math.sin(k*(1+i)*.05))}]));
test('inclusive zones, gaps, priority, PCM, velocity, gate and migration',async()=>{
  const p=demo();p.samples={0:{zones}};
  const event={note:60,velocity:64/127,length:.02,beat:0,track:0};
  assert.equal(selectZone(zones,event),a);
  assert.equal(selectZone(zones,{...event,note:61}),undefined);
  assert.equal(selectZone(zones,{...event,note:48,velocity:1}),b);
  assert(!validSample({zones:[{...a,low:61}]}));
  const render=(v,s=activeBank(p,bank)[0])=>renderSample({bpm:60},[{...event,velocity:v}],0,44100,6000,s);
  assert.deepEqual(render(.9),render(.9,{...b,...bank.get('b')}));
  assert.notDeepEqual(render(.9),render(.9,{...a,...bank.get('a')}));
  assert(render(.5)[200]===2*render(.25)[200]);
  assert(render(.9).slice(4200).every(x=>!x));
  assert(render(.9,activeBank(p,new Map())[0]).every(x=>!x));
  const result=await readProject(projectBlob(p,new Map([['b',bank.get('b')]])));
  assert.equal(result.missing.length,1);
  assert.equal(result.project.samples[0].zones.length,1);
  assert.deepEqual(render(.9),render(.9,activeBank(result.project,result.bank)[0]));
});
test('a completely omitted bank falls back to synthesis, invalid ranges never migrate',async()=>{
  const p=demo();p.samples={0:{zones}};
  const r=await readProject(projectBlob(p));
  assert.equal(r.missing.length,2);
  assert.deepEqual(r.project.samples,{});
  for(const patch of [{low:-1},{soft:0},{root:128},{loud:128},{unknown:true}]){
    p.samples[0].zones=[{...a,...patch}];
    assert.throws(()=>projectBlob(p));
  }
});
