import test from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../dist/compose.js';
import {createProject,levelsFor,scoreData} from '../dist/project.js';
import {styles,settings} from '../dist/styles.js';
import {charts,difficulties} from '../dist/charts.js';
import {encodeMidi} from '../dist/midi.js';
import {timedEvents} from '../dist/renderer.js';
import {renderTrack} from '../dist/synth.js';

const names=Object.keys(styles);
function fixture(genre,bars=32){
  const p=createProject({...settings(genre),bars});
  p.title='試聴 '+genre;
  p.config.seed=172403+names.indexOf(genre)*93361;
  return p;
}
const us=t=>Math.round(1e6*t);
const tick=beat=>Math.round(beat*960);
const near=(a,b,epsilon)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} ≠ ${b}`);
const part=(s,i)=>s.events.filter(e=>e.track===i);

// Independent reference clock: accumulate one quarter at a time. Changes
// take effect at a bar line and the last entry is the exact end of the file.
function reference(song){
  const tempo=new Map(song.tempos.map(x=>[x.beat,x.bpm]));
  const beats=[0];
  let bpm;
  for(let q=0;q<song.bars*4;q++){
    bpm=tempo.get(q)??bpm;
    beats.push(beats[q]+60/bpm);
  }
  return b=>{
    const q=Math.floor(b);
    return b===q?beats[q]:beats[q]+(b-q)*(beats[q+1]-beats[q]);
  };
}

function verifyNotes(chart,clock,onsets){
  const occupied=Array(16).fill(0);
  let last=-1;
  for(const n of chart.notes){
    const {time,lane,width,duration=0,endLane=lane,type}=n;
    assert.ok(time>last&&time>=0&&duration>=0&&time+duration<=chart.duration);
    last=time;
    assert.ok(onsets.has(us(time)),`missing onset at ${time}`);
    assert.ok(['tap','hold','slide','flick'].includes(type));
    assert.equal(duration>0,type==='slide'||type==='hold');
    assert.ok(Number.isInteger(width)&&width>=1);
    assert.ok(Number.isInteger(lane)&&Number.isInteger(endLane));
    const lo=Math.min(lane,endLane),hi=Math.max(lane,endLane)+width;
    assert.ok(lo>=0&&hi<=16);
    // Reserve the entire horizontal sweep of an active hold/slide. This is
    // stricter than merely comparing the lanes at their starting positions.
    for(let i=lo;i<hi;i++){
      assert.ok(occupied[i]<=time,`${type} conflicts on lane ${i}`);
      occupied[i]=time+duration;
    }
  }
  for(const [b,{time,period}] of chart.beatMap.entries()){
    near(time,clock(b),.00000051);
    near(period,clock(b+1)-clock(b),.00000051);
  }
}

test('all 13 genres generate four increasingly dense, playable v2 charts in seconds',()=>{
  assert.deepEqual(difficulties,['EASY','NORMAL','HARD','EXPERT']);
  const failures=[];
  for(const genre of names)for(const bars of [8,32,80]){
    const p=fixture(genre,bars),s=compose(p.config),clock=reference(s),levels=levelsFor(p);
    const all=charts(p,s,levels);
    const onsets=new Set(s.events.filter(e=>levels[e.track]>0).map(e=>us(clock(e.beat))));
    assert.equal(all.length,4);
    let prev=0;
    for(const [d,c] of all.entries()){
      assert.equal(c.mode,difficulties[d].toLowerCase());
      assert.equal(c.version,2);
      assert.equal(c.bpm,p.config.bpm);
      assert.equal(c.beatMap.length,bars*4);
      near(c.duration,clock(bars*4),1e-8);
      verifyNotes(c,clock,onsets);
      if(c.notes.length<=prev)failures.push([genre,bars,c.mode,c.notes.length,prev]);
      prev=c.notes.length;
    }
  }
  assert.deepEqual(failures,[]);
});

// Parse SMF 1 chunks at byte level. Use no serializer helpers, so a delta
// time, chunk length, port or tempo regression is visible across programs.
function decodeMidi(bytes,bars){
  const buf=Buffer.from(bytes);
  assert.equal(buf.toString('ascii',0,4),'MThd');
  assert.equal(buf.readUInt32BE(4),6);
  assert.equal(buf.readUInt16BE(8),1);
  assert.equal(buf.readUInt16BE(10),25);
  assert.equal(buf.readUInt16BE(12),960);
  let pos=14;
  function vlq(){
    let n=0;
    for(let j=0;j<4;j++){
      const value=buf.readUInt8(pos++);
      n=n*128+(value&127);
      if(value<128)return n;
    }
    assert.fail('invalid delta or length field');
  }
  const result=[];
  while(pos<buf.length){
    assert.equal(buf.toString('ascii',pos,pos+4),'MTrk');
    const end=pos+8+buf.readUInt32BE(pos+4);
    pos+=8;
    const track={changes:[],keys:[],onsets:[],port:0},active=new Map();
    let time=0;
    while(pos<end){
      time+=vlq();
      const code=buf.readUInt8(pos++);
      if(code===255){
        const tag=buf.readUInt8(pos++),len=vlq();
        if(tag===3)track.name=buf.toString('utf8',pos,pos+len);
        if(tag===0x21)track.port=buf.readUInt8(pos);
        if(tag===0x51)track.changes.push([time,buf.readUIntBE(pos,3)]);
        if(tag===0x59)track.keys.push(time);
        if(tag===0x2f){assert.equal(time,960*4*bars);assert.equal(pos,end)}
        pos+=len;
      }else{
        track.channel=code&15;
        const type=code>>4;
        assert.ok([8,9,11,12].includes(type));
        const pitch=buf.readUInt8(pos++),velocity=type===12?0:buf.readUInt8(pos++);
        assert.ok(pitch<128&&velocity<128);
        if(type===9){
          assert.ok(velocity>0&&!active.has(pitch));
          const note={time,pitch};
          active.set(pitch,note);
          track.onsets.push(note);
        }
        if(type===8){
          const note=active.get(pitch);
          assert.ok(note&&time>note.time);
          note.end=time;
          active.delete(pitch);
        }
      }
    }
    assert.equal(pos,end);
    assert.equal(active.size,0);
    assert.ok(track.name);
    result.push(track);
  }
  assert.equal(result.length,25);
  return result;
}

test('MIDI conductor, ports, note times, releases and tempo changes agree with every style',()=>{
  for(const genre of names){
    const p=fixture(genre),s=compose(p.config);
    const [conductor,...tracks]=decodeMidi(encodeMidi(p.config,s,levelsFor(p),p.title),s.bars);
    assert.equal(conductor.name,p.title);
    assert.deepEqual(conductor.changes,s.tempos.map(m=>[tick(m.beat),Math.round(6e7/m.bpm)]));
    assert.deepEqual(conductor.keys,[0,...s.modulations.map(m=>tick(m.beat))]);
    const ports=new Set();
    for(const [i,t] of tracks.entries()){
      const id=t.port*16+t.channel;
      if(i!==8)assert.ok(!ports.has(id));
      else assert.equal(id,9);
      ports.add(id);
      const expected=part(s,i);
      assert.equal(t.onsets.length,expected.length);
      for(const [j,e] of expected.entries()){
        const msg=t.onsets[j];
        assert.equal(msg.time,tick(e.beat));
        assert.equal(msg.pitch,e.note);
        assert.equal(msg.end,tick(e.beat+e.length));
      }
    }
    assert.equal(ports.size,23);
  }
});

test('JSON milliseconds and PCM frames agree before and after every tempo change',()=>{
  for(const genre of names){
    const p=fixture(genre),s=compose(p.config),clock=reference(s);
    const data=scoreData(p,s,levelsFor(p)),pcm=timedEvents(p.config,s);
    const spb=60/p.config.bpm;
    near(data.durationMs,clock(s.bars*4)*1000,.00051);
    assert.equal(data.tracks.length,24);
    assert.equal(data.events.length,pcm.length);
    for(const {beat,startMs} of data.tempos)near(startMs,1000*clock(beat),.00051);
    for(const [i,ms] of data.beatsMs.entries())near(ms,1000*clock(i),.00051);
    for(const [i,e] of data.events.entries()){
      const render=pcm[i];
      const start=clock(e.beat),end=clock(e.beat+e.length);
      near(e.startMs,1000*start,.00051);
      near(e.startMs+e.durationMs,1000*end,.00051);
      near(render.beat*spb,start,1e-8);
      near((render.beat+render.length)*spb,end,1e-8);
      assert.equal(render.note,e.note);
      assert.equal(data.tracks[render.track].id,e.track);
    }
  }
});

test('the sample renderer strikes isolated test impulses at the mapped PCM frames',()=>{
  const p=fixture('hybrid',32),s=compose(p.config),clock=reference(s);
  assert.ok(s.tempos.length>=4);
  const marks=s.tempos.map(({beat})=>beat+.75);
  const probes={...s,events:marks.map(beat=>({beat,length:.25,track:10,note:60,velocity:1}))};
  for(const rate of [16000,22050,32000,44100]){
    const shape={rate,root:60,data:Float32Array.of(0,1,0,0,0,0,0,0)};
    const out=renderTrack(p.config,timedEvents(p.config,probes),10,rate,Math.round(s.duration*rate),shape);
    for(const beat of marks){
      const center=Math.round(rate*clock(beat));
      assert.ok(Math.abs(out[center])<1e-6);
      assert.ok(out[center+1]>1e-5);
    }
  }
});

test('regenerating the full accompaniment leaves every lead note intact across genres',()=>{
  for(const genre of names){
    const {config}=fixture(genre);
    config.variations[0]=61;
    const original=compose(config);
    const variations=config.variations.map((take,i)=>i?(take+1+60*i)%1800000000:take);
    const next=compose({...config,variations});
    assert.deepEqual(part(next,0),part(original,0));
    assert.deepEqual(next.tempos,original.tempos);
    assert.deepEqual(next.modulations,original.modulations);
    for(let k=1;k<24;k++)assert.notDeepEqual(part(next,k),part(original,k));
  }
});


test('a solo and a muted mix export only audible event times in every format',()=>{
  const p=fixture('wa',24),s=compose(p.config),clock=reference(s);
  for(const solo of [18,-1]){
    p.solo=solo;
    p.muted.fill(solo===-1);
    const levels=levelsFor(p),source=solo===-1?[]:part(s,solo);
    const onsets=new Set(source.map(e=>us(clock(e.beat))));
    const data=scoreData(p,s,levels);
    assert.equal(data.events.length,source.length);
    const [, ...tracks]=decodeMidi(encodeMidi(p.config,s,levels,p.title),s.bars);
    assert.equal(tracks.flatMap(t=>t.onsets).length,source.length);
    for(const [i,t] of tracks.entries())if(i!==solo)assert.equal(t.onsets.length,0);
    for(const c of charts(p,s,levels)){
      assert.equal(c.notes.length===0,solo===-1);
      verifyNotes(c,clock,onsets);
    }
  }
});


test('custom tempos have separate chart densities even where grids align',()=>{
  for(const genre of names)for(const bpm of [60,67,70,90,111,125,126,130,148,154,166,185,198,204,214,224,230,244,300,350]){
    const p=fixture(genre,8);p.config.bpm=bpm;
    const counts=charts(p,compose(p.config),levelsFor(p)).map(c=>c.notes.length);
    assert.ok(counts.every((n,i)=>n>(counts[i-1]||0)),[genre,bpm,counts].join(' '));
  }
});

test('repeated hooks are detected independently of key and tempo',async()=>{
  const {motifOf,similarity,distinctTake}=await import('../dist/diversity.js');
  const p=fixture('gothic',16),a=compose(p.config),b=structuredClone(a);
  for(const e of b.events)if(e.track===0)e.note+=2;
  b.duration*=2;
  const recorded=motifOf(a);
  assert.equal(similarity(motifOf(b),recorded),1);
  let n=0;
  const picked=distinctTake(()=>{
    n++;
    const take=compose({...p.config,seed:p.config.seed+n-1});
    return {project:n,song:take};
  },[recorded]);
  assert.ok(picked.project>1&&picked.score<1&&n<=5);
});
