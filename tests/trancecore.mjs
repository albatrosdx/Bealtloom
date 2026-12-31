import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject,withLayers,arcadeLengths} from '../dist/project.js';
import {settings} from '../dist/styles.js';
import {compose} from '../dist/compose.js';
import {CompactStem,Mixer} from '../dist/master.js';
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
test('the opening carries the full stack and the refrain still adds more',()=>{
  for(const bars of arcadeLengths.filter(n=>n>8))for(const seed of [3,712407]){
    const s=compose(make(bars,seed).config);
    const rows=bar=>s.events.filter(e=>Math.floor(e.beat/4)===bar);
    for(const k of [0,1,2,3,6,12,22])assert.ok(rows(0).some(e=>e.track===k),`${bars}/${seed}: ${k}`);
    assert.ok(!rows(0).some(e=>e.track===5));
    assert.deepEqual(rows(0).filter(e=>e.track===3&&e.note===36).map(e=>e.beat),[0,1,2,3]);
    const {start}=s.sections.find(x=>x.name==='Drop');
    const count=(bar,k)=>rows(bar).filter(e=>e.track===k).length;
    for(const k of [2,6])assert.ok(count(start,k)>count(0,k),`${bars}/${seed}: ${k}`);
  }
});
test('section levels survive the master leveller and move without a click',()=>{
  const rate=24000,pcm=Float32Array.from({length:rate*8},(_,i)=>.2*Math.sin(i*.1));
  const render=rides=>{
    const l=new Float32Array(rate*8),r=l.slice();
    new Mixer([new CompactStem(pcm,rate)],[1],{master:true,rides}).read(l,r,rate);
    return l;
  };
  const level=(a,s)=>Math.sqrt(a.slice(s*rate,(s+1)*rate).reduce((x,v)=>x+v*v,0)/rate);
  const flat=render(),ridden=render([[0,-3],[5,0]]);
  assert.ok(Math.abs(20*Math.log10(level(ridden,3)/level(flat,3))+3)<.2);
  assert.ok(Math.abs(level(ridden,6)/level(flat,6)-1)<.01);
  const step=ridden.slice(5*rate-50,5*rate+500).reduce((m,x,i,a)=>i?Math.max(m,Math.abs(x-a[i-1])):0,0);
  assert.ok(step<.06);
});
