'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const source=read('themes/royal-guardian/engine.js'),css=read('themes/royal-flagship/refinement-f4.css'),html=read('index.html'),preview=read('themes/royal-guardian/control-center.js');
const elements=new Map(),data=new Map([['pinetree-royal-guardian-local-v1',JSON.stringify({enabled:true,guardian:'A',season:'WI',speed:'balanced',mobileHeight:64,desktopHeight:80,chronosMode:'clock'})]]);
const style=()=>({setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}});
const elem=id=>{if(!elements.has(id))elements.set(id,{id,value:'0',max:'1000',hidden:false,style:style(),classList:{set:new Set(),add(k){this.set.add(k)},remove(k){this.set.delete(k)},contains(k){return this.set.has(k)}},setAttribute(){},append(){},addEventListener(){},getContext(){return{}},getClientRects(){return[]},getBoundingClientRect(){return {left:0,top:0,width:1440,height:40}},clientWidth:1440});return elements.get(id)};
const body={dataset:{uiTheme:'forest-reading'},classList:{contains(){return false}}};
const document={body,hidden:false,getElementById:elem,createElement:()=>elem('canvas'+elements.size),dispatchEvent(){},addEventListener(){}};
const window={addEventListener(){}};const observer=class{observe(){}};let reduceMotion=false;
let mockNow=new Date(2026,11,19,10,11,50,250).getTime(),timerId=0;
class MockDate extends Date{constructor(...args){super(...(args.length?args:[mockNow]));}static now(){return mockNow;}}
const testTimers=new Map();
function testTimeout(fn,delay){const id=++timerId;testTimers.set(id,{fn,delay});return id;}
function testClear(id){testTimers.delete(id);}
const context={window,document,localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},matchMedia:q=>({get matches(){return q.includes('prefers-reduced-motion')&&reduceMotion},addEventListener(){}}),MutationObserver:observer,ResizeObserver:observer,CustomEvent:class{},Intl,Date:MockDate,Math,Number,JSON,clearTimeout:testClear,setTimeout:testTimeout};
vm.runInNewContext(read('themes/royal-guardian/catalog.js'),context);
vm.runInNewContext(source.replace('refreshControls();refresh();\n})();','window.__progressScale=progressScale;window.__progressGeometry=progressGeometry;window.__clockAngles=clockAngles;window.__loadConfig=loadConfig;refreshControls();refresh();\n})();'),context);
const e=window.RoyalGuardianEngine,scale=window.__progressScale,geometry=window.__progressGeometry,catalog=window.RoyalGuardianCatalog;
assert.equal(e.inspect().config.progressLayout,'compact');assert.equal(e.inspect().config.desktopHeight,80);assert.equal(e.inspect().config.mobileHeight,64);
assert.equal(e.progressHeight(false),56);assert.equal(e.progressHeight(true),48);
let checked=0,saved=0;
for(const [id,item] of Object.entries(catalog)){
  const h=item.crop[3]-item.crop[1],w=item.crop[2]-item.crop[0],vis=item.union[3]-item.union[1];
  for(const mobile of [false,true]){
    const full=mobile?64:80,compact=mobile?48:56;
    for(const width of [320,375,390,430,768,1024,1440,1920]){
      e.configure({progressLayout:'compact'});const s=scale(mobile,vis,h,w,width),reserve=geometry(item,s,width,0,width,0,40,.5).reserve;
      assert(reserve<=compact+5,id+' reserve '+reserve);assert(vis*s<=compact+0.00001);assert(w*s<=width-4+0.00001);
      for(const progress of [0,.1,.5,.783,.9,1]){
        const g=geometry(item,s,width,0,width,reserve,40,progress);
        assert(g.left>=0&&g.left+g.width<=width+0.00001);
        assert(Math.abs(g.x-(19+(width-38)*progress))<.001);
        if(progress===.5||progress===.783){const anchor=((item.union[0]+item.union[2])/2-item.crop[0])*s;assert(Math.abs(g.left+anchor-g.x)<.001);}
        assert(g.top>=0);assert(g.top+(item.union[3]-item.crop[1])*s<=reserve+1.91);
      }
      e.configure({progressLayout:'full'});const f=scale(mobile,vis,h,w,width);assert(Math.abs(vis*f-full)<.0001);assert(f>=s);saved=Math.max(saved,Math.ceil(h*f+5)-reserve);checked++;
    }
  }
}
e.configure({progressLayout:'full'});assert.equal(e.progressHeight(false),80);assert.equal(e.progressHeight(true),64);
e.configure({progressLayout:'invalid'});assert.equal(e.inspect().config.progressLayout,'compact');
e.configure({mobileHeight:32,desktopHeight:32});assert.equal(e.progressHeight(false),32);assert.equal(e.progressHeight(true),32);
assert.match(html,/id="rg-progress-layout"[^>]*><option value="compact">緊湊<\/option><option value="full">完整/);
assert.match(preview,/engine\.progressHeight\(true\)/);assert.match(preview,/engine\.progressHeight\(false\)/);
assert.match(css,/\.player-bottom>\.pt-ui-context-row\{grid-column:1;grid-row:1/);
assert.match(css,/\.player-bottom>\.time-line\{grid-column:2;grid-row:1/);
assert.match(css,/#lyricsWindow\{min-height:clamp\(150px,26vh,220px\);flex:1 1 0\}/);
assert.match(css,/#lyricsWindow\{min-height:clamp\(140px,24vh,180px\);flex:1 0 140px\}/);
assert.match(css,/width:38px;height:48px;margin-top:-22px/);
assert.equal((css.match(/royal-chronos-heirloom\.webp'\) center\/27px 34\.2px no-repeat/g)||[]).length,2);
assert.match(css,/\.rg-chronos-dial\{display:none;position:absolute;width:16\.65px;height:16\.65px/);
assert.match(css,/\.rg-chronos-halo\{[^}]*width:24\.3px;height:24\.3px[^}]*border-radius:50%[^}]*box-shadow:[^}]*pointer-events:none!important/);
assert.match(css,/body\[data-ui-theme="royal-forest"\] :is\(#seekScene,#imProgressScene\) \.rg-chronos-halo:not\(\[hidden\]\)/);
assert.match(css,/royal-chronos-heirloom\.webp/);
assert.equal((css.match(/width:38px;height:48px/g)||[]).length,2);
assert.equal((css.match(/#d8b35d 0%,#ffe8a7 var\(--rg-fill\),#143e32 var\(--rg-fill\)/g)||[]).length,2);
assert.match(css,/border:1\.35px solid #f9d981;border-top-color:#fff6bf/);
assert.match(css,/0 0 8px 2px #56d79970/);
assert.match(css,/animation:rg-gem-halo-breathe 4\.8s ease-in-out infinite/);
assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.rg-chronos-halo\{animation:none!important\}\}/);
assert.match(css,/--rg-fill:var\(--rg-halo-fill,var\(--seek-progress,0%\)\)/);
assert.match(css,/--rg-fill:var\(--rg-halo-fill,var\(--im-percent,0%\)\)/);

assert.match(css,/royal-chronos-rotor\.webp/);
assert.match(css,/animation:rg-chronos-turn 45s linear infinite/);
assert.match(css,/pointer-events:none!important;z-index:5/);
assert.match(html,/id="rg-chronos-mode"/);
assert.equal(e.inspect().config.chronosMode,'static');
assert.equal(e.inspect().config.chronosModeRevision,1);
assert.equal(window.__loadConfig({}).chronosMode,'static');
assert.equal(window.__loadConfig({chronosMode:'clock'}).chronosMode,'static');
assert.equal(window.__loadConfig({chronosMode:'ornamental',chronosModeRevision:1}).chronosMode,'ornamental');
assert.equal(window.__loadConfig({chronosMode:'clock',chronosModeRevision:1}).chronosMode,'clock');
assert.equal(window.__loadConfig({guardian:'D',chronosMode:'clock'}).guardian,'D');
assert.match(html,/<option value="static">F7\.12 · 原畫<\/option><option value="clock">/);
assert.match(preview,/chronosMode:'static'/);
assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,'themes/royal-guardian/assets/royal-chronos-heirloom.webp'))).digest('hex'),'fbbb98dcd46e395845b0aa9b7866fe5956918030f55dccb92e7251f2e0c90815');
e.configure({chronosMode:'static'});assert.equal(e.inspect().config.chronosMode,'static');
e.configure({chronosMode:'ornamental'});assert.equal(e.inspect().config.chronosMode,'ornamental');assert.equal(window.__loadConfig(JSON.parse(data.get('pinetree-royal-guardian-local-v1'))).chronosMode,'ornamental');
assert.match(css,/royal-chronos-clock-face\.webp/);
assert.match(css,/transform:rotate\(var\(--rg-hour-angle/);
assert.match(css,/transform:rotate\(var\(--rg-minute-angle/);
const angles=(h,m)=>window.__clockAngles(new Date(2026,11,19,h,m));
for(const [h,m,ha,ma] of [[0,0,0,0],[3,30,105,180],[6,15,187.5,90],[10,11,305.5,66],[12,0,0,0],[23,59,359.5,354]]){const a=angles(h,m);assert.equal(a.hour,ha);assert.equal(a.minute,ma);}

assert.equal(e.inspect().chronosSpinning,false);
assert.match(source,/function haloMotion\(\).*!document\.hidden.*!config\.eco.*!media\.matches.*!audio\.paused/);
assert.match(source,/function dialMotion\(\)\{return config\.chronosMode==='ornamental'&&haloMotion\(\);\}/);
assert.match(source,/if\(!config\.enabled\|\|!active\)\{hide\(m\);renderDial\(m\);return;/);

console.log('PASS compact layout: all '+checked+' guardian/device/width combinations, safe horizontal bounds, reversible stored full sizes, 61/53px maximum reserve, CSS same-row timestamps. Maximum reserve saving '+saved+'px (calculated, not live layout).');

// Royal-only bold captions in both mounts; size remains user controlled.
const bold=css.slice(css.indexOf('/* F7.11 — strong active captions'));
assert.match(bold,/body\[data-ui-theme="royal-forest"\] :is\(#lyricsWindow \.lyric-line,#imLyrics>\.im-lyric\):not\(\.active\)\{\s*font-weight:400!important;/);
assert.match(bold,/body\[data-ui-theme="royal-forest"\] :is\(#lyricsWindow \.lyric-line,#imLyrics>\.im-lyric\)\.active\{\s*font-weight:800!important;/);
assert.match(bold,/-webkit-text-stroke:\.25px currentColor!important/);
assert.doesNotMatch(bold,/font-size:|line-height:/);
console.log('PASS Royal active caption bold + iOS stroke fallback, both mounts and preserved font-size');

// Watch survives disabling the guardian and responds to actual play/pause and eco.
body.dataset.uiTheme='royal-forest';body.dataset.playing='true';
elem('audio').paused=false;elem('seekBar').getClientRects=()=>[{}];elem('seekBar').value='500';
e.configure({enabled:false,chronosMode:'ornamental',eco:false});
const dial=[...elements.values()].find(x=>x.className==='rg-chronos-dial'&&!x.hidden);
const halo=[...elements.values()].find(x=>x.className==='rg-chronos-halo'&&!x.hidden);
assert.ok(halo);assert.ok(dial);assert.equal(dial.style.left,'720px');assert.equal(dial.style.top,'20px');
assert.equal(halo.style.left,dial.style.left);assert.equal(halo.style.top,dial.style.top);
assert.equal(halo.classList.contains('rg-halo-breathing'),true);assert.equal(e.inspect().haloBreathing,true);assert.equal(elem('seekBar').style['--rg-halo-fill'],'50%');
elem('seekBar').value='0';e.refresh();assert.equal(halo.style.left,'19px');assert.equal(dial.style.left,'19px');assert.equal(parseFloat(elem('seekBar').style['--rg-halo-fill']),19/1440*100);
elem('seekBar').value='1000';e.refresh();assert.equal(halo.style.left,'1421px');assert.equal(dial.style.left,'1421px');assert.equal(parseFloat(elem('seekBar').style['--rg-halo-fill']),1421/1440*100);
elem('seekBar').value='500';e.refresh();
assert.equal(dial.classList.contains('rg-chronos-spinning'),true);
e.refresh();assert.equal(dial.classList.contains('rg-chronos-spinning'),true);
elem('audio').paused=true;e.refresh();assert.equal(dial.classList.contains('rg-chronos-spinning'),false);assert.equal(halo.classList.contains('rg-halo-breathing'),false);assert.equal(halo.hidden,false);
elem('audio').paused=false;e.configure({eco:true});assert.equal(dial.classList.contains('rg-chronos-spinning'),false);assert.equal(halo.classList.contains('rg-halo-breathing'),false);
e.configure({eco:false,chronosMode:'static'});assert.equal(dial.classList.contains('rg-chronos-spinning'),false);assert.equal(dial.hidden,true);assert.equal(halo.hidden,false);assert.equal(e.inspect().chronosClockRunning,false);assert.equal(halo.classList.contains('rg-halo-breathing'),true);assert.equal(testTimers.size,0);
reduceMotion=true;e.refresh();assert.equal(halo.classList.contains('rg-halo-breathing'),false);reduceMotion=false;e.refresh();assert.equal(halo.classList.contains('rg-halo-breathing'),true);
body.dataset.themeMotion='off';e.refresh();assert.equal(halo.classList.contains('rg-halo-breathing'),false);body.dataset.themeMotion='on';e.refresh();assert.equal(halo.classList.contains('rg-halo-breathing'),true);
elem('audio').ended=true;e.refresh();assert.equal(halo.classList.contains('rg-halo-breathing'),false);elem('audio').ended=false;e.refresh();
e.configure({chronosMode:'ornamental'});document.hidden=true;e.refresh();assert.equal(dial.hidden,true);assert.equal(halo.hidden,true);assert.equal(halo.classList.contains('rg-halo-breathing'),false);assert.equal(elem('seekBar').style['--rg-halo-fill'],undefined);
document.hidden=false;e.refresh();assert.equal(dial.hidden,false);assert.equal(halo.hidden,false);
e.configure({chronosMode:'clock'});assert.equal(dial.hidden,false);
assert.equal(dial.classList.contains('rg-chronos-clock'),true);
assert.equal(dial.classList.contains('rg-chronos-spinning'),false);
assert.equal(e.inspect().chronosClockRunning,true);
const now=window.__clockAngles(new MockDate());
assert.equal(dial.style['--rg-hour-angle'],now.hour+'deg');assert.equal(dial.style['--rg-minute-angle'],now.minute+'deg');
assert.equal(testTimers.size,1);const [tid,timer]=[...testTimers.entries()][0];assert.equal(timer.delay,9775);
mockNow+=timer.delay;testTimers.delete(tid);timer.fn();
assert.equal(dial.style['--rg-hour-angle'],'306deg');assert.equal(dial.style['--rg-minute-angle'],'72deg');
assert.equal(testTimers.size,1);

elem('audio').paused=true;e.refresh();assert.equal(e.inspect().chronosClockRunning,true);
document.hidden=true;e.refresh();assert.equal(e.inspect().chronosClockRunning,false);assert.equal(dial.hidden,true);
document.hidden=false;e.refresh();assert.equal(e.inspect().chronosClockRunning,true);
e.configure({chronosMode:'static'});assert.equal(e.inspect().chronosClockRunning,false);assert.equal(dial.hidden,true);assert.equal(halo.hidden,false);
// Immersive mount owns its own halo and never leaks the normal mount.
body.classList.contains=cl=>cl==='immersive-active';
elem('imSeek').getClientRects=()=>[{}];elem('imSeek').value='783';e.refresh();
const imHalo=[...elements.values()].find(x=>x.className==='rg-chronos-halo'&&x!==halo);
assert.ok(imHalo);assert.equal(imHalo.hidden,false);assert.equal(halo.hidden,true);
assert.equal(imHalo.style.left,(19+(1440-38)*.783)+'px');assert.equal(parseFloat(elem('imSeek').style['--rg-halo-fill']),(19+(1440-38)*.783)/1440*100);assert.equal(elem('seekBar').style['--rg-halo-fill'],undefined);
body.classList.contains=()=>false;e.refresh();
assert.equal(halo.hidden,false);assert.equal(imHalo.hidden,true);assert.equal(elem('imSeek').style['--rg-halo-fill'],undefined);
// Physical viewport-width and offset fixtures: retain native travel while the
// ring, glow and clock share the center at both endpoints.
let haloCases=0;
for(const mount of [['seekScene','seekBar',halo,false],['imProgressScene','imSeek',imHalo,true]]){
 const [sid,rid,ring,immersive]=mount;body.classList.contains=k=>immersive&&k==='immersive-active';
 const range=elem(rid),scene=elem(sid);
 for(const width of [280,320,350,375,390,430,768,1024,1440,1920]){
  scene.clientWidth=width+20;scene.getBoundingClientRect=()=>({left:7,top:11,width:width+20,height:80});
  range.getBoundingClientRect=()=>({left:17,top:51,width,height:40});
  for(const p of [0,.01,.1,.5,.783,.99,1]){
   range.value=String(p*1000);e.refresh();
   const x=19+Math.max(0,width-38)*p;
   assert.ok(Math.abs(parseFloat(ring.style.left)-(10+x))<.001);
   assert.equal(ring.style.top,'60px');
   assert.ok(Math.abs(parseFloat(range.style['--rg-halo-fill'])-x/width*100)<.0001);
   assert.equal(ring.hidden,false);assert.ok(x>=19&&x<=width-19);
   haloCases++;
  }
 }
 range.getBoundingClientRect=()=>({left:17,top:51,width:0,height:40});e.refresh();assert.equal(ring.hidden,true);assert.equal(range.style['--rg-halo-fill'],undefined);
 range.getBoundingClientRect=()=>({left:17,top:51,width:390,height:40});e.refresh();assert.equal(ring.hidden,false);
}
console.log('PASS Gem Halo '+haloCases+' normal/immersive viewport, offset and end-stop fixtures; zero-width mounts hidden');
body.classList.contains=()=>false;e.refresh();assert.equal(halo.hidden,false);assert.equal(imHalo.hidden,true);
e.configure({chronosMode:'clock'});body.dataset.uiTheme='forest-reading';e.refresh();assert.equal(dial.hidden,true);assert.equal(halo.hidden,true);assert.equal(e.inspect().chronosClockRunning,false);assert.equal(testTimers.size,0);assert.equal(halo.classList.contains('rg-halo-breathing'),false);assert.equal(elem('seekBar').style['--rg-halo-fill'],undefined);
console.log('PASS Gem Halo 90% art size, native hitbox, both tracks, exact fill alignment, pause/eco/reduced-motion/hidden/theme guards');
console.log('PASS local-time clock angles, pause independence, minute timer, hidden/theme/static gates');
console.log('PASS Chronos rotor independent of guardian, pause, eco, toggle, hidden and theme isolation');
