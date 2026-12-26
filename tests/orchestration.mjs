import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeArcade} from '../dist/arcade-score.js';

const styles=['artcore','happy','hitech'];
const moods=['bright','chill','dark','dream','intense','wistful'];
const lengths=[8,16,24,32,48,64,80,96];
const base={genre:'artcore',bpm:176,mood:'wistful',key:2,minor:true,complexity:8,
  bars:80,seed:712407,variations:Array(9).fill(0)};
const parts=[5,6,7,8];
const solo=(events,id)=>events.filter(e=>e.track===id);
const timing=events=>events.map(e=>[e.note,e.beat]);

test('layer settings preserve the five original parts and raise the note count',()=>{
  for(const genre of styles){
    const original=composeArcade({...base,genre});
    const rich=composeArcade({...base,genre,layers:1});
    const max=composeArcade({...base,genre,layers:2});
    assert.deepEqual(original,composeArcade({...base,genre,layers:0}));
    for(const song of [rich,max]){
      assert.deepEqual(song.events.filter(e=>e.track<5),original.events);
      assert.deepEqual(song.sections,original.sections);
      for(const id of parts)assert.ok(solo(song.events,id).some(e=>e.beat<4));
      const perBar=name=>{
        const s=song.sections.find(s=>s.name===name);
        return song.events.filter(e=>e.track>=5&&e.beat>=s.start*4&&e.beat<(s.start+s.bars)*4).length/s.bars;
      };
      assert.ok(perBar('Drop')>2*perBar('Break'));
      assert.ok(perBar('Final')>perBar('Verse'));
      assert.ok(solo(song.events,5).some(e=>e.length>2));
      assert.ok(solo(song.events,5).some(e=>e.articulation==='legato'));
      assert.ok(solo(song.events,7).some(e=>e.articulation==='spiccato'));
      assert.ok(solo(song.events,7).some(e=>e.articulation==='legato'));
    }
    assert.ok(rich.events.length>1.75*original.events.length);
    assert.ok(max.events.length>2.1*original.events.length);
    assert.ok(max.events.length>rich.events.length);
  }
});

test('each new part rerolls independently at both densities',()=>{
  for(const genre of styles)for(const bars of [8,80])for(const layers of [1,2]){
    const config={...base,genre,bars,layers};
    const first=composeArcade(config).events;
    assert.deepEqual(first,composeArcade({...config,bpm:240}).events);
    for(const id of parts){
      const variations=base.variations.map((_,i)=>i===id?6001:0);
      const next=composeArcade({...config,variations}).events;
      assert.notDeepEqual(timing(solo(first,id)),timing(solo(next,id)));
      assert.deepEqual(first.filter(e=>e.track!==id),next.filter(e=>e.track!==id));
    }
  }
});

test('new parts preserve scale, MIDI ticks, note releases and all authored stops',()=>{
  const drums=new Set([35,37,40,41,43,47,48,50,52,54,55,56,57,69,70,75,76]);
  for(const genre of styles)for(const bars of lengths)for(let key=0;key<12;key++){
    const config={...base,genre,bars,key,minor:key%2===0,layers:key%2+1,
      seed:1143+key+bars,complexity:1+key%10,mood:moods[key%6]};
    const scale=config.minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
    const {events}=composeArcade(config);
    const cuts=new Set(events.filter(e=>e.track===0&&e.cutAt).map(e=>e.cutAt));
    for(const id of parts){
      const releases=new Map(),markers=new Set();
      for(const {note,beat,length,velocity,cutAt} of solo(events,id)){
        assert.ok(Number.isInteger(note)&&note>=0&&note<=127);
        assert.ok(id===8?drums.has(note):scale.includes((note-key)%12));
        if(id===5)assert.ok(note>=65&&note<=88);
        assert.ok(velocity>0&&velocity<=1&&length>0);
        assert.ok(beat>=0&&beat+length<=bars*4);
        for(const v of [beat,length])assert.ok(Math.abs(960*v-Math.round(960*v))<1e-6);
        if(cutAt)markers.add(cutAt);
        for(const cut of cuts)assert.ok(beat+length<=cut+1e-9||beat>=cut+1);
        assert.ok((releases.get(note)??0)<=beat+1e-9);
        releases.set(note,beat+length);
      }
      assert.deepEqual(markers,cuts);
    }
  }
});
