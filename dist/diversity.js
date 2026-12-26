// Compare the drop's contour and attacks independently of key, tempo and
// instrument patch. Keep a short local history, never store any audio here.
export function motifOf(song){
  const section=song.sections.find(s=>s.name==='Drop'||s.name==='Chorus')??song.sections[0];
  const first=section.start*4, end=first+Math.min(section.bars,4)*4;
  const sequence=[],pulse=[],harmony=[];
  let last;
  for(const e of song.events){
    if(e.beat<first||e.beat>=end)continue;
    const slot=Math.round((e.beat-first)*24);
    if(e.track===0){
      if(last!=null)sequence.push(Math.max(-9,Math.min(9,e.note-last)));
      pulse.push(slot);
      last=e.note;
    }
    if(e.track===2&&e.beat%4===0)harmony.push(e.note%12);
  }
  return {sequence,pulse,harmony};
}
function match(a,b){
  let same=0;
  for(let i=0;i<a.length;i++)if(a[i]===b[i])same++;
  return same/Math.max(1,a.length,b.length);
}
export function similarity(a,b){
  const common=new Set(a.pulse);
  const beat=b.pulse.filter(p=>common.has(p)).length;
  return .5*match(a.sequence,b.sequence)+.32*beat/Math.max(a.pulse.length,b.pulse.length,1)+.18*match(a.harmony,b.harmony);
}
export function distinctTake(propose,history){
  let best=null;
  for(let i=0;i<5;i++){
    const {project,song}=propose(),motif=motifOf(song);
    const score=Math.max(0,...history.map(other=>similarity(motif,other)));
    if(!best||score<best.score)best={project,motif,score};
    if(score<.61)break;
  }
  return best;
}
