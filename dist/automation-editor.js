import {tracks,partCount} from './project.js';
import {secondsAt} from './time.js';

export function automationEditor(root,project,song,index,player,togglePlay,commit){
  const {config}=project,end=song.bars*4;
  root.innerHTML=`<details><summary>オートメーション <span></span></summary>
    <div class="autoRow"><select aria-label="対象"></select><button class="tool" data-enable></button></div>
    <small data-help></small>
    <svg viewBox="0 0 500 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 60H500 M125 0V120 M250 0V120 M375 0V120" stroke="currentColor" opacity=".24"/>
      <polyline fill="none" stroke="currentColor" stroke-width="2"/>
      <g></g>
      <line y2="120" stroke="#58d8c0" stroke-width="2" pointer-events="none"/>
    </svg>
    <div class="autoRow"><small>曲頭</small><small>時間で直線補間・両端は一定</small><small>曲末</small></div>
    <select aria-label="編集するポイント" data-list></select>
    <div class="autoRow">
      <label>小節<input type="number" min="1" max="${song.bars+1}" required></label>
      <label>拍<input type="number" min="1" max="4" required></label>
      <label>値 (%)<input type="number" min="0" max="100" required></label>
    </div>
    <div class="autoRow"><button class="tool" data-play></button><button class="tool" data-remove>削除</button>
      <button class="primary" data-save></button></div>
    <small role="status"></small>
  </details>`;
  const find=s=>root.querySelector(s);
  const target=find('select'),list=find('[data-list]'),enable=find('[data-enable]');
  const [bar,beat,value]=root.querySelectorAll('input');
  const save=find('[data-save]'),remove=find('[data-remove]'),play=find('[data-play]');
  const status=find('[role=status]'),slot=()=>config.automation?.[target.value];
  const points=()=>slot()?.points??[];
  const at=()=>(bar.valueAsNumber-1)*4+beat.valueAsNumber-1;
  const time=b=>secondsAt(song,b);
  const label=b=>b===end?'曲末':(1+Math.floor(b/4))+'小節 '+(b%4+1)+'拍';
  const base=()=>target.value==='reverb'?(project.fx?.reverb??(config.pro?19:0)):100;
  function select(i,b=points()[i]?.[0]??0,v=points()[i]?.[1]??base()){
    list.value=String(i);
    bar.value=1+Math.floor(b/4);beat.value=b%4+1;value.value=v;
    remove.disabled=i<0;
    save.textContent=i<0?'追加':'更新';
    status.textContent='グラフを押して位置と値を指定。曲末は '+(song.bars+1)+' 小節 1 拍です。';
    for(const dot of root.querySelectorAll('circle'))dot.setAttribute('fill',+dot.dataset.i===i?'white':'currentColor');
  }
  function refresh(i=-1){
    const data=config.automation??{},key=target.value||String(index),p=data[key]?.points??[];
    const names=tracks.slice(0,partCount(config)).map(([name],n)=>[String(n),'音量 · '+name]);
    names.push(['reverb','リバーブ · 全体']);
    target.replaceChildren(...names.map(([k,name])=>new Option((data[k]?.enabled?'● ':'')+name,k)));
    target.value=key;
    find('span').textContent=Object.values(data).filter(l=>l.enabled).length+' 件 ON';
    enable.disabled=!p.length;
    enable.textContent=slot()?.enabled?'ON':'OFF';
    enable.setAttribute('aria-pressed',String(!!slot()?.enabled));
    enable.setAttribute('aria-label','対象のオートメーション');
    find('[data-help]').textContent=key==='reverb'?'ON の間は下のリバーブ設定を置き換えます。':'ミキサー音量を 100% とした倍率です。';
    const xy=([b,v])=>[500*time(b)/song.duration,116-1.12*v];
    const coords=p.map(xy);
    const y=116-base()*1.12;
    find('polyline').setAttribute('points',[[0,coords[0]?.[1]??y],...coords,[500,coords.at(-1)?.[1]??y]].join(' '));
    find('g').innerHTML=coords.map(([x,y],n)=>`<circle data-i="${n}" cx="${x}" cy="${y}" r="5"/>`).join('');
    list.replaceChildren(new Option('＋ 新しいポイント',-1),...p.map(([b,v],n)=>new Option(label(b)+' · '+v+'%',n)));
    select(i);
  }
  function write(p,i,enabled=slot()?.enabled??true){
    const key=target.value;
    if(p.length)(config.automation??={})[key]={enabled,points:p};
    else{
      delete config.automation[key];
      if(!Object.keys(config.automation).length)delete config.automation;
    }
    commit();refresh(i);
    status.textContent='保存しました。'+(enabled||!p.length?'':'現在 OFF です。');
  }
  target.onchange=()=>refresh();
  list.onchange=()=>select(+list.value);
  enable.onclick=()=>write(points(),+list.value,!slot().enabled);
  remove.onclick=()=>write(points().filter((_,i)=>i!==+list.value),-1);
  save.onclick=()=>{
    if(![bar,beat,value].every(input=>input.reportValidity()))return;
    const b=at(),p=points().filter((_,i)=>i!==+list.value);
    if(b>end){status.textContent='曲末を超えています。';return}
    if(p.some(row=>row[0]===b)){status.textContent='同じ拍のポイントを選んで更新してください。';return}
    p.push([b,value.valueAsNumber]);
    p.sort((a,b)=>a[0]-b[0]);
    write(p,p.findIndex(row=>row[0]===b));
  };
  find('svg').onclick=e=>{
    const rect=find('svg').getBoundingClientRect();
    const t=(e.clientX-rect.left)/rect.width*song.duration;
    let b=0;
    while(b<end&&t>(time(b)+time(b+1))/2)b++;
    const i=e.target.dataset.i;
    if(i!==undefined)select(+i);
    else select(+list.value,b,Math.max(0,Math.min(100,Math.round((116-120*(e.clientY-rect.top)/rect.height)/1.12))));
  };
  const cursor=find('line');
  let playing,frame;
  function transport(){
    if(playing!==player.playing){
      playing=player.playing;
      play.textContent=playing?'一時停止':'試聴';
    }
    cursor.setAttribute('transform','translate('+500*player.time/song.duration+' 0)');
  }
  play.onclick=()=>{togglePlay();transport()};
  find('details').ontoggle=()=>{
    cancelAnimationFrame(frame);
    if(!find('details').open)return;
    const update=()=>{
      transport();
      if(root.isConnected&&root.closest('dialog')?.open&&find('details').open)frame=requestAnimationFrame(update);
    };
    update();
  };
  refresh();
}
