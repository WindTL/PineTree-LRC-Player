'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(name,'utf8');
const src=read('themes/royal-flagship/flagship.js');
const css=read('themes/royal-flagship/refinement-f4.css');
const html=read('index.html');
const ctx={document:{body:{dataset:{},style:{setProperty(){},removeProperty(){}}}},royal:()=>true};
vm.runInNewContext(src.slice(src.indexOf('const defaults='),src.indexOf('let config;'))+'let config;\n'+src.slice(src.indexOf('function applyComfort'),src.indexOf('function setFields'))+'this.set=v=>{config=valid(v);applyComfort()}',ctx);
for(const [input,style] of [[{},'classic'],[{mobileIcons:'bad'},'classic'],[{mobileIcons:'simple'},'simple'],[{mobileIcons:'classic'},'classic'],[{signature:false},'classic']]){
 ctx.set(input);assert.equal(ctx.document.body.dataset.rfMobileIcons,style);assert.equal(ctx.document.body.dataset.rfSignature,input.signature===false?'off':'on');
}
ctx.royal=()=>false;ctx.set({});assert.deepEqual(ctx.document.body.dataset,{});
assert.match(html,/id="rf-mobile-icons"><option value="simple">簡約<\/option><option value="classic">皇家金框/);
for(const ids of [['playBtn','imPlay'],['backBtn','imBack'],['aheadBtn','imAhead'],['prevBtn','imPrev'],['nextBtn','imNext']]){
 for(const id of ids){assert.ok(html.includes('id="'+id+'"'));assert.ok(css.includes('#'+id));}
}
assert.match(css,/\[data-playing="true"\]\{--phone-mask:var\(--pt-basic-pause\)/);
assert.match(css,/--phone-mask:var\(--pt-basic-play\)/);
assert.match(css,/\.im-transport\)>button::after\s*\{\s*content:none!important;display:none!important/);
assert.ok(css.indexOf('data-rf-mobile-icons="simple"')>css.indexOf('@media(max-width:850px)',css.indexOf('Reuse the base player')));
for(const name of ['play','pause','back'])assert.ok(read('themes/base-controls/standard-v4400.css').includes('--pt-basic-'+name+': url('));
new vm.Script(read('docs/royal-mobile.html').split('<script>')[1].split('</script>')[0]);
console.log('PASS mobile icon preference, Royal reading defaults, theme cleanup and transport CSS contracts');
