import {qualities} from './chords.js';
import {changeChords} from './takes.js';
import {reorder} from './sections.js';
import {humanize} from './humanize.js';
import {compose} from './compose.js';
import {keyLabel,tracks,partCount,levelsFor} from './project.js';
import {validate} from './project-file.js';
import {loopRange} from './loop.js';
import {secondsAt} from './time.js';

const $=id=>document.getElementById(id);
const roots='C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ');
const label=([root,type])=>roots[root]+(type==='major'?'':type);
const options=items=>items.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('');
const names={Intro:'イントロ',Verse:'Aメロ',Build:'ビルド',Chorus:'サビ',Drop:'ドロップ',Break:'ブレイク',Final:'大サビ',Outro:'アウトロ'};

export function arranger(mode,project,song,showDialog,player,samples,commit,save){
  const title={harmonic:'コード進行',structure:'曲構成',feel:'ヒューマナイズ'}[mode];
  showDialog(title,`<div id="arrange"><div id="arrBody"></div><strong role="status" id="arrStatus"></strong>
    <div class="row"><button class="tool" id="arrCancel">取消</button><button class="primary" id="arrApply">変更を適用</button></div></div>`);
  const dialog=$('dialog'),apply=$('arrApply'),status=$('arrStatus');
  dialog.className='wide';
  $('arrCancel').onclick=()=>dialog.close();
  const {playing}=player;
  let finish=()=>{};
  const setup=mode==='structure'?structure:mode==='harmonic'?harmonic:feel;
  const build=setup(project,song,player,samples,fn=>finish=fn);
  apply.onclick=()=>{
    try{
      const next=build();
      if(JSON.stringify(next)===JSON.stringify(project)){status.textContent='変更はありません';return}
      validate(next);
      if(!save(next))throw new Error("自動保存の空き容量を確認してください");
      finish();
      commit(next,title+'を適用しました','refresh',playing);
    }catch(e){status.textContent=e.message+'（元の曲を保持）'}
  };
}

function harmonic(project,song,player){
  const c=project.config,chords=structuredClone(c.chords??{}),types=Object.keys(qualities);
  const bars=Array.from({length:c.bars},(_,i)=>i+1);
  let selected=player.range.first-1;
  $('arrBody').innerHTML=`<small>${keyLabel(c)} ・ 転調を含む実音表示。小節を選び、ルートと種類を設定してください。</small>
    <div class="choices" id="chordGrid"></div>
    <div class="partFields"><label>ルート<select id="chRoot">${options(roots)}</select></label>
    <label>種類<select id="chType">${options(types.map(k=>({major:'メジャー',m:'マイナー'})[k]??k))}</select></label></div>
    <div class="choices"><button id="chSet">設定</button><button id="chReset">既定に戻す</button><button id="chCopy">コピー先へ</button></div>
    <label>コピー先の小節<select id="chDest">${options(bars)}</select></label>
    <small>＊は指定済み。変更した小節で始まるコード・ベース・アルペジオに適用します。メロディと別の声部からの複製は保持します。</small>
    <label><input type="checkbox" id="chReplace"> 対象小節の手編集・揺れも生成音で置換</label>`;
  const protectedParts=[1,2,4].filter(i=>c.copies?.[i]?.voice===i);
  const replace=$('chReplace');
  replace.parentElement.hidden=!protectedParts.length;
  if(protectedParts.length)replace.parentElement.append('（未選択なら '+protectedParts.map(i=>tracks[i][0]).join('・')+' は全小節保護）');
  const grid=$('chordGrid'),buttons=bars.map((n,i)=>{
    const b=document.createElement('button');
    b.onclick=()=>select(i);
    grid.append(b);return b;
  });
  function select(i){
    selected=i;
    const [root,type]=chords[i]??song.harmony[i];
    $('chRoot').value=root;$('chType').value=types.indexOf(type);
    $('chDest').value=(i+1)%c.bars;
    buttons.forEach((b,j)=>{
      b.textContent=(j+1)+' · '+label(chords[j]??song.harmony[j])+(chords[j]?'＊':'');
      b.setAttribute('aria-pressed',String(j===i));
    });
    buttons[i].scrollIntoView({block:'nearest'});
    const count=bars.filter((n,j)=>String(chords[j])!==String(c.chords?.[j])).length;
    $('arrStatus').textContent=(i+1)+' 小節目　既定 '+label(song.harmony[i])+' ／ 変更 '+count+' 小節';
  }
  $('chSet').onclick=()=>{chords[selected]=[+$('chRoot').value,types[+$('chType').value]];select(selected)};
  $('chReset').onclick=()=>{delete chords[selected];select(selected)};
  $('chCopy').onclick=()=>{
    const i=+$('chDest').value;
    chords[i]=chords[selected]??song.harmony[selected];select(i);
  };
  select(selected);
  return ()=>changeChords(project,song,chords,$('chReplace').checked);
}

function structure(project,song){
  const order=song.sections.map((s,i)=>i);
  $('arrBody').innerHTML=`<small>見出しをドラッグ、または ↑ ↓ ボタンで移動。ループは小節番号を維持。分断される長音と場面転換 FX は区間末で切ります。</small><div id="sectionList"></div>`;
  const list=$('sectionList');
  function shift(i,j){
    if(j<0||j>=order.length||i===j)return;
    order.splice(j,0,...order.splice(i,1));
    draw();list.children[j].firstElementChild.focus();
    $('arrStatus').textContent=(i+1)+' 番目 → '+(j+1)+' 番目に移動';
  }
  function draw(){
    let bar=1;
    list.replaceChildren();
    order.forEach((id,i)=>{
      const s=song.sections[id],row=document.createElement('div');
      row.innerHTML=`<button>⠿ ${names[s.name]??s.name} · ${bar}–${bar+s.bars-1}</button>
        <button aria-label="上へ">↑</button><button aria-label="下へ">↓</button>`;
      bar+=s.bars;
      row.style.setProperty('--size',s.bars/song.bars*100+'%');
      const [handle,up,down]=row.children;
      up.disabled=i===0;down.disabled=i===order.length-1;
      up.onclick=()=>shift(i,i-1);down.onclick=()=>shift(i,i+1);
      handle.onkeydown=e=>{
        if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();shift(i,i+(e.key==='ArrowDown'?1:-1))}
      };
      const target=e=>Array.from(list.children).indexOf(document.elementFromPoint(e.clientX,e.clientY)?.closest('#sectionList > div'));
      handle.onpointerdown=e=>{handle.setPointerCapture(e.pointerId)};
      handle.onpointermove=e=>{
        if(handle.hasPointerCapture(e.pointerId)){
          const j=target(e);
          Array.from(list.children).forEach((r,k)=>r.classList.toggle('landing',j===k));
        }
      };
      handle.onpointerup=e=>{list.querySelector('.landing')?.classList.remove('landing');shift(i,target(e))};
      handle.onpointercancel=()=>list.querySelector('.landing')?.classList.remove('landing');
      list.append(row);
    });
  }
  draw();
  return ()=>reorder(project,song,order);
}

function feel(project,song,player,samples,onFinish){
  const {range,loop,playing,levels,fx,time}=player;
  const bars=options(Array.from({length:song.bars},(_,i)=>i+1));
  const parts=tracks.slice(0,partCount(project.config)).map(([n],i)=>(i+1)+' '+n);
  $('arrBody').innerHTML=`<label>対象パート<select id="feelTrack">${options(parts)}</select></label>
    <div class="partFields"><label>開始小節<select id="feelFirst">${bars}</select></label>
    <label>終了小節（含む）<select id="feelLast">${bars}</select></label>
    <label>タイミング ±ms<input id="feelMs" type="number" min="0" max="30" value="14"></label>
    <label>強さ ±%<input id="feelVel" type="number" min="0" max="30" value="10"></label></div>
    <label>シード（1〜9999）<input type="number" id="feelSeed" min="1" max="9999" value="1"></label>
    <small>範囲内で始まる手入力音も含みます。拍頭と同時発音を保ちます。試聴中のみ対象の消音を解除します。</small>
    <div class="choices"><button id="feelBefore">元を聴く</button><button id="feelAfter">揺れを聴く</button><button id="feelStop">停止</button></div>`;
  $('feelFirst').value=range.first-1;$('feelLast').value=range.last-1;
  const part=()=>+$('feelTrack').value;
  const selection=()=>loopRange(song,+$('feelFirst').value+1,+$('feelLast').value+1);
  function build(){
    const {first,last}=selection();
    return humanize(project,song,part(),first,last,...['feelMs','feelVel','feelSeed'].map(id=>$(id).valueAsNumber));
  }
  let preview=false,changed=null;
  function stop(){
    if(!preview)return;
    player.pause();
    if(changed!==null)player.render(project.config,song,changed,samples);
    player.mix(levels,fx);player.setLoop(loop,range);player.seek(time/song.duration);
    preview=false;changed=null;
    $('arrStatus').textContent='';
  }
  function listen(after){
    stop();
    try{
      const next=after?build():project,score=after?compose(next.config):song;
      const mix=levelsFor(project),span=selection();
      mix[part()]||=.8;
      preview=true;player.pause();
      if(after){changed=part();player.render(next.config,score,changed,samples)}
      const kicks=score.events.filter(e=>e.track===3&&e.note===36).map(e=>secondsAt(score,e.beat));
      player.mix(mix,fx&&{...fx,kicks:mix[3]?kicks:[]});
      player.setLoop(true,span);player.seek(span.start/song.duration);player.play();
      $('arrStatus').textContent=span.first+'〜'+span.last+' 小節 · '+(after?'揺れ':'元の演奏')+'を試聴中';
    }catch(e){$('arrStatus').textContent=e.message}
  }
  const cancel=()=>{stop();if(playing&&!player.playing)player.play()};
  $('dialog').addEventListener('close',cancel,{once:true});
  onFinish(()=>{$('dialog').removeEventListener('close',cancel);stop()});
  $('arrBody').oninput=stop;
  $('arrBody').onchange=()=>{
    const {first,last}=selection();
    $('feelFirst').value=first-1;$('feelLast').value=last-1;
  };
  $('feelBefore').onclick=()=>listen(false);
  $('feelAfter').onclick=()=>listen(true);
  $('feelStop').onclick=stop;
  return build;
}
