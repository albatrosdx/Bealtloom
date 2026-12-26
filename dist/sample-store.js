// Instrument recordings are local to this browser. Store the decoded mono
// PCM once, and keep just an ID on each project that references it.
const RATE=44100, SECONDS=12, MAX_BYTES=16*1024*1024;
const badStorage='音源の保存先を開けません。ブラウザのサイトデータ設定を確認してください。';

function mono(buffer){
  const n=buffer.length, count=buffer.numberOfChannels;
  if(!count||n<2)throw new Error('音声が短すぎます。別のファイルを選んでください。');
  const data=new Float32Array(n);
  let strongest=0,best=0;
  for(let k=0;k<count;k++){
    const input=buffer.getChannelData(k);
    let energy=0;
    for(let i=0;i<n;i++){
      const x=input[i];
      if(!Number.isFinite(x))throw new Error('音声データが壊れています。別のファイルを選んでください。');
      energy+=x*x;
      data[i]+=x/count;
    }
    if(energy>best){best=energy;strongest=k}
  }
  // A stereo recording with reversed polarity can cancel when folded down.
  if(count>1){
    let energy=0;
    for(const x of data)energy+=x*x;
    if(energy<best*.0225)data.set(buffer.getChannelData(strongest));
  }
  let peak=0;
  for(const x of data)peak=Math.max(peak,Math.abs(x));
  if(peak<.00001)throw new Error('音が小さすぎます。音の入ったファイルを選んでください。');
  const threshold=peak*.006;
  let first=0,last=n-1;
  while(first<last&&Math.abs(data[first])<threshold)first++;
  while(last>first&&Math.abs(data[last])<threshold)last--;
  // Preserve the leading edge and a short decay below the noise threshold.
  first=Math.max(0,first-Math.ceil(buffer.sampleRate*.0015));
  last=Math.min(n-1,last+Math.ceil(buffer.sampleRate*.012));
  const result=data.slice(first,last+1);
  const norm=.95/peak;
  for(let j=0;j<result.length;j++)result[j]*=norm;
  return {data:result,rate:buffer.sampleRate};
}

export async function decodeSample(file){
  if(!file?.size)throw new Error('ファイルに音声がありません。');
  if(file.size>MAX_BYTES)throw new Error('音源には16 MB以下のファイルを選んでください。');
  const Decoder=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
  if(!Decoder)throw new Error('このブラウザでは音声ファイルを読み込めません。');
  let decoded;
  try{
    const context=new Decoder(1,1,RATE);
    decoded=await context.decodeAudioData(await file.arrayBuffer());
  }catch{
    throw new Error('読み込めない音声です。WAVやMP3など、このブラウザで再生できる形式を選んでください。');
  }
  if(decoded.length>SECONDS*decoded.sampleRate)
    throw new Error('音源には12秒以内の単音や短い録音を選んでください。');
  return mono(decoded);
}

function openDatabase(){
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(new Error(badStorage));return}
    const request=globalThis.indexedDB.open('beatloom-instrument-audio',1);
    let blocked=false;
    request.onupgradeneeded=()=>request.result.createObjectStore('recordings');
    request.onblocked=()=>{
      blocked=true;
      reject(new Error('他のタブで開いているBeatloomを閉じてからもう一度お試しください。'));
    };
    request.onerror=()=>reject(new Error(badStorage));
    request.onsuccess=()=>{
      if(blocked)request.result.close();
      else resolve(request.result);
    };
  });
}

async function transaction(write,key,value){
  let db;
  try{
    db=await openDatabase();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('recordings',write?'readwrite':'readonly');
      const table=tx.objectStore('recordings');
      const request=write?table.add(value,key):table.get(key);
      // Request success alone does not guarantee the write was committed.
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }catch(err){
    if(err?.name==='Error')throw err;
    if(err?.name==='QuotaExceededError')throw new Error('空き容量が足りず音源を保存できませんでした。');
    throw new Error(badStorage);
  }finally{
    db?.close();
  }
}

function valid(recording){
  return recording?.data instanceof Float32Array && recording.data.length>1 &&
    Number.isFinite(recording.rate)&&recording.rate>0&&recording.data.length<=SECONDS*recording.rate;
}

export async function storeSample(decoded){
  if(!valid(decoded))throw new Error('保存できる音源がありません。');
  const key=globalThis.crypto.randomUUID();
  await transaction(true,key,{data:decoded.data,rate:decoded.rate});
  return key;
}

export async function loadSample(id){
  const value=id&&await transaction(false,id);
  if(!valid(value))throw new Error('この端末に音源がありません。音源をもう一度読み込んでください。');
  return value;
}

// One transaction per import. Only freshly allocated keys may be rolled back.
export async function importSamples(bank){
  const ids=new Map([...bank.keys()].map(k=>[k,crypto.randomUUID()]));
  async function change(remove){
    if(!ids.size)return;
    const db=await openDatabase();
    try{
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('recordings','readwrite'),table=tx.objectStore('recordings');
        tx.oncomplete=resolve;
        tx.onabort=()=>reject(new Error('録音を保存できません。空き容量を確認してください。'));
        try{
          for(const [alias,id] of ids){
            if(remove)table.delete(id);
            else table.add(bank.get(alias),id);
          }
        }catch{tx.abort()}
      });
    }finally{db.close()}
  }
  await change(false);
  return {ids,rollback:()=>change(true)};
}
