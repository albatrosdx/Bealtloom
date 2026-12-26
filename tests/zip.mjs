import {test} from 'node:test';
import assert from 'node:assert/strict';
import {zipFiles} from '../dist/zip.js';

const decoder=new TextDecoder();
const file=(name,data='')=>({name,get:async()=>new Blob([data])});

test('ZIP32 records have matching central and local offsets, sizes, UTF-8 names and CRCs',async()=>{
  const rows=[file('書き出し/三味線.wav','123456789'),file('empty'),file('🎹.json','{}')];
  const archive=await zipFiles(rows);
  assert.equal(archive.type,'application/zip');
  const buffer=await archive.arrayBuffer(),view=new DataView(buffer);
  const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
  const read=(start,length)=>decoder.decode(new Uint8Array(buffer,start,length));
  const end=archive.size-22;
  assert.equal(u32(end),0x06054b50);
  assert.equal(u16(end+8),rows.length);
  assert.equal(u16(end+10),rows.length);
  let directory=u32(end+16), local=0;
  assert.equal(directory+u32(end+12),end);
  for(const [index,row] of rows.entries()){
    const blob=await row.get();
    assert.equal(u32(local),0x04034b50);
    assert.equal(u32(directory),0x02014b50);
    assert.equal(u32(directory+42),local);
    assert.equal(u16(local+6),0x800);
    assert.equal(u16(local+8),0);
    assert.equal(u32(local+14),[0xcbf43926,0,0xa3a6bf43][index]);
    const n=u16(local+26);
    assert.equal(read(local+30,n),row.name);
    assert.equal(read(directory+46,n),row.name);
    assert.equal(u32(local+18),blob.size);
    assert.equal(u32(local+22),blob.size);
    assert.deepEqual(buffer.slice(local+4,local+30),buffer.slice(directory+6,directory+32));
    assert.equal(read(local+30+n,blob.size),await blob.text());
    directory+=46+n;
    local+=30+n+blob.size;
  }
  assert.equal(local,u32(end+16));
  assert.equal(directory,end);
  assert.equal((await zipFiles([])).size,22);
});

test('24 parts are produced sequentially with monotonic progress and no whole-blob reads',async()=>{
  const progress=[],rendered=[];
  class ChunkOnly extends Blob{
    arrayBuffer(){throw new Error('whole file read')}
    slice(a,b){assert.ok(b-a<=1024*1024);return super.slice(a,b)}
  }
  const rows=Array.from({length:24},(_,i)=>({name:i+'.wav',async get(){
    assert.equal(rendered.length,i);
    assert.equal(progress.at(-1),i/24);
    await Promise.resolve();
    rendered.push(i);
    return new ChunkOnly([new Uint8Array(i===0?2**21+1:47)]);
  }}));
  await zipFiles(rows,x=>progress.push(x));
  assert.equal(rendered.length,24);
  assert.equal(progress.at(0),0);
  assert.equal(progress.at(-1),1);
  assert.ok(progress.some(value=>value>0&&value<1/24));
  assert.deepEqual(progress,progress.slice().sort((a,b)=>a-b));
});

test('cancellation, invalid paths, duplicates, ZIP32 overflow and producer errors abort output',async()=>{
  let extra=false;
  const rows=[file('aaa.wav',new Uint8Array(2**21)),{name:'bb.wav',get(){extra=true;return new Blob()}}];
  await assert.rejects(zipFiles(rows,n=>n<.2),{name:'AbortError'});
  assert.equal(extra,false);
  for(const name of ['','x/../file','/a.wav','x\\file','C:/a','a//a','a\0b','音'.repeat(24000)]){
    await assert.rejects(zipFiles([file(name)]),/ファイル名/);
  }
  await assert.rejects(zipFiles([file('あ'),file('あ')]),/重複/);
  await assert.rejects(zipFiles(Array(65535)),/ファイル数/);
  class Huge extends Blob { get size(){return 0xfffffffe} }
  await assert.rejects(zipFiles([{name:'too-big.wav',get:()=>new Huge()}]),/容量/);
  await assert.rejects(zipFiles([{name:'error',get(){throw new Error('render failed')}}]),/render failed/);
});
