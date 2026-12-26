// Sixteenth-note offsets. The sustained solo and the syncopated synth trade
// the lead, while the lower strings and percussion articulate the pulse.
const pulses = {
  artcore:[[0,3,6,10,12,14],[0,4,7,10,13],[0,3,6,8,12,15],[0,2,6,10,14]],
  happy:  [[2,5,6,10,13,14],[0,2,6,9,10,14],[2,6,7,10,14,15],[2,3,6,10,11,14]],
  hitech: [[0,2,5,6,10,13,15],[0,3,5,7,8,11,14],[1,2,5,8,10,13,14],[0,2,3,6,9,10,14]]
};
const bows=[[0,6,8,11,12,14],[0,3,4,10,12],[0,4,7,8,14],[0,2,6,8,12,15]];
const accents=[[0,3,6,10,13],[0,2,5,8,11,14],[0,3,7,10,12],[0,4,6,9,13,15]];
const groove=[[1,6,9,14],[3,6,10,15],[2,5,9,13],[2,7,10,13]];
const range=(n,step=1)=>Array.from({length:n},(_,j)=>j*step);
const mod=(a,n)=>(a%n+n)%n;
const unique=xs=>[...new Set(xs)].sort((a,b)=>a-b);
const triad=k=>7*Math.floor(k/3)+[0,2,4][mod(k,3)];

// All pitches are projected onto the local chord (or a passing scale
// degree). Keeping the nearest inversion avoids a parallel block of parts.
function anchor(root,center,pitch) {
  const octave=Math.round((center-pitch(root))/12)*3;
  return [octave,octave-1,octave+1,octave-2,octave+2].reduce((a,b)=>
    Math.abs(pitch(root+triad(a))-center)<=Math.abs(pitch(root+triad(b))-center)?a:b);
}

export function orchestra(config, pitch, stream, lift, density) {
  const {seed,variations=[],genre,layers}=config;
  const max=layers>=2, tech=genre==='hitech', happy=genre==='happy';
  const [violin,synth,strings,perc]=[5,6,7,8].map(k=>stream(seed,20+k,variations[k]));
  const variant=(k,pool)=>pool[mod(Math.floor(stream(seed,30+k)()*pool.length)+(variations[k]||0),pool.length)];
  const motif=variant(5,bows), chordRhythm=variant(6,pulses[genre]);
  const bowRhythm=variant(7,accents), offbeat=variant(8,groove);
  const direction=violin()<.5?-1:1;
  const echo=synth()<.5?1:-1;
  const bowLift=strings()<.5?1:-1;
  const tick=tech?75:happy?54:70;
  let lastSolo;
  return ({hit,i,count,name,root,cut,stop,fill,final})=>{
    const build=name==='Build', quiet=name==='Break', finale=name==='Final';
    const drop=name==='Drop'||finale, intro=name==='Intro', full=drop||intro;
    const stagger=tech&&drop&&i%4===1;
    const busy=max||density>.55;
    const chord=(k)=>pitch(root+triad(k));
    const high=anchor(root,76+lift*.55+(finale?3:0)-(quiet?5:0),pitch);
    const middle=anchor(root,64+(full?2:0),pitch);
    const low=anchor(root,51,pitch);

    if(final) {
      hit(5,0,11,chord(high),.90);
      for(const k of [-1,0,1])hit(6,0,8,chord(middle+k),.58);
      for(const k of [0,1])hit(7,0,11,chord(low+k),.63);
      hit(8,0,2,35,.72);hit(8,0,8,57,.68);
      return;
    }

    // Violin. The first half of a phrase holds a chord tone across the
    // lead's runs, the reply climbs in the available spaces. Short pickups
    // link the two by scale steps, with a longer final bow every four bars.
    if(i===0)lastSolo=undefined;
    let solo=full?motif:[0,6,8,12];
    if(quiet)solo=i%2?[0,4,6,8]:[0,10,12,14];
    if(build)solo=i<count/2?[0,10,12]:[0,4,6,8,10,12,14];
    if(!quiet&&!build&&i%2===1)solo=[0,4,7,10,12,13,14,15];
    if(max&&!quiet&&!build)solo=unique([...solo,2,5,9,12,14]);
    if(fill&&!quiet&&!stop)solo=i%8===7?[0,2,4,6,8,10,12]:[0,6,8,9,10,11,12,13,14,15];
    if(stagger)solo=[0,4,6,8,28/3,32/3,12,40/3,44/3];
    if(stop)solo=[0,4,6,8,9,10,11];
    solo=solo.filter(s=>s<cut);
    const rise=(i%4===1||i%4===2)?-direction:direction;
    const arc=build?1:rise;
    const start=high+(arc===1?-1:0);
    let prev,prevStep;
    for(let j=0;j<solo.length;j++){
      const s=solo[j], gap=(solo[j+1]??cut)-s;
      const index=Math.round(arc*(s<9?s/4:(16-s)/4));
      let degree=root+triad(start+index);
      if(prev!==undefined&&s%4!==0&&gap<=2) {
        const motion=stop||fill&&s>=8?arc:s<8?arc:-arc;
        degree=prev+motion;
      }
      // Place accented and long notes on the chord. Resolve repeated
      // attacks around the anchor, instead of striking a unison twice.
      if(prev===degree)degree=root+triad(start+index+(s>=8?-arc:arc));
      while(pitch(degree)>88)degree-=7;
      while(pitch(degree)<65)degree+=7;
      let note=pitch(degree);
      if(lastSolo!=null&&Math.abs(note-lastSolo)>9) {
        const closer=degree+7*Math.sign(lastSolo-note);
        if(pitch(closer)>=65&&pitch(closer)<=88){degree=closer;note=pitch(closer)}
      }
      const slur=prev!=null&&Math.abs(note-lastSolo)<=5&&s-prevStep<=4;
      const event=hit(5,s,gap*(slur ? 0.99 : 0.95),note,(s%4===0 ? 0.84 : 0.70)+violin()*.055);
      if(slur)event.articulation='legato';
      prev=degree;prevStep=s;lastSolo=note;
    }

    // Synth: syncopated dyads, alternating upper voicings and short gated
    // responses. The piano and violin get more space in the breakdown.
    let pulse=quiet?[2,10]:build?[0,4,8,12]:chordRhythm;
    if(!full&&!build&&!quiet)pulse=chordRhythm.filter((s,j)=>j%3!==1);
    if(full&&i%2)pulse=unique([...chordRhythm,4,8,12]);
    if(stagger)pulse=[0,2,5,7,8,28/3,32/3,12,40/3,44/3];
    if(stop)pulse=[0,2,4,6,8,9,10,11];
    if(max&&!quiet&&!stagger)pulse=unique([...pulse,...(full?[1,5,7,9,11,14]:[2,6,10,14])]);
    pulse=pulse.filter(s=>s<cut);
    pulse.forEach((s,j)=>{
      const gap=(pulse[j+1]??cut)-s;
      const accent=s%4===(happy?2:0)||j===0;
      const velocity=accent ? 0.57 : 0.47;
      const gate=Math.min(gap*(tech ? 0.62 : 0.85),quiet?3:tech?1.4:2.5);
      const top=middle+1+(j%3===1?echo:0)+(fill&&s>=12?1:0);
      hit(6,s,gate,chord(top),velocity+.055+synth()*.04);
      if(!quiet&&(busy||accent||j%2===0))hit(6,s,gate,chord(top-2),velocity-.04);
      if(!quiet&&(accent&&(full||max)||max&&j%3===1))hit(6,s,gate,chord(top-1),velocity-.09);
    });

    // Cello/viola ostinato. Low fifths emphasize the harmonic rhythm,
    // and the breaking section turns into a soft, held string bed.
    let strokes=quiet?[0,8]:build?range(8,2):bowRhythm;
    if(full)strokes=unique([...strokes,...range(8,2)]);
    if(max&&!quiet)strokes=unique([...strokes,...range(8,2),3,7,11,15]);
    strokes=strokes.filter(s=>s<cut);
    strokes.forEach((s,j)=>{
      const gap=(strokes[j+1]??cut)-s;
      const base=j%4===1?low+1:j%4===3?low+bowLift:low;
      const accent=s%4===0, hold=quiet||!busy&&!full&&gap>=4;
      const length=hold?gap*.97:Math.min(gap*.75,1.55);
      const bow=(n,v)=>{
        const event=hit(7,s,length,chord(n),v+strings()*.03);
        event.articulation=hold?'legato':'spiccato';
      };
      bow(base,accent ? 0.64 : 0.53);
      if(hold||accent||max&&j%3===1)bow(base+2,.49);
    });

    // Auxiliary kit. Small attacks frame the existing kick/snare, then
    // hand over to descending toms before a stop. Keep the break sparse.
    if(i===0&&(full||build)) {
      hit(8,0,2,35,.68);
      hit(8,0,3,drop?52:55,.53);
    }
    if(quiet){
      hit(8,6,.6,37,.40);hit(8,14,.6,69,.31);
      return;
    }
    const shaker=busy&&full?range(8,2).map(x=>x+1):[1,5,9,13];
    if(max&&!stop)shaker.push(2,6,10,14);
    for(const s of shaker)hit(8,s,.5,69,(s%4===1 ? 0.34 : 0.25)+perc()*.06);
    for(const s of offbeat)hit(8,s,.8,tick,.40+perc()*.06);
    if(!stop){
      hit(8,4,.75,happy?40:37,.50);
      hit(8,12,.75,happy?40:37,.57);
    }
    if(fill||stop||max&&i%4===1){
      const notes=[50,48,47,43,41];
      const hits=stop?[6,8,9,10,11]:[10,12,13,14,15];
      hits.forEach((s,j)=>hit(8,s,.8,notes[j],.47+j*.05+perc()*.04));
    }
  };
}
