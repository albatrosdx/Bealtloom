import {createProject,arcadeLengths} from './project.js';
import {settings} from './styles.js';

function check(ok,message='MIDIデータが壊れています。'){
  if(!ok)throw new Error(message);
}

// Only read bounded chunks. No system messages ever reach a MIDI device.
export async function readMidi(file){
  check(file.size>=14&&file.size<=4*1024*1024,'MIDIは4 MB以内です。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  let pos=0,end=bytes.length;
  const byte=()=>{check(pos<end);return bytes[pos++]};
  const uint=n=>{
    let x=0;
    while(n--)x=256*x+byte();
    return x;
  };
  const vlq=()=>{
    let x=0;
    for(let i=0;i<4;i++){
      const b=byte();
      x=x*128+(b&127);
      if(b<128)return x;
    }
    check(false);
  };
  check(uint(4)===0x4d546864&&uint(4)===6);
  const format=uint(2),tracks=uint(2),ppq=uint(2);
  check(format<=1&&tracks>0&&tracks<=128&&(format||tracks===1),'SMF形式0・1、128トラックまでです。');
  check(ppq>0&&ppq<32768,'SMPTE時間形式または無効な分解能です。');
  const groups=new Map(),warnings=new Set(),tempos=[];
  let ticks=0,count=0,messages=0,duration=0;
  for(let t=1;t<=tracks;t++){
    check(uint(4)===0x4d54726b);
    const size=uint(4);
    end=pos+size;check(end<=bytes.length);
    let tick=0,running=0,finished=false,port=0;
    const held=new Map();
    while(pos<end){
      check(++messages<=150000,'イベントが15万件を超えています。');
      tick+=vlq();
      check(tick<=384*ppq,'96小節を超えています。');
      let status=byte();
      if(status<128){check(running);status=running;pos--}
      running=status<240?status:0;
      if(!running){
        check([255,240,247].includes(status));
        const type=status===255?byte():-1,len=vlq(),next=pos+len;
        check(next<=end&&type<128);
        if(type===47){check(!len&&next===end);finished=true}
        else if(type===81){
          check(len===3);
          const us=uint(3);check(us);
          tempos.push({tick,bpm:60000000/us});
        }else if(type===88){
          check(len===4&&bytes[pos]&&bytes[pos+1]<8);
          if(bytes[pos]!==4||bytes[pos+1]!==2)warnings.add('拍子を4/4に置換');
        }else if(type===33){check(len===1);port=byte();check(port<128)}
        else warnings.add(type<0?'SysExを除外':'曲名・調号などメタ情報を除外');
        pos=next;continue;
      }
      const kind=status>>4,ch=1+(status&15),note=byte(),v=kind===12||kind===13?0:byte();
      check(note<128&&v<128);
      if(kind!==8&&kind!==9){warnings.add('音色指定・CC・ベンド等を除外');continue}
      const id='T'+t+' / P'+port+' / Ch'+ch,key=id+' / '+note;
      if(kind===9&&v){
        check(++count<=15000,'15,000音を超えています。');
        if(!groups.has(id))groups.set(id,{id,ch,rows:[]});
        check(groups.size<=24,'トラック・ポート・チャンネルの組が24パートを超えています。');
        const row=[tick/ppq,0,note,v/127];
        groups.get(id).rows.push(row);
        if(!held.has(key))held.set(key,[]);
        else warnings.add('同音の重複は先着順で消音');
        held.get(key).push(row);
      }else{
        const queue=held.get(key);
        if(!queue){warnings.add('余分な消音を除外');continue}
        const row=queue.shift();
        if(!queue.length)held.delete(key);
        const length=tick/ppq-row[0];
        if(length<.001-1e-8)warnings.add('極短音を0.001拍に延長');
        row[1]=Math.max(length,.001);
        duration+=row[1];check(duration<=24000,'音符の合計長が24,000拍を超えています。');
        ticks=Math.max(ticks,(row[0]+row[1])*ppq);
      }
    }
    check(finished&&!held.size,'終端または消音が不足しています。');
    ticks=Math.max(tick,ticks);
    end=bytes.length;
  }
  check(pos===end&&count,'音符がないか余分なデータがあります。');
  tempos.sort((a,b)=>a.tick-b.tick);
  const initial=tempos[0]?.tick===0?tempos[0].bpm:120;
  const bpm=Math.min(350,Math.max(60,Math.round(initial)));
  if(!tempos.length||tempos[0].tick)warnings.add('開始テンポ指定なし（120 BPM）');
  if(tempos.length>1||tempos[0]?.tick)warnings.add('途中のテンポ変更を除外');
  if(Math.abs(initial-bpm)>.01)warnings.add('BPMを60〜350の整数に調整');
  const bars=arcadeLengths.find(n=>n*4*ppq>=ticks-1e-6);
  check(bars,'96小節を超えています。');
  const project=createProject({...settings('artcore'),bpm,bars,layers:groups.size>9?3:groups.size>5?1:0});
  project.title=file.name.replace(/\.midi?$/i,'').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,100)||'MIDI';
  const c=project.config;
  for(const k in c.moves)c.moves[k]=false;
  c.copies={};
  const parts=[...groups.values()],mapping=[];
  const kit=parts.findIndex(p=>p.ch===10);
  if(kit>=0){
    while(parts.length<4)parts.push(null);
    [parts[3],parts[kit]]=[parts[kit],parts[3]];
  }
  project.volumes.forEach((_,i)=>{
    const part=parts[i];
    if(part)mapping.push(part.id+' → '+(i+1)+'（'+part.rows.length+'音）');
    c.copies[i]={voice:part?(part.ch===10?3:0):i,variation:0,keys:['beat','length','note','velocity'],rows:part?.rows??[]};
  });
  check(JSON.stringify(project).length<1000000,'変換後の曲が大きすぎます。');
  return {project,notes:count,bank:new Map(),missing:[],midi:
    ['SMF '+format+' ・ '+bpm+' BPM固定 ・ 4/4（末尾は対応小節まで休符）',
    'Ch10は内蔵ドラムで近似、他はピアノ。調・区間名は仮設定。',...warnings,...mapping].join('\n')};
}
