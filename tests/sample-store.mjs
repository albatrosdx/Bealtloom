import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeSample,storeSample,loadSample} from '../dist/sample-store.js';

const file={size:4096,arrayBuffer:async()=>new ArrayBuffer(4096)};
function stub(t,key,value){
  const before=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  t.after(()=>{
    if(before)Object.defineProperty(globalThis,key,before);
    else delete globalThis[key];
  });
}
function decoded(channels){
  return {
    numberOfChannels:channels.length,sampleRate:44100,
    length:channels[0].length,getChannelData:k=>channels[k]
  };
}
test('decoder handles leading and trailing silence, normalization and stereo cancellation',async t=>{
  const a=new Float32Array(10000);
  for(let i=1000;i<2000;i++)a[i]=.21*Math.sin(i*.33);
  const b=a.map(x=>-x);
  let raw;
  stub(t,'OfflineAudioContext',class{
    async decodeAudioData(){return raw}
  });
  raw=decoded([a]);
  const base=await decodeSample(file);
  assert.equal(base.rate,44100);
  assert.ok(base.data.length>=1000&&base.data.length<1630);
  assert.ok(Math.abs(Math.max(...base.data.map(Math.abs))-.95)<.0001);
  for(const channels of [[a,b],[a,a]]){
    raw=decoded(channels);
    assert.deepEqual(await decodeSample(file),base);
  }
  for(const data of [new Float32Array(4),new Float32Array([0,NaN,.8])]){
    raw=decoded([data]);
    await assert.rejects(decodeSample(file),/音/);
  }
});
test('rejects invalid recordings and protects the upload-size and duration limits',async t=>{
  let count=0;
  stub(t,'OfflineAudioContext',class{
    async decodeAudioData(){count++;return decoded([new Float32Array(44100*12+1)])}
  });
  await assert.rejects(decodeSample(null),/音声/);
  await assert.rejects(decodeSample({size:17*1024*1024}),/16 MB/);
  assert.equal(count,0);
  await assert.rejects(decodeSample(file),/12秒/);
  await assert.rejects(decodeSample({size:1}),/形式/);
  await assert.rejects(storeSample({}),/音源/);
  await assert.rejects(loadSample(null),/音源/);
});
test('storage returns a reusable identifier only after the transaction commits',async t=>{
  const rows=new Map(),data=Float32Array.of(.1,.2,.8,.3);
  let closed=0,abort=false;
  const db={
    close(){closed++},
    transaction(){
      const tx={
        objectStore(){
          return {
            add(row,key){
              queueMicrotask(()=>{
                if(abort){tx.error=new DOMException('full','QuotaExceededError');tx.onabort()}
                else {rows.set(key,structuredClone(row));tx.oncomplete()}
              });
              return {result:key};
            },
            get(key){
              queueMicrotask(()=>tx.oncomplete());
              return {result:structuredClone(rows.get(key))};
            }
          };
        }
      };
      return tx;
    }
  };
  stub(t,'indexedDB',{open(){
    const req={result:db};
    queueMicrotask(()=>req.onsuccess());
    return req;
  }});
  const recording={data,rate:44100};
  const key=await storeSample(recording);
  assert.ok(key&&rows.has(key));
  assert.deepEqual(await loadSample(key),recording);
  await assert.rejects(loadSample('missing'),/端末/);
  abort=true;
  await assert.rejects(storeSample(recording),/容量/);
  assert.equal(closed,4);
  assert.equal(rows.size,1);
});
