import {secondsAt} from './time.js';

// The selectors include both bars. Playback ends at the next downbeat.
export function loopRange(song,first=1,last=song.bars){
  const bar=n=>Math.max(1,Math.min(song.bars,Math.round(n)));
  const a=bar(first),b=bar(last);
  first=Math.min(a,b);last=Math.max(a,b);
  return {first,last,start:secondsAt(song,(first-1)*4),
    end:last===song.bars?song.duration:secondsAt(song,last*4)};
}

export function bindLoop(player){
  const el=id=>document.getElementById(id);
  const first=el('loopFirst'),last=el('loopLast'),studio=el('studio');
  function refresh(){
    const range=player.range;
    for(const select of [first,last]){
      if(select.length!==player.song.bars){
        select.replaceChildren(...Array.from({length:player.song.bars},(_,i)=>new Option(i+1,i+1)));
      }
    }
    first.value=range.first;last.value=range.last;
    for(const id of ['loop','loopToggle'])el(id).setAttribute('aria-pressed',String(player.loop));
    el('loopToggle').textContent=player.loop?'ループ ON':'ループ OFF';
    el('loop').title='ループ再生（'+range.first+'〜'+range.last+'小節）';
    studio.classList.toggle('looping',player.loop);
    studio.style.setProperty('--loop-left',range.start/player.duration*100+'%');
    studio.style.setProperty('--loop-right',(1-range.end/player.duration)*100+'%');
  }
  el('loop').onclick=el('loopToggle').onclick=()=>{
    player.setLoop(!player.loop);
    refresh();
  };
  first.onchange=last.onchange=()=>{
    player.setLoop(true,loopRange(player.song,+first.value,+last.value));
    refresh();
  };
  el('loopAll').onclick=()=>{
    player.setLoop(true,loopRange(player.song));
    refresh();
  };
  return refresh;
}
