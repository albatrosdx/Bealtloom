import {effects,transitionPCM,validTransitions} from './transitions.js';
import {playPreview} from './tone-preview.js';
import {secondsAt} from './time.js';

export function transitionEditor({read,showDialog,player,commit,togglePlay}){
  const {song}=read(),$=id=>document.getElementById(id);
  showDialog('場面転換 FX',`<div id="beatLab">
    <div class="prLine"><select id="fxKind" aria-label="効果音"></select><button id="fxHear">試聴</button>
    <button id="fxPlay">再生 / 停止</button></div>
    <form id="fxPlace" class="prLine"><label>小節 <input id="fxBar" type="number" min="1" max="${song.bars}" value="1" required></label>
    <label>拍 <input id="fxBeat" type="number" min="1" max="4.999" step="any" value="1" required></label>
    <label>長さ（拍） <input id="fxSpan" type="number" min=".25" max="16" step="any" value="4" required></label>
    <button>配置</button></form><small>開始拍は1から。4拍なら次の小節の同じ拍まで。第4パートの音量・ミュート・EQが適用されます。</small>
    <output id="labInfo" role="status"></output><div id="fxRows"></div></div>`);
  for(const [id,name] of Object.entries(effects))$('fxKind').add(new Option(name,id));
  let stop;
  function silence(){stop?.();stop=null;$('fxHear').textContent='試聴'}
  $('dialog').addEventListener('close',silence,{once:true});
  function value(){
    return {kind:$('fxKind').value,beat:(+$('fxBar').value-1)*4+(+$('fxBeat').value-1),length:+$('fxSpan').value};
  }
  $('fxHear').onclick=()=>{
    if(stop)return silence();
    if(!$('fxPlace').reportValidity())return;
    const {kind,beat,length}=value(),rate=32000;
    if(beat+length>song.bars*4){$('labInfo').textContent='曲の終わりを超えています';return}
    const size=Math.round(rate*(secondsAt(song,beat+length)-secondsAt(song,beat)));
    stop=playPreview(player,transitionPCM(kind,rate,size),rate,silence);
    $('fxHear').textContent='試聴停止';
  };
  $('fxPlay').onclick=()=>{silence();togglePlay()};
  function save(rows){
    silence();
    const next=structuredClone(read().project),c=next.config;
    if(rows.length)c.transitions=rows;
    else delete c.transitions;
    if(!validTransitions(c))return $('labInfo').textContent='曲内に収めてください（128件・合計512拍まで）';
    try{commit(next,3);draw();$('labInfo').textContent=''}
    catch(e){$('labInfo').textContent=e.message}
  }
  function draw(){
    const rows=read().project.config.transitions??[];
    $('fxRows').replaceChildren();
    rows.forEach(({kind,beat,length},i)=>{
      const row=document.createElement('div'),del=document.createElement('button');
      row.className='prLine';
      row.textContent=effects[kind]+' · '+(1+Math.floor(beat/4))+'小節 '+Number((1+beat%4).toFixed(4))+'拍目 / '+length+'拍';
      del.textContent='削除';del.onclick=()=>save(rows.filter((_,j)=>i!==j));
      row.append(del);$('fxRows').append(row);
    });
  }
  $('fxPlace').onsubmit=e=>{
    e.preventDefault();
    save([...(read().project.config.transitions??[]),value()].sort((a,b)=>a.beat-b.beat));
  };
  draw();
}
