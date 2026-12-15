/* PineTree 4.4.16: dynamically exercise chapter-end playback modes without audio/files. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8');
const begin=app.indexOf('async function handleTrackEnded(){');
const end=app.indexOf('function skipSeconds(n){',begin);
assert(begin>=0&&end>begin,'missing chapter-end transition');
const targetBegin=app.indexOf('function ptNextTarget('),targetEnd=app.indexOf('\nfunction ptNextInvalidate(',targetBegin);
assert(targetBegin>=0&&targetEnd>targetBegin,'missing next-target resolver');
const implementation=app.slice(targetBegin,targetEnd)+'\n'+app.slice(begin,end);
async function run(mode,{atLast=false,sleep=false,changed=false,hold=false,expired=false,tokenChanged=false,prepared=null}={}){
  const tracks=[{id:'first',book:'novel'},{id:'last',book:'novel'}],calls=[];
  const state={current:atLast?tracks[1]:tracks[0],playMode:mode,sleepEndChapter:sleep,loadingToken:1,sleepDeadline:expired?Date.now()-1000:0};
  const audio={ended:true},status={textContent:''};
  const context={
    state,audio,ptHSnapshot:hold?{}:null,document:{hidden:true},
    ptNextTake:(completed,target)=>prepared,ptRLog:()=>{},
    checkSleepTimer:()=>calls.push(['expired']),
    saveProgress:async done=>{calls.push(['saved',done]);if(changed)state.current={id:'other',book:'novel'};if(tokenChanged)state.loadingToken++;},
    stopSleepTimer:()=>calls.push(['sleep']),
    sortedBookTracks:()=>tracks,
    loadTrack:async(t,o)=>calls.push(['load',t.id,!!o.autoplay,!!o.restart,o.prepared]),
    drawChapterList:()=>calls.push(['redraw']),
    $:()=>status
  };
  vm.createContext(context);
  vm.runInContext(implementation+';globalThis.runEnded=handleTrackEnded;',context,{timeout:1000});
  await context.runEnded();
  return {calls,status:status.textContent};
}
(async()=>{
  let r=await run('sequence');
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='last'));
  r=await run('sequence',{atLast:true});
  assert(!r.calls.some(c=>c[0]==='load'));
  assert(r.status.includes('已播放完畢'));
  r=await run('repeat-one');
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='first'&&c[3]===true));
  r=await run('repeat-one',{atLast:true});
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='last'&&c[3]===true));
  r=await run('repeat-all',{atLast:true});
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='first'&&c[3]===true));
  r=await run('repeat-all');
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='last'));
  r=await run('repeat-one',{sleep:true});
  assert(r.calls.some(c=>c[0]==='sleep'));
  assert(!r.calls.some(c=>c[0]==='load'));
  r=await run('repeat-all',{atLast:true,sleep:true});
  assert(r.calls.some(c=>c[0]==='sleep'));
  assert(!r.calls.some(c=>c[0]==='load'));
  r=await run('repeat-one',{changed:true});
  assert(!r.calls.some(c=>c[0]==='load'));
  r=await run('repeat-all',{hold:true});
  assert(!r.calls.some(c=>c[0]==='load'||c[0]==='saved'),'hold must not advance or save completion');
  r=await run('repeat-all',{expired:true});
  assert(r.calls.some(c=>c[0]==='expired'));assert(!r.calls.some(c=>c[0]==='load'));
  r=await run('repeat-one',{tokenChanged:true});
  assert(!r.calls.some(c=>c[0]==='load'));
  const prepared={blob:'fixture'};r=await run('sequence',{prepared});
  assert(r.calls.some(c=>c[0]==='load'&&c[1]==='last'&&c[4]===prepared));
  console.log('PASS 13 playback-mode transitions and guards (original 9 plus hold, expiry, token race, prepared handoff)');
})().catch(error=>{console.error(error);process.exitCode=1;});
