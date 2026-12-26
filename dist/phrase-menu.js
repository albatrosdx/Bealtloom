import {capture,insertion,library} from './phrases.js';
import {tracks,partCount} from './project.js';
import {audition} from './media-preview.js';
import {projectBlob} from './project-file.js';

export function phraseMenu(project,song,showDialog,player,samples,index,apply){
  const $=id=>document.getElementById(id);
  const number=id=>`<input type="number" min="1" max="${song.bars}" value="1" id="${id}">`;
  showDialog('フレーズライブラリ',`<div id="phraseTools">
    <label>対象パート（保存・試聴・挿入）<select id="phrasePart"></select></label>
    <div class="partFields"><label>開始小節${number('phraseFirst')}</label><label>終了小節${number('phraseLast')}</label></div>
    <small>範囲内で始まる音符を末尾で切り、音色を除いて端末内に保存します。</small>
    <label>名前<input id="phraseName" maxlength="60"></label>
    <button class="tool" id="phraseSave">範囲を保存</button>
    <hr><label>保存したフレーズ<select id="phraseList"></select></label>
    <button class="tool" id="phraseRename">上の名前に変更</button>
    <button class="tool" id="phraseDelete">削除</button>
    <div class="partFields"><label>挿入開始小節${number('phraseAt')}</label>
    <label>挿入方法<select id="phraseMode"><option>重ねる</option><option>範囲を置換</option></select></label></div>
    <small id="phraseStatus" role="status"></small>
    <button class="tool" id="phraseHear">冒頭6秒を試聴</button>
    <button class="primary" id="phraseInsert">挿入</button></div>`);
  const status=$('phraseStatus'),part=$('phrasePart'),list=$('phraseList'),name=$('phraseName');
  const report=e=>status.textContent=e.name==='Error'?e.message:'保存データ・空き容量・サイト設定を確認してください。';
  let store,stop;
  try{store=library()}catch(e){report(e);$('phraseTools').querySelectorAll('button').forEach(b=>b.disabled=true);return}
  const {data,write}=store;
  tracks.slice(0,partCount(project.config)).forEach(([title],i)=>part.add(new Option(i+1+' '+title,i)));
  part.value=index;
  const selected=()=>data[list.selectedIndex];
  const overwrite=()=>$('phraseMode').selectedIndex===1;
  const plan=()=>insertion(project,song,+part.value,+$('phraseAt').value,selected(),overwrite());
  const silence=()=>{stop?.();stop=null};
  $('dialog').addEventListener('close',silence,{once:true});
  function refresh(){
    silence();
    for(const id of ['Insert','Rename','Delete','Hear'])$('phrase'+id).disabled=!selected();
    if(!selected()){status.textContent='保存済みのフレーズはありません。';return}
    try{
      const {existing}=plan();
      status.textContent='範囲内で始まる既存音 '+existing+'音を'+(overwrite()?'削除して挿入します。':'残して重ねます。');
    }catch(e){report(e);$('phraseInsert').disabled=true}
  }
  function draw(i=0){
    list.replaceChildren(...data.map(p=>new Option(p.name+' ・ '+p.bars+'小節 / '+p.rows.length+'音')));
    list.selectedIndex=i;refresh();
  }
  draw();
  for(const input of [part,list,$('phraseAt'),$('phraseMode')])input.oninput=refresh;
  const bind=(id,fn)=>$('phrase'+id).onclick=()=>{try{fn()}catch(e){report(e)}};
  bind('Save',()=>{
    write([capture(song,+part.value,+$('phraseFirst').value,+$('phraseLast').value,name.value),...data]);
    draw();status.textContent='保存しました。'+status.textContent;
  });
  bind('Rename',()=>{
    const i=list.selectedIndex;
    write(data.map(p=>p===selected()?{...p,name:name.value.trim()}:p));draw(i);
  });
  bind('Delete',()=>{
    if(confirm('「'+selected().name+'」を端末から削除しますか？')){
      write(data.filter(p=>p!==selected()));draw();
    }
  });
  bind('Hear',()=>{
    silence();
    stop=audition(player,project.config,selected().rows.map(([beat,length,note,velocity])=>({beat,length,note,velocity,track:+part.value})),samples);
  });
  bind('Insert',()=>{
    const {next,existing}=plan();
    if(overwrite()&&existing&&!confirm(existing+'音を置き換えますか？'))return;
    projectBlob(next);
    apply(next,+part.value);
  });
}
