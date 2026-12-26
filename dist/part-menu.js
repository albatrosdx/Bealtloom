import {tracks,partCount} from './project.js';
import {duplicatePart,editParts} from './parts.js';

export function partMenu(project,song,showDialog,commit,openRoll,openBars,arrange,lab,openPhrases){
  const $=id=>document.getElementById(id);
  const count=partCount(project.config),sizes=Array(count).fill(0);
  for(const e of song.events)sizes[e.track]++;
  const name=i=>(i+1)+' '+tracks[i][0];
  const labels=sizes.map((n,i)=>{
    const copy=project.config.copies?.[i];
    return name(i)+(copy&&copy.voice!==i?' ← '+tracks[copy.voice][0]:'')+' · '+n+'音';
  });
  showDialog('パート編集',`
    <div class="choices partModes"><button id="rollMode">ピアノロール</button><button id="bulkMode">一括編集</button><button id="copyMode">複製</button><button id="barMode">部分再生成</button></div>
    <div class="choices arrangeModes"><button id="harmonic">コード進行</button><button id="structure">曲構成</button><button id="feel">ヒューマナイズ</button></div>
    <div class="choices arrangeModes"><button id="stepMode">ドラムステップ</button><button id="transitionMode">場面転換 FX</button><button id="phraseModeOpen" title="フレーズライブラリ">フレーズ</button></div>
    <form id="bulkForm">
      <div class="row partActions"><strong id="selection" role="status"></strong>
        <button class="tool" type="button" id="checkAll">全選択</button>
        <button class="tool" type="button" id="clearParts">選択解除</button></div>
      <div id="partList">${sizes.map((n,i)=>`<label style="--part:${tracks[i][2]}">
        <input type="checkbox" value="${i}"><span>${name(i)}<br><b>${project.volumes[i]}% · ${project.muted[i]?'ミュート':n+'音'}${project.solo===i?' · ソロ':''}</b></span></label>`).join('')}</div>
      <div class="partFields"><label>音量（%）<input type="number" min="0" max="100" placeholder="変更なし" id="partVolume"></label>
        <label>ミュート<select id="partMute"><option value="">変更なし</option><option value="on">ミュート</option><option value="off">解除</option></select></label></div>
      <small>ミュートの変更でソロも解除します。音量未指定で解除すると、0% のパートは 80% に戻ります。</small>
      <button class="primary" id="applyParts">選択したパートに適用</button>
    </form>
    <form id="copyForm" hidden>
      <label>複製元<select id="copySource"></select></label>
      <label>複製先<select id="copyTarget" required></select></label>
      <small>現在の${count}枠内で音符・音源・EQ・音量・ミュートを複製します。複製先の名前は残り、再生成でその楽器に戻ります。</small>
      <p id="copyNotice" role="status"></p>
      <button class="primary" id="copyPart" disabled>上書きして複製</button>
    </form>`);
  $('stepMode').onclick=lab.steps;
  $('transitionMode').onclick=lab.fx;
  $('dialog').className='wide';
  function mode(copy){
    $('bulkForm').hidden=copy;
    $('copyForm').hidden=!copy;
    $('bulkMode').setAttribute('aria-pressed',String(!copy));
    $('copyMode').setAttribute('aria-pressed',String(copy));
  }
  for(const mode of ['harmonic','structure','feel'])$(mode).onclick=()=>arrange(mode);
  $('phraseModeOpen').onclick=()=>openPhrases(selected()[0]??0);
  $('rollMode').onclick=()=>openRoll(selected()[0]??0);
  $('bulkMode').onclick=()=>mode(false);
  $('copyMode').onclick=()=>mode(true);
  $('barMode').onclick=()=>openBars(selected()[0]??0);
  mode(false);

  const boxes=Array.from($('partList').querySelectorAll('input'));
  const selected=()=>boxes.filter(b=>b.checked).map(b=>+b.value);
  const volume=$('partVolume'),mute=$('partMute');
  function refresh(){
    const n=selected().length;
    $('selection').textContent=n+' / '+count+' 選択';
    $('applyParts').disabled=!n||(!volume.value&&!mute.value)||!volume.validity.valid;
  }
  function selectAll(value){
    boxes.forEach(b=>b.checked=value);
    refresh();
  }
  $('checkAll').onclick=()=>selectAll(true);
  $('clearParts').onclick=()=>selectAll(false);
  $('bulkForm').oninput=refresh;
  refresh();
  $('bulkForm').onsubmit=e=>{
    e.preventDefault();
    const ids=selected(),changes=[];
    const options={};
    if(volume.value){
      options.volume=+volume.value;
      changes.push('音量 '+volume.value+'%');
    }
    if(mute.value){
      options.muted=mute.value==='on';
      changes.push(options.muted?'ミュート':'ミュート解除');
    }
    commit(editParts(project,ids,options),ids.length+'パート · '+changes.join(' / '));
  };

  const source=$('copySource'),target=$('copyTarget');
  labels.forEach((label,i)=>{if(sizes[i])source.add(new Option(label,i))});
  source.onchange=()=>{
    target.replaceChildren(new Option('複製先を選択',''));
    labels.forEach((label,i)=>{if(i!==+source.value)target.add(new Option(label,i))});
    target.onchange();
  };
  target.onchange=()=>{
    $('copyPart').disabled=!target.value||!source.value;
    $('copyNotice').textContent=target.value?
      labels[+target.value]+' の音符と設定を '+name(+source.value)+' の内容で上書きします。':'';
  };
  source.onchange();
  $('copyForm').onsubmit=e=>{
    e.preventDefault();
    const from=+source.value,to=+target.value;
    commit(duplicatePart(project,song,from,to),name(from)+' → '+name(to)+' に複製しました',to);
  };
}
