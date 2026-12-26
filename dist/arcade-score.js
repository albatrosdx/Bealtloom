import {diatonic} from './chords.js';
import {orchestra} from './orchestration.js';

// Rhythm-game scores. Work in sixteenths within a bar and quantize to the
// export clock once, including hi-tech triplets and thirty-second drum rolls.
const PPQ = 960;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mod = (x, n) => (x % n + n) % n;
const pick = (rng, xs) => xs[Math.floor(rng() * xs.length)];
const near = (n, center) => n + 12 * Math.round((center - n) / 12);
function stream(seed, part, take = 0) {
  let state = seed ^ Math.imul(part + 29, 0x85ebca6b) ^ Math.imul(take, 0xc2b2ae35);
  return () => {
    state = (state + 0x9e3779b9) | 0;
    let z = Math.imul(state ^ state >>> 16, 0x21f0aaad);
    z = Math.imul(z ^ z >>> 15, 0x735a2d97);
    return ((z ^ z >>> 15) >>> 0) / 4294967296;
  };
}

const routes = {
  8:  'Build2 Drop6',
  16: 'Intro2 Build2 Drop4 Break2 Build2 Final4',
  24: 'Intro4 Build4 Drop8 Break2 Build2 Final4',
  32: 'Intro4 Verse4 Build4 Drop8 Break2 Build2 Final8',
  48: 'Intro4 Verse8 Build4 Drop8 Break4 Build4 Final12 Outro4',
  64: 'Intro4 Verse8 Build8 Drop12 Break8 Build4 Final16 Outro4',
  80: 'Intro4 Verse16 Build8 Drop16 Break8 Build8 Final16 Outro4',
  96: 'Intro8 Verse16 Build8 Drop16 Break8 Verse8 Build8 Final20 Outro4'
};
export function structure(bars) {
  let start = 0;
  return routes[bars].split(' ').map(segment => {
    const [,name,count] = segment.match(/^([A-Za-z]+)(\d+)$/);
    const section = {name, start, bars: Number(count)};
    start += section.bars;
    return section;
  });
}

// Each row is an articulation pattern, not a string of pitches.
// Freeze a small set of cells for the entire take to give it an identity.
const cells = {
  artcore: {
    leads: [[0,3,4,6,8,12,14], [0,2,3,4,8,10,12,13,14], [0,3,6,8,9,10,12], [0,2,4,5,6,8,11,14]],
    chords: [[0,8],[0,6,12],[0,10],[0,4,10]],
    bass: [[0,6,10],[0,7,10,14],[0,3,8,10],[0,5,10,13]],
    kick: [[0,10],[0,7,10],[0,3,10],[0,8,10]],
    arps: [[0,2,4,7,9,7,4,2],[4,2,0,2,4,7,4,2],[2,4,7,9,7,4,2,0],[7,4,2,0,2,4,7,4]]
  },
  happy: {
    leads: [[0,2,4,7,8,11,14], [0,3,6,8,10,12,14], [0,2,5,6,8,11,12], [0,4,6,8,10,11,12,14]],
    chords: [[0,6,8,14],[2,6,10,14],[0,3,6,10,14],[0,4,8,12,14]],
    bass: [[2,6,10,14],[2,6,10,13,14],[2,5,6,10,14],[1,2,6,10,14]],
    kick: [[0,4,8,12]],
    arps: [[0,4,7,4],[2,4,7,9],[4,7,9,7],[7,2,4,2]]
  },
  hitech: {
    leads: [[0,1,3,6,8,9,10,12,15], [0,2,3,6,7,8,11,14], [0,3,4,5,8,10,11,14], [0,2,4,6,8,9,12,13,14]],
    chords: [[0,3,10],[0,6,8,11],[0,4,7,12],[0,3,6,12,14]],
    bass: [[0,3,6,7,10,12,15],[0,2,5,8,9,11,14],[0,3,4,6,8,11,13],[0,4,6,9,12,13,15]],
    kick: [[0,4,8,12],[0,3,6,10,12],[0,6,8,12,15],[0,4,7,10,14]],
    arps: [[7,0,4,2],[0,7,2,9],[4,2,7,0],[2,7,4,7]]
  }
};
const moods = {
  chill:   {lift:-1,gate:0.88,drive:-0.13},
  bright:  {lift:2,gate:0.76,drive:0.04},
  dream:   {lift:3,gate:0.95,drive:-0.09},
  dark:    {lift:-4,gate:0.68,drive:0.03},
  intense: {lift:1,gate:0.69,drive:0.13},
  wistful: {lift:0,gate:0.94,drive:-0.04}
};

// Harmonic backbone shared by all parts. The second half rephrases
// the first four bars and the final drop returns to the main progression.
function rootsFor(config, sections) {
  const {minor, bars, seed} = config;
  const random = stream(seed, 5);
  const color = minor ? 5 : 3;
  const dominant = minor ? 6 : 4;
  const relative = minor ? 2 : 5;
  const sub = minor ? 3 : 1;
  const turn = minor ? 4 : 2;
  const verse = [0, pick(random,[relative,sub,color]), dominant, pick(random,[relative,turn])];
  const bridge = [relative, dominant, sub, color];
  const drop = pick(random,[
    [color, dominant, 0, relative], [0, dominant, relative, color],
    [relative, color, 0, dominant], [0, color, relative, dominant]
  ]);
  const build = [sub, color, relative, dominant];
  const sequence = [];
  for (const section of sections) {
    const {name} = section;
    const path = name === 'Build' ? build : name === 'Break' ? bridge :
      name === 'Verse' || name === 'Outro' ? verse : drop;
    for (let j=0; j<section.bars; ++j) {
      let degree = path[j%4];
      if (j%8 === 6) degree = pick(random,[sub,relative,0].filter(d=>d!==path[1]));
      if (j%8 === 7 || name === 'Build' && j === section.bars-1) degree = dominant;
      if (name === 'Intro' && j === 0) degree = 0;
      sequence.push(degree);
    }
  }
  sequence[bars-2] = dominant;
  sequence[bars-1] = 0;
  return sequence;
}

// An opening gesture, recovery after a leap, smaller passing gestures, and
// an answering phrase. Downbeats are harmonized after the contour is chosen.
function gesture(random, direction) {
  const path = [0, direction * pick(random,[1,2,2,3,4])];
  for (let i=2; i<16; i++) {
    const prev = path.at(-1);
    const last = prev - path.at(-2);
    const move = Math.abs(prev) >= 4 || Math.abs(last) >= 3 ? -Math.sign(prev || last)
      : pick(random,[-2,-1,-1,1,1,2]);
    path.push(clamp(prev+move,-4,4));
  }
  return path;
}
function voicing(degrees, pitch, center, prev) {
  let best, cost = Infinity;
  for (let i=0; i<3; ++i) {
    const inverted = degrees.slice(i).concat(degrees.slice(0,i).map(x=>x+7)).map(pitch);
    const shift = 12*Math.round((center-(inverted[0]+inverted[2])/2)/12);
    const notes = inverted.map(x=>x+shift);
    const motion = prev ? notes.reduce((sum,x,j)=>sum+Math.abs(prev[j]-x),0) : 0;
    const score = motion + Math.abs(notes[1]-center)*1.7;
    if (score<cost) {best=notes; cost=score}
  }
  return best;
}

export function composeArcade(config) {
  const {genre, mood, seed, key, minor, variations=[], bars, bpm, complexity=7} = config;
  const style=cells[genre], art=genre==='artcore', happy=genre==='happy', tech=genre==='hitech';
  const {lift,gate,drive}=moods[mood]||moods.intense;
  const density=clamp(complexity/10+drive,0.05,1);
  const sections=structure(bars);
  const roots=rootsFor(config,sections);
  const scale=minor ? [0,2,3,5,7,8,10]: [0,2,4,5,7,9,11];
  const pitch=d=>60+key+12*Math.floor(d/7)+scale[mod(d,7)];
  const [lead,keys,bass,kit,arp]=Array.from({length:5},(_,i)=>stream(seed,i,variations[i]));
  // A fresh take advances its own opening pattern even when two independent
  // random draws land on the same cell. No part reads another part's RNG.
  const variant=(i,pool)=>pool[mod(Math.floor(stream(seed,10+i)()*pool.length)+(variations[i]||0),pool.length)];
  const phrase=(i,r,pool)=>[variant(i,pool),pick(r,pool),pick(r,pool),pick(r,pool)];
  const melodies=phrase(0,lead,style.leads);
  const chords=phrase(1,keys,style.chords);
  const low=phrase(2,bass,style.bass);
  const beats=phrase(3,kit,style.kick);
  const arps=phrase(4,arp,style.arps);
  const hat=variant(3,[2,6,10,14]);
  const keyCenter=60+Math.round(lift/2)+pick(keys,[-2,0,2]);
  const direction=lead()<0.5 ? -1: 1;
  const theme=[direction,-direction,-direction,direction].map(dir=>gesture(lead,dir));
  const extras=config.layers>=1?orchestra(config,pitch,stream,lift,density):null;
  const events=[];
  let previousChord;
  for (const [idx,section] of sections.entries()) {
    const {name,start,bars:count}=section;
    const intro=name==='Intro', verse=name==='Verse', build=name==='Build';
    const quiet=name==='Break', finale=name==='Final', drop=name==='Drop'||finale;
    let lastLead;
    for (let i=0; i<count; ++i) {
      const bar=start+i, final=bar===bars-1;
      const preDrop=build && i===count-1;
      const stop=preDrop || bar===bars-2;
      const cut=stop ? 12: tech && i%4===3 && drop ? 14: 16;
      const fill=i%4===3 || i===count-1;
      const phase=(i%2)+(verse || quiet ? 2: 0);
      const root=roots[bar];
      const attack=drop||intro;
      const energy=quiet ? 0.65: build ? 0.78+0.2*(i+1)/count:finale ? 1.06: attack||final ? 1: 0.88;
      // Section-ending cuts apply to all parts, even sustained notes.
      function hit(track, step, length, note, velocity) {
        if(step>=cut)return;
        const tick=Math.round(step*PPQ/4);
        const end=Math.round(Math.min(cut,step+length)*PPQ/4);
        if(end<=tick)return;
        const event={track,beat:bar*4+tick/PPQ,length:(end-tick)/PPQ,note,
          velocity:clamp(velocity*energy,0.05,1)};
        if(stop)event.cutAt=bar*4+3;
        events.push(event);
        return event;
      }
      extras?.({hit,i,count,name,root,cut,stop,fill,final});
      if (final) {
        hit(0,0,10,near(pitch(0),75),0.98);
        for(const d of [0,2,4])hit(1,0,12,near(pitch(d),61),0.60);
        hit(2,0,9,near(pitch(0),38),0.94);
        hit(3,0,2,36,1); hit(3,0,9,49,0.60);
        hit(4,0,6,near(pitch(4),77),0.52);
        continue;
      }

      // Motifs repeat every two measures. The last two beats of a phrase
      // are the answer, with breaks for long holds and a different ending
      // every other cycle. The final refrain returns in a higher register.
      let steps=melodies[phase].slice();
      if(quiet)steps=i%2 ? [0,6,8,12]: [0,4,8];
      else if(build)steps=preDrop ? [0,4,6,8,9,10,11]: i%2 ? [0,2,4,6,8,12,14]: [0,4,8,10,12];
      else if(i%4===3)steps=steps.filter(x=>x<12).concat(i%8===7 ? [12]: [12,14]);
      else if(drop&&i%4===2&&density>0.55)steps=steps.filter(x=>x<12).concat([12,13,14,15]);
      if(density<0.38&&!build&&!quiet)steps=steps.filter((s,j)=>s%4===0||j===1||s===14);
      if(tech&&drop&&density>0.48&&i%4===1)steps=steps.filter(s=>s<8).concat([8,28/3,32/3,12,40/3,44/3]);
      const home=73+lift+(drop ? 2: 0)+(finale&&i>=count/2 ? 3: 0)-(quiet ? 4: 0);
      const triad=[root,root+2,root+4];
      const anchor=triad.map(d=>d+7*Math.round((home-pitch(d))/12))
        .sort((a,b)=>Math.abs(pitch(a)-home)-Math.abs(pitch(b)-home))[0];
      let previous;
      for(let j=0;j<steps.length;j++) {
        const s=steps[j],gap=(steps[j+1]??cut)-s;
        const strong=s===0||s===8||gap>=4;
        let delta=theme[phase][j];
        if(i%4>=2&&s>=8)delta=-delta;
        if(i%8>=4&&s>=12)delta+=direction;
        if(build)delta=Math.floor(i*4/count)-2+Math.floor(s/4);
        if(preDrop&&s>=8)delta=s-8;
        if(tech&&i%4===1&&s>=8)delta=mod(j,3)===1 ? -3: 1;
        let d=anchor+delta;
        if (strong) {
          const options=[0,1,-1,2,-2].map(n=>d+n).filter(n=>[0,2,4].includes(mod(n-root,7)));
          d=options.find(n=>n!==previous&&pitch(n)>=63&&pitch(n)<=86)??options[0];
        }
        previous=d;
        // Fold register changes toward the last attack when the contour
        // would otherwise jump more than an octave. Reset at section
        // boundaries so the refrain retains its exact opening interval.
        let note=pitch(d);
        if(note>86)note-=12;
        if(note<63)note+=12;
        if(lastLead!==undefined&&Math.abs(note-lastLead)>12)note+=12*Math.sign(lastLead-note);
        lastLead=note;
        const articulation=gap>=4 ? 0.94: tech ? 0.68: gate;
        hit(0,s,gap*articulation,note,(strong ? 0.88: 0.74)+lead()*0.065);
      }

      // Sustained ensemble swells, syncopated brass, or gated chord punches.
      const notes=voicing(triad,pitch,keyCenter+(drop ? 1: 0),previousChord);
      previousChord=notes;
      const stabs=quiet||build&&!preDrop ? [0]: preDrop ? [0,4,8]: chords[phase];
      stabs.forEach((s,j)=>{
        const gap=(stabs[j+1]??cut)-s;
        const len=stabs.length===1 ? 0.94*gap:art ? 0.88*gap:Math.min(gap*0.80,happy ? 2.8: 1.45);
        for(const n of notes)hit(1,s,len,n,(art ? 0.49: 0.55)+keys()*0.04);
      });

      // The hardcore bass leaves the kicks clear. Breakbeat patterns push
      // into syncopated kicks; hi-tech alternates sub notes and octave jabs.
      const rootBass=near(pitch(root),38);
      const line=quiet ? [0]: build ? [0,8]: low[phase].slice();
      if(!quiet&&!build&&density>0.69&&fill&&!line.includes(15))line.push(15);
      line.forEach((s,j)=>{
        const gap=(line[j+1]??cut)-s;
        let n=rootBass;
        if(s===15&&fill)n=near(pitch(roots[bar+1]),39);
        else if(j>0&&(tech&&s%2===1||bass()<density*0.26))n=bass()<0.62 ? rootBass+12: near(pitch(root+4),42);
        const length=quiet ? 9: build ? 5: happy ? Math.min(1.94,gap*0.92): gap*(tech ? 0.83: 0.94);
        hit(2,s,length,n,0.79+bass()*0.07);
      });

      // Kit. Drum rolls accelerate by subdivision while keeping the last
      // beat silent. The crash also cues the synth's pre-drop noise swell.
      if(i===0&&(intro||drop||verse)){
        const crash=hit(3,0,6,49,drop ? 0.58: 0.43);
        if(drop&&sections[idx-1]?.name==='Build')crash.riser=Math.min(8,sections[idx-1].bars*4);
      }
      if(quiet) {
        if(i%2===0)hit(3,0,1.8,36,0.78);
        if(i>=count/2) {
          hit(3,8,1.2,38,0.59);
          for(const s of [2,6,10,14])hit(3,s,0.65,42,0.37);
        }
      } else if(build||stop) {
        const progress=(i+1)/count;
        for(const s of (stop ? [0,4]: [0,4,8,12]))hit(3,s,1.3,36,0.88);
        for(let s=0;s<cut;) {
          const increment=stop ? (s<8 ? 1: density>0.52 ? 0.5: 1): progress<0.5 ? 4: progress<0.8 ? 2: 1;
          hit(3,s,increment*0.73,38,0.43+0.18*progress+0.20*s/cut+(s%4===0 ? 0.11: 0));
          s+=increment;
        }
        if(!stop)for(const s of [2,6,10,14])hit(3,s,1.3,46,0.42);
      } else {
        const kicks=tech&&i%4===0 ? [0,4,8,12]: beats[phase];
        for(const s of kicks)hit(3,s,1.5,36,(s===0 ? 0.96: 0.89)+kit()*0.035);
        for(const s of [4,12])hit(3,s,fill ? 0.9: 1.2,happy ? 39: 38,0.84+kit()*0.06);
        if(art&&density>0.38)hit(3,kit()<0.5 ? 7: 9,0.6,38,0.34);
        if(fill&&density>0.28) {
          for(const s of [13,14,15])hit(3,s,0.8,s===14 ? 45: 38,0.52+0.11*(s-13));
        }
        for(let s=0;s<cut;++s) {
          if(s%4===0&&(happy||density<0.47))continue;
          if(s%2&&(!attack||kit()>density*0.48))continue;
          const n=s===hat ? 46: finale&&s%4===2 ? 51: 42;
          hit(3,s,n===42 ? 0.65: 1.55,n,(s%2 ? 0.28: s%4===2 ? 0.47: 0.38)+kit()*0.045);
        }
      }

      // A separate answering line. Artcore has sweeping piano cascades;
      // hi-tech has short glitch bursts, happy hardcore has bright plucks.
      const order=arps[phase];
      const base=near(pitch(root),art ? 66: 69);
      const step=quiet ? 4: build&&i<count/2 ? 2: density>0.59&&attack ? 1: 2;
      for(let s=0;s<cut;s+=step) {
        if(tech&&Math.floor(s/4)%2===0&&s%4<2)continue;
        if(happy&&step===1&&s%4===0)continue;
        if(verse&&density<0.4&&s%4===0)continue;
        const j=Math.floor(s/step);
        const d=order[mod(fill ? order.length-1-j:j,order.length)];
        const n=base+pitch(root+d)-pitch(root);
        hit(4,s,Math.min(step*0.79,2.7),n,(s%4===0 ? 0.51: 0.40)+arp()*0.07);
      }
    }
  }
  events.sort((a,b)=>a.beat-b.beat||a.track-b.track||a.note-b.note);
  return {harmony:diatonic(roots,pitch),events,sections,bars,duration:bars*240/bpm};
}
