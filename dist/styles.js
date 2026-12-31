// Each row defines an instrument family, tonal starting point and character.
export const axes={speed:'疾走感',scale:'壮大さ',hook:'メロディの印象度',bass:'重低音',density:'音の密度',drama:'展開の激しさ',acoustic:'生楽器の比率',boss:'ボス曲らしさ'};
export const moves={tempo:'BPM変化',modulate:'終盤の転調',stop:'一瞬の停止',solo:'楽器ソロ',dialog:'掛け合い',tuplets:'3・5・7連符',finish:'ラス殺し',recall:'主題の再現'};
const personality=values=>Object.fromEntries(Object.keys(axes).map((k,i)=>[k,values[i]]));
const row=(label,base,bpm,key,minor,mood,complexity,values,desc)=>({label,base,bpm,key,minor,mood,complexity,personality:personality(values),desc});
export const styles={
  artcore:row('Artcore','artcore',176,2,true,'wistful',8,[8,8,9,5,7,6,8,5],'ピアノと弦が交差する疾走感'),
  happy:row('Happy Hardcore','happy',180,7,false,'bright',8,[9,6,8,7,8,6,3,4],'弾む裏打ちと明るいフック'),
  hitech:row('Hi-Tech','hitech',196,5,true,'intense',9,[9,6,5,8,8,9,2,8],'切れのある低音と細かい休符'),
  gothic:row('Gothic Hardcore','artcore',196,2,true,'dark',9,[8,10,8,8,9,9,8,10],'パイプオルガンと荘厳な合唱'),
  metal:row('Symphonic Metal','artcore',182,4,true,'intense',9,[9,9,8,7,8,8,9,9],'ギターリフに重なる管弦楽'),
  speedcore:row('Speedcore','hitech',300,1,true,'intense',10,[10,5,5,9,10,9,2,9],'連続キックと超高速の刻み'),
  hybrid:row('Hybrid Hardcore','hitech',214,3,true,'intense',10,[9,8,7,9,9,10,4,10],'急展開とグリッチが交差する複合曲'),
  wa:row('和風ハードコア','artcore',186,9,true,'dream',8,[8,8,9,7,7,7,9,7],'三味線と和太鼓の掛け合い'),
  future:row('Future Bass','happy',148,5,false,'dream',6,[5,7,9,8,5,5,3,3],'うねるコードとボーカルチョップ'),
  dnb:row('Drum & Bass','artcore',174,7,true,'intense',8,[9,5,6,9,7,6,4,5],'跳ねるブレイクビーツと低音'),
  neuro:row('Neurofunk','hitech',176,6,true,'dark',9,[8,5,5,10,8,8,2,8],'変則的に動く硬質なベース'),
  breakcore:row('Breakcore','hitech',224,8,true,'intense',10,[10,6,5,8,10,10,4,9],'細切れのドラムと変拍のアクセント'),
  kawaii:row('Kawaii Future Bass','happy',158,0,false,'bright',7,[7,5,9,6,6,5,2,2],'きらめく高音とキュートな電子音'),
  trancecore:{...row('Trancecore','happy',175,9,true,'wistful',8,[9,9,9,7,7,7,6,5],'重なるスーパーソウと和楽器の高揚感'),
    // Starting patches by part, and moves left off for a steady dance tempo.
    patches:{0:'hypersaw',1:'hypersaw',2:'hyperbass',4:'koto',5:'shakuhachi',6:'hypersaw',12:'hypersaw',22:'hypersaw'},kick:'core',fx:{sidechain:52,reverb:14,delay:9},
    // Mix level in dB outside the refrain, applied after the master leveller.
    contrast:{Intro:-2.5,Verse:-3,Build:-3,Break:-4,Outro:-2.5},steady:['tempo','tuplets']}
};
export const themes={
  boss:['ラスボス曲','gothic',[10,10,9,10,10,10,8,10]],
  secret:['隠し曲','hybrid',[10,9,8,9,10,10,4,9]],
  run:['爽快な高速曲','happy',[10,7,9,7,8,7,3,4]],
  tears:['泣けるピアノ曲','artcore',[5,8,10,4,4,5,10,2]]
};
export function settings(genre,theme){
  const s=styles[genre], p=theme?personality(themes[theme][2]):{...s.personality};
  const ballad=theme==='tears';
  const active=Object.fromEntries(Object.keys(moves).map(k=>[k,
    !s.steady?.includes(k)&&!(['tempo','tuplets','finish','stop'].includes(k)&&(ballad||p.drama<6))]));
  return {genre,pro:true,layers:3,bpm:ballad?144:s.bpm,key:s.key,minor:s.minor,mood:s.mood,complexity:ballad?6:s.complexity,personality:p,moves:active};
}
export const coverFor=genre=>(styles[genre]?.base??genre)+'.webp';
export const stageNames=['ギター','グランドピアノ','クワイア','スーパーソウ','ブラス','チェロ','オルゴール','パイプオルガン','和太鼓','三味線','グリッチ','ティンパニ','ボーカルチョップ','パッド','効果音'];
export const extraIds=['guitar','grand','choir','supersaw','brass','cello','musicbox','organ','taiko','shamisen','glitch','timpani','vocal','pad','fx'];
