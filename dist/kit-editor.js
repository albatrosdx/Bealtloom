import {colors,drums,pieces,setKit} from './drum-kit.js';
import {lanes} from './note-edit.js';
import {renderTrack} from './synth.js';
import {playPreview} from './tone-preview.js';

export function kitEditor(root,project,song,index,player,silence,listen,commit){
  const notes=pieces.filter(n=>lanes(project,index,song).includes(n));
  const current=project.config.drumKits?.[index]??{};
  root.innerHTML='<strong>ドラムキット</strong><small>キックは独立。候補を選び、試聴してから適用できます。</small>';
  for(const n of [0,...notes]){
    const row=document.createElement('div'),name=drums[n]??'一括';
    row.className='prLine';
    row.innerHTML='<label>'+name+' <select></select></label><button class="tool">▶ 試聴</button><button class="tool">適用</button>';
    const select=row.querySelector('select'),[hear,apply]=row.querySelectorAll('button');
    const value=n?current[n]:current[notes[0]];
    const mixed=!n&&notes.some(k=>current[k]!==value);
    if(mixed)select.add(new Option('個別','mixed'));
    for(const [id,label] of Object.entries(colors))select.add(new Option(label,id));
    select.value=mixed?'mixed':value??'';
    function update(){
      hear.disabled=apply.disabled=select.value==='mixed';
    }
    select.onchange=()=>{silence();update()};
    update();
    function candidate(){
      const next=structuredClone(project),kit={...current};
      for(const key of n?[n]:notes){
        if(select.value)kit[key]=select.value;
        else delete kit[key];
      }
      setKit(next.config,index,kit);
      return next;
    }
    hear.setAttribute('aria-label',name+'を試聴');
    apply.setAttribute('aria-label',name+'に適用');
    hear.onclick=()=>{
      const stopping=hear.textContent.includes('停止');
      silence();
      if(stopping)return;
      const c=candidate().config,pattern=n?[n,n,n]:[36,42,38,39,46,...notes.filter(x=>x===45||x>=49)];
      const events=pattern.map((note,i)=>({track:index,note,length:.25,beat:i*.36*c.bpm/60,velocity:i===1?.55:.93}));
      const pcm=renderTrack(c,events,index,32000,32000+11520*events.length);
      listen(hear,playPreview(player,pcm,32000,silence));
    };
    apply.onclick=()=>commit(candidate());
    root.append(row);
  }
}
