import {decodeSample,importSamples} from './sample-store.js';
import {playPreview} from './tone-preview.js';
import {layersOf,validSample} from './zones.js';
import {renderSample} from './sampler.js';

const defaults={low:0,high:127,soft:1,loud:127,root:60,loop:false};
export function zoneEditor(el,current,player,cache,commit){
  el.inert=false;el.open=false;
  el.innerHTML=`<summary>マルチ録音を編集</summary>
  <small>最大12件。空の状態で複数追加すると選択順に強弱を分割します。鍵は0〜127（60＝中央ド）、強弱は1〜127。両端を含み、重なりは上から優先。範囲外・欠損は無音。適用前にパートを変えると破棄します。</small>
  <div></div><label class="sampleInput">録音を追加<input type="file" multiple accept="audio/*,.wav"></label>
  <small role="status"></small><button class="tool">割り当てを適用</button>`;
  const [summary,hint,list,label,msg,save]=el.children;
  const zones=current?layersOf(current).map(z=>({...defaults,...z})):[];
  const pending=new Map(),modal=document.getElementById('dialog');
  let stop;
  const silence=()=>{stop?.();stop=null};
  modal.addEventListener('close',silence,{once:true});
  el.stopZone?.();
  el.stopZone=silence;
  const live=()=>save.isConnected&&modal.open;
  const pcm=z=>pending.get(z.id)??cache.get(z.id);
  function busy(flag){
    if(!live())return;
    el.inert=flag;
    msg.textContent=flag?'準備中…':'';
  }
  function attach(input,replace){
    input.onchange=async()=>{
      const files=[...input.files];
      input.value='';
      if(!files.length)return;
      if(!replace&&files.length+zones.length>12){msg.textContent='12件までです';return}
      busy(true);
      try{
        const decoded=[];
        for(const f of files){
          if(!live())return;
          decoded.push(await decodeSample(f));
        }
        const split=!zones.length;
        files.forEach((f,i)=>{
          const id=crypto.randomUUID();
          pending.set(id,decoded[i]);
          const info={id,name:f.name.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,512)||'録音'};
          if(replace){pending.delete(replace.id);Object.assign(replace,info)}
          else zones.push({...defaults,...info,...(split?{
            soft:1+Math.round(i*127/files.length),loud:Math.round((i+1)*127/files.length)
          }:{})});
        });
        busy(false);draw();
      }catch(e){busy(false);msg.textContent=e.message}
    };
  }
  attach(label.querySelector('input'));
  function checkOverlap(){
    const overlap=zones.some((z,i)=>zones.slice(0,i).some(a=>
      z.low<=a.high&&z.high>=a.low&&z.soft<=a.loud&&z.loud>=a.soft));
    msg.textContent=overlap?'範囲が重なっています。重複する音は上の録音を使います。':'';
  }
  function draw(){
    checkOverlap();
    list.replaceChildren();
    for(const z of zones){
      const row=document.createElement('div');
      row.innerHTML=`<strong></strong><section></section>
        <label class="sampleInput">差し替え<input type="file" accept="audio/*,.wav"></label>
        <button class="tool">ループ</button> <button class="tool">基準音を試聴</button> <button class="tool">解除</button>`;
      row.firstChild.textContent=z.name+(pcm(z)?'':'（録音なし）');
      for(const [key,title] of Object.entries({root:'基準',low:'最低',high:'最高',soft:'最弱',loud:'最強'})){
        const field=document.createElement('label'),input=document.createElement('input');
        Object.assign(input,{type:'number',min:['soft','loud'].includes(key)?1:0,max:127,value:z[key]});
        input.oninput=()=>{z[key]=input.valueAsNumber;checkOverlap()};
        field.append(title,input);row.querySelector('section').append(field);
      }
      attach(row.querySelector('[type=file]'),z);
      const [loop,hear,remove]=row.querySelectorAll('button');
      loop.setAttribute('aria-pressed',z.loop);
      loop.onclick=()=>loop.setAttribute('aria-pressed',z.loop=!z.loop);
      hear.disabled=!pcm(z);
      hear.onclick=()=>{
        silence();
        stop=playPreview(player,renderSample({bpm:120},[{track:0,beat:0,note:z.root,length:3,velocity:.8}],0,32000,52000,{...z,...pcm(z)}),32000,silence);
      };
      remove.onclick=()=>{silence();pending.delete(z.id);zones.splice(zones.indexOf(z),1);draw()};
      list.append(row);
    }
  }
  draw();
  save.onclick=async()=>{
    if(zones.length&&!validSample({zones})){msg.textContent='基準・鍵域・強弱の整数と上下限を確認してください';return}
    busy(true);
    let batch;
    try{
      batch=await importSamples(pending);
      if(!live())return await batch.rollback();
      for(const [key,id] of batch.ids)cache.set(id,pending.get(key));
      busy(false);
      commit(zones.length?{zones:zones.map(z=>({...z,id:batch.ids.get(z.id)??z.id}))}:null);
    }catch(e){
      busy(false);msg.textContent=e.message;
      if(batch){
        for(const id of batch.ids.values())cache.delete(id);
        await batch.rollback().catch(()=>msg.textContent+=' 追加録音の削除に失敗しました');
      }
    }finally{if(live())el.inert=false}
  };
}
