import {applyCopies} from './parts.js';
import {direct} from './director.js';
import {styles as stageStyles} from './styles.js';
import {isArcade} from './project.js';
import {composeArcade} from './arcade-score.js';

// A score lives in beats. All instruments share a harmonic plan, but have
// independent random streams so a new take never edits another track.
function random(seed, stream, take = 0) {
  let state = seed ^ Math.imul(stream + 1, 0x45d9f3b) ^ Math.imul(take, 0x9e3779b1);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ state >>> 15, state | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

const pick = (r, list) => list[Math.floor(r() * list.length)];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const mod = (n, m) => ((n % m) + m) % m;
const nearby = (note, center) => note + 12 * Math.round((center - note) / 12);
const plans = {
  8:  [['Verse', 4], ['Chorus', 4]],
  16: [['Intro', 4], ['Verse', 4], ['Chorus', 4], ['Outro', 4]],
  24: [['Intro', 4], ['Verse', 8], ['Chorus', 8], ['Outro', 4]],
  32: [['Intro', 4], ['Verse', 8], ['Build', 4], ['Chorus', 8], ['Break', 4], ['Outro', 4]],
  48: [['Intro', 4], ['Verse', 8], ['Build', 4], ['Chorus', 8], ['Break', 4], ['Verse', 8], ['Chorus', 8], ['Outro', 4]],
  64: [['Intro', 4], ['Verse', 8], ['Build', 4], ['Chorus', 8], ['Break', 8], ['Verse', 8], ['Build', 4], ['Chorus', 16], ['Outro', 4]]
};

// Lift is measured in semitones, swing in fractions of a beat.
const moods = {
  chill:    { lift: -1, energy: -.08, swing: .066, gate: .87 },
  bright:   { lift:  2, energy:  .07, swing: .024, gate: .73 },
  dream:    { lift:  3, energy: -.12, swing: .018, gate: .96 },
  dark:     { lift: -4, energy:  .01, swing: .032, gate: .8 },
  intense:  { lift:  1, energy:  .15, swing: 0,    gate: .67 },
  wistful:  { lift:  0, energy: -.04, swing: .048, gate: .91 }
};

// Diatonic degrees, zero based. Each four-bar phrase has its own route
// through tonic, predominant and turnaround functions.
function harmony(config, sections) {
  const { seed, minor, mood, bars } = config;
  const r = random(seed, 5);
  const shade = ['dark', 'wistful'].includes(mood);
  const color = minor ? (shade ? 3 : 2) : (shade ? 5 : 3);
  const turn = minor ? [4, 6, 6, 3] : [4, 4, 3, 1];
  function phrase(first) {
    const path = [first];
    for (const choices of [
      [color, color, 3, 4, 5, 2, 0],
      [5, 3, color, minor ? 2 : 1, 0],
      turn
    ]) {
      path.push(pick(r, choices.filter(d => d !== path.at(-1) && d !== path[0])));
    }
    return path;
  }
  const main = phrase(0);
  const hook = phrase(pick(r, minor ? [5, 2, 0] : [3, 5, 0]));
  const middle = phrase(color);
  const roots = [];
  for (const { name, bars: count } of sections) {
    const path = name === 'Chorus' ? hook : name === 'Build' || name === 'Break' ? middle : main;
    for (let i = 0; i < count; i += 4) {
      const loop = path.slice();
      if (i % 8 === 4) loop[3] = pick(r, turn.filter(d => d !== loop[2] && d !== loop[0]));
      if (roots.at(-1) === loop[0]) roots[roots.length - 1] = pick(r, turn.filter(d => d !== loop[0] && d !== roots.at(-2)));
      roots.push(...loop);
    }
  }
  roots[bars - 2] = pick(r, turn.filter(d => d !== roots[bars - 3]));
  roots[bars - 1] = 0;
  return roots;
}

// Rhythms use sixteenth positions within a measure. Pairs of bars form
// a call and response. Shorter and longer figures share strong accents.
const styles = {
  lofi: {
    lead: [[0, 3, 6, 8, 12], [0, 4, 7, 10, 14], [0, 2, 6, 11], [2, 5, 8, 12, 14], [0, 6, 8, 10, 13]],
    keys: [[0, 10], [0, 7], [0, 6, 12], [0, 11], [0, 6, 14]],
    bass: [[0, 7, 10], [0, 6, 12], [0, 8, 14], [0, 10, 13]],
    kick: [[0, 7, 10], [0, 6, 10], [0, 8, 11], [0, 3, 10]],
    arp: [[6, 10, 12], [3, 6, 12, 14], [8, 10, 14], [6, 7, 12, 14]]
  },
  edm: {
    lead: [[0, 3, 6, 8, 11, 14], [0, 2, 6, 10, 12, 14], [0, 2, 4, 7, 10, 14], [2, 3, 6, 8, 10, 14], [0, 4, 6, 8, 12, 15]],
    keys: [[0, 6, 10, 14], [0, 3, 6, 8, 11, 14], [0, 6, 8, 14], [0, 3, 6, 10, 12]],
    bass: [[2, 6, 10, 14], [2, 5, 6, 10, 14], [2, 6, 9, 10, 14], [2, 6, 10, 13, 14]],
    kick: [[0, 4, 8, 12]],
    arp: [[0, 2, 4, 6, 8, 10, 12, 14], [2, 3, 6, 7, 10, 11, 14, 15], [0, 3, 6, 8, 11, 14]]
  },
  chip: {
    lead: [[0, 2, 4, 6, 9, 10, 12, 14], [0, 1, 3, 6, 8, 10, 12], [0, 3, 4, 6, 8, 9, 12, 14], [0, 2, 3, 6, 8, 11, 14]],
    keys: [[0, 4, 8, 12], [0, 6, 12], [0, 6, 8, 14], [0, 4, 10, 12]],
    bass: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 3, 4, 7, 8, 10, 12, 15], [0, 2, 6, 8, 10, 14]],
    kick: [[0, 6, 8, 14], [0, 3, 8, 10], [0, 4, 8, 12]],
    arp: [[0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14], [2, 3, 4, 5, 10, 11, 12, 13], [0, 1, 2, 3, 6, 7, 8, 9, 10, 11, 14, 15]]
  }
};

function motif(r, cells, density) {
  let steps = pick(r, cells).slice();
  if (density < .4) steps = steps.filter((_, j) => j % 2 === 0 || j === 1);
  if (density > .64) {
    const gaps = steps.filter((s, j) => (steps[j + 1] ?? 16) - s > 2);
    if (gaps.length) steps.push(pick(r, gaps) + 2);
    steps.sort((a, b) => a - b);
  }
  // Reuse this contour over different harmonies. A controlled leap is
  // followed by stepwise motion back toward the center of the phrase.
  const contour = [0];
  let move = 0;
  while (contour.length < steps.length) {
    const previous = contour.at(-1);
    move = Math.abs(move) >= 3 || Math.abs(previous) >= 3
      ? -Math.sign(previous || move)
      : pick(r, [-3, -2, -1, -1, 1, 1, 2, 3]);
    contour.push(clamp(previous + move, -4, 4));
  }
  return { steps, contour, offset: pick(r, [-2, -1, 0, 1, 2]) };
}

function voicing(chord, target, previous) {
  // Choose the inversion that keeps common tones and minimizes hand travel.
  let best, cost = Infinity;
  for (let i = 0; i < chord.length; i++) {
    const inversion = chord.slice(i).concat(chord.slice(0, i).map(n => n + 12));
    const mid = (inversion[0] + inversion.at(-1)) / 2;
    const shift = 12 * Math.round((target - mid) / 12);
    const notes = inversion.map(n => n + shift);
    const travel = previous ? notes.reduce((sum, n, j) => sum + Math.abs(n - previous[j]), 0) : 0;
    const score = Math.abs(mid + shift - target) * 2 + travel;
    if (score < cost) { best = notes; cost = score; }
  }
  return best;
}

export function compose(config) {
  return applyCopies(config,generate(config));
}
function generate(config) {
  if(config.pro&&stageStyles[config.genre])return direct(config);
  if(isArcade(config.genre))return composeArcade(config);
  const { seed, variations = [], genre, bpm, bars, key, minor, complexity = 5 } = config;
  const style = styles[genre];
  const mood = moods[config.mood] ?? moods.chill;
  const lofi = genre === 'lofi', edm = genre === 'edm', chip = genre === 'chip';
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const pitch = degree => 60 + key + 12 * Math.floor(degree / 7) + scale[mod(degree, 7)];
  const [lead, keys, bass, drums, arp] = Array.from({ length: 5 }, (_, i) => random(seed, i, variations[i] ?? 0));
  let cursor = 0;
  const sections = plans[bars].map(([name, count]) => {
    const section = { name, start: cursor, bars: count };
    cursor += count;
    return section;
  });
  const roots = harmony(config, sections);
  const density = clamp(complexity / 10 + mood.energy, .06, 1);
  const themes = Array.from({ length: 6 }, () => motif(lead, style.lead, density));
  // Rotate a signature figure on each take, even if the random generator
  // happens to pick the same bass rhythm or drum groove twice.
  function alternate(track, options) {
    const initial = Math.floor(random(seed, track + 6)() * options.length);
    return options[mod(initial + (variations[track] ?? 0), options.length)];
  }
  const patterns = (r, pool) => Array.from({ length: 4 }, () => pick(r, pool));
  const stabs = patterns(keys, style.keys);
  stabs[0] = alternate(1, style.keys);
  const keyCenter = 61 + mood.lift * .5 + pick(keys, [-2, 0, 2]);
  let previousChord;
  const groove = patterns(bass, style.bass);
  groove[0] = alternate(2, style.bass);
  const kicks = patterns(drums, style.kick);
  kicks[0] = alternate(3, style.kick);
  const hatAccent = alternate(3, [2, 10, 6, 14]);
  const figures = patterns(arp, style.arp);
  const order = alternate(4, [[0, 2, 1, 2], [2, 1, 0, 1], [1, 2, 3, 0], [3, 2, 1, 0], [0, 1, 2, 1]]);
  const swing = lofi ? mood.swing : 0;
  const events = [];
  const ppq = 480;
  // Warp the second eighth of each beat, also moving inner subdivisions.
  const warp = beat => beat + swing * (1 - Math.abs(2 * (beat % 1) - 1));
  function play(track, bar, step, length, note, velocity, delay = 0) {
    const offset = bar * 4;
    const start = Math.round((offset + warp(step / 4) + delay) * ppq);
    const end = Math.round((offset + warp(Math.min(16, step + length) / 4)) * ppq);
    if (end <= start) return;
    events.push({ track, beat: start / ppq, length: (end - start) / ppq, note, velocity: clamp(velocity, .05, 1) });
  }

  for (const section of sections) {
    const { name, start, bars: count } = section;
    const intro = name === 'Intro', outro = name === 'Outro', chorus = name === 'Chorus';
    const build = name === 'Build', quiet = name === 'Break';
    for (let i = 0; i < count; i++) {
      const bar = start + i, final = bar === bars - 1;
      const thin = quiet || (intro && i < 2) || (outro && i >= count - 2);
      const gain = 1 + mood.energy * .53 + (chorus ? .08 : thin ? -.12 : build ? .08 * i / count : 0);
      const pair = (chorus ? 2 : 0) + i % 2;
      const root = roots[bar];
      const chord = [0, 2, 4, 6].map(d => pitch(root + d));
      const home = nearby(pitch(0), 72);
      const cadence = i % 4 === 3;
      // Melody. Keep structural notes in the chord, allow unaccented
      // diatonic passing tones, and answer each two-bar figure.
      const theme = themes[quiet || build ? 4 + i % 2 : pair];
      const center = 71 + mood.lift + theme.offset + (chorus ? 3 : 0) - (quiet ? 2 : 0);
      let steps = theme.steps.slice();
      if (thin) steps = steps.filter((_, j) => j % 2 === 0 || j === 1);
      if (i === 0) steps[0] = 0;
      if (cadence) steps = steps.filter(s => s < 13);
      if (final) steps = [0];
      const tones = lofi ? [0, 2, 4, 6] : [0, 2, 4];
      const anchor = tones.map(t => root + t + 7 * Math.round((center - pitch(root + t)) / 12))
        .sort((a, b) => Math.abs(pitch(a) - center) - Math.abs(pitch(b) - center))[0];
      let previous;
      for (let j = 0; j < steps.length; j++) {
        const s = steps[j];
        const gap = (steps[j + 1] ?? 16) - s;
        let degree = anchor + theme.contour[j];
        if (i % 4 >= 2 && j === steps.length - 1) degree += cadence ? -1 : 1;
        const strong = s % 8 === 0 || gap >= 4 || j === 0;
        if (strong) {
          const choices = [0, 1, -1, 2, -2].map(d => degree + d).filter(d => tones.includes(mod(d - root, 7)));
          degree = choices.find(d => d !== previous && pitch(d) >= 62 && pitch(d) <= 84) ?? choices[0];
        }
        const note = final ? home : pitch(degree);
        previous = degree;
        const gate = final ? .89 : mood.gate * (chip ? .86 : 1) * (.94 + .08 * lead());
        const velocity = (.71 + .10 * lead() + (s % 4 === 0 ? .066 : 0)) * gain;
        play(0, bar, s, gap * gate, note < 62 ? note + 12 : note > 84 ? note - 12 : note, velocity, lofi && s ? lead() * .022 : 0);
      }

      // Chord voicings change without altering harmonic roots or other takes.
      const notes = voicing(chord.slice(0, lofi ? 4 : 3), keyCenter + (chorus ? 1 : 0), previousChord);
      previousChord = notes;
      const hits = thin || final || density < .18 && pair % 2 ? [0] : stabs[pair];
      for (let j = 0; j < hits.length; j++) {
        const s = hits[j], gap = (hits[j + 1] ?? 16) - s;
        const duration = hits.length === 1 ? 14.5 : gap * (lofi ? .82 : chip ? .51 : .66);
        const velocity = (.48 + keys() * .08 + (s === 0 ? .058 : 0)) * gain;
        notes.forEach((note, n) => play(1, bar, s, duration, note, velocity * (.92 + keys() * .1), lofi ? n * (.012 + keys() * .008) : 0));
      }

      // Mostly roots, with octave echoes, fifths and a brief pickup to
      // the next root. EDM leaves the downbeats clear for the bass drum.
      const bassLine = thin || final ? [0] : groove[pair].slice();
      if (!thin && !final && density > .68 && bassLine.at(-1) < 14) bassLine.push(14);
      const bottom = nearby(chord[0], 38);
      for (let j = 0; j < bassLine.length; j++) {
        const s = bassLine[j], gap = (bassLine[j + 1] ?? 16) - s;
        let note = bottom;
        if (j && s >= 13 && bass() < .54) {
          note = nearby(pitch(roots[bar + 1] + pick(bass, [-1, 1])), 39);
        } else if (j && (chip ? j % 2 : bass() < density * .69)) {
          note = bottom < 40 && bass() < .55 ? bottom + 12 : nearby(chord[2], 41);
        }
        play(2, bar, s, bassLine.length === 1 ? 13.5 : gap * (edm ? .44 : chip ? .75 : .82), note, (.72 + bass() * .10 + (j === 0 ? .06 : 0)) * gain);
      }

      // Kick and backbeat are anchored, with shuffle, ghost notes, fills
      // and louder phrasing on section entrances.
      const kick = final || quiet ? [0] : thin ? [0, 8] : kicks[pair];
      for (const s of kick) play(3, bar, s, 1.75, 36, (.88 + drums() * .07 + (s ? 0 : .052)) * gain);
      if (chorus && i === 0 || final) play(3, bar, 0, 6, 49, final ? .37 : .48);
      if (!final) {
        const backbeat = edm ? 39 : 38;
        for (const s of thin ? [4] : [4, 12]) play(3, bar, s, s === 12 ? .9 : 1.6, backbeat, (.74 + drums() * .08) * gain, lofi ? .025 : 0);
        if (!thin && drums() < density * .67) play(3, bar, 7, .75, 38, .31 + drums() * .09);
        const fill = (build || cadence) && !thin && density > .29;
        if (fill) {
          for (const s of (build && cadence || density > .8) ? [13, 14, 15] : [14, 15]) {
            play(3, bar, s, .8, 38, (.38 + (s - 13) * .15) * gain);
          }
        }
        for (let s = 0; s < 16; s++) {
          if (s % 2 && (thin || drums() > (density - .26) * (chip ? .86 : .56))) continue;
          if (s % 4 === 0 && (thin || edm && density < .7)) continue;
          if (fill && s >= 14) continue;
          const open = s % 4 === 2 && !thin && (edm ? s !== hatAccent : s === 14 && drums() < .61);
          const vel = (s % 2 ? .28 : s % 4 ? .46 : .39) + drums() * .10;
          play(3, bar, s, open ? 1.7 : .65, open ? 46 : 42, vel * gain, lofi ? drums() * .015 : 0);
        }
      }

      // The auxiliary voice answers the lead in sparse sections. Chip
      // uses rapid broken triads, Lo-Fi a more distant upper register.
      const figure = figures[pair];
      const arpeggio = final ? [2, 4, 6] : thin || density < .25 ? figure.filter((_, j) => j % 2 === 0) : figure;
      const base = nearby(chord[0], 69);
      for (let j = 0; j < arpeggio.length; j++) {
        const s = arpeggio[j], gap = (arpeggio[j + 1] ?? 16) - s;
        const tone = final ? j : order[j % 4];
        const interval = tone === 3 && !lofi ? 12 : chord[tone] - chord[0];
        const velocity = ((lofi ? .37 : .43) + arp() * .10 + (j ? 0 : .05)) * gain;
        play(4, bar, s, Math.min(gap * .79, lofi ? 2.6 : 1.3), base + interval, velocity);
      }
    }
  }
  events.sort((a, b) => a.beat - b.beat || a.track - b.track || a.note - b.note);
  return { events, sections, bars, duration: bars * 240 / bpm };
}
