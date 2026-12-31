import {steps} from './steps.js';
import {transitionEditor} from './transition-editor.js';
import {validate} from './project-file.js';
import {mixPresets} from './mix-presets.js';
import {kitEditor} from './kit-editor.js';
import {setKit} from './drum-kit.js';
import {phraseMenu} from './phrase-menu.js';
import {activeBank,recordings} from './zones.js';
import {zoneEditor} from './zone-editor.js';
import {canUseInstrument,resetPartVoice,setInstrument,instruments,wideParts} from './parts.js';
import {kickNames,drumPart,setKick} from './kick.js';
import {renderTrack} from './synth.js';
import {previewTone,playPreview} from './tone-preview.js';
import {pianoRoll} from './piano-roll.js';
import {barPreview} from './bar-preview.js';
import {timedAutomation} from './automation.js';
import {automationEditor} from './automation-editor.js';
import {projectOptions,bindProjectMenu} from './project-menu.js';
import {arranger} from './arranger.js';
import {partMenu} from './part-menu.js';
import {createHistory,validProject} from './history.js';
import {historyDialog} from './history-view.js';
import {installMeters} from './meters.js';
import {bindLoop} from './loop.js';
import {distinctTake,motifOf} from './diversity.js';
import {zipFiles} from './zip.js';
import {styles,settings,axes,moves,themes,coverFor} from './styles.js';
import {planTempos} from './director.js';
import {secondsAt,position} from './time.js';
import {charts,difficulties,intensity} from './charts.js';
import {decodeSample,loadSample,storeSample} from './sample-store.js';
import {makeStemWav} from './audio.js';
import {ico} from './icons.js';
import {compose} from './compose.js';
import {encodeMidi} from './midi.js';
import {monitorVolume} from './monitor-volume.js';
import {Player,makeWav} from './audio.js';
import {drawWave,drawTrack} from './draw.js';
import {withLayers,partCount,baseCount,demo,arcadeDemo,arcadeLengths,isArcade,preset,highlightSection,genres,moods,lengths,genresConfig,tracks,createProject,levelsFor,toggleMute,keyLabel,configTitle,scoreData,clock,rand,rnd} from './project.js';

const $=id=>document.getElementById(id);
const all=sel=>Array.from(document.querySelectorAll(sel));
const press=(button,v)=>button.setAttribute('aria-pressed',String(v));
const setIcon=(button,icon,desc)=>{
  if(button.dataset.glyph!==icon){button.innerHTML=ico(icon);button.dataset.glyph=icon;}
  button.title=desc;button.setAttribute('aria-label',desc);
};
const paint=el=>el.style.setProperty('--pos',(el.value-el.min)/(el.max-el.min)*100+'%');
const fit=(n,min,max)=>Math.max(min,Math.min(max,n));
const clone=p=>structuredClone(p);
let timer;
function toast(message,delay=2400){
  const t=$('toast');t.textContent=message;t.classList.add('show');
  clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('show'),delay);
}
const prefix='beatloom.v1.';
function read(key,fallback){
  try{return JSON.parse(localStorage.getItem(prefix+key))??fallback}
  catch{return fallback}
}
function write(key,value){
  try{localStorage.setItem(prefix+key,JSON.stringify(value));return true}
  catch{return false}
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const player=new Player(onPlayer);
const versions=createHistory();
const previousProject=versions.load();
// Only the unedited original demo is replaced. Never discard a user's take.
const stock=arcadeDemo();
const oldStock=structuredClone(stock);
delete oldStock.config.layers;
for(const list of [oldStock.config.variations,oldStock.volumes,oldStock.muted])list.length=baseCount;
const first=withLayers(stock,3);
const untouched=previousProject&&[demo(),oldStock,stock].some(s=>equal(previousProject,s))&&
  !versions.list().some(e=>equal(e.project,previousProject));
let project=previousProject&&!untouched?previousProject:first,song,draft;
let group=0, chartSet=[], batch=[], batchIndex=-1;
const sampleCache=new Map();
const groupNames=['すべて','主旋律','管弦楽','電子音','リズム'];
const groups=[[0,5,10,9,6,11,12,18,1,7,14,13,16,15,4,21,22,19,23,2,3,8,17,20],[0,5,10,9,6,18],[1,7,14,13,11,16,15],[4,12,21,22,19,23],[2,3,8,17,20]];
const defaultFx=()=>({width:110,reverb:19,delay:12,sidechain:32,...styles[project.config.genre]?.fx,master:true,compress:true,eq:tracks.map(()=>[0,0,0])});
const toneGroup=id=>instruments[id]?.group??'基本の楽器';
const toneOptions=['default',...Object.keys(instruments)].map(id=>({
  id,label:instruments[id]?.label??'既定の音色',hear:'hear'+id[0].toUpperCase()+id.slice(1)
}));
let kicks=[];
function mixSettings(){
  const automation=timedAutomation(project.config,song);
  const {wide,lush}=wideParts(project.config,partCount(project.config));
  if(!project.fx&&!project.config.pro)return automation||wide.length||lush.length?{automation,wide,lush}:undefined;
  const contrast=styles[project.config.genre]?.contrast;
  const rides=contrast&&song.sections.map(s=>[secondsAt(song,s.start*4),contrast[s.name]??0]);
  return {...(project.fx??defaultFx()),rides,automation,wide,lush,bpm:project.config.bpm,stops:(song.stops??[]).map(s=>[secondsAt(song,s.beat),secondsAt(song,s.beat+s.beats)]),kicks:levelsFor(project)[3]?kicks:[]};
}
const activeSamples=()=>activeBank(project,sampleCache);
function fresh(){
  const c=isArcade(draft.genre)?{...settings(draft.genre),...draft,pro:true}:draft;
  const history=read('motifs',[]);
  const {project:p,motif}=distinctTake(()=>{
    const proposed=createProject(c,project.title);
    return {project:proposed,song:compose(proposed.config)};
  },[motifOf(song),...history]);
  write('motifs',[motif,...history].slice(0,12));
  if(project.samples){
    p.samples=clone(project.samples);
    // A recording kept on a part takes precedence over the genre's patch.
    for(const i of Object.keys(p.samples)){setInstrument(p.config,+i);setKick(p.config,+i)}
  }
  if(project.fx)p.fx=clone(project.fx);
  return p;
}

const modeDrafts=new Map();
let saved=[];
readLibrary();
let undo=[],redo=[],sliderStart=null;
function remember(old){
  if(!old||equal(project,old))return;
  undo.push(old);
  if(undo.length>50)undo.shift();
  redo=[];
}
let checkpointTimer;
function showSaveWarning(){
  $('saveWarning').textContent=versions.message;
  $('saveWarning').hidden=!versions.message;
}
function persist(continuous=false){
  clearTimeout(checkpointTimer);
  checkpointTimer=null;
  versions.save(project,continuous);
  if(continuous)checkpointTimer=setTimeout(()=>persist(),800);
  showSaveWarning();
  updateButtons();
}
window.addEventListener('pagehide',()=>{if(checkpointTimer)persist()});
function updateButtons(){
  $('undo').disabled=!undo.length;
  $('redo').disabled=!redo.length;
  const inLibrary=saved.some(s=>equal(s.project,project));
  $('save').classList.toggle('active',inLibrary);
  $('save').title=inLibrary?'ライブラリに保存済み':'ライブラリに保存';
}

function buildSettings(){
  $('moods').innerHTML=Object.entries(moods).map(([k,label])=>'<button data-mood="'+k+'">'+label+'</button>').join('');
  for(const minor of [false,true]){
    const group=document.createElement('optgroup');
    group.label=minor?'マイナー':'メジャー';
    for(let key=0;key<12;key++)group.append(new Option(keyLabel({key,minor}),key+(minor?12:0)));
    $('key').append(group);
  }
  for(const [id,x] of Object.entries(styles))$('genreList').append(new Option(x.label,id));
  $('genreList').onchange=()=>{
    const genre=$('genreList').value;
    draft={...settings(genre),bars:draft.bars};showSettings();
  };
  $('theme').onclick=themeMenu;
  $('character').onclick=characterMenu;
  $('fx').onclick=()=>soundMenu(0);
  $('backing').onclick=()=>{
    if(Object.keys(project.config.copies??{}).some(i=>+i>0&&+i<partCount(project.config))&&!confirm('メロディ以外の表示中パートの手編集・複製も全小節で置き換えますか？'))return;
    const next=clone(project);
    for(let i=1;i<partCount(next.config);i++)next.config.variations[i]=(next.config.variations[i]+1+60*rnd(0,99999))%1800000000;
    for(let i=1;i<partCount(next.config);i++)resetPartVoice(next.config,i);
    next.solo=-1;
    replace(next,player.playing,'refresh');
    toast('メロディを固定して伴奏を変更しました');
  };
  $('batch').onclick=createBatch;
  $('chart').onclick=()=>{if(!levelsFor(project).some(Boolean)){toast('譜面に使うパートのミュートを解除してください');return}chartMenu()};
  $('energy').onclick=e=>{
    const r=e.currentTarget.getBoundingClientRect();
    player.seek(e.detail?fit((e.clientX-r.x)/r.width,0,1):0);
  };
  $('trackfilter').innerHTML=groupNames.map((name,i)=>'<button data-group="'+i+'">'+name+'</button>').join('');
  all('[data-group]').forEach(btn=>btn.onclick=()=>{
    group=+btn.dataset.group;
    $('scroller').scrollTop=0;
    syncArrangement();paintRolls();
  });
  const changeMode=arcade=>{
    const current=isArcade(draft.genre);
    if(arcade===current)return;
    modeDrafts.set(current,{...draft});
    draft=modeDrafts.get(arcade)??(arcade?{...settings('artcore'),bars:80}:preset('lofi'));
    showSettings();
  };
  $('arcadeMode').onclick=()=>changeMode(true);
  $('normalMode').onclick=()=>changeMode(false);
  all('[data-genre]').forEach(button=>button.onclick=()=>{
    const genre=button.dataset.genre;
    if(draft.genre===genre)return;
    draft={...draft,genre,...genresConfig[genre]};showSettings();
  });
  all('[data-layers]').forEach(button=>button.onclick=()=>{
    const n=Number(button.dataset.layers);
    if(n===3&&!draft.pro)draft={...settings(draft.genre),...draft,pro:true};
    draft.layers=n;
    showSettings();
    if(isArcade(project.config.genre)&&(project.config.layers??0)!==n){
      const next=withLayers(project,n);
      replace(next,player.playing,'layers');
      toast('同じ曲で '+partCount(next.config)+'パート・'+song.events.length.toLocaleString('ja-JP')+'音');
    }
  });
  all('[data-mood]').forEach(button=>button.onclick=()=>{
    draft.mood=button.dataset.mood;showSettings();
  });
  $('key').onchange=()=>{
    draft.key=Number($('key').value)%12;draft.minor=Number($('key').value)>11;
  };
  $('length').onchange=()=>draft.bars=Number($('length').value);
  $('complexity').oninput=e=>{
    draft.complexity=+e.target.value;
    $('complexityValue').textContent=draft.complexity;paint(e.target);
  };
  function setTempo(bpm){
    draft.bpm=fit(Math.round(bpm||draft.bpm),60,350);
    $('bpm').value=$('tempo').value=draft.bpm;paint($('tempo'));durationLabel();
  }
  $('tempo').oninput=e=>setTempo(+e.target.value);
  $('bpm').onchange=e=>setTempo(+e.target.value);
  $('bpm').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
  $('slower').onclick=()=>setTempo(draft.bpm-1);
  $('faster').onclick=()=>setTempo(draft.bpm+1);
  $('randomize').onclick=()=>{
    const arcade=isArcade(draft.genre);
    const genre=rand(arcade?Object.keys(styles):Object.keys(genres).filter(g=>!isArcade(g)));
    const bpm=(styles[genre]??genresConfig[genre]).bpm+rnd(-14,14);
    draft={genre,bpm,...(arcade?{...settings(genre),bpm,layers:draft.layers??3,personality:Object.fromEntries(Object.keys(axes).map(k=>[k,rnd(2,10)]))}:{}),key:rnd(0,11),minor:Math.random()<.5,mood:rand(Object.keys(moods)),
      bars:rand(arcade?[48,64,80,96]:[8,16,24,32]),complexity:rnd(arcade?6:2,10)};
    showSettings();toast('設定をランダムに選びました');
  };
  $('generate').onclick=()=>{
    clearBatch();
    const next=fresh();
    replace(next,true);
    if(matchMedia('(max-width:800px)').matches)window.scrollTo({top:0,behavior:'smooth'});
  };
}
function durationLabel(){
  for(const option of $('length').options){
    const label=option.value+'小節';
    const bars=+option.value;
    const duration=draft.pro?secondsAt({tempos:planTempos({...draft,bars})},bars*4):bars*240/draft.bpm;
    option.textContent=label+' · '+clock(Math.round(duration));
  }
}
function showSettings(){
  const arcade=isArcade(draft.genre);
  $('layersField').hidden=$('genrePicker').hidden=$('compositionTools').hidden=!arcade;
  $('genres').hidden=arcade;
  if(arcade){
    $('genreList').value=draft.genre;
    $('genreInfo').textContent=styles[draft.genre].desc;
    $('densityText').textContent=['5パート','9パート','9パート・高密度','最大24パート'][draft.layers??1];
  }
  all('[data-layers]').forEach(b=>press(b,Number(b.dataset.layers)===(draft.layers??1)));
  press($('arcadeMode'),arcade);press($('normalMode'),!arcade);
  all('[data-genre]').forEach(btn=>{
    btn.hidden=arcade!==isArcade(btn.dataset.genre);
    press(btn,draft.genre===btn.dataset.genre);
  });
  const choices=arcade?arcadeLengths:lengths;
  if($('length').options.length!==choices.length){
    $('length').replaceChildren(...choices.map(b=>new Option(b+'小節',b)));
  }
  all('[data-mood]').forEach(btn=>press(btn,draft.mood===btn.dataset.mood));
  $('key').value=draft.key+(draft.minor?12:0);
  $('length').value=draft.bars;
  $('bpm').value=$('tempo').value=draft.bpm;
  $('complexityValue').textContent=$('complexity').value=draft.complexity;
  paint($('complexity'));paint($('tempo'));durationLabel();
}
function loadSettings(){
  const {variations,seed,copies,automation,instruments,kickTones,drumKits,transitions,sectionOrder,chords,...rest}=project.config;
  draft=clone(rest);
  if(isArcade(rest.genre)&&rest.layers===undefined)draft.layers=0;
  showSettings();
}

function buildTracks(){
  tracks.forEach(([name,icon,color],i)=>{
    const tag=document.createElement('div');
    tag.className='legend';tag.style.setProperty('--part',color);
    tag.title=name;
    const short=({8:'パーカス',10:'ピアノ',12:'スーパーソウ',16:'オルガン',21:'声ネタ'})[i]??name;
    tag.innerHTML='<button class="patch" aria-label="'+name+'の音源とEQ" title="'+name+'の音源とEQ"><span class="instrument">'+ico(icon)+'</span><span>'+short+'</span></button>'+
      '<button class="icon mute"></button><button class="icon regen" aria-label="'+name+'を再生成" title="'+name+'だけ再生成">'+ico('reroll')+'</button>';
    tag.dataset.short=short;
    tag.querySelector('.patch').onclick=()=>soundMenu(i,true);
    tag.querySelector('.mute').onclick=()=>{
      const before=clone(project);
      toggleMute(project,i);
      remember(before);applyMix();persist();
    };
    tag.querySelector('.regen').onclick=()=>{
      if(project.config.copies?.[i]&&!confirm(name+'の手編集・複製を全小節で置き換えますか？'))return;
      const next=clone(project);
      resetPartVoice(next.config,i);
      // Advance the signature pattern of each part, even after an undo.
      next.config.variations[i]=(project.config.variations[i]+1+rnd(0,99999)*60)%1800000000;
      replace(next,player.playing,i);
      toast(name+'を再生成しました');
    };
    $('labels').append(tag);
    const roll=document.createElement('div');roll.className='roll';
    roll.innerHTML='<canvas aria-hidden="true"></canvas>';
    $('rolls').append(roll);
    const fader=document.createElement('div');
    fader.className='fader';fader.style.setProperty('--part',color);
    fader.innerHTML='<input min="0" max="100" type="range" aria-label="'+name+'の音量"><small></small><button class="tool" aria-label="'+name+'をソロで再生">ソロ</button>';
    const slider=fader.querySelector('input');
    slider.oninput=()=>{
      sliderStart??=clone(project);
      project.volumes[i]=+slider.value;
      project.muted[i]=false;
      applyMix();persist(true);
    };
    slider.onchange=()=>{remember(sliderStart);sliderStart=null;persist()};
    fader.querySelector('button').onclick=()=>{
      const before=clone(project);project.solo=project.solo===i?-1:i;
      if(project.solo===i&&project.volumes[i]===0)project.volumes[i]=80;
      remember(before);applyMix();persist();
    };
    $('faders').append(fader);
  });
  $('mixer').onclick=()=>{
    const enabled=$('faders').hidden;
    $('faders').hidden=!enabled;
    $('timeline').hidden=enabled;
    press($('mixer'),enabled);
    $('mixer').innerHTML=ico(enabled?'layers':'mix')+(enabled?'タイムライン':'ミキサー');
    if(!enabled)paintRolls();
  };
  const timeline=$('timeline');
  function scrub(clientX){
    const r=timeline.getBoundingClientRect();
    player.seek(fit((clientX-r.left)/r.width,0,1));
  }
  let startX;
  timeline.onpointerdown=e=>{
    if(e.target.closest('button'))return;
    startX=e.clientX;timeline.setPointerCapture(e.pointerId);
  };
  timeline.onpointermove=e=>{
    if(timeline.hasPointerCapture(e.pointerId)&&Math.abs(e.clientX-startX)>3)scrub(e.clientX);
  };
  timeline.onpointerup=e=>{if(timeline.hasPointerCapture(e.pointerId))scrub(e.clientX)};
}
function syncArrangement(){
  const count=partCount(project.config);
  if(count<24)group=0;
  $('trackfilter').hidden=count<24;
  all('[data-group]').forEach(b=>press(b,+b.dataset.group===group));
  const rich=count>baseCount;
  $('studio').classList.toggle('rich',rich);
  const shown=count===24?groups[group].length:count;
  $('arranger').style.setProperty('--parts',shown);
  $('scroller').classList.toggle('scrollable',shown>9);
  $('partStats').textContent=count+'パート · '+song.events.length.toLocaleString('ja-JP')+'音';
  const order=count===24?groups[group]:rich?[0,5,6,1,7,4,2,3,8]:[0,1,2,3,4];
  Array.from($('labels').children).forEach((el,i)=>{
    const copy=project.config.copies?.[i];
    el.querySelector('.patch span:last-child').textContent=(copy?(copy.voice===i?'✎ ':'↳ '):'')+el.dataset.short;
    el.title=tracks[i][0]+(copy&&copy.voice===i?'（音符を編集済み）':copy?'（'+tracks[copy.voice][0]+'の複製・再生成で元の楽器に戻ります）':'');
  });
  for(const id of ['labels','rolls','faders']){
    Array.from($(id).children).forEach((el,i)=>{
      el.hidden=i>=count||!order.includes(i);
      el.style.order=order.indexOf(i);
    });
  }
}
function applyMix(){
  const levels=levelsFor(project);
  player.mix(levels,mixSettings());
  chartSet=charts(project,song,levels);
  energyGraph(levels);
  tracks.slice(0,levels.length).forEach(([name],i)=>{
    const patch=$('labels').children[i].querySelector('.patch');
    const kick=project.config.kickTones?.[i];
    const kit=project.config.drumKits?.[i];
    const label=[kick&&'キック・'+kickNames[kick],kit&&'ドラムキット',instruments[project.config.instruments?.[i]]?.label].filter(Boolean).join('、');
    patch.title=name+'の音源とEQ'+(label?'（'+label+'）':'');
    patch.setAttribute('aria-label',patch.title);
    const silent=levels[i]===0,btn=$('labels').children[i].querySelector('.mute');
    $('labels').children[i].classList.toggle('sampled',!!kit||!!kick||!!project.samples?.[i]||!!project.config.instruments?.[i]);
    press(btn,silent);
    setIcon(btn,silent?'mute':'speaker',name+(silent?'のミュートを解除':'をミュート'));
    $('rolls').children[i].classList.toggle('silent',silent);
    const f=$('faders').children[i],slide=f.querySelector('input');
    slide.value=project.volumes[i];paint(slide);
    f.querySelector('small').textContent=slide.value+'%';
    press(f.querySelector('button'),project.solo===i);
  });
  drawWave(player,song);
}
function paintRolls(){
  if(!song||!$('timeline').clientWidth)return;
  all('.roll canvas').forEach((c,i)=>drawTrack(c,tracks[i][2],i,song));
  Array.from($('ruler').children).forEach((el,i)=>{
    const label=song.sections[i].name;
    el.textContent=el.clientWidth<label.length*6.4+6?label.slice(0,1):label;
  });
}
function showSections(){
  const jump=highlightSection(song);
  const arcade=isArcade(project.config.genre);
  $('drop').hidden=!jump;
  $('drop').querySelector('span').textContent=arcade?'ドロップを再生':'サビを再生';
  $('drop').title=arcade?'ドロップの1小節前から再生':'サビの冒頭から再生';
  $('drop').onclick=()=>{
    if(!jump)return;
    player.seek(position(song,4*Math.max(0,jump.start-(arcade?1:0))));
    if(!player.playing)togglePlay();
  };
  $('ruler').replaceChildren(...song.sections.map(section=>{
    const b=document.createElement('button');
    b.style.width=(position(song,(section.start+section.bars)*4)-position(song,section.start*4))*100+'%';
    b.classList.toggle('accent',['Drop','Final'].includes(section.name));
    b.title=b.ariaLabel=section.name+'・'+(section.start+1)+' 小節目へ';
    b.onclick=()=>player.seek(position(song,section.start*4));
    return b;
  }));
  paintRolls();
}

let frame=0;
function tick(){
  const t=player.time,ratio=player.duration?t/player.duration:0;
  $('currentTime').textContent=clock(Math.floor(t));
  const bpm=(song?.tempos?.findLast(m=>secondsAt(song,m.beat)<=t)?.bpm??project.config.bpm)+' BPM';
  if($('bpmNow').textContent!==bpm)$('bpmNow').textContent=bpm;
  $('seek').value=Math.round($('seek').max*ratio);
  $('seek').setAttribute('aria-valuetext',clock(Math.floor(t)));
  $('studio').style.setProperty('--played',ratio*100+'%');
  cancelAnimationFrame(frame);
  if(player.playing&&!player.pending)frame=requestAnimationFrame(tick);
}
function onPlayer(event){
  updateMeters(event);
  if(event==='error'){toast('再生を開始できませんでした。再生ボタンを押してください');player.pause();return}
  const busy=!!player.pending;
  $('renderState').hidden=!busy;
  if(busy)$('renderState').textContent=player.renderCount===1?'パートを生成中':'音源を生成中  '+(player.renderCount-player.pending)+' / '+player.renderCount;
  if(event==='failed'){
    all('.regen .ico').forEach(icon=>icon.classList.remove('spin'));
    toast('音源を準備できませんでした。再生で再試行するか、曲を短くしてください',6000);
  }
  $('wave').classList.toggle('loading',busy);
  if(busy&&player.playing){
    setIcon($('play'),'reroll','準備中・再生をキャンセル');
    $('play').firstChild.classList.add('spin');
  }else setIcon($('play'),player.playing?'pause':'play',player.playing?'一時停止':'再生');
  if(event==='ready'||event==='loading')drawWave(player,song);
  if(event==='ready')all('.regen .ico').forEach(icon=>icon.classList.remove('spin'));
  tick();
}
function togglePlay(){
  if(player.playing)player.pause();
  else{
    if(!player.levels.some(Boolean))toast('すべてのトラックがミュートされています');
    if(player.failed)player.render(project.config,song,null,activeSamples());
    player.play();
  }
}
function buildPlayer(){
  $('play').onclick=togglePlay;
  $('restart').onclick=()=>player.seek(0);
  $('seek').oninput=e=>player.seek(e.target.value/e.target.max);
  const monitor=monitorVolume(read,write);
  function applyVolume(){
    const v=monitor.value;
    player.setMaster(v/100);$('volume').value=v;paint($('volume'));
    setIcon($('sound'),v?'speaker':'mute',v?'消音':'消音を解除');
  }
  $('volume').oninput=e=>{monitor.set(+e.target.value);applyVolume()};
  $('sound').onclick=()=>{monitor.toggle();applyVolume()};
  applyVolume();
  const ro=new ResizeObserver(()=>{if(song){drawWave(player,song);paintRolls()}});
  ro.observe($('timeline'));ro.observe($('wave'));
}

function display(autoplay,track=null){
  if(track===null)player.pause();
  song=compose(project.config);
  kicks=song.events.filter(e=>e.track===3&&e.note===36).map(e=>secondsAt(song,e.beat));
  if(track===null){group=0;$('scroller').scrollTop=0}
  if(track===null)loadSettings();
  else if(track==='layers'){
    if(isArcade(draft.genre)){draft.layers=project.config.layers??0;showSettings()}
  }else if(typeof track==='number')all('.regen .ico')[track].classList.add('spin');
  syncArrangement();
  $('name').textContent=project.title;
  $('name').title=project.title;
  $('meta').innerHTML=configTitle(project.config).map(s=>'<span>'+s+'</span>').join('');
  $('cover').style.backgroundImage='url('+coverFor(project.config.genre)+')';
  $('totalTime').textContent=clock(Math.round(song.duration));
  showSections();
  player.render(project.config,song,track,activeSamples());
  refreshLoop();
  applyMix();persist();
  if(autoplay)player.play();
}
function replace(next,autoplay,track=null){
  const previous=project;
  project=next;remember(previous);display(autoplay,track);
}
function restore(stack,other){
  if(!stack.length)return;
  const next=stack.pop();
  if(batch.length&&next.config.seed!==project.config.seed)clearBatch();
  other.push(project);
  const prev=project;
  project=next;
  if(!equal(project.samples,prev.samples)||!equal(project.config.copies,prev.config.copies)){
    display(player.playing,prev.config.seed===next.config.seed?'refresh':null);
    restoreSamples();return;
  }
  if(equal({...project.config,automation:undefined},{...prev.config,automation:undefined})){
    $('name').textContent=$('name').title=project.title;applyMix();persist();
  }else{
    const {variations:a,layers:la,...c}=prev.config,{variations:b,layers:lb,...d}=next.config;
    if(equal(c,d)&&la!==lb){
      display(player.playing,'layers');
      return;
    }
    const edits=a.map((v,i)=>v!==b[i]?i:-1).filter(i=>i>=0);
    display(player.playing,equal(c,d)&&edits.length===1?edits[0]:null);
  }
}
$('undo').onclick=()=>restore(undo,redo);
$('redo').onclick=()=>restore(redo,undo);

const modal=$('dialog');
const beatLab={read:()=>({project,song}),player,refreshLoop:()=>refreshLoop(),togglePlay,showDialog:partDialog,
  commit(next,track){
    if(equal(next,project))return;
    validate(next);
    if(!versions.restore(project,next))throw Error(versions.message);
    replace(next,player.playing,track);
  }
};
$('partEdit').onclick=()=>partMenu(project,song,showDialog,commitParts,i=>pianoRoll(i,partDialog,{
  read:()=>({project,song}),player,refreshLoop,togglePlay,
  commit:(next,track)=>replace(next,player.playing,track),
  back:()=>restore(undo,redo),forward:()=>restore(redo,undo)
}),i=>
  barPreview(project,song,partDialog,player,activeSamples(),commitParts,i),
  mode=>arranger(mode,project,song,partDialog,player,activeSamples(),commitParts,next=>versions.save(next,true)),
  {steps:()=>steps(beatLab),fx:()=>transitionEditor(beatLab)},
  i=>phraseMenu(project,song,partDialog,player,activeSamples(),i,(next,target)=>{
    if(!versions.restore(project,next))throw new Error(versions.message);
    commitParts(next,'フレーズを挿入しました',target);
  }));
function commitParts(next,message,target,playing=player.playing){
  modal.close();
  if(equal(next,project))return toast('変更はありません');
  if(target!==undefined){
    group=0;
    replace(next,playing,target);
  }else{
    const previous=project;
    project=next;remember(previous);applyMix();persist();
  }
  toast(message+'（元に戻す可）');
}
function partDialog(title,markup){
  showDialog(title,markup);
  $('partBack').hidden=false;
  $('partBack').onclick=()=>{
    // Let each editor stop its preview and restore transport before reopening.
    modal.addEventListener('close',()=>$('partEdit').click(),{once:true});
    modal.close();
  };
}
function showDialog(title,markup){
  $('partBack').hidden=true;
  modal.className='';modal.scrollTop=0;
  $('modalTitle').textContent=title;
  $('content').innerHTML=markup;
  modal.showModal();
}
$('history').onclick=()=>{
  if(checkpointTimer)persist();
  historyDialog(showDialog,versions,project,next=>{
    if(!versions.restore(project,next)){showSaveWarning();return false}
    modal.close();clearBatch();replace(clone(next),false);restoreSamples();
    toast('履歴から復元しました');
    return true;
  });
};
$('close').onclick=()=>modal.close();
modal.onclick=e=>{
  const r=modal.getBoundingClientRect();
  if(e.target===modal&&(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom))modal.close();
};
$('rename').onclick=()=>{
  showDialog('曲名を変更','<form id="edit"><label for="title">曲名</label><input id="title" maxlength="48" required autocomplete="off"><button class="primary">変更する</button></form>');
  $('title').value=project.title;$('title').select();
  $('edit').onsubmit=e=>{
    e.preventDefault();
    const title=$('title').value.trim();
    if(!title)return $('title').focus();
    const before=clone(project);project.title=title;for(const c of chartSet)c.title=title;
    $('name').textContent=$('name').title=title;
    remember(before);persist();modal.close();
  };
};
$('guide').onclick=()=>showDialog('スタジオの使い方',
  '<p><strong>音ゲー向けの曲を作る</strong>14ジャンルと4種類のプリセットを選べます。「個性・曲展開」で8つの個性を調整し、転調やテンポ変化などを選びます。ドロップの1小節前から勢いが変わる瞬間を試聴できます。</p>'+
  '<p><strong>曲を作る</strong>ジャンルを選ぶと、おすすめのテンポやキーが入ります。ムードや複雑さを調整し、「曲を生成」を押すと新しい曲が再生されます。</p>'+
  '<p><strong>同じ曲の音数を変える</strong>音ゲーでは「多め」でバイオリン、シンセ、弦楽合奏、パーカッションを追加します。「密集」で9パートの刻みが増え、「フル」では最大24パートを使い分けます。「標準」に戻すと元の5パートで再生できます。</p>'+
  '<p><strong>パートを変える</strong>各トラックの '+ico('reroll')+' で、そのパートだけ再生成します。スピーカーで消音、「ミキサー」で音量調整やソロ再生ができます。</p>'+
  '<p><strong>まとめて編集する</strong>「パート編集」で複数パートの音量・ミュートを変更できます。「複製」では既存の枠を選び、音符と設定を上書きします。どちらも一度で元に戻せます。</p>'+
  '<p><strong>曲を編集する</strong>「パート編集」でコード進行や曲構成を変え、ヒューマナイズの前後を聴き比べられます。ドラムステップ、場面転換 FX、フレーズの保存と挿入もここから開けます。「書き出し」でプロジェクトやMIDIを読み込めます。</p>'+
  '<p><strong>繰り返して聴く</strong>開始と終了の小節を選ぶと両端を含めて繰り返します。「全曲」で曲全体に戻し、「ループ ON」で解除します。書き出しは常に全曲です。</p>'+
  '<p><strong>ピークを確認する</strong>「ミキサー」で音割れ注意が出たら、パート音量を下げて「警告を解除」し、もう一度聴いてください。</p>'+
  '<p><strong>曲を比べる</strong>「3曲を比較」で候補をまとめて作り、A・B・Cで試聴します。「伴奏だけ変更」でメロディを保ったまま再編曲できます。</p>'+
  '<p><strong>音色を変える</strong>楽器名を押すと15音色、ドラムではキックとキットを試聴できます。「音響・EQ」でマルチ録音や音質プリセットも選べます。</p>'+
  '<p><strong>保存する</strong>編集した曲はこのブラウザに自動保存されます。「履歴」で過去の状態を復元できます。残しておきたい曲は「保存」でライブラリに追加してください。端末に残すときは「書き出し」を使ってください。</p>'+
  '<small>スペースキーで再生・停止、Ctrl / ⌘ + Z で元に戻せます。音楽の生成と録音サンプルの保存は端末内で行います。</small>');

function downloadable(blob,ext){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=(project.title.replace(/[\\/:*?"<>|]/g,'_')||'Beatloom')+'.'+ext;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
$('export').onclick=()=>{
  const levels=levelsFor(project);
  const audible=levels.some(Boolean);
  const formats=[
    ['wav','wave','WAV','ステレオ音声 · 44.1 kHz / 16 bit'],
    ['mid','chords','MIDI','音符とテンポ · マルチトラック'],
    ['gamePack','game','音ゲー譜面','難易度別JSON・WAVと4譜面のZIP'],
    ['partPack','layers','楽器別のWAV','1パートずつ、または全パートのZIP'],
    ['json','file','譜面用JSON',isArcade(project.config.genre)?'発音・拍・ドロップの時刻 · ミリ秒単位':'音符と発音時刻 · ミリ秒単位']
  ].filter(([ext])=>audible||ext==='partPack');
  showDialog('書き出し・プロジェクト','<div id="exportTitle"></div>'+projectOptions+formats.map(([ext,icon,name,description])=>'<button class="option" id="'+ext+'">'+ico(icon)+'<span><strong>'+name+'</strong><small>'+description+'</small></span></button>').join('')+
    '<small id="exportNote">全曲WAVにはミックスとオートメーションを反映します。MIDIにはオートメーションを含みません。再生用の音量は書き出しに影響しません。</small>');
  bindProjectMenu({player,showDialog,project,sampleCache,downloadable,
    prepare(target){
      if(!versions.restore(project,target)){
        showSaveWarning();
        throw new Error(versions.message);
      }
    },
    apply(target){clearBatch();replace(target,false);toast('プロジェクトを開きました')}
  });
  $('exportTitle').textContent=project.title+'  ·  '+$('totalTime').textContent;
  const thisDialog=$('exportNote');
  if(!audible)thisDialog.textContent='ミュートを解除すると全曲のWAV・MIDI・譜面も書き出せます。';
  if(audible)$('wav').disabled=!!player.pending||player.failed;
  if(player.failed)thisDialog.textContent='WAVは音源の生成後に書き出せます。';
  const wait=()=>{if(!modal.open||$('exportNote')!==thisDialog)return;if(player.pending)setTimeout(wait,120);else $('wav').disabled=player.failed};
  if(audible&&player.pending)wait();
  for(const [ext] of formats)$(ext).onclick=async()=>{
    if(ext==='partPack')return stemMenu();
    if(ext==='gamePack')return chartMenu();
    all('.option,.projectOptions button').forEach(el=>el.disabled=true);
    const original=project;
    try{
      const blob=ext==='wav'?await makeWav(player.stems,levels,f=>{if($('exportNote')===thisDialog)thisDialog.textContent='WAVを準備中… '+Math.round(100*f)+'%';return modal.open&&$('exportNote')===thisDialog},mixSettings()):
        ext==='mid'?new Blob([encodeMidi(project.config,song,levels,project.title)],{type:'audio/midi'}):
        new Blob([JSON.stringify(scoreData(project,song,levels))],{type:'application/json'});
      if(project!==original||!modal.open||$('exportNote')!==thisDialog)return;
      downloadable(blob,ext);modal.close();toast('書き出しました');
    }catch{
      if(!modal.open||$('exportNote')!==thisDialog)return;
      $('exportNote').textContent='書き出せませんでした。曲を短くして再度お試しください。';
      all('.option,.projectOptions button').forEach(el=>el.disabled=false);
    }
  };
};


function readLibrary(){
  try{
    const rows=JSON.parse(localStorage.getItem(prefix+'library')??'[]');
    if(!Array.isArray(rows)||!rows.every(item=>validProject(item?.project)))return false;
    saved=rows;
    return true;
  }catch{return false}
}
function syncLibrary(){
  if(!readLibrary()){
    toast('ライブラリを読み込めないため、保存と削除を中止しました。',5000);
    return false;
  }
  updateButtons();
  return true;
}
$('save').onclick=()=>{
  if(!syncLibrary())return;
  if(saved.some(s=>equal(s.project,project))){toast('この曲は保存済みです');return}
  const list=[{time:Date.now(),project:clone(project)},...saved];
  if(!write('library',list))return toast('保存できません。ブラウザの保存設定と空き容量をご確認ください',5000);
  saved=list;updateButtons();toast('ライブラリに保存しました');
};
function removeItem(item){
  showDialog('ライブラリから削除','<p id="confirm"></p><div class="tools"><button class="tool" id="cancel">キャンセル</button><button class="tool destructive" id="delete">削除</button></div>');
  $('confirm').textContent='「'+item.project.title+'」をライブラリから削除しますか？';
  $('cancel').onclick=()=>modal.close();
  $('delete').onclick=()=>{
    if(!syncLibrary())return;
    const list=saved.filter(s=>s.time!==item.time);
    if(write('library',list)){saved=list;renderLibrary();toast('ライブラリから削除しました')}
    else toast('削除できませんでした');
    modal.close();
  };
}
function renderLibrary(){
  $('savedList').replaceChildren();
  if(!syncLibrary()){
    $('savedList').textContent='ライブラリを読み込めません。保存データは変更していません。';
    return;
  }
  if(!saved.length){
    $('savedList').innerHTML='<div class="panel empty">'+ico('bookmark')+'<strong>保存した曲はまだありません</strong><p>スタジオで作った曲を「保存」すると、ここから開けます。</p><button id="emptyBack" class="primary">スタジオで曲を作る</button></div>';
    $('emptyBack').onclick=()=>switchPage(false);
  }
  for(const item of saved){
    const p=item.project;
    const card=document.createElement('article');card.className='libraryCard panel';
    card.innerHTML='<button><img alt="" loading="lazy"><strong></strong><span></span></button>'+
       '<div class="row"><small></small><button class="icon">'+ico('trash')+'</button></div>';
    card.querySelector('img').src=coverFor(p.config.genre);
    card.querySelector('strong').textContent=p.title;
    card.querySelector('span').textContent=configTitle(p.config).join(' · ')+' · '+partCount(p.config)+'パート';
    card.querySelector('small').textContent=new Date(item.time).toLocaleString('ja-JP',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+'  ·  '+p.config.bars+' 小節';
    card.querySelector('button').onclick=()=>{switchPage(false);clearBatch();replace(clone(p),false);restoreSamples()};
    const del=card.querySelector('.icon');
    del.ariaLabel=p.title+'をライブラリから削除';del.onclick=()=>removeItem(item);
    $('savedList').append(card);
  }
}
function switchPage(library){
  $('library').hidden=!library;$('studio').hidden=library;
  $('studioTab').removeAttribute('aria-current');$('libraryTab').removeAttribute('aria-current');
  $(library?'libraryTab':'studioTab').setAttribute('aria-current','page');
  $('save').hidden=$('export').hidden=library;
  document.querySelector('.top .sep').hidden=library;
  if(library){player.pause();renderLibrary()}
  else{paintRolls();drawWave(player,song)}
  window.scrollTo(0,0);
}
$('brand').onclick=$('studioTab').onclick=$('back').onclick=()=>switchPage(false);
$('libraryTab').onclick=()=>switchPage(true);
window.addEventListener('storage',e=>{
  if(e.key===prefix+'library'){syncLibrary();if(!$('library').hidden)renderLibrary()}
});
document.addEventListener('keydown',e=>{
  if(modal.open||$('studio').hidden||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)togglePlay()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();$(e.shiftKey?'redo':'undo').click();
  }
});


function energyGraph(levels){
  const bins=intensity(song,levels);
  const poly=bins.map((v,i)=>`${i*6},${36-v*34}`).join(' ');
  $('energy').innerHTML=`<svg viewBox="0 0 762 38" preserveAspectRatio="none" aria-hidden="true">
   <defs><linearGradient id="shade" x2="1" y2="0"><stop stop-color="#83d8ff"/><stop offset=".45" stop-color="#b69aff"/><stop offset="1" stop-color="#ff9ace"/></linearGradient></defs>
   <polygon points="0,38 ${poly} 762,38" fill="url(#shade)" opacity=".23"/>
   <polyline points="${poly}" fill="none" stroke="url(#shade)" vector-effect="non-scaling-stroke" stroke-width="1.7" stroke-linejoin="round"/>
   ${(song.tempos??[]).slice(1).map(m=>`<path d="M${762*position(song,m.beat)} 0v38" stroke="#fff9" stroke-dasharray="3 3"/>`).join('')}
  </svg>`;
  $('energy').title=(song.tempos??[]).map(m=>`${m.beat/4+1}小節目  ${m.bpm} BPM`).join('  ·  ');
}
function sliders(node,fields,values,cb=()=>{}){
  for(const [k,[label,min,max,unit]] of Object.entries(fields)){
    const labelEl=document.createElement('label');
    labelEl.className='knob';
    labelEl.innerHTML=`<span class="row">${label}<output></output></span><input type="range" min="${min}" max="${max}" value="${values[k]}" aria-label="${label}">`;
    const input=labelEl.querySelector('input'),output=labelEl.querySelector('output');
    function update(){
      paint(input);output.value=input.value+unit;
      values[k]=+input.value;
    }
    update();input.oninput=()=>{update();cb()};
    node.append(labelEl);
  }
}
function toggles(node,fields,values,cb=()=>{}){
  for(const [k,name] of Object.entries(fields)){
    const b=document.createElement('button');b.textContent=name;
    press(b,values[k]);
    b.onclick=()=>{values[k]=!values[k];press(b,values[k]);cb()};
    node.append(b);
  }
}
function themeMenu(){
  showDialog('プリセット',Object.entries(themes).map(([id,[label,g]])=>{
    const s=settings(g,id);
    return `<button class="option template" data-theme="${id}"><img src="${coverFor(g)}" alt=""><span><strong>${label}</strong><small>${styles[g].label} · ${s.bpm} BPM</small></span></button>`;
  }).join('')+'<small>ジャンル、テンポ、個性と曲展開をまとめて設定します。曲の長さは変わりません。</small>');
  all('[data-theme]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.theme;
    draft={...settings(themes[id][1],id),bars:draft.bars};
    showSettings();modal.close();toast('「'+themes[id][0]+'」を設定しました。「曲を生成」で試聴できます');
  });
}
function characterMenu(){
  const data=clone({...settings(draft.genre),...draft,pro:true});
  showDialog('楽曲の個性',`<div id="axes" class="dials"></div>
  <small>生楽器の比率は 1 で電子音寄り、10 でアコースティック寄りになります。フル編成で全楽器を使えます。</small>
  <h3>曲展開</h3><div id="moves" class="choices toggles"></div>
  <div class="tools"><button class="tool" id="setDraft">設定に反映</button><button id="tryNow" class="primary">この設定で生成</button></div>`);
  modal.className='wide';
  sliders($('axes'),Object.fromEntries(Object.entries(axes).map(([k,label])=>[k,[label,1,10,'']])),data.personality);
  toggles($('moves'),moves,data.moves);
  const done=()=>{draft=data;showSettings();modal.close()};
  $('setDraft').onclick=()=>{done();toast('次の生成に個性と曲展開を反映します')};
  $('tryNow').onclick=()=>{done();$('generate').click()};
}
function clearBatch(){
  batchIndex=-1;batch=[];$('candidates').hidden=true;
}
function createBatch(){
  const options=[];
  for(let i=0;i<3;i++){
    let p;do{p=fresh()}while(options.some(x=>x.title===p.title||x.config.seed===p.config.seed));
    options.push(p);
  }
  batch=options;batchIndex=-1;
  const container=$('candidates');
  container.hidden=false;container.replaceChildren();
  const select=i=>{
    if(batch[batchIndex]?.config.seed===project.config.seed)batch[batchIndex]=clone(project);
    batchIndex=i;
    all('[data-take]').forEach(b=>press(b,+b.dataset.take===i));
    replace(clone(batch[i]),true);
    const s=highlightSection(song);if(s)player.seek(position(song,Math.max(0,4*s.start-4)));
    if(matchMedia('(max-width:800px)').matches)container.scrollIntoView({behavior:'smooth',block:'center'});
  };
  batch.forEach((p,i)=>{
    const song=compose(p.config),button=document.createElement('button');
    button.dataset.take=i;
    button.innerHTML=`<strong>${'ABC'[i]}　${p.title}</strong><small>${ico('play')}${song.events.length.toLocaleString()}音</small>`;
    button.onclick=()=>select(i);
    container.append(button);
  });
  const accept=document.createElement('button');
  accept.className='tool';accept.textContent='この曲に決定';
  accept.onclick=()=>{clearBatch();toast('「'+project.title+'」を選びました。保存でライブラリに追加できます')};
  container.append(accept);select(0);
}
async function restoreSamples(){
  const p=project,files=recordings(p).map(([,s])=>s).filter(v=>!sampleCache.has(v.id));
  if(!files.length)return;
  let missing=0;
  for(const {id} of files){
    try{sampleCache.set(id,await loadSample(id))}catch{missing++}
  }
  if(project!==p)return;
  if(missing<files.length)display(player.playing,'refresh');
  if(missing)toast('録音なし。単音は合成音、マルチの欠損範囲は無音です',4500);
}
function soundMenu(index,focusPart=false){
  let fx=clone(project.fx??defaultFx());
  const original=clone(project);
  showDialog('音響・EQ',`<output role="status" id="soundInfo"></output><div id="mixPresets"></div><div id="automation"></div><div class="dials" id="globalFx"></div>
  <div class="choices toggles" id="dynamics"></div>
  <div class="row partTitle"><h3>パート別の音源とEQ</h3><div class="select"><select aria-label="音響パート" id="fxTrack"></select>${ico('down')}</div></div>
  <div id="tones">
    <strong>音色</strong><small>同じフレーズを4秒試聴</small>
    <div class="select" style="grid-column:1/-1"><select id="toneGroup" aria-label="音色の分類">
      ${[...new Set(Object.keys(instruments).map(toneGroup))].map(name=>`<option>${name}</option>`).join('')}
    </select>${ico('down')}</div>
    ${toneOptions.map(({id,label,hear})=>`<button class="tool" id="${id}Tone">${label}</button>
      <button class="tool" id="${hear}" aria-label="${label}を試聴">▶ 試聴</button>`).join('')}
    <small id="toneHint"></small>
  </div>
  <div id="kickTones" hidden>
    <strong>キック</strong><small>強弱をつけて4打試聴</small>
    ${Object.entries({'':'既定のキック',...kickNames}).map(([id,name])=>
      `<button class="tool" data-kick="${id}">${name}</button><button class="tool" aria-label="${name}を試聴" data-hit="${id}">▶ 試聴</button>`).join('')}
    <small>ピアノロールの「キック」行（36）の音だけが変わります。</small>
  </div>
  <div id="drumKit" hidden></div><div id="bands" class="dials"></div>
  <div class="sampler"><div class="row"><strong id="sampleLabel">合成音</strong><button id="clearSample" class="tool">合成音に戻す</button></div>
  <details id="multi"></details><label class="sampleInput">単音の録音を読み込む<input type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a" id="samplePick"></label>
  <div class="row samplePitch"><label for="rootKey">録音の音程</label><div class="select"><select id="rootKey"></select>${ico('down')}</div><button class="tool" id="sampleLoop">ループ</button></div>
  <small id="sampleInfo" role="status">12秒・16MB以内のWAVなど。音源はこのブラウザ内に保存します。</small></div>
  <div class="tools"><button id="resetFx" class="tool">音響をリセット</button><button class="primary" id="commitFx">完了</button></div>`);
  modal.className='wide';
  automationEditor($('automation'),project,song,index,player,()=>{silence();togglePlay()},()=>{
    player.mix(levelsFor(project),mixSettings());persist();
  });
  const change=()=>{project.fx=fx;player.mix(levelsFor(project),mixSettings());persist(true)};
  function globalControls(){
    $('globalFx').replaceChildren();
    $('dynamics').replaceChildren();
    sliders($('globalFx'),{width:['ステレオ幅',0,160,'%'],reverb:['リバーブ',0,100,'%'],delay:['ディレイ',0,100,'%'],sidechain:['サイドチェイン',0,100,'%']},fx,change);
    toggles($('dynamics'),{compress:'マルチバンド圧縮',master:'自動マスタリング'},fx,change);
  }
  globalControls();
  function saveSound(next){
    const status=$('soundInfo');
    try{
      validate(structuredClone(next));
      if(!versions.restore(project,next))throw Error(versions.message);
      status.textContent='';
      return true;
    }catch(e){
      status.textContent=e.message;
      status.scrollIntoView({block:'nearest'});
      return false;
    }
  }
  mixPresets($('mixPresets'),()=>project.fx,value=>{
    const next={...project,fx:value};
    if(value===undefined)delete next.fx;
    if(!saveSound(next))return false;
    if(value===undefined)delete project.fx;
    else project.fx=value;
    fx=value??defaultFx();
    globalControls();choose();applyMix();persist();
    return true;
  },()=>{silence();togglePlay()});
  const chooser=$('fxTrack'),root=$('rootKey'),loop=$('sampleLoop'),picker=$('samplePick');
  for(let i=0;i<partCount(project.config);i++)chooser.append(new Option(tracks[i][0],i));
  for(let n=0;n<128;n++)root.append(new Option(keyLabel({key:n%12,minor:false}).split(' ')[0]+(Math.floor(n/12)-1),n));
  let stopPreview,playingButton;
  function silence(){
    stopPreview?.();
    if(playingButton){
      playingButton.textContent='▶ 試聴';
      playingButton.setAttribute('aria-label',playingButton.dataset.listen);
    }
    stopPreview=playingButton=null;
  }
  function showStop(button){
    playingButton=button;
    button.dataset.listen=button.getAttribute('aria-label');
    button.setAttribute('aria-label','試聴を停止');
    button.textContent='■ 停止';
  }
  const category=$('toneGroup');
  function filterTones(){
    silence();
    for(const {id,hear} of toneOptions){
      $(id+'Tone').hidden=$(hear).hidden=id!=='default'&&toneGroup(id)!==category.value;
    }
  }
  category.onchange=filterTones;
  for(const {id,hear} of toneOptions){
    const tone=id==='default'?undefined:id;
    const button=$(hear);
    button.onclick=()=>{
      const stopping=playingButton===button;
      silence();
      if(stopping)return;
      stopPreview=previewTone(player,project.config,song,index,tone,silence);
      if(stopPreview)showStop(button);
    };
    $(id+'Tone').onclick=()=>{
      if(picker.disabled)return;
      if(project.samples)delete project.samples[index];
      setInstrument(project.config,index,tone);
      choose();rerender();
    };
  }
  for(const button of all('[data-kick]')){
    button.onclick=()=>{
      if(picker.disabled)return;
      setKick(project.config,index,button.dataset.kick);
      choose();rerender();
    };
  }
  for(const button of all('[data-hit]')){
    button.onclick=()=>{
      const stopping=playingButton===button;
      silence();
      if(stopping)return;
      const c={...project.config,kickTones:{...project.config.kickTones}};
      setKick(c,index,button.dataset.hit);
      const notes=[1,.55,.82,1].map((velocity,n)=>({track:index,note:36,velocity,beat:n*c.bpm/120,length:.25}));
      stopPreview=playPreview(player,renderTrack(c,notes,index,32000,67200),32000,silence);
      showStop(button);
    };
  }
  function choose(){
    silence();
    chooser.value=index;
    $('bands').replaceChildren();
    sliders($('bands'),[['低域',-12,12,' dB'],['中域',-12,12,' dB'],['高域',-12,12,' dB']],fx.eq[index],change);
    const v=project.samples?.[index];
    $('kickTones').hidden=!!v||!drumPart(project.config,index);
    $('drumKit').hidden=$('kickTones').hidden;
    if(!$('drumKit').hidden)kitEditor($('drumKit'),project,song,index,player,silence,
      (button,stop)=>{stopPreview=stop;showStop(button)},next=>{
        if(picker.disabled)return;
        if(!saveSound(next))return;
        setKit(project.config,index,next.config.drumKits?.[index]);
        choose();rerender();
      });
    for(const b of all('[data-kick]'))press(b,b.dataset.kick===(project.config.kickTones?.[index]??''));
    const tone=project.config.instruments?.[index];
    category.value=toneGroup(tone);
    filterTones();
    $('tones').hidden=!canUseInstrument(project.config,index);
    const empty=!song.events.some(e=>e.track===index);
    for(const {id,hear} of toneOptions){
      press($(id+'Tone'),!v&&id===(tone??'default'));
      $(hear).disabled=empty;
    }
    $('toneHint').textContent=v?'音色を選ぶと録音の割り当てが外れます。':'音符はそのまま、音色だけを変更します。';
    zoneEditor($('multi'),v,player,sampleCache,next=>{
      const p=clone(project);
      setKit(p.config,index);
      setKick(p.config,index);
      setInstrument(p.config,index);
      p.samples??={};
      if(next)p.samples[index]=next;
      else delete p.samples[index];
      if(!versions.restore(project,p))throw new Error(versions.message);
      project.config=p.config;project.samples=p.samples;
      choose();rerender();
    });
    root.disabled=loop.disabled=!!v?.zones;
    $('sampleLabel').textContent=v?.zones?'マルチ録音 × '+v.zones.length:v?.name??instruments[tone]?.label??'合成音';
    $('clearSample').hidden=!v;
    root.value=v?.root??60;press(loop,!!v?.loop);
    picker.value='';
  }
  choose();
  chooser.onchange=()=>{index=+chooser.value;choose()};
  const rerender=()=>{player.render(project.config,song,index,activeSamples());applyMix();persist()};
  root.onchange=()=>{if(project.samples?.[index]){project.samples[index].root=+root.value;rerender()}};
  loop.onclick=()=>{
    const value=loop.getAttribute('aria-pressed')!=='true';
    press(loop,value);if(project.samples?.[index]){project.samples[index].loop=value;rerender()}
  };
  $('clearSample').onclick=()=>{delete project.samples[index];choose();rerender()};
  picker.onchange=async()=>{
    const file=picker.files[0];
    if(!file)return;
    const info=$('sampleInfo'),i=index;
    info.textContent='録音を準備中…';picker.disabled=chooser.disabled=true;
    try{
      const decoded=await decodeSample(file);
      if(!modal.open||!picker.isConnected)return;
      const id=await storeSample(decoded);
      if(!modal.open||!picker.isConnected)return;
      sampleCache.set(id,decoded);
      setKit(project.config,i);
      setKick(project.config,i);
      setInstrument(project.config,i);
      project.samples??={};
      project.samples[i]={id,name:file.name,root:+root.value,loop:loop.getAttribute('aria-pressed')==='true'};
      choose();rerender();info.textContent='録音を適用しました。録音の音程を合わせてください。';
    }catch(e){info.textContent=e.message||'録音を読み込めませんでした。別の音源でお試しください。'}
    finally{picker.disabled=chooser.disabled=false;picker.value=''}
  };
  $('commitFx').onclick=()=>modal.close();
  modal.addEventListener('close',()=>{silence();remember(original);persist()},{once:true});
  $('resetFx').onclick=()=>{project.fx=defaultFx();player.mix(levelsFor(project),mixSettings());modal.close();toast('音響と全パートのEQをリセットしました')};
  if(focusPart){
    const target=!$('kickTones').hidden?$('kickTones'):$('tones').hidden?chooser:$('tones');
    target.scrollIntoView({block:'center'});
  }
}


function jsonBlob(data){return new Blob([JSON.stringify(data)],{type:'application/json'})}
function chartMenu(){
  showDialog('音ゲー譜面',`<div class="choices" id="difficulties"></div>
  <div id="chartDetail"></div><div id="noteOverview"></div>
  <small>NEON PULSE 譜面 v2 · 16レーン。タイミングは曲の実際の発音位置から生成します。</small>
  <div class="tools"><button id="packGame" class="tool">WAV＋全譜面 ZIP</button><button class="primary" id="chartJson">譜面 JSON</button></div>
  <small id="packStatus" role="status">同じWAVをゲームに登録し、選んだ難易度の譜面編集でJSONを読み込んでください。</small>`);
  modal.className='wide';
  const colors={tap:'#73dbef',hold:'#ffcc7a',slide:'#a68dff',flick:'#ff97bd'};
  let selected;
  function select(i){
    selected=i;
    const data=chartSet[i];
    all('[data-diff]').forEach(b=>press(b,+b.dataset.diff===i));
    $('chartDetail').innerHTML=Object.entries(colors).map(([type,color])=>`<span style="color:${color}">${type.toUpperCase()} ${data.notes.filter(n=>n.type===type).length}</span>`).join(' ');
    const lines=Array.from({length:17},(_,k)=>`<path stroke="#ffffff18" d="M0 ${k*8}h620"/>`).join('');
    $('noteOverview').innerHTML=`<svg viewBox="0 0 620 128" preserveAspectRatio="none" role="img" aria-label="レーンごとのノーツ配置">${lines}${data.notes.map(n=>{
      const x=n.time/data.duration*620,w=Math.max(1.5,(n.duration??0)/data.duration*620);
      return `<path stroke="${colors[n.type]}" stroke-width="${n.width*2}" d="M${x} ${8*n.lane+4*n.width}l${w} ${8*((n.endLane??n.lane)-n.lane)}"/>`;
    }).join('')}</svg>`;
    $('chartJson').disabled=!data.notes.length;
  }
  chartSet.forEach((c,i)=>{
    const b=document.createElement('button');
    b.dataset.diff=i;b.innerHTML=`${difficulties[i]}<span>${c.notes.length}</span>`;
    b.onclick=()=>select(i);$('difficulties').append(b);
  });
  select(1);
  $('chartJson').onclick=()=>downloadable(jsonBlob(chartSet[selected]),difficulties[selected]+'.json');
  const btn=$('packGame'),status=$('packStatus');
  readyForExport(btn);
  btn.onclick=()=>runExport(status,async update=>{
    const fx=mixSettings(),levels=levelsFor(project);
    const rows=[{name:'Beatloom.wav',get:()=>makeWav(player.stems,levels,f=>update(.85*f),fx)},
      ...chartSet.map((data,i)=>({name:difficulties[i]+'.json',get:()=>jsonBlob(data)}))];
    return zipFiles(rows,f=>update(.85+.15*f));
  },'game.zip');
}
function readyForExport(el){
  if(!el?.isConnected||!modal.open)return;
  el.disabled=!!player.pending||player.failed||!player.stems.length;
  if(player.pending)setTimeout(()=>readyForExport(el),160);
}
async function runExport(status,builder,ext){
  const controls=Array.from(modal.querySelectorAll('#content button:not(:disabled),#content select:not(:disabled)'));
  controls.forEach(el=>el.disabled=true);
  const valid=()=>modal.open&&status.isConnected;
  const update=f=>{
    if(!valid())return false;
    status.textContent='ファイルを準備中… '+Math.floor(f*100)+'%';return true;
  };
  update(0);
  try{
    const blob=await builder(update);
    if(valid()){downloadable(blob,ext);modal.close();toast('書き出しました')}
  }catch(e){
    if(valid())status.textContent='書き出せませんでした。空き容量を確認して、もう一度お試しください。';
  }finally{controls.forEach(el=>el.disabled=false)}
}
function stemMenu(){
  showDialog('楽器別のWAV',`<div class="select"><select id="partExport" aria-label="楽器別の書き出し"></select>${ico('down')}</div>
    <button id="exportPart" class="primary">書き出す</button>
    <small id="stemStatus" role="status">モノラル・44.1 kHz / 16 bit。ミュートやソロに関係なく、音量調整・EQ・エフェクト適用前の音を出力します。</small>`);
  const select=$('partExport'),btn=$('exportPart');
  const active=new Set(song.events.map(e=>e.track));
  if(project.config.transitions?.length)active.add(3);
  const ids=[...active].sort((a,b)=>a-b);
  for(const i of ids)select.append(new Option(tracks[i][0],i));
  select.append(new Option(`全${ids.length}パート ZIP（約${Math.ceil(song.duration*88200*ids.length/1e6)} MB）`,'all'));
  readyForExport(btn);
  btn.onclick=()=>{
    const v=select.value;
    if(v==='all'){
      const rows=ids.map((i,j)=>({name:`${String(i+1).padStart(2,'0')}-${tracks[i][1]}.wav`,get:()=>makeStemWav(player.stems[i],()=>modal.open&&btn.isConnected)}));
      runExport($('stemStatus'),update=>zipFiles(rows,update),'stems.zip');
    }else runExport($('stemStatus'),update=>makeStemWav(player.stems[+v],update),tracks[+v][1]+'.wav');
  };
}


const refreshLoop=bindLoop(player);
buildSettings();buildPlayer();buildTracks();
const updateMeters=installMeters(player,tracks);
display(false);restoreSamples();
