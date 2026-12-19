'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const source=read('themes/royal-guardian/engine.js'),css=read('themes/royal-flagship/refinement-f4.css'),html=read('index.html'),preview=read('themes/royal-guardian/control-center.js');
const elements=new Map(),data=new Map([['pinetree-royal-guardian-local-v1',JSON.stringify({enabled:true,guardian:'A',season:'WI',speed:'balanced',mobileHeight:64,desktopHeight:80})]]);
const style=()=>({setProperty(k,v){this[k]=v}});
const elem=id=>{if(!elements.has(id))elements.set(id,{id,value:'0',max:'1000',hidden:false,style:style(),classList:{add(){},remove(){},contains(){return false}},setAttribute(){},append(){},addEventListener(){},getContext(){return{}},getClientRects(){return[]},clientWidth:1440});return elements.get(id)};
const body={dataset:{uiTheme:'forest-reading'},classList:{contains(){return false}}};
const document={body,hidden:false,getElementById:elem,createElement:()=>elem('canvas'+elements.size),dispatchEvent(){},addEventListener(){}};
const window={addEventListener(){}};const observer=class{observe(){}};
const context={window,document,localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},matchMedia:()=>({matches:false,addEventListener(){}}),MutationObserver:observer,ResizeObserver:observer,CustomEvent:class{},Intl,Date,Math,Number,JSON,clearTimeout,setTimeout};
vm.runInNewContext(read('themes/royal-guardian/catalog.js'),context);
vm.runInNewContext(source.replace('refreshControls();refresh();\n})();','window.__progressScale=progressScale;window.__progressGeometry=progressGeometry;refreshControls();refresh();\n})();'),context);
const e=window.RoyalGuardianEngine,scale=window.__progressScale,geometry=window.__progressGeometry,catalog=window.RoyalGuardianCatalog;
assert.equal(e.inspect().config.progressLayout,'compact');assert.equal(e.inspect().config.desktopHeight,80);assert.equal(e.inspect().config.mobileHeight,64);
assert.equal(e.progressHeight(false),56);assert.equal(e.progressHeight(true),48);
let checked=0,saved=0;
for(const [id,item] of Object.entries(catalog)){
  const h=item.crop[3]-item.crop[1],w=item.crop[2]-item.crop[0],vis=item.union[3]-item.union[1];
  for(const mobile of [false,true]){
    const full=mobile?64:80,compact=mobile?48:56;
    for(const width of [320,1440]){
      e.configure({progressLayout:'compact'});const s=scale(mobile,vis,h,w,width),reserve=geometry(item,s,width,0,width,0,34,.5).reserve;
      assert(reserve<=compact+5,id+' reserve '+reserve);assert(vis*s<=compact+0.00001);assert(w*s<=width-4+0.00001);
      for(const progress of [0,.1,.5,.783,.9,1]){
        const g=geometry(item,s,width,0,width,reserve,34,progress);
        assert(g.left>=0&&g.left+g.width<=width+0.00001);
        assert(Math.abs(g.x-(15+(width-30)*progress))<.001);
        if(progress===.5||progress===.783){const anchor=((item.union[0]+item.union[2])/2-item.crop[0])*s;assert(Math.abs(g.left+anchor-g.x)<.001);}
        assert(g.top>=0);assert(g.top+(item.union[3]-item.crop[1])*s<=reserve+2);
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
assert.match(css,/width:30px;height:34px;margin-top:-15px/);
assert.match(css,/--rg-chronos-art:/);
assert.match(css,/background:var\(--rg-chronos-art\)/);
assert.match(css,/Four gem indices/);
console.log('PASS compact layout: all '+checked+' guardian/device/width combinations, safe horizontal bounds, reversible stored full sizes, 61/53px maximum reserve, CSS same-row timestamps. Maximum reserve saving '+saved+'px (calculated, not live layout).');

// Royal-only bold captions in both mounts; size remains user controlled.
const bold=css.slice(css.indexOf('/* F7.11 — strong active captions'));
assert.match(bold,/body\[data-ui-theme="royal-forest"\] :is\(#lyricsWindow \.lyric-line,#imLyrics>\.im-lyric\):not\(\.active\)\{\s*font-weight:400!important;/);
assert.match(bold,/body\[data-ui-theme="royal-forest"\] :is\(#lyricsWindow \.lyric-line,#imLyrics>\.im-lyric\)\.active\{\s*font-weight:800!important;/);
assert.match(bold,/-webkit-text-stroke:\.25px currentColor!important/);
assert.doesNotMatch(bold,/font-size:|line-height:/);
console.log('PASS Royal active caption bold + iOS stroke fallback, both mounts and preserved font-size');
