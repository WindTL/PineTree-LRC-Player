// Node-only regression checks for the Living Story preview. No dependencies.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const root = path.join(__dirname,'..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const source = read('app.js');
for (const p of ['app.js','silent-hold.js','sw.js']) execFileSync(process.execPath,['--check',path.join(root,p)],{stdio:'inherit'});
const manifest = JSON.parse(read('version.json'));
let hashes=0;
for (const [p,expected] of Object.entries(manifest.files)) {
  assert.ok(!path.isAbsolute(p)&&!p.split('/').includes('..'),p);
  const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
  assert.equal(actual,expected,'Resource integrity: '+p);
  hashes++;
}
const sandbox = vm.createContext({});
const names=['ptSearchNormalize','ptSearchMatches','ptStoryMetrics','ptStoryMilestone','ptStoryScene','ptStorySeekTime','ptWorldZone','ptWorldAllowed','ptWorldWeather','ptWorldNext','ptWorldSpriteSize','ptWorldSpriteX','ptWorldArtwork','ptWorldSpriteMarkup'];
for(const name of names) {
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  const rest=source.slice(start);
  const next=rest.indexOf('\nfunction ',1);
  assert.ok(next>0,name+' boundary');
  vm.runInContext(rest.slice(0,next),sandbox);
}
const run=expression=>vm.runInContext(expression,sandbox);
assert.equal(run("ptSearchMatches([{text:'ＡＢＣ   123'},{text:'月下松林'},{text:'月下松林'}],'abc 123').join(',')"),'0');
assert.equal(run("ptSearchMatches([{text:'月下松林'},{text:'日出'}],'月下').join(',')"),'0');
assert.equal(run("ptSearchMatches([{text:'abc'}],'').length"),0);
assert.equal(run("ptSearchMatches([{text:'abc'}],'xyz').length"),0);
assert.equal(run("ptSearchMatches([{text:'abc'}],'ABC').join(',')"),'0');
assert.equal(run("ptStoryMetrics([],new Map()).percent"),0);
assert.equal(run("ptStoryMetrics([{id:'a'},{id:'b'},{id:'c'}],new Map([['a',{ended:true}],['b',{position:10}]] )).percent"),33);
assert.equal(run("ptStoryMetrics([{id:'a'},{id:'b'}],new Map([['a',{updatedAt:1}],['b',{updatedAt:2}]] )).latest.id"),'b');
assert.equal(run("ptStoryMilestone(24)+'/'+ptStoryMilestone(25)"),'晨露小徑/松林深處');
assert.equal(run("[4,5,8,17,21].map(ptStoryScene).join(',')"),'night,dawn,day,dusk,night');
assert.equal(run("ptStorySeekTime(1,-3,20)"),0);
assert.equal(run("ptStorySeekTime(20,3,20)"),19.75);
assert.equal(run("ptStorySeekTime(1,0,NaN)"),null);
assert.match(source,/if\(ptHSnapshot\|\|state\.importJob/);
assert.match(source,/await loadTrack\(track,\{autoplay:false\}\)/);
console.log('PASS: 13 logic checks, 2 guard checks, 3 syntax checks, '+hashes+' resource hashes.');

assert.equal(run("[0,4,5,24,25,99,100,299,300,999,1000].map(ptWorldZone).join(',')"),'0,0,1,1,2,2,3,3,4,4,5');
assert.equal(run("ptWorldZone(-1)+ptWorldZone(NaN)"),0);
assert.equal(run("ptWorldAllowed({enabled:true,visible:true,motion:true,supported:true,active:true})"),true);
for(const key of ['enabled','visible','motion','supported','active'])assert.equal(run("ptWorldAllowed({...{enabled:true,visible:true,motion:true,supported:true,active:true},"+key+":false})"),false,key);
for(const key of ['eco','reduced'])assert.equal(run("ptWorldAllowed({...{enabled:true,visible:true,motion:true,supported:true,active:true},"+key+":true})"),false,key);
assert.equal(run("ptWorldWeather('christmas-season','auto',0,12)"),'snow');
assert.equal(run("ptWorldWeather('capybara-onsen','auto',0,12)"),'mist');
assert.equal(run("ptWorldWeather('forest-reading','clear',4,22)"),'clear');
assert.equal(run("ptWorldNext('forest-reading',120,.2,'feed').x"),320);
assert.equal(run("ptWorldNext('forest-reading',120,.4,null,441).x"),441);
assert.equal(run("ptWorldNext('forest-reading',120,.6).x"),120);
assert.equal(run("ptWorldNext('christmas-season',580,.2).x"),105);
assert.equal(run("ptWorldNext('christmas-season',105,.2,'feed').x"),320);
assert.equal(run("ptWorldNext('capybara-onsen',300,.3,'feed').kind"),'yuzu');
const world=source.slice(source.indexOf('/* Living World v4.7.0.'));
assert.match(world,/function ptWorldInstall\(\)/);
assert.match(world,/pointer-events:none/);
assert.match(world,/visibilitychange',sync/);
assert.match(world,/clearTimeout\(timer\)/);
assert.match(world,/ptStoryMetrics\(b\?sortedBookTracks\(b\):\[\],state\.progresses\)/);
assert.doesNotMatch(world,/\baudio\.|\bindexedDB\b|\bMediaSession\b|\bloadTrack\(/);
console.log('PASS Living World: milestone boundaries, motion gates, weather, target selection, local-only visual isolation.');

assert.equal(run("ptWorldSpriteSize('forest-reading')"),2.25);
assert.equal(run("ptWorldSpriteSize('capybara-onsen')"),2.05);
assert.equal(run("ptWorldSpriteSize('christmas-season')"),1.55);
assert.equal(run("ptWorldSpriteX('forest-reading',0)"),115);
assert.equal(run("ptWorldSpriteX('forest-reading',640)"),525);
assert.equal(run("ptWorldSpriteX('christmas-season',0)"),175);
assert.equal(run("ptWorldSpriteX('christmas-season',640)"),465);
assert.match(world,/normalSlot=\$\('lyricsWindow'\),immSlot=\$\('imLyrics'\)/);
assert.match(world,/z-index:2!important;flex:0 0 auto!important/);
assert.match(world,/state\.lyricsMax\|\|state\.focusMode/);
assert.match(world,/hide\.addEventListener\('click',\(\)=>setAmbient\(false\)\)/);
assert.doesNotMatch(world,/max-height:38%|min\(54vw,420px\)/);
console.log('PASS Living World 4.7.1: enlarged sprites, bounds, in-flow stage, hide and focus guards');

assert.match(world,/function setAmbient\(value\)\{settings\.ambient=!!value;save\(\);sync\(\);\}/);
assert.match(world,/inner\.append\(head,ambientLabel,controls,climateStatus,bookInfo,stage/);
assert.match(world,/\.pt-world-controls\{display:flex!important/);
assert.match(world,/\.pt-world-dialog \.dialog-inner\{display:flex!important/);
assert.match(world,/ambientToggle\.addEventListener\('click',\(\)=>setAmbient\(!settings\.ambient\)\)/);
console.log('PASS Living World v4.7.2: reversible collapse, visible settings and safe layout');

assert.match(world,/slot\.before\(ambient\)/);
assert.match(world,/normalQuick=\$\('ptUiRegion-context'\)\|\|document\.querySelector\('\.app-shell \.listen-extras'\)/);
assert.match(world,/immQuick=\$\('ptImQuickActions'\)/);
assert.match(world,/addQuickToggle\(normalQuick,'ptWorldQuickNormal'/);
assert.match(world,/addQuickToggle\(immQuick,'ptWorldQuickImmersive'/);
assert.match(world,/control\.addEventListener\('click',\(\)=>setAmbient\(!settings\.ambient\)\)/);
assert.match(world,/control\.textContent=settings\.ambient\?'🌲 收合景觀':'🌲 展開景觀'/);
assert.doesNotMatch(world,/restoreStrip|restoreButton|pt-world-restore/);
console.log('PASS Living World v4.7.3: both quick settings toggles; no standalone restore strip');

for(const theme of ['forest-reading','christmas-season','capybara-onsen']){
 const cfg=run("ptWorldArtwork("+JSON.stringify(theme)+",0)");
 assert.ok(manifest.files[cfg.background],cfg.background);
 assert.ok(manifest.files[cfg.sheet],cfg.sheet);
 if(cfg.gift)assert.ok(manifest.files[cfg.gift],cfg.gift);
 assert.ok(cfg.width/2<= (theme==='christmas-season'?175:115),'safe visual bounds');
 assert.ok(cfg.y-cfg.width*cfg.frameH/cfg.frameW>=86,'within cropped stage');
 const sprite=run("ptWorldSpriteMarkup(ptWorldArtwork("+JSON.stringify(theme)+",0))");
 assert.ok(sprite.includes('href="./'+cfg.sheet+'"'));
 assert.ok(sprite.includes('width="'+(cfg.width*cfg.frames)+'"'));
 assert.ok(sprite.includes('<clipPath id="ptw-preview-frame" clipPathUnits="userSpaceOnUse">'));
 assert.ok(sprite.includes('<rect x="'+(-cfg.width/2)+'" y="'+(-cfg.width*cfg.frameH/cfg.frameW)+'" width="'+cfg.width+'"'));
 assert.ok(sprite.includes('clip-path="url(#ptw-preview-frame)"'));
 assert.ok(!sprite.includes('<svg'),'avoid nested SVG overflow bug');
 assert.ok(sprite.includes('class="ptw-sprite-viewport"'));
 assert.ok(!sprite.includes('filter='),'clip must not have a filter');
 assert.ok(sprite.includes('class="ptw-sheet ptw-sheet-'+cfg.frames+'"'));
}
assert.equal(run("ptWorldArtwork('forest-reading',0).frames"),4);
assert.equal(run("ptWorldArtwork('capybara-onsen',0).frames"),9);
assert.equal(run("ptWorldArtwork('christmas-season',0).frames"),4);
for(const zone of [0,4,5])assert.ok(manifest.files[run("ptWorldArtwork('forest-reading',"+zone+").background")]);
assert.match(world,/steps\(4,end\) infinite/);
assert.match(world,/steps\(9,end\) infinite/);
assert.match(world,/class="ptw-backdrop" href="\.\//);
assert.match(world,/pt-world-stage>\.pt-world-art/);
assert.match(world,/pt-world-art\[data-moving="off"\] \*\{animation:none!important;transition:none!important\}/);
assert.doesNotMatch(world,/const squirrel='<g class="ptw-animal-face"|const capy='<g class="ptw-animal-face"|const sleigh='<g class="ptw-animal-face"/);
console.log('PASS Fairy World v4.8: existing artwork integrity, frame clipping, sprite bounds, animated sheets and motion guards');

assert.match(world,/ptWorldSpriteMarkup\(art,id\)/);
assert.match(world,/\.pt-world-ambient-art\{background-size:cover/);
assert.match(world,/\.pt-world-ambient-art \.ptw-scenery\{display:none!important\}/);
assert.match(world,/host\.style\.backgroundImage=/);
assert.notEqual(run("ptWorldSpriteMarkup(ptWorldArtwork('forest-reading',0),'ptw-mini')"),run("ptWorldSpriteMarkup(ptWorldArtwork('forest-reading',0),'ptw-wide')"));
console.log('PASS Fairy World 4.8.1: explicit frame clip, unique IDs, full-bleed ambient background.');

const naturalStart=source.indexOf('function ptSquirrelPlan('),naturalEnd=source.indexOf('let ptSquirrelFramesPromise',naturalStart);
vm.runInContext(source.slice(naturalStart,naturalEnd),sandbox);
const counts=run("Array.from({length:1000},(_,i)=>ptSquirrelPlan(320,(i+.5)/1000,.7,.9).kind).reduce((a,k)=>(a[k]=(a[k]||0)+1,a),{})");
assert.equal(JSON.stringify(counts),JSON.stringify({rest:400,walk:300,forage:150,observe:100,hop:50}));
for(const x of [115,116,270,524,525])for(const r of [.5,.75])for(const dir of [0,.99]){
 const p=run("ptSquirrelPlan("+[x,r,dir,.99].join(',')+")");
 assert(p.target>=115&&p.target<=525);assert(Math.abs(p.target-x)>=24&&Math.abs(p.target-x)<=96);
}
assert.equal(run("ptSquirrelPlan(115,.3,.8,.5,true).target"),320);
assert.equal(run("ptSquirrelSample(115,525,100,100).x"),525);
assert.equal(run("ptSquirrelSample(270,270,500,1000,true).y"),-7);
assert.match(world,/theme==='forest-reading'\?'':'<g class="ptw-animal"/);
assert.match(world,/requestAnimationFrame\(step\)/);
assert.match(world,/cancelAnimationFrame\(raf\)/);
assert.match(world,/im\.decode\(\)/);
assert.match(world,/squirrels\.get\(ambientArt\)\?\.setActive\(false\)/);
assert.doesNotMatch(world,/squirrelArrivals|data-crossing="on"/);
console.log('PASS Natural Squirrel 4.8.4: probability distribution, movement bounds, feed, hop, independent HTML layer and motion lifecycle.');

/* Forest Climate: WMO code mapping, season-aware solar boundaries and safe offline fallback. */
{
 const start=source.indexOf('function ptClimateWeather('),end=source.indexOf('function ptWorldZone(',start);
 vm.runInContext(source.slice(start,end),sandbox);
 const rise=Date.parse('2026-12-09T07:40:00-05:00')/1000,set=Date.parse('2026-12-09T16:42:00-05:00')/1000;
 for(const [time,want] of [[rise-3000,'night'],[rise,'dawn'],[rise+3600,'day'],[set-1800,'dusk'],[set+3000,'night']])assert.equal(run("ptClimateLight("+time+",[{rise:"+rise+",set:"+set+"}],'America/Toronto',12)"),want);
 for(const [code,want] of [[0,'clear'],[3,'cloud'],[45,'mist'],[61,'rain'],[73,'snow'],[95,'rain'],[100,null]])assert.equal(run("ptClimateWeather("+code+")"),want);
 assert.equal(run("ptClimateLight(0,null,null,22)"),'night');
 assert.equal(run("ptClimateCity({name:'Bad',lat:900,lon:0}).name"),'Toronto, Canada');
 assert.match(world,/credentials:'omit'/);
 assert.match(world,/climateStop\(\)/);
 assert.match(world,/timeformat:'unixtime'/);
 assert.match(world,/climateTimer=setTimeout/);
 assert.match(read('themes/forest-reading/theme.css'),/transition:filter 4s ease-in-out!important/);
 console.log('PASS Forest Climate: weather mapping, solar phase, city validation, offline fallback and visual transitions.');
}
