// Bar-local figures for the fifteen stage voices. Time is in sixteenths.
// Registers are chosen per section, keeping low brass, guitar and cello
// out of the sub-bass and leaving space above the hook for short responses.
const pattern=(n,step=1,start=0)=>Array.from({length:n},(_,j)=>start+step*j);
const union=(a,b)=>[...new Set(a.concat(b))].sort((x,y)=>x-y);
const riffs=[
  [0,2,3,6,8,10,11,14],[0,2,4,7,8,11,12,14],[0,1,4,6,8,9,12,14],[0,3,4,6,8,11,12,15]
];
const figures=[[0,2,4,7,9,7,4,2],[7,4,2,4,0,2,4,7],[0,4,2,7,4,9,7,4],[7,9,7,4,2,0,2,4]];
const stabs=[[0,6,10,14],[0,3,8,11],[2,6,10,13],[0,6,8,14]];
const ornaments=[[0,2,3,4,6],[0,4,3,2,0],[4,3,2,0,-1],[0,3,4,6,7]];
const mod=(n,m)=>(n%m+m)%m;
export function writeColors(b,k,r,play){
  const {i,open,drop,build,genre,fill,climax,last,fast,p,phase,chord,root,degree,take}=b;
  const lead=b.priority.slice(0,2).includes(k),gate=b.stop?12:16;
  const accent=s=>s%4===0?1:.8;
  const loud=lead?1.13:1;
  const shade=take(k,4);
  const variant=mod(shade+(i%4===3?1:0)+b.entrance,4);
  const line=(times,fn)=>{
    for(const [j,s] of times.entries()){
      const gap=Math.min(times[j+1]??gate,gate)-s;
      if(gap>0)fn(s,gap,j);
    }
  };
  const note=(s,d,n,v,a)=>play(k,s,d,n,v*loud*(.94+r()*.085),a?{articulation:a}:{});
  const hit=(s,d,offset,center,v,a)=>note(s,d,chord(offset,center),v,a);
  const arp=(s,d,offset,center,v,a)=>note(s,d,degree(root+offset)-degree(root)+chord(0,center),v,a);
  const broad=p.scale>.5||lead;
  const driven=p.speed>.63||climax;
  const electronic=genre==='kawaii'||genre==='future';
  const lush=genre==='gothic'||genre==='metal';
  const first=i%4===0;
  if(last&&k!==23&&k!==17){
    if(k===19||k===21)return;
    hit(0,10,k===13||k===15?4:0,k===20?41:k===14||k===9?49:k===15||k===18?79:62,.54);
    return;
  }
  switch(k){
    case 9:{
      // Low-string chugs alternate with open fifths, then climb to a turnaround.
      let notes=lead?riffs[variant]:drop?[0,6,8,14]:[0,8];
      if(lead&&driven&&!fast&&i%4===2)notes=union(notes,[1,5,9,13]);
      line(notes,(s,gap,j)=>{
        const mute=lead&&gap<=2;
        const offset=j&&(s>=12&&fill||s===6&&variant%2)?4:0;
        const len=Math.min(gap*(mute ? .65:.88),lead?3.8:2.4);
        const vel=mute ? .56:.64;
        hit(s,len,offset,49,vel,mute?'mute':s>=12&&fill?'slide':'open');
        if(!mute&&s%4===0)hit(s,len,4,56,vel*.77);
      });
      break;
    }
    case 10:{
      const run=lead&&(drop||build&&phase>.6);
      const inc=run&&driven&&!fast?1:lead?2:4;
      const order=figures[variant];
      line(pattern(16/inc,inc),(s,gap,j)=>{
        const d=order[mod(fill?7-j:j,8)];
        arp(s,gap*.89,d,59,.56*accent(s));
        if(s===0||s===8)hit(s,Math.min(5,gap*2),0,47,.45);
      });
      break;
    }
    case 11:{
      const entries=lead&&drop?[0,8]:[0];
      line(entries,(s,gap)=>{
        const stack=broad?[[0,2,4],[2,4,7],[-3,0,2],[0,4,7]][shade]:[shade%2?7:0,4];
        for(const d of stack)arp(s,gap*.94,d,58,.42);
        if(p.scale>.75&&first)hit(s,gap*.91,0,71,.31);
      });
      break;
    }
    case 12:{
      const attacks=electronic?[0,3,6,10,13]:lead||drop?stabs[variant]:[0,8];
      line(attacks,(s,gap,j)=>{
        const upper=(j+shade)%2?7:0;
        const tones=broad?[upper,2,4]:[upper,4];
        for(const d of tones)arp(s,gap*(electronic ? .92:.72),d,58,.4*accent(s)+.08);
        if(electronic&&j===0)arp(s,gap*.83,8,58,.31);
      });
      break;
    }
    case 13:{
      const accents=climax?[0,3,6,8,11,14]:fill?[0,8,10,12,14]:first?[0,6,10]:[0,[6,8,10,12][shade]];
      line(accents,(s,gap)=>{
        const len=Math.min(gap*.8,s===0?3.3:1.77);
        hit(s,len,0,55,.59*accent(s));
        if(s%4===0&&broad)hit(s,len,4,63,.46);
      });
      break;
    }
    case 14:{
      line(lead||lush&&drop?[0,3,6,8,12,14]:[0,6,8],(s,gap,j)=>{
        const d=j===0?0:[0,4,2,0,2,4][(j+shade)%6];
        hit(s,gap*(drop ? .73:.96),d,46,.57*accent(s),gap<=3?'spiccato':'legato');
      });
      break;
    }
    case 15:{
      const notes=lead?[0,3,6,10,12,14]:open||build?[0,4,8,10,14]:[2,10];
      line(notes,(s,gap,j)=>{
        const d=figures[variant][(i%2?7-j:j)%8];
        arp(s,Math.min(2,gap*.8),d,74,.53*accent(s)+.055);
      });
      break;
    }
    case 16:{
      const patterns=lead?i%2?[0,4,6,10,12]:[0,6,8,14]:[0,8];
      line(patterns,(s,gap,j)=>{
        const tones=lead||lush?[0,2,4]:[0,4];
        for(const d of tones)arp(s,gap*(lead ? .83:.7),d+(d===0&&(j+shade)%2?7:0),54,.42*accent(s)+.07);
        if(lead&&first&&s===0)hit(s,gate*.85,0,42,.36);
      });
      break;
    }
    case 17:{
      const attacks=last?[0]:lead?i%2?[0,2,5,6,8,11,14,15]:[0,3,6,8,10,11,14]:fill?[0,10,12,14]:[0,8];
      line(attacks,(s,gap,j)=>{
        const pitch=s%4===0?36:[43,48,52,43][(j+variant)%4];
        note(s,gap*.8,pitch,pitch===36 ? .7:.53);
      });
      break;
    }
    case 18:{
      const times=lead?i%2?[0,1,3,6,8,11,12,14]:[0,3,4,6,8,10,11,14]:stabs[variant];
      const scale=ornaments[variant];
      line(times,(s,gap,j)=>{
        const d=lead&&s%4!==0?scale[j%5]:j%2?4:0;
        hit(s,gap*.78,d,66+(j>4?5:0),.63*accent(s),gap>=2&&s%4!==0?'slide':'pluck');
      });
      break;
    }
    case 19:{
      // A short pitched ratchet at the edge of the phrase.
      const n=(lead||climax)&&!fast?8:4;
      const anchor=gate-(variant%2||fill?4:8);
      line(pattern(n,4/n,anchor),(s,gap,j)=>{
        hit(s,Math.min(gap,.5)*.63,(j+shade)%3?4:0,j%2?77:65,.45*accent(s)+.08);
      });
      break;
    }
    case 20:{
      const hits=build&&phase>.6?pattern(8,2):fill?[0,8,10,12,13,14,15]:[0,[6,8,10,12][shade]];
      line(hits,(s,gap,j)=>hit(s,gap*.78,j%2?4:0,42,.53+.18*s/16));
      break;
    }
    case 21:{
      const chops=lead||electronic?i%2?[2,3,6,9,10,14]:[2,6,7,10,12,15]:[6,14];
      line(chops,(s,gap,j)=>hit(s,Math.min(gap*.75,1.74),[0,4,2,0][(j+variant)%4],68,.55));
      break;
    }
    case 22:{
      const voicing=broad?[[0,2,4],[2,4,7],[-3,0,2],[0,4,7]][shade]:[shade%2?7:0,4];
      for(const d of voicing)arp(0,gate*.96,d,55,.37);
      break;
    }
    case 23:{
      if(build||fill&&!last)note(0,gate,72+shade,.38+(build?phase:.5)*.17);
      else note(0,first||last?6:3,37+shade,.48);
      break;
    }
  }
}
