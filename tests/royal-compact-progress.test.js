'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const source=read('themes/royal-guardian/engine.js'),css=read('themes/royal-flagship/refinement-f4.css'),html=read('index.html'),preview=read('themes/royal-guardian/control-center.js');
const elements=new Map(),data=new Map([['pinetree-royal-guardian-local-v1',JSON.stringify({enabled:true,guardian:'A',season:'WI',speed:'balanced',mobileHeight:64,desktopHeight:80,chronosMode:'clock'})]]);
const style=()=>({setProperty(k,v){this[k]=v}});
const elem=id=>{if(!elements.has(id))elements.set(id,{id,value:'0',max:'1000',hidden:false,style:style(),classList:{set:new Set(),add(k){this.set.add(k)},remove(k){this.set.delete(k)},contains(k){return this.set.has(k)}},setAttribute(){},append(){},addEventListener(){},getContext(){return{}},getClientRects(){return[]},getBoundingClientRect(){return {left:0,top:0,width:1440,height:40}},clientWidth:1440});return elements.get(id)};
const body={dataset:{uiTheme:'forest-reading'},classList:{contains(){return false}}};
const document={body,hidden:false,getElementById:elem,createElement:()=>elem('canvas'+elements.size),dispatchEvent(){},addEventListener(){}};
const window={addEventListener(){}};const observer=class{observe(){}};
let mockNow=new Date(2026,11,19,10,11,50,250).getTime(),timerId=0;
class MockDate extends Date{constructor(...args){super(...(args.length?args:[mockNow]));}static now(){return mockNow;}}
const testTimers=new Map();
function testTimeout(fn,delay){const id=++timerId;testTimers.set(id,{fn,delay});return id;}
function testClear(id){testTimers.delete(id);}
const context={window,document,localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},matchMedia:()=>({matches:false,addEventListener(){}}),MutationObserver:observer,ResizeObserver:observer,CustomEvent:class{},Intl,Date:MockDate,Math,Number,JSON,clearTimeout:testClear,setTimeout:testTimeout};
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
    for(const width of [320,1440]){
      e.configure({progressLayout:'compact'});const s=scale(mobile,vis,h,w,width),reserve=geometry(item,s,width,0,width,0,40,.5).reserve;
      assert(reserve<=compact+5,id+' reserve '+reserve);assert(vis*s<=compact+0.00001);assert(w*s<=width-4+0.00001);
      for(const progress of [0,.1,.5,.783,.9,1]){
        const g=geometry(item,s,width,0,width,reserve,40,progress);
        assert(g.left>=0&&g.left+g.width<=width+0.00001);
        assert(Math.abs(g.x-(19+(width-38)*progress))<.001);
        if(progress===.5||progress===.783){const anchor=((item.union[0]+item.union[2])/2-item.crop[0])*s;assert(Math.abs(g.left+anchor-g.x)<.001);}
        assert(g.top>=0);assert(g.top+(item.union[3]-item.crop[1])*s<=reserve+0.01);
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
assert.equal((css.match(/royal-chronos-heirloom\.webp'\) center\/30px 38px no-repeat/g)||[]).length,2);
assert.match(css,/\.rg-chronos-dial\{display:none;position:absolute;width:18\.5px;height:18\.5px/);
assert.match(css,/\.rg-chronos-halo\{[^}]*width:28px;height:28px[^}]*border-radius:50%[^}]*box-shadow:[^}]*pointer-events:none!important/);
assert.match(css,/body\[data-ui-theme="royal-forest"\] :is\(#seekScene,#imProgressScene\) \.rg-chronos-halo:not\(\[hidden\]\)/);
assert.match(css,/royal-chronos-heirloom\.webp/);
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
assert.match(source,/function dialMotion\(\).*config\.chronosMode==='ornamental'.*!document\.hidden.*!config\.eco.*!media\.matches.*!audio\.paused/);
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
elem('seekBar').value='0';e.refresh();assert.equal(halo.style.left,'19px');assert.equal(dial.style.left,'19px');
elem('seekBar').value='1000';e.refresh();assert.equal(halo.style.left,'1421px');assert.equal(dial.style.left,'1421px');
elem('seekBar').value='500';e.refresh();
assert.equal(dial.classList.contains('rg-chronos-spinning'),true);
e.refresh();assert.equal(dial.classList.contains('rg-chronos-spinning'),true);
elem('audio').paused=true;e.refresh();assert.equal(dial.classList.contains('rg-chronos-spinning'),false);
elem('audio').paused=false;e.configure({eco:true});assert.equal(dial.classList.contains('rg-chronos-spinning'),false);
e.configure({eco:false,chronosMode:'static'});assert.equal(dial.classList.contains('rg-chronos-spinning'),false);assert.equal(dial.hidden,true);assert.equal(halo.hidden,false);assert.equal(e.inspect().chronosClockRunning,false);
e.configure({chronosMode:'ornamental'});document.hidden=true;e.refresh();assert.equal(dial.hidden,true);assert.equal(halo.hidden,true);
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
assert.equal(imHalo.style.left,(19+(1440-38)*.783)+'px');
body.classList.contains=()=>false;e.refresh();
assert.equal(halo.hidden,false);assert.equal(imHalo.hidden,true);
e.configure({chronosMode:'clock'});body.dataset.uiTheme='forest-reading';e.refresh();assert.equal(dial.hidden,true);assert.equal(halo.hidden,true);assert.equal(e.inspect().chronosClockRunning,false);assert.equal(testTimers.size,0);
console.log('PASS local-time clock angles, pause independence, minute timer, hidden/theme/static gates');
console.log('PASS Chronos rotor independent of guardian, pause, eco, toggle, hidden and theme isolation');
