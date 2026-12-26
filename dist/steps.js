import {writeNotes,lanes} from './note-edit.js';
import {drumPart} from './kick.js';
import {drums} from './drum-kit.js';
import {partCount,tracks} from './project.js';
import {loopRange} from './loop.js';
import {position,secondsAt} from './time.js';

const rows=(p,i)=>Object.keys(drums).map(Number).filter(n=>lanes(p,i).includes(n));
const inBar=(e,start)=>e.beat>=start&&e.beat<start+4&&Number.isInteger(e.beat*4);
export function stepEdit(p,song,i,bar,{note,step,velocity,paint,source}){
  const keys=rows(p,i),start=4*(bar-1);
  const valid=n=>Number.isInteger(n)&&n>0&&n<=song.bars;
  if(!valid(bar)||!Number.isInteger(i)||i<0||i>=partCount(p.config)||!drumPart(p.config,i)||p.samples?.[i])throw Error('対象外のパートです');
  let notes=song.events.filter(e=>e.track===i);
  if(source!==undefined){
    if(!valid(source)||source===bar)throw Error('別の小節を選んでください');
    const from=4*(source-1),grid=(e,b)=>keys.includes(e.note)&&inBar(e,b);
    const copy=notes.filter(e=>grid(e,from)).map(e=>({
      beat:e.beat+start-from,note:e.note,velocity:e.velocity,length:Math.min(e.length,song.bars*4-(e.beat+start-from))
    }));
    notes=notes.filter(e=>!grid(e,start)).concat(copy);
  }else{
    if(!keys.includes(note)||!Number.isInteger(step)||step<0||step>15||!Number.isFinite(velocity)||velocity<=0||velocity>1)throw Error('マスまたは強弱を確認してください');
    const beat=start+step/4,idx=notes.findIndex(e=>e.beat===beat&&e.note===note);
    if(idx<0)notes.push({beat,length:.125,note,velocity});
    else if(paint)notes[idx]={...notes[idx],velocity};
    else notes.splice(idx,1);
  }
  return writeNotes(p,i,notes.sort((a,b)=>a.beat-b.beat));
}

export function steps({read,showDialog,player,togglePlay,refreshLoop,commit}){
  const {project,song}=read(),$=id=>document.getElementById(id);
  showDialog('ドラムステップ',`<div id="beatLab">
    <div class="prLine"><select id="kitSlot" aria-label="ドラムパート"></select>
    <button id="stepPlay">再生</button><button id="stepLoop">ループ</button></div>
    <div class="prLine"><label>小節 <select id="stepBar"></select></label>
    <button id="stepSeek">ここから</button><label>コピー先 <select id="stepTo"></select></label>
    <button id="stepCopy">上書きコピー</button></div>
    <div class="prLine"><label>強弱 <select id="strength"><option value=".35">弱</option><option value=".72" selected>中</option><option value="1">強</option></select></label>
    <button id="paintStep" aria-pressed="false">強弱を塗る</button></div>
    <small id="stepClock"></small><div id="stepWindow"><div id="steps"></div></div>
    <small>1マスは16分音符。押して追加・消去、塗るモードで強弱変更。コピーは表示行のマスだけを置き換えます。横にスクロールできます。</small>
    <output id="labInfo" role="status"></output></div>`);
  $('dialog').className='pianoDialog';
  const slot=$('kitSlot'),bar=$('stepBar'),to=$('stepTo'),grid=$('steps'),paint=$('paintStep');
  for(let i=0;i<partCount(project.config);i++){
    if(drumPart(project.config,i)&&!project.samples?.[i])slot.add(new Option((i+1)+' '+tracks[i][0],i));
  }
  if(!slot.length){
    $('beatLab').textContent='合成ドラムのパートがありません。ドラムの録音を外すか、第4パートを再生成してください。';
    return;
  }
  for(let n=1;n<=song.bars;n++){
    bar.add(new Option(n,n));to.add(new Option(n,n));
    if(secondsAt(song,(n-1)*4)<=player.time)bar.value=n;
  }
  function edit(action){
    const {project,song}=read();
    try{
      const next=stepEdit(project,song,+slot.value,action.source?+to.value:+bar.value,action);
      commit(next,+slot.value);
      $('labInfo').textContent=action.source?to.value+'小節にコピーしました':'';
      draw();
    }catch(e){$('labInfo').textContent=e.message}
  }
  let times=[],heads=[],last=-1;
  function draw(){
    const {project,song}=read(),i=+slot.value,start=(bar.value-1)*4;
    const notes=song.events.filter(e=>e.track===i&&inBar(e,start));
    const focus=document.activeElement.dataset.cell;
    grid.replaceChildren(document.createElement('span'));
    last=-1;
    times=Array.from({length:17},(_,k)=>secondsAt(song,start+k/4));
    heads=times.slice(0,16).map((_,k)=>{
      const label=document.createElement('span');
      label.textContent=k%4?'·':k/4+1;grid.append(label);return label;
    });
    for(const note of rows(project,i)){
      const name=document.createElement('strong');
      name.textContent=drums[note];grid.append(name);
      heads.forEach((_,step)=>{
        const b=document.createElement('button'),e=notes.find(e=>e.note===note&&e.beat===start+step/4);
        b.dataset.cell=note+'-'+step;
        b.setAttribute('aria-label',drums[note]+' '+(step+1)+(e?' 強弱 '+Math.round(e.velocity*100):''));
        b.setAttribute('aria-pressed',!!e);
        if(e)b.textContent=e.velocity<.5?'弱':e.velocity<.87?'中':'強';
        b.onclick=()=>edit({note,step,velocity:+$('strength').value,paint:paint.ariaPressed==='true'});
        grid.append(b);
        if(focus===b.dataset.cell)b.focus({preventScroll:true});
      });
    }
  }
  function change(){
    to.value=+bar.value%song.bars+1;
    draw();
  }
  slot.onchange=draw;bar.onchange=change;change();
  paint.onclick=()=>paint.ariaPressed=String(paint.ariaPressed!=='true');
  $('stepCopy').onclick=()=>edit({source:+bar.value});
  $('stepPlay').onclick=togglePlay;
  $('stepLoop').onclick=()=>{
    const n=+bar.value;
    player.setLoop(!(player.loop&&player.range.first===n&&player.range.last===n),loopRange(song,n,n));
    refreshLoop();
  };
  $('stepSeek').onclick=()=>{
    const n=+bar.value;
    if(player.loop){player.setLoop(true,loopRange(song,n,n));refreshLoop()}
    player.seek(position(song,(n-1)*4));
    if(!player.playing)togglePlay();
  };
  function follow(){
    if(!grid.isConnected||!$('dialog').open)return;
    const t=player.time,k=player.playing?times.findIndex((s,j)=>s<=t&&times[j+1]>t):-1;
    const clock=player.playing?(k>=0?bar.value+'小節 · '+(k+1)+' / 16':'表示小節の外を再生中'):'';
    if($('stepClock').textContent!==clock)$('stepClock').textContent=clock;
    if(k!==last){
      heads[last]?.classList.remove('now');heads[k]?.classList.add('now');last=k;
    }
    const play=player.playing?'一時停止':'再生',loop=player.loop?'反復 '+player.range.first+'–'+player.range.last:'ループ';
    if($('stepPlay').textContent!==play)$('stepPlay').textContent=play;
    if($('stepLoop').textContent!==loop)$('stepLoop').textContent=loop;
    requestAnimationFrame(follow);
  }
  follow();
}
