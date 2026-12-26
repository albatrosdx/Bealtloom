import {transitionPCM} from './transitions.js';
import {customHit} from './drum-kit.js';
import {kickPlayer} from './kick.js';
import {renderTone} from './tones.js';
import {renderPiano} from './piano.js';
import {renderVoice} from './voices.js';
import {canPlay,renderSample} from './sampler.js';
import {styles} from './styles.js';
import {renderStrings} from './strings.js';
import {renderElectronic} from './electronic.js';
import {isArcade} from './project.js';
import {renderArcade} from './arcade-synth.js';

// Beatloom's sample renderer. Each stem depends only on its own notes,
// so it can be replaced without changing the phase or tails of other stems.
const SIZE = 8192, MASK = SIZE - 1, TAU = 2 * Math.PI;
const sine = Float32Array.from({length: SIZE}, (_, i) => Math.sin(TAU * i / SIZE));
const hz = note => 440 * 2 ** ((note - 69) / 12);
const lp = (rate, cutoff) => 1 - Math.exp(-TAU * cutoff / rate);

function randomSource(seed) {
  let s = seed | 0 || 178271;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

// Band-limited oscillators. Cache one table per shape/register. Tapering
// the upper harmonics softens ringing at pulse edges.
const tables = new Map();
function oscillator(shape, rate, frequency) {
  const limit = Math.floor(0.44 * rate / frequency);
  const partials = [40, 28, 20, 16, 12, 9, 7, 5, 3, 2, 1].find(k => k <= limit) || 1;
  const key = shape + partials;
  if (!tables.has(key)) {
    const wave = new Float32Array(SIZE);
    for (let k = 1; k <= partials; ++k) {
      let amplitude = 0.65 / k, phase = 0;
      if (shape === 'triangle') amplitude = k % 2 ? (k % 4 === 1 ? 0.82 : -0.82) / (k * k) : 0;
      if (shape === 'square') amplitude = k % 2 ? 1.12 / k : 0;
      if (shape === 'pulse') {
        amplitude = 0.86 * Math.sin(Math.PI * k * 0.25) / k;
        phase = SIZE / 4;
      }
      amplitude *= 1 - (k / (partials + 1)) ** 2;
      for (let i = 0; i < SIZE; ++i) wave[i] += amplitude * sine[(k * i + phase) & MASK];
    }
    tables.set(key, wave);
  }
  return tables.get(key);
}

// Mono electric keys, plucked bass and vibraphone. The hammer strikes a
// brighter FM tine that decays sooner than the lightly detuned body.
function keys(out, rate, part, note, velocity, start, gate, color, rng) {
  const step = SIZE * hz(note) / rate;
  const amplitude = [0.195, 0.128, 0.249, 0, 0.144][part] * velocity;
  const onset = 1 / (rate * [0.005, 0.011, 0.004, 0, 0.003][part]);
  const release = rate * [0.33, 0.46, 0.085, 0, 0.34][part];
  const stop = Math.min(out.length, Math.ceil(gate + release));
  const damp = Math.exp(-[1.25, 0.69, 0.84, 0, 1.48][part] / rate);
  const hammerDamp = Math.exp(-(part === 4 ? 3 : 10) / rate);
  const depth = (0.25 + 0.66 * velocity) * color;
  const wobble = SIZE * (3.1 + rng() * 0.87) / rate;
  const chorus = part === 2 ? 0 : 0.21;
  let phase = 0, lfo = rng() * SIZE, env = 0, sustain = 1, hammer = 1;
  for (let i = start; i < stop; ++i) {
    const v = sine[lfo & MASK];
    phase += step * (1 + v * 0.0017);
    lfo += wobble;
    const fundamental = sine[phase & MASK];
    let body;
    if (part === 2) {
      body = fundamental + (0.33 + 0.2 * hammer) * sine[(2 * phase) & MASK]
            + (0.16 + 0.12 * hammer) * sine[(3 * phase) & MASK];
    } else if (part === 4) {
      body = fundamental + 0.28 * hammer * sine[(4.01 * phase) & MASK];
    } else {
      const bend = (0.19 + depth * hammer) * fundamental
                 + 0.15 * hammer * sine[(6.96 * phase) & MASK];
      body = sine[(phase + SIZE / TAU * bend) & MASK];
    }
    env = Math.min(1, env + onset);
    const tail = i < gate ? 1 : 1 - (i - gate) / release;
    const voice = (1 - chorus) * body + chorus * sine[(phase * 1.0041) & MASK];
    out[i] += amplitude * env * sustain * tail * tail * voice;
    sustain *= damp;
    hammer *= hammerDamp;
  }
}

// Layered saws in EDM, single pulse/triangle voices in the chip synth.
// A decaying bright layer gives the transient some extra definition.
function electronic(out, rate, part, note, velocity, start, gate, color, chip, rng) {
  const freq = hz(note), step = SIZE * freq / rate;
  const shape = (chip ? ['square','saw','triangle','','pulse'] : ['saw','saw','saw','','square'])[part];
  const wave = oscillator(shape, rate, freq);
  const amplitude = velocity * (chip ? [0.128, 0.101, 0.236, 0, 0.128] : [0.231, 0.161, 0.298, 0, 0.151])[part];
  const attack = chip ? 0.002 : [0.006, 0.042, 0.003, 0, 0.002][part];
  const onset = 1 / (rate * attack);
  const release = rate * (chip ? 0.024 : [0.15, 0.34, 0.042, 0, 0.14][part]);
  const stop = Math.min(out.length, Math.ceil(gate + release));
  const damp = Math.exp(-[0.54, 0.24, 0.44, 0, 3.24][part] / rate);
  const filterDamp = Math.exp(-(part === 2 ? 13 : 7) / rate);
  const brightness = Math.min(1, (chip ? 0.9 : [0.74, 0.63, 0.33, 0, 0.48][part]) * color);
  const spread = chip || part === 2 ? 0 : 0.26;
  const lfoStep = SIZE * (4.7 + rng()) / rate;
  const depth = part === 0 ? 0.0038 : 0.0006;
  let phase = 0, lfo = 0, env = 0, sustain = 1, filter = 1;
  for (let i = start; i < stop; ++i) {
    phase += step * (1 + (1 - filter) * depth * sine[lfo & MASK]);
    lfo += lfoStep;
    let voice = wave[phase & MASK];
    if (spread) {
      voice = (1 - 2 * spread) * voice + spread *
        (wave[(phase * 0.9943 + 0.045 * SIZE) & MASK] + wave[(phase * 1.0066 - 0.07 * SIZE) & MASK]);
    }
    const bright = brightness + (1 - brightness) * filter;
    env = Math.min(1, env + onset);
    const tail = i < gate ? 1 : 1 - (i - gate) / release;
    out[i] += amplitude * env * sustain * tail * tail * (bright * voice + (1 - bright) * sine[phase & MASK]);
    sustain *= damp;
    filter *= filterDamp;
  }
}

// A tiny synthesized kit. The clap has staggered bursts, the cymbals use
// filtered metallic noise, and the kick descends into a saturated sub.
function drum(rate, genre, note, rng) {
  const chip = genre === 'chip', edm = genre === 'edm';
  const kick = note === 36, snare = note === 38, clap = note === 39;
  const shell = snare || clap, crash = note === 49;
  const duration = kick ? 0.52 : shell ? 0.32 : crash ? 1.34 : note === 46 ? 0.36 : 0.115;
  const sample = new Float32Array(Math.round(duration * rate));
  const low = lp(rate, kick ? 110 : shell ? 820 : 5300);
  const high = lp(rate, kick ? 1800 : shell ? 5600 : 11300);
  const base = kick ? (edm ? 48 : 55) : snare ? 187 : 293;
  const slope = kick ? (chip ? 158 : 94) : 110;
  const pitchDamp = Math.exp(-(kick ? 81 : 118) / rate);
  const attack = 1 / (0.00068 * rate);
  const level = kick ? 0.53 : (chip ? 0.79 : 1) * (shell ? 0.38 : crash ? 0.27 : 0.32);
  const damp = Math.exp(-(chip ? 9 : kick && edm ? 4.5 : 6) / (duration * rate));
  const burstDamp = Math.exp(-(clap ? 202 : 126) / rate);
  const detune = 0.99 + 0.02 * rng();
  let phase = 0, pitch = 1, env = 1, burst = 1, a = 0, b = 0, noise = 0;
  for (let i = 0; i < sample.length; ++i) {
    if (!chip || i % 4 === 0) noise = chip ? (rng() < 0.5 ? -1 : 1) : 2 * rng() - 1;
    a += low * (noise - a);
    b += high * (noise - b);
    const band = b - a;
    let voice;
    if (kick || shell) {
      let freq = (base + pitch * slope) * detune;
      if (chip) freq = 12 * Math.floor(freq / 12);
      phase += SIZE * freq / rate;
      const tone = sine[phase & MASK];
      if (kick) {
        voice = (edm ? tone * 1.7 / (1 + 0.7 * Math.abs(tone)) : tone) + 0.51 * band * burst;
      } else {
        if (clap && (i === Math.floor(rate * 0.011) || i === Math.floor(rate * 0.021))) burst = 1.35;
        voice = (clap ? 0.17 : 0.52) * tone + (1.04 + 0.72 * burst) * band;
      }
      pitch *= pitchDamp;
    } else {
      const ring = sine[(SIZE * 7340 * i / rate) & MASK] * sine[(SIZE * 2923 * i / rate) & MASK];
      voice = (2.8 + burst) * band + 0.14 * ring;
    }
    sample[i] = level * env * voice * Math.min(1, i * attack, (sample.length - 1 - i) * attack);
    env *= damp;
    burst *= burstDamp;
  }
  return sample;
}

function ambience(out, rate, part, genre, bpm, color) {
  const chip = genre === 'chip', lofi = genre === 'lofi';
  const echo = (chip ? 0.15 : 0.23) * [1, 0, 0, 0, 0.82][part];
  const lag = Math.round(rate * 60 / bpm * (chip ? 0.5 : 0.75));
  const wet = (chip ? 0.16 : 0.35) * [1, 0.72, 0, 0.27, 1.1][part];
  const a = Math.round(rate * 0.0297), b = Math.round(rate * 0.0431);
  const c = Math.round(rate * 0.0371), d = Math.round(rate * 0.0557);
  const cutoff = (lofi ? [4350,3350,1240,7360,4200] : [8100,5800,3200,11400,7200])[part] * color;
  const filter = lp(rate, cutoff), dcBlock = lp(rate, 6);
  let tone = 0, room = 0, delayed = 0, dc = 0;
  for (let i = 0; i < out.length; ++i) {
    tone += filter * (out[i] - tone);
    if (wet && i >= d) {
      const early = (out[i-a] - out[i-b] + out[i-c] + out[i-d]) * 0.25;
      room += 0.46 * (early - room);
    }
    if (echo && i >= lag) delayed += 0.56 * (out[i-lag] - delayed);
    let value = tone + wet * room + echo * delayed;
    if (part === 2 || part === 3) {
      dc += dcBlock * (value - dc);
      value -= dc;
    }
    // Round only the loudest drum transients when kit voices coincide.
    if (part === 3 && Math.abs(value) > 0.55) {
      const excess = Math.abs(value) - 0.55;
      value = Math.sign(value) * (0.55 + excess / (1 + 3 * excess));
    }
    out[i] = value;
  }
}

function renderCore(config, events, track, sampleRate, frames, tone, kitTones) {
  if(track===5||track===7)return renderStrings(config,events,track,sampleRate,frames);
  if(track===6||track===8)return renderElectronic(config,events,track,sampleRate,frames);
  if(isArcade(config.genre))return renderArcade(config,events,track,sampleRate,frames,tone,kitTones);
  const {genre, seed, variations = [], bpm, mood} = config;
  const out = new Float32Array(frames);
  const rng = randomSource(seed ^ Math.imul(0x9e3779b1, track + 1) ^ Math.imul(0x85ebca6b, variations[track]));
  const spb = 60 * sampleRate / bpm;
  const color = {dark: 0.72, chill: 0.93, wistful: 0.86, dream: 0.96, bright: 1.08, intense: 1.15}[mood] || 1;
  const kick=kickPlayer(track===3&&tone,events,sampleRate,spb);
  const kit = new Map();
  for (const {track: part, note, beat, length, velocity} of events) {
    if (track !== part || velocity <= 0 || length <= 0) continue;
    const start = Math.max(0, Math.round(beat * spb));
    const gate = Math.round((beat + length) * spb);
    if (start >= frames || start >= gate) continue;
    if (part === 3) {
      const id = note * 2 + (rng() < 0.5 ? 1 : 0);
      if (!kit.has(id)) kit.set(id, customHit(sampleRate,note,kitTones?.[note],drum(sampleRate, genre, note, rng)));
      if(kick&&note===36){kick(out,start,velocity);continue}
      const sound = kit.get(id);
      const end = Math.min(frames - start, sound.length);
      for (let i = 0; i < end; ++i) out[start + i] += sound[i] * velocity;
    } else if (genre === 'lofi') {
      keys(out, sampleRate, part, note, velocity, start, gate, color, rng);
    } else {
      electronic(out, sampleRate, part, note, velocity, start, gate, color, genre === 'chip', rng);
    }
  }
  ambience(out, sampleRate, track, genre, bpm, color);

  // Give the EDM downbeat some room without coupling to a specific kick pattern.
  if (genre === 'edm' && track !== 3) {
    const duck = [0.22, 0.58, 0.46, 0, 0.34][track];
    for (let beat = 0; beat * spb < frames; ++beat) {
      const kick = Math.round(beat * spb), rise = Math.round(sampleRate * 0.008);
      for (let i = Math.max(0, kick - rise); i < kick; ++i) out[i] *= 1 - duck * (1 - (kick - i) / rise);
      const end = Math.min(frames, kick + Math.round(spb * 0.52));
      for (let i = kick; i < end; ++i) out[i] *= 1 - duck * (1 - (i - kick) / (end - kick)) ** 2;
    }
  }
  const fade = Math.min(frames, Math.round(sampleRate * 0.035));
  for (let i = 0; i < fade; ++i) out[frames - 1 - i] *= i / fade;
  return out;
}

export function renderTrack(config,events,track,rate,frames,sample){
  if(track!==3||!config.transitions?.length)return renderPart(config,events,track,rate,frames,sample);
  const out=renderPart(config,events.filter(e=>!e.transition),track,rate,frames,sample);
  const spb=rate*60/config.bpm;
  for(const e of events){
    if(!e.transition)continue;
    const start=Math.round(e.beat*spb),end=Math.min(frames,Math.round((e.beat+e.length)*spb));
    if(end<=start)continue;
    const pcm=transitionPCM(e.transition,rate,end-start);
    for(let j=0;j<pcm.length;j++){
      const x=out[start+j]+pcm[j],excess=Math.abs(x)-.78;
      out[start+j]=excess>0?Math.sign(x)*(.78+excess/(1+5*excess)):x;
    }
  }
  return out;
}

// Advanced scores arrive at the renderer in a uniform timebase. A rest that
// spans a tempo change can occupy a different number of these logical beats.
// Apply the precise stop once, after each core renderer's own ambience.
function renderPart(config, events, track, sampleRate, frames, sample) {
  const kitTones=config.drumKits?.[track];
  const tone=config.kickTones?.[track];
  const instrument=config.instruments?.[track];
  const copy=config.copies?.[track];
  if(copy){
    const {voice,variation}=copy,variations=config.variations.slice();
    variations[voice]=variation;
    // Retain global cut markers but isolate the original voice's own notes.
    events=events.map(e=>e.track===track?{...e,track:voice}:e.track===voice?{...e,track:-1}:e);
    config={...config,variations};
    track=voice;
  }
  const recorded=canPlay(sample);
  if(!instrument&&!config.pro&&!recorded&&track<9)return renderCore(config,events,track,sampleRate,frames,tone,kitTones);
  const spb=sampleRate*60/config.bpm;
  const cuts=new Map(), notes=[];
  for(const e of events){
    if(e.cutAt>0)cuts.set(e.cutAt,e.cutEnd??e.cutAt+1);
    if(e.track===track)notes.push(!instrument&&!recorded&&track<9&&e.cutAt?{...e,cutAt:0}:e);
  }
  if(!notes.length)return new Float32Array(frames);
  const core=config.pro?{...config,genre:styles[config.genre]?.base??config.genre}:config;
  const out=recorded ? renderSample(config,notes,track,sampleRate,frames,sample)
    : instrument==='piano' ? renderPiano(notes,sampleRate,frames,spb)
    : instrument ? renderTone(config,notes,track,sampleRate,frames,instrument)
    : track<9 ? renderCore(core,notes,track,sampleRate,frames,tone,kitTones)
    : renderVoice(config,notes,track,sampleRate,frames);
  if(instrument||recorded||track>=9){
    // Control coincident chord transients and remove DC from imported PCM.
    const pole=lp(sampleRate,12);
    let bias=0;
    for(let i=0;i<out.length;i++){
      bias+=pole*(out[i]-bias);
      const value=out[i]-bias, excess=Math.abs(value)-.42;
      out[i]=excess>0 ? Math.sign(value)*(.42+excess/(1+excess*4.4)) : value;
    }
    const fade=Math.min(frames,Math.ceil(sampleRate*.026));
    for(let j=0;j<fade;j++)out[frames-1-j]*=j/fade;
  }
  const ramp=Math.max(1,Math.round(sampleRate*.004));
  for(const [beat,after] of cuts){
    const start=Math.round(beat*spb);
    if(start>frames)continue;
    for(let j=Math.max(0,start-ramp);j<start;j++)out[j]*=(start-j)/ramp;
    out.fill(0,start,Math.min(frames,Math.round(after*spb)));
  }
  return out;
}
