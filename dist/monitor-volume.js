// Keep the existing numeric volume setting compatible with older sessions.
export function monitorVolume(read,write){
  const valid=v=>Number.isInteger(v)&&v>=0&&v<=100;
  const saved=read('volume',80);
  let current=valid(saved)?saved:80;
  const previous=read('lastVolume',80);
  let last=current||(valid(previous)&&previous)||80;
  return {
    get value(){return current},
    set(value){
      if(!valid(value)||value===current)return;
      if(value)last=value;
      else write('lastVolume',last);
      current=value;
      write('volume',value);
    },
    toggle(){this.set(current?0:last)}
  };
}
