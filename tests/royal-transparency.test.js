'use strict';
// Exercise the production preference migration and the manual/automatic rules.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('themes/royal-bridge/parity.js','utf8');
function section(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert(i>=0 && j>i);
  return source.slice(i,j);
}
const logic=section('const key=','function transparencyFields')+
  section('function saveSettings()', 'for(const id of transparencyIds)')+
  section('function alpha()', 'function paint()');
let stored='{"smart":false,"opacity":46,"magic":false,"wildlife":true}';
const classes=new Set();
const load=()=>vm.runInNewContext(logic+'({alpha,updateTransparency,view})',{
  localStorage:{getItem:()=>stored,setItem:(_,value)=>{stored=value;}},
  body:{classList:{contains:k=>classes.has(k)}},royal:()=>true,
  c:{sampleSubtitle:()=>1},syncControls(){},paint(){}
});
const prefs=load();
assert.equal(prefs.alpha(),.46);
assert.equal(prefs.view().panel,50);
prefs.updateTransparency('smart',true);
assert.equal(prefs.alpha(),.88);
prefs.updateTransparency('panel',100);
assert.equal(prefs.view().smart,true);
prefs.updateTransparency('opacity',100);
assert.equal(prefs.alpha(),0);
assert.equal(prefs.view().smart,false);
classes.add('lyrics-maximized');
assert.equal(prefs.alpha(),0);
assert.equal(prefs.view().smart,false);
assert.equal(prefs.view().panel,0);
prefs.updateTransparency('opacity',0);
prefs.updateTransparency('panel',35);
classes.clear();
classes.add('immersive-active');
// Immersive opens directly in the full caption profile.
assert.equal(load().alpha(),1);
assert.equal(load().view().panel,65);
classes.clear();
assert.equal(load().alpha(),0);
classes.add('immersive-active');
assert.equal(JSON.parse(stored).magic,false);
assert.equal(JSON.parse(stored).wildlife,true);
stored='{"opacity":-12,"panel":"bad","full":{"opacity":110,"panel":-20}}';
assert.equal(load().alpha(),1);
assert.equal(load().view().panel,0);
classes.clear();
assert.equal(load().view().opacity,0);
assert.equal(load().view().panel,50);
console.log('PASS transparency bounds, legacy settings, shared full captions and independent normal view');
