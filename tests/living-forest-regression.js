'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const app=fs.readFileSync('app.js','utf8'),html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('themes/forest-reading/theme.css','utf8');
function extract(name){const a=app.indexOf('function '+name+'('),b=app.indexOf('\nfunction ',a+1);assert(a>=0&&b>a,name);return app.slice(a,b);}
const ctx={};vm.createContext(ctx);vm.runInContext(extract('ptDelta')+'\n'+extract('ptFadeValue')+'\nthis.delta=ptDelta;this.fade=ptFadeValue;',ctx);
const a={id:'x',wall:1000,media:10,rate:2};
assert.equal(ctx.delta(a,{id:'x',wall:2000,media:12,rate:2}),1);
assert.equal(ctx.delta(a,{id:'x',wall:2000,media:10,rate:2}),0);
assert.equal(ctx.delta(a,{id:'y',wall:2000,media:12,rate:2}),0);
assert.equal(ctx.delta(a,{id:'x',wall:35000,media:80,rate:2}),0);
assert.equal(ctx.fade(.8,60000),.8);assert.equal(ctx.fade(.8,30000),.4);assert.equal(ctx.fade(.8,0),0);
for(const id of ['ptEco','ptDepth','ptFade','ptToday','ptChapters','ptStreak','ptWeek'])assert.equal(html.split('id="'+id+'"').length-1,1,id);
assert(app.includes('skipSeconds(-Number(e.dataset.ptRewind))'));
assert(css.includes('prefers-reduced-motion:reduce'));assert(css.includes('data-page-visible="false"'));assert(css.includes('ptLake'));assert(css.includes('ptHop'));
const manifest=JSON.parse(fs.readFileSync('version.json','utf8'));
for(const [p,h] of Object.entries(manifest.files))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),h,p);
console.log('PASS Living Forest statistics, fade, controls, animation guards and complete release hashes');

/* Royal Signature: guard actual raster paths and the scoped transport cascade. */
const royalCSS=fs.readFileSync('themes/royal-forest/r61-adapter.css','utf8');
const royalUI=fs.readFileSync('themes/royal-forest/immersion.js','utf8');
const royalTransport="body[data-ui-theme=\"royal-forest\"] :is(.transport,#immersiveMode .im-transport)";
assert(royalCSS.includes(royalTransport+' '+":is(#prevBtn,#backBtn,#playBtn,#aheadBtn,#nextBtn,#imPrev,#imBack,#imPlay,#imAhead,#imNext)"+'{border:0!important;border-radius:0!important;background:transparent var(--rfs-current)'));
assert(royalCSS.includes(royalTransport+' '+":is(#playBtn,#imPlay)"+'{width:clamp(74px,6vw,106px)!important'));
assert(royalCSS.includes(royalTransport+' '+":is(#playBtn,#imPlay)"+'{width:clamp(64px,19vw,80px)!important'));
for(const n of ['prev','back','play','pause','ahead','next','crest','settings','library','compass','cloud','more','chapters','landscape','climate','crown','light','sound','eco','theme-card','speed-reference']){
 const p='themes/royal-forest/signature-assets/'+n+'.webp';assert(manifest.files[p],p);const b=fs.readFileSync(p);assert.equal(b.toString('ascii',0,4),'RIFF',p);assert.equal(b.toString('ascii',8,12),'WEBP',p);
 if(!['theme-card','speed-reference'].includes(n))assert(royalCSS.includes('--rfs-'+n+':url("./signature-assets/'+n+'.webp")'),n);
}
assert(royalCSS.includes(':is(#playBtn,#imPlay)[data-playing="true"]{--rfs-current:var(--rfs-pause)}'));
assert(royalUI.includes('body.dataset.rfsComfort=cfg.light'));assert(royalUI.includes('delete body.dataset.rfsComfort'));
for(const mode of ['original','reading','night','eco'])assert(royalCSS.includes('[data-rfs-comfort="'+mode+'"]'),mode);
{
 const code=html.slice(html.indexOf('function royalPlayHealthy('),html.indexOf('function localHealth()'));
 const dataset={rfSignature:'on',rfTransport:'gem'};
 const icon={backgroundImage:'url("https://example.test/themes/royal-flagship/signature-r6/play.webp")'};
 const check=require('node:vm').runInNewContext(code+'royalPlayHealthy',{document:{body:{dataset}},getComputedStyle:()=>icon});
 const button={dataset:{playing:'false'}};
 assert(check(button));
 button.dataset.playing='true';
 assert(!check(button),'wrong play state must fail');
 icon.backgroundImage=icon.backgroundImage.replace('play.webp','pause.webp');
 assert(check(button));
 dataset.rfTransport='classic';
 assert(check(button));
 dataset.rfTransport='simple';
 icon.backgroundImage='none';
 assert(!check(button));
 icon.maskImage='url("data:image/svg+xml,mask")';
 assert(check(button));
 dataset.rfSignature='off';
 assert(!check(button));
 icon.backgroundImage='url("data:image/webp;base64,test")';
 assert(check(button));
 assert(html.includes("==='royal-forest'?royalPlayHealthy(imPlay)"));
}
console.log('PASS Royal Signature raster assets, scoped transport cascade, comfort modes and current play-state health guard');

/* Royal compact chooser and progress sprite regression. */
{
 const royalHotfixCss = require("node:fs").readFileSync("themes/royal-forest/r61-adapter.css","utf8");
 const royalHotfixAssert = require("node:assert/strict");
 royalHotfixAssert.ok(royalHotfixCss.includes('.theme-preset.rf-preset::after{content:none!important;display:none!important}'));
 royalHotfixAssert.ok(!royalHotfixCss.includes('background:url("./signature-assets/theme-card.webp")'));
 for(const token of ['#seekScene .squirrel-chase','#imProgressScene .im-squirrel','var(--seek-progress,0%)','var(--im-percent,0%)','../forest-reading/assets/squirrel-run-4.webp','rfsSquirrelSteps 1.8s step-end infinite','pointer-events:none!important','[data-page-visible="false"]','[data-pt-eco="on"]','prefers-reduced-motion:reduce']) royalHotfixAssert.ok(royalHotfixCss.includes(token),token);
}
