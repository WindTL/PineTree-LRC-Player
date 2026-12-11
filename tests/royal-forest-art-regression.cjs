'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('themes/royal-forest/climate.js','utf8'),ctx=vm.createContext({});
vm.runInContext(src,ctx);
const run=x=>vm.runInContext(x,ctx);
const scenes={};for(const t of ['dawn','day','dusk','night'])for(const w of ['clear','cloud','mist','rain','snow','storm'])scenes[t+'/'+w]="data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoBAAEAAUAmJaACdLoB+AADsAD+82mX/mwIGaH0wf+mkeNI8aR8poAA";
ctx.input={format:'pinetree-royal-art-v1',name:'test',scenes};
assert.equal(run('Object.keys(ptRoyalArtPack(input).scenes).length'),24);
assert.equal(run('ptRoyalArtSelect(ptRoyalArtPack(input),{time:"night",weather:"snow"})'),scenes['night/snow']);
assert.equal(run('ptRoyalArtSelect(null,{time:"night",weather:"snow"})'),null);
assert.equal(run('ptRoyalArtPack({...input,format:"wrong"})'),null);
assert.equal(run('ptRoyalArtPack({...input,scenes:{...input.scenes,"night/snow":"https://example.com"}})'),null);
assert.equal(run('ptRoyalArtPack({...input,scenes:{...input.scenes,"night/snow":"data:image/svg+xml;base64,AAAA"}})'),null);
assert.equal(run('ptRoyalArtPack({...input,scenes:{...input.scenes,"extra":"x"}})'),null);
assert.match(src,/ptRoyalArtSelect\(artPack,sel\)/);assert.match(src,/photo\?vector:null/);assert.match(src,/pinetree-royal-art-v1-/);assert.match(src,/im\.decode\(\)/);
const art='themes/royal-forest/art-pack.json';if(fs.existsSync(art)){ctx.input=JSON.parse(fs.readFileSync(art,'utf8'));assert.equal(run('Object.keys(ptRoyalArtPack(input).scenes).length'),24);const manifest=JSON.parse(fs.readFileSync('version.json','utf8'));assert.ok(manifest.files[art],'bundled pack must be hashed');}
console.log('PASS Royal Forest art: 24 required scenes, MIME safety, selection, SVG fallback, optional bundled asset manifest');
