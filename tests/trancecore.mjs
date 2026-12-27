import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject,withLayers,arcadeLengths} from '../dist/project.js';
import {settings} from '../dist/styles.js';
import {compose} from '../dist/compose.js';
import {validProject} from '../dist/history.js';

const make=(bars,seed,layers=3)=>{
  const p=createProject({...settings('trancecore'),bars,layers});
  p.config.seed=seed;
  return p;
};
test('the refrain keeps four steady kicks, one tempo and a layered two-octave chord wall',()=>{
  for(const bars of arcadeLengths)for(const seed of [3,712407,99991]){
    const p=make(bars,seed),s=compose(p.config);
    assert.ok(validProject(p));
    assert.equal(s.tempos.length,1);
    for(const {start,bars:count} of s.sections.filter(x=>x.name==='Drop'||x.name==='Final')){
      for(let bar=start;bar<start+count&&bar<bars-1;bar++){
        const rows=s.events.filter(e=>Math.floor(e.beat/4)===bar);
        const kicks=rows.filter(e=>e.track===3&&e.note===36).map(e=>e.beat%4);
        // Eight-bar songs open the refrain with a stop or a solo.
        if(s.solos.some(x=>x.beat===bar*4)||s.stops.some(x=>Math.floor(x.beat/4)===bar))continue;
        assert.deepEqual(kicks,[0,1,2,3]);
        const wall=rows.filter(e=>e.track===1);
        assert.equal(wall.filter(e=>e.beat%4===0).length,6);
        // Pulses leave short gaps so each chord attack stays audible.
        const held=wall.reduce((sum,e)=>sum+e.length,0)/6;
        assert.ok(held>3.1&&held<3.6,`${bars}/${seed}/${bar}: ${held}`);
        for(const k of [6,12,22])assert.ok(rows.some(e=>e.track===k),`${bars}/${seed}/${bar}: ${k}`);
      }
    }
  }
});
test('patches follow new slots without replacing an edited part',()=>{
  const p=make(16,5,0);
  assert.deepEqual(Object.keys(p.config.instruments),['0','1','2','4']);
  p.config.instruments[1]='piano';
  const full=withLayers(p,3);
  assert.equal(full.config.instruments[1],'piano');
  assert.equal(full.config.instruments[12],'hypersaw');
  assert.equal(full.config.kickTones[3],'core');
  assert.ok(validProject(p)&&validProject(full));
});
test('the opening swells on piano and chords before the kick, bass and lead arrive',()=>{
  for(const bars of arcadeLengths.filter(n=>n>8)){
    const s=compose(make(bars,712407).config),half=s.sections[0].bars*2;
    const early=s.events.filter(e=>e.beat<half),late=s.events.filter(e=>e.beat>=half&&e.beat<half*2);
    assert.deepEqual([...new Set(early.map(e=>e.track))].sort((a,b)=>a-b),[1,10,17,22]);
    for(const k of [0,2,3,6,12])assert.ok(late.some(e=>e.track===k),`${bars}: ${k}`);
    assert.ok(!late.some(e=>e.track===5));
  }
});
