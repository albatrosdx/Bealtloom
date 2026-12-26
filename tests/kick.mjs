import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,arcadeDemo} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {renderTrack} from '../dist/synth.js';
import {kickNames,setKick} from '../dist/kick.js';
import {duplicatePart} from '../dist/parts.js';
import {validProject,createHistory} from '../dist/history.js';
import {projectBlob,readProject} from '../dist/project-file.js';
import {lanes,editNote} from '../dist/note-edit.js';

const rate=24000;
const hit=(beat,note=36,velocity=.8)=>({track:3,note,beat,length:.125,velocity});
const render=(c,events,track=3)=>renderTrack(c,events,track,rate,rate*3);
const power=a=>a.reduce((sum,x)=>sum+x*x,0)/a.length;

for(const p of [demo(),arcadeDemo()]){
  test(p.config.genre+' swaps only kick, retains timing, velocity and seeded kit samples',()=>{
    const c={...p.config,bpm:120},s=compose(c);
    const kit=[hit(0),hit(3,38),hit(4,42),hit(5,46)];
    const original=render(c,kit);
    const variants=[];
    for(const tone of Object.keys(kickNames)){
      setKick(c,3,tone);
      const changed=render(c,kit);
      assert.deepEqual(compose(c),s);
      assert.notDeepEqual(changed,original);
      for(const other of variants)assert.notDeepEqual(changed,other);
      variants.push(changed);
      // Let the common kit filter and room decay before comparing.
      for(let i=rate*1.5;i<changed.length;i++)assert.ok(Math.abs(changed[i]-original[i])<1e-6);
      const a=render(c,[hit(.5,36,.3)]),b=render(c,[hit(.5,36,.6)]);
      assert.ok(!a.slice(0,rate/4).some(Boolean)&&a[rate/4+1]!==0);
      assert.ok(Math.abs(power(b)/power(a)-4)<.01);
      const rapid=render(c,Array.from({length:180},(_,i)=>hit(Math.floor(i/3)*.08,36,1)));
      assert.ok(rapid.every(x=>Math.abs(x)<.9));
      assert.ok(Math.abs(rapid.reduce((a,x)=>a+x,0)/rapid.length)<.002);
    }
    assert.ok(power(variants[1].slice(rate*.22,rate*.34))>power(variants[0].slice(rate*.22,rate*.34))*20);
    setKick(c,3);
    assert.deepEqual(render(c,kit),original);
  });
}

test('only drum voices take kick settings, including drum copies, edits, history and files',async()=>{
  const p=demo(),c=p.config;
  for(const kickTones of [{3:'bad'},{3:'toString'},{1:'punch'},[]])
    assert.ok(!validProject({...p,config:{...c,kickTones}}));
  setKick(c,3,'deep');
  const {next}=editNote(p,compose(c),3,null,hit(.125));
  const copy=duplicatePart(next,compose(next.config),3,0);
  assert.ok(lanes(copy,0).includes(36));
  const db=new Map(),history=createHistory(()=>({setItem:(k,v)=>db.set(k,v),getItem:k=>db.get(k)}));
  assert.ok(history.save(copy));
  const {project}=await readProject(projectBlob(history.load()));
  const config=project.config,events=compose(config).events;
  assert.deepEqual(config.kickTones,{0:'deep',3:'deep'});
  assert.deepEqual(render(config,events),render(config,events,0));
  assert.deepEqual(duplicatePart(project,compose(config),1,3).config.kickTones,{0:'deep'});
});
