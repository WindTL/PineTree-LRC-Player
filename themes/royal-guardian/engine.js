/* Royal Guardian Engine F7.17 — presentation only; never controls audio. */
(()=>{
'use strict';
const KEY='pinetree-royal-guardian-local-v1', THEME='royal-forest';
const defaults={enabled:true,guardian:'A',season:'auto',speed:'balanced',mobileHeight:64,desktopHeight:80,progressLayout:'compact',chronosMode:'static',chronosModeRevision:1,eco:false};
const cycles={slow:2400,balanced:1800,dynamic:1200},sizes=[32,48,64,80,96];
const $=id=>document.getElementById(id),catalog=window.RoyalGuardianCatalog;
const media=matchMedia('(prefers-reduced-motion: reduce)'), mobile=matchMedia('(max-width: 720px)');
function validate(v={}){v=v&&typeof v==='object'?v:{};return {enabled:typeof v.enabled==='boolean'?v.enabled:defaults.enabled,guardian:['A','B','C','D'].includes(v.guardian)?v.guardian:'A',season:['auto','SP','SU','AU','WI'].includes(v.season)?v.season:'auto',speed:Object.prototype.hasOwnProperty.call(cycles,v.speed)?v.speed:'balanced',mobileHeight:sizes.includes(Number(v.mobileHeight))?Number(v.mobileHeight):64,desktopHeight:sizes.includes(Number(v.desktopHeight))?Number(v.desktopHeight):80,progressLayout:v.progressLayout==='full'?'full':'compact',chronosMode:['clock','ornamental','static'].includes(v.chronosMode)?v.chronosMode:defaults.chronosMode,chronosModeRevision:defaults.chronosModeRevision,eco:v.eco===true};}
// F7.14: restore the exact F7.12 original art once on upgrade; keep every other
// stored setting. Explicit mode selections made after this migration persist.
function loadConfig(raw){const v=raw&&typeof raw==='object'?raw:{};return validate(v.chronosModeRevision===defaults.chronosModeRevision?v:{...v,chronosMode:defaults.chronosMode});}
let config;try{const raw=JSON.parse(localStorage.getItem(KEY)||'{}');config=loadConfig(raw);if(raw?.chronosModeRevision!==defaults.chronosModeRevision){localStorage.setItem(KEY,JSON.stringify(config));}}catch(_){config=config||validate();}
const mounts=[['seekScene','seekBar'],['imProgressScene','imSeek']].map(([sid,rid])=>{const scene=$(sid), range=$(rid),cv=document.createElement('canvas');cv.className='rg-canvas';cv.hidden=true;cv.setAttribute('aria-hidden','true');const halo=document.createElement('span');halo.className='rg-chronos-halo';halo.hidden=true;halo.setAttribute('aria-hidden','true');const dial=document.createElement('span');dial.className='rg-chronos-dial';dial.hidden=true;dial.setAttribute('aria-hidden','true');for(const cl of ['rg-chronos-hour','rg-chronos-minute','rg-chronos-hub']){const hand=document.createElement('i');hand.className=cl;dial.append(hand);}scene.append(cv,halo,dial);return {scene,range,cv,halo,dial,ctx:cv.getContext('2d'),frame:-1};});
let active=null, pending=null, failed=null, token=0, raf=0, elapsed=0, last=null, shown=-1, drawCount=0, observer, resizeObserver, lastTheme=false, disposed=false, suspended=false, tickCount=0, renderCount=0;
const audio=$('audio');
let clockTimer=0,clockLastMinute=null;
function progressHeight(isMobile){const full=isMobile?config.mobileHeight:config.desktopHeight;return config.progressLayout==='full'?full:Math.min(full,isMobile?48:56);}
function progressScale(isMobile,visible,cropHeight,cropWidth,sceneWidth){const target=progressHeight(isMobile);return Math.min(target/visible,config.progressLayout==='compact'?(target+4)/cropHeight:Infinity,Math.max(0,(sceneWidth-4)/cropWidth));}
// Keep the 38×48 native thumb hit area and travel mapping. The centred
// original artwork is now 27×34.2; align the guardian to the reduced crown.
const watchHalfWidth=19,watchHalfHeight=17.1,watchRailHeight=40;
function watchX(trackLeft,trackWidth,p){const r=Math.min(watchHalfWidth,trackWidth/2);return trackLeft+r+Math.max(0,trackWidth-2*r)*p;}
function progressGeometry(item,scale,sceneWidth,trackLeft,trackWidth,trackTop,trackHeight,p){
 const [cx,cy,cr,cb]=item.crop,[ux,,ur,ub]=item.union;
 const width=(cr-cx)*scale,height=(cb-cy)*scale;
 const anchorX=((ux+ur)/2-cx)*scale,anchorY=(ub-cy)*scale;
 const x=watchX(trackLeft,trackWidth,p);
 const left=Math.min(Math.max(0,sceneWidth-width),Math.max(0,x-anchorX));
 const top=Math.max(0,trackTop+trackHeight/2-watchHalfHeight-1-anchorY);
 return {width,height,left,top,reserve:Math.ceil(anchorY+1+Math.max(0,watchHalfHeight-trackHeight/2)),x};
}
const monthFormat=new Intl.DateTimeFormat('en',{month:'numeric',timeZone:'America/Toronto'});
function season(){if(window.RoyalClimate)return window.RoyalClimate.effectiveSeason(config.season);if(config.season!=='auto')return config.season;const m=Number(monthFormat.format(new Date()));return m>=3&&m<=5?'SP':m>=6&&m<=8?'SU':m>=9&&m<=11?'AU':'WI';}
function royal(){return document.body.dataset.uiTheme===THEME;}
function desired(){return config.guardian+'-'+season();}
function motion(){return !suspended&&royal()&&config.enabled&&!document.hidden&&!config.eco&&!media.matches&&document.body.dataset.themeMotion!=='off'&&document.body.dataset.playing==='true'&&!audio.paused&&!audio.ended;}
function haloMotion(){return !suspended&&royal()&&!document.hidden&&!config.eco&&!media.matches&&document.body.dataset.themeMotion!=='off'&&document.body.dataset.playing==='true'&&!audio.paused&&!audio.ended;}
function dialMotion(){return config.chronosMode==='ornamental'&&haloMotion();}
// Device-local wall clock. One timeout per visible minute, independent of
// playback. No network, no per-second repaint, no timer while hidden.
function clockAngles(date){const m=date.getMinutes();return {hour:(date.getHours()%12)*30+m*.5,minute:m*6};}
function clockActive(){return !suspended&&royal()&&config.chronosMode==='clock'&&!document.hidden;}
function stopClock(){if(clockTimer)clearTimeout(clockTimer);clockTimer=0;clockLastMinute=null;}
function syncClock(){
 if(!clockActive()){stopClock();return;}
 if(clockTimer)return;
 const now=new Date(),a=clockAngles(now),minuteKey=now.getHours()*60+now.getMinutes();
 if(clockLastMinute!==minuteKey){clockLastMinute=minuteKey;for(const m of mounts){m.dial.style.setProperty('--rg-hour-angle',a.hour+'deg');m.dial.style.setProperty('--rg-minute-angle',a.minute+'deg');}}
 const delay=Math.max(25,60000-now.getSeconds()*1000-now.getMilliseconds()+25);
 clockTimer=setTimeout(()=>{clockTimer=0;syncClock();},delay);
}
function stop(){if(raf)clearTimeout(raf);raf=0;last=null;}
function hide(m){m.cv.hidden=true;m.scene.classList.remove('rg-active');m.frame=-1;if(window.RoyalAdaptiveEnergy?.inspect().config.shrinkCanvas&&(m.cv.width!==1||m.cv.height!==1)){m.cv.width=m.cv.height=1;}}
function hideDial(m){m.dial.hidden=true;m.dial.classList.remove('rg-chronos-spinning','rg-chronos-clock');}
function hideHalo(m){m.halo.hidden=true;m.halo.classList.remove('rg-halo-breathing');m.range.style.removeProperty('--rg-halo-fill');}
function hideAll(m){hide(m);hideDial(m);hideHalo(m);}
function renderDial(m){
 if(!m.scene.clientWidth||!m.range.getClientRects().length){hideDial(m);hideHalo(m);return;}
 const rect=m.scene.getBoundingClientRect(),track=m.range.getBoundingClientRect();
 if(!(track.width>0)){hideDial(m);hideHalo(m);return;}
 const center=watchX(track.left-rect.left,track.width,progress(m));
 const x=center+'px';
 const y=(track.top-rect.top+track.height/2)+'px';
 // Fill reaches the native thumb center even near 0% and 100%.
 // CSS-only breathing shares the existing playback/eco/visibility gates;
 // original static artwork, real-time hands and ornament modes remain independent.
 m.range.style.setProperty('--rg-halo-fill',((center-(track.left-rect.left))/track.width*100)+'%');
 m.halo.style.left=x;m.halo.style.top=y;m.halo.hidden=false;
 if(haloMotion())m.halo.classList.add('rg-halo-breathing');else m.halo.classList.remove('rg-halo-breathing');
 if(config.chronosMode==='static'){hideDial(m);return;}
 m.dial.style.left=x;m.dial.style.top=y;m.dial.hidden=false;
 if(config.chronosMode==='clock')m.dial.classList.add('rg-chronos-clock');else m.dial.classList.remove('rg-chronos-clock');
 if(dialMotion())m.dial.classList.add('rg-chronos-spinning');else m.dial.classList.remove('rg-chronos-spinning');
}
function status(text){const e=$('rg-status');if(e&&e.textContent!==text)e.textContent=text;}
function refreshControls(){const panel=$('rg-settings');panel.hidden=!royal();$('rg-enabled').checked=config.enabled;$('rg-guardian').value=config.guardian;$('rg-season').value=config.season;$('rg-speed').value=config.speed;$('rg-mobile').value=config.mobileHeight;$('rg-desktop').value=config.desktopHeight;$('rg-progress-layout').value=config.progressLayout;$('rg-eco').checked=config.eco;$('rg-chronos-mode').value=config.chronosMode;document.dispatchEvent(new CustomEvent('royalguardian:config'));}
function cancelLoad(){token++;if(pending){pending.img.onload=pending.img.onerror=null;pending.img.src='';pending=null;}}
function clear(keepDial=false){stop();cancelLoad();active=null;failed=null;shown=-1;elapsed=0;mounts.forEach(keepDial?hide:hideAll);}
function load(){const code=desired();if(active?.code===code){if(pending)cancelLoad();return;}if(pending?.code===code||failed===code)return;cancelLoad();const id=++token,item=catalog[code];if(!item){status('找不到資產');return;}const img=new Image();pending={code,img};status('載入 '+code+'…');
 const reject=()=>{if(id!==token)return;pending=null;failed=code;status('載入失敗：'+code+'；保留舊角色靜態或隱藏');render();};
 img.onerror=reject;img.onload=async()=>{try{if(img.decode)await img.decode();if(id!==token||!royal()||!config.enabled||suspended||document.hidden||desired()!==code)return;if(img.naturalWidth!==1024||img.naturalHeight!==640)throw Error('unexpected size');active={code,item,img};pending=null;failed=null;mounts.forEach(m=>m.frame=-1);status(code+' · '+item.version+' · '+cycles[config.speed]/1000+'s');render();schedule();}catch(_){reject();}};img.src=new URL(item.path,document.baseURI).href;
}
function frame(){if(config.eco||media.matches||document.body.dataset.themeMotion==='off')return 0;return Math.floor((elapsed%cycles[config.speed])/cycles[config.speed]*16)%16;}
function progress(m){const n=Number(m.range.value),max=Number(m.range.max)||1000;return Math.max(0,Math.min(1,Number.isFinite(n)?n/max:0));}
function render(){renderCount++;if(suspended||!royal()||document.hidden){mounts.forEach(hideAll);return;}const m=mounts[document.body.classList.contains('immersive-active')?1:0];mounts.filter(o=>o!==m).forEach(hideAll);if(!config.enabled||!active){hide(m);renderDial(m);return;}
 const {crop,union}=active.item;const w=crop[2]-crop[0],h=crop[3]-crop[1],visibleH=union[3]-union[1];
 const sceneW=m.scene.clientWidth;
 if(sceneW<=0||!m.range.getClientRects().length){hideAll(m);return;}
 const scale=progressScale(mobile.matches,visibleH,h,w,sceneW);if(scale<=0){hide(m);renderDial(m);return;}
 const reserve=progressGeometry(active.item,scale,sceneW,0,sceneW,0,watchRailHeight,0).reserve;
 m.scene.style.setProperty('--rg-reserve',reserve+'px');m.scene.classList.add('rg-active');
 const rect=m.scene.getBoundingClientRect(), track=m.range.getBoundingClientRect();
 const g=progressGeometry(active.item,scale,sceneW,track.left-rect.left,track.width,track.top-rect.top,track.height,progress(m));
 m.cv.style.width=g.width+'px';m.cv.style.height=g.height+'px';m.cv.style.left=g.left+'px';m.cv.style.top=g.top+'px';m.cv.hidden=false;renderDial(m);
 const f=(active.code!==desired())?0:frame();shown=f;if(m.cv.width!==w||m.cv.height!==h){m.cv.width=w;m.cv.height=h;m.frame=-1;}
 if(m.frame!==f){m.ctx.clearRect(0,0,w,h);m.ctx.drawImage(active.img,(f%4)*256+crop[0],Math.floor(f/4)*160+crop[1],w,h,0,0,w,h);m.frame=f;drawCount++;}
}
// One wake-up per sprite step, not every display refresh. A monotonic clock avoids catch-up bursts.
function schedule(){if(!raf&&motion()&&active&&active.code===desired()){if(last===null)last=performance.now();const step=cycles[config.speed]/16;raf=setTimeout(tick,Math.max(8,Math.ceil(step-(elapsed%step))+1));}}
function tick(){raf=0;if(!motion()){last=null;render();return;}const t=performance.now();tickCount++;if(last!==null)elapsed=(elapsed+Math.max(0,t-last))%cycles[config.speed];last=t;render();schedule();}
function releaseHidden(){if(window.RoyalAdaptiveEnergy?.enabled('releaseHidden')){active=null;failed=null;shown=-1;}}
function refresh(){if(disposed)return;syncClock();const isRoyal=royal();if(isRoyal!==lastTheme){lastTheme=isRoyal;refreshControls();if(!isRoyal){clear();return;}}if(!isRoyal)return;if(document.hidden||suspended){stop();if(pending)cancelLoad();releaseHidden();mounts.forEach(hideAll);return;}if(!config.enabled){clear(true);status('守護靈已停用');render();return;}if(!motion())stop();load();render();schedule();}
function configure(patch){const prev=config;config=validate({...config,...patch});if(prev.speed!==config.speed){stop();elapsed=elapsed/cycles[prev.speed]*cycles[config.speed];}if(prev.guardian!==config.guardian||prev.season!==config.season)failed=null;try{localStorage.setItem(KEY,JSON.stringify(config));}catch(_){}refreshControls();refresh();return {...config};}
const fields={'rg-enabled':['enabled',true],'rg-guardian':['guardian'],'rg-season':['season'],'rg-speed':['speed'],'rg-mobile':['mobileHeight'],'rg-desktop':['desktopHeight'],'rg-progress-layout':['progressLayout'],'rg-eco':['eco',true],'rg-chronos-mode':['chronosMode']};for(const [id,[k,check]] of Object.entries(fields))$(id).addEventListener('change',e=>configure({[k]:check?e.target.checked:e.target.value}));
observer=new MutationObserver(refresh);observer.observe(document.body,{attributes:true,attributeFilter:['data-ui-theme','data-playing','data-theme-motion','class']});
resizeObserver=new ResizeObserver(()=>{if(royal())render();});mounts.forEach(m=>{resizeObserver.observe(m.scene);m.range.addEventListener('input',()=>{if(royal())render();});m.range.addEventListener('change',()=>{if(royal())render();});});
for(const event of ['timeupdate','seeked','loadedmetadata','emptied','play','pause','ended','durationchange'])audio.addEventListener(event,refresh);
document.addEventListener('visibilitychange',refresh);document.addEventListener('royalenergy:change',()=>{if(royal())refresh();});window.addEventListener('pagehide',()=>{suspended=true;stop();stopClock();cancelLoad();releaseHidden();mounts.forEach(hideAll);});window.addEventListener('pageshow',()=>{suspended=false;refresh();});window.addEventListener('resize',refresh);for(const mq of [mobile,media]){if(mq.addEventListener)mq.addEventListener('change',refresh);else mq.addListener(refresh);}
// No guardian animation timer when paused or hidden; wall clock updates once per visible minute.
window.RoyalGuardianEngine=Object.freeze({configure,refresh,progressHeight,retry(){failed=null;refresh();},inspect(){return {config:{...config},theme:royal(),code:active?.code||null,pending:pending?.code||null,failed,frame:shown,running:!!raf,drawCount,tickCount,renderCount,scheduler:'frame-timer',visibleMounts:mounts.filter(m=>!m.cv.hidden).length,cycleMs:cycles[config.speed],haloBreathing:haloMotion(),chronosSpinning:dialMotion(),chronosClockRunning:!!clockTimer,chronosClockMode:config.chronosMode};}});
refreshControls();refresh();
})();
