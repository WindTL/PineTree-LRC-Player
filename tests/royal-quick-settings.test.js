'use strict';
// Tests the real quick-menu module against a minimal mock of the base player's
// already installed quick settings hosts. Browser/device interaction is separate.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'themes/royal-flagship/refinement-f4.js'),'utf8');
const css=fs.readFileSync(path.join(root,'themes/royal-flagship/refinement-f4.css'),'utf8');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const baseCss=fs.readFileSync(path.join(root,'styles.css'),'utf8');
const targets=[['守護靈','rg-guardian'],['智慧氣候','rc-climate'],['背景顯示','rc-fit'],['舒適光影','rf-flagship'],['皇家音效','rf-sound'],['省電','rg-eco']];
const ids=new Map(),created=[],scrolls=[],opens=[],late=[];
class El{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.listeners={};this.attributes={};this.value='';this.className='';this.hidden=false;created.push(this);}
  set id(v){ids.set(v,this);this._id=v;}get id(){return this._id;}
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
  prepend(...children){for(const child of children)child.parentElement=this;this.children.unshift(...children);}
  after(child){const p=this.parentElement;child.parentElement=p;p.children.splice(p.children.indexOf(this)+1,0,child);}
  querySelector(s){return this.children.find(x=>'.'+x.className===s);}
  setAttribute(k,v){this.attributes[k]=v;}
  addEventListener(k,fn){this.listeners[k]=fn;}
  click(){this.listeners.click?.();}
  closest(){return this.section??this;}
  scrollIntoView(){scrolls.push(this.id);}
}
function element(tag,id,parent){const e=new El(tag);if(id)e.id=id;if(parent)parent.append(e);return e;}
const body=element('body');body.dataset={uiTheme:'royal-forest'};let immersive=false;body.classList={contains:s=>s==='immersive-active'&&immersive};
const bottom=element('div','bottom',body),regular=element('div','ptUiRegion-context',bottom);
const audio=element('div','immersive',body),footer=element('div','imFooter',audio),im=element('div','ptImQuickActions',footer);
const dialog=element('dialog','themeDialog',body),panel=element('fieldset','rg-settings',dialog);
const head=element('div',null,panel);head.className='rg-head';
for(const [,id] of targets){const section=element('section','section-'+id,panel),target=element('div',id,section);target.section=section;}
for(const id of ['themeOpen','imTheme'])element('button',id,body).addEventListener('click',()=>{dialog.open=true;opens.push(id);});
const document={body,readyState:'interactive',getElementById:id=>ids.get(id),createElement:tag=>new El(tag),querySelector:s=>s==='.app-shell .listen-extras'?regular:null};
vm.runInNewContext(src,{document,requestAnimationFrame:f=>f(),queueMicrotask:f=>late.push(f)});
late.forEach(f=>f());
assert.deepEqual(regular.children.map(x=>x.id),['rfQuickSettings']);
assert.deepEqual(im.children.map(x=>x.id),['rfImQuickSettings']);
assert.equal(bottom.children.length,1);assert.equal(audio.children.length,1);
assert.equal(created.filter(x=>x.className==='f4-quick').length,0);
for(const [select,themeButton,mode] of [[regular.children[0],'themeOpen',false],[im.children[0],'imTheme',true]]){
  immersive=mode;assert.equal(select.tagName,'SELECT');assert.equal(select.attributes['aria-label'],'四時幻境快捷設定');
  assert.deepEqual(select.children.map(o=>[o.textContent,o.value]),[['四時幻境',''],...targets]);assert(select.children[0].disabled&&select.children[0].selected);
  for(const [,target] of targets){
    for(let i=0;i<2;i++){dialog.open=false;select.value=target;select.listeners.change();assert.equal(opens.at(-1),themeButton);assert.equal(scrolls.at(-1),'section-'+target);assert.equal(select.value,'');}
  }
  body.dataset.uiTheme='forest-reading';const before=opens.length;dialog.open=false;select.value='rg-guardian';select.listeners.change();assert.equal(opens.length,before);assert.equal(dialog.open,false);body.dataset.uiTheme='royal-forest';
}
assert.match(css,/\.f4-quick-select\{display:none!important\}/);
assert.match(css,/body\[data-ui-theme="royal-forest"\] \.f4-quick-select\{\s*display:block!important/);
assert.match(baseCss,/body\.pt-ui-hide-context \.app-shell \.listen-extras\{display:none!important;\}/);
assert.match(baseCss,/#immersiveMode \.pt-im-quick-actions\[hidden\]\{display:none!important;\}/);
assert.match(app,/row\.append\(b,context\)/);
assert.match(app,/bar\.hidden=collapsed/);
assert.match(app,/id:'ptImQuickActions'/);
assert(!/\.f4-quick(?:\s|\{|,)/.test(css));
console.log('PASS Royal Quick Settings: both hosts, all six routes, repeat selection, theme isolation, native dropdown and collapse rules (fixture/static).');
