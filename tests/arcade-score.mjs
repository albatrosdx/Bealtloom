import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeArcade} from '../dist/arcade-score.js';

const genres = ['artcore','happy','hitech'];
const moods = ['bright','dark','chill','dream','wistful','intense'];
const lengths = [8,16,24,32,48,64,80,96];
const tracks = [0,1,2,3,4];
const preset = {key:2, minor:true, seed:339129, bars:80, bpm:176, mood:'wistful', complexity:8, variations:[0,0,0,0,0]};
const phrase = (song, part) => song.events.filter(e=>e.track===part).map(e=>[e.beat,e.note]);

test('arcade styles preserve pitch, clock, bounds and monophonic note releases',()=>{
  for(const genre of genres)for(const bars of lengths)for(let k=0; k<24; ++k){
    const minor=k<12, key=k%12;
    const config = {...preset,genre,bars,minor,key,seed:10097+k+bars,bpm:k%2?60:240,
      mood:moods[k%6],complexity:k%10+1};
    const song = composeArcade(config);
    const scale = minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
    const until = new Map(), parts = new Set();
    assert.equal(song.duration, bars*240/config.bpm);
    let bar=0;
    for (const section of song.sections) {
      assert.equal(section.start,bar);
      bar+=section.bars;
    }
    assert.equal(bar,bars);
    assert.equal(song.events[0].beat,0);
    let last = 0;
    for (const {beat,length,track,note,velocity} of song.events) {
      assert.ok(beat>=last && length>0 && beat+length<=bars*4+1e-8);
      assert.ok(Math.abs(beat*960-Math.round(beat*960))<1e-7);
      assert.ok(Number.isInteger(note) && note>=0 && note<128 && velocity>0 && velocity<=1);
      assert.ok(track===3?[36,38,39,42,45,46,49,51].includes(note):scale.includes((note-key)%12));
      const id=128*track+note;
      assert.ok(!until.has(id)||until.get(id)<=beat+1e-8);
      until.set(id,beat+length);
      parts.add(track);
      last=beat;
    }
    assert.deepEqual(parts, new Set(tracks));
    const fin = song.events.filter(e=>e.beat>=4*(bars-1));
    assert.equal(fin.find(e=>e.track===0).note%12,key);
    assert.equal(fin.find(e=>e.track===2).note%12,key);
  }
});

test('arcade motifs are repeatable; regenerating any one part leaves the other four untouched',()=>{
  for(const genre of genres)for(const bars of [8,80]){
    const cfg={...preset,genre,bars};
    const first=composeArcade(cfg);
    assert.deepEqual(first,composeArcade(cfg));
    assert.deepEqual(first.events,composeArcade({...cfg,bpm:214}).events);
    for(const id of tracks) {
      const next=composeArcade({...cfg,variations:tracks.map(i=>i===id?6001:0)});
      assert.notDeepEqual(phrase(first,id),phrase(next,id));
      assert.deepEqual(first.events.filter(e=>e.track!==id),next.events.filter(e=>e.track!==id));
    }
  }
});

test('snare rolls, full-beat rests, and strong section impacts occur at all lengths',()=>{
  for(const genre of genres)for(const bars of lengths){
    const song=composeArcade({...preset,bars,genre});
    const drops=song.sections.filter(s=>['Drop','Final'].includes(s.name));
    assert.ok(drops.length>0);
    if(bars>=16)assert.ok(drops.some(s=>s.name==='Final'));
    for(const next of [...drops,{start:bars-1,name:'End'}]){
      const beat=4*next.start;
      const before=song.events.filter(e=>e.beat>=beat-4&&e.beat<beat);
      assert.ok(before.filter(e=>e.track===3&&e.note===38).length>=12);
      assert.ok(before.every(e=>e.cutAt===beat-1&&e.beat+e.length<=beat-1+1e-8));
      const downbeat=song.events.filter(e=>e.beat===beat);
      assert.ok(downbeat.some(e=>e.track===3&&e.note===36));
      assert.ok(downbeat.some(e=>e.track===0));
      if(next.name!=='End')assert.ok(downbeat.some(e=>e.track===3&&e.note===49&&e.riser>1));
    }
  }
});

test('distinct breakbeats, straight kicks, triplets and hook reprise',()=>{
  for(const genre of genres){
    const cfg={...preset,genre};
    const song=composeArcade(cfg);
    const slice=(name,n)=> {
      const beat=4*song.sections.find(s=>s.name===name).start;
      return song.events.filter(e=>e.beat>=beat&&e.beat<beat+n*4)
        .map(e=>({...e,beat:Math.round((e.beat-beat)*960)}));
    };
    const a=slice('Drop',4),b=slice('Final',4);
    const hook=events=>events.filter(e=>e.track===0).map(e=>[e.note,e.beat]);
    assert.deepEqual(hook(a),hook(b));
    assert.ok(a.length>slice('Break',4).length*1.5);
    const kicks=a.filter(e=>e.track===3&&e.note===36).map(e=>e.beat/960);
    if(genre==='artcore')assert.ok(kicks.some(v=>!Number.isInteger(v)));
    if(genre==='happy')assert.deepEqual(kicks,Array.from({length:16},(_,i)=>i));
    if(genre==='hitech')assert.ok(a.some(e=>e.track===0&&e.beat%240!==0));
    const density=complexity=>composeArcade({...cfg,complexity}).events.length;
    assert.ok(density(10)>density(1));
    const byMood=moods.map(mood=>JSON.stringify(composeArcade({...cfg,mood}).events.filter(e=>e.track===0)));
    assert.equal(new Set(byMood).size,moods.length);
  }
});
