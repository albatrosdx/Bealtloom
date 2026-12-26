import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo,genresConfig,levelsFor,scoreData} from '../dist/project.js';
import {compose} from '../dist/compose.js';
import {renderTrack} from '../dist/synth.js';
import {encodeMidi} from '../dist/midi.js';
import {makeWav,RATE} from '../dist/audio.js';
import {writeFileSync} from 'node:fs';
for(const [genre,options] of Object.entries(genresConfig)){
  test('Mix and exports: '+genre,async()=>{
    const p=demo();
    Object.assign(p.config,{genre},options);
    const {config}=p;
    const song=compose(config), levels=levelsFor(p);
    const frames=Math.round(RATE*song.duration);
    const stems=levels.map((_,i)=>{
      const samples=renderTrack(config,song.events,i,RATE,frames);
      return {length:samples.length,copyFromChannel:(dest,channel,start)=>{assert.equal(channel,0);dest.set(samples.subarray(start,start+dest.length))}};
    });
    const wav=await makeWav(stems,levels);
    const view=new DataView(await wav.arrayBuffer());
    assert.equal(wav.size,44+frames*4);
    assert.equal(view.getUint32(24,true),RATE);
    assert.equal(view.getUint32(40,true),frames*4);
    assert.equal(view.getUint16(22,true),2);
    let peak=0,power=0,sides=0;
    for(let i=0;i<frames;i++){
      const left=view.getInt16(44+i*4,true),right=view.getInt16(46+i*4,true);
      peak=Math.max(peak,Math.abs(left),Math.abs(right));
      power+=left*left+right*right;
      sides+=Math.abs(left-right);
    }
    const rms=Math.sqrt(power/(2*frames))/32767;
    assert.ok(peak<32767&&rms>.04&&sides>frames);
    const midi=encodeMidi(config,song,levels,p.title);
    assert.deepEqual([...midi.slice(0,4)],[77,84,104,100]);
    const score=scoreData(p,song,levels);
    assert.ok(Math.abs(score.durationMs/1000-frames/RATE)<.0001);
    assert.equal(score.events.length,song.events.length);
    assert.ok(score.events.every(e=>e.startMs>=0&&e.startMs+e.durationMs<=score.durationMs+.01));
    p.solo=3;
    assert.ok(scoreData(p,song,levelsFor(p)).events.every(e=>e.track==='drums'));
    console.log({genre,frames,peak,rms});
    if(process.env.BEATLOOM_QA){
      writeFileSync('/tmp/beatloom-'+genre+'.wav',new Uint8Array(view.buffer));
      writeFileSync('/tmp/beatloom-'+genre+'.mid',midi);
    }
  });
}

test('Arcade beat and drop timestamps match MIDI beats and PCM sample positions over a long song',async()=>{
  const {arcadeGenres,arcadeLengths,preset,highlightSection,arcadeDemo}=await import('../dist/project.js');
  for (const genre of arcadeGenres)for(const bars of arcadeLengths){
    const p=arcadeDemo();
    Object.assign(p.config,preset(genre),{bars});
    const {config}=p;
    const song=compose(config);
    const data=scoreData(p,song,levelsFor(p));
    assert.equal(data.beatsMs.length,bars*4);
    assert.equal(data.beatsMs[0],0);
    assert.equal(data.dropsMs[0],data.beatsMs[highlightSection(song).start*4]);
    for(const t of data.dropsMs){
      assert.ok(data.events.some(e=>e.track==='drums'&&e.note===36&&e.startMs===t));
      assert.ok(data.sections.some(e=>e.startMs===t));
    }
    for(let i=0;i<data.beatsMs.length;i++){
      const sample=Math.round(data.beatsMs[i]*RATE/1000);
      assert.ok(Math.abs(sample-i*RATE*60/config.bpm)<1);
    }
    assert.equal(encodeMidi(config,song,levelsFor(p),p.title)[11],10);
  }
});
test('WAV export stops reading samples if cancelled',async()=>{
  let reads=0;
  await assert.rejects(makeWav([{length:600000,copyFromChannel(){reads++}}],[1],()=>false),{name:'AbortError'});
  assert.equal(reads,1);
});

test('Saved five-part songs can change layers without losing mixer edits or takes',async()=>{
  const {withLayers}=await import('../dist/project.js');
  const p=demo();
  Object.assign(p.config,{genre:'artcore'},genresConfig.artcore);
  const original=structuredClone(p);
  const rich=withLayers(p,1);
  assert.deepEqual(p,original);
  rich.volumes[5]=64;
  rich.solo=6;
  rich.config.variations[7]=2161;
  const small=withLayers(rich,0);
  assert.deepEqual(compose(p.config),compose(small.config));
  assert.deepEqual(levelsFor(p),levelsFor(small));
  const full=withLayers(small,2);
  assert.deepEqual(levelsFor(full).slice(0,5),levelsFor(p));
  assert.equal(levelsFor(full)[5],0.64);
  assert.equal(full.config.variations[7],2161);
  const {config}=full;
  const song=compose(config);
  full.solo=5;
  const data=scoreData(full,song,levelsFor(full));
  assert.equal(data.tracks.length,9);
  assert.ok(data.events.length>10&&data.events.every(e=>e.track==='violin'));
  const size=44100;
  const stems=full.volumes.map((_,i)=>{
    const buf=renderTrack(config,song.events,i,RATE,size);
    return {length:size,copyFromChannel:dest=>dest.set(buf)};
  });
  const wav=new DataView(await (await makeWav(stems,levelsFor(full))).arrayBuffer());
  let power=0;
  for(let i=44;i<wav.byteLength;i+=2)power+=(wav.getInt16(i,true)/32768)**2;
  assert.ok(power/size>.0001);
});
