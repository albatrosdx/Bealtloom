// Run with node tests/synth.mjs. No browser or audio device is required.
import assert from 'node:assert/strict';
import { compose } from '../dist/compose.js';
import { renderTrack } from '../dist/synth.js';

const base = {
  genre: 'lofi', mood: 'chill', bpm: 84, key: 9, minor: true, bars: 16,
  complexity: 6, seed: 2930111, variations: [0, 0, 0, 0, 0]
};
const tracks = [0, 1, 2, 3, 4];
const rate = 32000;
function measure(samples) {
  let peak = 0, sum = 0, power = 0;
  for (const x of samples) {
    peak = Math.max(peak, Math.abs(x));
    sum += x;
    power += x * x;
  }
  return {peak, dc: sum / samples.length, rms: Math.sqrt(power / samples.length)};
}

for (const [genre, bpm, bars, mood] of [
  ['lofi', 84, 16, 'chill'], ['edm', 128, 24, 'intense'], ['chip', 168, 32, 'bright']
]) {
  const cfg = {...base, genre, bpm, bars, mood};
  const {events, duration} = compose(cfg);
  const frames = Math.round(duration * rate);
  const begin = performance.now();
  const stems = tracks.map(t => renderTrack(cfg, events, t, rate, frames));
  const elapsed = Math.round(performance.now() - begin);
  const mix = new Float32Array(frames);
  for (const [t, samples] of stems.entries()) {
    const label = genre + ' stem ' + t;
    assert(samples instanceof Float32Array && samples.length === frames, label);
    const {peak, rms, dc} = measure(samples);
    assert(peak > 0.01 && peak < 1.3 && rms > 0.001 && Math.abs(dc) < 0.005, label);
    assert(samples[frames - 1] === 0, label + ' should taper to zero');
    const snippet = Math.min(frames, 3 * rate);
    const solo = renderTrack(cfg, events.filter(e => e.track === t), t, rate, snippet);
    assert.deepEqual(solo.subarray(0, 2 * rate), samples.subarray(0, 2 * rate), label + ' solo');
    for (let i = 0; i < frames; ++i) mix[i] += samples[i] * 0.8;
  }
  const {rms, peak} = measure(mix);
  console.log(genre, {seconds: duration.toFixed(1), renderMs: elapsed, rms: rms.toFixed(3),
    peak: peak.toFixed(3), stemsRms: stems.map(s => measure(s).rms.toFixed(3))});
  assert(rms > 0.064 && rms < 0.19 && peak < 1.2, genre + ' mix level');
}

const note = {track: 2, note: 45, velocity: 0.8, length: 2, beat: 0.5};
for (const sr of [32000, 44100, 48000]) {
  const silence = renderTrack(base, [note], 3, sr, sr);
  assert(silence.every(x => x === 0));
  const pcm = renderTrack({...base, bpm: 120, genre: 'chip'}, [note], 2, sr, sr);
  assert(pcm.subarray(0, sr / 4).every(x => x === 0));
  let crossings = 0;
  for (let i = sr / 4; i < 3 * sr / 4; ++i) if (pcm[i] <= 0 && pcm[i+1] > 0) ++crossings;
  assert(Math.abs(crossings * 2 - 110) <= 2, 'A2 pitch at ' + sr + ' Hz');
}
