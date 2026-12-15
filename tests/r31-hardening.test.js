'use strict';
const C=require('../themes/royal-forest/climate-core.js'),assert=require('node:assert/strict');
const t=C.CITIES.toronto,ms=Date.parse('2026-12-14T15:00Z'),m=C.MIN;let n=0;
const cfg={city:'toronto',mode:'auto',season:'auto',time:'auto',weather:'auto'};
const fixture=(now)=>{const sun=C.solar(now,t);return {current:{time:now/1000,weather_code:75,temperature_2m:-3},daily:{sunrise:[sun.rise/1000],sunset:[sun.set/1000]}}};
const storage=()=>{const data=new Map;return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),data}};
async function test(name,fn){await fn();console.log('PASS',name);n++}
(async()=>{
await test('reject future weather more than 30 minutes ahead',()=>{const f=fixture(ms);f.current.time+=31*60;assert.throws(()=>C.parse(f,t,ms));});
await test('freshly fetched but expired model timestamp cannot block refresh',async()=>{const st=storage();const old=C.parse(fixture(ms-359*m),t,ms);st.setItem('pinetree-royal-climate-cache-v1:toronto',JSON.stringify(old));let calls=0;const cl=C.client({storage:st,clock:()=>ms+2*m,fetcher:async()=>{calls++;return {ok:true,json:async()=>fixture(ms+2*m)}}});assert.equal(C.decide(cfg,ms+2*m,old).weather,'unknown');assert.equal((await cl.refresh('toronto')).state,'live');assert.equal(calls,1)});
await test('successful request cooldown cannot block refresh of expired weather',async()=>{let now=ms,calls=0;const cl=C.client({storage:storage(),clock:()=>now,fetcher:async()=>({ok:true,json:async()=>fixture(++calls===1?now-359*m:now)})});await cl.refresh('toronto');now+=2*m;assert.equal((await cl.refresh('toronto')).state,'live');assert.equal(calls,2)});
await test('cancel hanging request promptly; no late persistence or backoff',async()=>{const st=storage();let finish;const cl=C.client({storage:st,clock:()=>ms,timeout:1000,fetcher:()=>new Promise(r=>finish=r)});const p=cl.refresh('toronto');await Promise.resolve();cl.cancel('toronto');assert.equal((await p).state,'cancelled');finish({ok:true,json:async()=>fixture(ms)});await Promise.resolve();assert.equal(cl.read('toronto'),null);assert.equal(st.data.size,0);const second=cl.refresh('toronto');await Promise.resolve();finish({ok:true,json:async()=>fixture(ms)});assert.equal((await second).state,'live')});
await test('cancel only selected city',async()=>{const st=storage(),cl=C.client({storage:st,clock:()=>ms,fetcher:()=>new Promise(()=>{})});const a=cl.refresh('toronto'),b=cl.refresh('sydney');cl.cancel('toronto');assert.equal((await a).state,'cancelled');cl.cancel();assert.equal((await b).state,'cancelled')});
await test('clock rollback does not freeze debounce indefinitely',()=>{let g=C.gate({},'RF-002',ms);g=C.gate(g.state,'RF-005',ms-60*m);assert(!g.apply);g=C.gate(g.state,'RF-005',ms-50*m);assert(g.apply)});
await test('clock rollback bypasses obsolete fetch cooldown',async()=>{let now=ms,calls=0;const cl=C.client({storage:storage(),clock:()=>now,fetcher:async()=>{calls++;return {ok:true,json:async()=>fixture(now)}}});await cl.refresh('toronto');now-=60*m;assert.equal((await cl.refresh('toronto')).state,'live');assert.equal(calls,2)});
await test('recent fetch of old model data is labelled cached',()=>{const old=C.parse(fixture(ms-120*m),t,ms);assert.equal(C.decide(cfg,ms,old).source,'cached')});
console.log(`PASS ${n} hardening tests`);})().catch(e=>{console.error(e);process.exit(1)});
