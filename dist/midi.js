import {instruments} from './parts.js';
import {styles} from './styles.js';
import {partCount} from './project.js';
// Standard MIDI File format 1. Timing and section markers live on the conductor track.
const PPQ = 960;
const names = ['Melody', 'Chords', 'Bass', 'Drums', 'Arpeggio', 'Violin', 'Synth', 'String Ensemble', 'Percussion', 'Electric Guitar','Grand Piano','Choir','Supersaw','Brass','Cello','Music Box','Pipe Organ','Taiko','Shamisen','Glitch','Timpani','Vocal Chop','Pad','FX'];
const channels = [0, 1, 2, 9, 3, 4, 5, 6, 9, 7, 8, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6]; // Channel 10 uses General MIDI percussion.
const programs = {
  artcore: [0, 48, 38, 0, 10, 40, 81, 48, 0], // Piano, strings, synth bass, music box
  happy: [81, 62, 38, 0, 80, 40, 81, 48, 0],
  hitech: [80, 81, 39, 0, 87, 40, 81, 48, 0],
  lofi: [4, 5, 35, 0, 11],     // Electric pianos, fretless bass, vibraphone
  edm:  [81, 89, 38, 0, 80],   // Saw lead, warm pad, synth bass, square lead
  chip: [80, 81, 39, 0, 80],   // Square lead, saw, synth bass, square lead
};
const majorFifths = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const encoder = new TextEncoder();

function vlq(value) {
  const bytes = [value & 127];
  while ((value >>>= 7)) bytes.unshift(128 | (value & 127));
  return bytes;
}

function track(name, end, fill) {
  const bytes = [];
  let previous = 0;
  function emit(tick, ...data) {
    bytes.push(...vlq(tick - previous), ...data);
    previous = tick;
  }
  function text(tick, type, string) {
    const encoded = encoder.encode(string);
    emit(tick, 0xff, type, ...vlq(encoded.length));
    for (const byte of encoded) bytes.push(byte);
  }
  text(0, 0x03, name);
  fill(emit, text);
  emit(end, 0xff, 0x2f, 0);
  return bytes;
}

function noteMessages(events, end) {
  const notes = [];
  const last = new Map();
  for (const {beat, length, note, velocity} of events) {
    const start = Math.max(0, Math.round(beat * PPQ));
    if (start >= end || length <= 0 || velocity <= 0) continue;
    const stop = Math.min(end, Math.max(start + 1, Math.round((beat + length) * PPQ)));
    const volume = Math.max(1, Math.min(127, Math.round(velocity * 127)));
    // Collapse unisons. A stale note-off must never silence a later attack.
    const prev = last.get(note);
    if (prev && prev.start === start) {
      prev.stop = Math.max(prev.stop, stop);
      prev.volume = Math.max(prev.volume, volume);
      continue;
    }
    if (prev && prev.stop > start) prev.stop = start;
    const item = {start, stop, note, volume};
    notes.push(item);
    last.set(note, item);
  }
  // At a shared tick send releases before attacks.
  return notes.flatMap(n => [[n.start, 0x90, n.note, n.volume], [n.stop, 0x80, n.note, 0]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

export function encodeMidi(config, song, levels, title) {
  const end = song.bars * 4 * PPQ;
  const tempo = Math.round(60000000 / (song.tempos?.[0]?.bpm??config.bpm));
  const fifths = majorFifths[(config.key + (config.minor ? 3 : 0)) % 12];
  const tracks = [track(title || 'Beatloom', end, (emit, text) => {
    emit(0, 0xff, 0x51, 3, tempo >>> 16, (tempo >>> 8) & 255, tempo & 255);
    emit(0, 0xff, 0x58, 4, 4, 2, 24, 8); // 4/4
    emit(0, 0xff, 0x59, 2, fifths & 255, config.minor ? 1 : 0);
    const markers=[
      ...song.sections.map(s=>({beat:s.start*4,name:s.name})),
      ...(song.tempos??[]).slice(1),
      ...(song.modulations??[])
    ];
    for (const m of markers.sort((a,b)=>a.beat-b.beat)){
      const tick=Math.round(m.beat*PPQ);
      if(m.name)text(tick,0x06,m.name);
      else if(m.bpm){
        const value=Math.round(60000000/m.bpm);
        emit(tick,0xff,0x51,3,value>>>16,(value>>>8)&255,value&255);
      }else{
        const key=(config.key+(config.minor?3:0)+m.semitones+120)%12;
        emit(tick,0xff,0x59,2,majorFifths[key]&255,config.minor?1:0);
      }
    }
  })];

  const count=partCount(config);
  const patches=[...programs[styles[config.genre]?.base??config.genre],30,0,52,81,61,42,10,19,116,106,98,47,54,89,96];
  names.slice(0,count).forEach((name, i) => {
    const voice=config.copies?.[i]?.voice??i;
    const instrument=instruments[config.instruments?.[i]];
    const channel = channels[voice];
    const gain = Math.min(1, Math.max(0, levels[i]));
    tracks.push(track(name, end, emit => {
      // The two percussion parts have disjoint key sets but share GM
      // channel 10. A second CC7 or program change would affect both.
      const sharedKit=channel===9&&count>5;
      // A separate port carries parts beyond the 16 physical MIDI channels.
      if(config.copies?.[i])emit(0,0xff,0x21,1,i+2);
      else if(count>16)emit(0,0xff,0x21,1,i>=17?1:0);
      if(voice!==8||config.copies?.[i]){
        emit(0, 0xc0 | channel, instrument?.program??patches[voice]);
        emit(0, 0xb0 | channel, 7, sharedKit?127:Math.round(Math.sqrt(gain)*127));
      }
      if(!gain)return;
      const events=song.events.filter(e=>e.track===i).map(e=>
        sharedKit?{...e,velocity:e.velocity*Math.sqrt(gain)}:e);
      for (const [tick, status, note, velocity] of noteMessages(events, end)) {
        emit(tick, status | channel, note, velocity);
      }
    }));
  });

  const file = new Uint8Array(14 + tracks.reduce((size, bytes) => size + 8 + bytes.length, 0));
  const view = new DataView(file.buffer);
  file.set(encoder.encode('MThd'));
  view.setUint32(4, 6);
  view.setUint16(8, 1);
  view.setUint16(10, tracks.length);
  view.setUint16(12, PPQ);
  let offset = 14;
  for (const bytes of tracks) {
    file.set(encoder.encode('MTrk'), offset);
    view.setUint32(offset + 4, bytes.length);
    file.set(bytes, offset + 8);
    offset += 8 + bytes.length;
  }
  return file;
}
