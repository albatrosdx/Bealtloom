// Uncompressed ZIP32. Process each generated stem before asking for the
// next one. Preserve the original Blob references in the archive instead
// of flattening the recording set into one giant ArrayBuffer.
const CHUNK=1024*1024, MAX32=0xffffffff, MAX16=0xffff;
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  let value=n;
  for(let k=0;k<8;k++)value=(value>>>1)^((value&1)?0xedb88320:0);
  return value;
});

function checkSize(n){
  if(!Number.isSafeInteger(n)||n<0||n>=MAX32){
    throw new RangeError('ZIPの容量が上限を超えました。パート数か曲の長さを減らしてください。');
  }
}
function entryName(name,seen){
  if(typeof name!=='string'||/^[a-z]:/i.test(name)||/[\\\u0000-\u001f]/.test(name)||
     name.split('/').some(s=>s===''||s==='.'||s==='..')){
    throw new TypeError('ZIPのファイル名が正しくありません。');
  }
  const bytes=encoder.encode(name);
  if(bytes.length>MAX16)throw new RangeError('ZIPのファイル名が長すぎます。');
  const key=name.normalize('NFC');
  if(seen.has(key))throw new Error('ZIP内のファイル名が重複しています。');
  seen.add(key);
  return bytes;
}

async function checksum(blob,update){
  let crc=MAX32;
  for(let start=0;start<blob.size;start+=CHUNK){
    const data=new Uint8Array(await blob.slice(start,start+CHUNK).arrayBuffer());
    for(let i=0;i<data.length;i++)crc=(crc>>>8)^crcTable[(crc^data[i])&255];
    update((start+data.length)/blob.size);
  }
  if(!blob.size)update(1);
  return (crc^MAX32)>>>0;
}

// The central header adds the creating version and the offset of its local
// header. All timestamps use the first representable DOS date for repeatability.
function header(name,crc,size,offset){
  const central=offset!==undefined, length=central?46:30;
  const bytes=new Uint8Array(length+name.length);
  const view=new DataView(bytes.buffer);
  view.setUint32(0,central?0x02014b50:0x04034b50,true);
  if(central){
    view.setUint16(4,20,true);
    view.setUint32(42,offset,true);
  }
  const base=central?6:4;
  view.setUint16(base,20,true);
  view.setUint16(base+2,0x0800,true); // UTF-8
  view.setUint16(base+8,0x21,true);   // 1980-01-01
  view.setUint32(base+10,crc,true);
  view.setUint32(base+14,size,true);
  view.setUint32(base+18,size,true);
  view.setUint16(base+22,name.length,true);
  bytes.set(name,length);
  return bytes;
}

export async function zipFiles(rows,progress=()=>{}){
  if(rows.length>=MAX16)throw new RangeError('ZIPにまとめるファイル数が多すぎます。');
  const parts=[],directory=[],seen=new Set();
  const names=rows.map(({name})=>entryName(name,seen));
  const report=value=>{
    if(progress(value)===false)throw new DOMException('Cancelled','AbortError');
  };
  report(0);
  let offset=0,directorySize=0;
  for(let i=0;i<rows.length;i++){
    const blob=await rows[i].get(),name=names[i];
    if(!(blob instanceof Blob))throw new TypeError('書き出すファイルを作成できませんでした。');
    const size=blob.size;
    checkSize(size);
    const next=offset+30+name.length+size;
    directorySize+=46+name.length;
    checkSize(next+directorySize+22);
    report(i/rows.length);
    const crc=await checksum(blob,x=>report((i+x)/rows.length));
    parts.push(header(name,crc,size),blob);
    directory.push(header(name,crc,size,offset));
    offset=next;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,rows.length,true);
  end.setUint16(10,rows.length,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  if(!rows.length)report(1);
  return new Blob([...parts,...directory,end],{type:'application/zip'});
}
