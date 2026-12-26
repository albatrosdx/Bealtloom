import {regenerateBars} from './bar-regen.js';
import {loopRange} from './loop.js';
import {compose} from './compose.js';
import {levelsFor,tracks,partCount} from './project.js';
import {secondsAt} from './time.js';

export function barPreview(project,song,showDialog,player,samples,commit,index=0){
  const $=id=>document.getElementById(id);
  showDialog('部分再生成',`
    <div id="barEdit">
      <label>対象パート<select id="barTrack"></select></label>
      <div class="partFields">
        <label>開始小節<select id="barFirst"></select></label>
        <label>終了小節（含む）<select id="barLast"></select></label>
      </div>
      <small>ループ範囲を初期値にします。範囲内で始まる音は手入力分も置き換えます。前から続く音は残し、新しい音は範囲の末尾までに収めます。</small>
      <p role="status" id="barStatus"></p>
      <div class="choices">
        <button id="barOriginal">元を聴く</button><button id="barTry">別案を聴く</button><button id="barStop">停止</button>
      </div>
      <div class="row"><button class="tool" id="barCancel">取消</button>
        <button class="primary" id="barApply" disabled>別案を採用</button></div>
    </div>`);
  const modal=$('dialog'),part=$('barTrack'),first=$('barFirst'),last=$('barLast');
  const apply=$('barApply'),retry=$('barTry'),original=$('barOriginal');
  const {range,loop,playing,levels,fx}=player,time=player.time;
  tracks.slice(0,partCount(project.config)).forEach(([name],i)=>{
    const voice=project.config.copies?.[i]?.voice??i;
    part.add(new Option((i+1)+' '+name+(voice===i?'':' ← '+tracks[voice][0]),i));
  });
  for(let n=1;n<=song.bars;n++)for(const el of [first,last])el.add(new Option(n,n));
  part.value=index;
  first.value=range.first;last.value=range.last;
  let attempt,candidate,target,selection,summary,changed=false,started=false;
  function reset(){
    $('barStop').disabled=true;
    if(started)player.pause();
    if(changed)player.render(project.config,song,target,samples);
    changed=false;
    target=+part.value;
    selection=loopRange(song,+first.value,+last.value);
    first.value=selection.first;last.value=selection.last;
    const count=song.events.filter(e=>e.track===target&&e.beat>=(first.value-1)*4&&e.beat<last.value*4).length;
    summary=part.selectedOptions[0].text+' · '+first.value+'〜'+last.value+'小節 · '+count+'音';
    if(!levels[target])summary+='（試聴中のみ対象の消音を解除）';
    $('barStatus').textContent=summary;
    attempt=0;candidate=null;apply.disabled=true;
    original.textContent='元を聴く';
    retry.textContent='別案を聴く';
  }
  function listen(proposal){
    $('barStop').disabled=false;
    started=true;
    player.pause();
    const next=proposal?candidate.next:project;
    const score=proposal?compose(next.config):song;
    if(proposal||changed||player.failed)player.render(next.config,score,target,samples);
    changed=proposal;
    original.textContent=candidate&&!proposal?'案'+attempt+'を聴く':'元を聴く';
    const mix=levelsFor(project);
    mix[target]||=.8;
    const kicks=score.events.filter(e=>e.track===3&&e.note===36).map(e=>secondsAt(score,e.beat));
    player.mix(mix,fx&&{...fx,kicks:mix[3]?kicks:[]});
    player.setLoop(true,selection);
    player.seek(selection.start/song.duration);
    player.play();
    $('barStatus').textContent=summary+(candidate?' → 案'+attempt+'（'+candidate.notes.length+'音）':'')+
      (proposal?' · 別案を試聴中':' · 元を試聴中');
  }
  function finish(accepted){
    modal.removeEventListener('close',cancel);
    if(!started)return;
    player.pause();
    if(changed&&!accepted)player.render(project.config,song,target,samples);
    player.mix(levels,fx);
    player.setLoop(loop,range);
    player.seek(time/song.duration);
    if(accepted)commit(candidate.next,'案'+attempt+' を採用しました',target,playing);
    else if(playing)player.play();
  }
  const cancel=()=>finish(false);
  modal.addEventListener('close',cancel);
  $('barCancel').onclick=()=>modal.close();
  $('barStop').onclick=()=>{
    $('barStop').disabled=true;
    player.pause();
    $('barStatus').textContent=summary+(candidate?' → 案'+attempt+'（'+candidate.notes.length+'音）':'');
  };
  original.onclick=()=>listen(!!candidate&&!changed);
  retry.onclick=()=>{
    candidate=regenerateBars(project,song,target,+first.value,+last.value,++attempt,candidate?.notes);
    retry.textContent='再試行';
    apply.disabled=false;
    listen(true);
  };
  apply.onclick=()=>finish(true);
  part.onchange=first.onchange=last.onchange=reset;
  reset();
  part.focus();
}
