const shapes={
  violin:'M8 6C6 5 6 2 12 2s6 3 4 4c-2 2-2 4 1 6s2 9-5 9-8-7-5-9 3-4 1-6ZM12 1v21M9 15h6M21 3l-2 15',
  synth:'M2 12h2l2-7 3 14 3-16 3 18 3-15 2 6h2',
  strings:'M5 4v16M10 2v20M15 5v14M20 4v16M3 15l19-7',
  percussion:'M3 8l8 13m10-13-8 13M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',

  game:'M7 6h10c3 0 4 4 5 11 .5 3.5-3 4-5 1l-2-2H9l-2 2c-2 3-5.5 2.5-5-1C3 10 4 6 7 6ZM6 11h4m-2-2v4m7-1h.1m2.3-2.2h.1',
  wave:'M2 10v4m4-9v14m4-12v10m4-15v20m4-16v12m4-9v6',
  books:'M3 4v16m4-16v16m4-16v16m4-15 5 14',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8c-.8.3-1 .9-1 2M12 17h.01',
  bookmark:'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z',
  export:'M12 3v12m-5-5 5 5 5-5M3 15v4c0 1 .8 2 2 2h14a2 2 0 0 0 2-2v-4',
  settings:'M3 6h3m4 0h11M3 12h10m4 0h4M3 18h5m4 0h9M10 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-5 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  dice:'M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3ZM7.5 7.5h.15M16.5 7.5h.15M12 12h.15M7.5 16.5h.15m8.85 0h.15',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',
  down:'m6 9 6 6 6-6',
  sparkles:'M10 5c1 6 2 7.5 8 8.5-6 1-7 2.5-8 8.5-1-6-2-7.5-8-8.5 6-1 7-2.5 8-8.5ZM18.5 1v7M15 4.5h7M20 17v4m-2-2h4',
  pen:'M15.4 4.7 19.3 8.6M4 20l4.4-1L20 7.4a2.8 2.8 0 0 0-4-4L4.6 15 4 20Z',
  repeat:'m16 2 4 4-4 4M4 11V9a3 3 0 0 1 3-3h13M8 22l-4-4 4-4m12-1v2a3 3 0 0 1-3 3H4',
  speaker:'M11 4 5.5 9H2v6h3.5l5.5 5ZM15 8a6 6 0 0 1 0 8m3.1-11a10 10 0 0 1 0 14',
  mute:'M11 4 5.5 9H2v6h3.5l5.5 5Zm5 5 6 6m0-6-6 6',
  layers:'m12 3 10 5-10 5L2 8Zm10 9-10 5-10-5m20 4-10 5-10-5',
  undo:'m8 5-5 5 5 5M4 10h10c4 0 6 2 6 6v3',
  redo:'m16 5 5 5-5 5m4-5H10c-4 0-6 2-6 6v3',
  mix:'M5 3v3m0 5v10M12 3v10m0 5v3m7-18v5m0 5v8M3 7h4v4H3zm7 7h4v4h-4zm7-5h4v4h-4Z',
  lock:'M5 10h14v11H5Zm3 0V7a4 4 0 0 1 8 0v3m-4 4v3',
  brass:'M2 10h8l9-5v14l-9-5H2m4-4V7m3 3V7m3 0V5m-7 9v2q0 5 6 3l2-3',
  choir:'M8 9a4 4 0 1 0 8 0 4 4 0 1 0-8 0M3 21q1-6 9-6t9 6M3 6q-3 4 1 6m17-6q3 4-1 6',
  organ:'M3 20h18V9h-4V5h-3V2h-4v3H7v4H3Zm4-11v8m3-12v12m4-12v12m3-8v8',
  cross:'M5 5l14 14m0-14L5 19',
  reroll:'M20 10a8.5 8.5 0 0 0-14.8-4L3 9m0-5v5h5m-4 5a8.5 8.5 0 0 0 14.8 4l2.2-3m0 5v-5h-5',
  melody:'M9 17V6l11-3v12M9 10l11-3M9 17a3.5 2.8-20 1 1-7 2 3.5 2.8-20 1 1 7-2Zm11-2a3.5 2.8-20 1 1-7 2 3.5 2.8-20 1 1 7-2Z',
  chords:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 4v9m0 0v7m5-7v7m5-16v9m0 0v7M6 4v9h2V4m8 0v9h2V4',
  bass:'m14 8 5-5 2 2-5 5 1 2c1 2-1 3-2 3-2 0-2 2-3 4-4 6-13-3-7-7 2-1 4-1 4-3 0-1 1-3 3-2Zm-2 4 2-2m-7 4 3 3M18 4l-1-1m3 3 1 1',
  drums:'M3 10c-1-5 19-5 18 0v7c0 5-18 5-18 0Zm0 0c0 5 18 5 18 0M4 3l7 7M19 2l-5 8M6 19l3-6 3 7 3-7 3 6',
  arp:'M2 16h5v4H2zm5-7h5v4H7zm5-6h5v4h-5zm5 7h5v4h-5Z',
  trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  check:'m4 12 5 5L20 6', file:'M14 2H5v20h14V7Zm0 0v6h5M9 12h6m-6 4h6'
};
const filled={play:'M7 4.7q0-2 1.8-1L21 11q1.6 1 0 2L8.8 20.3Q7 21.3 7 19.3Z',prev:'M5 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM20 5.1v13.8q0 2-1.5 1L8 13q-1.5-1 0-2l10.5-6.9q1.5-1 1.5 1Z',pause:'M5 4h5v16H5zm9 0h5v16h-5z'};
export function ico(name){
  name=({guitar:'bass',grand:'chords',supersaw:'synth',cello:'violin',musicbox:'sparkles',taiko:'drums',shamisen:'bass',glitch:'wave',timpani:'drums',vocal:'choir',pad:'strings',fx:'sparkles'})[name]||name;
  return '<svg aria-hidden="true" viewBox="0 0 24 24" class="ico" stroke-linecap="round" stroke-linejoin="round" '+(filled[name]?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="1.8"')+'><path d="'+(filled[name]||shapes[name])+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=ico(el.dataset.icon));
