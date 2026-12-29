'use strict';
// Production controller, both background surfaces, persistence and geometry.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8'),base='themes/',source=read(base+'royal-climate/climate.js');
const css=read(base+'royal-climate/climate.css'),html=read('index.html');
const parity=require('../themes/royal-bridge/parity-pro.js');
const noop=()=>{},store=new Map([['pinetree-royal-climate-v1',JSON.stringify({scene:'4',network:false,transition:0})]]);
let imageLoads=0;
function boot(){
 const surfaces=[],media=new Map(),ids=new Map();
 function el(){const classes=new Set();return {querySelector:()=>({}),dataset:{},style:{},children:[],setAttribute:noop,classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},append(n){this.children.push(n)},prepend(n){surfaces.push(n)},addEventListener(n,f){this[n]=f}};}
 for(const id of ['rc-status','rc-weather-info','rc-weather','rc-time','rc-scene','rc-transition','rc-fit','rc-reset','rc-refresh'])ids.set(id,el());
 const body=el();body.dataset.uiTheme='royal-forest';
 const window={addEventListener:noop,RoyalParityPro:parity};
 const context=vm.createContext({window,URL,Intl,CustomEvent,setInterval:()=>1,clearInterval:noop,setTimeout:()=>1,clearTimeout:noop,
 document:{body,baseURI:'https://local.test/',createElement:el,querySelector:el,getElementById:k=>ids.get(k),addEventListener:noop,dispatchEvent:noop},
 localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},MutationObserver:class{observe(){}},
 matchMedia:q=>{const m={matches:false,addEventListener(n,f){this.change=f}};media.set(q,m);return m;},
 Image:class{set src(u){this.url=u;if(u){imageLoads++;this.onload();}}get src(){return this.url;}}
 });
 for(const f of ['royal-climate/catalog.js','royal-bridge/eco-catalog.js','royal-climate/climate.js','royal-flagship/anchors.js'])vm.runInContext(read(base+f),context);
 return {climate:window.RoyalClimate,anchors:window.RoyalAnchorEffects,surfaces,ids,media};
}
let b=boot(),c=b.climate;
assert.equal(c.inspect().config.fit,'soft','existing settings migrate to full image');
assert.equal(b.ids.get('rc-fit').value,'soft');
function assertMode(f,selected=f){assert.equal(c.inspect().config.fit,f);assert.equal(b.ids.get('rc-fit').value,selected);for(const root of b.surfaces)assert.equal(root.dataset.rcFit,f);}
assertMode('soft');
const count=imageLoads;
for(const f of ['cover','contain','soft']){b.ids.get('rc-fit').change({target:{value:f}});assertMode(f);assert.equal(imageLoads,count,'fit change does not reload image');}
c.configure({fit:'invalid'});assertMode('soft');
c.configure({fit:'contain'});b=boot();c=b.climate;assertMode('contain');
c.configure({fit:'soft'});
for(const [w,h,variant] of [[390,844,'M'],[1866,908,'D'],[3840,932,'UW'],[3840,1080,'UW'],[2048,495,'UW']]){
 for(const [q,m] of b.media){const next=q.includes('portrait')?w<=h:q.includes('23/10')?w/h>=2.3:false;if(next!==m.matches){m.matches=next;m.change();}}
 for(const quality of ['original','eco']){c.configure({quality});assert.equal(c.inspect().active,'RF-004-'+variant);assert.equal(c.inspect().activeQuality,quality);assertMode(variant==='UW'?'cover':'soft','soft');assert.equal(c.inspect().retainedLayers,2);}
}
const bounds={left:0,top:0,width:3840,height:1080},full={...bounds};
for(const mode of ['soft','contain']){
 const g=parity.geometry(3840,1080,2172,724,mode);
 assert.equal(g.w,3240);assert.equal(g.h,1080);assert.equal(g.x,300);assert.equal(g.y,0);
 assert.deepEqual(parity.crop(bounds,full,2172,724,mode),[0,0,1,1]);
 assert.equal(parity.sample(new Uint8Array(4),2,parity.crop(bounds,{left:0,top:0,width:200,height:200},2172,724,mode)),null);
 const a=b.anchors.geometry(3840,1080,2172,724,mode);assert.equal(a.dx,300);assert.deepEqual(Array.from(a.point(0,0)),[300,0]);assert.deepEqual(Array.from(a.point(1,1)),[3540,1080]);
}
const cover=parity.geometry(3840,1080,2172,724,'cover');assert.equal(cover.w,3840);assert.equal(cover.h,1280);assert.equal(cover.y,-150);
for(const [iw,ih] of [[3840,932],[1920,466]]){const g=parity.geometry(3840,932,iw,ih,'cover');assert.deepEqual([g.x,g.y,g.w,g.h],[0,0,3840,932]);}
for(const [w,h,iw,ih] of [[2048,495,2172,724],[1866,908,1672,941],[390,844,941,1672],[3840,2160,1672,941]]){
 const g=parity.geometry(w,h,iw,ih,'soft');assert(g.w<=w+1e-9&&g.h<=h+1e-9);assert(Math.abs(g.w/g.h-iw/ih)<1e-9);
}
assert.match(css,/\.rc-layer\{[^}]*background-size:contain/);
assert.match(css,/\[data-rc-fit="soft"\] \.rc-layer::before\{background-size:cover;filter:blur/);
assert.match(css,/\[data-rc-fit="soft"\] \.rc-layer::after\{background-size:contain\}/);
assert.match(css,/\[data-rc-fit="cover"\] \.rc-layer\{background-size:cover\}/);
assert.match(html,/id="rc-fit"><option value="soft" selected>完整原圖＋柔焦補邊/);
assert.match(read(base+'royal-flagship/flagship.js'),/weather,mobile\.matches,s\.fit\)/);
console.log('PASS Royal background fit: migrated defaults, persistent selection, no reload, both readers, M/D/UW, original/Eco, matching subtitle and anchor geometry.');
