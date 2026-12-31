import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../dist/compose.js';
import {planTempos} from '../dist/director.js';
import {settings,styles,moves,axes} from '../dist/styles.js';
import {secondsAt,playbackEvents} from '../dist/time.js';

const range=n=>Array.from({length:n},(_,i)=>i);
const boss={...settings('gothic','boss'),bars:80,seed:1234};
const track=(s,k)=>s.events.filter(e=>e.track===k);
const notes=(s,k)=>track(s,k).map(e=>[e.note,e.beat]);
const every=value=>Object.fromEntries(Object.keys(moves).map(k=>[k,value]));
const pc=(n,root)=>(n-root+120)%12;
const pitches=(minor)=>minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];

test('all genres have distinct grooves and complete, valid 24-voice orchestrations',()=>{
  const grooves=new Set();
  for(const genre of Object.keys(styles)){
    const c={...settings(genre),bars:80,seed:1234};
    const s=compose(c),layers=range(c.bars).map(()=>new Set()),last=new Map();
    const miniature=compose({...c,bars:8,seed:2});
    assert.equal(new Set(miniature.events.map(e=>e.track)).size,24);
    assert.equal(new Set(s.events.map(e=>e.track)).size,24);
    const {beat=Infinity,semitones=0}=s.modulations[0]??{};
    const scale=pitches(c.minor);
    for(const e of s.events){
      assert.ok(e.beat>=0&&e.length>0&&e.beat+e.length<=s.bars*4+1e-8);
      for(const v of [e.beat,e.length])assert.ok(Math.abs(v*960-Math.round(v*960))<1e-6);
      assert.ok(e.velocity>0&&e.velocity<=1);
      assert.ok(Number.isInteger(e.note)&&e.note>=0&&e.note<128);
      if(![3,8,17,23].includes(e.track))
        assert.ok(scale.includes(pc(e.note,c.key+(e.beat>=beat?semitones:0))));
      const id=e.track*128+e.note;
      assert.ok((last.get(id)??0)<=e.beat+.000001);
      last.set(id,e.beat+e.length);
      layers[Math.floor(e.beat/4)].add(e.track);
      for(const cut of s.stops)
        assert.ok(e.beat+e.length<=cut.beat+1e-8||e.beat>=cut.beat+cut.beats);
    }
    assert.ok(Math.min(...layers.map(l=>l.size))<=5);
    assert.ok(Math.max(...layers.map(l=>l.size))>=16);
    grooves.add(JSON.stringify([notes(s,3),notes(s,2)]));
  }
  assert.equal(grooves.size,Object.keys(styles).length);
});

test('quarter-note clock follows section entrances and exact PCM length at all lengths',()=>{
  for(const bars of [8,16,24,32,48,64,80,96]){
    const c={...boss,bars};
    const s=compose(c);
    assert.deepEqual(s.tempos,planTempos(c));
    assert.equal(s.tempos[0].bpm,c.bpm);
    if(bars>=16){
      assert.equal(s.tempos[1].beat,4*s.sections.find(x=>x.name==='Break').start);
      assert.equal(s.tempos.at(-1).beat,4*s.sections.find(x=>x.name==='Final').start);
    }
    assert.equal(s.tempos.at(-1).beat,s.modulations[0].beat);
    assert.equal(secondsAt(s,bars*4),s.duration);
    const rendered=playbackEvents(c,s);
    for(const [i,e] of rendered.entries()){
      const src=s.events[i];
      assert.ok(Math.abs((e.beat+e.length)*60/c.bpm-secondsAt(s,src.beat+src.length))<1e-8);
    }
  }
});

test('boss climax, thematic recall, tuplets, solos, and independent section switches',()=>{
  const s=compose(boss);
  assert.equal(Math.max(...range(80).map(b=>new Set(s.events.filter(e=>Math.floor(e.beat/4)===b).map(e=>e.track)).size)),24);
  assert.ok(s.solos.some(m=>m.track===16));
  assert.ok(s.stops.length>=2);
  assert.deepEqual(new Set(s.events.map(e=>e.tuplet).filter(Boolean)),new Set([3,5,7]));
  const motif=beat=>track(s,0).filter(e=>e.beat>=beat&&e.beat<beat+4).map(e=>e.beat-beat);
  assert.deepEqual(motif(0),motif(s.modulations[0].beat));
  const bare=compose({...boss,moves:every(false)});
  assert.equal(bare.tempos.length,1);
  assert.equal(bare.modulations.length+bare.solos.length+bare.stops.length,0);
  assert.ok(!bare.events.some(e=>e.tuplet||e.cutAt));
  assert.ok(bare.events.every(e=>Math.abs(8*e.beat-Math.round(8*e.beat))<1e-6));
  for(const key of Object.keys(moves)){
    const next=compose({...boss,moves:{...boss.moves,[key]:false}});
    if(key==='tempo')assert.notEqual(s.duration,next.duration);
    else assert.notDeepEqual(s.events,next.events);
  }
});

test('independent variation streams preserve all other parts and locked melody',()=>{
  const s=compose(boss);
  for(const k of range(24)){
    const changed=compose({...boss,variations:range(24).map(i=>+(i===k))});
    assert.notDeepEqual(notes(changed,k),notes(s,k));
    assert.deepEqual(changed.events.filter(e=>e.track!==k),s.events.filter(e=>e.track!==k));
  }
  const accompaniment=compose({...boss,variations:range(24)});
  assert.deepEqual(track(s,0),track(accompaniment,0));
  assert.notDeepEqual(track(s,2),track(accompaniment,2));
});

test('each personality axis changes performed music, and density changes event count',()=>{
  for(const key of Object.keys(axes)){
    const song=n=>compose({...boss,personality:{...boss.personality,[key]:n}});
    const low=song(1),high=song(10);
    assert.notDeepEqual(low.events,high.events,key);
    if(key==='density')assert.ok(high.events.length>low.events.length);
    if(key==='bass'||key==='hook'){
      const energy=s=>track(s,key==='bass'?2:0).reduce((v,e)=>v+e.velocity,0);
      assert.ok(energy(high)>energy(low));
    }
  }
  for(const layers of [0,1,2,3]){
    const c={...boss,layers,bars:24};
    const s=compose(c);
    assert.deepEqual(s,compose(c));
    assert.ok(s.events.every(e=>e.track<[5,9,9,24][layers]));
    assert.notDeepEqual(notes(s,0),notes(compose({...c,seed:718218}),0));
  }
});

