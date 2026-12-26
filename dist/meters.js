function meter(name){
  const el=document.createElement('span');
  el.className='peakMeter';
  el.setAttribute('role','meter');
  el.setAttribute('aria-label',name+'のピーク');
  el.setAttribute('aria-valuemin','-60');
  el.setAttribute('aria-valuemax','0');
  el.innerHTML='<span></span>';
  let last;
  function show(peak){
    const db=20*Math.log10(peak);
    const value=Math.max(-60,Math.min(0,db));
    const text=db<-60?'−∞ dBFS':db.toFixed(1)+' dBFS';
    if(text===last)return;
    last=text;
    el.title=text;
    el.setAttribute('aria-valuenow',value.toFixed(1));
    el.setAttribute('aria-valuetext',text);
    el.firstChild.style.transform='scaleX('+((60+value)/60)+')';
  }
  show(0);
  return {el,name,show};
}

export function installMeters(player,tracks){
  const faders=document.getElementById('faders');
  const parts=Array.from(faders.children,(row,i)=>{
    const part=meter(tracks[i][0]);
    const wrap=document.createElement('div');
    wrap.className='meterFader';
    row.prepend(wrap);
    wrap.append(row.querySelector('input'),part.el);
    return part;
  });
  const master=meter('マスター');
  const panel=document.createElement('div');
  panel.className='meterPanel';
  panel.innerHTML='<div>マスター <output aria-live="off">−∞ dBFS</output><button type="button" class="tool">警告を解除</button></div>'+
    '<p role="status"></p>'+
    '<p>左右の大きい方のピークを表示。各パートは音量・パン適用後、マスターはリミッターとモニター音量の手前で測定。0 dBFS以上で音割れの恐れがあります。</p>';
  const output=panel.querySelector('output'),status=panel.querySelector('[role=status]');
  output.before(master.el);
  document.getElementById('trackfilter').before(panel);
  const warnings=new Set();
  function reset(){
    for(const m of warnings)m.el.classList.remove('over');
    warnings.clear();
    status.textContent='';
  }
  panel.querySelector('button').onclick=reset;
  player.onPeaks=peaks=>{
    const before=warnings.size;
    function update(m,peak){
      m.show(peak);
      if(peak>=1&&!warnings.has(m)){
        warnings.add(m);
        m.el.classList.add('over');
      }
    }
    parts.forEach((m,i)=>update(m,i<peaks.length-1?peaks[i]:0));
    update(master,peaks.at(-1)??0);
    if(output.textContent!==master.el.title)output.textContent=master.el.title;
    if(before!==warnings.size)status.textContent='⚠ 音割れ注意　'+Array.from(warnings,m=>m.name).join('・');
  };
  return event=>{
    if(!player.playing||player.pending)player.onPeaks([]);
    if(event==='loading')reset();
  };
}
