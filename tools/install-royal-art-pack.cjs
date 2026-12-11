'use strict';
// Install the generated art pack into the preview branch, no automatic commit or push.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');process.chdir(root);
const branch=cp.execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim();
if(branch!=='feature/royal-forest-climate')throw Error('Switch to feature/royal-forest-climate first; main is protected.');
if(!process.argv[2])throw Error('Usage: node tools/install-royal-art-pack.cjs PATH_TO_PACK.json');
const raw=fs.readFileSync(path.resolve(process.argv[2]),'utf8');if(raw.length>8100000)throw Error('Pack too large');
const ctx=vm.createContext({input:JSON.parse(raw)});vm.runInContext(fs.readFileSync('themes/royal-forest/climate.js','utf8'),ctx);if(!vm.runInContext('ptRoyalArtPack(input)',ctx))throw Error('Invalid pack');
const asset='themes/royal-forest/art-pack.json',manifest=JSON.parse(fs.readFileSync('version.json','utf8'));
if(fs.existsSync(asset))throw Error('An art pack already exists; review before replacing.');
fs.writeFileSync(asset,raw);manifest.files[asset]=crypto.createHash('sha256').update(raw).digest('hex');fs.writeFileSync('version.json',JSON.stringify(manifest,null,2)+'\n');
console.log('Installed 24-scene pack in preview branch. Review git diff and run node tests/royal-forest-art-regression.cjs before committing. No push performed.');
