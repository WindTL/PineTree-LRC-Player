'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8'),src=fs.readFileSync('themes/royal-forest/climate.js','utf8'),css=fs.readFileSync('themes/royal-forest/theme.css','utf8'),html=fs.readFileSync('index.html','utf8');
const ctx=vm.createContext({});
for(const name of ['ptStoryScene','ptClimateWeather','ptClimateDayKey','ptClimateLight']){const a=app.indexOf('function '+name+'('),b=app.indexOf('\nfunction ',a+1);assert(a>=0&&b>a);vm.runInContext(app.slice(a,b),ctx);}
vm.runInContext(src,ctx);const run=x=>vm.runInContext(x,ctx);
assert.equal(run('ptRoyalSettings(null).transition'),20);
assert.equal(run('ptRoyalSettings(null).sound'),true);
assert.equal(run('ptRoyalSettings({motion:999,transition:3}).motion'),100);
assert.equal(run('ptRoyalSettings({transition:3}).transition'),20);
assert.equal(run('ptRoyalSettings({city:{name:"x",lat:100,lon:0}}).city.name'),'Toronto, Canada');
assert.equal(run('[1,4,7,10].map(m=>ptRoyalSeason(m,43)).join(",")'),'winter,spring,summer,autumn');
assert.equal(run('ptRoyalSeason(1,-35)'),'summer');
assert.equal(run('ptRoyalWeather(95)'),'storm');assert.equal(run('ptRoyalWeather(71)'),'snow');
assert.equal(run('ptRoyalPick(ptRoyalSettings({mode:"manual"}),null,0,12,7).weather'),'snow');
assert.equal(run('ptRoyalPick(ptRoyalSettings(null),null,Date.UTC(2026,11,11,17)/1000,12,12).time'),'day');
assert.equal(run('ptRoyalPick(ptRoyalSettings(null),{at:1,kind:"snow"},100000,12,7).weather'),'clear');
assert.equal(run('ptRoyalPick(ptRoyalSettings(null),{at:100000,kind:"snow",zone:"America/Toronto",days:[]},100001,12,7).weather'),'snow');
assert.equal(run('ptRoyalSound({weather:"storm",time:"day"})'),'rain');
assert.equal(run('ptRoyalSound({weather:"clear",time:"day"})'),'stream');
for(const hidden of [false,true])assert.equal(run('ptRoyalMotion(ptRoyalSettings(null),'+hidden+',false,true)'),!hidden);
assert.equal(run('ptRoyalMotion(ptRoyalSettings(null),false,true,true)'),false);
const scenes=new Set();for(const t of ['dawn','day','dusk','night'])for(const w of ['clear','cloud','mist','rain','snow','storm'])for(const s of ['spring','summer','autumn','winter']){const x=run('ptRoyalScene('+JSON.stringify(t)+','+JSON.stringify(w)+','+JSON.stringify(s)+')');assert.match(x,/^<svg /);assert.match(x,/<\/svg>$/);assert(!x.includes('undefined'));scenes.add(x);}
assert(scenes.size>=70,'distinct scenes; snow intentionally shares winter artwork');
assert.match(html,/data-ui-theme="royal-forest"/);assert.match(html,/data-ui-theme="forest-reading"/);assert.match(css,/pointer-events:none/);assert.match(src,/pinetree-royal-forest-v1/);assert.doesNotMatch(src,/\bindexedDB\b|\bloadTrack\(|\bMediaSession\b|\bptHHardStop\(/);
console.log('PASS Royal Forest: defaults, validation, daylight, seasons, weather, fallback, 96 scene combinations, sound, motion guards, isolation');
