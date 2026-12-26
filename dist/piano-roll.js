import {partCount,tracks} from './project.js';
import {secondsAt} from './time.js';
import {loopRange} from './loop.js';
import {bounded,clamp,editNote,lanes} from './note-edit.js';

const X=96,Y=28,W=54;
const pitch=n=>'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')[n%12]+(Math.floor(n/12)-1);
const drums={36:'キック',38:'スネア',39:'クラップ',42:'HH',45:'タム',46:'Open',49:'Crash',51:'Ride'};
const $=id=>document.getElementById(id);

export function pianoRoll(track,showDialog,{read,player,refreshLoop,togglePlay,commit,back,forward}){
  const {song,project}=read(),end=song.bars*4;
  const past=[],future=[];
  let notes=[],rows,selected=null,drag;
  showDialog('ピアノロール',`
    <div id="piano">
      <div class="prLine">
        <select id="prPart" aria-label="パート"></select>
        <button id="prUndo">元に戻す</button><button id="prRedo">やり直す</button>
        <button id="prPlay">再生</button>
      </div>
      <div class="prLine">
        <label>小節 <select id="prBar"></select></label>
        <button id="prLoop">ループ</button>
        <label>吸着 <select id="prSnap"><option value="1">1拍</option><option value="2">½拍</option>
        <option value="3">⅓拍</option><option value="4" selected>¼拍</option><option value="8">⅛拍</option>
        <option value="96">微細</option></select></label>
      </div>
      <div id="prView" tabindex="0" aria-label="ピアノロール。矢印で移動、Shiftと左右で長さ変更">
        <div id="prBoard"><div id="prTime"></div><div id="prKeys"></div><div id="prNotes"></div><div id="prHead"></div></div>
      </div>
      <div class="prLine">
        <button id="prPrev">前の音</button><button id="prNext">次の音</button>
        <output id="prStatus"></output><button id="prDelete">削除</button>
      </div>
      <form id="prForm">
        <label>開始拍 (0〜)<input id="prBeat" type="number" step="any" required></label>
        <label>音高<select id="prPitch"></select></label>
        <label>長さ (拍)<input id="prLength" type="number" step="any" required></label>
        <button id="prApply">変更</button><button type="button" id="prAdd">追加</button>
      </form>
      <small>空白をタップで追加。音符をドラッグで移動、右端で長さ変更。重なる音は前後のボタンで選べます。矢印で移動、Shift＋左右で長さ変更、Delete で削除。編集は自動保存され、パート再生成で置き換わります。</small>
    </div>`);
  $('dialog').className='pianoDialog';
  const view=$('prView'),board=$('prBoard'),bar=$('prBar'),snap=$('prSnap');
  const beat=$('prBeat'),key=$('prPitch'),length=$('prLength'),part=$('prPart');
  tracks.slice(0,partCount(project.config)).forEach(([name],i)=>part.add(new Option((i+1)+' '+name,i)));
  board.style.width=W+end*X+'px';
  for(let n=1;n<=song.bars;n++){
    bar.add(new Option(n,n));
    const mark=document.createElement('span');
    mark.textContent=n+' 小節';
    $('prTime').append(mark);
  }
  function transport(){
    $('prPlay').textContent=player.playing?'一時停止':'再生';
    $('prLoop').setAttribute('aria-pressed',String(player.loop));
    $('prLoop').textContent=player.loop?'反復 '+player.range.first+'–'+player.range.last:'ループ';
  }
  const head=$('prHead'),play=$('prPlay');
  function follow(){
    if(!$('dialog').open||!head.isConnected)return;
    if(player.playing){
      // Invert the score clock, including tempo changes, to subpixel precision.
      let lo=0,hi=end;
      const time=player.time;
      while(hi-lo>1/X){
        const mid=(lo+hi)/2;
        if(secondsAt(song,mid)<time)lo=mid;
        else hi=mid;
      }
      head.style.transform='translateX('+(lo*X)+'px)';
    }
    head.hidden=!player.playing;
    if(!player.playing&&play.textContent!=='再生')transport();
    requestAnimationFrame(follow);
  }
  follow();
  $('prPlay').onclick=()=>{togglePlay();transport()};
  $('prLoop').onclick=()=>{
    const n=+bar.value;
    player.setLoop(!(player.loop&&player.range.first===n&&player.range.last===n),loopRange(song,n,n));
    refreshLoop();transport();
  };
  bar.onchange=()=>{
    view.scrollLeft=(bar.value-1)*4*X;
    select(null);
    const start=(bar.value-1)*4;
    beat.value=start;
    const local=notes.filter(e=>e.beat>=start&&e.beat<start+4)
      .map(e=>rows.indexOf(e.note)).sort((a,b)=>a-b);
    if(local.length){
      const center=local[Math.floor(local.length/2)];
      view.scrollTop=(center+1)*Y-view.clientHeight/2;
      key.value=rows[center];
    }
  };
  snap.onchange=()=>board.style.setProperty('--step',X/Math.min(8,+snap.value)+'px');
  snap.onchange();
  function place(el,e){
    el.style.left=W+e.beat*X+'px';
    el.style.top=Y*(1+rows.indexOf(e.note))+'px';
    el.style.width=Math.max(12,e.length*X)+'px';
  }
  function select(index,reveal=false){
    selected=index;
    $('prNotes').querySelector('.chosen')?.classList.remove('chosen');
    const e=notes[index];
    $('prStatus').textContent=(e?(index+1)+' / ':'')+notes.length+' 音';
    $('prDelete').disabled=$('prApply').disabled=!e;
    $('prNext').disabled=$('prPrev').disabled=!notes.length;
    if(!e)return;
    const el=$('prNotes').children[index];
    el.classList.add('chosen');
    beat.value=e.beat;key.value=e.note;length.value=e.length;
    bar.value=1+Math.floor(e.beat/4);
    if(reveal){
      if(el.offsetLeft<view.scrollLeft+W||el.offsetLeft+16>view.scrollLeft+view.clientWidth)
        view.scrollLeft=e.beat*X-36;
      if(el.offsetTop<view.scrollTop+Y||el.offsetTop+Y>view.scrollTop+view.clientHeight)
        view.scrollTop=el.offsetTop-view.clientHeight/2;
    }
  }
  function draw(index,reveal=true){
    notes=read().song.events.filter(e=>e.track===track);
    $('prNotes').replaceChildren(...notes.map((e,i)=>{
      const el=document.createElement('div');
      el.dataset.index=i;
      el.title=pitch(e.note)+' · '+e.beat+' 拍';
      el.append(document.createElement('i'));
      place(el,e);
      return el;
    }));
    $('prUndo').disabled=!past.length;
    $('prRedo').disabled=!future.length;
    select(index,reveal);transport();
  }
  function open(i,index=null){
    track=i;part.value=i;
    rows=lanes(read().project,i,read().song);
    board.style.height=Y*(rows.length+1)+'px';
    board.style.setProperty('--tone',tracks[i][2]);
    key.replaceChildren();
    $('prKeys').replaceChildren(...rows.map(n=>{
      const label=document.createElement('span');
      label.textContent=rows.length===128?pitch(n):drums[n]??n;
      label.classList.toggle('sharp',pitch(n).includes('♯'));
      key.add(new Option(label.textContent===String(n)?n:label.textContent+' · '+n,n));
      return label;
    }));
    const n=rows.length===128?60:rows.at(-1);
    key.value=n;length.value=.5;
    bar.value=player.loop?player.range.first:1;
    view.scrollLeft=(bar.value-1)*4*X;
    beat.value=(bar.value-1)*4;
    view.scrollTop=rows.indexOf(n)*Y-view.clientHeight/2;
    draw(index);
    if(index===null&&notes.length){
      const first=notes.findIndex(e=>e.beat>=(bar.value-1)*4);
      const initial=first<0?0:first;
      view.scrollTop=rows.indexOf(notes[initial].note)*Y-view.clientHeight/2+Y;
      select(initial,true);
    }
  }
  part.onchange=()=>open(+part.value);
  function change(index,value){
    const state=read(),result=editNote(state.project,state.song,track,index,value);
    if(!result)return;
    past.push({track,before:selected,after:result.selected});
    if(past.length>50)past.shift();
    future.length=0;
    commit(result.next,track);
    draw(result.selected);
  }
  function undo(reverse){
    if(drag)return;
    const item=(reverse?future:past).pop();
    if(!item)return;
    (reverse?forward:back)();
    (reverse?past:future).push(item);
    open(item.track,reverse?item.after:item.before);
  }
  $('prUndo').onclick=()=>undo(false);
  $('prRedo').onclick=()=>undo(true);
  $('prPrev').onclick=()=>select(selected===null||!selected?notes.length-1:selected-1,true);
  $('prNext').onclick=()=>select(selected===null?0:(selected+1)%notes.length,true);
  $('prDelete').onclick=()=>change(selected,null);
  const fields=()=>({beat:+beat.value,note:+key.value,length:+length.value});
  $('prForm').onsubmit=e=>{e.preventDefault();if(selected!==null)change(selected,fields())};
  $('prAdd').onclick=()=>{if($('prForm').reportValidity())change(null,fields())};
  const quantize=b=>Math.round(b*snap.value)/snap.value;
  board.onclick=e=>{
    if(e.target!==board||e.offsetX<W||e.offsetY<Y)return;
    const b=clamp(quantize((e.offsetX-W)/X),end-1/snap.value);
    change(null,{beat:b,note:rows[Math.floor(e.offsetY/Y)-1],length:1/snap.value});
    view.focus({preventScroll:true});
  };
  board.onpointerdown=e=>{
    const el=e.target.closest('[data-index]');
    if(!el||e.button!==0||drag||!e.isPrimary)return;
    view.focus({preventScroll:true});
    select(+el.dataset.index);
    drag={el,id:e.pointerId,x:e.clientX,y:e.clientY,resize:e.target.tagName==='I',original:notes[selected]};
    el.setPointerCapture(e.pointerId);
  };
  board.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y,{original:o,resize}=drag;
    if(Math.hypot(dx,dy)<4){drag.value=null;place(drag.el,o);return}
    const value={...o};
    if(resize)value.length=Math.max(1/snap.value,quantize(o.length+dx/X));
    else{
      if(Math.abs(dx)>3)value.beat=clamp(quantize(o.beat+dx/X),Math.max(0,end-o.length));
      value.note=rows[clamp(rows.indexOf(o.note)+Math.round(dy/Y),rows.length-1)];
    }
    drag.value=bounded(value,end);
    place(drag.el,drag.value);
  };
  board.onpointerup=board.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    const {el,original,value}=drag;
    drag=null;place(el,original);
    if(e.type==='pointerup'&&value)change(selected,value);
  };
  $('piano').onkeydown=e=>{
    if(drag||e.target.tagName==='INPUT')return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault();undo(e.shiftKey);return;
    }
    if(e.target!==view)return;
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)$('prPlay').click();return}
    if(selected===null)return;
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();change(selected,null);return}
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    const v={...notes[selected]},d=['ArrowRight','ArrowDown'].includes(e.key)?1:-1;
    if(['ArrowUp','ArrowDown'].includes(e.key))v.note=rows[clamp(rows.indexOf(v.note)+d,rows.length-1)];
    else if(e.shiftKey)v.length+=d/snap.value;
    else v.beat=clamp(v.beat+d/snap.value,Math.max(0,end-v.length));
    change(selected,v);
  };
  open(track);
}
