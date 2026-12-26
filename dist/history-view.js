import {configTitle,partCount} from './project.js';
import {instruments} from './parts.js';
import {kickNames} from './kick.js';
import {sameTake} from './history.js';

export function historyDialog(showDialog,history,current,restore){
  showDialog('自動保存の履歴',`
    <small>このブラウザに曲ごとに最大15件、全体で最大60件保存します。復元前の状態も履歴に残り、「元に戻す」で戻れます。</small>
    <label class="historyFilter"><input type="checkbox">ほかの曲も表示</label>
    <p id="historyStatus" role="status"></p><div id="versions"></div>`);
  const filter=document.querySelector('.historyFilter input');
  const list=document.getElementById('versions'),status=document.getElementById('historyStatus');
  const rows=history.list();
  function render(){
    status.textContent=history.message;
    list.replaceChildren();
    rows.forEach(({time,project},i)=>{
      const local=sameTake(current,project);
      if(!local&&!filter.checked)return;
      const button=document.createElement('button');
      button.className='option version';
      const label=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');
      title.textContent=project.title+' · '+new Date(time).toLocaleString('ja-JP')+' (#'+(rows.length-i)+')';
      meta.textContent=(local?'この曲':'別の曲')+' · '+configTitle(project.config).join(' · ')+' · '+partCount(project.config)+'パート';
      const copies=Object.keys(project.config.copies??{}).filter(i=>+i<partCount(project.config)).length;
      const muted=project.muted.slice(0,partCount(project.config)).filter(Boolean).length;
      if(copies)meta.textContent+=' · 編集・複製 '+copies;
      const voices=[];
      for(let slot=0;slot<partCount(project.config);slot++){
        const tone=project.config.instruments?.[slot],kick=project.config.kickTones?.[slot];
        if(tone)voices.push(instruments[tone].label);
        if(kick)voices.push('キック・'+kickNames[kick]);
      }
      if(voices.length)meta.textContent+=' · '+[...new Set(voices)].join('、');
      if(muted)meta.textContent+=' · ミュート '+muted;
      label.append(title,meta);
      button.disabled=JSON.stringify(project)===JSON.stringify(current);
      button.append(label,button.disabled?'編集中':'復元');
      button.onclick=()=>{
        if(!restore(project)){
          status.textContent='復元を中止しました。'+history.message;
          status.scrollIntoView({block:'nearest'});
        }
      };
      list.append(button);
    });
    if(!list.childElementCount)list.textContent='保存された履歴はありません。';
  }
  filter.onchange=render;
  render();
}
