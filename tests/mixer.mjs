import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arcadeDemo,withLayers,levelsFor,toggleMute} from '../dist/project.js';

test('unmuting a zero-volume fader restores sound in one click',()=>{
  const p=withLayers(arcadeDemo(),3);
  p.volumes[23]=0;
  toggleMute(p,23);
  assert.equal(levelsFor(p)[23],.8);
  toggleMute(p,23);
  assert.equal(levelsFor(p)[23],0);
  assert.equal(p.volumes[23],80);
});

test('muting an audible solo works even when the part was muted before solo',()=>{
  const p=arcadeDemo();
  const mix=levelsFor(p);
  toggleMute(p,0);
  p.solo=0;
  assert.equal(levelsFor(p)[0],mix[0]);
  toggleMute(p,0);
  assert.equal(p.solo,-1);
  assert.deepEqual(levelsFor(p),[0,...mix.slice(1)]);
});

test('unmuting a different part exits solo and preserves other mute settings',()=>{
  const p=arcadeDemo();
  toggleMute(p,2);
  const mix=levelsFor(p);
  p.solo=1;
  assert.equal(levelsFor(p)[0],0);
  toggleMute(p,0);
  assert.deepEqual(levelsFor(p),mix);
});
