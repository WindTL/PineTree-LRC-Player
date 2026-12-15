const A=require('node:assert/strict'),C=require('../themes/royal-forest/immersion-core.js');let n=0;function test(name,f){f();n++;console.log('PASS '+name)}
const rect={left:0,top:0,width:100,height:100};
test('invalid position rejected',()=>{for(const v of [NaN,Infinity,undefined])A.equal(C.crop({...rect,left:v},rect,100,100),null)});
test('persisted opacity rounded to slider step',()=>A.equal(C.settings({opacity:70.4}).opacity,70));
test('all six preset signatures survive JSON serialization',()=>{for(const [id,p] of Object.entries(C.presets)){const s=C.settings(JSON.parse(JSON.stringify({...p.visual,preset:id})));A(C.matchesPreset(s,p.display,{...p.living,previewDraft:true},p.landscape));}});
test('partial stored preset mismatch rejected without changing actual settings',()=>{const p=C.presets.night,s={...p.visual,preset:'night'};A(!C.matchesPreset(s,{...p.display,quality:'optimized'},p.living,false));A(!C.matchesPreset(s,p.display,{...p.living,motion:30},false));A(!C.matchesPreset({...s,opacity:25},p.display,p.living,false));});
test('landscape is transient and cannot claim active after restoration',()=>{const p=C.presets.landscape,s={...p.visual,preset:'landscape'};A(!C.matchesPreset(s,p.display,p.living,false));A(C.matchesPreset(s,p.display,p.living,true));});
test('smart contrast worst-case across all five mode floors',()=>{for(const light of Object.keys(C.modes))for(const l of [null,0,.25,.5,1]){const a=C.opacity({smart:true,light,opacity:20},l);const bg=C.luminance(...[7,17,13].map(v=>v*a+255*(1-a)));for(const rgb of [[244,245,236],[255,241,198]])A((C.luminance(...rgb)+.05)/(bg+.05)>4.5);}});
console.log('TOTAL '+n+' R5.1 core tests');
