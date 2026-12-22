'use strict';
// Uses real packaged WebP bytes, mocked Cache API / FetchEvent / network. Does not claim browser SW acceptance.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto').webcrypto,path=require('node:path');
const ROOT=path.resolve(__dirname,'..'),base='https://local.test/PineTree/',handlers={},stores=new Map();
let offline=false,failOpen=false,failPut=false,bad=false,calls=0,shell=null,skips=0;
const key=r=>typeof r==='string'?r:r.url;
function store(name){if(!stores.has(name))stores.set(name,new Map());const items=stores.get(name);return {match:async r=>items.get(key(r))?.clone(),put:async(r,v)=>{if(failPut)throw Error('quota');items.set(key(r),v.clone())},keys:async()=>[...items.keys()],delete:async r=>items.delete(key(r))};}
const fetcher=async r=>{calls++;if(offline)throw Error('offline');const url=new URL(key(r));let rel=url.pathname.slice(new URL(base).pathname.length);if(!rel.startsWith('royal-forest/')&&!rel.startsWith('themes/royal-climate/assets/')&&!rel.startsWith('themes/royal-bridge/eco/')){if(shell&&Object.hasOwn(shell,rel))return new Response(shell[rel],{headers:{'Content-Type':rel.endsWith('.html')?'text/html':'application/javascript'}});return new Response('nonroyal');}return new Response(bad?Buffer.from('corrupt'):fs.readFileSync(path.join(ROOT,rel)),{headers:{'Content-Type':'image/webp'}});};
const ctx=vm.createContext({URL,Response,Headers,crypto,caches:{open:async n=>{if(failOpen)throw Error('cache unavailable');return store(n)}},fetch:fetcher,self:{registration:{scope:base},skipWaiting:()=>{skips++;return Promise.resolve()},clients:{claim:()=>Promise.resolve()},addEventListener:(n,f)=>handlers[n]=f}});vm.runInContext(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8')+'\nthis.rc=ROYAL_CACHE;',ctx);
function event(p,method='GET'){let promise;handlers.fetch({request:{url:new URL(p,base).href,method,headers:new Headers()},respondWith:p=>promise=p});return promise;}
let n=0;async function test(name,f){await f();n++;console.log('PASS '+name)}
const p=i=>'royal-forest/eco/RF-'+String(i).padStart(3,'0')+'-M.webp';
(async()=>{
 await test('out-of-origin, out-of-scope, non-GET bypass',()=>{assert.equal(event('https://api.open-meteo.com/v1/forecast'),undefined);assert.equal(event('/outside/a.webp'),undefined);assert.equal(event(p(1),'POST'),undefined)});
 await test('verified first fetch + offline warm cache',async()=>{assert((await event(p(1))).ok);const c=calls;offline=true;assert((await event(p(1))).ok);assert.equal(calls,c);offline=false});
 await test('cold offline fails without substitution',async()=>{offline=true;await assert.rejects(event(p(2)));offline=false});
 await test('rejects mismatched network bytes and does not cache',async()=>{bad=true;await assert.rejects(event(p(2)),/integrity/);bad=false;assert(!stores.get(ctx.rc).has(new URL(p(2),base).href))});
 await test('corrupt cached response discarded and repaired',async()=>{stores.get(ctx.rc).set(new URL(p(1),base).href,new Response('corrupt',{headers:{'Content-Type':'image/webp'}}));assert((await event(p(1))).ok);assert.equal(await (await stores.get(ctx.rc).get(new URL(p(1),base).href).clone().arrayBuffer()).byteLength,fs.statSync(path.join(ROOT,p(1))).size)});
 await test('cache-open failure still verifies and returns network image',async()=>{failOpen=true;assert((await event(p(2))).ok);bad=true;await assert.rejects(event(p(2)),/integrity/);bad=false;failOpen=false});
 await test('quota failure still returns verified image',async()=>{failPut=true;assert((await event(p(3))).ok);failPut=false});
 await test('versioned UW art and Eco are verified and available offline',async()=>{
   for(const table of [require('../themes/royal-climate/scene-manifest.json'),require('../themes/royal-bridge/eco-manifest.json')]){
     const {path,sha256}=table['RF-033-UW'], url=path+'?v='+sha256.slice(0,12);
     bad=true;await assert.rejects(event(url),/integrity/);bad=false;
     assert((await event(url)).ok);
     offline=true;assert((await event(url)).ok);offline=false;
   }
 });
 await test('concurrent image cache writes capped at 12',async()=>{await Promise.all(Array.from({length:20},(_,i)=>event(p(i+1))));assert.equal(stores.get(ctx.rc).size,12)});
 await test('versioned scoped Royal cache name',()=>{assert.match(ctx.rc,/^pinetree-royal-images-%2FPineTree%2F-480984$/)});
 await test('repair and ordinary network requests do not populate Royal cache',async()=>{const k=stores.get(ctx.rc).size;assert((await event('repair.html?pt_refresh=x')).ok);assert((await event('sample.mp3')).ok);assert.equal(stores.get(ctx.rc).size,k)});
 const install=()=>{let promise;handlers.install({waitUntil:p=>promise=p});return promise};
 const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
 const contents={'index.html':'<html>fixture</html>','app.js':'// app fixture','sw.js':'// worker fixture'};
 const release={format:'pinetree-shell-v1',version:'480984',files:Object.fromEntries(Object.entries(contents).map(([k,v])=>[k,sha(v)]))};
 await test('shell mismatched release rejects installation before activation',async()=>{shell={...contents,'version.json':JSON.stringify({...release,version:'4809'})};await assert.rejects(install(),/release mismatch/);assert.equal(skips,0)});
 await test('shell corrupt hash rejects installation before activation',async()=>{shell={...contents,'app.js':'tampered','version.json':JSON.stringify(release)};await assert.rejects(install(),/hash mismatch/);assert.equal(skips,0)});
 await test('valid shell installs after verifying all three required fixture files',async()=>{shell={...contents,'version.json':JSON.stringify(release)};await install();assert.equal(skips,1);const c=stores.get('pinetree-shell-%2FPineTree%2F-480984');assert.equal(await c.get(base+'index.html').clone().text(),contents['index.html']);shell=null});
 console.log('PASS '+n+' R6.1 worker mock checks');
})().catch(e=>{console.error(e);process.exit(1)});
