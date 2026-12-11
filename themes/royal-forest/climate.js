'use strict';
// Royal Forest independently stored settings and offline vector scenery.
function ptRoyalSettings(raw){
 const d={mode:'auto',time:'night',weather:'snow',season:'winter',transition:20,motion:30,eco:true,animal:true,firefly:true,sound:true,city:{name:'Toronto, Canada',lat:43.65,lon:-79.38}};
 const x=raw&&typeof raw==='object'?raw:{},pick=(v,a,f)=>a.includes(v)?v:f,flag=k=>typeof x[k]==='boolean'?x[k]:d[k],c=x.city;
 return {mode:pick(x.mode,['auto','manual'],d.mode),time:pick(x.time,['dawn','day','dusk','night'],d.time),weather:pick(x.weather,['clear','cloud','mist','rain','snow','storm'],d.weather),season:pick(x.season,['spring','summer','autumn','winter'],d.season),transition:pick(Number(x.transition),[5,10,20,30,60],20),motion:Number.isFinite(x.motion)?Math.max(0,Math.min(100,x.motion)):30,eco:flag('eco'),animal:flag('animal'),firefly:flag('firefly'),sound:flag('sound'),city:c&&typeof c.name==='string'&&c.name.trim()&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)&&Math.abs(c.lat)<=90&&Math.abs(c.lon)<=180?{name:c.name.slice(0,120),lat:Math.round(c.lat*100)/100,lon:Math.round(c.lon*100)/100}:d.city};
}

function ptRoyalSeason(month,lat){const m=(month+(lat<0?6:0)-1)%12+1;return m>=3&&m<=5?'spring':m>=6&&m<=8?'summer':m>=9&&m<=11?'autumn':'winter';}

function ptRoyalWeather(code){return [95,96,99].includes(code)?'storm':ptClimateWeather(code);}

function ptRoyalPick(settings,cache,now,localHour,localMonth){
 const fresh=cache&&Number.isFinite(cache.at)&&cache.at<=now&&now-cache.at<10800?cache:null;
 if(settings.mode==='manual')return {time:settings.time,weather:settings.weather,season:settings.season,source:'手動設定'};
 let hour=localHour,month=localMonth;
 try{const zone=fresh?.zone||(settings.city.name==='Toronto, Canada'?'America/Toronto':null);if(zone){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,hourCycle:'h23',hour:'2-digit',month:'numeric'}).formatToParts(new Date(now*1000));hour=Number(parts.find(p=>p.type==='hour').value);month=Number(parts.find(p=>p.type==='month').value);}}catch(_){}
 return {time:ptClimateLight(now,fresh?.days,fresh?.zone,hour),weather:fresh?.kind||'clear',season:ptRoyalSeason(month,settings.city.lat),source:fresh?'城市天氣 · '+new Date(fresh.at*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'離線 · 時間與季節推算，天氣未知（晴朗畫面）'};
}

function ptRoyalSound(scene){return scene.weather==='rain'||scene.weather==='storm'?'rain':scene.weather==='snow'||scene.time==='night'?'campfire':scene.weather==='mist'?'brown':'stream';}

function ptRoyalMotion(settings,hidden,reduced,globalMotion){return !hidden&&!reduced&&globalMotion&&settings.motion>0;}

function ptRoyalScene(t,w,s){
 const times={dawn:['#28485d','#f7b86b','#fce5b3','#619e9a'],day:['#397eaa','#bde9ce','#fff5c8','#208c87'],dusk:['#30254a','#e87845','#ffce79','#895e65'],night:['#061328','#254d68','#ffe2a0','#184c59']};
 const seasons={spring:['#174738','#37725a','#91b476','#d7e6a0'],summer:['#082f2d','#1d5b46','#5d9650','#b9d36d'],autumn:['#3c2827','#815134','#c48139','#e4b453'],winter:['#17313d','#456273','#9db7c2','#d5e6ed']};
 const snowy=w==='snow'||s==='winter',palette=seasons[snowy?'winter':s],p=times[t],dim=['cloud','mist','rain','storm'].includes(w),sky=dim?(w==='storm'?'#172736':'#47616b'):p[0],horizon=dim?(w==='mist'?'#b8c6c3':'#748b92'):p[1],sun=t==='night'?83:60,sy=t==='day'?105:t==='night'?145:330,sx=t==='dawn'?340:t==='dusk'?1070:850;
 let seed=92871;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 const defs='<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="'+sky+'"/><stop offset=".65" stop-color="'+horizon+'"/><stop offset="1" stop-color="'+palette[1]+'"/></linearGradient><linearGradient id="lake" x2="0" y2="1"><stop stop-color="'+horizon+'"/><stop offset=".25" stop-color="'+p[3]+'"/><stop offset="1" stop-color="'+palette[0]+'"/></linearGradient><radialGradient id="glow"><stop stop-color="'+p[2]+'" stop-opacity=".75"/><stop offset="1" stop-color="'+p[2]+'" stop-opacity="0"/></radialGradient><linearGradient id="vignette" x2="0" y2="1"><stop stop-color="#011b22" stop-opacity=".06"/><stop offset="1" stop-color="#020d15" stop-opacity=".38"/></linearGradient><filter id="soft"><feGaussianBlur stdDeviation="8"/></filter><filter id="fog"><feGaussianBlur stdDeviation="17"/></filter><clipPath id="water"><path d="M0 545 Q400 490 720 520 T1440 540 V900H0Z"/></clipPath></defs>';
 let out='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">'+defs+'<rect width="1440" height="900" fill="url(#sky)"/>';
 if(t==='night'&&!dim)for(let i=0;i<95;i++)out+='<circle cx="'+Math.round(rnd()*1440)+'" cy="'+Math.round(rnd()*360)+'" r="'+(.35+rnd()*1.3).toFixed(1)+'" fill="#fff5d1" opacity="'+(.25+rnd()*.6).toFixed(2)+'"/>';
 if(!dim||w==='mist'){out+='<circle cx="'+sx+'" cy="'+sy+'" r="'+sun*3.3+'" fill="url(#glow)"/><circle cx="'+sx+'" cy="'+sy+'" r="'+sun+'" fill="'+p[2]+'" opacity="'+(dim?.44:.96)+'"/>';if(t==='night')for(let i=0;i<11;i++){const x=sx+(rnd()-.5)*sun*1.1,y=sy+(rnd()-.5)*sun*1.1;out+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(4+rnd()*15).toFixed(1)+'" fill="#cbaa70" opacity=".15"/>';}}
 for(let l=0;l<3;l++){let d='M0 540 V'+(330+l*47);for(let x=0;x<=1440;x+=90)d+=' L'+x+' '+Math.round(255+l*65+rnd()*130);d+=' V550Z';out+='<path d="'+d+'" fill="'+palette[l===0?2:1]+'" opacity="'+(.32+l*.17)+'"/>';}
 const tree=(x,y,h,color,snow)=>{let r='<g transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+')"><path d="M-2 0 L0 -'+h+' L3 0Z" fill="'+palette[0]+'"/>';for(let j=0;j<7;j++){const top=-h+j*h*.105,wide=h*(.07+j*.024),end=top+h*.32;r+='<path d="M0 '+top.toFixed(1)+' Q'+(-wide*.35).toFixed(1)+' '+(top+h*.18).toFixed(1)+' '+(-wide).toFixed(1)+' '+end.toFixed(1)+' Q0 '+(end-h*.055).toFixed(1)+' '+wide.toFixed(1)+' '+end.toFixed(1)+' Q'+(wide*.35).toFixed(1)+' '+(top+h*.18).toFixed(1)+' 0 '+top.toFixed(1)+'Z" fill="'+color+'"/>';if(snow)r+='<path d="M0 '+top.toFixed(1)+' Q'+(-wide*.4).toFixed(1)+' '+(top+h*.21).toFixed(1)+' '+(-wide*.9).toFixed(1)+' '+(end-4).toFixed(1)+' L0 '+(end-h*.14).toFixed(1)+' L'+(wide*.9).toFixed(1)+' '+(end-4).toFixed(1)+' Q'+(wide*.4).toFixed(1)+' '+(top+h*.21).toFixed(1)+' 0 '+top.toFixed(1)+'Z" fill="'+palette[3]+'" opacity=".72"/>';}return r+'</g>';};
 let far='';for(let i=0;i<94;i++){const x=i*16+rnd()*14,y=515+rnd()*35,h=65+rnd()*180;far+=tree(x,y,h,i%4?palette[1]:palette[2],snowy&&i%3===0);}
 out+='<g opacity="'+(w==='mist'?.45:.84)+'">'+far+'</g><path d="M0 545 Q400 490 720 520 T1440 540 V900H0Z" fill="url(#lake)"/><g clip-path="url(#water)" opacity="'+(snowy?.2:.28)+'" transform="translate(0 1060) scale(1 -1)" filter="url(#soft)">'+far+'</g>';
 if(!dim)out+='<ellipse cx="'+sx+'" cy="660" rx="125" ry="150" fill="url(#glow)" opacity=".48"/>';
 for(let i=0;i<155;i++){let y=535+rnd()*365,x=rnd()*1440,len=8+rnd()*125*(y-500)/400;out+='<path d="M'+x.toFixed(1)+' '+y.toFixed(1)+'h'+len.toFixed(1)+'" stroke="'+(snowy?'#d1e5eb':p[2])+'" stroke-width="'+(.5+rnd()*1.8).toFixed(1)+'" opacity="'+(.04+rnd()*.14).toFixed(2)+'"/>';}
 out+='<path d="M0 500 Q210 510 365 620 Q245 700 485 900H0Z M1440 495 Q1230 520 1100 610 Q1210 720 945 900H1440Z" fill="'+(snowy?palette[2]:palette[0])+'"/>';
 for(let i=0;i<35;i++){let side=i%2,x=side?1440-rnd()*330:rnd()*330,y=565+rnd()*345,h=130+rnd()*420;out+=tree(x,y,h,i%4===0?palette[1]:palette[0],snowy);}
 for(let i=0;i<65;i++){const x=rnd()<.5?rnd()*220:1220+rnd()*220,y=680+rnd()*220;out+='<path d="M'+x.toFixed(1)+' '+y.toFixed(1)+'q-8 -20 -4 -'+(10+rnd()*24).toFixed(1)+'m4 '+(10+rnd()*20).toFixed(1)+'l8 -15" fill="none" stroke="'+palette[2]+'" opacity=".65"/>';if(s==='spring'&&!snowy)out+='<circle cx="'+x.toFixed(1)+'" cy="'+(y-15).toFixed(1)+'" r="3" fill="#e4b5d3"/>';}
 if(w==='mist'||t==='dawn'||w==='rain'){for(let i=0;i<5;i++)out+='<ellipse cx="'+(180+i*285)+'" cy="'+(515+i%2*22)+'" rx="290" ry="'+(w==='mist'?42:15)+'" fill="#e2ece7" opacity="'+(w==='mist'?.25:.09)+'" filter="url(#fog)"/>';}
 if(w==='cloud'||w==='storm'||w==='rain')for(let i=0;i<11;i++)out+='<ellipse cx="'+(i*145)+'" cy="'+(75+rnd()*160)+'" rx="'+(130+rnd()*130)+'" ry="'+(22+rnd()*38)+'" fill="'+(w==='storm'?'#17222e':'#a7bac2')+'" opacity=".31" filter="url(#fog)"/>';
 if(w==='snow'||w==='rain'||w==='storm')for(let i=0;i<(w==='snow'?110:85);i++){let x=rnd()*1440,y=rnd()*900;if(w==='snow')out+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(.8+rnd()*3).toFixed(1)+'" fill="#fff" opacity=".45"/>';else out+='<path d="M'+x.toFixed(1)+' '+y.toFixed(1)+'l-5 20" stroke="#c3dde6" opacity=".21"/>';}
 return out+'<rect width="1440" height="900" fill="url(#vignette)"/></svg>';
}

function ptRoyalArtPack(raw){
 if(!raw||raw.format!=='pinetree-royal-art-v1'||!raw.scenes||typeof raw.scenes!=='object')return null;
 const scenes={},keys=Object.keys(raw.scenes);if(keys.length!==24)return null;
 let total=0;
 for(const t of ['dawn','day','dusk','night'])for(const w of ['clear','cloud','mist','rain','snow','storm']){
  const key=t+'/'+w,v=raw.scenes[key];
  if(typeof v!=='string'||v.length>900000||!/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)||!v.startsWith('data:image/webp;base64,UklGR'))return null;
  total+=v.length;if(total>8000000)return null;scenes[key]=v;
 }
 return {format:'pinetree-royal-art-v1',name:typeof raw.name==='string'?raw.name.slice(0,100):'Royal Forest Artwork',scenes};
}
function ptRoyalArtSelect(pack,scene){return pack?.scenes?.[scene.time+'/'+scene.weather]||null;}
function ptRoyalInstall(){
 if(document.getElementById('ptRoyalSettings'))return;
 const key='pinetree-royal-forest-v1',cacheKey='pinetree-royal-forest-cache-v1',root=document.body,dialog=$('themeDialog')?.querySelector('.dialog-inner');
 if(!dialog)return;
 let settings,cache=null,request=null,attempt=0,timer=null,suspended=false,cityRequest=null,sceneKey='',lastSound=null,wasActive=false,artPack=null,artRevision=0,artEpoch=0,artStarted=false,artMessage='SVG 離線備援';
 try{settings=ptRoyalSettings(JSON.parse(localStorage.getItem(key)||'null'));}catch(_){settings=ptRoyalSettings(null);}
 const cityKey=()=>settings.city.lat+','+settings.city.lon;
 function loadCache(){cache=null;try{const x=JSON.parse(localStorage.getItem(cacheKey)||'null');if(x?.key===cityKey()&&['clear','cloud','mist','rain','snow','storm'].includes(x.data?.kind))cache=x.data;}catch(_){}}
 loadCache();
 const active=()=>root.dataset.uiTheme==='royal-forest',visible=()=>!document.hidden&&!suspended,reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 const el=(tag,cls='',txt='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=txt;return x;};
 const box=el('section','sync-guide pt-royal-settings');box.id='ptRoyalSettings';box.append(el('strong','','👑 四時幻境 · 智慧氣候'));
 const status=el('p','dialog-note'),city=el('p','dialog-note'),note=el('p','dialog-note','自動模式使用城市天氣；離線改用時間與季節。僅傳送約略城市座標，不使用 GPS。混音僅在前景播放時啟用，音量沿用音效控制。');box.append(status,city,note);
 const artStatus=el('p','dialog-note'),artFile=el('input','field'),artClear=el('button','btn btn-quiet','移除本機素材包'),artLabel=el('label','pt-royal-field','寫實背景素材包（JSON）');artFile.type='file';artFile.accept='.json,application/json';artFile.setAttribute('aria-label','匯入四時幻境寫實背景素材包');artLabel.append(artFile);artClear.type='button';box.append(artLabel,artStatus,artClear);
 const artCacheName='pinetree-royal-art-v1-'+encodeURIComponent(new URL('./',document.baseURI).pathname),artURL=new URL('./themes/royal-forest/art-pack.local.json',document.baseURI).href,bundledURL=new URL('./themes/royal-forest/art-pack.json',document.baseURI).href;
 async function readArt(response){if(!response?.ok)return null;const txt=await response.text();if(txt.length>8100000)return null;return ptRoyalArtPack(JSON.parse(txt));}
 function applyArt(pack,message){artPack=pack;artMessage=message;artRevision++;sceneKey='';schedule();}
 async function loadArt(){if(artStarted)return;artStarted=true;const epoch=++artEpoch;
  try{if('caches' in window){const c=await caches.open(artCacheName),local=await readArt(await c.match(artURL));if(epoch!==artEpoch)return;if(local){applyArt(local,'本機寫實素材 · 24 場景');return;}}}catch(_){}
  try{const pack=await readArt(await fetch(bundledURL,{credentials:'same-origin'}));if(epoch!==artEpoch)return;if(pack)applyArt(pack,'內建寫實素材 · 24 場景');}catch(_){}
 }
 artFile.addEventListener('change',async()=>{const file=artFile.files?.[0];artFile.value='';if(!file||!active())return;const epoch=++artEpoch;artStarted=true;
  try{if(file.size>8100000)throw Error('檔案過大');const pack=ptRoyalArtPack(JSON.parse(await file.text()));if(!pack)throw Error('素材格式不正確');
   for(const v of Object.values(pack.scenes)){if(epoch!==artEpoch)return;const im=new Image();im.src=v;await im.decode();if(im.naturalWidth<1||im.naturalHeight<1)throw Error('無效圖像');}
   if(epoch!==artEpoch)return;let persisted=false;try{if('caches' in window){const c=await caches.open(artCacheName);if(epoch!==artEpoch)return;await c.put(artURL,new Response(JSON.stringify(pack),{headers:{'Content-Type':'application/json'}}));persisted=true;}}catch(_){}
   if(epoch===artEpoch)applyArt(pack,persisted?'本機寫實素材 · 24 場景（已儲存）':'本次工作階段寫實素材 · 24 場景（儲存不可用）');
  }catch(e){if(epoch===artEpoch){artMessage='匯入失敗，原背景保留：'+e.message;artStatus.textContent=artMessage;}}
 });
 artClear.addEventListener('click',async()=>{const epoch=++artEpoch;try{if('caches' in window){const c=await caches.open(artCacheName);await c.delete(artURL);}}catch(_){}if(epoch!==artEpoch)return;artStarted=false;applyArt(null,'SVG 離線備援');});
 const controls={};
 function field(k,label,options){const row=el('label','pt-royal-field',label),x=el('select','field');x.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option','',t);o.value=v;x.append(o);}x.value=String(settings[k]);x.addEventListener('change',()=>{settings[k]=k==='transition'?Number(x.value):x.value;changed();});row.append(x);box.append(row);controls[k]=x;}
 field('mode','場景模式',[['auto','智慧自動'],['manual','手動控制']]);
 field('time','時間光影',[['dawn','晨曦'],['day','日間'],['dusk','黃昏'],['night','月夜']]);
 field('weather','森林天氣',[['clear','晴朗'],['cloud','多雲'],['mist','薄霧'],['rain','細雨'],['snow','飄雪'],['storm','雷雨']]);
 field('season','四季',[['spring','春'],['summer','夏'],['autumn','秋'],['winter','冬']]);
 field('transition','過渡時間',[5,10,20,30,60].map(v=>[String(v),v+' 秒']));
 const intensity=el('label','pt-royal-field','動態強度'),range=el('input','field');range.type='range';range.min='0';range.max='100';range.step='5';range.value=settings.motion;const value=el('span','',settings.motion+'%');intensity.append(range,value);box.append(intensity);range.addEventListener('input',()=>{settings.motion=Number(range.value);value.textContent=settings.motion+'%';changed();});
 for(const [k,label] of [['eco','低耗電'],['animal','小松鼠'],['firefly','螢火蟲'],['sound','自動環境音']]){const l=el('label','pt-royal-check'),x=el('input');x.type='checkbox';x.checked=settings[k];l.append(x,document.createTextNode(label));box.append(l);x.addEventListener('change',()=>{settings[k]=x.checked;changed();});}
 const search=el('input','field');search.placeholder='搜尋城市，例如 Toronto';search.maxLength=80;search.setAttribute('aria-label','四時幻境城市搜尋');const find=el('button','btn btn-quiet','搜尋城市'),results=el('select','field'),apply=el('button','btn btn-quiet','選用城市'),refresh=el('button','btn btn-quiet','更新天氣');for(const b of [find,apply,refresh])b.type='button';results.hidden=apply.hidden=true;results.setAttribute('aria-label','城市搜尋結果');box.append(search,find,results,apply,refresh);dialog.append(box);
 let cities=[];
 find.addEventListener('click',async()=>{const q=search.value.trim();if(!q||!active())return;cityRequest?.abort();const c=new AbortController();cityRequest=c;const timeout=setTimeout(()=>c.abort(),10000);find.disabled=true;try{const p=new URLSearchParams({name:q,count:'6',language:'en'}),r=await fetch('https://geocoding-api.open-meteo.com/v1/search?'+p,{signal:c.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error();const data=await r.json();if(cityRequest!==c)return;cities=(data.results||[]).filter(x=>Number.isFinite(x.latitude)&&Number.isFinite(x.longitude)).map(x=>ptRoyalSettings({city:{name:[x.name,x.admin1,x.country].filter(Boolean).join(', '),lat:x.latitude,lon:x.longitude}}).city);results.replaceChildren();cities.forEach((x,i)=>{const o=el('option','',x.name);o.value=i;results.append(o);});results.hidden=apply.hidden=!cities.length;if(!cities.length)city.textContent='未找到城市，原設定不變。';}catch(_){if(cityRequest===c)city.textContent='城市搜尋失敗，原設定不變。';}finally{clearTimeout(timeout);if(cityRequest===c){cityRequest=null;find.disabled=false;}}});
 apply.addEventListener('click',()=>{const c=cities[Number(results.value)];if(!c)return;stop();settings.city=c;attempt=0;loadCache();results.hidden=apply.hidden=true;changed();});
 refresh.addEventListener('click',()=>{attempt=0;fetchClimate(true);});
 const hosts=[document.querySelector('.reader'),document.querySelector('#immersiveMode .im-background')].filter(Boolean).map(host=>{const layer=el('div','pt-royal-layer');layer.setAttribute('aria-hidden','true');const imgs=[el('img','pt-royal-scene'),el('img','pt-royal-scene')];for(const img of imgs){img.alt='';img.draggable=false;layer.append(img);}const fx=el('div','pt-royal-effects');for(let i=0;i<7;i++){const fly=el('i','pt-royal-fly');fly.style.setProperty('--x',(12+i*12)+'%');fly.style.setProperty('--y',(42+(i*13)%45)+'%');fly.style.setProperty('--delay',(-i*2.7)+'s');fx.append(fly);}const precipitation=el('div','pt-royal-precipitation');for(let i=0;i<12;i++){const drop=el('i','pt-royal-drop');drop.style.setProperty('--x',((i*31+7)%100)+'%');drop.style.setProperty('--delay',(-i*.63)+'s');precipitation.append(drop);}fx.append(precipitation);const animal=el('img','pt-royal-animal');animal.src='./themes/forest-reading/assets/squirrel-running.webp';animal.alt='';fx.append(animal);layer.append(fx);host.prepend(layer);return {layer,imgs,index:0,generation:0};});
 function setScene(h,uri,instant,fallback){const next=1-h.index,img=h.imgs[next],generation=++h.generation;let loaded=false;img.onload=()=>{if(loaded||generation!==h.generation||!active())return;loaded=true;h.layer.dataset.ready='true';img.style.transitionDuration=instant?'0s':'';h.imgs[h.index].style.transitionDuration=instant?'0s':'';img.classList.add('pt-royal-current');h.imgs[h.index].classList.remove('pt-royal-current');h.index=next;};img.onerror=()=>{if(generation!==h.generation)return;if(fallback&&img.src!==fallback){img.onerror=null;img.src=fallback;}else sceneKey='';};img.src=uri;if(img.complete&&img.naturalWidth)img.onload();}
 function sync(){const on=active();box.hidden=!on;artStatus.textContent=artMessage;if(on&&visible())loadArt();const now=new Date(),sel=ptRoyalPick(settings,cache,now.getTime()/1000,now.getHours(),now.getMonth()+1);for(const k of ['time','weather','season'])controls[k].disabled=settings.mode==='auto';refresh.disabled=settings.mode!=='auto';city.textContent='天氣城市：'+settings.city.name;status.textContent=({dawn:'晨曦',day:'日間',dusk:'黃昏',night:'月夜'})[sel.time]+' · '+({clear:'晴朗',cloud:'多雲',mist:'薄霧',rain:'細雨',snow:'飄雪',storm:'雷雨'})[sel.weather]+' · '+({spring:'春',summer:'夏',autumn:'秋',winter:'冬'})[sel.season]+' · '+sel.source;
  const motion=on&&ptRoyalMotion(settings,!visible(),reduce.matches,state.themeMotion),nextSound=on&&visible()&&settings.sound?ptRoyalSound(sel):null;
  if(on){root.dataset.ptRoyalTime=sel.time;root.dataset.ptRoyalWeather=sel.weather;root.dataset.ptRoyalSeason=sel.season;root.dataset.ptRoyalArt=artPack?'photo':'vector';root.dataset.ptRoyalMotion=motion?'on':'off';root.dataset.ptRoyalEco=settings.eco?'on':'off';root.dataset.ptRoyalAnimal=settings.animal&&['clear','cloud','mist'].includes(sel.weather)&&sel.time!=='night'?'on':'off';root.dataset.ptRoyalFirefly=settings.firefly&&(sel.time==='night'||sel.time==='dusk')&&sel.weather!=='storm'&&sel.weather!=='rain'&&sel.weather!=='snow'?'on':'off';root.style.setProperty('--pt-royal-duration',settings.transition+'s');root.style.setProperty('--pt-royal-intensity',String(settings.motion/100));root.style.setProperty('--pt-royal-animal-duration',(70+(100-settings.motion)*.8+(settings.eco?35:0))+'s');
   const id=[sel.time,sel.weather,sel.season,artRevision].join('/');if(visible()&&(sceneKey!==id||!wasActive)){const vector='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(ptRoyalScene(sel.time,sel.weather,sel.season)),photo=ptRoyalArtSelect(artPack,sel);for(const h of hosts)setScene(h,photo||vector,!wasActive||reduce.matches||!state.themeMotion,photo?vector:null);sceneKey=id;}
  }else if(wasActive){for(const k of ['ptRoyalTime','ptRoyalWeather','ptRoyalSeason','ptRoyalArt','ptRoyalMotion','ptRoyalEco','ptRoyalAnimal','ptRoyalFirefly'])delete root.dataset[k];for(const k of ['--pt-royal-duration','--pt-royal-intensity','--pt-royal-animal-duration'])root.style.removeProperty(k);sceneKey='';}
  if(nextSound!==lastSound){lastSound=nextSound;if(nextSound)root.dataset.ptRoyalSound=nextSound;else delete root.dataset.ptRoyalSound;try{ptMixStop('四時幻境環境音變更');if(visible())ptMixStart();}catch(_){}}
  wasActive=on;
 }
 function stop(){request?.abort();request=null;if(timer!==null)clearTimeout(timer);timer=null;}
 async function fetchClimate(force=false){if(!active()||!visible()||settings.mode!=='auto'||request)return;const now=Date.now();if(!force&&((cache&&cache.at<=now/1000&&now/1000-cache.at<1800)||now-attempt<300000))return;attempt=now;const c=new AbortController(),k=cityKey();request=c;const timeout=setTimeout(()=>c.abort(),10000);try{const p=new URLSearchParams({latitude:String(settings.city.lat),longitude:String(settings.city.lon),current:'weather_code',daily:'sunrise,sunset',timezone:'auto',timeformat:'unixtime',forecast_days:'2'}),r=await fetch('https://api.open-meteo.com/v1/forecast?'+p,{signal:c.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error();const data=await r.json(),decoded=ptClimateDecode(data,Date.now()/1000);if(!decoded)throw Error();if(request!==c||k!==cityKey()||!active()||!visible()||settings.mode!=='auto')return;decoded.kind=ptRoyalWeather(data.current.weather_code);cache=decoded;try{localStorage.setItem(cacheKey,JSON.stringify({key:k,data:decoded}));}catch(_){} }catch(_){}finally{clearTimeout(timeout);if(request===c){request=null;sync();}}}
 function schedule(){sync();if(!active()||!visible()){stop();cityRequest?.abort();return;}if(settings.mode==='manual'){stop();return;}fetchClimate();if(timer===null)timer=setTimeout(()=>{timer=null;schedule();},60000);}
 function changed(){try{localStorage.setItem(key,JSON.stringify(settings));}catch(_){}if(settings.mode==='manual')stop();schedule();}
 document.addEventListener('visibilitychange',schedule);window.addEventListener('pagehide',()=>{suspended=true;schedule();});window.addEventListener('pageshow',()=>{suspended=false;schedule();});if(reduce.addEventListener)reduce.addEventListener('change',schedule);else reduce.addListener(schedule);
 new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['data-ui-theme','data-theme-motion','data-pt-eco']});schedule();
}
