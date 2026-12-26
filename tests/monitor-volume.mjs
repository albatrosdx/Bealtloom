import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monitorVolume} from '../dist/monitor-volume.js';

function open(settings){
  return monitorVolume((key,fallback)=>settings[key]??fallback,(key,v)=>settings[key]=v);
}

test('monitor stays muted on reload and unmutes at the previous level',()=>{
  const settings={};
  const monitor=open(settings);
  monitor.set(25);
  monitor.toggle();
  assert.equal(settings.volume,0);
  const restored=open(settings);
  assert.equal(restored.value,0);
  restored.toggle();
  assert.equal(restored.value,25);
  assert.equal(settings.volume,25);
});

test('sliding to zero remembers the latest nonzero level even after reload',()=>{
  const settings={volume:35,lastVolume:70};
  const monitor=open(settings);
  monitor.set(0);
  const restored=open(settings);
  restored.toggle();
  assert.equal(restored.value,35);
});

test('legacy muted sessions and invalid previous levels use the original default',()=>{
  for(const lastVolume of [undefined,0,-1,101,'90']){
    const monitor=open({volume:0,lastVolume});
    monitor.toggle();
    assert.equal(monitor.value,80);
  }
});
