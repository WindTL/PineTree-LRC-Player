'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(name,'utf8');
const src=read('themes/royal-flagship/flagship.js');
const css=read('themes/royal-flagship/refinement-f4.css');
const html=read('index.html');
const ctx={document:{body:{dataset:{},style:{setProperty(){},removeProperty(){}}}},royal:()=>true};
vm.runInNewContext(src.slice(src.indexOf('const defaults='),src.indexOf('let config;'))+'let config;\n'+src.slice(src.indexOf('function applyComfort'),src.indexOf('function setFields'))+'this.set=v=>{config=valid(v);applyComfort()}',ctx);
// The cross-device selector supersedes the old phone-only preference.
for(const [input,style] of [[{},'gem'],[{mobileIcons:'classic'},'gem'],[{mobileIcons:'simple'},'gem'],[{transportIcons:'bad'},'gem'],[{transportIcons:'simple'},'simple'],[{transportIcons:'classic'},'classic'],[{signature:false},'gem']]){
 ctx.set(input);assert.equal(ctx.document.body.dataset.rfTransport,style);assert.equal(ctx.document.body.dataset.rfSignature,input.signature===false?'off':'on');
}
ctx.royal=()=>false;ctx.set({});assert.deepEqual(ctx.document.body.dataset,{});
assert.ok(html.includes('id="rf-transport-icons"><option value="gem">皇家寶石</option><option value="classic">皇家金框</option><option value="simple">簡約</option>'));
const files=JSON.parse(read('version.json')).files;
const mapping=read('themes/royal-flagship/signature-r6.css');
const lighting=css.slice(css.indexOf('/* F7.8.'),css.indexOf('/* Reuse the base player'));
assert.doesNotMatch(lighting,/forest-reading|--rf-icon\s*:|scaleX\(/);
assert.match(lighting,/background-image:url\('\.\/shield-light\.svg'\),var\(--rf-icon\)/);
assert.match(lighting,/background-blend-mode:screen,normal/);
for(const art of ['play','pause','prev','next','back','ahead']){
 const path='themes/royal-flagship/signature-r6/'+art+'.webp';
 assert.ok(mapping.includes('./signature-r6/'+art+'.webp'),art);
 assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path)).digest('hex'),files[path],art);
}
assert.match(mapping,/\[data-playing="true"\]\{--rf-icon:url\("\.\/signature-r6\/pause\.webp"\)/);
// The theme chooser emblem must remain visible in every current theme and
// with Royal Signature off; only the picker badge is globally scoped.
const badgeRule=mapping.match(/^#themeDialog \.flagship-options \.flagship-preset\.rg-preset>i\{([^}]+)\}/m);
assert.ok(badgeRule,'missing theme-independent Royal picker badge');
assert.match(badgeRule[1],/background:transparent url\('\.\/signature-r6\/crest\.webp'\) center\/contain no-repeat!important/);
assert.match(html,/<button class="theme-preset art-preset flagship-preset rg-preset"[^>]*data-ui-theme="royal-forest"[^>]*><i aria-hidden="true"><\/i>/);
assert.match(html,/<link rel="stylesheet" href="\.\/themes\/royal-flagship\/signature-r6\.css\?v=480981">/);
const crestPath='themes/royal-flagship/signature-r6/crest.webp';
assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(crestPath)).digest('hex'),files[crestPath]);
assert.ok(files['themes/royal-flagship/shield-light.svg']);
for(const ids of [['playBtn','imPlay'],['backBtn','imBack'],['aheadBtn','imAhead'],['prevBtn','imPrev'],['nextBtn','imNext']]){
 for(const id of ids){assert.ok(html.includes('id="'+id+'"'));assert.ok(css.includes('#'+id));}
}
assert.match(css,/\[data-playing="true"\]\{--phone-mask:var\(--pt-basic-pause\)/);
assert.match(css,/--phone-mask:var\(--pt-basic-play\)/);
assert.match(css,/\.im-transport\)>button::after\s*\{\s*content:none!important;display:none!important/);
assert.ok(css.includes('data-rf-transport="simple"'));
for(const name of ['play','pause','back'])assert.ok(read('themes/base-controls/standard-v4400.css').includes('--pt-basic-'+name+': url('));
new vm.Script(read('docs/royal-mobile.html').split('<script>')[1].split('</script>')[0]);
console.log('PASS Royal transport preference, gem artwork and masks, theme cleanup and transport CSS contracts');
