import {tracks} from './project.js';
const profiles={
  '透明感':[128,14,7,18,[-3,-1,2]],
  '重低音':[92,8,4,42,[2,-2,-3]],
  '迫力':[110,10,8,62,[1,1,-1]],
  'ライブ感':[148,43,16,12,[-2,1,0]]
};
export function profile(name,fx){
  const [width,reverb,delay,sidechain,bands]=profiles[name];
  return {width,reverb,delay,sidechain,master:true,compress:name!=='ライブ感',eq:fx.eq.map(()=>bands.slice())};
}

export function mixPresets(root,get,apply,play){
  let before,selected;
  root.innerHTML='<strong>音質プリセット</strong><div class="prLine"></div><small>選ぶと全パートのEQと音響を適用。比較前の調整はこの画面で復帰できます。</small>';
  const line=root.querySelector('div');
  function button(text,click){
    const b=document.createElement('button');
    b.className='tool';b.textContent=text;b.onclick=click;line.append(b);
    return b;
  }
  for(const name of Object.keys(profiles)){
    const b=button(name,()=>{
      if(!selected)before=structuredClone(get());
      if(!apply(profile(name,get()??{eq:tracks})))return;
      selected?.setAttribute('aria-pressed','false');
      selected=b;b.setAttribute('aria-pressed','true');reset.disabled=false;
    });
  }
  button('再生 / 停止',play);
  const reset=button('比較前に戻す',()=>{
    if(!apply(before))return;
    selected.setAttribute('aria-pressed','false');
    selected=null;reset.disabled=true;
  });
  reset.disabled=true;
}
