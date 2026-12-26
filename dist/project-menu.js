import {audition} from './media-preview.js';
import {compose} from './compose.js';
import {readMidi} from './midi-import.js';
import {recordings} from './zones.js';
import {projectBlob,readProject} from './project-file.js';
import {importSamples,loadSample} from './sample-store.js';
import {partCount,tracks} from './project.js';

const $=id=>document.getElementById(id);
export const projectOptions=`<div class="projectOptions">
  <button class="tool" id="projectSave">プロジェクトを保存</button>
  <button class="tool" id="projectOpen">プロジェクト・MIDIを開く</button>
</div>`;

export function bindProjectMenu({player,showDialog,project,sampleCache,downloadable,prepare,apply}){
  const modal=$('dialog');
  function prompt(title,body,action){
    showDialog(title,body+`<small role="status" id="fileStatus"></small>
      <div class="tools"><button class="tool" id="fileCancel">取消</button>
      <button class="primary" id="fileConfirm" disabled>${action}</button></div>`);
    $('fileCancel').onclick=()=>modal.close();
    const status=$('fileStatus'),confirm=$('fileConfirm');
    return {status,confirm,active:()=>modal.open&&confirm.isConnected};
  }
  $('projectSave').onclick=async()=>{
    const {status,confirm,active}=prompt('プロジェクトを保存',
      '<strong id="fileTitle"></strong>音符・生成設定・ミックスを再編集用のJSONに保存します。履歴や別の曲は含みません。<div id="fileSamples"></div>','保存する');
    $('fileTitle').textContent=project.title;
    const list=$('fileSamples'),choices=new Map();
    const samples=recordings(project).filter(([i])=>+i<project.volumes.length);
    if(samples.length){
      list.textContent='同梱する録音を選択（未選択の範囲は除外、全て外すと合成音）';
      status.textContent='録音を確認中…';
    }
    for(const [,s] of samples){
      if(choices.has(s.id))continue;
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';
      const names=samples.filter(([,v])=>v.id===s.id).map(([j])=>tracks[j][0]);
      label.append(input,names.join('・')+' ／ '+s.name);
      list.append(label);
      try{
        const sample=sampleCache.get(s.id)??await loadSample(s.id);
        choices.set(s.id,{input,sample});
      }catch{
        input.disabled=true;
        label.append('（録音なし）');
        choices.set(s.id,{input});
      }
      if(!active())return;
    }
    status.textContent='';
    confirm.disabled=false;
    confirm.onclick=()=>{
      try{
        const selected=new Map();
        for(const [id,{input,sample}] of choices)if(input.checked)selected.set(id,sample);
        downloadable(projectBlob(project,selected),'beatloom.json');
        modal.close();
      }catch(e){status.textContent=e.message}
    };
  };

  $('projectOpen').onclick=()=>{
    const {status,confirm,active}=prompt('プロジェクト・MIDIを開く',
      `<label for="filePick">プロジェクトまたは自動保存のJSON（72 MBまで）、MIDI（4 MBまで）</label>
      <input id="filePick" type="file" accept=".mid,.midi,.json,application/json">
      <strong id="filePreview"></strong><button class="tool" hidden id="hearMidi">冒頭6秒を試聴</button>`,'開く');
    const picker=$('filePick'),preview=$('filePreview');
    const hear=$('hearMidi');
    let stop;
    modal.addEventListener('close',()=>stop?.(),{once:true});
    picker.focus();
    picker.onchange=async()=>{
      const file=picker.files[0];
      if(!file)return;
      stop?.();hear.hidden=true;
      picker.value='';picker.disabled=confirm.disabled=true;
      preview.textContent='';status.textContent='確認中…';
      let result;
      try{result=await (/\.midi?$/i.test(file.name)?readMidi(file):readProject(file))}
      catch(e){status.textContent=e.message;return}
      finally{picker.disabled=false}
      if(!active())return;
      const {project:next,bank,missing,notes,legacy}=result,c=next.config;
      preview.textContent=`${next.title} ／ ${c.bars}小節・${partCount(c)}パート・${notes}音・録音${bank.size}件${legacy?'（自動保存）':''}`;
      if(result.midi){
        hear.hidden=false;
        hear.onclick=()=>{stop?.();stop=audition(player,c,compose(c).events)};
      }
      status.style.whiteSpace='pre-line';
      status.textContent=(result.midi?result.midi+'\n':'')+(missing.length?'未同梱の範囲は除外し、全て外れたパートは合成音になります。'+missing.join('、')+'。 ':'')+
        '編集中の曲は履歴に残し、開いた曲に切り替えます。';
      confirm.textContent=missing.length?'未同梱分を除いて開く':'開く';
      confirm.disabled=false;
      confirm.onclick=async()=>{
        picker.disabled=confirm.disabled=true;
        let batch;
        const target=structuredClone(next);
        try{
          batch=await importSamples(bank);
          if(!active())return batch.rollback();
          for(const [,s] of recordings(target))s.id=batch.ids.get(s.id);
          prepare(target);
        }catch(e){
          status.textContent=e.message;
          if(batch){
            try{await batch.rollback()}
            catch{status.textContent+=' 追加した録音を削除できませんでした。'}
          }
          picker.disabled=confirm.disabled=false;
          return;
        }
        for(const [alias,id] of batch.ids)sampleCache.set(id,bank.get(alias));
        modal.close();apply(target);
      };
    };
  };
}
