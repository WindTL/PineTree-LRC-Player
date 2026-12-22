'use strict';
// Exercise the same DOM nodes across entry, exit, and switching themes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('themes/royal-bridge/parity.js','utf8');
const code=src.slice(src.indexOf('function installImmersiveDrawer()'),src.indexOf('const syncImmersiveDrawer='));
class Element {
  constructor(){this.children=[];this.style={};this.attrs={};this.events={};}
  get isConnected(){return this===root||!!this.parent?.isConnected;}
  append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n);}}
  remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}
  before(node){node.remove();node.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,node);}
  replaceWith(node){this.before(node);this.remove();}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,f){this.events[k]=f;}
  click(){this.events.click();}
  focus(){}
  matches(){return false;}
}
const root=new Element(),sheet=new Element(),lyrics=new Element(),document=new Element();
const ids={immersiveMode:root};
for(const id of ['imPlay','imProgressScene','ptImQuickToggle','ptImQuickActions','rfImmLandscape']){
  ids[id]=Object.assign(new Element(),{id});
}
root.querySelector=s=>s==='.im-screen'?sheet:lyrics;
document.createElement=document.createComment=()=>new Element();
document.querySelector=()=>null;
const {imPlay,imProgressScene,ptImQuickToggle:fold,ptImQuickActions:actions,rfImmLandscape}=ids;
root.append(sheet);
sheet.append(imProgressScene,imPlay,lyrics,fold,actions);
const original=[...sheet.children];
let royal=true,immersive=false;
const sync=vm.runInNewContext(code+'installImmersiveDrawer()',{
  $:id=>ids[id],document,royal:()=>royal,immersive:()=>immersive
});
for(const hidden of [false,true]){
  actions.hidden=hidden;
  immersive=royal=true;
  sync();
  const stage=root.children[0];
  assert.equal(stage.id,'rfImStage');
  assert.equal(stage.children[0],lyrics);
  assert.equal(stage.children[1].children[0].children[0],imPlay);
  assert.equal(stage.children.at(-1),imProgressScene);
  assert.equal(fold.attrs['aria-controls'],sheet.id);
  assert.equal(sheet.hidden,true);
  fold.click();sync();
  assert.equal(actions.hidden,false);
  assert.equal(sheet.hidden,false);
  assert.equal(fold.attrs['aria-expanded'],'true');
  let consumed=false;
  document.events.keydown({key:'Escape',stopImmediatePropagation(){consumed=true;}});
  assert(consumed&&sheet.hidden);
  fold.click();rfImmLandscape.click();
  assert.equal(lyrics.style.visibility,'hidden');
  if(hidden)immersive=false;else royal=false;
  sync();
  assert.deepEqual(sheet.children,original);
  assert.equal(root.children.length,1);
  assert.equal(actions.hidden,hidden);
  assert.equal(fold.attrs['aria-controls'],actions.id);
  assert.equal(lyrics.style.visibility,'');
}
console.log('PASS Royal drawer reuses live controls, resets on entry and restores other themes');
