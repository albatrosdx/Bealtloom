import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compose } from '../dist/compose.js';

const initial = {
  seed: 67189, genre: 'lofi', mood: 'chill', key: 9, minor: true,
  bars: 16, bpm: 84, complexity: 6, variations: [0, 0, 0, 0, 0]
};
const genres = ['lofi', 'edm', 'chip'];
const moods = ['chill', 'dark', 'bright', 'intense', 'dream', 'wistful'];
const tracks = [0, 1, 2, 3, 4];
const channel = (score, index) => score.events.filter(e => e.track === index);
const phrase = events => events.map(e => [e.note, e.beat]);

test('initial score begins immediately, repeats exactly, and changes with the seed', () => {
  const first = compose(initial);
  assert.deepEqual(first, compose(initial));
  assert.notDeepEqual(phrase(first.events), phrase(compose({ ...initial, seed: 926 }).events));
  for (const track of [0, 1, 2, 3]) assert.equal(channel(first, track)[0].beat, 0);
  assert.equal(channel(first, 2)[0].note % 12, initial.key);
});

test('tempo changes duration without changing the score', () => {
  const a = compose(initial);
  const b = compose({ ...initial, bpm: initial.bpm * 2 });
  assert.equal(b.duration * 2, a.duration);
  assert.deepEqual(a.events, b.events);
});

test('takes change notes or rhythms only on the selected track', () => {
  for (const genre of genres) {
    for (const complexity of [1, 6, 10]) {
      const config = { ...initial, genre, complexity };
      const first = compose(config);
      for (const index of tracks) {
        const next = compose({ ...config, variations: tracks.map(j => Number(j === index)) });
        assert.deepEqual(first.sections, next.sections);
        assert.notDeepEqual(phrase(channel(first, index)), phrase(channel(next, index)));
        assert.deepEqual(first.events.filter(e => e.track !== index), next.events.filter(e => e.track !== index));
      }
    }
  }
});

test('all genres react to mood and complexity', () => {
  for (const genre of genres) {
    const config = { ...initial, genre };
    assert.ok(compose({ ...config, complexity: 1 }).events.length < compose({ ...config, complexity: 10 }).events.length);
    const themes = moods.map(mood => phrase(channel(compose({ ...config, mood }), 0)));
    assert.equal(new Set(themes.map(t => JSON.stringify(t))).size, moods.length);
  }
});

test('sections cover every bar, MIDI notes stay in key and do not overlap their own note-offs', () => {
  const kit = [36, 38, 39, 42, 46, 49];
  for (const genre of genres) {
    for (const bars of [8, 16, 24, 32, 48, 64]) {
      for (let i = 0; i < 24; i++) {
        const key = i % 12, minor = i < 12;
        const config = {
          ...initial, genre, key, minor, bars, seed: 107 * i + bars,
          complexity: i % 10 + 1, mood: moods[(i + bars) % 6], bpm: i % 2 ? 60 : 200
        };
        const score = compose(config);
        const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
        let cursor = 0;
        for (const section of score.sections) {
          assert.equal(section.start, cursor);
          cursor += section.bars;
        }
        assert.equal(cursor, bars);
        assert.equal(score.duration, bars * 240 / config.bpm);
        const endTimes = new Map(), active = new Set();
        let last = 0;
        for (const { track, beat, length, note, velocity } of score.events) {
          active.add(track);
          assert.ok(Number.isInteger(note) && note >= 0 && note <= 127);
          assert.ok(track === 3 ? kit.includes(note) : scale.includes((note - key + 12) % 12));
          assert.ok(beat >= last && length > 0 && beat + length <= bars * 4 + 1e-8);
          assert.ok(velocity > 0 && velocity <= 1);
          const id = 128 * track + note;
          assert.ok((endTimes.get(id) ?? 0) <= beat + 1e-8);
          endTimes.set(id, beat + length);
          last = beat;
        }
        assert.deepEqual(active, new Set(tracks));
        assert.equal(channel(score, 0).at(-1).note % 12, key);
      }
    }
  }
});
