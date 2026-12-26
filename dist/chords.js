// Roots are sounding pitch classes, including the director's key changes.
export const qualities={
  major:[0,4,7],m:[0,3,7],dim:[0,3,6],aug:[0,4,8],sus2:[0,2,7],sus4:[0,5,7],
  '7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],'m7♭5':[0,3,6,10]
};
export function diatonic(roots,pitch,seventh=false){
  return roots.map(d=>{
    const notes=[0,2,4,6].slice(0,seventh?4:3).map(i=>pitch(d+i)-pitch(d));
    return [pitch(d)%12,Object.keys(qualities).find(k=>String(qualities[k])===String(notes))];
  });
}
export function validChords({bars,chords}){
  return chords===undefined||!!chords&&typeof chords==='object'&&!Array.isArray(chords)&&
    Object.entries(chords).every(([bar,pair])=>String(+bar)===bar&&Number.isInteger(+bar)&&+bar>=0&&+bar<bars&&
      Array.isArray(pair)&&pair.length===2&&Number.isInteger(pair[0])&&pair[0]>=0&&pair[0]<12&&
      typeof pair[1]==='string'&&Object.hasOwn(qualities,pair[1]));
}
export function applyChords({chords},song){
  if(!chords)return song;
  const events=[],stabs=[];
  for(const e of song.events){
    const bar=Math.floor(e.beat/4),target=chords[bar];
    if(!target||![1,2,4].includes(e.track)){events.push(e);continue}
    const [root,type]=target,intervals=qualities[type];
    const near=(n,center)=>n+12*Math.round((center-n)/12);
    if(e.track===1){
      // Keep the original attack, articulation and register even for inversions.
      const last=stabs.at(-1)?.[0];
      if(!last||e.beat-last.beat>.08||Math.floor(last.beat/4)!==bar)stabs.push([]);
      stabs.at(-1).push(e);
    }else{
      const [old,quality]=song.harmony[bar];
      const degree=qualities[quality].indexOf((e.note-old+12)%12);
      const index=e.track===2?0:Math.max(0,degree)%intervals.length;
      events.push({...e,note:near(root+intervals[index],e.note)});
    }
  }
  for(const group of stabs){
    const [root,type]=chords[Math.floor(group[0].beat/4)];
    const center=group.reduce((s,e)=>s+e.note,0)/group.length;
    qualities[type].forEach((d,i)=>events.push({...group[i%group.length],note:root+d+12*Math.round((center-root-d)/12)}));
  }
  song.events=events.sort((a,b)=>a.beat-b.beat||a.track-b.track);
  return song;
}
