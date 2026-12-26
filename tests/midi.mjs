import assert from 'node:assert/strict';
import test from 'node:test';
import {encodeMidi} from '../dist/midi.js';

// Decode independently of the writer to check delta times, meta lengths and chunks.
function parse(raw, bars, total=6) {
  assert.ok(raw instanceof Uint8Array);
  const b = Buffer.from(raw);
  assert.equal(b.toString('ascii', 0, 4), 'MThd');
  assert.equal(b.readUInt32BE(4), 6);
  assert.equal(b.readUInt16BE(8), 1);
  assert.equal(b.readUInt16BE(10), total);
  assert.equal(b.readUInt16BE(12), 960);
  let pos = 14;
  function vlq() {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const current = b.readUInt8(pos++);
      v = 128 * v + (current & 127);
      if (current < 128) return v;
    }
    assert.fail('Invalid MIDI variable-length quantity');
  }
  const tracks = [];
  while (pos < b.length) {
    assert.equal(b.toString('ascii', pos, pos + 4), 'MTrk');
    const end = pos + 8 + b.readUInt32BE(pos + 4);
    pos += 8;
    const messages = [];
    const active = new Set();
    let tick = 0;
    while (pos < end) {
      tick += vlq();
      const status = b[pos++];
      if (status === 0xff) {
        const type = b[pos++];
        const size = vlq();
        messages.push({tick, type, data: b.subarray(pos, pos + size)});
        pos += size;
      } else {
        const type = status >> 4;
        assert.ok([8, 9, 11, 12].includes(type));
        const channel = status & 15;
        const key = b[pos++];
        const value = type === 12 ? 0 : b[pos++];
        assert.ok(key < 128 && value < 128);
        if (type === 9) {
          assert.ok(value > 0 && !active.has(key));
          active.add(key);
        }
        if (type === 8) assert.ok(active.delete(key));
        messages.push({tick, type, channel, key, value});
      }
    }
    assert.equal(active.size, 0);
    assert.equal(pos, end);
    assert.equal(tick, bars * 4 * 960);
    assert.equal(messages.at(-1).type, 0x2f);
    assert.equal(messages.at(-1).data.length, 0);
    tracks.push(messages);
  }
  assert.equal(tracks.length, total);
  return tracks;
}

const cfg = {genre: 'lofi', key: 0, minor: true, bpm: 84};
const song = {
  bars: 64, sections: [{start: 0, name: 'Intro'}, {start: 48, name: 'Outro'}],
  events: [
    {track: 0, beat: 0, length: 2, note: 60, velocity: 0.5},
    {track: 0, beat: 0, length: 1, note: 60, velocity: 1},
    {track: 1, beat: 0, length: 1, note: 63, velocity: 1},
    {track: 2, beat: 0, length: 1, note: 36, velocity: 1},
    {track: 3, beat: 0, length: 0.1, note: 36, velocity: 0.7},
    {track: 0, beat: 1/3, length: 3, note: 60, velocity: 0.8},
    {track: 4, beat: 255.75, length: 1, note: 67, velocity: 1},
  ],
};
const title = '夜明け'.repeat(20);
const decoded = parse(encodeMidi(cfg, song, [1, 0, 0.25, 1, 1], title), song.bars);

test('conductor contains UTF-8 title, tempo, meter, key, and exact bar markers', () => {
  const [name, tempo, meter, key, intro, outro] = decoded[0];
  assert.equal(name.data.toString(), title);
  assert.equal(tempo.type, 0x51);
  assert.equal(tempo.data.readUIntBE(0, 3), 714286);
  assert.deepEqual([...meter.data], [4, 2, 24, 8]);
  assert.deepEqual([...key.data], [253, 1]); // C minor, 3 flats
  assert.equal(intro.type, 0x06);
  assert.equal(intro.tick, 0);
  assert.equal(outro.tick, 48 * 4 * 960);
  assert.equal(outro.data.toString(), 'Outro');
});

test('retriggered notes release first, same-tick unisons merge, tails stop at end', () => {
  assert.deepEqual(decoded[1].filter(m => [8, 9].includes(m.type))
    .map(m => [m.tick, m.type, m.value]), [[0, 9, 127], [320, 8, 0], [320, 9, 102], [3200, 8, 0]]);
  assert.equal(decoded[5].at(-2).tick, 64 * 4 * 960);
});

test('muting, gain and percussion channel are preserved', () => {
  assert.ok(!decoded[2].some(m => m.type === 9));
  assert.deepEqual(decoded[3].find(m => m.type === 11), {tick: 0, type: 11, channel: 2, key: 7, value: 64});
  assert.equal(decoded[4].find(m => m.type === 9).channel, 9);
});

test('all genres write repeatable MIDI, also when soloing a single track', () => {
  for (const genre of ['chip', 'edm', 'lofi']) {
    const build = () => encodeMidi({...cfg, genre, minor: false, bpm: 200}, song, [0, 0, 0, 1, 0], 'Solo');
    const midi = build();
    assert.deepEqual(midi, build());
    const tracks = parse(midi, 64);
    assert.deepEqual([...tracks[0].find(m => m.type === 0x59).data], [0, 0]);
    assert.equal(tracks.flat().filter(m => m.type === 9).length, 1);
  }
});

test('Orchestral MIDI has nine named parts plus conductor, with independent percussion mutes',async()=>{
  const {arcadeDemo,levelsFor,withLayers}=await import('../dist/project.js');
  const {compose}=await import('../dist/compose.js');
  const project=withLayers(arcadeDemo(),2);
  const song=compose(project.config);
  const read=()=>parse(encodeMidi(project.config,song,levelsFor(project),project.title),song.bars,10);
  const parts=read();
  for(const [i,program] of [[6,40],[7,81],[8,48]]){
    assert.equal(parts[i].find(m=>m.type===12).key,program);
    assert.ok(parts[i].filter(m=>m.type===9).length>60);
  }
  for(const part of [4,9]){
    const quiet=read()[part];
    assert.ok(quiet.filter(m=>m.type===9).every(m=>m.channel===9));
    project.muted[part-1]=true;
    const muted=read();
    assert.ok(!muted[part].some(m=>m.type===9));
    assert.deepEqual(muted[13-part],parts[13-part]);
    project.muted[part-1]=false;
  }
});
