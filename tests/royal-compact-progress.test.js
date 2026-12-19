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
vm.runInNewContext(source.replace('refreshControls();refresh();\n})();','window.__progressScale=progressScale;refreshControls();refresh();\n})();'),context);
const e=window.RoyalGuardianEngine,scale=window.__progressScale,catalog=window.RoyalGuardianCatalog;
assert.equal(e.inspect().config.progressLayout,'compact');assert.equal(e.inspect().config.desktopHeight,80);assert.equal(e.inspect().config.mobileHeight,64);
assert.equal(e.progressHeight(false),44);assert.equal(e.progressHeight(true),36);
let checked=0,saved=0;
for(const [id,item] of Object.entries(catalog)){
  const h=item.crop[3]-item.crop[1],w=item.crop[2]-item.crop[0],vis=item.union[3]-item.union[1];
  for(const mobile of [false,true]){
    const full=mobile?64:80,compact=mobile?36:44;
    for(const width of [320,1440]){
      e.configure({progressLayout:'compact'});const s=scale(mobile,vis,h,w,width),reserve=Math.ceil(h*s+5);
      assert(reserve<=compact+9,id+' reserve '+reserve);assert(vis*s<=compact+0.00001);assert(w*s<=width-4+0.00001);
      for(const progress of [0,.5,1]){const left=Math.min(Math.max(0,width-w*s),Math.max(0,width*progress-w*s/2));assert(left>=0&&left+w*s<=width+0.00001);}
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
console.log('PASS compact layout: all '+checked+' guardian/device/width combinations, safe horizontal bounds, reversible stored full sizes, 53/45px maximum reserve, CSS same-row timestamps. Maximum reserve saving '+saved+'px (calculated, not live layout).');
