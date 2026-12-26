import {position} from './time.js';
const $=id=>document.getElementById(id);

function surface(canvas){
  const box=canvas.getBoundingClientRect();
  const w=box.width,h=box.height;
  const res=Math.min(3,window.devicePixelRatio||1);
  canvas.width=Math.round(w*res);canvas.height=Math.round(h*res);
  const ctx=canvas.getContext('2d');
  ctx.scale(res,res);
  return {ctx,w,h};
}

export function drawWave(player,song){
  if(!$('envelope').clientWidth)return;
  const {ctx,w,h}=surface($('envelope'));
  const bright=surface($('highlight')).ctx;
  const bars=Math.max(1,Math.round(w/(w<500?3.2:3.9)));
  const values=new Float32Array(bars);
  if(!player.pending&&player.waves.filter(Boolean).length===player.levels.length){
    // Aggregate the peaks of the rendered stems at the current mixer gains.
    player.waves.forEach((wave,i)=>{
      const gain=player.levels[i]||0;
      for(let k=0;k<wave.length;k++){
        const j=Math.floor(k*bars/wave.length);
        values[j]+=wave[k]*wave[k]*gain*gain;
      }
    });
    for(let i=0;i<bars;i++)values[i]=Math.sqrt(values[i]);
  }else{
    for(const event of song.events){
      values[Math.floor(position(song,event.beat)*bars)]+=event.velocity*(player.levels[event.track]??0);
    }
  }
  let max=.001;
  for(const v of values)max=Math.max(v,max);
  for(const [context,color] of [[ctx,'rgba(255,255,255,.79)'],[bright,'#be9aff']]){
    const space=w/bars;
    context.strokeStyle=color;
    context.lineWidth=space*.57;
    context.lineCap='round';context.beginPath();
    for(let i=0;i<bars;i++){
      const size=.5+(h-5)*Math.pow(values[i]/max,1.28)/2;
      context.moveTo(space*(i+.5),h/2-size);
      context.lineTo(space*(i+.5),h/2+size);
    }
    context.stroke();
  }
}
export function drawTrack(canvas,color,track,song){
  if(!canvas.clientWidth)return;
  const {ctx,w,h}=surface(canvas);
  const notes=song.events.filter(e=>e.track===track);
  const low=Math.min(...notes.map(e=>e.note));
  const high=Math.max(...notes.map(e=>e.note));
  const at=b=>position(song,b)*w;
  const drum=track===3||track===8;
  const thickness=Math.min(4,Math.max(2,h*.073));
  const byPitch=note=>track===3?(({36:0,38:.32,39:.33,42:.68,45:.5,46:.84,49:1,51:.91})[note]??.55):(note-low)/Math.max(1,high-low);
  for(const section of song.sections){
    const x=at(section.start*4);
    const width=at((section.start+section.bars)*4)-x;
    const gap=section.start+section.bars===song.bars?0:2;
    ctx.save();
    ctx.beginPath();ctx.roundRect(x,0,width-gap,h,4);ctx.clip();
    ctx.fillStyle=color;ctx.globalAlpha=.155;ctx.fillRect(x,0,width,h);
    ctx.fillStyle='#ffffff';ctx.globalAlpha=.075;
    for(let i=1;i<section.bars;i++)ctx.fillRect(at((section.start+i)*4),0,1,h);
    ctx.fillStyle=color;
    for(const e of notes){
      if(e.beat<4*section.start||e.beat>=4*(section.start+section.bars))continue;
      const nx=at(e.beat)+1.2;
      const ny=(h-thickness)*(.84-.68*byPitch(e.note));
      const actualWidth=Math.max(w<360?1.45:2.25,at(e.beat+(drum?Math.min(.48,e.length):e.length))-nx);
      ctx.globalAlpha=Math.min(.98,.54+e.velocity*.56);
      ctx.beginPath();ctx.roundRect(nx,ny,actualWidth,thickness,1.1);ctx.fill();
    }
    ctx.restore();
  }
}

