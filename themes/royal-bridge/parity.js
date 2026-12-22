/* F5.4c: single-owner Royal presentation controls. Never calls audiobook transport. */
(()=>{'use strict';
const body=document.body,$=id=>document.getElementById(id),panel=$('rg-settings'),g=window.RoyalGuardianEngine,c=window.RoyalClimate,f=window.RoyalFlagship;
if(!panel||!g||!c||!f||window.RoyalFeatureParity)throw Error('F5.4c missing or duplicate Royal owner');
const royal=()=>body.dataset.uiTheme==='royal-forest';
// Retain the saved normal-view opacity. Full captions have a separate local
// preference, shared by the library reader and the immersive reader.
const key='pinetree-royal-parity-v1';
const percent=(v,fallback)=>Number.isFinite(v)?Math.round(Math.max(0,Math.min(100,v))):fallback;
function viewSettings(x,full){
  return {smart:typeof x?.smart==='boolean'?x.smart:!full,
    opacity:percent(x?.opacity,full?12:72),panel:percent(x?.panel,full?0:50)};
}
let saved;
try{saved=JSON.parse(localStorage.getItem(key));}catch(_){}
const cfg={...viewSettings(saved,false),full:viewSettings(saved?.full,true),
  magic:saved?.magic!==false,wildlife:saved?.wildlife===true};
const immersive=()=>body.classList.contains('immersive-active');
const maximized=()=>immersive()||body.classList.contains('lyrics-maximized');
const view=()=>maximized()?cfg.full:cfg;
function transparencyFields(id){
  return `<div class="rf-transparency">
    <label for="${id}-opacity">字幕底板 <output id="${id}-opacity-out"></output></label>
    <input id="${id}-opacity" type="range" min="0" max="100" step="1">
    <label for="${id}-panel">播放與書庫面板 <output id="${id}-panel-out"></output></label>
    <input id="${id}-panel" type="range" min="0" max="100" step="1">
    <label><input type="checkbox" id="${id}-smart"> 依背景亮度加深字幕底板</label>
    <p id="${id}-contrast-status"></p>
  </div>`;
}
// No new animator, network client or transport handler. Presets intentionally map only supported F4 fields.
const presets={ultra:['皇家旗艦',false,true,65,20,'balanced'],balanced:['平衡舒適',false,true,30,20,'balanced'],night:['深夜聆聽',false,true,15,10,'night'],eco:['極致省電',true,false,0,0,'night'],static:['純靜態原畫',false,false,0,0,'original'],landscape:['景觀展示（光影預設）',false,true,55,20,'original']};
const block=document.createElement('section');block.id='f54c-parity';block.className='rg-section';block.innerHTML=`<h3>皇家情境與字幕</h3><p>單一 F4 控制器 · 情境不改變天氣、場景、守護靈選擇或音效設定。</p><div class="f54c-presets"></div><p id="f54c-preset-status" role="status">自訂</p><h3>透明度</h3>${transparencyFields('f54c')}<h3>背景畫質與自然特效</h3><label>背景畫質<select id="f54c-quality"><option value="original">鎖定原畫</option><option value="eco">Eco 省電</option></select></label><p id="f54c-quality-status" role="status"></p><label><input type="checkbox" id="f54c-magic"> 皇家限定星光（RF-033）</label><label><input type="checkbox" id="f54c-wildlife"> 實驗自然動物（RF-018；安全區域限定）</label><h3>氣候城市與網路</h3><label>城市<select id="f54c-city"><option value="toronto">Toronto</option><option value="vancouver">Vancouver</option><option value="london">London</option><option value="hongkong">Hong Kong</option><option value="sydney">Sydney</option></select></label><label>光影時段<select id="f59b-light-mode"><option value="artistic">Royal Artistic</option><option value="astronomical">Astronomical</option></select></label><label><input type="checkbox" id="f54c-network"> 使用 Open-Meteo 網路天氣</label><p>關閉時使用選定城市本地時間與預設天氣；不表示實況。</p><p>原畫不變；Eco 為獨立低解析衍生。景觀專用入口尚待整合。</p>`;
panel.querySelector('.rg-head').after(block);
const dialog=document.createElement('dialog');
dialog.id='rfTransparency';
dialog.setAttribute('aria-labelledby','rfTransparencyTitle');
dialog.innerHTML=`<div class="rf-transparency-head"><strong id="rfTransparencyTitle"></strong>
  <button type="button" class="tiny-action">完成</button></div>${transparencyFields('rfQuick')}
  <small>100% 為全透明。拖動字幕滑桿會切換為手動。</small>`;
body.append(dialog);
dialog.querySelector('button').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
function captionActions(host,im){
  const group=document.createElement('span');
  group.className='rf-caption-actions';
  if(!im){
    const max=document.createElement('button');
    max.type='button';
    max.className='tiny-action';
    max.id='rfReaderMax';
    max.setAttribute('aria-controls','lyricsWindow');
    max.onclick=()=>$('toggleLyricsMax').click();
    group.append(max);
  }
  const glass=document.createElement('button');
  glass.type='button';
  glass.className=im?'im-glass':'tiny-action';
  group.append(glass);
  glass.textContent='透明度';
  glass.setAttribute('aria-haspopup','dialog');
  glass.onclick=()=>{
    if(im&&$('ptImQuickToggle')?.getAttribute('aria-expanded')==='true'){
      $('ptImQuickToggle').click();
      $('ptImQuickToggle').focus();
    }
    syncControls();
    dialog.showModal();
  };
  if(im&&$('ptImQuickToggle'))$('ptImQuickToggle').before(group);
  else host.append(group);
}
captionActions(document.querySelector('#readerPanel .lyrics-heading'),false);
captionActions(document.querySelector('#immersiveMode .im-footer'),true);
// In Royal immersive mode the original screen becomes a compact settings
// drawer. Move the live controls, including the guardian's original canvas,
// so there is still only one seek input, play button and subtitle viewport.
function installImmersiveDrawer(){
  const root=$('immersiveMode'),sheet=root.querySelector('.im-screen');
  const fold=$('ptImQuickToggle'),actions=$('ptImQuickActions');
  const lyrics=root.querySelector('.im-lyrics'),progress=$('imProgressScene'),play=$('imPlay');
  if(!fold||!actions||!lyrics||!progress||!play||!sheet)return ()=>{};
  const stage=document.createElement('div'),row=document.createElement('div');
  stage.id='rfImStage';
  row.className='rf-im-controls';
  const transport=document.createElement('div');
  transport.className='im-transport';
  const slots=new Map();
  let wasHidden;
  function show(open){
    sheet.hidden=!open;
    fold.setAttribute('aria-expanded',String(open));
    fold.textContent=(open?'−':'＋')+' 快捷設定';
    if(open)sheet.scrollTop=0;
  }
  function sync(){
    const enabled=royal()&&immersive();
    if(enabled===stage.isConnected)return;
    if(enabled){
      for(const node of [lyrics,progress,play,fold]){
        const marker=document.createComment('Royal immersive slot');
        node.before(marker);
        slots.set(node,marker);
      }
      transport.append(play);
      row.append(transport,fold);
      stage.append(lyrics,progress,row);
      sheet.before(stage);
      sheet.id='rfImSheet';
      sheet.setAttribute('role','region');
      sheet.setAttribute('aria-label','沉浸快捷設定');
      wasHidden=actions.hidden;
      actions.hidden=false;
      fold.setAttribute('aria-controls',sheet.id);
      show(false);
    }else{
      for(const [node,marker] of slots)marker.replaceWith(node);
      slots.clear();
      stage.remove();
      sheet.hidden=false;
      sheet.removeAttribute('id');
      sheet.removeAttribute('role');
      sheet.removeAttribute('aria-label');
      actions.hidden=wasHidden;
      fold.setAttribute('aria-controls',actions.id);
      fold.setAttribute('aria-expanded',String(!wasHidden));
      fold.textContent=(wasHidden?'＋':'−')+' 快捷設定';
      setScenery(false);
    }
  }
  function setScenery(on){
    lyrics.style.visibility=on?'hidden':'';
    $('rfImmLandscape').setAttribute('aria-pressed',String(on));
    $('rfImmLandscape').textContent=on?'顯示字幕':'景觀';
  }
  $('rfImmLandscape').addEventListener('click',()=>{
    if(!stage.isConnected)return;
    setScenery(lyrics.style.visibility!=='hidden');
    show(false);
    fold.focus();
  });
  fold.addEventListener('click',()=>{
    if(!stage.isConnected)return;
    show(sheet.hidden);
    if(!sheet.hidden&&fold.matches(':focus-visible'))$('imChapters').focus({preventScroll:true});
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!stage.isConnected||sheet.hidden||document.querySelector('dialog[open]'))return;
    e.stopImmediatePropagation();
    show(false);
    fold.focus();
  },true);
  return sync;
}
const syncImmersiveDrawer=installImmersiveDrawer();
const transparencyIds=['f54c','rfQuick'];
function syncControls(){
  syncImmersiveDrawer();
  if(!royal()){if(dialog.open)dialog.close();return;}
  const full=maximized(),v=view();
  const button=$('rfReaderMax'),on=full&&!immersive();
  const label=on?'還原':'字幕最大化';
  if(button.textContent!==label)button.textContent=label;
  button.setAttribute('aria-pressed',String(on));
  $('rfTransparencyTitle').textContent=full?'最大化透明度':'面板透明度';
  for(const id of transparencyIds){
    $(id+'-smart').checked=v.smart;
    for(const name of ['opacity','panel']){
      const value=100-v[name];
      $(id+'-'+name).value=String(value);
      $(id+'-'+name+'-out').textContent=value+'%';
    }
  }
}
function saveSettings(){
  try{localStorage.setItem(key,JSON.stringify(cfg));}catch(_){}
}
function updateTransparency(name,value){
  if(!royal())return;
  const v=view();
  if(name==='smart')v.smart=value;
  else{
    v[name]=100-value;
    if(name==='opacity')v.smart=false;
  }
  saveSettings();
  syncControls();
  paint();
}
for(const id of transparencyIds){
  $(id+'-smart').addEventListener('change',e=>updateTransparency('smart',e.target.checked));
  for(const name of ['opacity','panel']){
    $(id+'-'+name).addEventListener('input',e=>updateTransparency(name,e.target.valueAsNumber));
  }
}
// Separate Royal-only preferences; not a transport, audio or iCloud setting.
const energyKey='pinetree-royal-adaptive-energy-v1',energyNames={pauseVisuals:'暫停有聲書時停止森林動態',fixedClimate:'固定場景減少氣候更新（5 分鐘）',releaseHidden:'背景時釋放皇家圖片引用（返回時重新載入）',shrinkCanvas:'釋放閒置守護靈及預覽 Canvas',cacheGeometry:'重用相同幾何及動物路線'};
const energyFields=Object.keys(energyNames);function energyValid(v){return Object.fromEntries(energyFields.map(k=>[k,v?.[k]===true]));}let energy=energyValid({});try{energy=energyValid(JSON.parse(localStorage.getItem(energyKey)||'{}'));}catch(_){}
const energyBlock=document.createElement('section');energyBlock.id='f58b-energy';energyBlock.className='rg-section';const energyHead=document.createElement('h3');energyHead.textContent='皇家自適應節能（選用）';energyBlock.append(energyHead);const energyHelp=document.createElement('p');energyHelp.textContent='預設維持原有體驗；只影響皇家景觀。釋放圖片可能延長返回畫面載入。';energyBlock.append(energyHelp);
for(const k of energyFields){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.id='f58b-'+k;input.checked=energy[k];input.addEventListener('change',()=>energyConfigure({[k]:input.checked}));label.append(input,' '+energyNames[k]);energyBlock.append(label);}const energyStatus=document.createElement('p');energyStatus.id='f58b-status';energyStatus.setAttribute('role','status');energyBlock.append(energyStatus);panel.append(energyBlock);
function energyPaint(){for(const k of energyFields)$('f58b-'+k).checked=energy[k];energyStatus.textContent='啟用 '+energyFields.filter(k=>energy[k]).length+'/5 · 實際耗電須真機驗證';}
function energyConfigure(p){if(!royal())return {...energy};energy=energyValid({...energy,...p});try{localStorage.setItem(energyKey,JSON.stringify(energy));}catch(_){}energyPaint();document.dispatchEvent(new CustomEvent('royalenergy:change'));return {...energy};}
window.RoyalAdaptiveEnergy=Object.freeze({enabled:k=>royal()&&energy[k]===true,configure:energyConfigure,inspect:()=>({active:royal(),config:{...energy}})});energyPaint();document.dispatchEvent(new CustomEvent('royalenergy:change'));

let preset='custom';function fields(){let x=c.inspect().config;$('f54c-quality').value=x.quality||'original';const {active,activeQuality}=c.inspect();
const item=(activeQuality==='eco'?window.RoyalEcoCatalog:window.RoyalClimateCatalog)?.[active];
$('f54c-quality-status').textContent=item?[activeQuality==='eco'?'Eco 省電':'原畫',active,item.size.join(' × ')].join(' · '):'載入中';$('f54c-magic').checked=cfg.magic;$('f54c-wildlife').checked=cfg.wildlife;$('f54c-city').value=x.city||'toronto';$('f59b-light-mode').value=x.lightMode||'artistic';$('f54c-network').checked=x.network!==false;syncControls();$('f54c-preset-status').textContent=preset==='custom'?'自訂':presets[preset][0];for(const b of block.querySelectorAll('[data-f54c-preset]'))b.setAttribute('aria-pressed',String(b.dataset.f54cPreset===preset));}
function alpha(){
  const v=view(),base=v.opacity/100;
  if(!v.smart)return base;
  const l=c.sampleSubtitle();
  const floor=Number.isFinite(l) ? .64+.24*l : .88;
  return Math.max(base,floor);
}
function paint(){
  if(!royal()){
    for(const name of ['--f54c-subtitle-alpha','--rf-panel-alpha'])body.style.removeProperty(name);
    return;
  }
  const a=alpha(),v=view();
  body.style.setProperty('--f54c-subtitle-alpha',String(a));
  body.style.setProperty('--rf-panel-alpha',String(v.panel/100));
  const status=(v.smart?'自動加深':'手動')+' · 字幕實際透明度 '+Math.round(100-a*100)+'%';
  for(const id of transparencyIds){
    const target=$(id+'-contrast-status');
    if(target.textContent!==status)target.textContent=status;
  }
}
function apply(id){if(!royal()||!Object.prototype.hasOwnProperty.call(presets,id))return false;const [,eco,living,motion,transition,comfort]=presets[id];g.configure({eco});c.configure({transition,quality:['night','eco'].includes(id)?'eco':'original'});f.configure({living,motion,comfort});preset=id;fields();paint();return true;}
for(const [id,p] of Object.entries(presets)){const b=document.createElement('button');b.type='button';b.dataset.f54cPreset=id;b.textContent=p[0];b.onclick=()=>apply(id);block.querySelector('.f54c-presets').append(b);}
function update(){if(!royal())return;cfg.magic=$('f54c-magic').checked;cfg.wildlife=$('f54c-wildlife').checked;window.RoyalParityPro.configure(cfg);saveSettings();fields();paint();}
$('f54c-quality').addEventListener('change',()=>{if(royal()){preset='custom';c.configure({quality:$('f54c-quality').value});}fields();paint();});for(const id of ['f54c-magic','f54c-wildlife'])$(id).addEventListener('change',update);$('f54c-city').addEventListener('change',()=>{if(royal())c.configure({city:$('f54c-city').value});fields();});$('f59b-light-mode').addEventListener('change',()=>{if(royal())c.configure({lightMode:$('f59b-light-mode').value});fields();});$('f54c-network').addEventListener('change',()=>{if(royal())c.configure({network:$('f54c-network').checked});fields();});
function reconcile(){if(preset!=='custom'){const [,e,l,m,t,v]=presets[preset],gc=g.inspect().config,cc=c.inspect().config,fc=f.inspect().config;if(gc.eco!==e||cc.quality!==(['night','eco'].includes(preset)?'eco':'original')||cc.transition!==t||fc.living!==l||fc.motion!==m||fc.comfort!==v)preset='custom';}fields();paint();}
panel.addEventListener('change',reconcile);document.addEventListener('royalclimate:scene',reconcile);document.addEventListener('royalguardian:config',reconcile);new MutationObserver(reconcile).observe(body,{attributes:true,attributeFilter:['data-ui-theme','class']});const layout=()=>{if(royal()&&!document.hidden)paint();};window.addEventListener('resize',layout);let lastScroll=0;window.addEventListener('scroll',()=>{if(performance.now()-lastScroll<100)return;lastScroll=performance.now();layout();},{capture:true,passive:true});document.addEventListener('visibilitychange',layout);if(window.ResizeObserver){const ro=new ResizeObserver(layout);for(const e of [$('lyricsWindow'),$('imLyrics'),...document.querySelectorAll('.rc-backdrop')])if(e)ro.observe(e);}window.RoyalParityPro.configure(cfg);fields();paint();
window.RoyalFeatureParity=Object.freeze({apply,inspect:()=>({active:royal(),preset,smart:view().smart,opacity:view().opacity,panel:view().panel,maximized:maximized(),alpha:alpha(),city:c.inspect().config.city,network:c.inspect().config.network,sceneLuma:c.inspect().sceneLuma,localLuma:c.sampleSubtitle(),quality:c.inspect().activeQuality,effects:window.RoyalParityPro.inspect(),limitations:['local region estimated from bounded grid','Wildlife RF-018 only, manually estimated paths','no full upstream landscape/settings migration']})});
})();
