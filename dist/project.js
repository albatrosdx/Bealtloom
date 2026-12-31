import {styles,settings,stageNames,extraIds} from './styles.js';
import {msAt} from './time.js';
import {setInstrument} from './parts.js';
import {setKick} from './kick.js';
export const arcadeGenres=['artcore','happy','hitech'];
export const isArcade=genre=>Object.hasOwn(styles,genre);
export const genres={...Object.fromEntries(Object.entries(styles).map(([k,v])=>[k,v.label])),artcore:'Artcore',happy:'Happy HC',hitech:'Hi-Tech',lofi:'Lo-Fi',edm:'EDM',chip:'8-bit'};
export const moods={chill:'チル',bright:'明るい',dream:'幻想的',wistful:'切ない',dark:'ダーク',intense:'激しい'};
export const genresConfig={
  artcore:{mood:'wistful',key:2,minor:true,bpm:176,complexity:8},
  happy:{mood:'bright',key:7,minor:false,bpm:180,complexity:8},
  hitech:{mood:'intense',key:5,minor:true,bpm:196,complexity:9},
  lofi:{mood:'chill',key:9,minor:true,bpm:84,complexity:6},
  edm:{mood:'intense',key:5,minor:true,bpm:128,complexity:8},
  chip:{mood:'bright',key:0,minor:false,bpm:152,complexity:7}
};
export const tracks=[
  ['メロディ','melody','#b697ff'],
  ['コード','chords','#58d8c0'],
  ['ベース','bass','#ffad71'],
  ['ドラム','drums','#f389b7'],
  ['アルペジオ','arp','#72acff'],
  ['バイオリン','violin','#f1ce6b'],
  ['シンセ','synth','#63e0fb'],
  ['弦楽合奏','strings','#e29cff'],
  ['パーカッション','percussion','#9cdf7f'],
  ...extraIds.map((id,i)=>[stageNames[i],id,['#ff9678','#acbfff','#ffc7eb','#5ae5e9','#ffbe65','#e794c6','#91e6ff','#968aff','#ff7568','#ffda78','#7dc2fb','#db7c9f','#fc94dc','#7ef2b7','#83b4fc'][i]])
];
export const baseCount=5;
export const partCount=config=>isArcade(config.genre)&&config.layers>0?(config.layers===3?tracks.length:9):baseCount;
const volumes=[86,72,72,80,71];
// Leave room for the existing lead and keep each style's signature voice forward.
const layerLevels={artcore:[86,65,72,70],happy:[67,67,66,64],hitech:[62,68,64,72]};
// Give newly created slots the genre's own patches. Existing slots keep theirs.
function patch(config,i){
  const style=styles[config.genre];
  if(style.patches?.[i])setInstrument(config,i,style.patches[i]);
  if(i===3&&style.kick)setKick(config,i,style.kick);
}
// Keep the individual takes and mixer values while trying a smaller
// arrangement. A saved project from the five-track editor stays playable.
export function withLayers(project,layers){
  const p=structuredClone(project);
  if(!isArcade(p.config.genre))return p;
  if(layers===3&&!p.config.pro)p.config={...settings(p.config.genre),...p.config,pro:true};
  p.config.layers=layers;
  const count=partCount(p.config);
  for(let i=p.volumes.length;i<count;i++){
    p.volumes.push(i<9?layerLevels[styles[p.config.genre].base][i-baseCount]:[70,85,60,59,69,75,64,60,76,79,58,72,65,52,54][i-9]);
    p.muted.push(false);
    p.config.variations.push(0);
    patch(p.config,i);
  }
  if(p.solo>=count)p.solo=-1;
  return p;
}
export const lengths=[8,16,24,32,48,64];
export const arcadeLengths=[...lengths,80,96];
export const preset=genre=>({genre,...(genresConfig[genre]??settings(genre)),bars:isArcade(genre)?80:16});
export const highlightSection=song=>song.sections.find(s=>s.name==='Drop'||s.name==='Chorus')??song.sections.find(s=>s.name==='Final');
const keys=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const keyLabel=({key,minor})=>keys[key]+(minor?' minor':' major');
export const configTitle=c=>[genres[c.genre],moods[c.mood],c.bpm+' BPM',keyLabel(c)];
export const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
export const rand=arr=>arr[Math.floor(Math.random()*arr.length)];
export const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const words={
  artcore:['Astral','Celestial','Azure','Aether','Glass','Iris','Lunar','Echoing','Stellar','Ivory','Sapphire','Crystal','Silent','Arcane','Eternal'],
  happy:['Sugar','Sunny','Candy','Rainbow','Rocket','Lemon','Peach','Kinetic','Pop','Sweet','Galaxy','Stardust','Positive','Luminous','Joyful'],
  hitech:['Flux','Zero','Vector','Phase','Binary','Rapid','Fractal','Laser','Xenon','Tachyon','Nitro','Gravity','Static','Voltage','Axial'],
  lofi:['Twilight','Distant','Paper','Soft','Daylight','Velvet','Moonlit','Peach','Golden','Indigo','Quiet','Amber','Rose','Evening','Autumn','Sleepy'],
  edm:['Silver','Solar','Violet','Night','Hyper','Neon','Ultraviolet','Turbo','Chrome','Electric','Polar','Digital','Starlight','Prism','Echo'],
  chip:['Pixel','Jelly','Cloud','Candy','Bonus','Binary','Coral','Magic','Emerald','Rainbow','Tiny','Forest','Secret','Bubble','Star'],
  chill:['Drift','Radio','Waves','Tea','Breeze','Terrace','Cruise','Lagoon','Bay','Lake'],
  bright:['Days','Island','Bloom','Horizon','Flight','Sunrise','Parade','Garden','Valley','Sky'],
  intense:['Rush','Circuit','Break','Pulse','Motion','Fire','Drive','Overdrive','Storm','Rider'],
  dream:['Haze','Lucidity','Light','Tunnel','Mirage','Veil','Aurora','Orbit','Lullaby'],
  dark:['Dust','Void','Eclipse','Shadow','Rain','Hunter','Fog','Maze','City'],
  wistful:['Summer','Echo','Memory','Fall','Dreams','Letters','Goodbye','Train','Tides']
};
export function createProject(draft,previous=''){
  let title;
  do{title=rand(words[draft.genre]??words[styles[draft.genre].base])+' '+rand(words[draft.mood])}while(title===previous);
  const config={...structuredClone(draft),seed:rnd(1,0x7fffffff),variations:[0,0,0,0,0]};
  const base={config,title,volumes:volumes.slice(0,baseCount),muted:Array(baseCount).fill(false),solo:-1};
  if(isArcade(config.genre))for(let i=0;i<baseCount;i++)patch(config,i);
  return isArcade(config.genre)?withLayers(base,draft.layers??1):base;
}
export function demo(){
  const p=createProject({...genresConfig.lofi,genre:'lofi',bars:16});
  p.title='Twilight Drift';p.config.seed=67189;
  return p;
}
export function arcadeDemo(){
  const p=createProject(preset('artcore'));
  p.title='Astral Bloom';p.config.seed=712407;
  return p;
}
export const levelsFor=p=>p.volumes.slice(0,partCount(p.config)).map((volume,i)=>(p.solo<0?!p.muted[i]:i===p.solo)?volume/100:0);
export function toggleMute(project,i){
  // The button reflects the audible level, including solo and zero volume.
  const audible=levelsFor(project)[i]>0;
  project.solo=-1;
  project.muted[i]=audible;
  if(!audible&&!project.volumes[i])project.volumes[i]=80;
}
export function scoreData({config:{copies,transitions,...config},title},song,levels){
  const ms=beat=>msAt(song,beat), span=(start,len)=>song.tempos?Number((ms(start+len)-ms(start)).toFixed(3)):ms(len);
  return {
    title,format:'beatloom-1',timeSignature:[4,4],...config,tonality:keyLabel(config),
    durationMs:ms(4*song.bars),
    ...(song.tempos?{tempos:song.tempos.map(e=>({...e,startMs:ms(e.beat)})),modulations:song.modulations,stops:song.stops,solos:song.solos}:{}),
    ...(isArcade(config.genre)?{
      beatsMs:Array.from({length:4*song.bars},(_,i)=>ms(i)),
      dropsMs:song.sections.filter(s=>['Drop','Final'].includes(s.name)).map(s=>ms(4*s.start))
    }:{}),
    tracks:tracks.slice(0,partCount(config)).map(([name,id],i)=>({id,name,level:levels[i]})),
    sections:song.sections.map(s=>({...s,startMs:ms(4*s.start),durationMs:span(4*s.start,4*s.bars)})),
    events:song.events.filter(e=>levels[e.track]>0).map(e=>({
      track:tracks[e.track][1],note:e.note,velocity:Number(e.velocity.toFixed(5)),
      beat:e.beat,length:e.length,startMs:ms(e.beat),durationMs:span(e.beat,e.length)
    }))
  };
}

