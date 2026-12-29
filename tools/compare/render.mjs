// Produce matching PCM and MIDI from a fixed section of the bundled demo.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {arcadeDemo,withLayers,levelsFor} from '../../dist/project.js';
import {compose} from '../../dist/compose.js';
import {encodeMidi} from '../../dist/midi.js';
import {renderTrack} from '../../dist/synth.js';

const target=process.argv[2];
if(!target)throw Error('Provide a new output directory');
const project=withLayers(arcadeDemo(),2);
const {config}=project;
const source=compose(config);
if(source.tempos?.length||source.modulations?.length)throw Error('Expected fixed tempo and key');
const from=28*4,bars=8,end=from+bars*4;
const events=source.events.filter(e=>e.beat>=from&&e.beat<end).map(e=>({
 ...e,beat:e.beat-from,length:Math.min(e.length,end-e.beat),
 ...(e.cutAt!=null?{cutAt:e.cutAt-from}:{})
}));
const song={events,bars,sections:[{name:'Drop',start:0}]};
const duration=bars*4*60/config.bpm;
const rate=44100,frames=Math.round(rate*(duration+1));
const levels=levelsFor(project);
mkdirSync(target);
for(const [name,parts] of [['mix',levels.map((_,i)=>i)],['strings',[5,7]]]){
 const gains=levels.map((v,i)=>parts.includes(i)?v:0);
 const midi=encodeMidi(config,song,gains,project.title);
 const mono=new Float32Array(frames);
 for(const i of parts){
  const stem=renderTrack(config,events,i,rate,frames);
  for(let f=0;f<frames;f++)mono[f]+=gains[i]*stem[f];
 }
 if(!mono.every(Number.isFinite)||!mono.some(x=>Math.abs(x)>.001))throw Error('Invalid PCM '+name);
 writeFileSync(join(target,name+'.mid'),midi);
 writeFileSync(join(target,name+'.f32'),Buffer.from(mono.buffer));
}
writeFileSync(join(target,'source.json'),JSON.stringify({
 title:project.title,seed:config.seed,bpm:config.bpm,from,bars,events:events.length,rate,frames
},null,2));
