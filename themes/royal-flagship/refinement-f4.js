/* Presentation-only shortcuts to existing controls; no audio, storage or animation mutations. */
(()=>{'use strict';const $=id=>document.getElementById(id), panel=$('rg-settings');if(!panel)return;
const items=[['01 守護靈','rg-guardian'],['02 四季','rg-season'],['03 動態與尺寸','rg-speed'],['04 智慧氣候','rc-climate'],['背景顯示','rc-fit'],['05 自然景觀','rf-living-on'],['06 舒適光影','rf-flagship'],['07 皇家圖標','rf-signature'],['08 皇家音效','rf-sound'],['09 極致省電','rg-eco'],['10 資產狀態','f4-assets']];
const isRoyal=()=>document.body.dataset.uiTheme==='royal-forest';
function jump(id,open=false){if(!isRoyal())return;if(open&&!$('themeDialog').open){$(document.body.classList.contains('immersive-active')?'imTheme':'themeOpen').click();}requestAnimationFrame(()=>{let el=$(id);if(!el)return;let target=el.hidden?el.closest('.rg-section'):el.closest('label,.rg-section')||el;target.scrollIntoView({block:'start',behavior:'instant'});});}
function buttons(cls,entries,open){let bar=document.createElement('nav');bar.className=cls;bar.setAttribute('aria-label',open?'皇家快捷設定':'皇家控制中心導覽');for(const [name,id] of entries){let b=document.createElement('button');b.type='button';b.textContent=name;b.addEventListener('click',()=>jump(id,open));bar.append(b)}return bar;}
let index=buttons('f4-index',items,false);panel.querySelector('.rg-head').after(index);let status=document.createElement('div');status.id='f4-assets';status.className='f4-status rg-section';status.textContent='四時幻境 · 34 個場景 × 3 種構圖（直式 M、橫式 D、超寬 UW） · 102 張原畫 · 16 套鎖定動畫。正式圖標及錄音請以上方即時來源狀態為準。';panel.append(status);
// Royal shortcuts are children of the existing collapsible Quick Settings regions.
const quick=[['守護靈','rg-guardian'],['智慧氣候','rc-climate'],['背景顯示','rc-fit'],['舒適光影','rf-flagship'],['皇家音效','rf-sound'],['省電','rg-eco']];
function mountQuick(host,id){
  if(!host||$(id))return;
  const select=document.createElement('select');select.id=id;select.className='f4-quick-select';
  select.setAttribute('aria-label','四時幻境快捷設定');
  const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='四時幻境';placeholder.disabled=true;placeholder.selected=true;select.append(placeholder);
  for(const [name,target] of quick){const option=document.createElement('option');option.value=target;option.textContent=name;select.append(option);}
  select.addEventListener('change',()=>{const target=select.value;select.value='';if(target&&quick.some(([,id])=>id===target))jump(target,true);});
  host.prepend(select);
}
function installQuick(){
  mountQuick(document.querySelector('.app-shell .listen-extras'),'rfQuickSettings');
  mountQuick($('ptImQuickActions'),'rfImQuickSettings');
}
installQuick();
// The base player's startup normally builds both hosts synchronously; also retry once
// after deferred script initialization without adding a permanent observer.
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installQuick,{once:true});
else queueMicrotask(installQuick);
})();
