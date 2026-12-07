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
const names=['ptSearchNormalize','ptSearchMatches','ptStoryMetrics','ptStoryMilestone','ptStoryScene','ptStorySeekTime','ptWorldZone','ptWorldAllowed','ptWorldWeather','ptWorldNext'];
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
