"""Offline A/B render with libfluidsynth 2.x. Supply a trusted local GM SoundFont."""
import argparse
import array
import ctypes as c
from ctypes.util import find_library
import json
import math
import os
from pathlib import Path
import sys
import wave


def render(midi, font, rate, frames):
    lib = find_library('fluidsynth')
    if not lib:
        raise RuntimeError('libfluidsynth required')
    fs = c.CDLL(lib)
    ptr, integer, string = c.c_void_p, c.c_int, c.c_char_p
    def call(name, result, types, *args):
        fn = getattr(fs, name)
        fn.restype, fn.argtypes = result, types
        value = fn(*args)
        if (result == ptr and not value) or (result == integer and value < 0):
            raise RuntimeError(name)
        return value

    settings = call('new_fluid_settings', ptr, [])
    synth = player = None
    try:
        call('fluid_settings_setnum', integer, [ptr,string,c.c_double], settings,b'synth.sample-rate',rate)
        call('fluid_settings_setstr', integer, [ptr,string,string], settings,b'player.timing-source',b'sample')
        synth = call('new_fluid_synth', ptr, [ptr], settings)
        call('fluid_synth_sfload', integer, [ptr,string,integer], synth,os.fsencode(font),1)
        player = call('new_fluid_player', ptr, [ptr], synth)
        call('fluid_player_add', integer, [ptr,string], player,os.fsencode(midi))
        call('fluid_player_play', integer, [ptr], player)
        left, right = (c.c_float*frames)(), (c.c_float*frames)()
        call('fluid_synth_write_float', integer, [ptr,integer,ptr,integer,integer,ptr,integer,integer],
             synth,frames,left,0,1,right,0,1)
        return array.array('f', ((a+b)/2 for a,b in zip(left,right)))
    finally:
        if player:
            call('delete_fluid_player', None, [ptr], player)
        if synth:
            call('delete_fluid_synth', None, [ptr], synth)
        call('delete_fluid_settings', None, [ptr], settings)


def level(samples, rate):
    if not all(map(math.isfinite,samples)):
        raise ValueError('nonfinite signal')
    peak = max(map(abs,samples))
    rms = math.sqrt(sum(x*x for x in samples)/len(samples))
    if rms < 1e-6:
        raise ValueError('silent signal')
    # One constant gain per clip. No dynamic compression or stereo effects.
    gain = min(.085/rms,.89/peak)
    pcm = array.array('h',(round(32767*x*gain*min(1,(len(samples)-1-i)/(.08*rate)))
                           for i,x in enumerate(samples)))
    return pcm,dict(rawPeak=round(peak,4),crestDb=round(20*math.log10(peak/rms),2),
                    rmsDb=round(20*math.log10(rms*gain),2))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('soundfont',type=Path)
    args=parser.parse_args()
    if sys.byteorder!='little':
        raise RuntimeError('little endian host required')
    path=args.directory
    meta=json.loads((path/'source.json').read_text())
    rate,frames=meta['rate'],meta['frames']
    if rate!=44100 or not 0<frames<=rate*60:
        raise ValueError('unexpected render dimensions')
    stats={}
    with wave.open(str(path/'comparison.wav'),'wb') as audio:
        audio.setparams((1,2,rate,0,'NONE','NONE'))
        for name in ('mix','strings'):
            native=array.array('f',(path/(name+'.f32')).read_bytes())
            if len(native)!=frames:
                raise ValueError('unexpected PCM length')
            gm=render(path/(name+'.mid'),args.soundfont,rate,frames)
            for engine,samples in [('native',native),('gm',gm)]:
                pcm,info=level(samples,rate)
                stats[name+'-'+engine]=info
                audio.writeframes(pcm.tobytes())
                audio.writeframes(bytes(2*round(.6*rate)))
    print(json.dumps(dict(source=meta,soundfont=args.soundfont.name,levels=stats),indent=2))


if __name__=='__main__':
    main()
