import {composeArcade} from './arcade-score.js';
import {styles,axes,moves as moveLabels} from './styles.js';
import {secondsAt} from './time.js';
import {writeColors} from './colors.js';

// A style combines several independent choices. The original nine voices
// supply the harmony; the kit, bass, featured solo and ensemble rotate around it.
const profiles={
  // Lead soloist and reply, foreground voices, kick and backbeat grids, bass attacks.
  artcore: [[10,5],[5,10,14,7,15,22,11,13],[0,7,10],[4,12],[0,6,10,13]],
  happy: [[12,21],[12,21,6,8,13,15,19,10],[0,4,8,12],[4,12],[2,6,10,14]],
  hitech: [[6,9],[6,19,9,12,8,16,23,21],[0,3,6,10,12],[4,12],[0,3,4,6,9,10,13,15]],
  gothic: [[16,5],[16,11,5,20,7,15,13,14],[0,4,8,12,14],[4,12],[0,2,6,8,10,14]],
  metal: [[9,10],[9,14,13,11,5,16,20,7],[0,2,3,6,8,10,11,14],[4,12],[0,2,3,6,8,10,11,14]],
  speedcore: [[6,19],[19,6,12,23,8,9,16,20],[0,4,8,12],[4,12],[1,3,5,7,9,11,13,15]],
  hybrid: [[9,6],[9,19,6,10,12,13,5,21],[0,3,7,10,11,14],[4,12],[0,3,6,7,9,12,13,14]],
  wa: [[18,17],[18,17,5,14,15,10,20,11],[0,6,8,14],[4,10,12],[0,3,6,8,11,14]],
  future: [[10,12],[12,21,22,10,6,5,15,8],[0,6,11,14],[8],[0,6,10,14]],
  dnb: [[5,6],[8,6,5,10,13,12,22,19],[0,10],[4,12],[0,3,6,10,13]],
  neuro: [[6,19],[19,6,9,23,8,16,21,14],[0,10,15],[4,12],[0,1,3,6,9,10,13]],
  breakcore: [[10,19],[19,8,10,9,6,15,23,5],[0,3,6,7,10,13],[4,9,12,14],[0,3,7,10,12,15]],
  kawaii: [[15,21],[15,21,10,12,22,8,13,5],[0,5,7,11,14],[8,14],[0,3,6,9,11,14]],
  trancecore: [[10,18],[12,10,18,5,22,17,11,7],[0,4,8,12],[4,12],[2,6,10,14]]
};
const stepsByLength={
  // Half-time entrance, recovery and final acceleration, in bars.
  8:[1,2,5],16:[8,10,12],24:[16,18,20],32:[20,22,24],
  48:[24,28,32],64:[32,40,44],80:[44,52,60],96:[48,56,72]
};
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const norm=n=>(clamp(n??6,1,10)-1)/9;
const enabled=(cfg,name)=>cfg.moves?.[name]!==false;
const clean=ns=>[...new Set(ns)].sort((a,b)=>a-b);
const mod=(x,n)=>(x%n+n)%n;
const tick=x=>Math.round(x*960)/960;
const voice=(note,center)=>note+12*Math.round((center-note)/12);
const series=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const grid=(n,span=16,start=0)=>series(n,j=>start+span*j/n);
function rng(seed,i,take=0){
  let v=(seed|0)^Math.imul(i+87,0x9e3779b1)^Math.imul(take,0x45d9f3b);
  return ()=>{v=(Math.imul(v,1664525)+1013904223)|0;return (v>>>0)/4294967296};
}

export function planTempos(c){
  const [half,restore,final]=stepsByLength[c.bars]??stepsByLength[80];
  const tempos=[{beat:0,bpm:c.bpm}];
  if(!enabled(c,'tempo'))return tempos;
  const p=c.personality??{}, drama=norm(p.drama);
  const factor=drama>=.65 ? .5:drama>=.35 ? .75:.875;
  const faster=1+.035+norm(p.speed)*.07+drama*.105+norm(p.boss)*.02;
  const at=(bar,rate)=>{
    const bpm=Math.max(30,Math.round(rate*c.bpm));
    if(bpm!==tempos.at(-1).bpm)tempos.push({beat:bar*4,bpm});
  };
  at(half,factor);
  at(restore,1);
  if((c.genre==='hybrid'||drama>.85)&&final>restore+3)at(final-2,1+(faster-1)/2);
  at(final,faster);
  return tempos;
}

// Parts can change role at a phrase boundary, but never as a consequence
// of re-rolling another part. That keeps per-track rendering and lock exact.
const acoustic=new Set([1,5,7,8,10,11,13,14,15,16,17,18,20]);
const grand=new Set([7,11,12,13,16,20,22]);
const heavy=new Set([9,12,14,17,19,20,23]);
const unpitched=new Set([3,8,17,23]);
function chooseParts(b){
  const {p,solo,dialog,feature,reply,number,priority,quiet,build,drop,finale,fill,unheard,
    intensity,climax,phase,bar,last,open,i,section,seed}=b;
  const rnd=rng(seed,120+Math.floor(bar/2));
  const all=series(number,k=>k);
  if(number<=9&&!quiet&&!solo)return all;
  const ornament=solo?feature:dialog?reply:undefined;
  const core=solo?[feature,1,2,3]:quiet?[0,1,feature]:open?[0,1,2,3]:[0,1,2,3,4];
  if(ornament!==undefined)core.push(ornament);
  if(b.genre==='trancecore'&&!quiet&&!solo)core.push(12,6,22,...(open||b.verse?[4,10,17,18]:[]));
  let target=quiet?3+Number(i>0)+Number(i>=section.bars/2):solo?4:
    last?9:climax?Math.round(16+p.density*5+p.boss*3):
    drop?Math.round(10+p.density*6+p.scale*2+2*Number(finale)+2*Number(fill)):
    build?Math.round(6+intensity*7+p.density*3):
    open?Math.round((b.genre==='trancecore'?10:5+phase*4)+p.scale*2):Math.round(7+p.density*3+intensity*2);
  const rank=all.map(k=>{
    const index=priority.indexOf(k);
    const bias=(acoustic.has(k)?1:-1)*(p.acoustic-.5)*.9+
      (grand.has(k)?p.scale-.45:0)+(heavy.has(k)?p.boss*.5:0);
    const gesture=(k===23&&build||k===8&&fill||k===15&&quiet||k===20&&climax)?1.2:0;
    return {k,score:(index<0?0:1.4-index*.12)+rnd()*1.6+bias+gesture};
  }).sort((a,b)=>b.score-a.score);
  // Spread each instrument's entrance over the first drop. A short song
  // must not leave a silent fader or a take that cannot be regenerated.
  if(section.name==='Drop'&&number===24&&unheard.size&&!last){
    const slots=Math.min(6,section.bars)-(section.start===2?1:0);
    const quota=Math.ceil(unheard.size/Math.max(1,slots-i));
    const debut=rank.filter(({k})=>unheard.has(k)).slice(0,quota);
    core.push(...debut.map(({k})=>k));
  }
  return [...new Set([...core,...rank.map(v=>v.k)])].slice(0,Math.max(target,new Set(core).size));
}

function writeKit(b,r,play){
  const {profile,genre,i,fill,fast,p,climax,drop,crash}=b;
  const chops=genre==='breakcore'||genre==='hybrid';
  const half=genre==='future'||genre==='kawaii'||genre==='hybrid'&&i%8<4;
  let kick=profile[2].slice(),back=profile[3].slice();
  if(genre==='hybrid'&&i%8<4){kick=[0,6,11];back=[8]}
  if(genre==='metal'&&(i%4===2||climax))kick=grid(fast?8:16);
  if(genre==='speedcore'&&(i%4===2||climax))kick.push(6,14);
  if(genre==='neuro'&&i%4===2)kick=[0,7,10];
  if(chops&&i%2)kick=[0,2,5,9,10,13,15];
  const steady=genre==='trancecore';
  if(i%2&&r()<.55&&genre!=='speedcore'&&!steady)kick.push(r()<.5?7:15);
  if(fill&&p.speed>.48&&genre!=='dnb'&&!steady)kick.push(14);
  for(const s of clean(kick))play(3,s,1.2,36,(s%4 ? .81:.95)+r()*.04);
  const clap=half||genre==='happy'||steady;
  for(const s of back)play(3,s,1.3,clap?39:38,.83+r()*.08);
  if(chops||genre==='dnb'||genre==='neuro'||genre==='artcore'){
    for(const s of chops?[1,3,5,7,9,11,13,15]:[7,9,13]){
      if(!back.includes(s)&&r()<(chops ? .87:.58))play(3,s,.58,38,.27+.18*r());
    }
  }
  const hats=p.speed>.65||chops||climax?16:8;
  for(const s of grid(hats)){
    if(s%2&&r()>(.25+.75*p.density)||!s&&half)continue;
    const open=s%8===6&&r()<.65;
    play(3,s,open?1.5:.62,open?46:climax&&s%4===0?51:42,(s%2 ? .26:s%4 ? .43:.32)+r()*.07);
  }
  if(fill||chops&&r()<.5){
    const burst=grid((chops||climax)&&!fast?8:4,4,12);
    burst.forEach((s,j)=>play(3,s,.32,j%2?45:38,.39+.42*j/burst.length));
  }
  if(steady&&drop){
    for(const s of [2,6,10,14])play(3,s,1.6,46,.62);
    if(!crash&&i%2===0)play(3,0,6,49,.5);
  }
  if(crash)play(3,0,6,49,drop ? .6:.42,crash.riser?{riser:crash.riser}:{});
}

function writeBass(b,r,play){
  const {profile,genre,fill,chord,p,climax,i}=b;
  let steps=profile[4].slice();
  if(genre==='hybrid'&&i%8<4)steps=[0,6,10,13];
  if(genre==='neuro'&&i%2)steps=[0,2,3,5,8,10,11,14,15];
  if(genre==='wa'&&i%2)steps=[0,3,6,10,12,14];
  if(p.speed<.23)steps=steps.filter((s,j)=>j%2===0||s%4===0);
  if(genre==='trancecore'&&b.drop)steps=[2,3,6,7,10,11,14,15];
  else if(fill||climax||p.bass>.81&&i%2)steps=clean([...steps,10,13,14,15]);
  for(const [j,s] of steps.entries()){
    const octave=j&&s%4!==0&&r()<.18+p.speed*.22;
    const pitch=chord(j&&s===14&&r()<.5?4:0,38)+(octave?12:0);
    const gap=(steps[j+1]??16)-s;
    play(2,s,gap*(genre==='neuro'&&j%2 ? .48:.86),pitch,.76+.09*r());
  }
}

function writeSolo(b,r,play){
  const {feature,degree,root,fast,p}=b;
  const count=fast?8:p.speed>.65?16:b.moves.tuplets?12:8;
  const shape=r()<.5?[0,2,4,7,6,5,4,2]:[7,4,2,0,1,2,4,6];
  const shift=b.i%2?2:0;
  grid(count).forEach((s,j)=>{
    const d=shape[mod(j+shift,shape.length)];
    const n=voice(degree(root+d),feature===9?65:74);
    play(feature,s,16/count*.91,n,(j%4 ? .75:.9)+r()*.055,
      feature===5?{articulation:'legato'}:feature===9||feature===18?{articulation:j%4?'slide':'open'}:{});
  });
}

function writeDialog(b,r,play){
  const {reply,degree,root}=b;
  const answer=[[4,2,1,0],[0,2,3,4],[7,6,4,2]][Math.floor(r()*3)];
  [8,11,12,14].forEach((s,j)=>{
    const n=reply===17?[36,48,43,36][j]:voice(degree(root+answer[j]),reply===9?64:72);
    play(reply,s,[2.6,.85,1.65,1.8][j],n,.75+r()*.1);
  });
}

// A trance refrain rests on long, wide chords. Alternate a full-bar swell
// with a tied, syncopated pulse; the stack above it follows the melody.
const walls=[[0,6,12],[0,3,6,10,12],[0,6,12],[0,3,6,8,11,14]];
function writeWall(b,melody,r,play){
  const {i,phase,build,drop,degree,root,take}=b;
  const gate=b.stop?12:16;
  const times=build?(phase<.5?[0]:phase<1?[0,8]:[0,4,8,10]):walls[mod(i+take(1,2)*2,4)];
  times.forEach((s,j)=>{
    const gap=(times[j+1]??gate)-s,len=gap*(times.length>1?.8:.97);
    // Two octaves in open position: weight below, then a bright upper triad.
    const bottom=voice(degree(root),55);
    for(const [d,v] of [[0,.5],[4,.46],[7,.48],[9,.46],[11,.44],[14,.42]])
      play(1,s,len,bottom+degree(root+d)-degree(root),v+r()*.03);
  });
  if(build)for(const d of [0,2,4])play(12,0,gate*.97,voice(degree(root+d),67),.44);
  else for(const {s,len,note,under} of melody){
    play(12,s,len,note-12,.62);
    // Save the top octave for the refrain so it opens above the verse.
    if(drop)play(12,s,len,note+12,.5);
    if(len>=1.5&&under!==undefined)play(12,s,len,under,.5);
  }
  // A held bed fills the gaps between pulses while sixteenth gates add motion.
  for(const d of [0,2,4])play(22,0,gate*.98,voice(degree(root+d),64),.46);
  if(!build||phase>.5){
    const order=[[0,2,4,7],[7,4,2,4],[0,4,7,4],[4,7,9,7]][take(6,4)];
    for(let s=0;s<gate;s++){
      if(s%4===0)continue;
      const n=voice(degree(root),69)+degree(root+order[s%4])-degree(root);
      play(6,s,.6,n,s%4===2?.6:.5);
      if(drop&&s%4===2)play(6,s,.9,n+12,.5);
    }
  }
}

// Theme quoting uses relative scale degrees, so a quotation also follows
// the harmony when the opening tonic and the final chord do not coincide.
function quote(rows,root,source,degree,find){
  return rows.filter(e=>e.track===0).map(e=>{
    const interval=find(e.note)-source;
    return {...e,note:voice(degree(root+interval),e.note)};
  });
}
const personalityKeys=Object.keys(axes);
export function direct(c){
  const style=styles[c.genre], profile=profiles[c.genre];
  const {bars,genre,seed}=c, takes=c.variations??[];
  const number=[5,9,9,24][c.layers]??24;
  const p=Object.fromEntries(personalityKeys.map(k=>[k,norm(c.personality?.[k]??style.personality[k])]));
  const moves=Object.fromEntries(Object.keys(moveLabels).map(k=>[k,enabled(c,k)]));
  const complexity=clamp(Math.round((c.complexity??7)*.56+p.density*3.2+p.speed*1.2),1,10);
  const song=composeArcade({...c,complexity,genre:style.base,layers:number===5?0:c.layers===1?1:2});
  const {sections}=song;
  const tempos=planTempos(c);
  const finalBar=stepsByLength[bars][2];
  const shift=moves.modulate?(p.drama+p.boss>1.35?2:1):0;
  const modulations=shift?[{beat:finalBar*4,semitones:shift}]:[];
  const stops=[],solos=[],events=[],measures=series(bars,()=>[]);
  for(const e of song.events){
    const index=Math.floor(e.beat/4);
    measures[index].push({...e,s:(e.beat-4*index)*4});
  }
  const intervals=c.minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
  const degree=d=>60+c.key+intervals[mod(d,7)]+12*Math.floor(d/7);
  const find=n=>intervals.indexOf(mod(n-c.key,12));
  // The downbeat bass root is invariant across bass takes in composeArcade.
  const roots=measures.map(rows=>find(rows.find(e=>e.track===2).note));
  const dropAt=sections.find(s=>s.name==='Drop').start;
  const [feature,reply]=number===24?profile[0]:number===9?[5,6]:[4,1];
  const songRng=rng(seed,44);
  const entrance=bars>=32?Math.floor(songRng()*2):0;
  const leadIn=bars===8?2:0;
  const tuplets=[3,5,7], bend=Math.floor(songRng()*3);
  const instruments=series(number,k=>rng(seed,k,takes[k]));
  const take=(k,n)=>mod(Math.floor(rng(seed,80+k)()*n)+(takes[k]??0),n);
  let tupletIndex=0;
  const unheard=new Set(series(number,k=>k));
  for(const section of sections){
    const {name,start,bars:count}=section;
    const quiet=name==='Break',build=name==='Build',open=name==='Intro',verse=name==='Verse';
    const drop=name==='Drop'||name==='Final';
    for(let i=0;i<count;i++){
      const bar=i+start,beat=bar*4,phase=(i+1)/count;
      const last=bar===bars-1,finale=drop&&bar>=finalBar;
      const climax=moves.finish&&finale&&!last&&i>=count-Math.min(4,Math.ceil(count*.45));
      const stop=moves.stop&&(build&&i===count-1||bar===bars-2&&name==='Outro');
      const fill=i%4===3||phase===1,cut=stop?12:16;
      if(stop)stops.push({beat:beat+3,beats:1});
      const solo=moves.solo&&!last&&(quiet&&i<count/2||bars===8&&bar===0||
        verse&&i>=count-2&&p.drama>.65);
      const dialog=moves.dialog&&!solo&&!stop&&!last&&(drop||verse)&&(i%4===1||i%4===2&&p.drama>.7);
      const tuplet=moves.tuplets&&!last&&!stop&&!solo&&(drop&&(i%2===0||bars===8&&i===3)||build&&i%4===2);
      const intensity=build ? .16+.84*phase:drop?1:open ? .85:quiet ? .2:.72;
      const root=roots[bar],chord=(offset,center)=>voice(degree(root+offset),center);
      const rows=measures[bar];
      const crash=rows.find(e=>e.track===3&&e.note===49);
      const b={genre,bar,beat,i,p,number,profile,priority:profile[1],seed,quiet,open,drop,verse,
        build,intensity,phase,solo,dialog,feature,reply,fill,section,finale,climax,last,
        fast:c.bpm>=245,stop,degree,root,chord,crash,take,moves,entrance,unheard};
      // The saw stack and groove run from the first bar. Keep the violin slot
      // out of the opening, where its counterline would compete with the hook.
      const full=genre==='trancecore';
      const parts=chooseParts(b).filter(k=>!full||!open||k!==5);
      for(const k of parts)unheard.delete(k);
      if(solo)solos.push({beat,beats:4,track:feature});
      const level=quiet ? .68:solo ? .79:build ? .7+.28*phase:open ? .88:drop?1:.87;
      const voices=new Set(parts);
      const wall=full&&!solo&&!last&&!quiet;
      const tune=bar>=finalBar?shift:0;
      const trim=1/Math.sqrt(1+Math.max(0,parts.length-9)*.09);
      const emphasis=k=>{
        if(solo&&k===feature||dialog&&k===reply)return 1.1;
        if(k===0)return .86+p.hook*.26;
        if(k===2)return (.69+p.bass*.51)*(wall?1.15:1);
        if(k===3)return (.91+p.speed*.08)*(wall?1.15:1);
        if(k===17||k===20)return trim*(.55+p.bass*.36+p.boss*.26);
        const foreground=profile[1].slice(0,3).includes(k)?1.05:.77;
        const timbre=acoustic.has(k)?p.acoustic:1-p.acoustic;
        // Leave the refrain to the saw stack, with the soloists just behind it.
        if(wall&&[1,6,12,22].includes(k))return {1:1.9,6:1.9,12:1.95,22:1.65}[k];
        const room=wall&&!profile[1].slice(0,4).includes(k) ? .5:wall?.75:1;
        return room*trim*foreground*(.57+timbre*.56)*(grand.has(k) ? .7+.44*p.scale:1)*(heavy.has(k) ? .82+.36*p.boss:1);
      };
      const levels=series(number,k=>emphasis(k)*(.96+instruments[k]()*0.08));
      function play(track,s,len,note,v,extra={}){
        const begin=tick(s/4),end=tick(Math.min(s+len,cut)/4);
        if(!voices.has(track)||begin>=end)return;
        const pitch=unpitched.has(track)?note:note+tune;
        const e={track,beat:beat+begin,length:tick(end-begin),note:pitch,
          velocity:clamp(v*levels[track]*level,.025,1),...extra};
        if(stop)e.cutAt=beat+3;
        events.push(e);
      }
      if(solo){
        writeSolo(b,instruments[feature],play);
        play(1,0,14,chord(2,58),.4);
        play(1,0,14,chord(4,65),.29);
        play(2,0,10,chord(0,39),.59);
        play(3,0,1.2,36,.51);
        continue;
      }
      const customKit=!quiet&&!build&&!last;
      const recall=moves.recall&&bar===finalBar;
      const refresh=!moves.recall&&bar===finalBar;
      const hook=p.hook>.62&&drop&&i%4===2&&!finale;
      const source=recall?leadIn:hook?dropAt:refresh?Math.min(dropAt+1,bars-1):bar;
      const phrase=source===bar?rows.filter(e=>e.track===0):
        quote(measures[source],root,roots[source],degree,find);
      let lead=phrase;
      if(p.hook>.8&&!open&&!build&&!recall&&i%2&&phrase.length>6){
        lead=phrase.filter((e,j)=>j%3!==2||e.s%4===0);
      }
      const melody=[];
      for(const [j,e] of lead.entries()){
        if(dialog&&e.s>=8)continue;
        const s=moves.tuplets?e.s:Math.round(e.s);
        let n=e.note;
        if(genre==='wa'&&s%4!==0&&!recall){
          const scale=c.minor?[0,2,3,4,6]:[0,1,2,4,5];
          if(!scale.includes(find(n)))n=voice(degree(find(n)+1),n);
        }
        let gate=(lead[j+1]?.s??16)-s;
        if(dialog)gate=Math.min(8-s,gate);
        const len=Math.min(e.length*4+(p.hook>.75 ? .26:0),gate*(wall ? .86:.97));
        play(0,s,len,n,e.velocity*(j===0?1.03:.98));
        // A diatonic third below the melody, inside the current key.
        if(wall)melody.push({s,len,note:n,under:degree(find(n)-2)+n-degree(find(n))});
      }
      for(const e of rows){
        const k=e.track;
        if(!k||!voices.has(k)||wall&&(k===1||k===6)||dialog&&k===reply||customKit&&(k===2||k===3)||tuplet&&k===4&&e.s>=8)continue;
        if(k===4&&p.speed<.44&&Math.round(e.s)%2===1)continue;
        if(k===4&&tuplet&&e.s+e.length*4>8)continue;
        if(k===4&&climax&&!tuplet)continue;
        const s=moves.tuplets?e.s:Math.round(e.s);
        const extra=e.articulation?{articulation:e.articulation}:e.riser?{riser:e.riser}:{};
        play(k,s,e.length*4,e.note,e.velocity,extra);
      }
      if(customKit){
        writeKit(b,instruments[3],play);
        writeBass(b,instruments[2],play);
      }else if(!moves.stop&&rows.some(e=>e.cutAt)){
        play(2,12,3.5,chord(0,39),.77);
        for(const s of [12,13,14,15])play(3,s,.66,38,.57+(s-12)*.1);
      }
      if(wall)writeWall(b,melody,instruments[1],play);
      if(dialog)writeDialog(b,instruments[reply],play);
      if(tuplet){
        const count=tuplets[((tupletIndex++)+bend)%3],span=8/count;
        grid(count,8,8).forEach((s,j)=>{
          const walk=(take(4,3)+j)%4;
          play(4,s,span*.8,chord([0,2,4,2][walk],j>count/2?78:69),.55+.09*instruments[4](),{tuplet:count});
        });
      }else if(climax){
        const run=b.fast||!moves.tuplets?16:20;
        grid(run).forEach((s,j)=>play(4,s,12/run,chord([0,2,4,7][mod(j+take(4,4),4)],j%4<2?67:76),.53+.05*instruments[4]()));
      }
      for(const k of parts){
        if(k<9||dialog&&k===reply||wall&&(k===12||k===22))continue;
        writeColors(b,k,instruments[k],play);
      }
    }
  }
  events.sort((a,b)=>a.beat-b.beat||a.track-b.track||a.note-b.note||b.velocity-a.velocity);
  // Clip same-note retriggers at MIDI tick precision, including layered drum fills.
  const lastNote=new Map(),out=[];
  for(const e of events){
    const code=e.track*128+e.note,prev=lastNote.get(code);
    if(prev?.beat===e.beat)continue;
    if(prev&&tick(prev.beat+prev.length)>e.beat)prev.length=tick(e.beat-prev.beat);
    lastNote.set(code,e);
    out.push(e);
  }
  const harmony=song.harmony.map(([root,type],i)=>[(root+(i>=finalBar?shift:0))%12,type]);
  return {harmony,events:out,sections,bars,tempos,modulations,stops,solos,duration:secondsAt({tempos},bars*4)};
}

