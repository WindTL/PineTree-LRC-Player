/* PineTree Lyra 4.0 stage 1 · seasonal themes + flagship themed buttons on top of centered lyrics, experimental lock-screen LRC metadata, sleep timer, bookmarks and eye-care themes.
 * Works with imported MP3 + timestamped LRC files only; no server uploads.
 * Keeps Lyra 1.x IndexedDB data by upgrading the SAME database to v2.
 */
'use strict';
const DB_NAME = 'lyra-audiobooks-v1';
const DB_VERSION = 2;
const DEFAULT_BG = '#0F2A1F';
const DEFAULT_PANEL = '#163427';
const DEFAULT_ACCENT = '#E0B84F';
const ART_THEME_IDS=new Set(['christmas-season']);
const UI_THEME_IDS=new Set(['forest-reading','jade-night','pine-morning','warm-tea','christmas-season','capybara-onsen','royal-forest']);
const ICON_THEMES=new Set(['christmas-season','capybara-onsen']);
const storedArtTheme=localStorage.getItem('pinetree-art-theme-v380')||localStorage.getItem('pinetree-art-theme-v374');
const storedUITheme=localStorage.getItem('pinetree-ui-theme-v380');
const FOREST_MIGRATION_KEY = 'lyra-forest-theme-v31-applied';
const PRE_FOREST_BACKUP_KEY = 'lyra-theme-before-forest-v31';
const $ = id => document.getElementById(id);
const ptRawAudio = $('audio');
const audio = ptHoldFacade(ptRawAudio);
const COLLATOR = new Intl.Collator('zh-Hans', {numeric:true, sensitivity:'base'});
const bounded = (n, lo, hi, fallback) => Number.isFinite(n) ? Math.max(lo, Math.min(hi,n)) : fallback;
const storedNumber = (key, fallback) => Number(localStorage.getItem(key) ?? fallback);
const state = {
  db:null, books:[], tracks:[], progresses:new Map(), selectedBook:null,
  current:null, fileUrl:null, coverUrls:new Map(), lines:[], lineIndex:-1,
  loadingToken:0, seeking:false, lastSave:0, userScrollUntil:0, followResumeTimer:null, toastTimer:null,
  fontSize:bounded(storedNumber('lyra-font',21),14,38,21),
  delay:bounded(storedNumber('lyra-delay',0),-20,20,0),
  speed:bounded(storedNumber('lyra-speed',1),.5,3,1),
  playMode:['sequence','repeat-one','repeat-all'].includes(localStorage.getItem('pinetree-play-mode-v1'))?localStorage.getItem('pinetree-play-mode-v1'):'sequence',
  bgColor:/^#[0-9a-fA-F]{6}$/.test(localStorage.getItem('lyra-bg-color')||'') ? localStorage.getItem('lyra-bg-color') : DEFAULT_BG,
  lyricsMax:localStorage.getItem('lyra-lyrics-max')==='1',
  panelLinked:localStorage.getItem('lyra-panel-linked')!=='0',
  panelColor:/^#[0-9a-fA-F]{6}$/.test(localStorage.getItem('lyra-panel-color')||'') ? localStorage.getItem('lyra-panel-color') : DEFAULT_PANEL,
  accentColor:/^#[0-9a-fA-F]{6}$/.test(localStorage.getItem('lyra-accent-color')||'') ? localStorage.getItem('lyra-accent-color') : DEFAULT_ACCENT,
  artTheme:ART_THEME_IDS.has(storedArtTheme)?storedArtTheme:'',
  uiTheme:UI_THEME_IDS.has(storedUITheme)?storedUITheme:'',
  chapterQuery:'', mobileTab:'player', listDrawBook:null, listDrawQuery:'',
  importJob:null, suppressProgressWrites:false, importReport:[],
  episodeSelectionMode:false,selectedEpisodeIds:new Set(),episodeDeleteRunning:false,
  focusMode:localStorage.getItem('pinetree-focus-mode')==='1',
  keepAwake:localStorage.getItem('pinetree-keep-awake')==='1',wakeLock:null,
  themeMotion:localStorage.getItem('pinetree-theme-motion-v310')!=='0',
  playCoreSpin:localStorage.getItem('pinetree-play-core-spin-v1')!=='0',
  mediaResumeError:'',
  immersive:localStorage.getItem('pinetree-immersive-v4101')==='1',
  immersiveLastLyricKey:'',
  lineSpacing:bounded(storedNumber('pinetree-line-spacing',1.85),1.4,2.6,1.85),
  lyricsCentered:localStorage.getItem('pinetree-lyrics-centered-v372')!=='0',
  sleepDeadline:0,sleepEndChapter:false,sleepInterval:null,cleanupRunning:false,cleanupPreviewToken:0,
  lockScreenMode:localStorage.getItem('pinetree-lockscreen-mode-v37')==='lyrics'?'lyrics':'standard',
  lockScreenSpeed:['fast','balanced','quiet'].includes(localStorage.getItem('pinetree-lockscreen-speed-v371'))?localStorage.getItem('pinetree-lockscreen-speed-v371'):'fast',
  lockScreenMetaKey:'',lockScreenLastAt:0,lockScreenLastText:'',lockScreenMediaError:false,
  iosSingleButtonCompatibility:localStorage.getItem('pinetree-ios-earphone-onebutton-v4394')!=='0',
  calibrationStyle:['wave','dial','moon'].includes(localStorage.getItem('pinetree-calibration-style')||'')?localStorage.getItem('pinetree-calibration-style'):'moon',
  fireflyTrails:localStorage.getItem('pinetree-firefly-trails')!=='0',
  fireflyIntensity:['soft','medium','high','cinematic'].includes(localStorage.getItem('pinetree-firefly-intensity-v436')||'')?localStorage.getItem('pinetree-firefly-intensity-v436'):'high',

};
const normalizeBook = value => (value || '').trim().normalize('NFC').replace(/\u0000/g,'').slice(0,90);
const stem = name => name.replace(/^.*[\\/]/,'').replace(/\.(mp3|lrc)$/i,'').normalize('NFC').trim().toLocaleLowerCase();
const readableStem = name => name.replace(/^.*[\\/]/,'').replace(/\.(mp3|lrc)$/i,'').trim();
const trackId = (book, name) => `${book}\u0000${stem(name)}`;
// Presentation only: clean a sortable filename prefix without modifying track IDs, files or imports.
function chapterDisplayName(name){return String(name||'').replace(/^\d{4,7}[_-](?=第\s*\d+\s*章)/u,'').replace(/^(第\s*\d+\s*章)[_\s-]+/u,'$1　');}

const DELETED_BOOKS_KEY='pinetree-deleted-books-v33';
const IMPORT_CHECKPOINT_KEY='pinetree-import-checkpoint-v33';
const SETTINGS_UPDATED_KEY='pinetree-settings-updated-v33';
const BOOKMARKS_KEY='pinetree-bookmarks-v36';
const RELEASE_SEEN_KEY='pinetree-release-seen-v480987';
window.PineTreeAppRelease='480987';
function readBookmarks(){try{return (JSON.parse(localStorage.getItem(BOOKMARKS_KEY)||'[]')||[]).filter(x=>x&&typeof x.id==='string').slice(0,2000);}catch{return [];}}
function writeBookmarks(items){try{localStorage.setItem(BOOKMARKS_KEY,JSON.stringify(items.slice(0,2000)));return true;}catch(error){console.warn('書籤儲存失敗',error);toast('書籤儲存失敗：本機空間可能不足');return false;}}

function loadDeletedBooks(){try{return JSON.parse(localStorage.getItem(DELETED_BOOKS_KEY)||'{}')||{};}catch{return {};}}
function writeDeletedBooks(records){localStorage.setItem(DELETED_BOOKS_KEY,JSON.stringify(records));}
function markSettingsChanged(){localStorage.setItem(SETTINGS_UPDATED_KEY,String(Date.now()));}
const nextUIFrame=()=>new Promise(resolve=>setTimeout(resolve,18));
function displayBytes(n){if(!Number.isFinite(n)||n<0)return '?';return n>=1024**3?(n/1024**3).toFixed(2)+' GB':n>=1024**2?(n/1024**2).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(0)+' KB':n+' B';}

function toast(message, ms=3400){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),ms);}
function formatTime(time){if(!Number.isFinite(time)||time<0)return '00:00';const n=Math.floor(time),h=Math.floor(n/3600);return (h?`${h}:`:'')+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function openDatabase(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const db=req.result;for(const store of ['tracks','audio','progress','books'])if(!db.objectStoreNames.contains(store))db.createObjectStore(store,{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>toast('旧版 Lyra 仍在运行，请关闭其他标签后刷新');});}
function getStore(name,id){return new Promise((resolve,reject)=>{const req=state.db.transaction(name).objectStore(name)[id===undefined?'getAll':'get'](...(id===undefined?[]:[id]));req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function putStore(name,record){return new Promise((resolve,reject)=>{const tx=state.db.transaction(name,'readwrite');tx.objectStore(name).put(record);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function hasAudioKey(id){return new Promise((resolve,reject)=>{const req=state.db.transaction('audio').objectStore('audio').getKey(id);req.onsuccess=()=>resolve(req.result!==undefined);req.onerror=()=>reject(req.error);});}
function putTrackAndAudio(meta,file){return new Promise((resolve,reject)=>{const tx=state.db.transaction(['tracks','audio'],'readwrite');tx.objectStore('tracks').put(meta);if(file)tx.objectStore('audio').put({id:meta.id,blob:file});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function removeAudioOnly(track){return new Promise((resolve,reject)=>{const tx=state.db.transaction(['tracks','audio'],'readwrite');tx.objectStore('audio').delete(track.id);tx.objectStore('tracks').put({...track,audioPresent:false,updatedAt:Date.now()});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function deleteTrackData(id){return new Promise((resolve,reject)=>{const tx=state.db.transaction(['tracks','audio','progress'],'readwrite');for(const store of ['tracks','audio','progress'])tx.objectStore(store).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function deleteTrackBatch(ids){return new Promise((resolve,reject)=>{const tx=state.db.transaction(['tracks','audio','progress'],'readwrite');for(const id of ids)for(const store of ['tracks','audio','progress'])tx.objectStore(store).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function deleteBookData(book){return new Promise((resolve,reject)=>{const tx=state.db.transaction(['books','tracks','audio','progress'],'readwrite');tx.objectStore('books').delete(book);const trackStore=tx.objectStore('tracks'),audioStore=tx.objectStore('audio'),progressStore=tx.objectStore('progress');const cursor=trackStore.openCursor();cursor.onsuccess=()=>{const item=cursor.result;if(!item)return;if(item.value.book===book){audioStore.delete(item.primaryKey);progressStore.delete(item.primaryKey);item.delete();}item.continue();};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
async function migrateLegacyBooks(){const [books,tracks]=await Promise.all([getStore('books'),getStore('tracks')]);const known=new Set(books.map(x=>x.id));for(const book of new Set(tracks.map(x=>x.book))){if(!known.has(book)){await putStore('books',{id:book,createdAt:Date.now(),coverBlob:null});known.add(book);}}}
function coverUrl(book){if(!book?.coverBlob)return '';if(!state.coverUrls.has(book.id))state.coverUrls.set(book.id,URL.createObjectURL(book.coverBlob));return state.coverUrls.get(book.id);}
function revokeCover(bookId){const old=state.coverUrls.get(bookId);if(old)URL.revokeObjectURL(old);state.coverUrls.delete(bookId);}
function sortedBookTracks(book){return state.tracks.filter(t=>t.book===book).sort((a,b)=>COLLATOR.compare(a.name,b.name));}
function getBook(id){return state.books.find(b=>b.id===id);}
function bookTitle(id){const b=getBook(id);return (b?.title||b?.id||id||'我的小说书库');}
function updateBookBrand(){
  const id=state.selectedBook || state.current?.book;
  const name=id?bookTitle(id):'我的小说书库';
  $('brandTitle').textContent=name;
  // Keep the PineTree app icon in the header; novel name stays in the adjacent title.
  $('brandTitle').title=name;
  document.title=`${name} · PineTree 有聲書`;
}
function updateLyricsCenterButton(){const btn=$('lyricsCenterToggle');if(!btn)return;btn.setAttribute('aria-pressed',String(state.lyricsCentered));const symbol=state.lyricsCentered?'◎ ':'≋ ';btn.textContent=(ICON_THEMES.has(state.uiTheme)?'':symbol)+(state.lyricsCentered?'置中':'自由');btn.title=state.lyricsCentered?'播放時自動將當前字幕置中':'目前為自由滾動，不會自動拉回正中央';}
function setLyricsCentered(value,persist=true){state.lyricsCentered=!!value;updateLyricsCenterButton();if(persist){localStorage.setItem('pinetree-lyrics-centered-v372',state.lyricsCentered?'1':'0');markSettingsChanged();}state.userScrollUntil=0;syncLyricsViewportPadding();requestAnimationFrame(()=>updateLyrics(true));}
function updateLyricsMaxButton(btn){
  const prefix=ICON_THEMES.has(state.uiTheme)?'':state.lyricsMax?'⇲ ':'⛶ ';
  btn.textContent=prefix+(state.lyricsMax?'返回':'最大化');
  btn.setAttribute('aria-pressed',String(state.lyricsMax));
  btn.title=state.lyricsMax?'退出字幕最大化':'字幕最大化';
}
function setLyricsMax(value, persist=true){
  state.lyricsMax=!!value;
  document.body.classList.toggle('lyrics-maximized',state.lyricsMax);
  const btn=$('toggleLyricsMax');
  updateLyricsMaxButton(btn);
  if(persist){localStorage.setItem('lyra-lyrics-max',state.lyricsMax?'1':'0');markSettingsChanged();}
  requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
}
async function refreshLibrary(preferred){const [books,tracks,progress]=await Promise.all([getStore('books'),getStore('tracks'),getStore('progress')]);state.books=books.sort((a,b)=>COLLATOR.compare(a.title||a.id,b.title||b.id));state.tracks=tracks;state.progresses=new Map(progress.map(x=>[x.id,x]));state.selectedEpisodeIds=new Set([...state.selectedEpisodeIds].filter(id=>tracks.some(t=>t.id===id)));const want=preferred!==undefined?preferred:(state.selectedBook||localStorage.getItem('lyra-selected-book'));state.selectedBook=state.books.some(b=>b.id===want)?want:(state.books[0]?.id||null);if(state.selectedBook)localStorage.setItem('lyra-selected-book',state.selectedBook);else localStorage.removeItem('lyra-selected-book');if(state.current&&!state.tracks.some(t=>t.id===state.current.id))clearCurrent('请选择章节开始播放');drawBookGrid();drawChapterList();updateBookControls();updateStoryArt();updateBookBrand();}
function drawBookGrid(){const grid=$('bookGrid');grid.replaceChildren();$('bookCount').textContent=`${state.books.length} 本`;$('totalChapters').textContent=`${state.tracks.length} 章`;if(!state.books.length){const el=document.createElement('div');el.className='book-grid-empty';el.textContent='书架还是空的 ☁️\n先创建第一本小说，再导入章节';el.style.whiteSpace='pre-line';grid.append(el);return;}for(const b of state.books){const tile=document.createElement('button');tile.type='button';tile.className='book-tile'+(state.selectedBook===b.id?' active':'');tile.setAttribute('aria-label',`打开小说 ${bookTitle(b.id)}`);tile.setAttribute('aria-pressed',String(state.selectedBook===b.id));const art=document.createElement('div');art.className='cover-thumb';const url=coverUrl(b);if(url){const img=document.createElement('img');img.src=url;img.alt='';art.append(img);}else art.textContent='📖';const title=document.createElement('span');title.className='tile-name';title.textContent=bookTitle(b.id);const count=document.createElement('span');count.className='tile-count';count.textContent=`${state.tracks.filter(t=>t.book===b.id).length} 章`;tile.append(art,title,count);tile.addEventListener('click',()=>selectBook(b.id));grid.append(tile);}}
function updateBookSwitcher(){
  const sel=$('bookSelect'); const existing=sel.value;
  sel.replaceChildren();
  if(!state.books.length){const opt=new Option('请先添加小说','');sel.add(opt);sel.disabled=true;}
  else{
    sel.disabled=false;
    for(const b of state.books)sel.add(new Option(bookTitle(b.id),b.id));
    sel.value=state.selectedBook||existing||state.books[0].id;
  }
  const avatar=$('activeBookThumb');avatar.replaceChildren();
  const book=getBook(state.selectedBook),url=coverUrl(book);
  if(url){const image=document.createElement('img');image.src=url;image.alt='';avatar.append(image);}
  else avatar.textContent=(book?bookTitle(book.id).slice(0,1):'书');
}
function updateBookControls(){
  const has=!!state.selectedBook;
  $('activeBookName').textContent=has?bookTitle(state.selectedBook):'请先创建一本小说';
  for(const id of ['importBtn','folderBtn','coverBtn','deleteBookBtn','renameBookBtn'])$(id).disabled=!has;
  updateBookSwitcher();ptSmartRefresh();
}
async function selectBook(book){
  if(!getBook(book))return;
  const changed=state.selectedBook!==book;
  if(changed){state.selectedEpisodeIds.clear();state.episodeSelectionMode=false;updateEpisodeSelectionUI();}
  if(changed&&state.current?.book!==book){await saveProgress();}
  state.selectedBook=book;
  localStorage.setItem('lyra-selected-book',book);
  state.chapterQuery='';$('chapterSearch').value='';
  drawBookGrid();drawChapterList();updateBookControls();updateStoryArt();updateBookBrand();
  if(changed&&state.current?.book!==book){
    const candidates=sortedBookTracks(book);
    const id=localStorage.getItem('lyra-last-book-track:'+book);
    const previous=candidates.find(t=>t.id===id) || candidates.slice().sort((a,b)=>(state.progresses.get(b.id)?.updatedAt||0)-(state.progresses.get(a.id)?.updatedAt||0))[0];
    if(previous)await loadTrack(previous,{autoplay:false});
    else clearCurrent('请选择章节开始播放');
  }
}
function episodeVisibleTracks(){
  const all=state.selectedBook?sortedBookTracks(state.selectedBook):[];
  const q=state.chapterQuery.toLocaleLowerCase().trim();
  return q?all.filter((t,i)=>t.name.toLocaleLowerCase().includes(q)||String(i+1).includes(q)):all;
}
function updateEpisodeSelectionUI(){
  const toggle=$('episodeSelectMode'),actions=$('episodeSelectActions'),hint=$('episodeSelectHint'),deleteButton=$('episodeDeleteSelected');
  if(!toggle||!actions)return;
  const count=state.selectedEpisodeIds.size,active=state.episodeSelectionMode;
  toggle.setAttribute('aria-pressed',String(active));
  toggle.textContent=active?'✕ 完成選取':'☑ 選取章節';
  toggle.disabled=state.episodeDeleteRunning;
  actions.hidden=!active;
  if(hint)hint.textContent=active?`已選取 ${count} 章 · 點擊章節勾選（不會播放）`:'可刪除個別或多個章節';
  if(deleteButton){deleteButton.textContent=`刪除所選 (${count})`;deleteButton.disabled=!count||state.episodeDeleteRunning;}
  $('episodeSelectVisible').disabled=state.episodeDeleteRunning||!episodeVisibleTracks().length;
  $('episodeClearSelection').disabled=state.episodeDeleteRunning||!count;
  if(state.episodeDeleteRunning)toggle.textContent='正在刪除…';
}
function setEpisodeSelectionMode(value){
  if(state.episodeDeleteRunning)return;
  state.episodeSelectionMode=!!value;
  if(!value)state.selectedEpisodeIds.clear();
  drawChapterList();
}
function toggleEpisodeSelection(id){
  if(state.episodeDeleteRunning)return;
  if(state.selectedEpisodeIds.has(id))state.selectedEpisodeIds.delete(id);
  else state.selectedEpisodeIds.add(id);
  drawChapterList();
}
function selectVisibleEpisodes(){
  if(!state.episodeSelectionMode||state.episodeDeleteRunning)return;
  for(const t of episodeVisibleTracks())state.selectedEpisodeIds.add(t.id);
  drawChapterList();
}
function clearEpisodeSelection(){
  if(state.episodeDeleteRunning)return;
  state.selectedEpisodeIds.clear();drawChapterList();
}
async function deleteEpisodes(ids,{confirmed=false}={}){
  if(state.episodeDeleteRunning||state.importJob?.running){toast('正在匯入或刪除，請完成後再操作');return false;}
  const chosen=Array.from(new Set(ids)).map(id=>state.tracks.find(t=>t.id===id)).filter(t=>t&&t.book===state.selectedBook);
  if(!chosen.length){toast('請先選取要刪除的章節');return false;}
  const total=chosen.length;
  if(!confirmed){
    const sample=chosen.slice(0,4).map(t=>'・'+t.name).join('\n');
    const extra=total>4?`\n…以及其他 ${total-4} 章`:'';
    if(!confirm(`確定刪除《${bookTitle(state.selectedBook)}》選取的 ${total} 章？\n\n${sample}${extra}\n\n這會永久刪除 PineTree 本機的 MP3／LRC 副本、章節目錄、播放進度及這些章節的書籤。\n\n不會刪除 iCloud Drive／「檔案」App 原始檔案；將來可重新匯入。`))return false;
  }
  const book=state.selectedBook;
  state.episodeDeleteRunning=true;updateEpisodeSelectionUI();
  const label=$('episodeDeleteProgress');label.hidden=false;
  let removed=0;
  const idsToDelete=new Set(chosen.map(t=>t.id));
  // Stop the current track only when it belongs to the removal set.
  const deletingCurrent=!!(state.current&&idsToDelete.has(state.current.id));
  if(deletingCurrent){state.suppressProgressWrites=true;clearCurrent('此章節已從本機刪除');}
  const removedIds=new Set();
  try{
    for(let i=0;i<chosen.length;i+=25){
      const batch=chosen.slice(i,i+25).map(t=>t.id);
      label.textContent=`正在刪除本機章節：${removed} / ${total}，請勿關閉 App…`;
      await nextUIFrame();
      await deleteTrackBatch(batch);
      for(const id of batch)removedIds.add(id);
      removed+=batch.length;
      label.textContent=`已刪除 ${removed} / ${total} 章`;
      await nextUIFrame();
    }
    toast(`已刪除 ${removed} 章；iCloud Drive 原始檔案保持不變`,5500);
    return true;
  }catch(error){
    console.error('批次刪除失敗',error);
    toast(`刪除中斷：已完成 ${removed}/${total} 章，其他章節仍保留。${error?.message||''}`,6500);
    return false;
  }finally{
    // Only remove bookmarks of successfully deleted tracks; keep bookmarks on failure.
    if(removedIds.size){
      const bookmarks=readBookmarks().filter(b=>!removedIds.has(b.trackId));
      writeBookmarks(bookmarks);
      for(const id of removedIds){
        if(localStorage.getItem('lyra-last-id')===id)localStorage.removeItem('lyra-last-id');
        if(localStorage.getItem('lyra-last-book-track:'+book)===id)localStorage.removeItem('lyra-last-book-track:'+book);
      }
    }
    state.suppressProgressWrites=false;
    state.episodeDeleteRunning=false;
    state.selectedEpisodeIds.clear();
    state.episodeSelectionMode=false;
    await refreshLibrary(book);
    label.hidden=true;
    showStorageEstimate();
  }
}
async function deleteSelectedEpisodes(){await deleteEpisodes([...state.selectedEpisodeIds]);}
// Pending chapter selected from a JSON-only index. A tap must not open cloud settings.
let pendingChapterTap=null;
function drawChapterList(){
  const list=$('chapterList');
  const keepScroll=state.listDrawBook===state.selectedBook&&state.listDrawQuery===state.chapterQuery;
  const previousScroll=keepScroll?list.scrollTop:0;
  list.replaceChildren();
  state.listDrawBook=state.selectedBook;state.listDrawQuery=state.chapterQuery;
  const local=state.selectedBook?sortedBookTracks(state.selectedBook):[];
  const pending=new Map(chapterSyncPlan(state.selectedBook).map(item=>[item.entry.id,item]));
  const preview=state.episodeSelectionMode?[]:[...pending.values()].filter(item=>item.missing).map(item=>item.entry);
  const all=preview.length?[...local,...preview].sort((a,b)=>COLLATOR.compare(a.name,b.name)):local;
  const query=state.chapterQuery.toLocaleLowerCase().trim();
  const tracks=query?all.filter((t,i)=>t.name.toLocaleLowerCase().includes(query)||String(i+1).includes(query)):all;
  updateEpisodeSelectionUI();
  $('libraryInfo').textContent=`${tracks.length}${query?` / ${all.length}`:''} 章`;
  $('chapterCounter').textContent=state.selectedBook?`顯示 ${tracks.length} / ${all.length} 章 · 本機 ${local.length} 章`:'请选择一本小说';
  if(!tracks.length){
    const empty=document.createElement('div');empty.className='empty-library';
    empty.textContent=query?'没有找到匹配的章节':state.selectedBook?'还没有章节。点击「导入 MP3 / LRC」开始添加。':'点击右上角「书库管理」创建第一本小说';
    list.append(empty);return;
  }
  const indices=new Map(all.map((t,i)=>[t.id,i+1]));
  const fragment=document.createDocumentFragment();
  tracks.forEach(t=>{
    const waiting=pending.get(t.id);
    const chosen=state.selectedEpisodeIds.has(t.id);
    const btn=document.createElement('button');btn.type='button';btn.className='chapter-item'+(state.current?.id===t.id?' active':'')+(state.episodeSelectionMode?' selecting':'')+(chosen?' selected':'');btn.title=t.name;btn.dataset.trackId=t.id;
    if(state.episodeSelectionMode)btn.setAttribute('aria-pressed',String(chosen));
    const num=document.createElement('span');num.className='chapter-no';num.textContent=String(indices.get(t.id)).padStart(3,'0');
    const info=document.createElement('span');info.className='chapter-info';
    const name=document.createElement('span');name.className='chapter-title';name.textContent=chapterDisplayName(t.name);
    const sub=document.createElement('span');sub.className='chapter-subtitle';
    const p=state.progresses.get(t.id);
    const fileStatus=waiting?.missing?'待匯入電腦檔案':waiting?`待更新電腦版 ${chapterFileKinds(waiting)}`:t.audioPresent===false?'MP3 已清理，需重新匯入':t.hasLrc?'LRC 同步字幕':'僅 MP3';
    sub.textContent=fileStatus+(p?.ended?' · 已聽完':p?.position>1?` · 續聽 ${formatTime(p.position)}`:'');
    const sym=document.createElement('span');sym.className='note-icon';
    const mediaStatus=waiting||t.audioPresent===false?'download':state.current?.id===t.id?'current':t.hasLrc?'lyrics':'audio';
    sym.dataset.mediaStatus=mediaStatus;
    sym.textContent={download:'⇩',current:'▶',lyrics:'♫',audio:'♪'}[mediaStatus];
    info.append(name,sub);
    if(state.episodeSelectionMode){const marker=document.createElement('span');marker.className='episode-checkbox';marker.setAttribute('aria-hidden','true');marker.textContent=chosen?'✓':'';btn.append(marker);}
    btn.append(num,info,sym);
    btn.addEventListener('click',()=>{
      if(state.episodeSelectionMode){
        toggleEpisodeSelection(t.id);
        return;
      }
      // A desktop update does not invalidate an already imported local MP3.
      // In particular, do not turn a normal chapter tap into a sync dialog.
      const localTrack=state.tracks.find(item=>item.id===t.id);
      if(localTrack&&localTrack.audioPresent!==false){
        loadTrack(localTrack,{autoplay:true});
        return;
      }
      // A chapter known only from the JSON index, or one with no local MP3,
      // genuinely requires local MP3/LRC. Launch the direct import picker here.
      if(waiting||localTrack?.audioPresent===false){
         // Open within the original tap to preserve iOS picker user activation.
         // The picker has no accept filter, so iOS Files allows .lrc files.
         pendingChapterTap={id:t.id,book:t.book,name:t.name};
         setImportPickerHint(true);
         const picker=$('filePicker');
         picker.value='';
         picker.removeAttribute('accept');
         picker.click();
         return;
       }
      loadTrack(localTrack||t,{autoplay:true});
    });fragment.append(btn);
  });
  list.append(fragment);
  list.scrollTop=previousScroll;
}
function scrollActiveChapter(){
  const list=$('chapterList');
  const node=Array.from(list.children).find(el=>el.dataset.trackId===state.current?.id);
  if(!node||list.clientHeight<1)return;
  const viewport=list.getBoundingClientRect(), target=node.getBoundingClientRect();
  const desired=list.scrollTop+(target.top+target.height/2)-(viewport.top+viewport.height/2);
  list.scrollTop=Math.max(0,Math.min(list.scrollHeight-list.clientHeight,desired));
}
function jumpToCurrent(){
  if(!state.current){toast('请先选择一个章节');return;}
  if(state.current.book!==state.selectedBook){selectBook(state.current.book);return;}
  if(state.chapterQuery){state.chapterQuery='';$('chapterSearch').value='';drawChapterList();}
  const node=Array.from($('chapterList').children).find(el=>el.dataset.trackId===state.current.id);
  if(node)node.scrollIntoView({behavior:'smooth',block:'center'});
}
function setMobileTab(tab,persist=false){
  state.mobileTab=tab==='chapters'?'chapters':'player';
  document.body.classList.toggle('mobile-view-player',state.mobileTab==='player');
  document.body.classList.toggle('mobile-view-chapters',state.mobileTab==='chapters');
  $('mobileTabPlayer').classList.toggle('active',state.mobileTab==='player');
  $('mobileTabChapters').classList.toggle('active',state.mobileTab==='chapters');
  $('mobileTabPlayer').setAttribute('aria-pressed',String(state.mobileTab==='player'));
  $('mobileTabChapters').setAttribute('aria-pressed',String(state.mobileTab==='chapters'));
  if(state.mobileTab==='chapters')requestAnimationFrame(scrollActiveChapter);
  else requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
  if(persist)localStorage.setItem('lyra-mobile-tab',state.mobileTab);
}

async function createBook(event){event.preventDefault();const name=normalizeBook($('newBookName').value);if(!name){toast('请输入小说名称');return;}const similar=state.books.find(b=>COLLATOR.compare(b.id,name)===0||COLLATOR.compare(b.title||b.id,name)===0);if(similar){selectBook(similar.id);toast('这本小说已经存在，已为你打开');return;}try{await putStore('books',{id:name,title:name,createdAt:Date.now(),updatedAt:Date.now(),coverBlob:null});const deleted=loadDeletedBooks();delete deleted[name];writeDeletedBooks(deleted);$('newBookName').value='';await refreshLibrary(name);toast(`已创建《${name}》；关闭书库管理后即可导入章节`);}catch(error){console.error(error);toast('创建失败：可能是浏览器存储被限制');}}
async function renameBook(){
  const id=state.selectedBook;
  if(!id)return;
  const existing=getBook(id);
  if(!existing)return;
  const oldName=bookTitle(id);
  const entered=prompt('修改此小说在 Lyra 书架中的名称（不会改动「文件」App 原文件夹）：',oldName);
  if(entered===null)return;
  const title=normalizeBook(entered);
  if(!title){toast('书名不能留空');return;}
  const duplicate=state.books.some(b=>b.id!==id&&COLLATOR.compare(b.title||b.id,title)===0);
  if(duplicate){toast('另一部小说已使用这个名称');return;}
  try{
    await putStore('books',{...existing,title,updatedAt:Date.now()});
    await refreshLibrary(id);
    if(state.current?.book===id){$('currentBook').textContent=title;updateMediaSession();}
    toast(`已更名为《${title}》，章节与播放记录保留`);
  }catch(error){console.error(error);toast('修改书名失败，请重试');}
}
// The iOS Files picker may download iCloud objects BEFORE its 'change' event;
// web pages cannot observe that system transfer. Our own import starts afterwards.
function setImportPickerHint(waiting){
  const hint=$('importHelp');
  hint.textContent=waiting?'正在等待「檔案」App 選取檔案；若檔案存於 iCloud，iOS 可能正在下載原件，這個階段無法顯示百分比。':'📱 iPhone：可同時選 MP3 / LRC；大量章節建議每次匯入 20–50 章。';
}
function reportImportStatus(job,step,detail='',processed){
  if(!job)return;
  if(processed!==undefined)job.done=processed;
  const pct=job.total?Math.round(job.done/job.total*100):0;
  $('importPhase').textContent=step;
  $('importDetail').textContent=detail;
  $('importCount').textContent=job.total?`${job.done} / ${job.total} 章（${pct}%）`:'正在分析檔案…';
  $('importBar').value=job.total?pct:0;
  $('importCounters').textContent=`新增 ${job.added} · 更新 ${job.updated} · 略過 ${job.skipped} · 失敗 ${job.failed} · 缺 LRC ${job.missingLrc} · 重複 ${job.duplicates}`;
  $('importElapsed').textContent=`已耗時 ${Math.floor((Date.now()-job.startedAt)/1000)} 秒`;
  if(job.total){localStorage.setItem(IMPORT_CHECKPOINT_KEY,JSON.stringify({book:job.book,done:job.done,total:job.total,startedAt:job.startedAt}));}
}
function closeImportUI(){
  if(state.importJob?.running)return;
  closeDialog('importDialog');
  if(state.importJob?.guided){renderChapterSync();openDialog('syncDialog');}
}
function cancelImport(){const job=state.importJob;if(!job||!job.running)return;job.cancelled=true;$('cancelImport').disabled=true;reportImportStatus(job,'正在安全停止…','完成當前檔案寫入後停止，已成功匯入的章節不會消失。');}
function importReportText(job){
  return [
    `PineTree v3.7.3 匯入報告 · ${new Date().toLocaleString()}`,
    `小說：${bookTitle(job.book)} · 狀態：${job.cancelled?'使用者取消':'完成'}`,
    `檔案：${job.fileCount} · 章節組：${job.total}`,
    `新增：${job.added}；更新：${job.updated}；已存在略過：${job.skipped}；缺少 MP3：${job.orphans}；缺少 LRC：${job.missingLrc}；重複：${job.duplicates}；跳過 Read：${job.excludedRead}；失敗：${job.failed}`,
    '',...job.report
  ].join('\n');
}
function downloadImportReport(){const job=state.importJob;if(!job)return;const url=URL.createObjectURL(new Blob([importReportText(job)],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='PineTree_匯入報告.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function showStorageEstimate(){
  const el=$('importStorage');
  try{const usage=await navigator.storage?.estimate?.();
    el.textContent=usage?.quota?`瀏覽器儲存：已用約 ${displayBytes(usage.usage||0)} / 系統估計配額 ${displayBytes(usage.quota)}（並非保證可用容量）`:'iPhone 儲存容量由系統管理，請留意剩餘空間';
  }catch{el.textContent='無法查詢瀏覽器容量；原始 iCloud 檔案不會刪除';}
}
/* Smart Book Import: read-only directory access; existing importer owns all writes. */
let ptSmartRoot=null,ptSmartBusy=false,ptSmartSession=null,ptSmartRootTask=null;
// Conservative common-character equivalences; unmatched names require manual confirmation.
const PT_SMART_VARIANTS={
  終:'终',書:'书',錄:'录',門:'门',風:'风',雲:'云',龍:'龙',靈:'灵',詭:'诡',異:'异',規:'规',則:'则',體:'体',萬:'万',與:'与',為:'为',來:'来',開:'开',綁:'绑',報:'报',
  統:'统',級:'级',車:'车',隊:'队',資:'资',雙:'双',賦:'赋',禮:'礼',贈:'赠',還:'还',師:'师',擇:'择',個:'个',國:'国',說:'说',劍:'剑',聖:'圣',孫:'孙',寶:'宝',實:'实',
  現:'现',時:'时',間:'间',長:'长',戰:'战',殺:'杀',屍:'尸',別:'别',亂:'乱',會:'会',這:'这',給:'给',傳:'传',無:'无',學:'学',華:'华',後:'后',復:'复',歸:'归',覺:'觉',
  獨:'独',讓:'让',處:'处',點:'点',變:'变',進:'进',遠:'远',難:'难',對:'对',頭:'头',幾:'几',機:'机',關:'关',係:'系',戲:'戏',夢:'梦',愛:'爱',戀:'恋',寵:'宠',嬌:'娇',
  嫵:'妩',廢:'废',廳:'厅',聽:'听',聲:'声',驚:'惊',險:'险',惡:'恶',樂:'乐',氣:'气',運:'运',轉:'转',輪:'轮',陰:'阴',陽:'阳',術:'术',醫:'医',藥:'药',練:'练',煉:'炼',
  塵:'尘',歎:'叹',嘆:'叹',淚:'泪',魚:'鱼',鳥:'鸟',獸:'兽',貓:'猫',馬:'马',島:'岛',樹:'树',葉:'叶',紅:'红',綠:'绿',藍:'蓝',銀:'银',錢:'钱',鐵:'铁',鋼:'钢',總:'总',
  線:'线',網:'网',電:'电',腦:'脑',庫:'库',劃:'划',數:'数',據:'据',盡:'尽',見:'见',觀:'观',獲:'获',斷:'断',懷:'怀',憶:'忆',億:'亿',蠻:'蛮',爭:'争',殘:'残',顧:'顾',
  絕:'绝',隨:'随',護:'护',擁:'拥',擋:'挡',撿:'捡',搶:'抢',擊:'击',響:'响',勝:'胜',敗:'败',敵:'敌',強:'强',輕:'轻',驅:'驱',趕:'赶',請:'请',認:'认',識:'识',測:'测',
  試:'试',臉:'脸',鬥:'斗',鬧:'闹',飄:'飘',飛:'飞',騎:'骑',騙:'骗',駭:'骇',鬱:'郁',曆:'历',歷:'历',劉:'刘',張:'张',陳:'陈',楊:'杨',趙:'赵',鋒:'锋',隱:'隐',顯:'显',
  顏:'颜',顆:'颗',題:'题',類:'类',選:'选',項:'项',離:'离',隻:'只',夠:'够',倉:'仓',場:'场',塊:'块',鐘:'钟',貴:'贵',買:'买',賣:'卖',貝:'贝',賊:'贼',準:'准',遞:'递',
  遺:'遗',過:'过',達:'达',邊:'边',遙:'遥',遲:'迟',迴:'回',遊:'游',週:'周',層:'层',屬:'属',從:'从',徑:'径',徹:'彻',徵:'征',衝:'冲',衆:'众',眾:'众',養:'养',餘:'余',
  飽:'饱',飯:'饭',餓:'饿',飲:'饮',餅:'饼',麵:'面',湯:'汤',溫:'温',濕:'湿',濃:'浓',煙:'烟',燈:'灯',燒:'烧',滅:'灭',災:'灾',曉:'晓',曬:'晒',曠:'旷',曖:'暧',朧:'胧',
  極:'极',標:'标',權:'权',構:'构',橋:'桥',欄:'栏',檔:'档',檢:'检',櫃:'柜',樓:'楼',棟:'栋',園:'园',圍:'围',圓:'圆',圖:'图',壓:'压',壞:'坏',壯:'壮',壽:'寿',夾:'夹',
  奪:'夺',奮:'奋',婦:'妇',媽:'妈',嬰:'婴',尋:'寻',導:'导',將:'将',專:'专',嘗:'尝',嚴:'严',屆:'届',歲:'岁',峽:'峡',崗:'岗',嶺:'岭',幣:'币',幫:'帮',廣:'广',廟:'庙',
  彈:'弹',彎:'弯',彌:'弥',彥:'彦',憐:'怜',憤:'愤',慘:'惨',憂:'忧',慮:'虑',懶:'懒',懸:'悬',懼:'惧',戶:'户',擺:'摆',攔:'拦',攜:'携',攤:'摊',擴:'扩',擾:'扰',擱:'搁',
  攢:'攒',敘:'叙',斬:'斩',舊:'旧',暫:'暂',榮:'荣',毀:'毁',漢:'汉',滾:'滚',潔:'洁',潛:'潜',澤:'泽',濤:'涛',濫:'滥',瀾:'澜',灣:'湾',漁:'渔',潤:'润',瀟:'潇',灑:'洒',
  灘:'滩',瀕:'濒',爐:'炉',燭:'烛',獅:'狮',獵:'猎',獎:'奖',獄:'狱',獻:'献',環:'环',瑤:'瑶',璣:'玑',瓊:'琼',畫:'画',療:'疗',瘋:'疯',監:'监',盜:'盗',盞:'盏',睜:'睁',
  瞞:'瞒',礎:'础',禍:'祸',禪:'禅',禦:'御',稅:'税',種:'种',稱:'称',穩:'稳',穎:'颖',竅:'窍',競:'竞',筆:'笔',築:'筑',節:'节',簡:'简',籠:'笼',簽:'签',籤:'签',籌:'筹',
  籃:'篮',糧:'粮',糾:'纠',紀:'纪',約:'约',納:'纳',純:'纯',紛:'纷',紋:'纹',結:'结',絨:'绒',絆:'绊',經:'经',絞:'绞',維:'维',綱:'纲',綿:'绵',緊:'紧',緒:'绪',續:'续',
  編:'编',緣:'缘',緩:'缓',縱:'纵',縫:'缝',織:'织',繞:'绕',繩:'绳',繫:'系',繪:'绘',纏:'缠',纖:'纤',纜:'缆',罰:'罚',罷:'罢',羅:'罗',職:'职',聯:'联',聰:'聪',肅:'肃',
  腸:'肠',腎:'肾',膽:'胆',臟:'脏',臨:'临',臺:'台',舉:'举',艱:'艰',艦:'舰',藝:'艺',莊:'庄',莖:'茎',蘇:'苏',蘭:'兰',蘿:'萝',蘊:'蕴',蘋:'苹',螢:'萤',蟲:'虫',蠍:'蝎',
  蠟:'蜡',蠱:'蛊',衛:'卫',衞:'卫',襲:'袭',裝:'装',複:'复',補:'补',褲:'裤',覓:'觅',覽:'览',觸:'触',訂:'订',計:'计',討:'讨',訓:'训',託:'托',訴:'诉',診:'诊',註:'注',
  評:'评',詞:'词',詩:'诗',誠:'诚',話:'话',該:'该',詳:'详',誇:'夸',誤:'误',誕:'诞',誌:'志',誅:'诛',誦:'诵',課:'课',誰:'谁',調:'调',談:'谈',謀:'谋',謎:'谜',諜:'谍',
  諸:'诸',諾:'诺',謊:'谎',謂:'谓',謙:'谦',講:'讲',謝:'谢',謠:'谣',謹:'谨',證:'证',譜:'谱',譯:'译',議:'议',讀:'读',讚:'赞',豈:'岂',豐:'丰',豬:'猪',貢:'贡',財:'财',
  責:'责',賢:'贤',賤:'贱',賜:'赐',賞:'赏',賠:'赔',質:'质',賭:'赌',賴:'赖',賺:'赚',購:'购',贏:'赢',蹤:'踪',踐:'践',蹺:'跷',蹣:'蹒',軀:'躯',軌:'轨',軒:'轩',軟:'软',
  軸:'轴',較:'较',載:'载',輔:'辅',輛:'辆',輝:'辉',輩:'辈',輸:'输',轄:'辖',轟:'轰',辦:'办',辭:'辞',辯:'辩',農:'农',遷:'迁',遼:'辽',邁:'迈',郵:'邮',鄉:'乡',鄭:'郑',
  鄰:'邻',釋:'释',針:'针',鈍:'钝',鈴:'铃',銅:'铜',銘:'铭',銳:'锐',錦:'锦',錘:'锤',錯:'错',鍋:'锅',鍵:'键',鎖:'锁',鎮:'镇',鏡:'镜',鑑:'鉴',鑽:'钻',鑰:'钥',鑄:'铸',
  閃:'闪',閉:'闭',問:'问',閣:'阁',閥:'阀',閒:'闲',閻:'阎',闊:'阔',闖:'闯',闢:'辟',階:'阶',際:'际',陸:'陆',隕:'陨',隸:'隶',雜:'杂',雞:'鸡',霧:'雾',霽:'霁',靜:'静',
  韓:'韩',頁:'页',頂:'顶',頃:'顷',順:'顺',須:'须',頑:'顽',頓:'顿',頌:'颂',頗:'颇',領:'领',頻:'频',額:'额',顫:'颤',颱:'台',颳:'刮',飆:'飙',飢:'饥',飾:'饰',館:'馆',
  駐:'驻',駕:'驾',駛:'驶',騰:'腾',驗:'验',驟:'骤',驢:'驴',髮:'发',鬍:'胡',鬚:'须',魘:'魇',魯:'鲁',鮮:'鲜',鯨:'鲸',鯊:'鲨',鴉:'鸦',鴨:'鸭',鴻:'鸿',鵬:'鹏',鶴:'鹤',
  鷹:'鹰',麥:'麦',黃:'黄',黴:'霉',齊:'齐',齒:'齿',齡:'龄',龜:'龟',發:'发'
};
function ptSmartName(value){return [...String(value||'').normalize('NFKC').toLocaleLowerCase()].map(ch=>PT_SMART_VARIANTS[ch]||ch).join('').replace(/[\s\p{P}\p{S}]/gu,'');}
function ptSmartMatches(title,dirs){const key=ptSmartName(title);return key?dirs.filter(d=>ptSmartName(d.name)===key):[];}
async function ptSmartDirs(root){
  const out=[];for await(const entry of root.values()){
    if(entry.kind==='directory'&&!/^(?:read|tools|ambient library|a小说书库input|a小說書庫input|\.trash)$/i.test(entry.name))out.push(entry);
    if(out.length>2000)throw Error('根目錄資料夾過多，請確認選擇 Audiobooks');
  }return out.sort((a,b)=>a.name.localeCompare(b.name,'zh'));
}
async function ptSmartScanFiles(folder){
  const output=[];for await(const entry of folder.values())if(entry.kind==='directory'&&/^output_mp3$/i.test(entry.name))output.push(entry);
  if(output.length>1)throw Error('有多個 output_mp3，請整理後再掃描');
  const out=[];let seen=0;
  async function walk(dir,depth,path){
    for await(const entry of dir.values()){
      if(++seen>30000)throw Error('檔案數過多，已安全停止掃描');
      if(entry.kind==='file'&&/\.(mp3|lrc)$/i.test(entry.name)){
        out.push({handle:entry,path:path+'/'+entry.name});
      }else if(entry.kind==='directory'&&depth<4&&output.length&&!/^(?:read|input_txt|input|backup|備份|备份|\.trash)$/i.test(entry.name)&&!entry.name.startsWith('.')){
        await walk(entry,depth+1,path+'/'+entry.name);
      }
    }
  }
  await walk(output[0]||folder,0,folder.name+(output.length?'/'+output[0].name:''));
  return out;
}
async function ptSmartPreview(book,entries,onProgress=()=>{},isCurrent=()=>true){
  const groups=new Map(),files=[],rows=[];let unchanged=0,orphan=0,uncertain=0,checked=0;
  for(const entry of entries){
    if(!isCurrent())throw Error('掃描已取消');
    const id=trackId(book,entry.handle.name),kind=/\.mp3$/i.test(entry.handle.name)?'mp3':'lrc';
    const group=groups.get(id)||{id,name:readableStem(entry.handle.name)};
    if(group[kind])throw Error('發現重複章節檔名：'+entry.handle.name+'；請先整理來源資料夾，避免匯入錯誤版本');
    group[kind]=entry.handle;groups.set(id,group);
  }
  for(const group of groups.values()){
    if(!isCurrent())throw Error('掃描已取消');
    const old=await getStore('tracks',group.id);
    const hasAudio=!!old&&old.audioPresent!==false&&await hasAudioKey(group.id);
    const mp3=group.mp3?await group.mp3.getFile():null,lrc=group.lrc?await group.lrc.getFile():null;
    if(!hasAudio&&!mp3){orphan++;}
    else{
      let audioChanged=false,lyricsChanged=false,unverified=false;
      if(mp3){
        audioChanged=!hasAudio||old.bytes!==mp3.size;
        if(!audioChanged){
          const digest=await digestChapterAudio(mp3);
          const stored=old.mp3Digest||await digestChapterAudio((await getStore('audio',group.id))?.blob);
          if(digest&&stored)audioChanged=digest!==stored;
          else{audioChanged=true;unverified=true;}
        }
      }
      if(lrc)lyricsChanged=(await lrc.text())!==(old?.lrcText||'');
      if(audioChanged||lyricsChanged){
        if(audioChanged)files.push(mp3);
        if(lyricsChanged||!old&&lrc)files.push(lrc);
        if(unverified)uncertain++;
        rows.push({name:group.name,kind:!old?'新增':!hasAudio?'補齊 MP3':'更新',detail:[audioChanged?'MP3':'',lyricsChanged?'LRC':'',unverified?'無法核對雜湊，保守更新':''].filter(Boolean).join(' + ')});
      }else unchanged++;
    }
    if(++checked%8===0){onProgress(checked,groups.size);await nextUIFrame();}
  }
  onProgress(checked,groups.size);
  return {files:files.filter(Boolean),rows,unchanged,orphan,uncertain,total:groups.size};
}
function ptSmartSetBusy(busy){
  ptSmartBusy=busy;for(const id of ['ptSmartRootPick','ptSmartScan','ptSmartFolder','ptSmartCommit']){const el=$(id);if(el)el.disabled=busy;}
  ptSmartRefresh();
}
function ptSmartRefresh(){const b=$('ptSmartImport');if(b)b.disabled=ptSmartBusy||!state.selectedBook||!!state.importJob?.running||syncImportRunning;}
function ptSmartActive(session){return ptSmartSession===session&&$('ptSmartDialog')?.open&&state.selectedBook===session.book&&!!getBook(session.book);}
function ptSmartClearPreview(){if(ptSmartSession)ptSmartSession.preview=null;$('ptSmartCommit').hidden=true;$('ptSmartReport').textContent='';}
async function ptSmartUseRoot(session,root){
  if(!ptSmartActive(session))return;
  ptSmartClearPreview();session.root=root;session.dirs=await ptSmartDirs(root);
  if(!ptSmartActive(session))return;
  const select=$('ptSmartFolder');select.replaceChildren();
  const add=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
  add('','請選擇這本小說的資料夾');
  for(const dir of session.dirs)add(dir.name,dir.name);
  let saved=null;try{saved=await syncHandleStore('get',null,'smart-book:'+session.book);}catch(_){}
  if(!ptSmartActive(session))return;
  const matches=ptSmartMatches(session.title,session.dirs);
  let remembered=false;try{remembered=!!saved?.root&&await root.isSameEntry(saved.root)&&session.dirs.some(d=>d.name===saved.folder);}catch(_){}
  if(!ptSmartActive(session))return;
  select.value=remembered?saved.folder:matches.length===1?matches[0].name:'';
  $('ptSmartLocation').textContent=root.name+' / '+(select.value||'（未選擇小說資料夾）');
  $('ptSmartStatus').textContent=select.value?(remembered?'已找到先前指定的資料夾。':'已找到唯一書名匹配。')+( ' 正在準備掃描。'):matches.length>1?'找到多個相同書名，請手動選擇正確資料夾。':'找不到唯一書名，請手動選擇對應資料夾。';
  if(select.value)await ptSmartRunScan(session);
}
async function ptSmartRunScan(session=ptSmartSession){
  if(!session||!ptSmartActive(session)||!session.root)return;
  const name=$('ptSmartFolder').value,folder=session.dirs.find(d=>d.name===name);
  ptSmartClearPreview();if(!folder){$('ptSmartStatus').textContent='請先選擇小說資料夾。';return;}
  $('ptSmartLocation').textContent=session.root.name+' / '+folder.name;
  $('ptSmartStatus').textContent='正在讀取 MP3 / LRC 清單…';
  const entries=await ptSmartScanFiles(folder);
  if(!ptSmartActive(session))return;
  if(!entries.length){$('ptSmartStatus').textContent='此資料夾沒有可匯入的 MP3 / LRC，請選擇正確小說資料夾。';return;}
  const preview=await ptSmartPreview(session.book,entries,(n,total)=>{if(ptSmartActive(session))$('ptSmartStatus').textContent='正在核對章節 '+n+' / '+total+'（iCloud 可能下載原件）…';},()=>ptSmartActive(session));
  if(!ptSmartActive(session))return;
  session.preview=preview;session.folder=folder.name;
  $('ptSmartStatus').textContent='待匯入 '+preview.rows.length+' 章 · 未變更 '+preview.unchanged+' · 缺 MP3 '+preview.orphan+(preview.uncertain?' · 無法核對雜湊 '+preview.uncertain:'');
  $('ptSmartReport').textContent=preview.rows.map(row=>row.kind+'｜'+row.name+'｜'+row.detail).join('\n')||'沒有需要匯入的章節。';
  $('ptSmartCommit').hidden=false;$('ptSmartCommit').textContent=preview.files.length?'確認匯入 '+preview.rows.length+' 章':'記住此資料夾並關閉';
}
async function ptSmartTask(action){
  if(ptSmartBusy)return;
  ptSmartSetBusy(true);
  try{await action();}catch(error){if(ptSmartSession&&$('ptSmartDialog')?.open){ptSmartClearPreview();$('ptSmartStatus').textContent=error?.name==='AbortError'?'已取消選擇資料夾。':'無法完成掃描：'+(error?.message||error);}}
  finally{ptSmartSetBusy(false);}
}
async function ptSmartPickRoot(session){
  // Direct click, before any asynchronous database work, preserves browser activation.
  const root=await window.showDirectoryPicker({id:'pinetree-smart-import-root',mode:'read'});
  if(!ptSmartActive(session))return;
  if(root.name.toLocaleLowerCase()!=='audiobooks'&&!confirm('選擇的是「'+root.name+'」，確定是存放各小說的根資料夾嗎？'))return;
  ptSmartRoot=root;try{await syncHandleStore('put',root,'smart-import-root');}catch(_){}
  await ptSmartUseRoot(session,root);
}
function ptSmartOpen(){
  if(!state.selectedBook||ptSmartBusy||state.importJob?.running||syncImportRunning||state.episodeDeleteRunning)return;
  const session={book:state.selectedBook,title:bookTitle(state.selectedBook),root:null,dirs:[],preview:null};ptSmartSession=session;
  $('ptSmartTitle').textContent='智慧匯入 · '+session.title;
  $('ptSmartLocation').textContent='Audiobooks';$('ptSmartFolder').replaceChildren();ptSmartClearPreview();$('ptSmartStatus').textContent='正在尋找已授權的資料夾…';openDialog('ptSmartDialog');
  const availableRoot=()=>ptSmartRoot||(syncFolderHandle?.name.toLocaleLowerCase()==='audiobooks'?syncFolderHandle:null);
  const initialRoot=availableRoot();
  void ptSmartTask(async()=>{
    if(!initialRoot)await Promise.all([ptSmartRootTask,syncRestoreTask]);
    if(!ptSmartActive(session))return;
    const root=availableRoot();
    if(!root){$('ptSmartStatus').textContent='請選擇 Audiobooks 根資料夾（只讀）。';return;}
    const opts={mode:'read'};let permission=await root.queryPermission(opts);
    if(permission!=='granted'&&initialRoot)permission=await root.requestPermission(opts);
    if(!ptSmartActive(session))return;
    if(permission!=='granted'){$('ptSmartStatus').textContent='讀取權限未授予，請重新選擇 Audiobooks。';return;}
    await ptSmartUseRoot(session,root);
  });
}
function ptSmartInstall(){
  if(typeof window.showDirectoryPicker!=='function'||$('ptSmartImport'))return;
  const host=$('importBtn')?.closest('.import-row');if(!host)return;
  const b=ptAudioCenterButton('ptSmartImport','⌕ 按書名智慧匯入','btn btn-quiet pt-smart-import');
  host.prepend(b);b.addEventListener('click',ptSmartOpen);
  const dialog=ptAudioCenterElement('dialog',{id:'ptSmartDialog',className:'drawer-dialog pt-smart-dialog'});
  dialog.setAttribute('aria-labelledby','ptSmartTitle');
  const inner=ptAudioCenterElement('div',{className:'dialog-inner'}),head=ptAudioCenterElement('div',{className:'dialog-head'});
  const close=ptAudioCenterButton('ptSmartClose','×','close-action');close.setAttribute('aria-label','取消智慧匯入');
  head.append(ptAudioCenterElement('h2',{id:'ptSmartTitle',text:'智慧匯入'}),close);
  const location=ptAudioCenterElement('p',{id:'ptSmartLocation',className:'dialog-note'});
  const pick=ptAudioCenterButton('ptSmartRootPick','選擇／更換 Audiobooks 根資料夾');
  const label=ptAudioCenterElement('label',{text:'小說資料夾（手動指定）'});label.htmlFor='ptSmartFolder';
  const select=ptAudioCenterElement('select',{id:'ptSmartFolder'}),scan=ptAudioCenterButton('ptSmartScan','掃描新增及更新章節');
  const status=ptAudioCenterElement('p',{id:'ptSmartStatus',className:'dialog-note'});status.setAttribute('role','status');
  const report=ptAudioCenterElement('pre',{id:'ptSmartReport',className:'pt-smart-report'});
  const commit=ptAudioCenterButton('ptSmartCommit','確認匯入','btn btn-accent');commit.hidden=true;
  inner.append(head,location,pick,label,select,scan,status,report,commit,ptAudioCenterElement('p',{className:'dialog-note',text:'只讀取來源檔案；優先掃描 output_mp3，沒有此資料夾則只掃描小說目錄內的 MP3/LRC。相似書名不自動選擇。現有進度及未變更章節保留。'}));dialog.append(inner);document.body.append(dialog);
  close.addEventListener('click',()=>{ptSmartSession=null;closeDialog('ptSmartDialog');});
  dialog.addEventListener('close',()=>{if(!dialog.open)ptSmartSession=null;});
  pick.addEventListener('click',()=>{const s=ptSmartSession;if(s)void ptSmartTask(()=>ptSmartPickRoot(s));});
  select.addEventListener('change',()=>{ptSmartClearPreview();$('ptSmartLocation').textContent=(ptSmartSession?.root?.name||'Audiobooks')+' / '+select.value;$('ptSmartStatus').textContent='請按掃描核對此資料夾。';});
  scan.addEventListener('click',()=>void ptSmartTask(()=>ptSmartRunScan()));
  commit.addEventListener('click',async()=>{
    const s=ptSmartSession;if(!s?.preview||!ptSmartActive(s)||ptSmartBusy||state.importJob?.running||syncImportRunning||state.episodeDeleteRunning)return;
    ptSmartSetBusy(true);
    try{
      try{await syncHandleStore('put',{root:s.root,folder:s.folder},'smart-book:'+s.book);}catch(_){}
      if(!ptSmartActive(s)||state.importJob?.running||syncImportRunning||state.episodeDeleteRunning)return;
      const files=s.preview.files;ptSmartSession=null;closeDialog('ptSmartDialog');
      if(files.length){pendingChapterTap=null;await importFiles(files,{targetBook:s.book,forceReplace:true});}
      else toast('已記住資料夾，沒有需要更新的章節');
    }finally{ptSmartSetBusy(false);}
  });
  ptSmartRootTask=syncHandleStore('get',null,'smart-import-root').then(handle=>{if(handle&&!ptSmartRoot)ptSmartRoot=handle;}).catch(()=>{});
  ptSmartRefresh();
}

async function importFiles(fileList,{chapterPlan=null, targetBook=state.selectedBook, forceReplace=null}={}){
  setImportPickerHint(false);
  if(state.importJob?.running){toast('另一批檔案正在匯入中');return;}
  if(syncImportRunning){toast('正在匯入同步檔，請稍候');return;}
  const book=targetBook;
  if(!book){toast('請先選擇一本小說');return;}
  const job={book,running:true,cancelled:false,total:0,done:0,added:0,updated:0,skipped:0,failed:0,orphans:0,missingLrc:0,duplicates:0,excludedRead:0,report:[],startedAt:Date.now(),fileCount:fileList?.length||0};
  job.guided=!!chapterPlan;
  state.importJob=job;
  $('cancelImport').disabled=false;$('closeImport').disabled=true;$('downloadImportReport').disabled=true;
  $('closeImport').textContent=job.guided?'返回章節同步':'完成 / 關閉';
  for(const id of ['importBtn','folderBtn','deleteBookBtn'])$(id).disabled=true;
  ptSmartRefresh();openDialog('importDialog');
  reportImportStatus(job,'正在讀取檔案清單…','此階段不會修改任何原始 iCloud 檔案。');
  await nextUIFrame();
  let reloadTrack=null;
  try{
    const files=Array.from(fileList||[]);
    const groups=new Map();let valid=0;
    for(let i=0;i<files.length;i++){
      if(job.cancelled)break;
      const file=files[i];
      const relative=file.webkitRelativePath||'';
      if(/(?:^|\/)read(?:\/|$)/i.test(relative)){job.excludedRead++;continue;}
      if(!/\.(mp3|lrc)$/i.test(file.name))continue;
      const id=trackId(book,file.name);
      if(chapterPlan&&!chapterPlan.has(id)){job.report.push(`略過：${file.name} 不在本書本次的待同步清單中`);continue;}
      valid++;
      let group=groups.get(id);
      if(!group){group={id,book,name:readableStem(file.name),mp3:null,lrc:null};groups.set(id,group);}
      const kind=/\.mp3$/i.test(file.name)?'mp3':'lrc';
      if(group[kind]){job.duplicates++;job.report.push(`重複檔名：${file.name}；優先採用最近修改的副本`);if((group[kind].lastModified||0)<=(file.lastModified||0))group[kind]=file;}
      else group[kind]=file;
      if(i%125===0){reportImportStatus(job,'正在掃描檔名…',`已檢查 ${i+1} / ${files.length} 個檔案`);await nextUIFrame();}
    }
    job.total=groups.size;
    if(!valid){reportImportStatus(job,'沒有找到可匯入的章節',chapterPlan?'請選這本書待同步清單上的原檔名。':'請從「檔案」App 選擇 .mp3 與 .lrc 檔案，或用 Windows 選整個 output_mp3。');return;}
    const bytes=[...groups.values()].reduce((sum,g)=>sum+(g.mp3?.size||0),0);
    if(!job.cancelled && (groups.size>120||bytes>300*1024*1024)){
      const go=confirm(`你選擇了 ${groups.size} 組章節，MP3 合計約 ${displayBytes(bytes)}。\n\n在 iPhone 匯入數百章可能耗時、耗電且佔用大量本機儲存。\n建議先選 20–50 章測試。\n\n要繼續本次大量匯入嗎？`);
      if(!go){job.cancelled=true;job.report.push('使用者取消大量匯入；尚未寫入本批音訊。');}
    }
    // Individual transactions keep completed chapters durable if iOS suspends the PWA.
    const force=forceReplace??$('forceImportReplace').checked;
    let processed=0;
    for(const group of groups.values()){
      if(job.cancelled)break;
      try{
        const old=await getStore('tracks',group.id);
        if(!chapterPlan&&!old&&!group.mp3){job.orphans++;job.skipped++;job.report.push(`未配對 MP3：${group.name}.lrc`);processed++;}
        else{
          const expected=chapterPlan?.get(group.id);
          const freshLrc=group.lrc&&(!expected||expected.entry.lrcSignature)?await group.lrc.text():null;
          const lyricsChanged=freshLrc!==null && freshLrc!==(old?.lrcText||'');
          const signature=group.mp3?`${group.mp3.size}:${group.mp3.lastModified||0}`:null;
          const signatureMatches=!!old&&!!group.mp3&&old.bytes===group.mp3.size&&
            (!old.mp3Signature || old.mp3Signature===signature);
          // A chapter metadata record may exist without its MP3. Check before skipping,
          // otherwise a failed historical import could never repair that chapter.
          const hasStoredAudio=signatureMatches?await hasAudioKey(group.id):false;
          let sameAudio=signatureMatches&&hasStoredAudio;
          let digest=null;
          if(sameAudio&&!expected&&!force){
            digest=await digestChapterAudio(group.mp3);
            if(digest){
              const oldDigest=old.mp3Digest||await digestChapterAudio((await getStore('audio',old.id))?.blob);
              if(oldDigest)sameAudio=oldDigest===digest;
            }
          }
          if(group.mp3&&!group.lrc&&!old?.hasLrc){job.missingLrc++;job.report.push(`缺少 LRC：${group.name}.mp3`);}
          const writeAudio=!!group.mp3&&(expected ? expected.audio : (!old||force||!sameAudio));
          if(writeAudio&&!digest)digest=await digestChapterAudio(group.mp3);
          if(expected)verifyChapterSelection(expected,group,digest,freshLrc);
          const updateMeta=!old||writeAudio||lyricsChanged;
          if(!updateMeta){job.skipped++;processed++;}
          else{
            const meta={...old,id:group.id,book:group.book,name:group.name,
              hasLrc:freshLrc!==null?!!freshLrc:!!old?.hasLrc,
              lrcText:freshLrc!==null?freshLrc:(old?.lrcText||''),
              bytes:writeAudio?group.mp3.size:(old?.bytes||0),
              mp3Signature:writeAudio?signature:(old?.mp3Signature||null),
              mp3Digest:writeAudio?digest:(old?.mp3Digest||null),
              syncedMp3Signature:writeAudio?(expected?.entry.signature||null):(old?.syncedMp3Signature||null),
              audioPresent:writeAudio?true:(old?.audioPresent!==false),
              updatedAt:Date.now()};
            if(writeAudio)await putTrackAndAudio(meta,group.mp3);
            else await putStore('tracks',meta);
            if(old)job.updated++;else job.added++;
            if(state.current?.id===group.id){
              state.current=meta;displayLyrics(meta.lrcText);state.lockScreenMetaKey='';updateMediaSession(true);
              if(writeAudio&&audio.paused)reloadTrack={meta,token:state.loadingToken};
            }
            processed++;
          }
        }
      }catch(error){job.failed++;processed++;const desc=`${group.name}：${error?.message||error}`;job.report.push(desc);console.warn('匯入失敗',desc);
        if(error?.name==='QuotaExceededError'||/quota|storage|空間不足/i.test(error?.message||'')){
          job.cancelled=true;job.report.push('裝置儲存空間可能不足，已停止後續寫入；先清理空間後再繼續。');
        }
      }
      if(processed===1||processed%3===0||processed===groups.size){
        reportImportStatus(job,job.cancelled?'準備停止…':'正在儲存 MP3 / LRC…',`${group.name} · 已完成 ${processed} 組`,processed);
        await nextUIFrame();
      }
    }
    reportImportStatus(job,job.cancelled?'匯入已停止':'匯入已完成',
      job.cancelled?'已成功匯入的章節保留；重新選同一批可略過已有章節。':`成功處理 ${processed} 組；未配對 LRC ${job.orphans}，Read 跳過 ${job.excludedRead}；可下載報告。`,processed);
  }catch(error){job.failed++;job.report.push('整批中斷：'+(error?.stack||error));reportImportStatus(job,'匯入發生錯誤',error?.message||String(error));console.error(error);}
  finally{
    $('cancelImport').disabled=true;
    localStorage.removeItem(IMPORT_CHECKPOINT_KEY);
    $('filePicker').value='';$('folderPicker').value='';
    try{
      await refreshLibrary(book);
      const tappedChapter=pendingChapterTap?.book===book?pendingChapterTap:null;
      if(tappedChapter)pendingChapterTap=null;
      if(reloadTrack&&state.current?.id===reloadTrack.meta.id&&state.loadingToken===reloadTrack.token&&audio.paused){
        await loadTrack(reloadTrack.meta,{autoplay:false});
      }
      if(pendingSyncedResumeId().startsWith(book+'\u0000')&&audio.paused){
        const message=await prepareSyncedResume();
        $('syncStatus').textContent=message||'已套用新版檔案及電腦的續聽位置，按播放即可繼續。';
      }
      renderChapterSync();
      if(tappedChapter){
        const ready=state.tracks.find(track=>track.id===tappedChapter.id&&track.audioPresent!==false);
        if(ready&&await hasAudioKey(ready.id)){
          // iOS may reject autoplay after an async file import; load without autoplay.
          await loadTrack(ready,{autoplay:false});
          $('playStatus').textContent='已匯入這一章，請按播放';
          toast('本章 MP3 已匯入，按播放開始收聽',4502);
        }else if(!job.cancelled){
          toast('尚未找到本章 MP3，請選擇同名 MP3；LRC 可一起選取',5500);
        }
      }
    }catch(err){console.warn('刷新書庫失敗',err);}
    job.running=false;
    $('closeImport').disabled=false;$('downloadImportReport').disabled=false;
    for(const id of ['importBtn','folderBtn','deleteBookBtn'])$(id).disabled=!state.selectedBook;
    ptSmartRefresh();showStorageEstimate();
    toast(`匯入${job.cancelled?'已停止':'完成'}：新增 ${job.added}，更新 ${job.updated}，略過 ${job.skipped}，失敗 ${job.failed}`,6500);
  }
}
async function imageToBlob(file){if(file.size>20*1024*1024)throw new Error('图片超过 20MB，请压缩后重试');if(!file.type.startsWith('image/')&&!/\.(png|jpe?g|webp|heic|heif)$/i.test(file.name))throw new Error('请选择 JPG、PNG 或其他有效图片');const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(new Error('无法读取封面图片，建议转换成 JPG'));img.src=url;});const ratio=Math.min(1,960/img.naturalWidth,1280/img.naturalHeight);const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));if(!blob)throw new Error('无法转换图片');return blob;}finally{URL.revokeObjectURL(url);}}
async function setCover(file){const book=state.selectedBook;if(!book||!file)return;try{const blob=await imageToBlob(file);const previous=getBook(book);await putStore('books',{...previous,coverBlob:blob,updatedAt:Date.now()});revokeCover(book);await refreshLibrary(book);if(state.current?.book===book)updateMediaSession();toast('封面已保存！关闭再打开也不会消失');}catch(error){console.error(error);toast(error.message||'封面导入失败');}finally{$('coverPicker').value='';}}
async function deleteBook(){const book=state.selectedBook;if(!book)return;const displayName=bookTitle(book);const count=sortedBookTracks(book).length;const message=`确定从 Lyra 删除《${bookTitle(book)}》吗？\n\n将删除这本书的封面、${count} 章 MP3/LRC 副本以及全部播放记录。\n\n⚠️ 此操作无法撤销，但不会删除 iPhone「文件」App 中的原始文件。`;if(!confirm(message))return;try{if(state.current?.book===book)clearCurrent('请选择章节开始播放');await deleteBookData(book);const tombstones=loadDeletedBooks();tombstones[book]=Date.now();writeDeletedBooks(tombstones);revokeCover(book);localStorage.removeItem('lyra-last-book-track:'+book);await refreshLibrary(null);
    if(!state.current){
      const remaining=state.selectedBook?sortedBookTracks(state.selectedBook):[];
      const lastId=localStorage.getItem('lyra-last-book-track:'+state.selectedBook);
      const next=remaining.find(t=>t.id===lastId) || remaining[0];
      if(next)await loadTrack(next,{autoplay:false});else clearCurrent('请选择章节开始播放');
    }
    toast(`已删除《${displayName}》，其他小说保持不变`);}catch(error){console.error(error);toast('删除失败，请重试');}}
function parseLRC(source){const entries=[];let offset=0;for(const raw of(source||'').replace(/^\uFEFF/,'').split(/\r?\n/)){const shift=raw.match(/^\s*\[offset\s*:\s*([+-]?\d+)\s*\]/i);if(shift){offset=Number(shift[1])/1000;continue;}const stamps=[...raw.matchAll(/\[(?:(\d+):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];if(!stamps.length)continue;const words=raw.replace(/\[(?:(\d+):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g,'').trim();if(!words)continue;for(const x of stamps){const hours=Number(x[1]||0),mins=Number(x[2]),secs=Number(x[3]);if(secs>=60||(x[1]&&mins>=60))continue;const fraction=Number(`0.${x[4]||'0'}`);entries.push({time:Math.max(0,hours*3600+mins*60+secs+fraction+offset),text:words});}}entries.sort((a,b)=>a.time-b.time);return entries;}
function displayPlaceholder(title,note){const el=$('lyricsWindow');el.replaceChildren();const box=document.createElement('div');box.className='lyrics-placeholder';const symbol=document.createElement('span');symbol.textContent='“';const p=document.createElement('p');p.textContent=title;const small=document.createElement('small');small.textContent=note;box.append(symbol,p,small);el.append(box);}
// Use the true scroll viewport rather than subtracting offsetTop values from
// different offsetParents.  That mixed-coordinate calculation in v3.7.2 worked
// in fullscreen but placed highlighted lines near the bottom in normal mode.
function syncLyricsViewportPadding(){
  const win=$('lyricsWindow');
  if(!win)return;
  const lines=win.querySelectorAll('.lyric-line');
  // Enough padding is crucial: without it the first/last line cannot reach
  // the center, because scrollTop is clamped by the browser.
  let before=24,after=24;
  if(state.lyricsCentered&&lines.length&&win.clientHeight>0){
    const viewport=win.clientHeight;
    before=Math.max(18,Math.ceil((viewport-lines[0].getBoundingClientRect().height)/2));
    after=Math.max(18,Math.ceil((viewport-lines[lines.length-1].getBoundingClientRect().height)/2));
  }
  win.style.setProperty('--lyrics-pad-start',before+'px');
  win.style.setProperty('--lyrics-pad-end',after+'px');
}
function centerActiveLyric(el,force=false){
  const win=$('lyricsWindow');
  if(!el||!win||win.clientHeight<1)return;
  // Coordinates are from the same viewport, so this works in both normal
  // player mode and maximized mode, with or without headers above it.
  const viewportRect=win.getBoundingClientRect();
  const lineRect=el.getBoundingClientRect();
  const currentCenter=lineRect.top+lineRect.height/2;
  const viewportCenter=viewportRect.top+viewportRect.height/2;
  const desired=win.scrollTop+(currentCenter-viewportCenter);
  const maxTop=Math.max(0,win.scrollHeight-win.clientHeight);
  const top=Math.max(0,Math.min(maxTop,desired));
  if(Math.abs(top-win.scrollTop)<1)return;
  if(force){
    // A forced center must be instantaneous even if CSS sets scroll-behavior:smooth.
    // This also prevents a visible drift after resizing/maximizing lyrics.
    const former=win.style.scrollBehavior;
    win.style.scrollBehavior='auto';win.scrollTo({top,behavior:'instant'});win.style.scrollBehavior=former;
  }else win.scrollTo({top,behavior:'smooth'});
}
function displayLyrics(lrc){
  state.lines=parseLRC(lrc);
  state.lineIndex=-1;
  const container=$('lyricsWindow');
  container.replaceChildren();
  if(!state.lines.length){
    $('lrcState').textContent='· 无时间轴';
    displayPlaceholder('还没有同步文字','导入同名 .lrc 文件即可同步显示');
    syncLyricsViewportPadding();
    return;
  }
  $('lrcState').textContent=`· ${state.lines.length} 行`;
  const frag=document.createDocumentFragment();
  state.lines.forEach((line,i)=>{
    const element=document.createElement('div');
    element.className='lyric-line';
    element.dataset.index=i;
    element.textContent=line.text;
    element.title=`${formatTime(line.time)} · 点击跳转`;
    frag.append(element);
  });
  container.append(frag);
  syncLyricsViewportPadding();
  container.scrollTop=0;
  updateLyrics(true);
}
function lyricIndex(time){
  let low=0,high=state.lines.length-1,result=-1;
  while(low<=high){
    const mid=(low+high)>>1;
    if(state.lines[mid].time<=time){result=mid;low=mid+1;}
    else high=mid-1;
  }
  return result;
}
function updateLyrics(force=false){
  if(!state.lines.length)return;
  const idx=lyricIndex((Number(audio.currentTime)||0)-state.delay);
  if(idx===state.lineIndex&&!force)return;
  const win=$('lyricsWindow');
  const lines=win.querySelectorAll('.lyric-line');
  if(state.lineIndex>=0&&lines[state.lineIndex])lines[state.lineIndex].classList.remove('active');
  state.lineIndex=idx;
  if(document.body.dataset.ptDepth==='on'){for(const el of win.querySelectorAll('[data-pt-depth]'))delete el.dataset.ptDepth;for(let j=Math.max(0,idx-2);j<=Math.min(lines.length-1,idx+2);j++)lines[j].dataset.ptDepth=String(Math.abs(j-idx));}
  if(idx>=0&&lines[idx]){
    const el=lines[idx];
    el.classList.add('active');
    // "Free scroll" means no automatic scrolling; auto-follow only occurs
    // in centered mode, and temporarily pauses while the user reads manually.
    if(state.lyricsCentered&&Date.now()>=state.userScrollUntil){
      centerActiveLyric(el,force);
    }
  }
}
async function saveProgress(ended=false){if(ptHProtectTruncated(ptRawAudio))return;if(!state.db||!state.current||state.suppressProgressWrites||!state.fileUrl||audio.readyState<1||!Number.isFinite(audio.duration)||audio.duration<=0)return;const id=state.current.id;const done=ended||audio.ended;const record={id,position:done?(Number(audio.duration)||0):(Number(audio.currentTime)||0),ended:done,updatedAt:Date.now()};state.progresses.set(id,record);try{await putStore('progress',record);}catch(error){console.warn('进度保存失败：',error);}}
// Preload exactly one next chapter while native narration is still playing.
// Never allocate another media element or treat a temporary Hold WAV as a chapter.
let ptNextWarm=null;
function ptNextTarget(completed,mode=state.playMode){
 if(!completed)return null;
 if(mode==='repeat-one')return {track:completed,restart:true};
 const list=sortedBookTracks(completed.book),i=list.findIndex(t=>t.id===completed.id);
 if(i>=0&&i<list.length-1)return {track:list[i+1],restart:false};
 if(i>=0&&mode==='repeat-all'&&list.length)return {track:list[0],restart:true};
 return null;
}
function ptNextInvalidate(){ptNextWarm=null;}
function ptNextWarmChapter(){
 const current=state.current,target=ptNextTarget(current);
 if(!state.db||!current||!target||state.suppressProgressWrites||state.importJob?.running||state.episodeDeleteRunning||ptHSnapshot||!state.fileUrl)return;
 const track=target.track,mode=state.playMode,token=state.loadingToken;
 if(ptNextWarm?.from===current.id&&ptNextWarm.track===track&&ptNextWarm.mode===mode&&ptNextWarm.token===token)return;
 const entry={from:current.id,track,mode,token,blob:null};ptNextWarm=entry;
 Promise.resolve(getStore('audio',track.id)).then(stored=>{
  if(ptNextWarm!==entry||state.loadingToken!==token)return;
  if(stored?.blob){entry.blob=stored.blob;ptRLog('AUTO next MP3 ready');}
  else{ptNextInvalidate();ptRLog('AUTO next MP3 missing');}
 }).catch(()=>{if(ptNextWarm===entry)ptNextInvalidate();ptRLog('AUTO next MP3 read failed');});
}
function ptNextTake(completed,target){
 const entry=ptNextWarm;
 if(!entry?.blob||entry.from!==completed.id||entry.track!==target.track||entry.mode!==state.playMode||entry.token!==state.loadingToken||state.suppressProgressWrites||state.importJob?.running||state.episodeDeleteRunning||ptHSnapshot)return null;
 ptNextInvalidate();
 return {blob:entry.blob,progress:state.progresses.get(target.track.id)||null};
}

function releaseAudio(){ptNextInvalidate();ptHDiscard('章節釋放');ptRInvalidate('章節釋放');ptRStop('章節釋放',true);if(!audio.paused)state.skipNextPauseAutoSync=true;audio.pause();audio.removeAttribute('src');audio.load();if(state.fileUrl)URL.revokeObjectURL(state.fileUrl);state.fileUrl=null;}
function updateStoryArt(){const cover=$('currentCover'),fallback=$('storyArtFallback');const book=getBook(state.current?.book||state.selectedBook);const title=book?bookTitle(book.id):'选择一本小说';$('storyBookName').textContent=title;$('storyBookName').title=title;$('storyBookName').classList.toggle('long-title',title.length>15);const url=coverUrl(book);if(url){cover.src=url;cover.hidden=false;fallback.hidden=true;}else{cover.hidden=true;cover.removeAttribute('src');fallback.hidden=false;}}
// Experimental lock-screen subtitles use OS media metadata, not native system karaoke lyrics.
// iOS may throttle/suspend background JavaScript, timeupdate and metadata rendering.
// No background polling: react only to actual audio events, and throttle metadata changes.
const LOCKSCREEN_MODE_KEY='pinetree-lockscreen-mode-v37';
// Only update when the LRC sentence actually changes; speed caps bursts of
// exceptionally short lines. iOS controls final lock-screen paint latency.
const LOCKSCREEN_SPEED_KEY='pinetree-lockscreen-speed-v371';
const LOCKSCREEN_INTERVALS=Object.freeze({fast:650,balanced:1500,quiet:3500});
function safeLyricTitle(text){
  // Prevent very long/wrapped metadata and control characters in the lock screen.
  return Array.from(String(text||'').replace(/[\u0000-\u001F\u007F]+/g,' ').replace(/\s+/g,' ').trim()).slice(0,64).join('');
}
function lockScreenLineIndex(){
  if(!state.current||!state.lines.length)return -1;
  return lyricIndex((Number(audio.currentTime)||0)-state.delay);
}
function lockScreenInfo(){
  // v4.3.3 compatibility: the selected LRC mode determines the system metadata.
  // Never silently replace an LRC sentence with a fixed chapter just because
  // the PWA was backgrounded or headphones are connected.
  const chapter=chapterDisplayName(state.current?.name||'未選擇章節');
  const book=state.current?bookTitle(state.current.book):'PineTree 有聲書';
  const index=state.lockScreenMode==='lyrics'?lockScreenLineIndex():-1;
  const lyric=index>=0?safeLyricTitle(state.lines[index]?.text):'';
  const active=state.lockScreenMode==='lyrics'&&!!lyric;
  return {title:active?lyric:chapter,artist:active?chapter:'PineTree 有聲書',album:book,
    key:`${state.current?.id||''}|${state.lockScreenMode}|${active?index:'chapter'}|${active?lyric:''}`,active};
}
/* Audio Control Center: relocate existing settings nodes, never clone controls
 * or modify the H7 playback engine, storage, listeners, or mode defaults. */
function ptAudioCenterElement(tag,{id='',className='',text=''}={}){
  const el=document.createElement(tag);if(id)el.id=id;if(className)el.className=className;if(text)el.textContent=text;return el;
}
function ptAudioCenterButton(id,text,className='btn btn-quiet'){
  const el=ptAudioCenterElement('button',{id,className,text});el.type='button';return el;
}
function ptAudioCenterFold(label,children){
  const details=ptAudioCenterElement('details',{className:'pt-audio-fold'});
  details.append(ptAudioCenterElement('summary',{text:label}),...children);return details;
}
function ptAudioCenterRefresh(){
  const dialog=$('ptAudioCenter');if(!dialog)return;
  const hold=$('ptAmbientHold'),mix=$('ptAmbientMix'),enabled=$('ptAmbientMixEnabled');
  const mode=document.querySelector('input[name="ptRecoveryMode"]:checked')?.value||'standard';
  const modeName=({silent:'單音軌保活',smart:'智慧恢復',standard:'標準模式',experimental:'舊實驗保活'})[mode]||'標準模式';
  const holdName=hold?ptAmbientName(hold.value):'完全無聲',mixName=enabled?.checked&&mix?ptAmbientName(mix.value):'關閉';
  const button=$('lockScreenOpen'),holdQuick=$('ptAudioHoldQuick'),mixQuick=$('ptAudioMixQuick');
  if(button){const compact=!!$('ptUiLockScreen');button.textContent=compact?'音效控制 ♪':'♫ '+modeName;button.title=compact?modeName+'｜暫停：'+holdName+'｜背景：'+mixName:'播放引擎：'+modeName;button.setAttribute('aria-label',compact?'音效控制 ♪，'+button.title:'播放引擎與音效，'+modeName);}
  if(holdQuick){holdQuick.textContent='暫停音效 · '+holdName;holdQuick.title=mode==='silent'?'暫停時的音效：'+holdName:'暫停音效待命；選擇單音軌保活後生效';holdQuick.dataset.active=String(mode==='silent');}
  if(mixQuick){mixQuick.textContent='說書背景音 · '+mixName;mixQuick.title='說書背景音：'+mixName;mixQuick.dataset.active=String(!!enabled?.checked&&mix?.value!=='silent');}
  const summary=$('ptAudioCenterSummary');if(summary)summary.textContent=modeName+' · 暫停：'+holdName+' · 背景：'+mixName;
  const imSound=$('ptImSound');if(imSound){imSound.title=modeName+'｜暫停：'+holdName+'｜背景：'+mixName;imSound.setAttribute('aria-label','音效控制 ♪，'+imSound.title);}
  const topEngine=$('ptUiTopEngine'),topHold=$('ptUiTopHold');
  if(topEngine){topEngine.title=modeName+'｜暫停：'+holdName+'｜背景：'+mixName;topEngine.setAttribute('aria-label','音效控制 ♪，'+topEngine.title);}
  if(topHold){topHold.title='暫停音效：'+holdName;topHold.setAttribute('aria-label',topHold.title);}
}
function ptAudioCenterOpen(section='engine'){
  const dlg=$('ptAudioCenter');
  if(!dlg){refreshLockScreenControls();openDialog('lockScreenDialog');return;}
  ptAudioCenterRefresh();if($('ptUiToggle-header'))ptUiOpenAudio();else openDialog('ptAudioCenter');
  const target=section==='hold'?$('ptAmbientHold'):section==='mix'?$('ptAmbientMix'):null;
  if(target)requestAnimationFrame(()=>{if(dlg.open)target.closest('.sync-guide')?.scrollIntoView({block:'start',behavior:'auto'});});
  else dlg.scrollTop=0;
}
function ptAudioCenterInstall(){
  if($('ptAudioCenter'))return true;
  const original=$('lockScreenDialog'),entry=$('lockScreenOpen'),status=$('ptRecoveryStatus');
  const field=status?.closest('fieldset'),hold=$('ptAmbientHold')?.closest('.sync-guide'),mix=$('ptAmbientMix')?.closest('.sync-guide');
  const compat=$('iosSingleButtonCompatibility')?.closest('.sync-guide'),diag=$('ptRecoveryDiagnostic')?.closest('.sync-guide'),headphone=$('headphoneDiagnostic')?.closest('.sync-guide');
  const silent=field?.querySelector('input[name="ptRecoveryMode"][value="silent"]')?.closest('label');
  const legacy=field?[...field.querySelectorAll('input[name="ptRecoveryMode"]')].filter(input=>input.value!=='silent').map(input=>input.closest('label')).filter(Boolean):[];
  if(!original||!entry||!field||!hold||!mix||!silent||legacy.length!==3)return false;
  const panel=ptAudioCenterElement('dialog',{id:'ptAudioCenter',className:'drawer-dialog pt-audio-center'});
  panel.setAttribute('aria-label','播放引擎與音效');
  const inner=ptAudioCenterElement('div',{className:'dialog-inner'}),head=ptAudioCenterElement('div',{className:'dialog-head'}),titles=ptAudioCenterElement('div');
  titles.append(ptAudioCenterElement('span',{className:'dialog-kicker',text:'AUDIO CONTROL CENTER'}),ptAudioCenterElement('h2',{text:'播放引擎與音效'}),ptAudioCenterElement('p',{id:'ptAudioCenterSummary'}));
  const close=ptAudioCenterButton('ptAudioCenterClose','×','close-action');close.setAttribute('aria-label','關閉音效設定');head.append(titles,close);
  close.addEventListener('click',()=>closeDialog('ptAudioCenter'));
  panel.addEventListener('click',e=>{if(e.target===panel)closeDialog('ptAudioCenter');});
  const advanced=ptAudioCenterButton('ptAudioAdvanced','鎖屏字幕、耳機與診斷 ›');
  advanced.addEventListener('click',()=>{closeDialog('ptAudioCenter');refreshLockScreenControls();openDialog('lockScreenDialog');});
  const advancedNote=ptAudioCenterElement('p',{className:'dialog-note',text:'iPhone 鎖屏時，說書背景音會暫停以保護媒體控制；解鎖後若仍在說書則自動恢復。暫停音效保活不受影響。'});
  inner.append(head,field,advancedNote,advanced);panel.append(inner);document.body.append(panel);
  const legend=field.querySelector('legend');if(legend)legend.textContent='播放引擎';
  // Reorder only the existing radio labels. Radio identity and name are unchanged.
  const mainTitle=silent.querySelector('strong'),mainHelp=silent.querySelector('small');
  if(mainTitle)mainTitle.textContent='單音軌保活 · Silent / Ambient Hold（推薦）';
  if(mainHelp)mainHelp.textContent='iOS 專用。保留小說斷點及鎖屏續播；可選無聲或環境音，受 iOS 背景限制。重新開啟 App 須再次選擇。';
  const legacyFold=ptAudioCenterFold('備用播放引擎 · 標準／智慧／舊實驗',legacy);
  field.append(legacyFold);
  const holdTitle=hold.querySelector('strong'),mixTitle=mix.querySelector('strong');
  if(holdTitle)holdTitle.textContent='暫停時的音效';
  if(mixTitle)mixTitle.textContent='說書背景音';
  const holdText=hold.querySelector('p');if(holdText)holdText.textContent='選擇單音軌保活後，暫停小說時播放所選音效；完全無聲仍保留保活功能。';
  const mixNotes=mix.querySelectorAll('.dialog-note');const mixNote=[...mixNotes].find(el=>el.id!=='ptAmbientMixStatus');if(mixNote)mixNote.textContent='iPhone 鎖屏時暫停混音，解鎖後自動恢復。';
  // Keep all legacy controls reachable, but collapse noisy diagnostic blocks.
  const originalTitle=original.querySelector('.dialog-head h2');
  if(originalTitle)originalTitle.textContent='鎖屏字幕與進階設定';
  for(const input of original.querySelectorAll('input[name="lockScreenMode"]')){
    const label=input.closest('label'),strong=label?.querySelector('strong');
    if(strong)strong.textContent=input.value==='lyrics'?'LRC 逐句字幕':'標準章節資訊';
  }
  if(compat){const fold=ptAudioCenterFold('耳機相容性 · 建議保留',[]);compat.before(fold);fold.append(compat);}
  const oldHelp=[...original.querySelectorAll('.sync-guide')].find(el=>el.querySelector('strong')?.textContent.trim()==='鎖屏久暫停後的續播');
  if(oldHelp){const fold=ptAudioCenterFold('相容性說明',[]);oldHelp.before(fold);fold.append(oldHelp);}
  if(diag||headphone){
    const first=diag||headphone,fold=ptAudioCenterFold('進階診斷 · 鎖屏恢復與耳機事件',[]);
    first.before(fold);if(diag)fold.append(diag);if(headphone&&headphone!==diag)fold.append(headphone);
  }
  const back=ptAudioCenterButton('ptAudioBack','‹ 返回播放引擎與音效');
  back.addEventListener('click',()=>{closeDialog('lockScreenDialog');ptAudioCenterOpen();});
  original.querySelector('.dialog-inner')?.append(back);
  const holdQuick=ptAudioCenterButton('ptAudioHoldQuick','暫停音效','tiny-action pt-audio-quick'),mixQuick=ptAudioCenterButton('ptAudioMixQuick','說書背景音','tiny-action pt-audio-quick');
  entry.after(holdQuick,mixQuick);entry.parentElement?.classList.add('pt-audio-quick-parent');
  holdQuick.addEventListener('click',()=>ptAudioCenterOpen('hold'));mixQuick.addEventListener('click',()=>ptAudioCenterOpen('mix'));
  field.addEventListener('change',ptAudioCenterRefresh);field.addEventListener('input',ptAudioCenterRefresh);
  // Safety fallback updates radios programmatically; existing status changes also refresh the shortcuts.
  if(typeof MutationObserver!=='undefined')new MutationObserver(ptAudioCenterRefresh).observe(status,{childList:true,characterData:true,subtree:true});
  ptAudioCenterRefresh();return true;
}
/* Collapsible UI: presentation-only, independent of playback and immersive mode. */
const PT_UI_LAYOUT_KEY='pinetree-ui-layout-v453';
const PT_UI_SECTIONS=['library','header','tools','context'];
let ptUiHelpSerial=0;
let ptUiCollapsed={};
function ptUiNormalize(v){return Object.fromEntries(PT_UI_SECTIONS.map(k=>[k,v?.[k]===true]));}
function ptUiRelayout(){
  requestAnimationFrame(()=>{if(!state.immersive){syncLyricsViewportPadding();updateLyrics(true);}});
}
function ptUiApply(){
  for(const key of PT_UI_SECTIONS){
    const hidden=!!ptUiCollapsed[key];
    document.body.classList.toggle('pt-ui-hide-'+key,hidden);
    const b=$('ptUiToggle-'+key);
    if(b){b.setAttribute('aria-expanded',String(!hidden));b.textContent=(hidden?'＋ ':'− ')+({library:'章節',header:'選單',tools:'字幕工具',context:'快捷設定'})[key];}
  }
  ptUiRelayout();
}
function ptUiToggle(key){
  if(!PT_UI_SECTIONS.includes(key))return;
  ptUiCollapsed[key]=!ptUiCollapsed[key];try{localStorage.setItem(PT_UI_LAYOUT_KEY,JSON.stringify(ptUiCollapsed));}catch(_){}
  ptUiApply();
}
function ptUiGroup(host,id,label,ids){
  const nodes=ids.map($).filter(el=>el&&el.parentElement===host);
  if(nodes.length<2)return;
  const group=ptAudioCenterElement('div',{id,className:'pt-ui-tool-group'});
  group.setAttribute('role','group');group.setAttribute('aria-label',label);
  nodes[0].before(group);group.append(...nodes);
}
function ptUiDockEligible(){
  return !!window.matchMedia?.('(min-width: 1280px) and (min-height: 650px) and (pointer: fine)').matches&&!state.immersive&&!state.lyricsMax&&!state.focusMode;
}
function ptUiReleaseDock(){
  const d=$('ptAudioCenter');
  if(!d?.classList.contains('pt-ui-docked'))return;
  d.classList.remove('pt-ui-docked');document.body.classList.remove('pt-ui-dock-open');
  document.body.append(d);ptUiRelayout();
}
function ptUiOpenAudio(){
  const d=$('ptAudioCenter'),layout=document.querySelector('.app-shell .layout');
  if(!d||d.open)return;
  if(layout&&ptUiDockEligible()&&typeof d.show==='function'){
    layout.append(d);d.classList.add('pt-ui-docked');
    try{d.show();document.body.classList.add('pt-ui-dock-open');ptUiRelayout();return;}
    catch(_){ptUiReleaseDock();}
  }
  openDialog('ptAudioCenter');
}
function ptUiCheckDock(){
  const d=$('ptAudioCenter');
  if(d?.classList.contains('pt-ui-docked')&&!ptUiDockEligible()){if(d.open)d.close();ptUiReleaseDock();}
}
function ptUiToggleButton(key,host,placement='after'){
  if(!host)return;
  const b=ptAudioCenterButton('ptUiToggle-'+key,'','tiny-action pt-ui-toggle');
  const target=key==='library'?document.querySelector('.app-shell .library'):host;
  if(target){if(!target.id)target.id='ptUiRegion-'+key;b.setAttribute('aria-controls',target.id);}
  b.addEventListener('click',()=>ptUiToggle(key));
  if(placement==='before')host.before(b);else host.after(b);
  return b;
}
function ptUiMoreInstall(header){
  if(!header)return;
  const panel=ptAudioCenterElement('dialog',{id:'ptUiMoreDialog',className:'drawer-dialog pt-ui-more'});
  panel.setAttribute('aria-label','更多功能');
  const inner=ptAudioCenterElement('div',{className:'dialog-inner'}),head=ptAudioCenterElement('div',{className:'dialog-head'});
  const close=ptAudioCenterButton('ptUiMoreClose','×','close-action');close.setAttribute('aria-label','關閉更多功能');
  head.append(ptAudioCenterElement('h2',{text:'更多功能'}),close);inner.append(head);
  const group=ptAudioCenterElement('div',{className:'pt-ui-more-grid'});
  const engine=ptAudioCenterButton('ptUiTopEngine','音效控制 ♪');
  engine.addEventListener('click',()=>{closeDialog('ptUiMoreDialog');ptAudioCenterOpen();});
  group.append(engine);
  for(const [id,name] of [['immersiveEnter','✦ 沉浸模式']]){
    const original=$(id);if(!original||!header.contains(original))continue;
    const b=ptAudioCenterButton('ptUiMore-'+id,name);
    b.addEventListener('click',()=>{closeDialog('ptUiMoreDialog');original.click();});
    group.append(b);original.classList.add('pt-ui-relocated');
  }
  const net=$('networkBadge');if(net&&header.contains(net)){
    const readout=ptAudioCenterElement('p',{className:'dialog-note'});readout.textContent=net.textContent;
    inner.append(readout);net.classList.add('pt-ui-relocated');
    if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{readout.textContent=net.textContent;}).observe(net,{childList:true,characterData:true,subtree:true});
  }
  inner.append(group);panel.append(inner);document.body.append(panel);
  close.addEventListener('click',()=>closeDialog('ptUiMoreDialog'));
  panel.addEventListener('click',e=>{if(e.target===panel)closeDialog('ptUiMoreDialog');});
  const more=ptAudioCenterButton('ptUiMore','⋯ 更多','top-action pt-ui-top-action');
  more.addEventListener('click',()=>openDialog('ptUiMoreDialog'));header.append(more);
}
function ptUiChapterMenu(context){
  const original=$('forestDeleteShortcut');
  if(!original||!context.contains(original))return;
  const wrap=ptAudioCenterElement('details',{className:'pt-ui-chapter-menu'});
  const summary=ptAudioCenterElement('summary',{className:'tiny-action',text:'本章操作 ▾'});
  const menu=ptAudioCenterElement('div',{className:'pt-ui-chapter-options'});
  const del=ptAudioCenterButton('ptUiDeleteChapter','刪除本章','tiny-action');
  del.addEventListener('click',()=>{wrap.open=false;original.click();});
  menu.append(del);wrap.append(summary,menu);original.before(wrap);original.classList.add('pt-ui-relocated');
}
function ptUiInfo(anchor,nodes,label,position='after'){
  const source=nodes.filter(n=>n&&!n.id&&n.textContent.trim()&&!n.querySelector('input,select,button,textarea,a'));
  if(!anchor||!source.length)return;
  const wrap=ptAudioCenterElement('span',{className:'pt-ui-info-wrap'});
  const b=ptAudioCenterButton('','ⓘ','pt-ui-info');b.setAttribute('aria-label',label+'：詳細說明');b.setAttribute('aria-expanded','false');
  // Use one real disclosure button; native text nodes stay available to assistive technology on demand.
  const tip=ptAudioCenterElement('span',{id:'ptUiHelp-'+(++ptUiHelpSerial),className:'pt-ui-info-text'});tip.hidden=true;b.setAttribute('aria-controls',tip.id);
  tip.textContent=source.map(n=>n.textContent.trim()).join('\n');
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();tip.hidden=!tip.hidden;b.setAttribute('aria-expanded',String(!tip.hidden));});
  if(anchor.tagName==='LABEL'&&anchor.classList.contains('lockscreen-choice')){
    const row=ptAudioCenterElement('div',{className:'pt-ui-radio-row'});
    anchor.before(row);row.append(anchor,b,tip);
  }else{
    wrap.append(b);if(position==='inside')anchor.append(wrap);else anchor.after(wrap);
    wrap.after(tip);
  }
  for(const n of source)n.classList.add('pt-ui-description');
}
function ptUiCompactInfo(){
  const panel=$('ptAudioCenter'),advanced=$('lockScreenDialog');
  if(!panel)return;
  for(const root of [panel,advanced].filter(Boolean)){
    // Radio descriptions must not accidentally select the corresponding mode.
    for(const label of root.querySelectorAll('.lockscreen-choice')){
      const small=[...label.querySelectorAll('small')];if(small.length)ptUiInfo(label,small,'模式說明');
    }
    for(const box of root.querySelectorAll('.sync-guide')){
      const title=[...box.children].find(n=>n.tagName==='STRONG');
      if(title)ptUiInfo(title,[...box.children].filter(n=>n.tagName==='P'),title.textContent.trim());
    }
  }
  const privateStatus=$('ptPrivateCampfireStatus'),privateBox=privateStatus?.closest('.sync-guide');
  if(privateBox)privateBox.classList.add('pt-ui-private-sound');
  // Keep the selected mode and live status visible, rather than hiding them with the help.
  const recovery=$('ptRecoveryStatus'),field=recovery?.closest('fieldset');
  const holdStatus=$('ptHoldStatus'),holdBox=$('ptAmbientHold')?.closest('.sync-guide');
  const minutes=$('ptHoldMinutes')?.closest('label');
  if(field&&recovery&&minutes){const legacy=field.querySelector('.pt-audio-fold');if(legacy)field.insertBefore(recovery,legacy);}
  if(holdStatus&&holdBox)holdBox.append(holdStatus);
  const hold=$('ptHoldMinutes')?.closest('label');
  if(hold){
    const b=ptAudioCenterElement('span',{className:'pt-ui-static-help',text:'保活到期後停止環境音，睡眠定時優先。'});
    hold.after(b);ptUiInfo(hold,[b],'保活上限');
  }
  const intro=panel.querySelector('.dialog-inner > .dialog-note');
  if(intro)ptUiInfo($('ptAudioAdvanced'),[intro],'iPhone 鎖屏混音');
}
// Regular-player UI only: keep original speed controls and playback modes intact.
function ptUiSpeedRefresh(){
  for(const [toggleId,selectId] of [['ptUiSpeedToggle','ptUiPlayModeSelect'],['ptImSpeedToggle','ptImPlayModeSelect']]){
    const toggle=$(toggleId),select=$(selectId);
    if(toggle){const label='倍速 '+Number(state.speed||1).toFixed(2)+'× '+(toggle.getAttribute('aria-expanded')==='true'?'▴':'▾');if(toggle.textContent!==label)toggle.textContent=label;}
    if(select){const mode=state.playMode||'sequence';if(select.value!==mode)select.value=mode;select.title='播放模式：'+(PLAY_MODES.find(x=>x.id===mode)?.label||'順序播放');}
  }
}
function ptUiSpeedInstall(){
  if($('ptUiSpeedToggle'))return;
  const mode=$('playModeBtn'),host=mode?.closest('.speed-settings');
  if(!host)return;
  const row=ptAudioCenterElement('div',{className:'pt-ui-speed-row'});
  const toggle=ptAudioCenterButton('ptUiSpeedToggle','倍速 1.00× ▾','tiny-action');
  toggle.setAttribute('aria-expanded','false');
  const select=ptAudioCenterElement('select',{id:'ptUiPlayModeSelect',className:'pt-ui-play-mode-select'});
  select.setAttribute('aria-label','播放模式');
  for(const item of PLAY_MODES){
    const opt=ptAudioCenterElement('option',{text:item.label});opt.value=item.id;select.append(opt);
  }
  select.addEventListener('change',()=>{setPlayMode(select.value);ptUiSpeedRefresh();});
  for(const el of [...host.children])if(el!==mode)el.classList.add('pt-ui-speed-detail');
  host.classList.add('pt-ui-speed-compact');host.prepend(row);row.append(toggle,select);
  toggle.addEventListener('click',()=>{
    const open=!host.classList.contains('pt-ui-speed-expanded');
    host.classList.toggle('pt-ui-speed-expanded',open);toggle.setAttribute('aria-expanded',String(open));ptUiSpeedRefresh();ptUiRelayout();
  });
  ptUiSpeedRefresh();
  // Observe existing presentation nodes so sync, desktop mode cycling and
  // immersive changes stay reflected without replacing audio handlers.
  if(typeof MutationObserver!=='undefined'){
    const observer=new MutationObserver(ptUiSpeedRefresh);
    const value=$('speedLabel');if(value)observer.observe(value,{childList:true,characterData:true,subtree:true});
    observer.observe(mode,{attributes:true,attributeFilter:['data-mode']});
  }
}
function ptUiSoundShortcuts(context){
  const entry=$('lockScreenOpen'),hold=$('ptAudioHoldQuick'),mix=$('ptAudioMixQuick');
  if(!entry||!context.contains(entry)||!$('ptAudioCenter')||!$('lockScreenDialog'))return;
  const b=ptAudioCenterButton('ptUiLockScreen','鎖屏字幕','tiny-action pt-ui-lockscreen');
  b.addEventListener('click',()=>{refreshLockScreenControls();openDialog('lockScreenDialog');});
  entry.before(b);if(hold)hold.classList.add('pt-ui-merged-sound');if(mix)mix.classList.add('pt-ui-merged-sound');
  ptUiLockScreenRefresh();
}
function ptUiLockScreenRefresh(){
  const enabled=state.lockScreenMode==='lyrics';
  for(const id of ['ptUiLockScreen','ptImLockScreen']){
    const b=$(id);if(!b)continue;
    b.textContent='鎖屏字幕';b.dataset.active=String(enabled);
    b.title=enabled?'鎖屏字幕：已啟用':'鎖屏字幕：標準章節資訊';
    b.setAttribute('aria-label',b.title+'；點擊設定');
  }
}
/* Immersive reading-first UI, independent of regular player collapse state. */
function ptImCompactInstall(){
  const root=$('immersiveMode'),mode=$('imPlayMode'),host=mode?.closest('.im-speed');
  if(!root||!host||$('ptImSpeedToggle'))return;
  const row=ptAudioCenterElement('div',{className:'pt-im-speed-row'});
  const toggle=ptAudioCenterButton('ptImSpeedToggle','倍速 1.00× ▾','im-glass');
  toggle.setAttribute('aria-expanded','false');
  const select=ptAudioCenterElement('select',{id:'ptImPlayModeSelect',className:'pt-im-play-mode-select'});
  select.setAttribute('aria-label','播放模式');
  for(const item of PLAY_MODES){
    const opt=ptAudioCenterElement('option',{text:item.label});opt.value=item.id;select.append(opt);
  }
  select.addEventListener('change',()=>{setPlayMode(select.value);ptUiSpeedRefresh();});
  for(const el of [...host.children])if(el!==mode)el.classList.add('pt-im-speed-detail');
  host.classList.add('pt-im-speed-compact');host.prepend(row);row.append(toggle,select);
  toggle.addEventListener('click',()=>{
    const open=!host.classList.contains('pt-im-speed-expanded');
    host.classList.toggle('pt-im-speed-expanded',open);toggle.setAttribute('aria-expanded',String(open));ptUiSpeedRefresh();
  });
  const footer=root.querySelector('.im-footer'),sleep=$('imSleep'),cloud=$('imCloud'),text=$('imText');
  if(footer&&sleep&&cloud&&text&&$('ptAudioCenter')&&$('lockScreenDialog')){
    const bar=ptAudioCenterElement('div',{id:'ptImQuickActions',className:'pt-im-quick-actions'});
    const fold=ptAudioCenterButton('ptImQuickToggle','＋ 快捷設定','im-glass pt-im-quick-toggle');
    fold.setAttribute('aria-controls',bar.id);
    const sound=ptAudioCenterButton('ptImSound','音效控制 ♪','im-glass');
    const lock=ptAudioCenterButton('ptImLockScreen','鎖屏字幕','im-glass');
    const more=ptAudioCenterButton('ptImMore','更多 ▾','im-glass');
    sound.addEventListener('click',()=>ptAudioCenterOpen());
    lock.addEventListener('click',()=>{refreshLockScreenControls();openDialog('lockScreenDialog');});
    // Bookmark buttons remain accessible in a separate drawer; no data or listeners are removed.
    const book=$('imBookmark'),list=$('imBookmarkList');
    const drawer=ptAudioCenterElement('dialog',{id:'ptImMoreDialog',className:'drawer-dialog'});
    drawer.setAttribute('aria-label','沉浸模式更多功能');
    const inner=ptAudioCenterElement('div',{className:'dialog-inner'}),head=ptAudioCenterElement('div',{className:'dialog-head'});
    const close=ptAudioCenterButton('ptImMoreClose','×','close-action');
    close.setAttribute('aria-label','關閉更多功能');
    head.append(ptAudioCenterElement('h2',{text:'更多功能'}),close);
    const options=ptAudioCenterElement('div',{className:'pt-ui-more-grid'});
    for(const [original,label,id] of [[book,'收藏此句','ptImBookmarkAction'],[list,'我的書籤','ptImBookmarkListAction']]){
      if(!original)continue;
      original.classList.add('pt-im-relocated');
      const action=ptAudioCenterButton(id,label);
      action.addEventListener('click',()=>{closeDialog('ptImMoreDialog');original.click();});
      options.append(action);
    }
    inner.append(head,options);drawer.append(inner);document.body.append(drawer);
    close.addEventListener('click',()=>closeDialog('ptImMoreDialog'));
    drawer.addEventListener('click',e=>{if(e.target===drawer)closeDialog('ptImMoreDialog');});
    more.addEventListener('click',()=>openDialog('ptImMoreDialog'));
    footer.prepend(fold,bar);bar.append(sleep,lock,sound,cloud,text,more);
    const key='pinetree-immersive-quick-collapsed-v453';
    let collapsed=true;try{collapsed=localStorage.getItem(key)!=='0';}catch(_){}
    const apply=()=>{bar.hidden=collapsed;fold.setAttribute('aria-expanded',String(!collapsed));fold.textContent=(collapsed?'＋':'−')+' 快捷設定';};
    fold.addEventListener('click',()=>{
      // The Royal immersive drawer owns this button while its panel is mounted.
      if(fold.getAttribute('aria-controls')!==bar.id)return;
      collapsed=!collapsed;
      try{localStorage.setItem(key,collapsed?'1':'0');}catch(_){}
      apply();
    });
    apply();ptUiLockScreenRefresh();
  }
  ptUiSpeedRefresh();
}
function ptUiInstall(){
  if($('ptUiToggle-header'))return;
  try{ptUiCollapsed=ptUiNormalize(JSON.parse(localStorage.getItem(PT_UI_LAYOUT_KEY)||'{}'));}catch(_){ptUiCollapsed=ptUiNormalize({});}
  const header=document.querySelector('.app-shell .header-actions'),library=document.querySelector('.app-shell .library');
  const tools=document.querySelector('.app-shell .lyrics-tools'),context=document.querySelector('.app-shell .listen-extras');
  if(header){
    const hold=ptAudioCenterButton('ptUiTopHold','♨ 暫停音效','top-action pt-ui-top-action');
    hold.addEventListener('click',()=>ptAudioCenterOpen('hold'));
    hold.classList.add('pt-ui-merged-sound');header.prepend(hold);
    // Restore original top buttons, preserving all theme artwork and existing handlers.
    for(const id of ['bookManagerOpen','themeOpen']){const original=$(id);if(original&&header.contains(original)){original.classList.remove('pt-ui-relocated');header.prepend(original);}}
    ptUiMoreInstall(header);
    const toggle=ptUiToggleButton('header',header);
    if(library){const b=ptUiToggleButton('library',toggle,'before');if(b)b.classList.add('pt-ui-library-toggle');}
    // Top shortcuts stay distinct from the current-state controls in the lower row.
    header.classList.add('pt-ui-header-actions');
    if(header.parentElement){
      header.parentElement.classList.add('pt-ui-header');
      const switches=ptAudioCenterElement('div',{className:'pt-ui-header-switches'});
      header.after(switches);const librarySwitch=$('ptUiToggle-library');if(librarySwitch)switches.append(librarySwitch);switches.append(toggle);
      // Keep the actions and collapse switches in one right-aligned layout region.
      const right=ptAudioCenterElement('div',{className:'pt-ui-header-right'});
      header.before(right);right.append(header,switches);
    }
  }
  if(tools){
    ptUiGroup(tools,'ptUiFontGroup','字級',['fontMinus','fontPlus']);
    ptUiGroup(tools,'ptUiOffsetGroup','字幕校準',['offsetMinus','offsetLabel','offsetPlus']);
    ptUiGroup(tools,'ptUiViewGroup','字幕版面',['lyricsCenterToggle','toggleLyricsMax']);
    ptUiToggleButton('tools',tools);
  }
  if(context){
    ptUiSoundShortcuts(context);ptUiChapterMenu(context);const b=ptUiToggleButton('context',context,'before');
    const row=ptAudioCenterElement('div',{className:'pt-ui-context-row'});b.before(row);row.append(b,context);
  }
  const d=$('ptAudioCenter');if(d){
    d.addEventListener('close',()=>{if(!d.open)ptUiReleaseDock();});
    const close=$('ptAudioCenterClose');if(close){close.title='收起播放控制中心';close.setAttribute('aria-label',close.title);}
    const advanced=$('ptAudioAdvanced'),sleep=$('sleepOpen');
    if(advanced&&sleep){const b=ptAudioCenterButton('ptUiCenterSleep','☾ 睡眠與定時','btn btn-quiet pt-ui-center-sleep');b.addEventListener('click',()=>{closeDialog('ptAudioCenter');sleep.click();});advanced.before(b);}
  }
  window.addEventListener('resize',ptUiCheckDock);
  if(typeof MutationObserver!=='undefined')new MutationObserver(ptUiCheckDock).observe(document.body,{attributes:true,attributeFilter:['class']});
  ptUiSpeedInstall();ptImCompactInstall();ptImLyricsInstall();ptUiCompactInfo();ptUiApply();ptAudioCenterRefresh();
}
function refreshLockScreenControls(){
  const experimental=state.lockScreenMode==='lyrics';
  const info=lockScreenInfo();
  const status=$('lockScreenStatus');
  const preview=$('lockScreenPreviewTitle');
  const second=$('lockScreenPreviewArtist');
  const button=$('lockScreenOpen');
  if($('ptAudioCenter'))ptAudioCenterRefresh();else if(button){button.textContent=experimental?'🔒 鎖屏字幕':'🔒 鎖屏資訊';button.title=experimental?'目前使用 LRC 鎖屏字幕；點此調整':'目前顯示標準章節資訊；點此調整';}
  if(preview)preview.textContent=info.title;
  if(second)second.textContent=info.artist+' · '+info.album;
  if(status)status.textContent=!('mediaSession' in navigator)||typeof MediaMetadata!=='function'
    ?'此瀏覽器沒有提供完整媒體資訊介面，會保留一般播放功能。'
    :experimental
      ?info.active?'目前有字幕可嘗試顯示；鎖屏後是否逐句更新取決於 iOS。':'目前章節沒有可用的時間軸字幕，會退回章節標題。'
      :'目前使用標準模式：顯示章節標題與 PineTree 名稱。';
  for(const input of document.querySelectorAll('input[name="lockScreenMode"]'))input.checked=input.value===state.lockScreenMode;
  for(const input of document.querySelectorAll('input[name="lockScreenSpeed"]'))input.checked=input.value===state.lockScreenSpeed;
  ptUiLockScreenRefresh();
}
function setLockScreenMode(mode,{persist=true}={}){
  if(mode!=='standard'&&mode!=='lyrics')return;
  state.lockScreenMode=mode;
  state.lockScreenMetaKey='';
  state.lockScreenLastAt=0;
  state.lockScreenMediaError=false;
  if(persist){localStorage.setItem(LOCKSCREEN_MODE_KEY,mode);markSettingsChanged();}
  refreshLockScreenControls();
  updateMediaSession(true);
}
function setLockScreenSpeed(speed,{persist=true}={}){
  if(!Object.prototype.hasOwnProperty.call(LOCKSCREEN_INTERVALS,speed))return;
  state.lockScreenSpeed=speed;
  if(persist){localStorage.setItem(LOCKSCREEN_SPEED_KEY,speed);markSettingsChanged();}
  refreshLockScreenControls();
  // Do not force re-draw the same line, but allow the next changed line promptly.
  state.lockScreenLastAt=0;
  updateMediaSession();
}
function updateMediaSession(force=false){
  if(!state.current||!('mediaSession' in navigator)||typeof MediaMetadata!=='function'||state.lockScreenMediaError)return;
  // A paused background session should not be churned, but if the browser
  // still emits timeupdate while audio plays, LRC is updated at v4.3.3 speed.
  if(document.hidden&&audio.paused&&!force)return;
  const info=lockScreenInfo();
  if(info.key===state.lockScreenMetaKey&&!force)return;
  const now=Date.now();
  // Restore v4.3.3: fast 650ms / balanced 1.5s / quiet 3.5s.
  // No additional 8-second background throttle.
  if(!force&&state.lockScreenMetaKey&&now-state.lockScreenLastAt<LOCKSCREEN_INTERVALS[state.lockScreenSpeed])return;
  const book=getBook(state.current.book),url=coverUrl(book);
  try{
    navigator.mediaSession.metadata=new MediaMetadata({
      title:info.title,artist:info.artist,album:info.album,
      artwork:url?[{src:url,type:'image/jpeg'}]:[{src:new URL('./icon-512.png?v=4809',document.baseURI).href,sizes:'512x512',type:'image/png'}]
    });
    state.lockScreenMetaKey=info.key;
    state.lockScreenLastText=info.title;
    state.lockScreenLastAt=now;
  }catch(error){
    if(info.active){
      try{
        navigator.mediaSession.metadata=new MediaMetadata({title:state.current.name,
          artist:'PineTree 有聲書',album:info.album,
          artwork:url?[{src:url,type:'image/jpeg'}]:[{src:new URL('./icon-512.png?v=4809',document.baseURI).href,sizes:'512x512',type:'image/png'}]});
        state.lockScreenMetaKey=info.key;
        state.lockScreenLastAt=now;
        return;
      }catch(_){}
    }
    state.lockScreenMediaError=true;
    console.warn('鎖屏媒體資訊更新失敗；不影響音訊播放',error);
  }
}

let lastMediaPositionUpdateAt=0;
function updateMediaPosition(force=false){
  if(!('mediaSession' in navigator)||!navigator.mediaSession.setPositionState)return;
  if(!Number.isFinite(audio.duration)||audio.duration<=0)return;
  const now=Date.now();
  if(!force && now-lastMediaPositionUpdateAt<(document.hidden?12000:4000))return;
  try{navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate,position:Math.max(0,Math.min(audio.duration,audio.currentTime))});lastMediaPositionUpdateAt=now;}catch(_){}
}
// iOS Safari/PWA: explicitly use a long-form media playback audio session.
// This can improve lock-screen media resume, but cannot revive a suspended WebKit process.
function requestPlaybackAudioSession(){
  try{if(navigator.audioSession && navigator.audioSession.type!=='playback')navigator.audioSession.type='playback';}
  catch(error){console.info('Audio Session API unavailable:',error?.message||error);}
}
function setPlayButtonVisual(playing){
  const button=$('playBtn');if(!button)return;
  button.dataset.playing=playing?'true':'false';
  document.body.dataset.playing=playing?'true':'false';
  button.setAttribute('aria-label',playing?'暫停':'播放');
  button.title=playing?'暫停':'播放';
}
// Independent, device-local visual preference. No audio or other theme motion changes.
function setPlayCoreSpin(value,{persist=true}={}){
  state.playCoreSpin=!!value;
  document.body.dataset.ptPlayCoreSpin=state.playCoreSpin?'on':'off';
  const control=$('ptPlayCoreSpin');if(control)control.checked=state.playCoreSpin;
  if(persist){try{localStorage.setItem('pinetree-play-core-spin-v1',state.playCoreSpin?'1':'0');}catch(_){}}
}
function setThemeMotion(value,{persist=true}={}){
  state.themeMotion=!!value;
  document.body.dataset.themeMotion=state.themeMotion?'on':'off';
  const control=$('themeMotion');if(control)control.checked=state.themeMotion;
  if(persist){localStorage.setItem('pinetree-theme-motion-v310',state.themeMotion?'1':'0');markSettingsChanged();}
}
function setFireflyIntensity(value,{persist=true}={}){
  const allowed=['soft','medium','high','cinematic'];
  state.fireflyIntensity=allowed.includes(value)?value:'high';
  document.body.dataset.fireflyIntensity=state.fireflyIntensity;
  const control=$('fireflyIntensity');if(control)control.value=state.fireflyIntensity;
  installForestFireflies();
  if(persist){localStorage.setItem('pinetree-firefly-intensity-v436',state.fireflyIntensity);markSettingsChanged();}
}
const CALIBRATION_ART={wave:'聲波精準',dial:'翡翠儀表',moon:'月夜同步'};
function setCalibrationStyle(value,{persist=true}={}){
  state.calibrationStyle=Object.prototype.hasOwnProperty.call(CALIBRATION_ART,value)?value:'moon';
  const style=state.calibrationStyle;
  document.body.dataset.calibrationStyle=style;
  const src=document.querySelector('button.calibration-choice[data-calibration-style="'+style+'"] img')?.getAttribute('src');
  for(const id of ['offsetArtwork','calibrationPreviewImage']){
    const img=$(id);if(img&&src)img.setAttribute('src',src);
  }
  for(const b of document.querySelectorAll('button.calibration-choice')){
    const active=b.dataset.calibrationStyle===style;
    b.setAttribute('aria-pressed',String(active));
    b.querySelector('.calibration-selected').textContent=active?'✓ 已選用':'選用';
  }
  if($('calibrationCurrentName'))$('calibrationCurrentName').textContent=CALIBRATION_ART[style];
  if(persist)localStorage.setItem('pinetree-calibration-style',style);
  renderOffsetLabel();
}
function setFireflyTrails(value,{persist=true}={}){
  state.fireflyTrails=!!value;document.body.dataset.fireflyTrails=state.fireflyTrails?'on':'off';
  const el=$('fireflyTrails');if(el)el.checked=state.fireflyTrails;
  if(persist)localStorage.setItem('pinetree-firefly-trails',state.fireflyTrails?'1':'0');
}
function installForestFireflies(){
  const host=$('forestFireflies');if(!host)return;
  if(host.parentElement!==document.body)document.body.appendChild(host);
  const presets={soft:{count:48,opacity:.78},medium:{count:84,opacity:.88},high:{count:128,opacity:.98},cinematic:{count:176,opacity:1}};
  const level=presets[state.fireflyIntensity]?state.fireflyIntensity:'high',cfg=presets[level];
  document.body.dataset.fireflyIntensity=level;
  host.style.setProperty('--firefly-opacity',String(cfg.opacity));
  const frag=document.createDocumentFragment();
  for(let i=0;i<Math.min(cfg.count,document.body.dataset.ptEco==='on'?12:88);i++){
    const f=document.createElement('i');f.className='forest-firefly';
    // Deterministic viewport-wide distribution; one straight drift per cycle.
    // Tail always points opposite the velocity, and the particle fades before recycling.
    const x=1+((i*47.237)%98),y=1+((i*31.733)%98);
    const angle=((i*137.508)%360)*Math.PI/180,dist=70+(i*17)%145;
    const dx=Math.cos(angle)*dist,dy=Math.sin(angle)*dist;
    const size=3+(i*7)%5;const tail=12+(i*13)%36;
    const vars={x:x.toFixed(2)+'%',y:y.toFixed(2)+'%',d:size+'px',dx:dx.toFixed(2)+'px',dy:dy.toFixed(2)+'px',angle:angle.toFixed(4)+'rad',tail:tail+'px',t:(5.8+(i*7%13)*.62).toFixed(2)+'s',delay:(-i*.731).toFixed(2)+'s',peak:(.72+(i*5%27)/100).toFixed(2)};
    for(const [k,v] of Object.entries(vars))f.style.setProperty('--'+k,v);
    frag.append(f);
  }
  host.replaceChildren(frag);
}
function installThemeParticles(){
  const host=$('themeParticles');if(!host)return;
  host.replaceChildren();
  const frag=document.createDocumentFragment();
  for(let i=0;i<22;i++){
    const particle=document.createElement('span');particle.className='theme-particle';
    // Deterministic, no timers or JavaScript animation loops.
    const x=(17*i+9)%100,drift=(i%2?-1:1)*(6+(i*7)%22);
    particle.style.setProperty('--particle-x',`${x}%`);
    particle.style.setProperty('--particle-drift',`${drift}px`);
    particle.style.setProperty('--particle-delay',`${-((i*13)%89)/10}s`);
    particle.style.setProperty('--particle-duration',`${7+(i*5)%12}s`);
    particle.style.setProperty('--particle-size',`${2+(i*7)%6}px`);
    frag.append(particle);
  }
  host.append(frag);
}
const headphoneActionLog=[];
function logMediaAction(action){
  ptRLog(action);
  const time=new Date().toLocaleTimeString('zh-TW',{hour12:false});
  headphoneActionLog.push(`${time} ${action} · ${document.hidden?'背景':'前景'} · ${audio.paused?'暫停':'播放'}`);
  if(headphoneActionLog.length>24)headphoneActionLog.shift();
  const box=$('headphoneDiagnostic');if(box)box.textContent=headphoneActionLog.slice(-5).join('\n')||'尚未收到耳機媒體操作';
}
function playFromMediaControls(){
  if(!state.current||!audio.src){logMediaAction('Play 指令：沒有載入章節');return false;}
  requestPlaybackAudioSession();
  try{
    // Keep audio.play() directly in the media action handler's user activation.
    const promise=audio.play();
    if(promise&&typeof promise.then==='function')promise.then(()=>{
      state.mediaResumeError='';if($('playStatus'))$('playStatus').textContent='正在播放';
      logMediaAction('Play 成功');
    }).catch(error=>{
      state.mediaResumeError=String(error?.name||error);
      logMediaAction('Play 被系統拒絕：'+state.mediaResumeError);
      if($('playStatus'))$('playStatus').textContent='鎖屏續播受 iOS 限制 · 請解鎖回到 App';
    });
    return true;
  }catch(error){state.mediaResumeError=String(error?.name||error);logMediaAction('Play 失敗：'+state.mediaResumeError);return false;}
}
// Some iOS headphone controls deliver a `play` action for the same physical
// single-button press even while audio is already playing. In that case a
// literal audio.play() is a no-op and makes the headset Pause appear broken.
// This *opt-out*, iOS-only fallback must not change LRC metadata updates.
let lastHeadphonePlayActionAt=0;
function isIOSHeadphoneEnvironment(){
  return /iPhone|iPad|iPod/i.test(navigator.userAgent||'') ||
    (/Macintosh/i.test(navigator.userAgent||'') && navigator.maxTouchPoints>1);
}
function setIOSSingleButtonCompatibility(enabled,{persist=true}={}){
  state.iosSingleButtonCompatibility=!!enabled;
  const control=$('iosSingleButtonCompatibility');
  if(control)control.checked=state.iosSingleButtonCompatibility;
  if(persist)localStorage.setItem('pinetree-ios-earphone-onebutton-v4394',enabled?'1':'0');
  logMediaAction('耳機單鍵相容模式：'+(enabled?'開啟':'關閉'));
}
function handleHeadphonePlayAction(){
  if(ptHMediaAction('play'))return;
  if(ptRMode!=='standard'){ptRPlay();return;}
  const now=Date.now();
  const compatible=isIOSHeadphoneEnvironment()&&state.iosSingleButtonCompatibility;
  // Avoid two near-simultaneous `play` callbacks undoing a single tap.
  if(compatible && now-lastHeadphonePlayActionAt<440){
    logMediaAction('Play 重複事件已略過');
    return;
  }
  lastHeadphonePlayActionAt=now;
  if(compatible && state.current && audio.src && !audio.paused && !audio.ended){
    // Immediate pause inside the system media action. No metadata refresh,
    // URL revocation, new Audio instance or timers: protect LRC and resume.
    logMediaAction('iOS 單鍵相容：播放中的 Play → Pause');
    audio.pause();
    return;
  }
  logMediaAction('收到耳機/鎖屏 Play → 播放');
  playFromMediaControls();
}
function setupMediaSession(){if(!('mediaSession' in navigator))return;
 const handlers={
   play:()=>handleHeadphonePlayAction(),
   pause:()=>{if(ptHMediaAction('pause'))return;ptRInvalidate('系統 Pause');logMediaAction('收到耳機/鎖屏 Pause');if(!audio.paused)audio.pause();},
   stop:()=>{ptHHardStop('系統 Stop');ptRInvalidate('系統 Stop');ptRStop('系統 Stop',true);logMediaAction('收到 Stop');if(!audio.paused)audio.pause();},
   previoustrack:()=>{ptHTrace('system previoustrack');return adjacentTrack(-1);},nexttrack:()=>{ptHTrace('system nexttrack');return adjacentTrack(1);},
   seekbackward:({seekOffset}={})=>skipSeconds(-(seekOffset||15)),
   seekforward:({seekOffset}={})=>skipSeconds(seekOffset||15),
   seekto:({seekTime})=>{if(Number.isFinite(seekTime))audio.currentTime=seekTime;}
 };
 for(const [action,fn]of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(action,fn);}catch(_){}
}
function clearCurrent(message='请选择章节'){++state.loadingToken;state.current=null;state.lockScreenMetaKey='';releaseAudio();try{if('mediaSession'in navigator)navigator.mediaSession.metadata=null;}catch(_){}state.lines=[];state.lineIndex=-1;localStorage.removeItem('lyra-last-id');$('currentBook').textContent=state.selectedBook?bookTitle(state.selectedBook):'READY TO LISTEN';$('currentTitle').textContent=message;$('chapterHint').textContent='从章节目录选择一章';$('playBtn').disabled=true;$('seekBar').disabled=true;$('deleteBtn').disabled=true;$('bookmarkAdd').disabled=true;setPlayButtonVisual(false);$('playStatus').textContent='未选章节';$('lrcState').textContent='· 暂无字幕';$('elapsed').textContent='00:00';$('duration').textContent='00:00';displayPlaceholder(message,'MP3 和 LRC 将保存在本机书库');updateStoryArt();updateBookBrand();drawChapterList();}
async function loadTrack(track,{autoplay=false,restart=false,prepared=null}={}){
 if(!track)return;
 ptHTrace('loadTrack '+(track.id===state.current?.id?'same':'different')+' autoplay='+Number(autoplay)+' restart='+Number(restart));
 const token=++state.loadingToken,fast=!!(prepared?.blob&&autoplay&&!ptHSnapshot&&audio.ended);
 if(state.current&&state.current.id!==track.id&&!audio.ended)await saveProgress();
 if(token!==state.loadingToken)return;
 const previousUrl=state.fileUrl;
 if(fast){ptNextInvalidate();ptHDiscard('章節釋放');ptRInvalidate('連播切換');ptRStop('連播切換',true);}
 else releaseAudio();
 state.current=track;state.lockScreenMetaKey='';
 let playback=null;
 function attach(stored,progress){
  if(!stored?.blob)throw new Error('本章 MP3 已清理或未匯入；請從 iCloud Drive 重新匯入同名 MP3');
  const resumeAt=restart||progress?.ended?0:Math.max(0,Number(progress?.position)||0);
  const url=URL.createObjectURL(stored.blob);state.fileUrl=url;ptHRememberSource(stored.blob,url);
  // Set listeners before changing source. No empty source, explicit load(), or IDB wait on a prepared handoff.
  let restored=false;
  const resume=()=>{if(token!==state.loadingToken||restored||audio.currentSrc!==url)return;const d=audio.duration;if(Number.isFinite(d)&&d>0){if(resumeAt>0){try{audio.currentTime=Math.min(resumeAt,Math.max(0,d-0.5));}catch(_){}}restored=true;updateProgressDisplay();updateLyrics(true);updateMediaPosition();}};
  audio.addEventListener('loadedmetadata',resume,{once:true});audio.addEventListener('canplay',resume,{once:true});
  audio.src=url;audio.defaultPlaybackRate=state.speed;audio.playbackRate=state.speed;
  if(!fast)audio.load();
  if(audio.readyState>=1)resume();
  if(fast&&previousUrl&&previousUrl!==url)URL.revokeObjectURL(previousUrl);
  if(fast){ptRLog('AUTO prepared handoff '+(document.hidden?'hidden':'visible'));playback=startPlayback({fromLockScreen:document.hidden});}
  return resumeAt;
 }
 try{
  let resumeAt=0,progress=null;
  if(fast){progress=prepared.progress;resumeAt=attach(prepared,progress);}
  localStorage.setItem('lyra-last-id',track.id);localStorage.setItem('lyra-last-book-track:'+track.book,track.id);
  $('currentBook').textContent=bookTitle(track.book);$('currentTitle').textContent=chapterDisplayName(track.name);$('chapterHint').textContent='自动保存续听进度 · 点击字幕可跳转';$('deleteBtn').disabled=false;$('bookmarkAdd').disabled=false;$('playBtn').disabled=true;$('seekBar').disabled=true;$('playStatus').textContent='读取音频中…';displayLyrics(track.lrcText||'');updateStoryArt();updateBookBrand();drawChapterList();
  if(window.matchMedia('(max-width:850px), (orientation:landscape) and (max-height:820px) and (pointer:coarse)').matches)setMobileTab('player',true);else if(!document.hidden)requestAnimationFrame(scrollActiveChapter);
  if(!fast){const [stored,saved]=await Promise.all([getStore('audio',track.id),getStore('progress',track.id)]);if(token!==state.loadingToken)return;progress=saved;resumeAt=attach(stored,progress);}
  $('playBtn').disabled=false;$('seekBar').disabled=false;updateMediaSession(fast);
  $('playStatus').textContent=progress?.ended?'已听完 · 从头开始':resumeAt>1?`续听 ${formatTime(resumeAt)}`:'准备播放';
  if(autoplay){const ok=await (playback||startPlayback());if(token!==state.loadingToken)return;if(!ok)ptRLog('AUTO/play rejected '+(state.mediaResumeError||'unknown'));else ptNextWarmChapter();}
 }catch(error){if(token!==state.loadingToken)return;console.error(error);$('playBtn').disabled=true;$('seekBar').disabled=true;$('playStatus').textContent='音频读取失败';toast('播放失败：'+(error.message||error));}
}
// Failed hold must not endlessly retry the same broken native seek path.
// Use the proven normal chapter loading flow after an explicit foreground Play.
let ptHSafeRecoveryPending=false;
async function ptHSafeRecovery(){
  if(ptHSafeRecoveryPending)return false;
  const s=ptHSnapshot,track=state.current;
  if(!s||s.phase!=='failed'||track?.id!==s.id||document.hidden)return false;
  ptHSafeRecoveryPending=true;
  try{
    await saveProgress(false);
    if(ptHSnapshot!==s||state.current?.id!==s.id)return false;
    ptRInvalidate('H4 安全續播');ptRStop('H4 安全續播',true);
    if(ptRMode==='silent'||ptRMode==='experimental')ptRMode='smart';
    ptRBlocked=false;
    try{localStorage.setItem(PT_R_MODE,ptRMode==='standard'?'standard':'smart');}catch(_){}
    for(const input of document.querySelectorAll('input[name="ptRecoveryMode"]'))input.checked=input.value===ptRMode;
    ptRStatus('保活恢復失敗 · 已切回安全播放模式');ptHTrace('fallback: reload same chapter');
    await loadTrack(track,{autoplay:true});
    if(state.current?.id!==s.id)return false;
    if(audio.paused){$('playStatus').textContent='已保留斷點 · 請按播放';return false;}
    toast('已切回安全播放模式 · 原章節續播');return true;
  }catch(_){$('playStatus').textContent='安全續播受限 · 請重新選擇原章節';return false;}
  finally{ptHSafeRecoveryPending=false;}
}
async function startPlayback({fromLockScreen=false}={}){
  if(ptHSnapshot?.phase==='failed')return ptHSafeRecovery();
  if(ptHSnapshot)return ptHRestore(true,'手動播放');
  if(!state.current){if(!fromLockScreen)toast('請先選擇小說章節');return false;}
  requestPlaybackAudioSession();
  // Keep the same audio element and Blob URL while paused; never unload it to 'refresh' the lock screen.
  if(!audio.src){if(fromLockScreen)return false;await loadTrack(state.current,{autoplay:false});}
  try{
    await audio.play();
    state.mediaResumeError='';
    $('playStatus').textContent='正在播放';
    return true;
  }catch(error){
    console.warn('播放暫停或恢復被系統限制',error);
    state.mediaResumeError=String(error?.name||error);
    $('playStatus').textContent=fromLockScreen?'iOS 鎖屏恢復受限 · 請開啟 App':'未能播放 · 請點播放重試';
    if(!document.hidden)toast('iPhone 可能需要開啟 App 再按播放；長時間鎖屏暫停後 WebKit 可能凍結播放工作階段',6500);
    return false;
  }
}

const PLAY_MODES=Object.freeze([
  {id:'sequence',label:'順序播放',symbol:'⇢'},
  {id:'repeat-one',label:'單章循環',symbol:'↻₁'},
  {id:'repeat-all',label:'整本循環',symbol:'↻∞'}
]);
function setPlayMode(value,{persist=true}={}){
  const mode=PLAY_MODES.find(item=>item.id===value)||PLAY_MODES[0];
  state.playMode=mode.id;ptNextInvalidate();if(state.current&&!audio.paused)ptNextWarmChapter();
  for(const id of ['playModeBtn','imPlayMode']){
    const button=$(id);if(!button)continue;
    button.dataset.mode=mode.id;
    button.setAttribute('aria-label','播放模式：'+mode.label+'；點擊切換');
    button.title='目前：'+mode.label+'。點擊切換至其他模式';
    const icon=button.querySelector('.pt-play-mode-icon');
    const label=button.querySelector('.pt-play-mode-text');
    if(icon)icon.textContent=mode.symbol;
    if(label)label.textContent=mode.label;
  }
  if(persist)localStorage.setItem('pinetree-play-mode-v1',mode.id);
  ptUiSpeedRefresh();
}
function cyclePlayMode(){
  const idx=PLAY_MODES.findIndex(item=>item.id===state.playMode);
  const next=PLAY_MODES[(idx+1)%PLAY_MODES.length];
  setPlayMode(next.id);
  toast('播放模式：'+next.label);
}
async function handleTrackEnded(){
 if(typeof ptHTrace==='function')ptHTrace('chapter ended handler');
 if(!state.current||!audio.ended||ptHSnapshot)return;
 const completed=state.current,token=state.loadingToken;
 // saveProgress captures the completed chapter synchronously; disk commit must not block playback.
 const saved=saveProgress(true);
 Promise.resolve(saved).catch(e=>console.warn('章節完成進度保存失敗',e));
 if(state.current?.id!==completed.id||state.loadingToken!==token||!audio.ended)return;
 if(state.sleepDeadline&&Date.now()>=state.sleepDeadline){checkSleepTimer();return;}
 if(state.sleepEndChapter){stopSleepTimer('本章播放完成，睡眠定時已停止');return;}
 const target=ptNextTarget(completed);
 if(!target){$('playStatus').textContent='本書已播放完畢';drawChapterList();return;}
 const prepared=ptNextTake(completed,target);
 ptRLog('AUTO advance '+(document.hidden?'hidden':'visible')+' '+(prepared?'prepared':'cold'));
 await loadTrack(target.track,{autoplay:true,restart:target.restart,prepared});
}
function skipSeconds(n){if(!state.current||!Number.isFinite(audio.duration))return;audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+n));updateProgressDisplay();updateLyrics();saveProgress();}
function adjacentTrack(delta){ptHTrace('adjacentTrack '+delta);const list=state.current?sortedBookTracks(state.current.book):[];const i=list.findIndex(t=>t.id===state.current?.id);if(i<0||!list[i+delta]){toast(delta>0?'这已是本书最后一章':'这已是本书第一章');return;}return loadTrack(list[i+delta],{autoplay:true});}
function updateProgressDisplay(){
  if(ICON_THEMES.has(state.uiTheme)&&state.seeking)return;
  const cur=Number(audio.currentTime)||0,d=Number(audio.duration)||0;$('elapsed').textContent=formatTime(cur);$('duration').textContent=formatTime(d);const pct=d>0?Math.max(0,Math.min(100,cur/d*100)):0;const seekScene=$('seekScene');if(seekScene)seekScene.style.setProperty('--seek-progress',pct+'%');$('seekBar').style.setProperty('--seek-progress',pct+'%');if(!state.seeking)$('seekBar').value=d>0?String(Math.min(1000,Math.round(cur/d*1000))):'0';}
async function deleteCurrent(){if(!state.current)return;await deleteEpisodes([state.current.id]);}
function changeFont(delta){state.fontSize=bounded(state.fontSize+delta,14,38,21);document.documentElement.style.setProperty('--font-size',`${state.fontSize}px`);localStorage.setItem('lyra-font',state.fontSize);markSettingsChanged();requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});}
function renderOffsetLabel(){
  const el=$('offsetLabel');if(!el)return;
  const value=state.delay;
  const abs=Math.abs(value).toFixed(1);
  const compact=`${value>0?'+':value<0?'−':''}${abs}s`;
  if($('offsetValue'))$('offsetValue').textContent=compact;
  else el.textContent=compact;
  if($('calibrationPreviewValue'))$('calibrationPreviewValue').textContent=compact;
  el.dataset.adjusted=String(value!==0);
  el.dataset.zero=String(value===0);
  el.setAttribute('aria-label',`LRC 字幕校準：${value===0?'零秒':value>0?'延後':'提前'}${abs} 秒`);
}
function changeDelay(delta){state.delay=bounded(Math.round((state.delay+delta)*2)/2,-20,20,0);localStorage.setItem('lyra-delay',state.delay);markSettingsChanged();renderOffsetLabel();updateLyrics(true);updateMediaSession(true);}
function updateChristmasSpeedFill(slider){
  if(state.uiTheme==='christmas-season'){
    slider.style.setProperty('--vip-speed-fill',((state.speed-.5)/2.5*100)+'%');
  }
}
function setSpeed(value){state.speed=Math.round(bounded(Number(value),.5,3,1)*20)/20;audio.defaultPlaybackRate=state.speed;audio.playbackRate=state.speed;localStorage.setItem('lyra-speed',state.speed);$('speedRange').value=state.speed;$('speedLabel').textContent=`${state.speed.toFixed(2)}×`;updateChristmasSpeedFill($('speedRange'));for(const p of document.querySelectorAll('[data-speed-preset]'))p.setAttribute('aria-pressed',String(Math.abs(Number(p.dataset.speedPreset)-state.speed)<.026));updateMediaPosition();ptUiSpeedRefresh();}
const isHex=x=>/^#[0-9a-f]{6}$/i.test(x);
function rgb(hex){return [1,3,5].map(p=>parseInt(hex.slice(p,p+2),16));}
function mixColor(a,b,weight){const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v*(1-weight)+y[i]*weight).toString(16).padStart(2,'0')).join('');}
function luminance(hex){
  const c=rgb(hex).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*c[0]+.7152*c[1]+.0722*c[2];
}
function autoPanel(hex){
  return mixColor(hex,luminance(hex)>.46?'#000000':'#ffffff',luminance(hex)>.46?.045:.105);
}
function refreshThemePresetButtons(){
  for(const button of document.querySelectorAll('.theme-preset')){
    const colorMatch=[['page',state.bgColor],['panel',state.panelColor],['accent',state.accentColor]].every(([key,value])=>button.dataset[key]?.toLowerCase()===value.toLowerCase());
    const artMatch=(button.dataset.artTheme||'')===state.artTheme;
    const uiMatch=(button.dataset.uiTheme||'')===state.uiTheme;
    const requireArt=Object.prototype.hasOwnProperty.call(button.dataset,'artTheme');
    const requireUi=Object.prototype.hasOwnProperty.call(button.dataset,'uiTheme');
    button.setAttribute('aria-pressed',String(colorMatch && (!requireArt || artMatch) && (!requireUi || uiMatch)));
  }
}
function setArtTheme(id,persist=true){
  state.artTheme=ART_THEME_IDS.has(id)?id:'';
  if(state.artTheme)document.body.dataset.artTheme=state.artTheme;
  else delete document.body.dataset.artTheme;
  if(persist)localStorage.setItem('pinetree-art-theme-v380',state.artTheme);
  refreshThemePresetButtons();
}
function ensureChristmasSnow(){
  const snow=$('christmasSnow');
  if(!snow.childElementCount){
    const flakes=document.createDocumentFragment();
    for(let i=0;i<30;i++){
      const flake=document.createElement('span');
      flake.style.setProperty('--flake-x',`${(i*37.63)%100}%`);
      flake.style.setProperty('--flake-size',`${1.8+i%5*.58}px`);
      flake.style.setProperty('--flake-time',`${10+i%9*1.35}s`);
      flake.style.setProperty('--flake-delay',`${-(i*1.37%17)}s`);
      flake.style.setProperty('--flake-drift',`${(i%2?1:-1)*(11+i%6*5)}px`);
      flake.style.setProperty('--flake-opacity',String(.2+i%6*.09));
      flakes.append(flake);
    }
    snow.append(flakes);
  }
}
function updateImmersiveThemeLabels(id){
  const theme=id==='royal-forest'?'皇家':id==='capybara-onsen'?'溫泉':id==='christmas-season'?'聖誕':'森夜';
  const fullName=id==='royal-forest'?'皇家森林・四時幻境':id==='capybara-onsen'?'卡比巴拉・柚香溫泉':id==='christmas-season'?'聖誕季':'森夜閱讀';
  $('immersiveMode').setAttribute('aria-label',fullName+'沉浸播放器');
  const entryLabels=[
    ['immersiveEnter','開啟森夜沉浸播放器','切換至森夜閱讀旗艦沉浸播放模式'],
    ['mobileImmersiveEnter','進入森夜沉浸',''],
    ['immersiveEnterSecondary','開啟森夜沉浸播放','開啟森夜沉浸播放器']
  ];
  for(const [id,label,title] of entryLabels){
    const button=$(id);
    button.setAttribute('aria-label',label.replace('森夜',theme));
    if(title)button.title=theme==='森夜'?title:'開啟'+fullName+'沉浸播放器';
  }
}
function setUITheme(id,persist=true){
  const wasRoyal=document.body.dataset.uiTheme==='royal-forest';
  const usedIcons=ICON_THEMES.has(document.body.dataset.uiTheme);
  state.uiTheme=UI_THEME_IDS.has(id)?id:'';
  if(state.uiTheme)document.body.dataset.uiTheme=state.uiTheme;
  else delete document.body.dataset.uiTheme;
  if(persist)localStorage.setItem('pinetree-ui-theme-v380',state.uiTheme);
  const isChristmas=state.uiTheme==='christmas-season';
  if(isChristmas)ensureChristmasSnow();
  if(ICON_THEMES.has(state.uiTheme) || usedIcons){
    updateImmersiveThemeLabels(state.uiTheme);
    updateLyricsCenterButton();
    updateLyricsMaxButton($('toggleLyricsMax'));
    updateFocusButton();
    updateNetwork();
    if(isChristmas)updateChristmasSpeedFill($('speedRange'));
    if(state.immersive)updateImmersiveUI(true);
    else requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
  }
  if(state.uiTheme==='royal-forest'||wasRoyal)updateImmersiveThemeLabels(state.uiTheme);
  refreshThemePresetButtons();
}
function setTheme(page,panel,accent,{linked=state.panelLinked}={}){
  if(![page,panel,accent].every(isHex))return;
  state.bgColor=page;state.panelColor=panel;state.accentColor=accent;state.panelLinked=!!linked;
  const light=luminance(panel)>.32;
  const [r,g,b]=rgb(panel);
  const green=!light && g>=r*1.16 && g>=b*1.08 && (g-r)>11;
  const exactForest=page.toLowerCase()===DEFAULT_BG.toLowerCase() && panel.toLowerCase()===DEFAULT_PANEL.toLowerCase() && accent.toLowerCase()===DEFAULT_ACCENT.toLowerCase();
  const root=document.documentElement;
  const values={
    '--bg':page,'--panel':panel,
    '--panel-alt':exactForest?'#1D4030':mixColor(panel,light?'#000000':'#ffffff',light?.036:.057),
    '--field':exactForest?'#254636':mixColor(panel,light?'#000000':'#ffffff',light?.072:.106),
    '--border':exactForest?'#315243':mixColor(panel,light?'#000000':'#ffffff',light?.19:.20),
    '--text':green?'#F3F1E8':(light?'#1c2736':'#f4f6fb'),
    '--soft':green?'#D9D5C8':(light?'#394a5a':'#d6e2f0'),
    '--muted':green?'#A7B2AA':(light?'#536576':'#a2b3c9'),
    '--accent':accent,'--accent-text':luminance(accent)>.32?(green?'#163427':'#132033'):'#ffffff',
    '--accent-faint':accent+'26',
    '--lyric-surface':exactForest?'#10261D':mixColor(panel,light?'#ffffff':'#000000',light?.015:.21),
    '--lyric-inactive':green?'#C7CBC5':(light?'#445464':'#bdc9d9'),
    '--lyric-active':exactForest?'#F4D67A':(green?mixColor(accent,'#fff3c3',.31):accent),
    '--danger':light?'#A72E30':'#D97A7A',
    '--danger-border':light?'#A72E30':'#B64A4A',
    '--danger-bg':light?'#B64A4A14':'#B64A4A1A'
  };
  for(const [key,value] of Object.entries(values))root.style.setProperty(key,value);
  root.style.colorScheme=light?'light':'dark';
  localStorage.setItem('lyra-bg-color',page);
  localStorage.setItem('lyra-panel-color',panel);
  localStorage.setItem('lyra-accent-color',accent);
  localStorage.setItem('lyra-panel-linked',linked?'1':'0');
  $('bgColor').value=page;$('panelColor').value=panel;$('accentColor').value=accent;
  $('bgColorLabel').textContent=page.toUpperCase();
  $('panelColorLabel').textContent=panel.toUpperCase();
  $('accentColorLabel').textContent=accent.toUpperCase();
  $('linkPanels').checked=!!linked;
  document.querySelector('meta[name="theme-color"]').content=page;
  refreshThemePresetButtons();
}
function migrateForestThemeOnce(){
  if(localStorage.getItem(FOREST_MIGRATION_KEY)==='1')return;
  // Upgrade-once change only affects theme keys. Never touch IndexedDB, audio,
  // chapter progress, playback speed, subtitle offsets or custom book covers.
  const previous={bg:localStorage.getItem('lyra-bg-color'),panel:localStorage.getItem('lyra-panel-color'),accent:localStorage.getItem('lyra-accent-color'),linked:localStorage.getItem('lyra-panel-linked')};
  if(previous.bg||previous.panel||previous.accent){
    const oldBg=isHex(previous.bg||'')?previous.bg:'#0b1220';
    const oldPanel=isHex(previous.panel||'')?previous.panel:autoPanel(oldBg);
    const oldAccent=isHex(previous.accent||'')?previous.accent:'#f4c678';
    localStorage.setItem(PRE_FOREST_BACKUP_KEY,JSON.stringify({bg:oldBg,panel:oldPanel,accent:oldAccent,linked:previous.linked}));
  }
  localStorage.setItem(FOREST_MIGRATION_KEY,'1');
  state.bgColor=DEFAULT_BG;state.panelColor=DEFAULT_PANEL;state.accentColor=DEFAULT_ACCENT;state.panelLinked=true;state.uiTheme='forest-reading';
  // Persist the new panel now, or start() could reload an old navy panel
  // from v3 localStorage and combine it with the new green page background.
  setTheme(DEFAULT_BG,DEFAULT_PANEL,DEFAULT_ACCENT,{linked:true});
  setUITheme('forest-reading');
}
function updateRestoreOption(){
  $('restorePreviousTheme').hidden=!localStorage.getItem(PRE_FOREST_BACKUP_KEY);
}
function restorePreviousTheme(){
  try{
    const previous=JSON.parse(localStorage.getItem(PRE_FOREST_BACKUP_KEY)||'null');
    if(!previous || !isHex(previous.bg||'') || !isHex(previous.panel||'') || !isHex(previous.accent||''))throw new Error('missing previous theme');
    setArtTheme('');setUITheme('');setTheme(previous.bg,previous.panel,previous.accent,{linked:previous.linked!=='0'});
    toast('已還原升級前的配色，其他設定保持不變');
  }catch{toast('沒有可用的舊配色，仍保留目前主題');}
}
function setBackground(hex){if(isHex(hex)){setArtTheme('');setUITheme('');setTheme(hex,state.panelLinked?autoPanel(hex):state.panelColor,state.accentColor);}}
function setPanelColor(hex){if(isHex(hex)){setArtTheme('');setUITheme('');setTheme(state.bgColor,hex,state.accentColor,{linked:false});}}
function setAccentColor(hex){if(isHex(hex)){setArtTheme('');setUITheme('');setTheme(state.bgColor,state.panelColor,hex);}}
function openDialog(id){const dlg=$(id);if(!dlg.open)dlg.showModal();}
function closeDialog(id){const dlg=$(id);if(dlg.open)dlg.close();}

function updateNetwork(){
  const ok=navigator.onLine;
  $('networkBadge').textContent=ICON_THEMES.has(state.uiTheme)
    ? (ok?'已就緒 · 可離線':'離線書庫')
    : (ok?'● 已就绪 · 可离线':'● 离线书库');
}
// PineTree v4.3.3 - explicit user-granted Windows iCloud folder access.
// This uses a SEPARATE handle-only IndexedDB; the existing Lyra audiobook database stays untouched.
const SYNC_HANDLE_DB='pinetree-sync-handles-v1';
const SYNC_JSON_NAME='AAudioBook_PineTree_Sync.json';
const LEGACY_SYNC_JSON_NAMES=['AudioBook_PineTree_Sync.json','Lyra_Sync.json','Lyra_sync.json'];
let syncRestoreTask=null;
let syncFolderHandle=null;
let syncFolderReady=false;
let syncLastFileModified=0;
let syncWriteQueue=Promise.resolve();
let syncPauseExportBusy=false;
function syncBridgeMessage(message,kind='auto'){
  const el=$('syncBridgeStatus');if(el)el.textContent=message;
  const indicator=$('syncLiveIndicator');if(!indicator)return;
  const text=String(message||'');
  const level=kind==='auto'?(text.includes('✅')?'success':text.includes('⚠')||text.includes('衝突')?'warning':text.includes('失敗')?'error':'local'):kind;
  indicator.dataset.state=level;
  indicator.textContent=level==='success'?'☁ '+text.replace(/^✅\s*/,'').slice(0,66):level==='warning'?'⚠ '+text.replace(/^⚠️?\s*/,'').slice(0,59):level==='error'?'✕ '+text.slice(0,59):'☁ '+text.slice(0,57);
  indicator.title=text;indicator.setAttribute('aria-label','同步狀態：'+text+'；按此可查看或設定');
}
function syncEvidence(message){const el=$('syncEvidence');if(el)el.textContent=message;}
async function syncHandleStore(operation,value,key='folder'){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(SYNC_HANDLE_DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('permissions');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('permissions',operation==='get'?'readonly':'readwrite');
    const store=tx.objectStore('permissions');
    const req=operation==='get'?store.get(key):store.put(value,key);
    tx.oncomplete=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}
async function getFolderPermission(mode='readwrite',request=false){
  if(!syncFolderHandle)return false;
  try{
    const opts={mode};
    let result=await syncFolderHandle.queryPermission(opts);
    if(result!=='granted'&&request)result=await syncFolderHandle.requestPermission(opts);
    return result==='granted';
  }catch(error){console.warn('同步資料夾權限不可用',error);return false;}
}
async function linkedSyncFile({create=false}={}){
  // Writes always target the new Windows-safe filename.
  if(create)return syncFolderHandle.getFileHandle(SYNC_JSON_NAME,{create:true});
  // Prefer a previously created file in the new format.
  try{return await syncFolderHandle.getFileHandle(SYNC_JSON_NAME);}
  catch(error){if(error?.name!=='NotFoundError')throw error;}
  // Legacy names are READ ONLY. The tilde name is never passed to getFileHandle,
  // which can reject it with TypeError: Name is not allowed.
  const priorities=['~AudioBook_PineTree_Sync.json',...LEGACY_SYNC_JSON_NAMES];
  const candidates=new Map();
  for await (const entry of syncFolderHandle.values()) {
    if(entry.kind==='file' && priorities.includes(entry.name))candidates.set(entry.name,entry);
  }
  for(const name of priorities){if(candidates.has(name))return candidates.get(name);}
  throw new DOMException('找不到 '+SYNC_JSON_NAME,'NotFoundError');
}
function rememberSyncFileVersion(file){
  // Only an observed version of the current filename can authorize overwriting it.
  syncLastFileModified=file?.name===SYNC_JSON_NAME?file.lastModified:0;
}
async function restoreSyncFolder(){
  if(!('showDirectoryPicker' in window)){
    syncBridgeMessage('iPhone／不支援此 API 的瀏覽器：快速續聽會開啟檔案選擇器；暫停只儲存本機進度。');return;
  }
  try{
    const handle=await syncHandleStore('get');
    if(!handle){syncBridgeMessage('Windows Edge：尚未授權 Audiobooks 資料夾，請按上方連結按鈕。');return;}
    syncFolderHandle=handle;
    const canRead=await getFolderPermission('read');
    const canWrite=await getFolderPermission('readwrite');
    syncFolderReady=canRead&&canWrite;
    if(syncFolderReady){
      try{rememberSyncFileVersion(await (await linkedSyncFile()).getFile());}catch(_){rememberSyncFileVersion();}
      syncFolderReady=false; // After startup DB is ready, merge external JSON first, then unlock safe writes.
      syncBridgeMessage(`已記住「${handle.name}」，具備讀寫權限。請按「快速續聽」先讀入最新 JSON，才會啟用暫停自動覆寫。`);
    }else syncBridgeMessage(`已記住「${handle.name}」，瀏覽器尚未授權讀寫；請再次按「授權資料夾」。`);
  }catch(error){console.warn('無法恢復同步資料夾授權',error);syncBridgeMessage('尚未取得可用的同步資料夾權限。');}
}
// v4.3.5: Restore the previously approved Edge folder safely on every startup.
// Only import after the native Lyra database has opened and the library loaded.
async function activateLinkedSyncAfterStartup(){
  if(!syncFolderHandle || !state.db)return;
  if(!await getFolderPermission('readwrite')){
    syncFolderReady=false;
    syncBridgeMessage(`已記住「${syncFolderHandle.name}」，但讀寫權限待授權。請在 iCloud 同步內重新授權。`,'warning');return;
  }
  try{
    let file=null;
    try{file=await(await linkedSyncFile()).getFile();}
    catch(error){if(error?.name!=='NotFoundError')throw error;}
    if(file && file.size){
      const ok=await importICloudState(file,{autoConfirm:true,quiet:true});
      if(!ok){syncFolderReady=false;syncBridgeMessage('已有 JSON，但自動合併未成功；請按「快速續聽」先匯入。','warning');return;}
      rememberSyncFileVersion(file);
      syncEvidence(`自動啟動時讀取 ${file.name} · ${new Date(file.lastModified).toLocaleString()} · ${file.size.toLocaleString()} bytes`);
    }else{rememberSyncFileVersion();syncEvidence('已授權資料夾；尚未有同步檔，首次暫停將建立 JSON。');}
    syncFolderReady=true;
    syncBridgeMessage(`✅ 已就緒：暫停自動更新 ${SYNC_JSON_NAME}；快速續聽會先讀入最新檔案。`);
  }catch(error){syncFolderReady=false;syncBridgeMessage('⚠ 自動恢復同步失敗：'+(error?.message||error)+'；請在同步設定中檢查。','warning');}
}
async function connectSyncFolder(){
  if(typeof window.showDirectoryPicker!=='function'){
    syncBridgeMessage('此瀏覽器不支援直接綁定資料夾；請使用手動匯入／匯出。');toast('iPhone Safari 無法自動覆寫 Windows 的 iCloud 路徑');return;
  }
  let handle;
  try{
    // Must be invoked from a direct click for user activation.
    handle=await window.showDirectoryPicker({id:'pinetree-audiobooks-sync',mode:'readwrite'});
  }catch(error){if(error?.name!=='AbortError')toast('無法選擇資料夾：'+(error?.message||error));return;}
  if(handle.name!=='Audiobooks'&&!confirm(`你選的是「${handle.name}」，而非 Audiobooks。\n仍確定這就是要存放 ${SYNC_JSON_NAME} 的資料夾嗎？`))return;
  const previous=syncFolderHandle,prevReady=syncFolderReady;
  syncFolderHandle=handle;syncFolderReady=false;
  try{
    if(!await getFolderPermission('readwrite',true))throw new Error('尚未獲得讀寫權限');
    // Never overwrite a pre-existing remote sync file without importing first.
    let oldFile=null;
    try{oldFile=await (await linkedSyncFile()).getFile();}catch(error){if(error.name!=='NotFoundError')throw error;}
    if(oldFile?.size){
      const accept=confirm(`找到現有 ${oldFile.name}（${new Date(oldFile.lastModified).toLocaleString()}）。\n\n為防止覆蓋其他裝置較新的進度，必須先合併此檔案，才能啟用暫停自動覆寫。現在合併嗎？`);
      if(!accept){syncBridgeMessage('已有同步檔，尚未合併：為保護較新的進度，暫停自動覆寫未啟用。');syncFolderHandle=previous;syncFolderReady=prevReady;return;}
      if(!await importICloudState(oldFile,{autoConfirm:true,quiet:true}))throw new Error('原同步檔未能通過驗證；已停止連結以防覆寫');
      rememberSyncFileVersion(oldFile);
    }else rememberSyncFileVersion();
    await syncHandleStore('put',handle);
    syncFolderReady=true;
    syncBridgeMessage(`✅ 已授權「${handle.name}」；暫停時自動嘗試覆寫 ${SYNC_JSON_NAME}。`);
    syncEvidence(`已連結「${handle.name}」；${oldFile?'已合併現有檔案，等待暫停寫入。':'尚無同步檔，首次暫停會建立。'}`);
    toast('資料夾連結完成；暫停後會嘗試直接寫入 iCloud Drive',4200);
  }catch(error){syncFolderHandle=previous;syncFolderReady=prevReady;syncBridgeMessage('無法啟用自動寫入：'+(error?.message||error));toast('同步資料夾連結失敗：'+(error?.message||error),6500);}
}
function queuePauseSyncExport(){
  if(state.suppressProgressWrites)return;
  if(!syncFolderHandle){syncBridgeMessage('暫停已保存本機；未連結 Windows Edge 資料夾，沒有寫入 iCloud JSON。','local');return;}
  if(!syncFolderReady){syncBridgeMessage('⚠ 暫停已保存本機；自動同步未啟用，請先授權或匯入最新 JSON。','warning');return;}
  syncWriteQueue=syncWriteQueue.catch(()=>{}).then(async()=>{
    if(!await getFolderPermission('readwrite')){
      syncFolderReady=false;syncBridgeMessage('⚠️ 資料夾寫入權限已失效；暫停時僅保存本機。請重新授權。');return;
    }
    try{
      const fileHandle=await linkedSyncFile({create:true});
      const onDisk=await fileHandle.getFile();
      if(onDisk.size&&onDisk.lastModified!==syncLastFileModified){
        syncFolderReady=false;
        syncBridgeMessage('⚠️ iCloud 同步檔已被其他裝置更新，停止自動覆寫；請按快速續聽先匯入。');
        toast('同步衝突：外部 JSON 已更新，沒有覆寫較新檔案',6000);return;
      }
      const snapshot=await makeSyncSnapshot();
      // Check again immediately before opening the writer to reduce conflicts.
      const latest=await fileHandle.getFile();
      if(onDisk.lastModified!==latest.lastModified){syncFolderReady=false;syncBridgeMessage('⚠️ 寫入時偵測到外部檔案變更；請先匯入。');return;}
      const writable=await fileHandle.createWritable({keepExistingData:false});
      try{await writable.write(JSON.stringify(snapshot));await writable.close();}
      catch(err){try{await writable.abort();}catch(_){}throw err;}
      const verified=await fileHandle.getFile();
      const diskSnapshot=JSON.parse(await verified.text());
      if(diskSnapshot.format!==SYNC_SCHEMA||diskSnapshot.exportedAt!==snapshot.exportedAt||
         !Array.isArray(diskSnapshot.progress)||diskSnapshot.progress.length!==snapshot.progress.length||
         !Array.isArray(diskSnapshot.chapters)||diskSnapshot.chapters.length!==snapshot.chapters.length){
        throw new Error('寫入後驗證失敗：檔案內容與輸出快照不一致');
      }
      rememberSyncFileVersion(verified);
      const message=`✅ 已驗證寫入 ${SYNC_JSON_NAME} · ${new Date().toLocaleTimeString()} · ${snapshot.progress.length} 筆進度`;
      syncBridgeMessage(message);
      syncEvidence(`已重新讀取確認：${verified.name} · ${snapshot.chapters.length} 章 · 修改時間 ${new Date(verified.lastModified).toLocaleString()} · 最後章節 ${String(snapshot.lastTrackId||'無').split('\u0000').pop()}`);
    }catch(error){syncFolderReady=false;syncBridgeMessage('⚠️ 自動同步失敗：'+(error?.message||error)+'；本機播放記錄仍保留。');console.warn('暫停自動同步失敗',error);}
  });
}
async function verifyAndWriteSyncNow(){
  if(!syncFolderHandle){syncBridgeMessage('⚠ 先授權 Windows Edge 的 Audiobooks 資料夾。','warning');return;}
  if(!syncFolderReady){
    const permitted=await getFolderPermission('readwrite',true);
    if(permitted)await activateLinkedSyncAfterStartup();
  }
  if(!syncFolderReady){toast('尚未具備可寫入權限；請按授權資料夾再試',5000);return;}
  try{await saveProgress();queuePauseSyncExport();await syncWriteQueue;
    const ok=$('syncLiveIndicator').dataset.state==='success';
    toast(ok?'同步檔已寫入並重新讀取驗證':'同步未完成；請查看同步狀態及診斷',5300);
  }catch(err){syncBridgeMessage('立即驗證失敗：'+(err?.message||err),'error');}
}
async function resumeFromLinkedOrPickedFile(){
  // Mobile browsers cannot open a Windows path. Use the native iCloud Files picker.
  if(!syncFolderHandle){$('syncQuickFile').click();return;}
  let canRead=await getFolderPermission('read');
  if(!canRead)canRead=await getFolderPermission('read',true);
  if(!canRead){syncBridgeMessage('同步檔讀取權限失效。請重新授權或手動選擇 JSON。');$('syncQuickFile').click();return;}
  try{
    const f=await (await linkedSyncFile()).getFile();
    if(!await importICloudState(f,{autoConfirm:true,quiet:true}))return;
    rememberSyncFileVersion(f);
    syncFolderReady=await getFolderPermission('readwrite');
    syncBridgeMessage(`✅ 快速續聽已先讀取 ${f.name} · ${new Date(f.lastModified).toLocaleString()}`);
    await quickResumeLocal();
  }catch(error){syncBridgeMessage('無法讀取已連結同步檔：'+(error?.message||error));toast(`請選擇 iCloud Drive 最新的 ${SYNC_JSON_NAME}`,4502);$('syncQuickFile').click();}
}
async function onQuickSyncFileSelected(file){
  if(!file)return;
  if(await importICloudState(file,{autoConfirm:true,quiet:true,fromPickedFile:true})){
    await quickResumeLocal();
  }
  $('syncQuickFile').value='';
}

// iCloud Drive bridge: manual state-file export/import. Browsers cannot silently write an iCloud Drive file.
// This is a metadata snapshot, NEVER a remote account login or MP3 upload.
const SYNC_SCHEMA = 'lyra-icloud-drive-state-v1';
const MAX_SYNC_BYTES = 35 * 1024 * 1024;
const MAX_COVER_BYTES = 2 * 1024 * 1024;
const MAX_DIGEST_BYTES = 32 * 1024 * 1024;
const CHAPTER_SYNC_KEY = 'chapter-index';
const MANUAL_SYNC_AT_KEY = 'pinetree-manual-sync-at';
const SYNC_RESUME_KEY = 'pinetree-sync-resume-id';
let chapterSyncSnapshot=null;
let chapterSyncNotice='';
let pendingChapterFileSelection=null;
let syncImportRunning=false;
const pendingSyncedResumeId=()=>localStorage.getItem(SYNC_RESUME_KEY)||'';

async function digestChapterAudio(file){
  if(!file||!globalThis.crypto?.subtle||file.size>MAX_DIGEST_BYTES)return null;
  try{
    const bytes=await file.arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  }catch(error){console.warn('無法計算 MP3 雜湊',error);return null;}
}
function lyricSignature(text){
  if(!text)return '';
  let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return `${text.length}:${(hash>>>0).toString(16).padStart(8,'0')}`;
}
function buildChapterIndex(tracks,bookIds){
  return tracks.filter(track=>bookIds.has(track.book)&&track.audioPresent!==false&&track.bytes>0).map(track=>({
    book:track.book,name:track.name,bytes:track.bytes,
    signature:track.syncedMp3Signature||track.mp3Signature||'', digest:track.mp3Digest||'',
    lrcSignature:lyricSignature(track.lrcText),
  }));
}
function validateChapterIndex(raw,bookIds){
  if(raw===undefined)return null; // Earlier JSON snapshots remain importable.
  if(!Array.isArray(raw)||raw.length>150000)throw new Error('章節清單格式不正確或項目過多');
  const chapters=new Map();
  for(const item of raw){
    if(!item||!bookIds.has(item.book)||typeof item.name!=='string'||!item.name.trim()||item.name.length>309||/[\\/\u0000]/.test(item.name))continue;
    const bytes=item.bytes;
    if(!Number.isSafeInteger(bytes)||bytes<=0)continue;
    const signature=typeof item.signature==='string'&&/^\d+:\d+$/.test(item.signature)&&item.signature.startsWith(`${bytes}:`)?item.signature:'';
    const digest=typeof item.digest==='string'&&/^[a-f0-9]{64}$/.test(item.digest)?item.digest:'';
    const lrcSignature=typeof item.lrcSignature==='string'&&/^\d+:[a-f0-9]{8}$/.test(item.lrcSignature)?item.lrcSignature:'';
    const id=trackId(item.book,item.name+'.mp3');
    if(!chapters.has(id))chapters.set(id,{id,book:item.book,name:item.name,bytes,signature,digest,lrcSignature});
  }
  return [...chapters.values()];
}
function sameChapterAudio(track,entry){
  if(!track||track.audioPresent===false||track.bytes!==entry.bytes)return false;
  if(entry.digest)return track.mp3Digest===entry.digest;
  if(!entry.signature)return true;
  return track.mp3Signature===entry.signature||track.syncedMp3Signature===entry.signature;
}
function chapterSyncPlan(book){
  if(!chapterSyncSnapshot||!getBook(book))return [];
  const local=new Map(state.tracks.filter(track=>track.book===book).map(track=>[track.id,track]));
  return chapterSyncSnapshot.chapters.filter(entry=>entry.book===book).map(entry=>{
    const track=local.get(entry.id);
    return {entry, missing:!track,audio:!sameChapterAudio(track,entry),
      lyrics:!!entry.lrcSignature&&entry.lrcSignature!==lyricSignature(track?.lrcText)};
  }).filter(item=>item.audio||item.lyrics).sort((a,b)=>COLLATOR.compare(a.entry.name,b.entry.name));
}
function verifyChapterSelection(expected,group,digest,lyrics){
  const entry=expected.entry;
  if(expected.audio){
    if(!group.mp3)throw new Error('請加選本章的新版 MP3。');
    const signature=`${group.mp3.size}:${group.mp3.lastModified||0}`;
    if(group.mp3.size!==entry.bytes||(entry.digest?digest!==entry.digest:
       entry.signature&&signature!==entry.signature)){
      throw new Error('MP3 與電腦清單版本不符，請選最新版或重新配音資料夾內的檔案。');
    }
  }
  if((expected.lyrics&&lyrics===null)||(lyrics!==null&&entry.lrcSignature!==lyricSignature(lyrics))){
    throw new Error('請選與新版 MP3 配對的 LRC。');
  }
}
function chapterFileKinds({audio,lyrics}){return audio&&lyrics?'MP3 + LRC':audio?'MP3':'LRC';}
function openChapterSync(book){renderChapterSync(book);openDialog('syncDialog');}
function renderChapterSync(prefer){
  const select=$('chapterSyncBook');
  const old=prefer||select.value||state.selectedBook;
  const indexed=new Set(chapterSyncSnapshot?.chapters.map(entry=>entry.book)||[]);
  const books=state.books.filter(book=>indexed.has(book.id));
  select.replaceChildren(...books.map(book=>new Option(bookTitle(book.id),book.id)));
  if(books.some(book=>book.id===old))select.value=old;
  const plan=chapterSyncPlan(select.value);
  const missing=plan.filter(item=>item.missing).length;
  const context=books.length?`${bookTitle(select.value)} · 新增 ${missing} · 更新 ${plan.length-missing}`:
    chapterSyncSnapshot?'這份 JSON 沒有可同步的章節。':`先選取電腦匯出的 ${SYNC_JSON_NAME}。`;
  $('chapterSyncStatus').textContent=[chapterSyncNotice,context].filter(Boolean).join(' · ');
  $('chapterSyncList').hidden=plan.length===0;
  $('chapterSyncList').textContent=plan.map(item=>
    `${item.missing?'新增':'更新'} · ${item.entry.name} · ${chapterFileKinds(item)}`).join('\n');
  select.disabled=!books.length;
  $('chapterSyncPick').disabled=!plan.length;
}
async function saveChapterIndex(snapshot,manual){
  if(!manual&&localStorage.getItem(MANUAL_SYNC_AT_KEY))return;
  if(snapshot.chapters===null){
    chapterSyncNotice='這份舊版 JSON 沒有章節清單。請用新版重新匯出。';
  }else if(!manual&&chapterSyncSnapshot&&Date.parse(chapterSyncSnapshot.exportedAt)>Date.parse(snapshot.exportedAt)){
    chapterSyncNotice='已保留上次較新的章節清單。';
  }else{
    chapterSyncNotice='';
    chapterSyncSnapshot={exportedAt:snapshot.exportedAt,chapters:snapshot.chapters};
    try{await syncHandleStore('put',chapterSyncSnapshot,CHAPTER_SYNC_KEY);}
    catch(error){console.warn('無法保存章節同步清單',error);chapterSyncNotice='清單可在本次開啟期間使用。';}
  }
  renderChapterSync(snapshot.selectedBook);
}
async function restoreChapterIndex(){
  try{chapterSyncSnapshot=await syncHandleStore('get',undefined,CHAPTER_SYNC_KEY)||null;}
  catch(error){console.warn('無法還原上次的章節同步清單',error);}
  renderChapterSync();
  drawChapterList();
}
function chooseChapterSyncFiles(){
  if(!audio.paused){toast('請先暫停播放，再同步章節。');return;}
  const book=$('chapterSyncBook').value;
  const plan=chapterSyncPlan(book);
  if(!plan.length){renderChapterSync();return;}
  pendingChapterFileSelection={targetBook:book,chapterPlan:new Map(plan.map(item=>[item.entry.id,item]))};
  const guidedPicker=$('chapterSyncFiles');
  guidedPicker.value='';
  guidedPicker.removeAttribute('accept');
  guidedPicker.click();
}
async function importChapterSyncFiles(input){
  const options=pendingChapterFileSelection;
  const files=Array.from(input.files||[]);
  pendingChapterFileSelection=null;
  input.value='';
  if(!options||!files.length)return;
  closeDialog('syncDialog');
  await importFiles(files,options);
}
async function prepareSyncedResume(){
  const id=pendingSyncedResumeId();
  if(!id)return '';
  const [book,name]=id.split('\u0000');
  if(!getBook(book)){localStorage.removeItem(SYNC_RESUME_KEY);return '';}
  const track=state.tracks.find(item=>item.id===id);
  const hasAudio=track&&track.audioPresent!==false&&await hasAudioKey(id);
  if(track&&track.audioPresent!==false&&!hasAudio){
    await putStore('tracks',{...track,audioPresent:false});
    track.audioPresent=false;
    renderChapterSync(book);
    drawChapterList();
  }
  const waiting=chapterSyncPlan(book).find(item=>item.entry.id===id);
  if(!hasAudio){
    if(state.current)clearCurrent();
    const title=chapterDisplayName(waiting?.entry.name||track?.name||name);
    $('currentTitle').textContent=title;
    $('currentBook').textContent=bookTitle(book);
    $('chapterHint').textContent='匯入下方版本後即可從電腦的進度續聽';
    const message=`續聽已記住 · ${title} · 待匯入 ${waiting?chapterFileKinds(waiting):'MP3'}`;
    $('playStatus').textContent=message;
    return message;
  }
  const suppressed=state.suppressProgressWrites;
  state.suppressProgressWrites=true;
  try{
    await loadTrack(track,{autoplay:false});
    if(state.fileUrl&&state.current?.id===id){
      localStorage.removeItem(SYNC_RESUME_KEY);
      return '';
    }
    return '播放位置已保存，請重新匯入本章 MP3。';
  }finally{state.suppressProgressWrites=suppressed;}
}
function fileAsDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error||new Error('無法讀取封面'));reader.readAsDataURL(blob);});}
function safeTimestamp(value){const n=Number(value);return Number.isFinite(n)&&n>0&&n<Date.now()+86400000?n:0;}
async function makeSyncSnapshot(){
  await saveProgress();
  const [books,progress,tracks]=await Promise.all(['books','progress','tracks'].map(store=>getStore(store)));
  let coverBytes=0;
  const serialized=[];
  let skipped=0;
  for(const book of books){
    let cover=null;
    if(book.coverBlob instanceof Blob){
      if(book.coverBlob.size<=MAX_COVER_BYTES && coverBytes+book.coverBlob.size<=18*1024*1024){
        cover=await fileAsDataURL(book.coverBlob);
        coverBytes+=book.coverBlob.size;
      } else skipped++;
    }
    serialized.push({id:book.id,title:book.title||book.id,createdAt:book.createdAt||0,updatedAt:book.updatedAt||0,cover});
  }
  const positions=progress.filter(p=>typeof p.id==='string'&&p.id.includes('\u0000')).map(p=>({id:p.id,position:Number(p.position)||0,ended:!!p.ended,updatedAt:Number(p.updatedAt)||0}));
  return {format:SYNC_SCHEMA,exportedAt:new Date().toISOString(),books:serialized,progress:positions,
    chapters:buildChapterIndex(tracks,new Set(books.map(book=>book.id))),
    deletedBooks:Object.entries(loadDeletedBooks()).map(([id,deletedAt])=>({id,deletedAt})),
    bookmarks:readBookmarks(),
    settingsUpdatedAt:Number(localStorage.getItem(SETTINGS_UPDATED_KEY)||0),
    lastTrackId:localStorage.getItem('lyra-last-id')||'',
    selectedBook:state.selectedBook||'',
    settings:{speed:state.speed,fontSize:state.fontSize,delay:state.delay,
      bg:state.bgColor,panel:state.panelColor,accent:state.accentColor,artTheme:state.artTheme,uiTheme:state.uiTheme,themeMotion:state.themeMotion,fireflyIntensity:state.fireflyIntensity,
      linked:state.panelLinked,lyricsMax:state.lyricsMax,lyricsCentered:state.lyricsCentered,focusMode:state.focusMode,lineSpacing:state.lineSpacing,keepAwake:state.keepAwake,lockScreenMode:state.lockScreenMode,lockScreenSpeed:state.lockScreenSpeed},
    note:'書庫、封面、進度、介面設定及章節清單；MP3/LRC 請從「檔案」選取',
    skippedLargeCovers:skipped};
}
async function exportICloudState(){
  const button=$('syncExport');button.disabled=true;
  try{
    const snapshot=await makeSyncSnapshot();
    const data=new Blob([JSON.stringify(snapshot)],{type:'application/json'});
    const url=URL.createObjectURL(data);
    const a=document.createElement('a');a.href=url;a.download=SYNC_JSON_NAME;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    $('syncStatus').textContent=`已產生同步檔 · ${new Date().toLocaleString()} · ${snapshot.books.length} 本書 · ${snapshot.chapters.length} 章；請保存到 iCloud Drive。`;
    toast(snapshot.skippedLargeCovers?`同步檔已匯出；${snapshot.skippedLargeCovers} 張過大封面未包含`:'同步檔已匯出；請放到 iCloud Drive');
  }catch(error){console.error('同步匯出失敗',error);toast('匯出失敗：'+(error?.message||error));}
  finally{button.disabled=false;}
}
function validateSyncSnapshot(data){
  if(!data||data.format!==SYNC_SCHEMA||!Array.isArray(data.books)||!Array.isArray(data.progress)||typeof data.settings!=='object'||!data.settings)throw new Error('這不是 Lyra iCloud 同步檔');
  if(data.books.length>10000||data.progress.length>300000)throw new Error('同步檔項目數異常');
  const books=[];const known=new Set();
  for(const entry of data.books){
    if(typeof entry?.id!=='string'||entry.id.length>90||!normalizeBook(entry.id)||known.has(entry.id))continue;
    const title=normalizeBook(entry.title)||entry.id;
    const cover=typeof entry.cover==='string'&&entry.cover.length<3*MAX_COVER_BYTES&&/^data:image\/(?:jpeg|png|webp);base64,/i.test(entry.cover)?entry.cover:null;
    books.push({id:entry.id,title,createdAt:safeTimestamp(entry.createdAt)||0,updatedAt:safeTimestamp(entry.updatedAt),cover});known.add(entry.id);
  }
  const positions=[];
  for(const entry of data.progress){
    if(typeof entry?.id!=='string'||entry.id.length>400)continue;
    const separator=entry.id.indexOf('\u0000');if(separator<1||!known.has(entry.id.slice(0,separator)))continue;
    const position=Number(entry.position);if(!Number.isFinite(position)||position<0||position>1e8)continue;
    positions.push({id:entry.id,position,ended:!!entry.ended,updatedAt:safeTimestamp(entry.updatedAt)});
  }
  const deletedBooks=Array.isArray(data.deletedBooks)?data.deletedBooks.filter(x=>x&&typeof x.id==='string'&&x.id.length<=90&&safeTimestamp(x.deletedAt)).map(x=>({id:x.id,deletedAt:safeTimestamp(x.deletedAt)})):[];
  const bookmarks=Array.isArray(data.bookmarks)?data.bookmarks.slice(0,2000).filter(x=>x && typeof x.id==='string'&&x.id.length<600&&typeof x.trackId==='string'&&x.trackId.length<450&&Number.isFinite(Number(x.position))&&Number(x.position)>=0&&Number(x.position)<1e8).map(x=>({...x,position:Number(x.position),excerpt:String(x.excerpt||'').slice(0,200),updatedAt:safeTimestamp(x.updatedAt),deletedAt:safeTimestamp(x.deletedAt)})):[];
  const chapters=validateChapterIndex(data.chapters,known);
  const lastTrackId=typeof data.lastTrackId==='string'&&/^[^\u0000]+\u0000[^\u0000]+$/.test(data.lastTrackId)&&data.lastTrackId.length<=400&&known.has(data.lastTrackId.split('\u0000')[0])?data.lastTrackId:'';
  return {books,positions,deletedBooks,bookmarks,chapters,settings:data.settings,settingsUpdatedAt:safeTimestamp(data.settingsUpdatedAt),selectedBook:data.selectedBook,lastTrackId,exportedAt:data.exportedAt};
}
async function importICloudState(file,{autoConfirm=false,quiet=false,fromPickedFile=false}={}){
  if(!file)return false;
  if(file.size>MAX_SYNC_BYTES){toast('同步檔超過 35MB，請檢查檔案');return false;}
  if(syncImportRunning||state.importJob?.running||state.episodeDeleteRunning){toast('另一項匯入或刪除作業正在進行，請稍候');return false;}
  const button=$('syncImport');button.disabled=true;
  syncImportRunning=true;ptSmartRefresh();
  try{
    const snapshot=validateSyncSnapshot(JSON.parse(await file.text()));
    if(state.current&&!audio.paused){toast('請先暫停播放再匯入，避免正在播放的進度覆蓋另一台裝置',6200);return false;}
    const exportedAt=safeTimestamp(Date.parse(snapshot.exportedAt));
    const lastManualAt=Number(localStorage.getItem(MANUAL_SYNC_AT_KEY))||0;
    if(fromPickedFile&&lastManualAt&&exportedAt<lastManualAt){
      $('syncStatus').textContent='選取的同步檔比上次手動匯入的版本舊。請在 iCloud Drive 選更新的 JSON。';
      toast($('syncStatus').textContent,6500);
      return false;
    }
    const targetPosition=snapshot.positions.find(item=>item.id===snapshot.lastTrackId);
    const targetLabel=snapshot.lastTrackId?chapterDisplayName(snapshot.lastTrackId.split('\u0000')[1]):'';
    const dateLabel=exportedAt?new Date(exportedAt).toLocaleString('zh-TW'):'未知';
    const summary=`匯出時間 ${dateLabel}\n小說 ${snapshot.books.length} 本 · 播放紀錄 ${snapshot.positions.length} 筆 · 章節清單 ${snapshot.chapters?.length??'未提供'}${targetLabel?`\n電腦最後聽到 ${targetLabel}${targetPosition?` · ${formatTime(targetPosition.position)}`:''}`:''}\n\n套用此檔案的播放位置及章節版本清單？本機獨有的章節和紀錄會保留。`;
    if(!autoConfirm&&!confirm(summary))return false;
    // Crucial: never call saveProgress() here. That would stamp a stale paused
    // chapter as newer and cause the incoming progress to be silently lost.
    state.suppressProgressWrites=true;
    let changed=0,older=0,skippedDeleted=0,booksChanged=0;
    try{
      const tombstones=loadDeletedBooks();
      for(const t of snapshot.deletedBooks){
        const local=await getStore('books',t.id);
        if(!local)tombstones[t.id]=Math.max(Number(tombstones[t.id])||0,t.deletedAt);
        // Do not silently delete an existing local novel or audio files.
      }
      writeDeletedBooks(tombstones);
      for(const item of snapshot.books){
        const deletedAt=Number(tombstones[item.id])||0;
        if(deletedAt && deletedAt>=item.updatedAt){skippedDeleted++;continue;}
        if(deletedAt && item.updatedAt>deletedAt){delete tombstones[item.id];writeDeletedBooks(tombstones);}
        const old=await getStore('books',item.id);
        const localStamp=safeTimestamp(old?.updatedAt);
        const remoteStamp=safeTimestamp(item.updatedAt);
        if(old && (remoteStamp===0 || localStamp>=remoteStamp))continue;
        let coverBlob=old?.coverBlob||null;
        if(item.cover){try{const response=await fetch(item.cover);const parsed=await response.blob();if(parsed.size<=MAX_COVER_BYTES)coverBlob=parsed;}catch(error){console.warn('略過無法解碼封面',error);}}
        await putStore('books',{...old,id:item.id,title:item.title,createdAt:old?.createdAt||item.createdAt||Date.now(),updatedAt:remoteStamp||Date.now(),coverBlob});
        revokeCover(item.id);booksChanged++;
      }
      for(const item of snapshot.positions){
        if(tombstones[item.id.split('\u0000')[0]])continue;
        if(!fromPickedFile&&item.id===pendingSyncedResumeId())continue;
        const local=await getStore('progress',item.id);
        if(fromPickedFile||!local||item.updatedAt>safeTimestamp(local.updatedAt)){
          if(local?.position===item.position&&!!local.ended===item.ended&&local.updatedAt===item.updatedAt)continue;
          await putStore('progress',item);changed++;
        }else older++;
      }
      // Merge bookmarks by per-item timestamps, including deletion markers.
      if(snapshot.bookmarks?.length){
        const joined=new Map(readBookmarks().map(x=>[x.id,x]));
        for(const item of snapshot.bookmarks){
          const local=joined.get(item.id);
          if(!local || item.updatedAt>safeTimestamp(local.updatedAt))joined.set(item.id,item);
        }
        writeBookmarks([...joined.values()]);
      }
      const cfg=snapshot.settings;
      const localSettingsAt=safeTimestamp(localStorage.getItem(SETTINGS_UPDATED_KEY));
      if(snapshot.settingsUpdatedAt>localSettingsAt || (!snapshot.settingsUpdatedAt && !localSettingsAt)){
        if(Number.isFinite(Number(cfg.speed)))setSpeed(cfg.speed);
        if(Number.isFinite(Number(cfg.fontSize))){state.fontSize=bounded(Number(cfg.fontSize),14,38,21);localStorage.setItem('lyra-font',state.fontSize);document.documentElement.style.setProperty('--font-size',`${state.fontSize}px`);}
        if(Number.isFinite(Number(cfg.delay))){state.delay=bounded(Number(cfg.delay),-20,20,0);localStorage.setItem('lyra-delay',state.delay);renderOffsetLabel();}
        if([cfg.bg,cfg.panel,cfg.accent].every(isHex)){setTheme(cfg.bg,cfg.panel,cfg.accent,{linked:!!cfg.linked});setArtTheme(cfg.artTheme||'');setUITheme(cfg.uiTheme||'');}
        if(typeof cfg.lyricsMax==='boolean')setLyricsMax(cfg.lyricsMax,false);
        if(typeof cfg.lyricsCentered==='boolean')setLyricsCentered(cfg.lyricsCentered,false);
        if(Number.isFinite(Number(cfg.lineSpacing)))setLineSpacing(cfg.lineSpacing,false);
        if(typeof cfg.focusMode==='boolean')setFocusMode(cfg.focusMode,false);
        if(typeof cfg.keepAwake==='boolean')setKeepAwake(cfg.keepAwake,false);
        if(typeof cfg.themeMotion==='boolean')setThemeMotion(cfg.themeMotion,{persist:false});
        if(typeof cfg.fireflyIntensity==='string')setFireflyIntensity(cfg.fireflyIntensity,{persist:false});
        if(cfg.lockScreenMode==='standard'||cfg.lockScreenMode==='lyrics')setLockScreenMode(cfg.lockScreenMode,{persist:false});
        if(['fast','balanced','quiet'].includes(cfg.lockScreenSpeed))setLockScreenSpeed(cfg.lockScreenSpeed,{persist:false});
        if(snapshot.settingsUpdatedAt)localStorage.setItem(SETTINGS_UPDATED_KEY,String(snapshot.settingsUpdatedAt));
      }
      const resumeId=fromPickedFile?snapshot.lastTrackId:'';
      const resumeBook=resumeId.split('\u0000')[0];
      const prefer=resumeBook&&!tombstones[resumeBook]?resumeBook:
        typeof snapshot.selectedBook==='string'&&snapshot.books.some(b=>b.id===snapshot.selectedBook)?snapshot.selectedBook:state.selectedBook;
      if(fromPickedFile&&resumeId&&!tombstones[resumeBook])localStorage.setItem(SYNC_RESUME_KEY,resumeId);
      await refreshLibrary(prefer);
      await saveChapterIndex(snapshot,fromPickedFile);
      if(fromPickedFile&&exportedAt)localStorage.setItem(MANUAL_SYNC_AT_KEY,String(exportedAt));
      drawChapterList();
      let resumeMessage='';
      if(fromPickedFile&&pendingSyncedResumeId()){
        resumeMessage=await prepareSyncedResume();
        if(!resumeMessage&&targetLabel)resumeMessage=`已定位 ${targetLabel}${targetPosition?` · ${formatTime(targetPosition.ended?0:targetPosition.position)}`:''}`;
      }else if(!pendingSyncedResumeId()&&state.tracks.some(t=>t.id===snapshot.lastTrackId)){
        localStorage.setItem('lyra-last-id',snapshot.lastTrackId);
      }
      // The currently loaded audio must seek to the merged result, otherwise
      // pagehide/pause could write its previous timestamp back over the import.
      if(state.current&&(!fromPickedFile||!resumeId)){
        const merged=await getStore('progress',state.current.id);
        if(merged && Number.isFinite(audio.duration) && audio.duration>0){
          audio.currentTime=merged.ended?0:Math.max(0,Math.min(audio.duration-0.5,merged.position));
          updateProgressDisplay();updateLyrics(true);
        }
        $('playStatus').textContent='同步完成 · 已重新定位續聽位置';
      }
      const bookChanges=state.books.flatMap(book=>chapterSyncPlan(book.id));
      const missing=bookChanges.filter(item=>item.missing).length;
      $('syncStatus').textContent=fromPickedFile?
        [`已套用電腦同步檔 · ${dateLabel}`,`更新 ${changed} 筆播放位置 · 待新增 ${missing} 章 · 待更新 ${bookChanges.length-missing} 章`,resumeMessage,skippedDeleted?`略過 ${skippedDeleted} 本曾刪除的小說`:''].filter(Boolean).join('。'):
        `合併完成：新增/更新 ${booksChanged} 本書、${changed} 筆播放位置；保留 ${older} 筆較新本機位置；略過 ${skippedDeleted} 本曾刪除的舊備份小說。`;
      if(!quiet)toast(resumeMessage||`iCloud 匯入完成 · 更新 ${changed} 筆播放位置`,6200);
      return true;
    }finally{state.suppressProgressWrites=false;}
  }catch(error){console.error('同步匯入失敗',error);toast('匯入失敗：'+(error?.message||error),6000);return false;}
  finally{syncImportRunning=false;button.disabled=false;$('syncFile').value='';ptSmartRefresh();}
}


// ------------------------------
// PineTree v3.7.2: calm listening, centered lyrics and local storage tools.
// Offline data remains under the same IndexedDB name; do not clear on upgrades.
// ------------------------------
function setLineSpacing(value,mark=true){
  state.lineSpacing=bounded(Number(value),1.4,2.6,1.85);
  document.documentElement.style.setProperty('--lyric-line-height',String(state.lineSpacing));
  $('lineSpacing').value=String(state.lineSpacing);
  $('lineSpacingLabel').textContent=state.lineSpacing.toFixed(2);
  localStorage.setItem('pinetree-line-spacing',String(state.lineSpacing));
  if(mark)markSettingsChanged();
  requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
}
async function releaseWakeLock(){try{if(state.wakeLock)await state.wakeLock.release();}catch(_){}state.wakeLock=null;}
async function requestWakeLock(){
  if(!state.keepAwake||!state.focusMode||document.hidden||state.wakeLock)return;
  if(!navigator.wakeLock?.request){toast('這個 iOS 版本暫不支援網頁螢幕常亮；仍可使用專注模式');return;}
  try{state.wakeLock=await navigator.wakeLock.request('screen');}
  catch(err){console.warn('Screen Wake Lock 不可用',err);toast('螢幕常亮被系統拒絕，可在 iPhone 設定內調整自動鎖定');}
}
function updateFocusButton(){
  const btn=$('focusToggle');
  btn.textContent=(ICON_THEMES.has(state.uiTheme)?'':'☘ ')+(state.focusMode?'退出專注':'專注');
  btn.setAttribute('aria-pressed',String(state.focusMode));
}
function setFocusMode(value,mark=true){
  state.focusMode=!!value;
  document.body.classList.toggle('focus-reading',state.focusMode);
  updateFocusButton();
  localStorage.setItem('pinetree-focus-mode',state.focusMode?'1':'0');
  if(state.focusMode)requestWakeLock();else releaseWakeLock();
  if(mark)markSettingsChanged();
  requestAnimationFrame(()=>updateLyrics(true));
}
function setKeepAwake(value,mark=true){
  state.keepAwake=!!value;$('keepAwake').checked=state.keepAwake;
  localStorage.setItem('pinetree-keep-awake',state.keepAwake?'1':'0');
  if(state.keepAwake)requestWakeLock();else releaseWakeLock();
  if(mark)markSettingsChanged();
}
function updateSleepUI(){
  const label=state.sleepEndChapter?'本章結束後停止':state.sleepDeadline?`剩餘 ${formatTime(Math.ceil((state.sleepDeadline-Date.now())/1000))}`:'定時器未開啟';
  $('sleepStatus').textContent=label;
  $('sleepDetail').textContent=state.sleepDeadline||state.sleepEndChapter?'已啟用：'+label+'。切換 App 或鎖屏後，iOS 可能延遲執行定時停止。':'目前尚未啟用。睡眠定時不會在重新啟動 App 後意外恢復。';
}
function stopSleepTimer(message='已取消睡眠定時'){
  ptRestore();
  state.sleepDeadline=0;state.sleepEndChapter=false;
  if(state.sleepInterval){clearInterval(state.sleepInterval);state.sleepInterval=null;}
  updateSleepUI();if(message)toast(message);
}
function checkSleepTimer(){
  if(state.sleepDeadline && Date.now()>=state.sleepDeadline){
    ptHHardStop('睡眠定時到期');
    ptRStop('睡眠定時到期',true);
    // Guard against paused audio being inadvertently restarted by other events.
    audio.pause();saveProgress();stopSleepTimer('定時時間已到，已暫停並保存續聽位置');
  }else if(state.sleepDeadline){ptFade();updateSleepUI();}
}
function chooseSleepTimer(value){
  ptHHardStop('睡眠定時設定');
  ptRStop('睡眠定時設定',true);
  stopSleepTimer('');
  if(value==='off'){toast('睡眠定時已取消');}
  else if(value==='chapter'){state.sleepEndChapter=true;toast('本章結束後自動停止');}
  else{
    const minutes=Number(value);
    if(![15,30,45,60].includes(minutes))return;
    state.sleepDeadline=Date.now()+minutes*60000;
    state.sleepInterval=setInterval(checkSleepTimer,1000);
    localStorage.setItem('pinetree-last-sleep-choice',String(minutes));
    toast(`已設置 ${minutes} 分鐘睡眠定時`);
  }
  updateSleepUI();closeDialog('sleepDialog');
}
function addBookmark(){
  if(!state.current){toast('請先選擇章節');return;}
  const sec=Math.max(0,Math.floor(audio.currentTime||0));
  const line=state.lineIndex>=0?state.lines[state.lineIndex]?.text||'':'';
  const id=state.current.id+'\u0001'+sec;
  const items=readBookmarks().filter(b=>b.id!==id);
  items.push({id,trackId:state.current.id,book:state.current.book,position:sec,excerpt:line.slice(0,200),updatedAt:Date.now(),deletedAt:0});
  if(writeBookmarks(items))toast(`已收藏 ${formatTime(sec)}${line?' · '+line.slice(0,18):''}`);
}
function removeBookmark(id){
  const items=readBookmarks();const entry=items.find(x=>x.id===id);
  if(!entry)return;
  entry.deletedAt=Date.now();entry.updatedAt=entry.deletedAt;
  if(writeBookmarks(items))renderBookmarks();
}
async function jumpBookmark(b){
  const track=state.tracks.find(t=>t.id===b.trackId);
  if(!track){toast('本機尚無該章節，先從 iCloud 匯入章節再使用書籤');return;}
  closeDialog('bookmarksDialog');
  if(state.current?.id!==track.id)await loadTrack(track,{autoplay:false});
  const position=Math.max(0,Number(b.position)||0);
  const seek=()=>{if(Number.isFinite(audio.duration)&&audio.duration>0){audio.currentTime=Math.min(position,Math.max(0,audio.duration-0.5));updateProgressDisplay();updateLyrics(true);}};
  if(audio.readyState>=1)seek();else audio.addEventListener('loadedmetadata',seek,{once:true});
  toast('已回到收藏位置；點播放開始聆聽');
}
function renderBookmarks(){
  const el=$('bookmarksList');el.replaceChildren();
  const items=readBookmarks().filter(x=>!x.deletedAt).sort((a,b)=>b.updatedAt-a.updatedAt);
  if(!items.length){const empty=document.createElement('p');empty.className='dialog-note';empty.textContent='尚未收藏。播放章節時點「☆ 收藏此句」即可新增。';el.append(empty);return;}
  for(const b of items){
    const card=document.createElement('div');card.className='bookmark-row';
    const jump=document.createElement('button');jump.className='bookmark-jump';jump.type='button';
    const track=state.tracks.find(t=>t.id===b.trackId);
    const title=document.createElement('strong');title.textContent=(track?.name||String(b.trackId).split('\u0000').pop()||'未匯入章節')+' · '+formatTime(b.position);
    const desc=document.createElement('small');desc.textContent=bookTitle(b.book)+' · '+(b.excerpt||'書籤位置');
    jump.append(title,desc);jump.addEventListener('click',()=>jumpBookmark(b));
    const remove=document.createElement('button');remove.type='button';remove.className='tiny-action';remove.textContent='移除';remove.title='刪除這個書籤';remove.addEventListener('click',()=>removeBookmark(b.id));
    card.append(jump,remove);el.append(card);
  }
}
async function quickResume(){
  if(!audio.paused){
    state.skipNextPauseAutoSync=true;
    state.skipNextPauseProgress=true;
    audio.pause();
  }
  if(pendingSyncedResumeId())return quickResumeLocal();
  // A fresh sync file is imported BEFORE selecting a chapter. Without permission we require a native file selection.
  if(typeof window.showDirectoryPicker==='function' && syncRestoreTask)await syncRestoreTask;
  if(!syncFolderHandle){$('syncQuickFile').click();return;}
  return resumeFromLinkedOrPickedFile();
}
async function quickResumeLocal(){
  const pending=pendingSyncedResumeId();
  if(pending){
    const message=await prepareSyncedResume();
    if(message){
      $('syncStatus').textContent=message;
      openChapterSync(pending.split('\u0000')[0]);
      return;
    }
  }
  const last=localStorage.getItem('lyra-last-id');
  const track=state.tracks.find(t=>t.id===last);
  if(!track){toast('尚無續聽章節；請先匯入 MP3 並選擇章節');return;}
  if(track.book!==state.selectedBook)await selectBook(track.book);
  if(state.current?.id!==track.id)await loadTrack(track,{autoplay:true});
  else await startPlayback();
}
function cleanupCandidates(book,keep){
  const tracks=sortedBookTracks(book);
  const protectedIds=new Set(keep>0?tracks.slice(-keep).map(x=>x.id):[]);
  if(state.current)protectedIds.add(state.current.id);
  return tracks.filter(t=>!protectedIds.has(t.id)&&state.progresses.get(t.id)?.ended&&t.audioPresent!==false);
}
async function previewCleanup(){
  const token=++state.cleanupPreviewToken;
  const el=$('cleanupEstimate');const book=state.selectedBook;
  if(!book){el.textContent='先選擇一本小說';$('cleanupRun').disabled=true;return;}
  const keep=Number($('cleanupKeep').value)||0;
  $('cleanupKeepLabel').textContent=String(keep);
  el.textContent='正在查詢 MP3 副本，請稍候…';$('cleanupRun').disabled=true;
  const entries=cleanupCandidates(book,keep);let count=0,bytes=0;
  for(let i=0;i<entries.length;i++){
    if(await hasAudioKey(entries[i].id)){count++;bytes+=Number(entries[i].bytes)||0;}
    if(token!==state.cleanupPreviewToken)return;
    if(i%60===0)await nextUIFrame();
  }
  if(token!==state.cleanupPreviewToken)return;
  el.textContent=`《${bookTitle(book)}》：可清理已聽完 MP3 ${count} 章，估計釋放 ${displayBytes(bytes)}。保護最後 ${keep} 章和目前正在播放章節。LRC／續聽時間／書籤保留。`;
  $('cleanupRun').disabled=count===0;
  return {count,bytes};
}
async function runCleanup(){
  if(state.cleanupRunning||state.importJob?.running)return;
  const book=state.selectedBook;const keep=Number($('cleanupKeep').value)||0;
  const candidates=cleanupCandidates(book,keep);const confirmed=await previewCleanup();
  if(!confirmed?.count)return;
  if(!confirm(`確定清理《${bookTitle(book)}》的 ${confirmed.count} 章已聽完 MP3 副本？\n估計釋放 ${displayBytes(confirmed.bytes)}。\n\n原始 iCloud MP3 不會刪除，但下次播放這些章節需重新匯入 MP3。`))return;
  state.cleanupRunning=true;for(const id of ['cleanupRun','cleanupPreview','cleanupClose'])$(id).disabled=true;
  $('cleanupProgress').hidden=false;let done=0,bytes=0,failed=0;
  try{
    for(const t of candidates){
      try{if(await hasAudioKey(t.id)){await removeAudioOnly(t);done++;bytes+=(Number(t.bytes)||0);}}
      catch(error){failed++;console.warn('清理失敗',t.name,error);}
      $('cleanupBar').value=candidates.length?Math.round((done+failed)/candidates.length*100):100;
      $('cleanupProgressTitle').textContent=`已處理 ${done+failed} / ${candidates.length} 章`;
      $('cleanupDetail').textContent=`已清理 ${done} 章 · 估計釋放 ${displayBytes(bytes)} · 失敗 ${failed}`;
      if((done+failed)%5===0)await nextUIFrame();
    }
    await refreshLibrary(book);
    toast(`已清理 ${done} 章 MP3；書籤、LRC 與播放記錄仍保留`);
  }finally{state.cleanupRunning=false;for(const id of ['cleanupPreview','cleanupClose'])$(id).disabled=false;await previewCleanup();}
}
function openReleaseNotes(force=false){
  if(force||localStorage.getItem(RELEASE_SEEN_KEY)!=='1'){
    openDialog('releaseDialog');localStorage.setItem(RELEASE_SEEN_KEY,'1');
  }
}

function setupEvents(){
  $('quickResume').addEventListener('click',quickResume);
  $('focusToggle').addEventListener('click',()=>setFocusMode(!state.focusMode));
  $('lineSpacing').addEventListener('input',e=>setLineSpacing(e.target.value));
  $('themeMotion').addEventListener('change',event=>setThemeMotion(event.target.checked));
  $('ptPlayCoreSpin')?.addEventListener('change',event=>setPlayCoreSpin(event.target.checked));
  $('fireflyIntensity')?.addEventListener('change',event=>setFireflyIntensity(event.target.value));
  $('fireflyTrails')?.addEventListener('change',event=>setFireflyTrails(event.target.checked));
  $('calibrationPicker').addEventListener('click',event=>{const choice=event.target.closest('button.calibration-choice');if(choice)setCalibrationStyle(choice.dataset.calibrationStyle);});
  $('keepAwake').addEventListener('change',e=>setKeepAwake(e.target.checked));
  $('sleepOpen').addEventListener('click',()=>{updateSleepUI();openDialog('sleepDialog');});
  $('lockScreenOpen').addEventListener('click',()=>ptAudioCenterOpen());
  $('lockScreenClose').addEventListener('click',()=>closeDialog('lockScreenDialog'));
  for(const input of document.querySelectorAll('input[name="lockScreenMode"]'))input.addEventListener('change',event=>setLockScreenMode(event.target.value));
  $('iosSingleButtonCompatibility')?.addEventListener('change',e=>setIOSSingleButtonCompatibility(e.target.checked));
  $('copyHeadphoneDiagnostic')?.addEventListener('click',async()=>{const value=headphoneActionLog.join('\n')||'無耳機媒體事件';try{await navigator.clipboard.writeText('PineTree 4.3.9.2 耳機事件診斷\n'+value);toast('耳機事件診斷已複製');}catch(_){toast('無法使用剪貼簿；請直接查看上方診斷文字');}});
  for(const input of document.querySelectorAll('input[name="lockScreenSpeed"]'))input.addEventListener('change',event=>setLockScreenSpeed(event.target.value));
  $('sleepClose').addEventListener('click',()=>closeDialog('sleepDialog'));
  for(const b of document.querySelectorAll('[data-sleep]'))b.addEventListener('click',()=>chooseSleepTimer(b.dataset.sleep));
  $('bookmarkAdd').addEventListener('click',addBookmark);
  $('bookmarkOpen').addEventListener('click',()=>{renderBookmarks();openDialog('bookmarksDialog');});
  $('bookmarkClose').addEventListener('click',()=>closeDialog('bookmarksDialog'));
  $('cleanupOpen').addEventListener('click',()=>{openDialog('cleanupDialog');previewCleanup();});
  $('cleanupKeep').addEventListener('input',()=>previewCleanup());
  $('cleanupPreview').addEventListener('click',previewCleanup);
  $('cleanupRun').addEventListener('click',runCleanup);
  $('cleanupClose').addEventListener('click',()=>closeDialog('cleanupDialog'));
  $('cleanupDialog').addEventListener('cancel',event=>{if(state.cleanupRunning)event.preventDefault();});
  $('releaseOpen').addEventListener('click',()=>openReleaseNotes(true));
  $('releaseClose').addEventListener('click',()=>closeDialog('releaseDialog'));
  $('releaseDismiss').addEventListener('click',()=>closeDialog('releaseDialog'));
  $('createBookForm').addEventListener('submit',createBook);
  $('bookSelect').addEventListener('change',e=>selectBook(e.target.value));
  $('chapterSearch').addEventListener('input',e=>{state.chapterQuery=e.target.value;drawChapterList();});
  $('episodeSelectMode').addEventListener('click',()=>setEpisodeSelectionMode(!state.episodeSelectionMode));
  $('episodeSelectVisible').addEventListener('click',selectVisibleEpisodes);
  $('episodeClearSelection').addEventListener('click',clearEpisodeSelection);
  $('episodeDeleteSelected').addEventListener('click',deleteSelectedEpisodes);
  $('jumpCurrentBtn').addEventListener('click',jumpToCurrent);
  for(const id of ['bookManagerOpen','bookManagerOpenSecondary'])$(id).addEventListener('click',()=>openDialog('bookManager'));
  $('bookManagerClose').addEventListener('click',()=>closeDialog('bookManager'));
  $('themeOpen').addEventListener('click',()=>openDialog('themeDialog'));
  $('cloudOpen').addEventListener('click',()=>{renderChapterSync();openDialog('syncDialog');});
  $('syncOpenSecondary').addEventListener('click',()=>{closeDialog('bookManager');renderChapterSync();openDialog('syncDialog');});
  $('syncClose').addEventListener('click',()=>closeDialog('syncDialog'));
  $('syncExport').addEventListener('click',exportICloudState);
  $('syncImport').addEventListener('click',()=>$('syncFile').click());
  $('syncFolderConnect').addEventListener('click',connectSyncFolder);
  $('syncWriteNow').addEventListener('click',verifyAndWriteSyncNow);
  $('syncLiveIndicator').addEventListener('click',()=>openDialog('syncDialog'));
  $('syncQuickFile').addEventListener('change',event=>onQuickSyncFileSelected(event.target.files?.[0]));
  $('syncFile').addEventListener('change',event=>importICloudState(event.target.files?.[0],{fromPickedFile:true}));
  $('chapterSyncBook').addEventListener('change',()=>renderChapterSync());
  $('chapterSyncPick').addEventListener('click',chooseChapterSyncFiles);
  $('chapterSyncFiles').addEventListener('change',event=>importChapterSyncFiles(event.target));
  $('chapterSyncFiles').addEventListener('cancel',()=>{pendingChapterFileSelection=null;});
  $('themeClose').addEventListener('click',()=>closeDialog('themeDialog'));
  for(const id of ['bookManager','themeDialog','syncDialog','sleepDialog','bookmarksDialog','cleanupDialog','releaseDialog','lockScreenDialog'])$(id).addEventListener('click',e=>{if(e.target===$(id))closeDialog(id);});
  $('mobileTabChapters').addEventListener('click',()=>{if(state.lyricsMax)setLyricsMax(false);setMobileTab('chapters',true);});
  $('mobileTabPlayer').addEventListener('click',()=>setMobileTab('player',true));
  $('importBtn').addEventListener('click',()=>{pendingChapterTap=null;setImportPickerHint(true);$('filePicker').click();navigator.storage?.persist?.().catch(()=>{});});
  $('folderBtn').addEventListener('click',()=>{pendingChapterTap=null;setImportPickerHint(true);$('folderPicker').click();navigator.storage?.persist?.().catch(()=>{});});
  $('filePicker').addEventListener('change',event=>{
    const files=Array.from(event.target.files||[]);
    if(!files.length){pendingChapterTap=null;setImportPickerHint(false);return;}
    importFiles(files);
  });
  $('folderPicker').addEventListener('change',event=>importFiles(event.target.files));
  for(const id of ['filePicker','folderPicker'])$(id).addEventListener('cancel',()=>{if(id==='filePicker')pendingChapterTap=null;setImportPickerHint(false);});
  $('cancelImport').addEventListener('click',cancelImport);
  $('closeImport').addEventListener('click',closeImportUI);
  $('downloadImportReport').addEventListener('click',downloadImportReport);
  $('coverBtn').addEventListener('click',()=>$('coverPicker').click());
  $('renameBookBtn').addEventListener('click',renameBook);
  $('lyricsCenterToggle').addEventListener('click',()=>setLyricsCentered(!state.lyricsCentered));
  $('toggleLyricsMax').addEventListener('click',()=>setLyricsMax(!state.lyricsMax));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&state.lyricsMax&&!document.querySelector('dialog[open]'))setLyricsMax(false);});
  $('importDialog').addEventListener('cancel',event=>{if(state.importJob?.running){event.preventDefault();cancelImport();}});
  $('coverPicker').addEventListener('change',event=>setCover(event.target.files?.[0]));
  $('deleteBookBtn').addEventListener('click',deleteBook);
  $('deleteBtn').addEventListener('click',deleteCurrent);
  $('forestDeleteShortcut').addEventListener('click',()=>{if(!$('deleteBtn').disabled)$('deleteBtn').click();});
  $('libraryJumpBtn').addEventListener('click',()=>{if(state.lyricsMax)setLyricsMax(false);setMobileTab('chapters',true);jumpToCurrent();});
  $('playBtn').addEventListener('click',()=>audio.paused?startPlayback():ptHPauseFromUI());
  $('prevBtn').addEventListener('click',()=>adjacentTrack(-1));$('nextBtn').addEventListener('click',()=>adjacentTrack(1));
  $('backBtn').addEventListener('click',()=>skipSeconds(-15));$('aheadBtn').addEventListener('click',()=>skipSeconds(15));
  $('seekBar').addEventListener('input',()=>{state.seeking=true;const value=Number($('seekBar').value);$('elapsed').textContent=formatTime((audio.duration||0)*value/1000);const pos=Math.max(0,Math.min(100,value/10))+'%';$('seekBar').style.setProperty('--seek-progress',pos);$('seekScene')?.style.setProperty('--seek-progress',pos);});
  $('seekBar').addEventListener('change',()=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=audio.duration*Number($('seekBar').value)/1000;state.seeking=false;updateProgressDisplay();updateLyrics();saveProgress();});
  $('speedRange').addEventListener('input',event=>{setSpeed(event.target.value);markSettingsChanged();});
  $('playModeBtn').addEventListener('click',cyclePlayMode);
  for(const preset of document.querySelectorAll('[data-speed-preset]'))preset.addEventListener('click',()=>{setSpeed(preset.dataset.speedPreset);markSettingsChanged();});
  $('bgColor').addEventListener('input',event=>{setBackground(event.target.value);markSettingsChanged();});
  $('panelColor').addEventListener('input',event=>{setPanelColor(event.target.value);markSettingsChanged();});
  $('accentColor').addEventListener('input',event=>{setAccentColor(event.target.value);markSettingsChanged();});
  $('linkPanels').addEventListener('change',event=>{setArtTheme('');setUITheme('');state.panelLinked=event.target.checked;setTheme(state.bgColor,state.panelLinked?autoPanel(state.bgColor):state.panelColor,state.accentColor,{linked:state.panelLinked});markSettingsChanged();});
  $('resetColor').addEventListener('click',()=>{setArtTheme('');setTheme(DEFAULT_BG,DEFAULT_PANEL,DEFAULT_ACCENT,{linked:true});
  setUITheme('forest-reading');markSettingsChanged();});
  $('restorePreviousTheme').addEventListener('click',()=>{restorePreviousTheme();markSettingsChanged();});
  for(const btn of document.querySelectorAll('.theme-preset'))btn.addEventListener('click',()=>{setTheme(btn.dataset.page,btn.dataset.panel,btn.dataset.accent,{linked:true});setArtTheme(btn.dataset.artTheme||'');setUITheme(btn.dataset.uiTheme||'');markSettingsChanged();});
  $('fontMinus').addEventListener('click',()=>changeFont(-2));$('fontPlus').addEventListener('click',()=>changeFont(2));
  $('offsetMinus').addEventListener('click',()=>changeDelay(-.5));$('offsetPlus').addEventListener('click',()=>changeDelay(.5));
  $('lyricsWindow').addEventListener('click',event=>{const line=event.target.closest('.lyric-line');if(!line||!state.current)return;const i=Number(line.dataset.index);audio.currentTime=Math.max(0,state.lines[i].time+state.delay);state.userScrollUntil=0;updateLyrics(true);saveProgress();});
  const stopFollow=()=>{
    if(!state.lyricsCentered)return;
    state.userScrollUntil=Date.now()+6000;
    clearTimeout(state.followResumeTimer);
    state.followResumeTimer=setTimeout(()=>{
      if(state.lyricsCentered&&Date.now()>=state.userScrollUntil)updateLyrics(true);
    },6100);
  };
  $('lyricsWindow').addEventListener('touchstart',stopFollow,{passive:true});
  $('lyricsWindow').addEventListener('wheel',stopFollow,{passive:true});
  audio.addEventListener('loadedmetadata',()=>{updateProgressDisplay();updateMediaPosition();updateMediaSession();});
  audio.addEventListener('seeked',()=>{updateMediaSession(true);updateMediaPosition(true);});
  audio.addEventListener('timeupdate',()=>{checkSleepTimer();updateProgressDisplay();updateLyrics();updateMediaSession();if(!audio.paused&&Date.now()-state.lastSave>2000){state.lastSave=Date.now();saveProgress();}updateMediaPosition();});
  audio.addEventListener('play',()=>{requestPlaybackAudioSession();setPlayButtonVisual(true);$('playStatus').textContent='正在播放';ptNextWarmChapter();updateMediaSession();try{if('mediaSession'in navigator)navigator.mediaSession.playbackState='playing';}catch(_){};});
  audio.addEventListener('pause',()=>{setPlayButtonVisual(false);$('playBtn').setAttribute('aria-label','播放');const skipSync=!!state.skipNextPauseAutoSync;state.skipNextPauseAutoSync=false;let commit=Promise.resolve();const skipProgress=!!state.skipNextPauseProgress;state.skipNextPauseProgress=false;if(state.current){$('playStatus').textContent=audio.ended?'本章已结束':'已暂停';if(!skipProgress)commit=saveProgress(audio.ended);}if(!skipSync&&!state.suppressProgressWrites)Promise.resolve(commit).then(queuePauseSyncExport).catch(e=>console.warn('暫停進度提交失敗',e));try{if('mediaSession'in navigator)navigator.mediaSession.playbackState='paused';}catch(_){};});
  audio.addEventListener('ratechange',updateMediaPosition);
  // Automatic advance is installed after all existing ended observers in start().
  audio.addEventListener('error',()=>{if(state.current&&audio.src){$('playStatus').textContent='音频无法播放';toast('MP3 无法播放，请确认音频格式有效');}});
  window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);
  document.addEventListener('visibilitychange',()=>{document.body.dataset.pageVisible=document.hidden?'false':'true';if(document.hidden){saveProgress();releaseWakeLock();}else{checkSleepTimer();requestPlaybackAudioSession();requestWakeLock();setupMediaSession();updateMediaSession();updateMediaPosition();refreshLockScreenControls();syncLyricsViewportPadding();updateLyrics(true);}});window.addEventListener('pagehide',()=>saveProgress());window.addEventListener('pageshow',()=>{requestPlaybackAudioSession();setupMediaSession();updateMediaPosition();});
  window.addEventListener('resize',()=>requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);if(window.innerWidth>850&&!document.body.classList.contains('lyrics-maximized'))scrollActiveChapter();}));
  if(typeof ResizeObserver!=='undefined'){
    let lastHeight=0;
    const lyricResizeObserver=new ResizeObserver(()=>{
      const height=$('lyricsWindow').clientHeight;
      if(height===lastHeight)return;
      lastHeight=height;
      requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
    });
    lyricResizeObserver.observe($('lyricsWindow'));
  }
}



// v4.0: a presentation-only alternative to the original library layout.
// No second audio element, no new IndexedDB stores, no copy of MP3 or LRC.
function setImmersiveMode(enabled,{persist=true}={}){
  if(enabled && state.lyricsMax)setLyricsMax(false);
  state.immersive=!!enabled;
  document.body.classList.toggle('immersive-active',state.immersive);
  $('immersiveMode').hidden=!state.immersive;
  $('immersiveEnter').setAttribute('aria-pressed',String(state.immersive));
  $('immersiveEnterSecondary').setAttribute('aria-pressed',String(state.immersive));
  if(persist)localStorage.setItem('pinetree-immersive-v4101',state.immersive?'1':'0');
  if(state.immersive){state.immersiveLastLyricKey='';updateImmersiveUI(true);}
  else requestAnimationFrame(()=>{syncLyricsViewportPadding();updateLyrics(true);});
}
function updateImmersiveInfo(){
  const book=state.current?.book||state.selectedBook;
  $('imBookTitle').textContent=book?bookTitle(book):'請先從書庫匯入或選擇小說';
  const emptyTitle=state.uiTheme==='capybara-onsen'?'在林間暖泉旁，開始聆聽':state.uiTheme==='christmas-season'?'選擇章節，在雪夜裡聽故事':'在月光與松林之間，聽見故事';
  $('imChapterTitle').textContent=state.current?chapterDisplayName(state.current.name):emptyTitle;
  const ready=!!state.current&&!!state.fileUrl&&!!audio.src;
  for(const id of ['imPlay','imPrev','imNext','imBack','imAhead','imSeek'])$(id).disabled=!ready;
}
/* Immersive subtitles: bounded context, viewport-based clipping and independent font size. */
const PT_IM_FONT_KEY='pinetree-immersive-font-v453';
let ptImFont=18,ptImLyricResize=null,ptImFontCustom=false;
function ptImDefaultFont(){
  if(state.uiTheme!=='royal-forest'||window.innerHeight<500)return 18;
  if(window.innerWidth<851)return 20;
  return Math.min(32,Math.max(26,Math.round(window.innerHeight/34)));
}
function ptImFontApply(){
  const root=$('immersiveMode'),label=$('ptImFontValue');
  if(root)root.style.setProperty('--pt-im-font-size',ptImFont+'px');
  if(label)label.textContent=ptImFont+'px';
  if($('ptImFontMinus'))$('ptImFontMinus').disabled=ptImFont<=14;
  if($('ptImFontPlus'))$('ptImFontPlus').disabled=ptImFont>=38;
  if(state.immersive)renderImmersiveLyrics(true);
}
function ptImFontChange(delta){
  ptImFontCustom=true;
  ptImFont=Math.max(14,Math.min(38,ptImFont+delta));
  try{localStorage.setItem(PT_IM_FONT_KEY,String(ptImFont));}catch(_){}
  ptImFontApply();
}
function ptImLyricsInstall(){
  const target=$('imLyrics'),fold=$('ptImQuickToggle');
  if(!target||!fold||$('ptImFontMinus'))return;
  try{const saved=Number(localStorage.getItem(PT_IM_FONT_KEY));if(saved>=14&&saved<=38){ptImFont=Math.round(saved);ptImFontCustom=true;}}catch(_){}
  if(!ptImFontCustom)ptImFont=ptImDefaultFont();
  const group=ptAudioCenterElement('div',{className:'pt-im-font-group'});
  group.setAttribute('role','group');group.setAttribute('aria-label','沉浸字幕字級');
  const minus=ptAudioCenterButton('ptImFontMinus','A−','im-glass'),plus=ptAudioCenterButton('ptImFontPlus','A+','im-glass');
  minus.setAttribute('aria-label','縮小沉浸字幕');plus.setAttribute('aria-label','放大沉浸字幕');
  const label=ptAudioCenterElement('output',{id:'ptImFontValue',text:ptImFont+'px'});
  group.append(minus,label,plus);fold.before(group);
  minus.addEventListener('click',()=>ptImFontChange(-2));plus.addEventListener('click',()=>ptImFontChange(2));
  ptImFontApply();
  // A resize may result from device rotation, footer folding or speed expansion.
  // Recenter only; no source, seek, playback or media-session change.
  if(typeof ResizeObserver!=='undefined'){
    ptImLyricResize=new ResizeObserver(()=>{
      if(!state.immersive)return;
      if(!ptImFontCustom&&ptImFont!==ptImDefaultFont()){
        ptImFont=ptImDefaultFont();
        ptImFontApply();
      }else ptImCenterLyric();
    });
    ptImLyricResize.observe(target);
  }
}
function ptImLyricRange(length,index){
  const n=Math.max(0,Math.min(length-1,index));
  const size=Math.min(41,length),from=Math.max(0,Math.min(n-20,length-size));
  return {from,to:from+size};
}
function ptImCenterLyric(){
  const target=$('imLyrics');if(!target||target.clientHeight<1)return;
  const active=target.querySelector('.im-lyric.active')||target.querySelector('.im-lyric');
  if(!active)return;
  const viewport=target.getBoundingClientRect(),line=active.getBoundingClientRect();
  // Center the highlighted line on the whole Royal screen. In a shallow
  // viewport keep wrapped text above the controls and out of the edge fade.
  let center=viewport.height/2;
  const stage=$('rfImStage');
  if(stage){
    const screen=stage.getBoundingClientRect();
    const limit=viewport.height-Math.min(32,viewport.height*.12)-line.height/2;
    center=Math.max(center,Math.min(limit,screen.top+screen.height/2-viewport.top));
  }
  const desired=target.scrollTop+line.top+line.height/2-viewport.top-center;
  const top=Math.max(0,Math.min(Math.max(0,target.scrollHeight-target.clientHeight),desired));
  if(Math.abs(target.scrollTop-top)>1)target.scrollTop=top;
}
function renderImmersiveLyrics(force=false){
  if(!state.immersive&&!force)return;
  const target=$('imLyrics');
  const lines=state.lines||[];
  const ix=lines.length?lyricIndex((Number(audio.currentTime)||0)-state.delay):-1;
  const key=(state.current?.id||'')+':'+ix+':'+lines.length;
  if(!force&&state.immersiveLastLyricKey===key)return;
  state.immersiveLastLyricKey=key;
  target.replaceChildren();
  if(!lines.length){const empty=document.createElement('p');empty.className='im-lyric-empty';empty.textContent=state.current?'此章沒有 LRC 時間軸字幕；音訊仍可正常播放。':'選擇章節後，同步字幕會在這裡顯示。';target.append(empty);return;}
  const n=ix>=0?ix:0;
  const {from,to}=ptImLyricRange(lines.length,n);
  for(let i=from;i<to;i++){
    const line=lines[i];
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='im-lyric'+(i===ix?' active':i<ix?' previous':' upcoming');
    btn.dataset.index=String(i);
    btn.dataset.ptDepth=String(Math.min(2,Math.abs(i-n)));
    btn.textContent=line.text;
    btn.title=formatTime(line.time)+' · 點擊跳轉';
    btn.setAttribute('aria-label',`${formatTime(line.time)} ${line.text}`);
    target.append(btn);
  }
  ptImCenterLyric();
}
function updateImmersiveUI(force=false){
  if(!state.immersive&&!force)return;
  updateImmersiveInfo();
  const duration=Number.isFinite(audio.duration)?audio.duration:0;
  const current=Number.isFinite(audio.currentTime)?audio.currentTime:0;
  $('imElapsed').textContent=formatTime(current);
  $('imDuration').textContent=formatTime(duration);
  const percent=duration>0?Math.max(0,Math.min(100,current/duration*100)):0;
  const slider=$('imSeek');
  if(slider.dataset.dragging!=='1')slider.value=String(Math.round(percent*10));
  if(slider.dataset.dragging!=='1'){slider.style.setProperty('--im-percent',percent.toFixed(3)+'%');$('imProgressScene').style.setProperty('--im-percent',percent.toFixed(3)+'%');}
  const playing=!audio.paused&&!audio.ended;
  $('imPlay').dataset.playing=String(playing);
  $('imPlay').setAttribute('aria-label',playing?'暫停':'播放');
  $('imSpeed').value=String(state.speed);
  updateChristmasSpeedFill($('imSpeed'));
  $('imSpeedLabel').textContent=state.speed.toFixed(2)+'×';
  for(const b of document.querySelectorAll('[data-im-speed]')){
    b.setAttribute('aria-pressed',String(Math.abs(Number(b.dataset.imSpeed)-state.speed)<.026));
  }
  $('imProgressCaption').textContent=playing?'✦ 正在聆聽 · 進度自動儲存':audio.ended?'✧ 本章已聽完':'✧ 暫停中 · 可接著聽';
  renderImmersiveLyrics(force);
}
function setupImmersiveEvents(){
  $('immersiveEnter').addEventListener('click',()=>setImmersiveMode(true));
  $('mobileImmersiveEnter').addEventListener('click',()=>setImmersiveMode(true));
  $('immersiveEnterSecondary').addEventListener('click',()=>setImmersiveMode(true));
  $('imExit').addEventListener('click',()=>setImmersiveMode(false));
  $('imChapters').addEventListener('click',()=>{setImmersiveMode(false);setMobileTab('chapters',true);requestAnimationFrame(jumpToCurrent);});
  $('imText').addEventListener('click',()=>{setImmersiveMode(false);setMobileTab('player',true);});
  $('imTheme').addEventListener('click',()=>openDialog('themeDialog'));
  $('imCloud').addEventListener('click',()=>openDialog('syncDialog'));
  $('imSleep').addEventListener('click',()=>openDialog('sleepDialog'));
  $('imBookmark').addEventListener('click',addBookmark);
  $('imBookmarkList').addEventListener('click',()=>openDialog('bookmarksDialog'));
  $('imPlay').addEventListener('click',()=>audio.paused?startPlayback():ptHPauseFromUI());
  $('imPrev').addEventListener('click',()=>adjacentTrack(-1));
  $('imNext').addEventListener('click',()=>adjacentTrack(1));
  $('imBack').addEventListener('click',()=>skipSeconds(-15));
  $('imAhead').addEventListener('click',()=>skipSeconds(15));
  $('imSeek').addEventListener('input',event=>{event.target.dataset.dragging='1';const d=audio.duration||0;$('imElapsed').textContent=formatTime(d*Number(event.target.value)/1000);event.target.style.setProperty('--im-percent',(Number(event.target.value)/10)+'%');$('imProgressScene').style.setProperty('--im-percent',(Number(event.target.value)/10)+'%');});
  const commitSeek=event=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=audio.duration*Number(event.target.value)/1000;event.target.dataset.dragging='0';updateLyrics(true);updateImmersiveUI(true);saveProgress();};
  $('imSeek').addEventListener('change',commitSeek);
  $('imSpeed').addEventListener('input',event=>{setSpeed(event.target.value);markSettingsChanged();updateImmersiveUI();});
  $('imPlayMode').addEventListener('click',cyclePlayMode);
  for(const button of document.querySelectorAll('[data-im-speed]'))button.addEventListener('click',()=>{setSpeed(button.dataset.imSpeed);markSettingsChanged();updateImmersiveUI(true);});
  $('imLyrics').addEventListener('click',event=>{const btn=event.target.closest('[data-index]');if(!btn||!state.current)return;const line=state.lines[Number(btn.dataset.index)];if(!line)return;audio.currentTime=Math.max(0,line.time+state.delay);updateLyrics(true);updateImmersiveUI(true);saveProgress();});
  audio.addEventListener('timeupdate',()=>updateImmersiveUI());
  for(const evt of ['play','pause','loadedmetadata','ratechange','ended','seeked'])audio.addEventListener(evt,()=>updateImmersiveUI(true));
  const titleObserver=new MutationObserver(()=>{if(state.immersive){state.immersiveLastLyricKey='';updateImmersiveUI(true);}});
  titleObserver.observe($('currentTitle'),{childList:true,characterData:true,subtree:true});
  titleObserver.observe($('currentBook'),{childList:true,characterData:true,subtree:true});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&state.immersive&&!document.querySelector('dialog[open]'))setImmersiveMode(false);});
}

async function registerSW(){ /* resource bootstrap owns service worker registration */ }
window.PineTreeBeforeResourceReload=async function(manual){
 if(state.importJob?.running||state.episodeDeleteRunning||state.suppressProgressWrites)return false;
 if(!audio.paused){if(!manual||!confirm('刷新資源需要暫停播放。儲存目前進度後重新載入？'))return false;audio.pause();}
 await saveProgress();return true;
};
async function start(){
  syncRestoreTask=restoreSyncFolder().catch(error=>console.warn("恢復同步資料夾授權失敗",error));
  const oneButton=$('iosSingleButtonCompatibility');if(oneButton)oneButton.checked=state.iosSingleButtonCompatibility;
  ptAudioCenterInstall();setupEvents();setupImmersiveEvents();ptRInstall();ptHInstall();ptAudioCenterRefresh();ptPrivateCampfireInstall();ptInstall();try{ptUiInstall();}catch(error){console.warn('PineTree UI layout enhancement unavailable',error);}try{ptSmartInstall();}catch(error){console.warn('智慧匯入介面初始化失敗',error);}try{ptSearchInstall();}catch(error){console.warn('字幕搜尋初始化失敗',error);}try{ptStoryInstall();}catch(error){console.warn('Living Story 初始化失敗',error);}try{ptWorldInstall();}catch(error){console.warn('Living World 初始化失敗',error);}audio.addEventListener('ended',handleTrackEnded);requestPlaybackAudioSession();setupMediaSession();updateNetwork();installThemeParticles();setThemeMotion(state.themeMotion,{persist:false});setPlayCoreSpin(state.playCoreSpin,{persist:false});setFireflyIntensity(state.fireflyIntensity,{persist:false});setCalibrationStyle(state.calibrationStyle,{persist:false});setFireflyTrails(state.fireflyTrails,{persist:false});setPlayButtonVisual(false);
  setMobileTab(localStorage.getItem('lyra-mobile-tab')==='chapters'?'chapters':'player');
  setImmersiveMode(state.immersive,{persist:false});
  setLineSpacing(state.lineSpacing,false);setKeepAwake(state.keepAwake,false);setFocusMode(state.focusMode,false);setLyricsCentered(state.lyricsCentered,false);updateSleepUI();
  setSpeed(state.speed);
  setPlayMode(state.playMode,{persist:false});
  setLockScreenMode(state.lockScreenMode,{persist:false});
  migrateForestThemeOnce();
  const legacyBg=localStorage.getItem('lyra-bg-color');
  const savedPanel=localStorage.getItem('lyra-panel-color');
  const panel=savedPanel||((legacyBg&&legacyBg.toLowerCase()!==DEFAULT_BG.toLowerCase())?autoPanel(state.bgColor):DEFAULT_PANEL);
  setTheme(state.bgColor,panel,state.accentColor,{linked:state.panelLinked});
  setArtTheme(state.artTheme,false);
  setUITheme(state.uiTheme,false);
  updateRestoreOption();
  setLyricsMax(state.lyricsMax,false);
  document.documentElement.style.setProperty('--font-size',`${state.fontSize}px`);
  renderOffsetLabel();
  registerSW();
  try{
    state.db=await openDatabase();await migrateLegacyBooks();await refreshLibrary();
    await restoreChapterIndex();
    await syncRestoreTask;await activateLinkedSyncAfterStartup();
    if(localStorage.getItem(RELEASE_SEEN_KEY)!=='1'){if(state.uiTheme==='royal-forest')toast('四時幻境 · 沉浸字幕與底部進度條',2000);localStorage.setItem(RELEASE_SEEN_KEY,'1');}
    const interrupted=localStorage.getItem(IMPORT_CHECKPOINT_KEY);
    if(interrupted){try{const p=JSON.parse(interrupted);toast(`上次匯入可能中斷（${p.done||0}/${p.total||'?'} 組）；重新選相同文件可接續並略過已有章節`,8000);}catch{}localStorage.removeItem(IMPORT_CHECKPOINT_KEY);}
    if(pendingSyncedResumeId()){
      const message=await prepareSyncedResume();
      if(message)$('syncStatus').textContent=message;
      if(message||state.current)return;
    }
    const last=state.tracks.find(x=>x.id===localStorage.getItem('lyra-last-id'));
    if(last){state.selectedBook=last.book;localStorage.setItem('lyra-selected-book',last.book);drawBookGrid();drawChapterList();updateBookControls();await loadTrack(last,{autoplay:false});}
    else if(state.selectedBook){const candidates=sortedBookTracks(state.selectedBook);const savedId=localStorage.getItem('lyra-last-book-track:'+state.selectedBook);const previous=candidates.find(t=>t.id===savedId);if(previous)await loadTrack(previous,{autoplay:false});}
  }catch(error){console.error('数据库无法初始化',error);toast('无法打开离线书库，请允许网站储存数据并退出隐私浏览',6500);}
}


/* Living Forest: independent local statistics and effects. */
let ptDays={},ptLast=null,ptVolume=null,ptTimer=null,ptSaved=0,ptDirty=false,ptCelebrate=0;
const ptKey='pinetree-listening-v1';
function ptDay(d=new Date()){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function ptDelta(a,b){if(!a||!b||a.id!==b.id)return 0;const s=(b.wall-a.wall)/1000,m=b.media-a.media;return s>0&&s<=30&&m>0&&Number.isFinite(m)?Math.min(s,m/Math.max(.1,b.rate||1)):0;}
function ptFadeValue(v,ms){return Math.max(0,Math.min(1,v*Math.max(0,Math.min(1,ms/60000))));}
function ptRestore(){if(ptVolume!==null){try{audio.volume=ptVolume;}catch(_){}ptVolume=null;}}
function ptFade(){if(!$('ptFade')?.checked||!state.sleepDeadline||audio.paused){ptRestore();return;}const ms=state.sleepDeadline-Date.now();if(ms>60000)return;if(ptVolume===null)ptVolume=audio.volume;try{audio.volume=ptFadeValue(ptVolume,ms);}catch(_){}}
function ptBucket(){let k=ptDay();return ptDays[k]||(ptDays[k]={seconds:0,chapters:0});}
function ptFlush(){if(!ptDirty)return;try{for(const k of Object.keys(ptDays).sort().slice(0,Math.max(0,Object.keys(ptDays).length-400)))delete ptDays[k];localStorage.setItem(ptKey,JSON.stringify(ptDays));ptDirty=false;ptSaved=Date.now();}catch(_){}}
function ptCollect(){if(!state.current||audio.paused||audio.seeking||audio.ended){ptLast=null;return;}const n={id:state.current.id,wall:Date.now(),media:audio.currentTime,rate:audio.playbackRate},s=ptDelta(ptLast,n);ptLast=n;if(s>0){ptBucket().seconds+=s;ptDirty=true;}if(Date.now()-ptSaved>15000){ptFlush();if($('bookManager').open)ptDraw();}}
function ptDraw(){const t=ptDays[ptDay()]||{seconds:0,chapters:0};$('ptToday').textContent=Math.floor(t.seconds/60)+' 分鐘';$('ptChapters').textContent=t.chapters;let n=0,d=new Date();if(!t.seconds)d.setDate(d.getDate()-1);while(n<400&&ptDays[ptDay(d)]?.seconds>0){n++;d.setDate(d.getDate()-1);}$('ptStreak').textContent=n+' 天';const days=[];for(let i=6;i>=0;i--){const x=new Date();x.setDate(x.getDate()-i);days.push({label:(x.getMonth()+1)+'/'+x.getDate(),s:ptDays[ptDay(x)]?.seconds||0});}const max=Math.max(60,...days.map(x=>x.s));$('ptWeek').replaceChildren();for(const x of days){const el=document.createElement('div'),bar=document.createElement('i'),label=document.createElement('small');bar.style.height=Math.max(2,x.s/max*48)+'px';label.textContent=x.label;el.title=x.label+' · '+Math.floor(x.s/60)+' 分鐘';el.append(bar,label);$('ptWeek').append(el);}}
function ptBehavior(){clearTimeout(ptTimer);ptTimer=null;const b=document.body;if(document.hidden||b.dataset.ptEco==='on'||!state.themeMotion||state.uiTheme!=='forest-reading'){b.dataset.ptSquirrel='rest';return;}if(Date.now()<ptCelebrate){b.dataset.ptSquirrel='hop';ptTimer=setTimeout(ptBehavior,1200);return;}if(audio.paused){b.dataset.ptSquirrel='rest';return;}b.dataset.ptSquirrel=['run','run','hop','sniff'][Math.floor(Math.random()*4)];ptTimer=setTimeout(ptBehavior,2500+Math.random()*3500);}
function ptInstall(){
try{const raw=JSON.parse(localStorage.getItem(ptKey)||'{}');for(const [k,v]of Object.entries(raw))if(/^\d{4}-\d{2}-\d{2}$/.test(k)&&Number.isFinite(v?.seconds)&&v.seconds>=0&&Number.isFinite(v?.chapters)&&v.chapters>=0)ptDays[k]=v;}catch(_){}
for(const [id,key,def]of [['ptEco','eco',false],['ptDepth','depth',true],['ptFade','fade',true]]){const el=$(id);el.checked=(localStorage.getItem('pinetree-living-'+key)??(def?'1':'0'))==='1';const apply=()=>{try{localStorage.setItem('pinetree-living-'+key,el.checked?'1':'0');}catch(_){}if(key==='eco'){document.body.dataset.ptEco=el.checked?'on':'off';installForestFireflies();ptBehavior();}if(key==='depth'){document.body.dataset.ptDepth=el.checked?'on':'off';updateLyrics(true);}if(key==='fade'&&!el.checked)ptRestore();};el.addEventListener('change',apply);apply();}
for(const e of document.querySelectorAll('[data-pt-rewind]'))e.addEventListener('click',()=>{if(!state.current||!Number.isFinite(audio.duration)){toast('請先選擇章節');return;}skipSeconds(-Number(e.dataset.ptRewind));closeDialog('sleepDialog');toast('已回溯至 '+formatTime(audio.currentTime));});
for(const id of ['bookManagerOpen','bookManagerOpenSecondary'])$(id)?.addEventListener('click',ptDraw);ptDraw();
audio.addEventListener('timeupdate',ptCollect);
for(const e of ['seeking','seeked','ratechange','waiting','emptied','loadedmetadata','pause'])audio.addEventListener(e,()=>{ptLast=null;});
audio.addEventListener('pause',()=>{ptFlush();ptRestore();ptBehavior();});audio.addEventListener('play',()=>{ptLast=null;ptBehavior();ptFade();});audio.addEventListener('ended',()=>{if(state.current){ptBucket().chapters++;ptDirty=true;ptFlush();}ptCelebrate=Date.now()+1200;ptBehavior();});
document.addEventListener('visibilitychange',()=>{ptFlush();ptBehavior();});window.addEventListener('pagehide',()=>{ptFlush();clearTimeout(ptTimer);});window.addEventListener('pageshow',ptBehavior);
new MutationObserver(ptBehavior).observe(document.body,{attributes:true,attributeFilter:['data-ui-theme','data-theme-motion']});
}


/* Lock Screen Recovery: isolated modes, bounded diagnostic ring and optional
 * silent Web Audio experiment. Never replace the primary MP3 or its metadata. */
const PT_R_MODE='pinetree-recovery-mode-v1',PT_R_LOG='pinetree-recovery-log-v1';
let ptRMode='standard',ptRHistory=[],ptRPausedAt=0,ptRLast=0,ptRPending=false,ptREpoch=0,ptRCtx=null,ptRTimer=null,ptRBlocked=false;
function ptRDecision({loaded,paused,ended,compatible,pending,since,expired}){
  if(!loaded)return 'empty';
  if(expired)return 'expired';
  if(pending||(!paused&&!ended&&since<700))return 'duplicate';
  if(paused||ended)return 'play';
  return compatible?'pause':'play';
}
function ptRCanKeep({mode,ios,paused,ended,loaded,sleep,blocked}){
  return mode==='experimental'&&ios&&paused&&!ended&&loaded&&!sleep&&!blocked;
}
function ptRStatus(s){const el=$('ptRecoveryStatus');if(el)el.textContent=s;}
function ptRLog(event){
  try{
    const as=navigator.audioSession,ms=navigator.mediaSession;
    const age=ptRPausedAt?Math.max(0,Math.round((Date.now()-ptRPausedAt)/1000)):0;
    const line=new Date().toISOString()+' '+String(event).slice(0,160)+' | '+ptRMode+' | '+(document.hidden?'背景':'前景')+' | '+(audio.paused?'暫停':'播放')+' '+age+'s | ready='+audio.readyState+' net='+audio.networkState+' | AS='+(as?.type||'-')+'/'+(as?.state||'-')+' MS='+(ms?.playbackState||'-')+' keep='+(ptRCtx?.state||'off');
    ptRHistory.push(line);ptRHistory=ptRHistory.slice(-80);
    try{localStorage.setItem(PT_R_LOG,JSON.stringify(ptRHistory));}catch(_){}
    const el=$('ptRecoveryDiagnostic');if(el)el.textContent=ptRHistory.join('\n');
  }catch(_){}
}
function ptRInvalidate(reason){ptRPending=false;ptREpoch++;ptRLog(reason);}
function ptRStop(reason,block=false){
  if(block)ptRBlocked=true;
  if(ptRTimer!==null){clearTimeout(ptRTimer);ptRTimer=null;}
  const ctx=ptRCtx;ptRCtx=null;
  if(ctx){try{Promise.resolve(ctx.close()).catch(()=>{});}catch(_){}ptRLog('保活停止：'+reason);}
  if(ptRMode==='experimental')ptRStatus('實驗模式 · 保活未運行');
}
function ptRKeep(){
  if(ptRCtx||!ptRCanKeep({mode:ptRMode,ios:isIOSHeadphoneEnvironment(),paused:audio.paused,ended:audio.ended,loaded:!!(state.current&&state.fileUrl&&audio.src===state.fileUrl&&audio.readyState>=1),sleep:!!(state.sleepDeadline||state.sleepEndChapter),blocked:ptRBlocked}))return;
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  if(!AudioCtx){ptRStatus('此瀏覽器不支援 Web Audio');return;}
  try{
    const ctx=new AudioCtx();ptRCtx=ctx;
    const osc=ctx.createOscillator(),gain=ctx.createGain();gain.gain.value=0;osc.connect(gain);gain.connect(ctx.destination);
    osc.onended=()=>{if(ptRCtx===ctx)ptRStop('音訊時間上限',true);};
    osc.start();osc.stop(ctx.currentTime+600);
    ptRTimer=setTimeout(()=>{if(ptRCtx===ctx)ptRStop('10 分鐘上限',true);},600000);
    ptRStatus('嘗試啟動無聲保活…');ptRLog('保活啟動請求');
    Promise.resolve(ctx.resume()).then(()=>{if(ptRCtx!==ctx)return;ptRStatus('保活狀態：'+ctx.state+'（不保證 iOS 保持喚醒）');ptRLog('保活 '+ctx.state);}).catch(e=>{if(ptRCtx===ctx){ptRLog('保活被拒：'+(e?.name||'Error'));ptRStop('啟動失敗',true);}});
  }catch(e){ptRLog('保活失敗：'+(e?.name||'Error'));ptRStop('啟動失敗',true);}
}
function ptRPlay(){
  const now=Date.now();
  if(ptRPending&&now-ptRLast>4000)ptRInvalidate('上一個 Play 未完成');
  const decision=ptRDecision({loaded:!!(state.current&&audio.src),paused:audio.paused,ended:audio.ended,compatible:isIOSHeadphoneEnvironment()&&state.iosSingleButtonCompatibility,pending:ptRPending,since:now-ptRLast,expired:!!(state.sleepDeadline&&now>=state.sleepDeadline)});
  if(decision==='empty'||decision==='duplicate'){ptRLog('Play '+decision);return;}
  if(decision==='expired'){ptRLog('Play 已到睡眠截止');checkSleepTimer();return;}
  if(decision==='pause'){ptRInvalidate('智慧單鍵 Play → Pause');logMediaAction('智慧單鍵 Play → Pause');audio.pause();return;}
  ptRStop('收到 Play',true);ptRLast=now;ptRPending=true;const epoch=++ptREpoch,source=audio.src;
  logMediaAction('智慧收到 Play → 播放');requestPlaybackAudioSession();
  const finish=(err)=>{if(epoch!==ptREpoch||source!==audio.src)return;ptRPending=false;
    if(err){state.mediaResumeError=String(err?.name||'Error');logMediaAction('智慧 Play 失敗：'+state.mediaResumeError);ptRStatus('恢復失敗：'+state.mediaResumeError);if($('playStatus'))$('playStatus').textContent='鎖屏續播受 iOS 限制 · 請解鎖回到 App';}
    else{state.mediaResumeError='';logMediaAction(audio.paused?'智慧 Play 完成但仍暫停':'智慧 Play 成功');ptRStatus(audio.paused?'音訊仍暫停':'恢復播放成功');}
  };
  // The original audio.play() must run synchronously within the real media action.
  try{Promise.resolve(audio.play()).then(()=>finish(null),finish);}catch(e){finish(e);}
}
function ptRInstall(){
  try{ptRMode=localStorage.getItem(PT_R_MODE)==='smart'?'smart':'standard';const raw=JSON.parse(localStorage.getItem(PT_R_LOG)||'[]');if(Array.isArray(raw))ptRHistory=raw.filter(x=>typeof x==='string').slice(-80);}catch(_){}
  for(const input of document.querySelectorAll('input[name="ptRecoveryMode"]')){
    input.checked=input.value===ptRMode;input.addEventListener('change',()=>{if(!input.checked)return;ptHHardStop('切換模式');ptRInvalidate('切換模式');ptRStop('切換模式',true);ptRMode=input.value;ptRBlocked=false;try{localStorage.setItem(PT_R_MODE,ptRMode==='standard'?'standard':'smart');}catch(_){}ptRStatus(ptRMode==='standard'?'標準模式':ptRMode==='smart'?'智慧恢復已啟用':ptRMode==='silent'?'Silent Hold 已選擇 · 本次使用':'實驗模式 · 本次使用');ptRLog('設定模式');if(ptRMode==='experimental')ptRKeep();});
  }
  ptRStatus(ptRMode==='smart'?'智慧恢復已啟用':'標準模式');
  $('ptRecoveryCopy')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText('PineTree 4.8.1 Fairy World · H7 audio\n'+ptRHistory.join('\n'));toast('診斷已複製');}catch(_){toast('無法使用剪貼簿，請手動選取紀錄');}});
  $('ptRecoveryClear')?.addEventListener('click',()=>{ptRHistory=[];try{localStorage.removeItem(PT_R_LOG);}catch(_){}if($('ptRecoveryDiagnostic'))$('ptRecoveryDiagnostic').textContent='';});
  audio.addEventListener('pause',()=>{if(!audio.paused)return;ptRPausedAt=Date.now();ptRInvalidate('audio pause');ptRKeep();});
  audio.addEventListener('play',()=>{ptRBlocked=false;ptRStop('audio play');ptRLog('audio play');});
  audio.addEventListener('playing',()=>{ptRLog('audio playing');ptRPausedAt=0;});
  for(const e of ['waiting','stalled','error','loadedmetadata','canplay'])audio.addEventListener(e,()=>ptRLog('audio '+e+(e==='error'?' code='+(audio.error?.code||0):'')));
  for(const e of ['ended','emptied','loadstart'])audio.addEventListener(e,()=>{ptRInvalidate('audio '+e);ptRStop('audio '+e,true);});
  document.addEventListener('visibilitychange',()=>{ptRLog('visibility '+document.visibilityState);if(document.hidden)ptRKeep();});
  window.addEventListener('pagehide',()=>{ptRInvalidate('pagehide');ptRStop('pagehide',true);});
  window.addEventListener('pageshow',()=>ptRLog('pageshow'));
  try{navigator.audioSession?.addEventListener('statechange',()=>ptRLog('AudioSession statechange'));}catch(_){}
  ptRLog('啟動診斷');
}


/* v4.6 reading-search candidate: current chapter only; no playback engine changes. */
function ptSearchNormalize(text){return String(text??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();}
function ptSearchMatches(lines,query){const q=ptSearchNormalize(query);if(!q)return [];const found=[];for(let i=0;i<lines.length;i++)if(ptSearchNormalize(lines[i]?.text).includes(q))found.push(i);return found;}
function ptSearchInstall(){
  if($('ptReadingSearch'))return;
  const make=(tag,cls='',value='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=value;return el;};
  const button=(label,cls='btn btn-quiet')=>{const b=make('button',cls,label);b.type='button';return b;};
  const style=make('style');style.textContent='.pt-reading-search .dialog-inner{display:flex;flex-direction:column;gap:10px;min-width:0}.pt-reading-search input{width:100%;min-height:44px;box-sizing:border-box}.pt-reading-search-results{display:grid;gap:6px;max-height:44vh;max-height:44dvh;overflow:auto;overscroll-behavior:contain}.pt-reading-search-result{display:block;width:100%;min-height:44px;text-align:left;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--border);border-radius:12px;padding:9px 12px;background:var(--panel-alt);color:var(--text);font:inherit;cursor:pointer}.pt-reading-search-result small{display:block;color:var(--accent);margin-bottom:4px;font-variant-numeric:tabular-nums}.pt-reading-search-pages{display:flex;align-items:center;justify-content:space-between;gap:8px}.pt-reading-search-result:focus-visible{outline:2px solid var(--accent)}.pt-reading-search [hidden]{display:none!important}';
  document.head.append(style);
  const panel=make('dialog','drawer-dialog pt-reading-search');panel.id='ptReadingSearch';panel.setAttribute('aria-label','本章字幕搜尋');
  const inner=make('div','dialog-inner'),head=make('div','dialog-head'),title=make('h2','','⌕ 本章字幕搜尋'),close=button('×','close-action');close.setAttribute('aria-label','關閉搜尋');head.append(title,close);
  const desc=make('p','dialog-note','輸入原文關鍵字，點選結果跳至該句；保留原本播放或暫停狀態。只搜尋目前章節，不上傳文字。');
  const input=make('input','field');input.type='search';input.placeholder='搜尋人物、對話或地點';input.setAttribute('aria-label','字幕關鍵字');input.autocomplete='off';input.maxLength=200;
  const status=make('p','dialog-note');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const results=make('div','pt-reading-search-results');results.setAttribute('aria-label','搜尋結果');
  const pages=make('div','pt-reading-search-pages'),prev=button('上一頁'),next=button('下一頁'),count=make('span','dialog-note');pages.append(prev,count,next);inner.append(head,desc,input,status,results,pages);panel.append(inner);document.body.append(panel);
  let snap=null,indices=[],page=0,composing=false;const perPage=40;
  function valid(){return !!snap&&state.current?.id===snap.id&&state.lines===snap.lines;}
  function render(){
    results.replaceChildren();pages.hidden=true;
    if(!valid()){status.textContent='章節已變更，請關閉後重新搜尋。';return;}
    if(!snap.lines.length){status.textContent='本章沒有 LRC 時間軸字幕。';return;}
    if(!ptSearchNormalize(input.value)){status.textContent='本章共 '+snap.lines.length+' 行字幕。';return;}
    status.textContent=indices.length?'找到 '+indices.length+' 句；點選即可跳轉。':'沒有符合的句子，試試其他關鍵字。';
    if(!indices.length)return;
    const total=Math.ceil(indices.length/perPage);page=Math.max(0,Math.min(total-1,page));pages.hidden=total<=1;prev.disabled=page===0;next.disabled=page===total-1;count.textContent=(page+1)+' / '+total;
    const frag=document.createDocumentFragment();
    for(const i of indices.slice(page*perPage,(page+1)*perPage)){
      const line=snap.lines[i],b=button('','pt-reading-search-result'),t=make('small','',formatTime(line.time)),body=make('span','',line.text);b.append(t,body);
      b.addEventListener('click',()=>{
        if(!valid()){render();return;}
        if(ptHSnapshot){status.textContent='請先退出暫停保活，再跳轉。';return;}if(!state.current||audio.readyState<1||!Number.isFinite(audio.duration)||audio.duration<=0){status.textContent='音訊尚未就緒，請稍後再試。';return;}
        const target=$('lyricsWindow').querySelector('.lyric-line[data-index="'+i+'"]');
        if(!target){status.textContent='字幕已更新，請重新搜尋。';return;}
        closeDialog(panel.id);target.click();if(state.immersive)updateImmersiveUI(true);
      });frag.append(b);
    }
    results.append(frag);results.scrollTop=0;
  }
  function search(){page=0;indices=valid()?ptSearchMatches(snap.lines,input.value):[];render();}
  function open(){if(!state.current){toast('請先選擇章節');return;}snap={id:state.current.id,lines:state.lines||[]};input.value='';composing=false;search();openDialog(panel.id);}
  input.addEventListener('compositionstart',()=>{composing=true;});input.addEventListener('compositionend',()=>{composing=false;search();});input.addEventListener('input',()=>{if(!composing)search();});
  prev.addEventListener('click',()=>{page--;render();});next.addEventListener('click',()=>{page++;render();});close.addEventListener('click',()=>closeDialog(panel.id));panel.addEventListener('click',e=>{if(e.target===panel)closeDialog(panel.id);});panel.addEventListener('close',()=>{snap=null;indices=[];results.replaceChildren();});
  const normal=document.querySelector('.app-shell .lyrics-tools'),fold=$('ptImQuickToggle'),footer=$('immersiveMode')?.querySelector('.im-footer');
  if(normal){const b=button('⌕ 搜尋字幕','tiny-action');b.id='ptReadingSearchNormal';b.addEventListener('click',open);normal.append(b);}
  if(footer){const b=button('⌕ 搜尋','im-glass');b.id='ptReadingSearchImmersive';b.addEventListener('click',open);if(fold)fold.before(b);else footer.append(b);}
}


/* Living Story preview: local-only discovery, progress and optional visuals. */
function ptStoryMetrics(tracks,progresses){
 let completed=0,started=0,latest=null,latestAt=0;for(const t of tracks){const p=progresses.get(t.id);if(p?.ended===true)completed++;else if(Number(p?.position)>0)started++;const stamp=Number(p?.updatedAt)||0;if(stamp>latestAt){latestAt=stamp;latest=t;}}
 return {total:tracks.length,completed,started,remaining:tracks.length-completed,percent:tracks.length?Math.round(completed/tracks.length*100):0,latest,latestAt};
}
function ptStoryMilestone(n){return n>=1000?'星河古樹':n>=300?'月影湖畔':n>=100?'螢火秘境':n>=25?'松林深處':n>=5?'晨露小徑':'初入森林';}
function ptStoryScene(hour){return hour<5||hour>=21?'night':hour<8?'dawn':hour<17?'day':'dusk';}
function ptStorySeekTime(time,delay,duration){return Number.isFinite(time)&&Number.isFinite(delay)&&Number.isFinite(duration)&&duration>0?Math.max(0,Math.min(time+delay,Math.max(0,duration-.25))):null;}
function ptStoryInstall(){
 if($('ptStoryDashboard'))return;
 const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=value;return n;};
 const btn=(value,cls='btn btn-quiet')=>{const b=el('button',cls,value);b.type='button';return b;};
 const makePanel=(id,title)=>{const d=el('dialog','drawer-dialog pt-story-panel');d.id=id;d.setAttribute('aria-label',title);const inner=el('div','dialog-inner'),head=el('div','dialog-head'),close=btn('×','close-action');close.setAttribute('aria-label','關閉');head.append(el('h2','',title),close);inner.append(head);d.append(inner);document.body.append(d);close.addEventListener('click',()=>closeDialog(id));d.addEventListener('click',e=>{if(e.target===d)closeDialog(id);});return {d,inner};};
 const style=el('style');style.textContent=`
 .pt-story-panel .dialog-inner{display:flex;flex-direction:column;gap:12px;min-width:0}
 .pt-story-panel .field{width:100%;min-height:44px;box-sizing:border-box}
 .pt-story-list{display:grid;gap:8px;max-height:45vh;max-height:45dvh;overflow:auto;overscroll-behavior:contain}
 .pt-story-card{display:grid;gap:7px;border:1px solid var(--border);border-radius:14px;padding:12px;background:var(--panel-alt);color:var(--text);overflow-wrap:anywhere}
 .pt-story-card progress{width:100%;height:10px;accent-color:var(--accent)}
 .pt-story-result{width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;min-height:44px}
 .pt-story-result small{display:block;color:var(--accent);margin-bottom:5px}
 .pt-story-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 .pt-story-panel [hidden]{display:none!important}
 .pt-story-atmosphere{position:absolute;inset:0;overflow:hidden;pointer-events:none;display:none;isolation:isolate;border-radius:inherit}
 body[data-pt-story-motion="on"][data-ui-theme="forest-reading"]:not([data-pt-eco="on"]):not(.pt-story-background) .pt-story-atmosphere{display:block}
 .pt-story-atmosphere:before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 15% 18%,rgba(150,210,160,.13),transparent 55%);animation:ptStoryBreathe 14s ease-in-out infinite alternate}
 body[data-pt-story-scene="dawn"] .pt-story-atmosphere:before{background:radial-gradient(ellipse at 75% 10%,rgba(255,187,110,.24),transparent 55%)}
 body[data-pt-story-scene="day"] .pt-story-atmosphere:before{background:radial-gradient(ellipse at 75% 10%,rgba(180,229,142,.18),transparent 55%)}
 body[data-pt-story-scene="dusk"] .pt-story-atmosphere:before{background:radial-gradient(ellipse at 75% 10%,rgba(244,147,89,.22),transparent 55%)}
 .pt-story-atmosphere:after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 0 45%,rgba(223,255,222,.09) 49%,transparent 54%);transform:translateX(-100%);animation:ptStoryRay 32s linear infinite}
 @keyframes ptStoryBreathe{from{opacity:.3;transform:scale(1)}to{opacity:.9;transform:scale(1.05)}}
 @keyframes ptStoryRay{0%,75%{transform:translateX(-100%)}95%,100%{transform:translateX(100%)}}
 @media(prefers-reduced-motion:reduce){.pt-story-atmosphere:before,.pt-story-atmosphere:after{animation:none!important}.pt-story-atmosphere:after{display:none}}
 .pt-story-night{position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;border:0;background:#030604;color:#9ba99a;padding:24px;box-sizing:border-box}
 .pt-story-night::backdrop{background:#030604}.pt-story-night-inner{height:100%;display:grid;place-content:center;text-align:center;gap:22px;justify-items:center}
 .pt-story-night button{min-height:48px;min-width:160px;background:#101b13;color:#9ba99a;border:1px solid #314435;border-radius:18px;font:inherit}
 `;document.head.append(style);
 const dashboard=makePanel('ptStoryDashboard','🌲 閱讀旅程'),dashList=el('div','pt-story-list'),dashNote=el('p','dialog-note','以本機已標記聽完的章節計算；不以章節編號猜測進度。');dashboard.inner.append(dashNote,dashList);
 function showDashboard(){
   dashList.replaceChildren();const books=state.books.map(b=>({b,m:ptStoryMetrics(sortedBookTracks(b.id),state.progresses)})).sort((x,y)=>y.m.latestAt-x.m.latestAt);
   if(!books.length)dashList.append(el('p','dialog-note','書庫尚未有小說。'));
   for(const {b,m} of books){const card=el('article','pt-story-card'),p=el('progress');p.max=100;p.value=m.percent;p.setAttribute('aria-label',bookTitle(b.id)+' 完成率 '+m.percent+'%');
    card.append(el('strong','',bookTitle(b.id)),el('span','',m.percent+'% · '+m.completed+' / '+m.total+' 章已聽完'),p,el('small','dialog-note',ptStoryMilestone(m.completed)+' · '+m.remaining+' 章尚未完成 · '+m.started+' 章已開始'));
    if(m.latest)card.append(el('small','dialog-note','最近記錄：'+chapterDisplayName(m.latest.name)));
    dashList.append(card);
   }openDialog(dashboard.d.id);
 }
 const search=makePanel('ptStoryBookSearch','⌕ 跨章字幕搜尋'),query=el('input','field'),go=btn('搜尋本書','btn btn-accent'),cancel=btn('停止掃描'),status=el('p','dialog-note'),list=el('div','pt-story-list'),more=btn('顯示更多'),bookName=el('p','dialog-note');query.type='search';query.maxLength=200;query.placeholder='輸入人名、地點、對話';query.setAttribute('aria-label','跨章字幕關鍵字');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const actions=el('div','pt-story-actions');actions.append(go,cancel);search.inner.append(bookName,query,actions,status,list,more,el('p','dialog-note','只掃描已匯入的 LRC；最多收集 500 筆。選擇結果會要求確認，跨章後保持暫停。'));
 let book=null,generation=0,hits=[],shown=0,running=false;const maxHits=500;
 function stop(){generation++;running=false;go.disabled=false;cancel.disabled=true;}
 function showSearch(){stop();book=state.current?.book||state.selectedBook;if(!book){toast('請先選擇小說');return;}bookName.textContent=bookTitle(book);query.value='';hits=[];shown=0;list.replaceChildren();more.hidden=true;status.textContent='搜尋已匯入的本書所有章節。';openDialog(search.d.id);}
 function appendHits(){const batch=hits.slice(shown,shown+40);for(const hit of batch){const b=btn('','btn btn-quiet pt-story-result');b.append(el('small','',chapterDisplayName(hit.name)+' · '+formatTime(hit.time)),el('span','',hit.text));b.addEventListener('click',()=>void jump(hit));list.append(b);}shown+=batch.length;more.hidden=shown>=hits.length;}
 async function jump(hit){
   const track=state.tracks.find(t=>t.id===hit.id&&t.book===book);
   if(!track||track.lrcText!==hit.source){status.textContent='章節已更新或移除，請重新搜尋。';return;}
   if(ptHSnapshot||state.importJob||state.episodeDeleteRunning||state.suppressProgressWrites){status.textContent='保活、匯入或資料操作進行中；請先停止操作再跳轉。';return;}
   const same=state.current?.id===track.id;
   if(!same&&!window.confirm('切換至 '+chapterDisplayName(track.name)+' 並暫停於搜尋結果？'))return;
   if(!same){stop();await loadTrack(track,{autoplay:false});}
   const token=state.loadingToken,source=state.fileUrl;
   if(!source||state.current?.id!==track.id||$('playBtn').disabled){status.textContent='此章 MP3 未匯入或無法讀取。';return;}
   if(audio.readyState<1){await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);audio.removeEventListener('loadedmetadata',done);audio.removeEventListener('error',done);resolve();};audio.addEventListener('loadedmetadata',done,{once:true});audio.addEventListener('error',done,{once:true});timer=setTimeout(done,5000);});}
   if(token!==state.loadingToken||state.current?.id!==track.id||state.fileUrl!==source||ptHSnapshot||!search.d.open){status.textContent='播放狀態已變更，跳轉取消。';return;}
   const time=ptStorySeekTime(hit.time,state.delay,audio.duration);if(time===null){status.textContent='音訊尚未就緒，請再試。';return;}
   try{audio.currentTime=time;state.userScrollUntil=0;updateLyrics(true);updateImmersiveUI(true);updateProgressDisplay();void saveProgress();closeDialog(search.d.id);}catch(_){status.textContent='目前無法跳轉音訊。';}
 }
 async function scan(){
   stop();const q=ptSearchNormalize(query.value);if(!q){status.textContent='請輸入關鍵字。';return;}const token=generation,tracks=sortedBookTracks(book);hits=[];shown=0;list.replaceChildren();more.hidden=true;go.disabled=true;cancel.disabled=false;running=true;let scanned=0,limited=false;
   try{for(const t of tracks){if(token!==generation||!search.d.open)return;const lines=parseLRC(t.lrcText||'');for(const i of ptSearchMatches(lines,q)){if(hits.length>=maxHits){limited=true;break;}const line=lines[i];hits.push({id:t.id,name:t.name,time:line.time,text:line.text,source:t.lrcText});}scanned++;if(limited)break;if(scanned%4===0){status.textContent='掃描 '+scanned+' / '+tracks.length+' 章 · '+hits.length+' 筆';await new Promise(r=>setTimeout(r,0));}}
   if(token!==generation)return;status.textContent=(limited?'已達 500 筆上限，請縮小關鍵字。':'找到 '+hits.length+' 筆。')+' 已掃描 '+scanned+' / '+tracks.length+' 章。';appendHits();
   }catch(e){if(token===generation)status.textContent='搜尋未完成，請重新搜尋。';}finally{if(token===generation){running=false;go.disabled=false;cancel.disabled=true;}}
 }
 go.addEventListener('click',()=>void scan());cancel.addEventListener('click',()=>{if(running){stop();status.textContent='已停止掃描 · 保留 '+hits.length+' 筆結果';appendHits();}});query.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!running){e.preventDefault();void scan();}});more.addEventListener('click',appendHits);search.d.addEventListener('close',()=>{stop();hits=[];list.replaceChildren();});
 const add=(host,label,action,cls)=>{if(!host)return;const b=btn(label,cls);b.addEventListener('click',action);host.append(b);return b;};
 const currentSearch=$('ptReadingSearch')?.querySelector('.dialog-inner');add(currentSearch,'搜尋整本小說',()=>{closeDialog('ptReadingSearch');showSearch();});
 const moreHost=$('ptUiMoreDialog')?.querySelector('.pt-ui-more-grid');add(moreHost,'🌲 閱讀旅程',()=>{closeDialog('ptUiMoreDialog');showDashboard();});add(moreHost,'⌕ 跨章搜尋',()=>{closeDialog('ptUiMoreDialog');showSearch();});
 const lib=$('bookGrid');if(lib){const b=btn('🌲 閱讀旅程 / 完成率');b.addEventListener('click',showDashboard);lib.before(b);}
 const theme=$('themeDialog')?.querySelector('.dialog-inner');if(theme){const label=el('label','check-row'),toggle=el('input');toggle.type='checkbox';try{toggle.checked=localStorage.getItem('pt-story-motion-v46')==='1';}catch(_){}label.append(toggle,document.createTextNode(' 森林時光 · 額外呼吸光影'));theme.append(label);const update=()=>{document.body.dataset.ptStoryMotion=toggle.checked?'on':'off';try{localStorage.setItem('pt-story-motion-v46',toggle.checked?'1':'0');}catch(_){}syncScene();};toggle.addEventListener('change',update);update();}
 function syncScene(){document.body.dataset.ptStoryScene=document.body.dataset.ptClimateLight||ptStoryScene(new Date().getHours());document.body.classList.toggle('pt-story-background',document.hidden||!state.themeMotion||!!$('ptEco')?.checked);}
 for(const host of [$('storyArt'),$('immersiveMode')?.querySelector('.im-background')])if(host){const n=el('div','pt-story-atmosphere');n.setAttribute('aria-hidden','true');host.append(n);}
 document.addEventListener('visibilitychange',syncScene);window.addEventListener('pageshow',syncScene);audio.addEventListener('play',syncScene);$('ptEco')?.addEventListener('change',syncScene);new MutationObserver(syncScene).observe(document.body,{attributes:true,attributeFilter:['data-theme-motion','data-ui-theme','data-pt-eco','data-pt-climate-light']});syncScene();
 const night=el('dialog','pt-story-night');night.id='ptStoryNight';night.setAttribute('aria-label','深夜防誤觸模式');const n=el('div','pt-story-night-inner'),leave=btn('退出深夜模式');n.append(el('span','','☾'),el('p','','深夜閱讀 · 保留現有播放及睡眠定時'),leave);night.append(n);document.body.append(night);leave.addEventListener('click',()=>closeDialog(night.id));const sleep=$('sleepDialog')?.querySelector('.dialog-inner');add(sleep,'☾ 開啟深夜防誤觸模式',()=>{closeDialog('sleepDialog');openDialog(night.id);});
}


/* Living World v4.7.0. Decorative only; no audio, sync, database or media-session writes. */
// Royal Forest climate: city-level weather only, no GPS or book/account data.
function ptClimateWeather(code){
 if(!Number.isInteger(code))return null;
 if(code===0||code===1)return 'clear';
 if(code===2||code===3)return 'cloud';
 if(code===45||code===48)return 'mist';
 if([71,73,75,77,85,86].includes(code))return 'snow';
 if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code))return 'rain';
 return null;
}
function ptClimateDayKey(epoch,zone){
 try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(epoch*1000));return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');}catch(_){return '';}
}
function ptClimateLight(now,days,zone,hour){
 const key=ptClimateDayKey(now,zone),day=Array.isArray(days)&&days.find(d=>ptClimateDayKey(d.rise,zone)===key);
 if(day&&Number.isFinite(day.rise)&&Number.isFinite(day.set)&&day.set>day.rise){
  if(now>=day.rise-2700&&now<day.rise+2700)return 'dawn';
  if(now>=day.set-3600&&now<day.set+2700)return 'dusk';
  return now>=day.rise&&now<day.set?'day':'night';
 }
 return ptStoryScene(hour);
}
function ptClimateCity(raw){
 if(!raw||typeof raw.name!=='string'||!raw.name.trim()||!Number.isFinite(raw.lat)||!Number.isFinite(raw.lon)||Math.abs(raw.lat)>90||Math.abs(raw.lon)>180)return {name:'Toronto, Canada',lat:43.65,lon:-79.38};
 return {name:raw.name.slice(0,120),lat:Math.round(raw.lat*100)/100,lon:Math.round(raw.lon*100)/100};
}
function ptClimateDecode(data,now){
 const kind=ptClimateWeather(data?.current?.weather_code),zone=data?.timezone;
 if(!kind||typeof zone!=='string'||!ptClimateDayKey(now,zone))return null;
 const rises=data?.daily?.sunrise,sets=data?.daily?.sunset;
 const days=Array.isArray(rises)&&Array.isArray(sets)?rises.map((rise,i)=>({rise,set:sets[i]})).filter(d=>Number.isFinite(d.rise)&&Number.isFinite(d.set)&&d.set>d.rise):[];
 return {kind,zone,days,at:now};
}
function ptWorldZone(n){const thresholds=[0,5,25,100,300,1000];let z=0;for(let i=1;i<thresholds.length;i++)if(Number(n)>=thresholds[i])z=i;return z;}
function ptWorldAllowed({enabled,visible,motion,eco,reduced,supported,active}){return !!(enabled&&visible&&motion&&!eco&&!reduced&&supported&&active);}
function ptWorldWeather(theme,choice,zone,hour){if(choice==='clear')return 'clear';if(choice==='rain')return 'rain';if(choice==='snow')return 'snow';if(theme==='christmas-season')return 'snow';if(theme==='capybara-onsen')return 'mist';return zone===4?'mist':zone===3&&hour>=17?'mist':'clear';}
function ptWorldNext(theme,x,r,action,flyX){const u=Math.max(0,Math.min(.999999,Number(r)||0));if(theme==='forest-reading'){const choices=['forage','chase','rest','hop'];const kind=action==='feed'?'forage':choices[Math.floor(u*4)];const target=kind==='rest'?x:action==='feed'?320:kind==='chase'?(Number.isFinite(flyX)?Math.max(35,Math.min(605,flyX)):Math.round(80+u*480)):Math.round(80+u*480);return {kind,x:target};}if(theme==='christmas-season')return {kind:'sleigh',x:action==='feed'?320:x>320?105:530};return {kind:action==='feed'?'yuzu':'soak',x:action==='feed'?340:Math.round(255+u*130)};}
function ptSquirrelPlan(x,r=Math.random(),direction=Math.random(),distance=Math.random(),feed=false){
 const clamp=v=>Math.max(115,Math.min(525,v)),u=Math.max(0,Math.min(.999999,r)),kind=feed?'forage':u<.4?'rest':u<.7?'walk':u<.85?'forage':u<.95?'observe':'hop';
 const step=32+Math.floor(64*distance),sign=direction<.5?-1:1;let target=x;
 if(feed)target=320;else if(kind==='walk'||kind==='forage'){target=clamp(x+sign*step);if(Math.abs(target-x)<24)target=clamp(x-sign*step);}
 const travel=Math.abs(target-x);
 return {kind,target,duration:travel?Math.max(1800,Math.round(travel/14*1000)):kind==='hop'?1050:0,hold:kind==='rest'?10000+Math.round(distance*15000):kind==='forage'?6500:kind==='observe'?5500:kind==='hop'?3500:2500};
}
function ptSquirrelSample(from,to,elapsed,duration,hop=false){const p=duration?Math.max(0,Math.min(1,elapsed/duration)):1;return {x:from+(to-from)*p,y:hop?Math.sin(Math.PI*p)*-7:0,done:p===1};}
let ptSquirrelFramesPromise;
function ptSquirrelFrames(){
 if(ptSquirrelFramesPromise)return ptSquirrelFramesPromise;
 ptSquirrelFramesPromise=new Promise(resolve=>{
  const fallback=()=>resolve(['./themes/forest-reading/assets/squirrel-running.webp']);
  const src=new Image();src.onload=()=>{try{
   const w=Math.floor(src.naturalWidth/4),h=src.naturalHeight;if(!w||!h||src.naturalWidth%4)throw Error('Invalid frame sheet');
   const frames=[],bounds=[];for(let i=0;i<4;i++){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable');
    ctx.drawImage(src,i*w,0,w,h,0,0,w,h);const px=ctx.getImageData(0,0,w,h).data;let count=0,minX=w,minY=h,maxX=-1,maxY=-1;for(let j=3;j<px.length;j+=4)if(px[j]>96){const n=(j-3)/4,x=n%w,y=Math.floor(n/w);count++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}if(count<w*h*.045){if(!frames.length)throw Error('Blank sprite frame');resolve([frames[0]]);return;}
    bounds.push({count,spanX:maxX-minX+1,spanY:maxY-minY+1});
    const aligned=document.createElement('canvas');aligned.width=w;aligned.height=h;const ac=aligned.getContext('2d');if(!ac)throw Error('Canvas unavailable');
    const dx=Math.round((w-1-minX-maxX)/2),dy=h-2-maxY;ac.drawImage(canvas,dx,dy);frames.push(aligned.toDataURL('image/png'));}
   const stable=bounds.every(b=>b.count>=bounds[0].count*.55&&b.count<=bounds[0].count*1.65&&b.spanX>=bounds[0].spanX*.65&&b.spanY>=bounds[0].spanY*.65);resolve(stable?frames:[frames[0]]);
  }catch(e){fallback();}};src.onerror=fallback;src.src='./themes/forest-reading/assets/squirrel-run-4.webp';
 });
 return ptSquirrelFramesPromise;
}
function ptSquirrelMount(host,art,isAmbient,onStatus,initialX=270){
 const root=document.createElement('div');root.className='pt-squirrel-layer';root.setAttribute('aria-hidden','true');
 const position=document.createElement('div');position.className='pt-squirrel-position';const pose=document.createElement('div');pose.className='pt-squirrel-pose';position.append(pose);root.append(position);host.append(root);
 const baseHeight=isAmbient?214:300,baseTop=isAmbient?86:0;
 let x=ptWorldSpriteX('forest-reading',initialX),scale=1,active=false,disposed=false,ready=false,timer=null,raf=null,queued=false,imgs=[],shown=-1,epoch=0,offsetY=0;
 function draw(at,y){x=at;offsetY=y;position.style.transform='translate3d('+((at*scale).toFixed(2))+'px,'+(((254-baseTop+y)*scale).toFixed(2))+'px,0)';}
 function layout(){const width=host.clientWidth,height=host.clientHeight;if(!width||!height)return;scale=Math.min(width/640,height/baseHeight);root.style.width=640*scale+'px';root.style.height=baseHeight*scale+'px';root.style.left=(width-640*scale)/2+'px';root.style.bottom='0px';position.style.width=198*scale+'px';position.style.height=125*scale+'px';draw(x,offsetY);}
 function face(d){pose.style.setProperty('--pt-squirrel-face',String(d));}
 function frame(i){if(!imgs.length)return;i=i%imgs.length;if(i===shown)return;imgs[i].style.opacity='1';for(let k=0;k<imgs.length;k++)if(k!==i)imgs[k].style.opacity='0';shown=i;}
 function setPhase(p){root.dataset.phase=p;onStatus(p);}
 function cancel(){epoch++;if(timer!==null)clearTimeout(timer);timer=null;if(raf!==null)cancelAnimationFrame(raf);raf=null;}
 function wait(ms,fn){const token=epoch;timer=setTimeout(()=>{timer=null;if(active&&!disposed&&token===epoch)fn();},ms);}
 function gift(show,target=320){const g=art.querySelector('.ptw-gift');if(g&&g.tagName.toLowerCase()==='image')g.setAttribute('x',String(target-17));art.dataset.gift=show?'on':'off';}
 function choose(){const feed=queued;queued=false;begin(ptSquirrelPlan(x,Math.random(),Math.random(),Math.random(),feed));}
 function finish(plan){draw(plan.target,0);frame(0);setPhase(plan.kind==='forage'?'eat':plan.kind==='observe'?'observe':'rest');wait(plan.hold,()=>{gift(false);if(queued||plan.kind==='rest')choose();else{setPhase('rest');wait(10000+Math.random()*15000,choose);}});}
 function begin(plan){cancel();gift(plan.kind==='forage',plan.target);const from=x;if(plan.target!==x)face(plan.target<x?-1:1);if(!plan.duration){finish(plan);return;}
  setPhase(plan.kind==='hop'?'hop':plan.kind==='forage'?'forage':'walk');const token=epoch;let start=null,last=-Infinity;
  function step(now){if(!active||disposed||token!==epoch)return;if(start===null)start=now;const elapsed=now-start;if(now-last>=33||elapsed>=plan.duration){last=now;const s=ptSquirrelSample(from,plan.target,elapsed,plan.duration,plan.kind==='hop');draw(s.x,s.y);
   if(plan.kind!=='hop'&&Math.abs(plan.target-from)<=96)frame(Math.floor(elapsed/400));
   if(s.done){raf=null;finish(plan);return;}}raf=requestAnimationFrame(step);}raf=requestAnimationFrame(step);
 }
 function setActive(on){on=!!on;if(disposed||on===active)return;active=on;root.dataset.active=on?'on':'off';cancel();draw(x,0);frame(0);gift(false);setPhase('rest');if(on&&ready)wait(queued?0:10000+Math.random()*15000,choose);}
 function feed(){if(disposed||!active)return;queued=true;if(ready&&raf===null){cancel();choose();}}
 function dispose(){disposed=true;active=false;cancel();root.remove();}
 ptSquirrelFrames().then(async urls=>{const loaded=await Promise.all(urls.map(url=>new Promise(resolve=>{const im=new Image();im.alt='';im.draggable=false;im.className='pt-squirrel-frame';im.style.opacity='0';im.onload=()=>{if(im.decode)im.decode().then(()=>resolve(im),()=>resolve(im));else resolve(im);};im.onerror=()=>resolve(null);im.src=url;})));if(disposed)return;imgs=loaded.filter(Boolean);if(!imgs.length)return;for(const im of imgs)pose.append(im);ready=true;frame(0);layout();if(active)wait(queued?0:10000+Math.random()*15000,choose);});
 layout();face(1);return {setActive,feed,dispose,layout,position:()=>x};
}
function ptWorldSpriteSize(theme){return theme==='christmas-season'?1.55:theme==='capybara-onsen'?2.05:2.25;}
function ptWorldSpriteX(theme,x){const margin=theme==='christmas-season'?175:115;return Math.max(margin,Math.min(640-margin,Number.isFinite(x)?x:320));}
function ptWorldArtwork(theme,zone){
 if(theme==='christmas-season')return {background:'themes/christmas-season/assets/winter-desktop.webp',sheet:'themes/christmas-season/assets/sleigh-running-sheet.webp',frames:4,frameW:1016,frameH:352,width:190*ptWorldSpriteSize(theme),gift:'themes/christmas-season/assets/gift.webp',y:248};
 if(theme==='capybara-onsen')return {background:'themes/capybara-onsen/assets/landscape.webp',sheet:'themes/capybara-onsen/assets/capybara-frames.webp',frames:9,frameW:432,frameH:336,width:80*ptWorldSpriteSize(theme),gift:'',y:254};
 return {background:zone>=5?'assets/forest-ultimate-v42.webp':zone>=4?'assets/forest-immersive.webp':'themes/forest-reading/assets/forest-desktop.webp',sheet:'themes/forest-reading/assets/squirrel-run-4.webp',frames:4,frameW:95,frameH:60,width:88*ptWorldSpriteSize(theme),gift:'themes/forest-reading/assets/pinecone.webp',y:254};
}
function ptWorldSpriteMarkup(art,id='ptw-preview'){
 const height=art.width*art.frameH/art.frameW,left=-art.width/2,clip=id+'-frame';
 // Explicit local clip avoids nested SVG overflow and filter leakage.
 return '<g class="ptw-animal-face"><ellipse cx="0" cy="-3" rx="'+(art.width*.27)+'" ry="7" fill="#020c08" opacity=".46"/><defs><clipPath id="'+clip+'" clipPathUnits="userSpaceOnUse"><rect x="'+left+'" y="'+(-height)+'" width="'+art.width+'" height="'+height+'"/></clipPath></defs><g class="ptw-sprite-viewport" clip-path="url(#'+clip+')"><image class="ptw-sheet ptw-sheet-'+art.frames+'" href="./'+art.sheet+'" x="'+left+'" y="'+(-height)+'" width="'+(art.width*art.frames)+'" height="'+height+'" preserveAspectRatio="none"/></g></g>';
}
function ptWorldInstall(){
 if($('ptLivingWorld'))return;
 const zones=['初入森林','晨露小徑','松林深處','螢火秘境','月影湖畔','星河古樹'],limits=[0,5,25,100,300,1000];
 const supported=['forest-reading','christmas-season','capybara-onsen'];
 const names={'forest-reading':'森夜秘境','christmas-season':'雪夜小鎮','capybara-onsen':'柚香溫泉'};
 const key='pinetree-living-world-v471';
 let settings={ambient:true,weather:'auto',theme:'auto',light:'auto',city:ptClimateCity(null)};
 try{const fresh=localStorage.getItem(key),saved=JSON.parse(fresh||localStorage.getItem('pinetree-living-world-v47')||'{}');settings={ambient:fresh?saved.ambient!==false:true,weather:['auto','clear','rain','snow','cloud','mist','local'].includes(saved.weather)?saved.weather:'auto',theme:supported.includes(saved.theme)?saved.theme:'auto',light:['auto','dawn','day','dusk','night'].includes(saved.light)?saved.light:'auto',city:ptClimateCity(saved.city)};}catch(_){}
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(settings));}catch(_){}};
 const el=(tag,cls='',txt='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n;};
 const btn=(txt,cls='btn btn-quiet')=>{const n=el('button',cls,txt);n.type='button';return n;};
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const style=el('style');style.textContent='\
.pt-world-dialog .dialog-inner{display:flex!important;flex-direction:column!important;gap:10px;min-width:0;align-items:stretch!important}.pt-world-dialog .dialog-inner>*{flex-shrink:0!important}.pt-world-dialog .dialog-head{margin-bottom:0!important}\
.pt-world-dialog{width:min(96vw,1050px)!important;max-width:1050px!important;max-height:94dvh!important}.pt-world-dialog .dialog-inner{overflow-y:auto;max-height:90dvh}\
.pt-world-stage{position:relative;overflow:hidden;border:1px solid var(--border);border-radius:16px;aspect-ratio:640/300;background:#071d1b;isolation:isolate;width:100%;max-height:56dvh;min-height:130px}\
.pt-world-stage>.pt-world-art,.pt-world-ambient-art>.pt-world-art{display:block;width:100%;height:100%;pointer-events:none}\
.pt-world-stage[data-clock="day"] .ptw-sky,.pt-world-ambient[data-clock="day"] .ptw-sky{fill:#315a59}.pt-world-stage[data-clock="dawn"] .ptw-sky,.pt-world-ambient[data-clock="dawn"] .ptw-sky{fill:#72564f}.pt-world-stage[data-clock="dusk"] .ptw-sky,.pt-world-ambient[data-clock="dusk"] .ptw-sky{fill:#4c4054}\
.pt-world-ambient{position:relative!important;inset:auto!important;z-index:2!important;flex:0 0 auto!important;align-self:stretch;width:100%;height:clamp(110px,20dvh,205px);margin:4px auto 8px;overflow:hidden;isolation:isolate;contain:paint;opacity:1!important;border:1px solid #c7ba7955;border-radius:15px;background:radial-gradient(ellipse at 50% 80%,#28595a,#102a32 60%,#071c22);box-shadow:0 5px 14px #0004}\
.pt-world-ambient[hidden]{display:none!important}.pt-world-ambient-art>.pt-world-art{position:absolute;inset:0;width:100%;height:100%;max-height:none;overflow:hidden}\
.pt-world-ambient .ptw-scenery{display:block}.pt-world-ambient .ptw-lake{opacity:1}.pt-world-stage-tools{position:absolute;z-index:2;right:6px;top:6px;display:flex;gap:5px;align-items:center}.pt-world-stage-tools button{border:1px solid #b5cbbd88;border-radius:9px;background:#091c22dd;color:#f1eedb;min-height:32px;padding:5px 8px;font:600 12px system-ui;cursor:pointer}.pt-world-stage-tools button:focus-visible{outline:2px solid #f7dda0}\
.pt-world-ambient .ptw-water{opacity:.78}.pt-world-ambient .ptw-fly{filter:drop-shadow(0 0 3px #ffde82)}\
@media(max-height:560px) and (orientation:landscape){.pt-world-ambient{height:clamp(64px,19dvh,100px);margin:2px auto 5px}.pt-world-stage{max-height:52dvh;min-height:100px}.pt-world-stage-tools button{min-height:28px;padding:3px 6px}}\
@media(max-width:600px) and (orientation:portrait){.pt-world-ambient{height:clamp(105px,17dvh,158px)}}\
.pt-world-controls{display:flex!important;position:relative!important;gap:8px;flex-wrap:wrap;align-items:center;min-height:44px;overflow:visible!important}.pt-world-controls select,.pt-world-controls button{display:inline-flex!important;visibility:visible!important;opacity:1!important;min-height:40px;max-width:100%}.pt-world-controls select{display:block!important;width:auto!important;flex:1 1 135px}.pt-world-visibility{display:flex!important;visibility:visible!important;position:relative!important;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:12px;background:var(--panel-alt);color:var(--text);min-height:42px}.pt-world-visibility button,.pt-world-quick{white-space:nowrap;flex:0 0 auto}.pt-world-quick[hidden]{display:none!important}.pt-world-ambient-art{position:absolute!important;inset:0;pointer-events:none!important}.pt-world-dialog .pt-world-stage{flex:0 0 auto!important}\
.pt-world-map{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.pt-world-map button{white-space:normal;min-height:57px;overflow-wrap:anywhere;padding:7px 4px;border:1px solid var(--border);border-radius:12px}.pt-world-map button[aria-pressed="true"]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.pt-world-map button:disabled{opacity:.55}\
.pt-world-map small{display:block;font-size:11px;margin-top:3px}.pt-world-dialog .dialog-note{overflow-wrap:anywhere}\
.pt-world-stage,.pt-world-ambient{border:1px solid #d8bd777f!important;box-shadow:0 9px 28px #0007,inset 0 0 16px #e4cc7e22!important}\
.pt-world-art .ptw-backdrop{filter:saturate(1.18) contrast(1.04)}\
.pt-world-art .ptw-tone{opacity:.08;transition:opacity 1.2s;fill:#102b45}\
[data-clock="dawn"] .pt-world-art .ptw-tone{fill:#ffd094;opacity:.17}[data-clock="day"] .pt-world-art .ptw-tone{fill:#c7e5b2;opacity:.08}[data-clock="dusk"] .pt-world-art .ptw-tone{fill:#a8706a;opacity:.14}\
.pt-world-art .ptw-sprite-viewport{overflow:hidden}\
.pt-world-ambient-art{background-size:cover;background-position:center 72%;background-repeat:no-repeat}\
.pt-world-ambient-art .ptw-scenery{display:none!important}\
.pt-world-art .ptw-sheet{transform-box:fill-box;transform-origin:0 0}\
.pt-world-art[data-moving="on"]:is([data-action="chase"],[data-action="forage"],[data-action="hop"],[data-action="sleigh"]) .ptw-sheet-4{animation:ptwFairyFrames .56s steps(4,end) infinite}\
.pt-world-art[data-moving="on"]:is([data-action="soak"],[data-action="yuzu"]) .ptw-sheet-9{animation:ptwFairyFrames 1.65s steps(9,end) infinite}\
@keyframes ptwFairyFrames{from{transform:translateX(0)}to{transform:translateX(-100%)}}\
.pt-world-art .ptw-fly{filter:drop-shadow(0 0 3px #ffe28c);fill:#fff4bb}\
.pt-world-art .ptw-fly-halo{opacity:.56;animation:ptwHalo 4s ease-in-out infinite alternate;animation-delay:var(--d,0s)}\
@keyframes ptwHalo{from{opacity:.22}to{opacity:.8}}\
.pt-world-art .ptw-water{stroke:#b9edda;opacity:.45;filter:drop-shadow(0 0 2px #9cf8df)}\
.pt-world-art .ptw-spark{animation:ptwHalo 3.6s ease-in-out infinite alternate;animation-delay:var(--d,0s)}\
.pt-world-art .ptw-gift{filter:drop-shadow(0 0 5px #ffd984)}\
.pt-world-art .ptw-sprite-bob{transform-box:fill-box;transform-origin:center bottom}\
.pt-world-art[data-moving="on"][data-action="rest"] .ptw-sprite-bob{animation:ptwBreathe 3.6s ease-in-out infinite}\
@keyframes ptwBreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.015,.985)}}\
.ptw-animal{transform-box:view-box;transform-origin:0 0;transition:transform 3.7s linear}.ptw-animal-face{transform-box:fill-box;transform-origin:center}.ptw-tail,.ptw-leg,.ptw-head{transform-box:fill-box;transform-origin:center bottom}\
.ptw-fly{transform-box:fill-box;transform-origin:center;animation:ptwDrift 5s ease-in-out infinite alternate;animation-delay:var(--d,0s)}\
.ptw-water{transform-box:fill-box;transform-origin:center;animation:ptwWater 4.5s ease-in-out infinite alternate;animation-delay:var(--d,0s)}\
.ptw-meteor{opacity:0;animation:ptwMeteor 18s linear infinite;animation-delay:var(--d,0s)}\
.ptw-weather{display:none}.pt-world-art[data-weather="rain"] .ptw-rain,.pt-world-art[data-weather="snow"] .ptw-snow,.pt-world-art[data-weather="mist"] .ptw-mist{display:block}\
.ptw-rain,.ptw-snow,.ptw-mist,.ptw-steam{animation:ptwFall 5s linear infinite;animation-delay:var(--d,0s)}.ptw-mist,.ptw-steam{animation-name:ptwSteam;animation-duration:6s}\
.pt-world-art[data-action="chase"] .ptw-leg,.pt-world-art[data-action="forage"] .ptw-leg,.pt-world-art[data-action="hop"] .ptw-leg{animation:ptwLeg .34s ease-in-out infinite alternate}.pt-world-art[data-action="hop"] .ptw-animal-face{animation:ptwHop .7s ease-in-out 1}.pt-world-art[data-action="forage"] .ptw-head,.pt-world-art[data-action="yuzu"] .ptw-head{animation:ptwNod .8s ease-in-out infinite alternate}\
.ptw-tail{animation:ptwTail 1.8s ease-in-out infinite alternate}.ptw-yuzu{animation:ptwWater 2.4s ease-in-out infinite alternate}.ptw-gift{opacity:0;transition:opacity .4s}.pt-world-art[data-gift="on"] .ptw-gift{opacity:1}\
.pt-world-art[data-moving="off"] *{animation:none!important;transition:none!important}.pt-world-art[data-moving="off"] .ptw-meteor{display:none}\
@keyframes ptwDrift{from{transform:translate(-7px,5px);opacity:.25}to{transform:translate(17px,-16px);opacity:.96}}\
@keyframes ptwWater{from{transform:scaleX(.82) translateX(-8px);opacity:.24}to{transform:scaleX(1.12) translateX(8px);opacity:.8}}\
@keyframes ptwMeteor{0%,79%{transform:translate(100px,-70px);opacity:0}81%{opacity:.9}88%{transform:translate(-140px,85px);opacity:0}100%{opacity:0}}\
@keyframes ptwFall{from{transform:translate(6px,-34px)}to{transform:translate(-12px,36px)}}\
@keyframes ptwSteam{from{transform:translateY(8px) scale(.8);opacity:.14}to{transform:translateY(-20px) scale(1.2);opacity:.55}}\
@keyframes ptwLeg{from{transform:rotate(-22deg)}to{transform:rotate(22deg)}}\
@keyframes ptwTail{from{transform:rotate(-7deg)}to{transform:rotate(8deg)}}\
@keyframes ptwHop{0%,100%{translate:0 0}50%{translate:0 -9px}}\
@keyframes ptwNod{from{transform:rotate(0)}to{transform:rotate(10deg)}}\
@media(prefers-reduced-motion:reduce){.pt-world-art *{animation:none!important;transition:none!important}}\
@media(max-width:400px){.pt-world-map{grid-template-columns:repeat(2,minmax(0,1fr))}}';
 style.textContent+=".pt-squirrel-layer{position:absolute;pointer-events:none;z-index:1;overflow:visible}.pt-squirrel-position{position:absolute;left:0;top:0;pointer-events:none;will-change:transform}.pt-squirrel-pose{position:absolute;inset:0;transform:translate(-50%,-100%) scaleX(var(--pt-squirrel-face,1));transform-origin:50% 100%}.pt-squirrel-frame{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;transition:none!important;animation:none!important;filter:none!important}.pt-squirrel-layer[data-active=\"on\"][data-phase=\"rest\"] .pt-squirrel-pose{animation:ptSquirrelBreath 4.5s ease-in-out infinite}.pt-squirrel-layer[data-active=\"on\"]:is([data-phase=\"eat\"],[data-phase=\"observe\"]) .pt-squirrel-pose{animation:ptSquirrelNod 2.8s ease-in-out infinite}@keyframes ptSquirrelBreath{0%,100%{transform:translate(-50%,-100%) scale(var(--pt-squirrel-face,1),1)}50%{transform:translate(-50%,-100%) scale(var(--pt-squirrel-face,1),.985)}}@keyframes ptSquirrelNod{0%,100%{transform:translate(-50%,-100%) scaleX(var(--pt-squirrel-face,1)) rotate(0)}50%{transform:translate(-50%,-100%) scaleX(var(--pt-squirrel-face,1)) rotate(2deg)}}@media(prefers-reduced-motion:reduce){.pt-squirrel-pose{animation:none!important}}";
 document.head.append(style);
 // All SVG markup is built from fixed local geometry and bounded numbers; no book text or remote URLs.
 function scene(theme,zone,ambient){
  const christmas=theme==='christmas-season',onsen=theme==='capybara-onsen',art=ptWorldArtwork(theme,zone);
  const id=ambient?'ptw-mini':'ptw-wide';
  const defs='<defs><radialGradient id="'+id+'-glow"><stop stop-color="#fff4b0" stop-opacity=".8"/><stop offset=".2" stop-color="#ffd272" stop-opacity=".36"/><stop offset="1" stop-color="#ffc14e" stop-opacity="0"/></radialGradient><linearGradient id="'+id+'-rim" x2="0" y2="1"><stop stop-color="#00130b" stop-opacity=".12"/><stop offset=".47" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#021b12" stop-opacity=".46"/></linearGradient><linearGradient id="'+id+'-ground" x2="0" y2="1"><stop stop-color="#36523b" stop-opacity="0"/><stop offset="1" stop-color="#061c13" stop-opacity=".8"/></linearGradient></defs>';
  let scenery='<g class="ptw-scenery"><rect width="640" height="300" fill="#0b261b"/><image class="ptw-backdrop" href="./'+art.background+'" x="0" y="0" width="640" height="300" preserveAspectRatio="xMidYMid slice"/><rect class="ptw-tone" width="640" height="300"/><rect width="640" height="300" fill="url(#'+id+'-rim)"/></g>';
  // Layered warm glints and translucent ripples, never opaque geometric scenery.
  let water='<g class="ptw-lake" opacity="'+(christmas?.35:.75)+'">';
  for(let i=0;i<9;i++){const x=84+(i*61)%450,y=263+(i*7)%29;water+='<path class="ptw-water" style="--d:-'+(i*.7)+'s" d="M'+x+' '+y+'q'+(18+i%4*4)+' -2 '+(44+i%5*8)+' 0" fill="none" stroke-width="'+(.6+i%3*.3)+'" stroke-linecap="round"/>';}
  water+='</g>';
  let weather='<g class="ptw-weather ptw-rain" stroke="#c9edee" stroke-width=".9" opacity=".58">';
  for(let i=0;i<24;i++){let x=(i*89)%650,y=(i*47)%300;weather+='<path d="M'+x+' '+y+'l-9 20"/>';}
  weather+='</g><g class="ptw-weather ptw-snow" fill="#f8fcff" opacity=".82">';
  for(let i=0;i<30;i++)weather+='<circle cx="'+((i*71)%640)+'" cy="'+((i*47)%300)+'" r="'+(.8+i%3*.7)+'"/>';
  weather+='</g><g class="ptw-weather ptw-mist" fill="#d8efe5" opacity=".12"><ellipse cx="195" cy="220" rx="145" ry="11"/><ellipse cx="462" cy="235" rx="125" ry="10"/></g>';
  let particles='';
  if(!christmas&&!onsen){
   for(let i=0;i<(zone>=3?24:14);i++){const x=35+(i*73)%570,y=66+(i*53)%197,delay=-i*.57,r=1.2+i%3*.5;particles+='<circle class="ptw-fly-halo" style="--d:'+delay+'s" cx="'+x+'" cy="'+y+'" r="'+(9+i%3*3)+'" fill="url(#'+id+'-glow)"/><circle class="ptw-fly" style="--d:'+delay+'s" cx="'+x+'" cy="'+y+'" r="'+r+'"/>';}
   if(zone>=1)for(let i=0;i<10+zone*2;i++){const x=28+i*31,y=272+(i*13)%20;particles+='<circle class="ptw-spark" style="--d:-'+(i*.41)+'s" cx="'+x+'" cy="'+y+'" r="'+(1.1+i%2*.7)+'" fill="#ffe8a1"/>';}
   if(zone>=2)for(let i=0;i<5;i++){let x=40+(i*149)%560,y=253+(i*17)%28;particles+='<circle cx="'+x+'" cy="'+y+'" r="13" fill="url(#'+id+'-glow)"/><path d="M'+(x-3)+' '+y+'q3 -8 6 0q-3 2 -6 0" fill="#efbb7e" opacity=".8"/><path d="M'+x+' '+y+'v4" stroke="#d6c6a0" stroke-width="1.3"/>';}
   particles+='<path class="ptw-meteor" d="M440 45l-44 22" stroke="#fff0bf" stroke-width="1.5" stroke-linecap="round"/><path class="ptw-meteor" style="--d:-8s" d="M585 34l-30 16" stroke="#d3ebff" stroke-width="1.2"/>';
  }
  if(onsen){for(let i=0;i<4;i++)particles+='<ellipse class="ptw-steam" style="--d:-'+(i*1.3)+'s" cx="'+(165+i*103)+'" cy="216" rx="34" ry="11" fill="#e5f3e3" opacity=".17"/>';particles+='<g class="ptw-yuzu" fill="#ffd16b"><circle cx="210" cy="259" r="4"/><circle cx="418" cy="272" r="5"/><circle cx="455" cy="248" r="4"/></g>';}
  const gift=art.gift?'<image class="ptw-gift" href="./'+art.gift+'" x="303" y="248" width="34" height="34" preserveAspectRatio="xMidYMid meet"/>':'<g class="ptw-gift"><circle cx="340" cy="256" r="9" fill="#ffc953"/><circle cx="337" cy="253" r="2.6" fill="#fff2bc"/><path d="M340 246l6 -4 2 4Z" fill="#73934a"/></g>';
  return '<svg class="pt-world-art" data-moving="off" data-action="rest" viewBox="'+(ambient?'0 86 640 214':'0 0 640 300')+'" preserveAspectRatio="xMidYMax meet" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+defs+scenery+water+particles+weather+gift+(theme==='forest-reading'?'':'<g class="ptw-animal" style="transform:translate(270px,'+art.y+'px)"><g class="ptw-sprite-bob">'+ptWorldSpriteMarkup(art,id)+'</g></g>')+'</svg>';
 }
 const dialog=el('dialog','drawer-dialog pt-world-dialog');dialog.id='ptLivingWorld';dialog.setAttribute('aria-label','Living World 生命世界');
 const inner=el('div','dialog-inner'),head=el('div','dialog-head'),title=el('h2','','🌲 Living World · 生命世界'),close=btn('×','close-action');close.setAttribute('aria-label','關閉生命世界');head.append(title,close);
 const bookInfo=el('p','dialog-note'),stage=el('div','pt-world-stage'),status=el('p','dialog-note'),map=el('div','pt-world-map'),controls=el('div','pt-world-controls'),action=btn('送一顆松果','btn btn-accent'),weather=el('select','field'),theme=el('select','field');
 weather.setAttribute('aria-label','場景天氣');theme.setAttribute('aria-label','生命世界主題');
 const weatherChoices=[['auto','天氣：城市即時資料'],['local','天氣：離線情境'],['clear','晴朗'],['cloud','多雲'],['mist','薄霧'],['rain','細雨'],['snow','飄雪']];
 const lightChoices=[['auto','光影：依時間／日出日落'],['dawn','晨曦'],['day','日間'],['dusk','黃昏'],['night','月夜']];
 const fillSelect=(select,choices,value)=>{for(const [v,t] of choices)select.add(new Option(t,v));select.value=value;};
 fillSelect(weather,weatherChoices,settings.weather);
 const light=el('select','field');light.setAttribute('aria-label','森林光影');fillSelect(light,lightChoices,settings.light);
 for(const [v,t] of [['auto','世界：跟隨主題'],...supported.map(v=>[v,names[v]])])theme.add(new Option(t,v));theme.value=settings.theme;
 const ambientLabel=el('div','pt-world-visibility'),ambientToggle=btn('顯示主畫面景觀','pt-world-toggle'),ambientStatus=el('span','','');ambientToggle.setAttribute('aria-pressed',String(settings.ambient));ambientLabel.append(ambientToggle,ambientStatus);
 const note=el('p','dialog-note','解鎖進度只依目前小說已完成章節。自動天氣使用 Open-Meteo 城市級模型資料；離線或失效時退回本地情境。低耗電、減少動態、背景及鎖屏時停止新動畫；不改動音訊與字幕。');
 const climateStatus=el('p','dialog-note');
 controls.append(action,light,weather,theme);inner.append(head,ambientLabel,controls,climateStatus,bookInfo,stage,status,el('strong','','🗺 閱讀世界地圖'),map,note);dialog.append(inner);document.body.append(dialog);
 const ambient=el('div','pt-world-ambient');ambient.hidden=true;ambient.setAttribute('role','region');ambient.setAttribute('aria-label','生命世界景觀');const ambientArt=el('div','pt-world-ambient-art');const ambientTools=el('div','pt-world-stage-tools'),expand=btn('⛶ 大景觀'),hide=btn('隱藏');ambientTools.append(expand,hide);ambient.append(ambientArt,ambientTools);const normalSlot=$('lyricsWindow'),immSlot=$('imLyrics')?.closest('.im-lyrics');const normalQuick=$('ptUiRegion-context')||document.querySelector('.app-shell .listen-extras'),immQuick=$('ptImQuickActions');const quickButtons=[];function addQuickToggle(host,id,cls){if(!host)return;const control=btn('🌲 展開景觀',cls);control.id=id;control.addEventListener('click',()=>setAmbient(!settings.ambient));host.prepend(control);quickButtons.push(control);}addQuickToggle(normalQuick,'ptWorldQuickNormal','tiny-action pt-world-quick');addQuickToggle(immQuick,'ptWorldQuickImmersive','im-glass pt-world-quick');normalSlot?.before(ambient);expand.addEventListener('click',show);hide.textContent='收合';hide.addEventListener('click',()=>setAmbient(false));
 let zone=0,unlocked=0,worldBook=null,timer=null,suspended=false,stageKey='',ambientKey='',panelX=270,ambientX=270;
 const squirrels=new Map();
 // One bounded city request at a time. Refresh only while visible and automatic.
 let climateCache=null,climateRequest=null,climateAttempt=0,climateTimer=null,climateError=false,climateCityGeneration=0;
 const cityKey=()=>settings.city.lat+','+settings.city.lon;
 try{const saved=JSON.parse(localStorage.getItem('pinetree-climate-cache-v1')||'null');if(saved?.key===cityKey()&&Number.isFinite(saved.data?.at)&&saved.data.at<=Date.now()/1000&&Date.now()/1000-saved.data.at<10800&&['clear','cloud','mist','rain','snow'].includes(saved.data.kind))climateCache=saved.data;}catch(_){}
 const weatherNames={clear:'晴朗',cloud:'多雲',mist:'薄霧',rain:'細雨',snow:'飄雪'},lightNames={dawn:'晨曦',day:'日間',dusk:'黃昏',night:'月夜'};
 function climateFresh(){return climateCache&&Date.now()/1000-climateCache.at<10800?climateCache:null;}
 function climateLight(){const c=settings.weather!=='local'?climateFresh():null;return settings.light!=='auto'?settings.light:ptClimateLight(Date.now()/1000,c?.days,c?.zone,new Date().getHours());}
 function climateWeather(t,z,hour){const choice=settings.weather;if(choice==='auto'&&t==='forest-reading')return climateFresh()?.kind||ptWorldWeather(t,'auto',z,hour);if(choice==='local'||choice==='auto')return ptWorldWeather(t,'auto',z,hour);return choice;}
 function climateLabel(){
  const c=settings.weather==='auto'?climateFresh():null,kind=climateWeather('forest-reading',zone,new Date().getHours());
  const source=settings.weather!=='auto'?(settings.weather==='local'?'離線情境':'手動天氣'):c?(climateError?'快取天氣（更新未成功）':'城市天氣 · '+new Date(c.at*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})):'離線情境 · 尚無有效天氣';
  return settings.city.name+' · '+lightNames[climateLight()]+' · '+(weatherNames[kind]||kind)+' · '+source;
 }
 function climateNeeded(){return state.uiTheme!=='royal-forest'&&!document.hidden&&!suspended&&settings.weather!=='local'&&(settings.weather==='auto'||settings.light==='auto')&&(state.uiTheme==='forest-reading'||(dialog.open&&currentTheme()==='forest-reading'));}
 function climateStop(){if(climateRequest){climateRequest.abort();climateRequest=null;}if(climateTimer!==null){clearTimeout(climateTimer);climateTimer=null;}}
 async function climateRefresh(force=false){
  if(!climateNeeded()||climateRequest)return;
  const now=Date.now(),fresh=climateFresh();
  if(!force&&((fresh&&now/1000-fresh.at<1800&&!climateError)||now-climateAttempt<300000))return;
  climateAttempt=now;const controller=new AbortController(),key=cityKey();climateRequest=controller;
  const timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const params=new URLSearchParams({latitude:String(settings.city.lat),longitude:String(settings.city.lon),current:'weather_code',daily:'sunrise,sunset',timezone:'auto',timeformat:'unixtime',forecast_days:'2'});
   const res=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
   if(!res.ok)throw Error('Weather HTTP '+res.status);
   const decoded=ptClimateDecode(await res.json(),Date.now()/1000);
   if(!decoded)throw Error('Invalid weather');
   if(climateRequest!==controller||key!==cityKey()||!climateNeeded())return;
   climateCache=decoded;climateError=false;try{localStorage.setItem('pinetree-climate-cache-v1',JSON.stringify({key,data:decoded}));}catch(_){}
  }catch(_){if(climateRequest===controller)climateError=true;}
  finally{clearTimeout(timeout);if(climateRequest===controller){climateRequest=null;if(climateNeeded())render();}}
 }
 function climateSchedule(){
  if(state.uiTheme==='royal-forest'||document.hidden||suspended){climateStop();if(cityController)cityController.abort();return;}
  if(!climateNeeded()&&climateRequest){climateRequest.abort();climateRequest=null;climateAttempt=0;}
  if(climateNeeded())climateRefresh();
  if(climateTimer===null&&(state.uiTheme==='forest-reading'||(dialog.open&&currentTheme()==='forest-reading')))climateTimer=setTimeout(()=>{climateTimer=null;render();climateSchedule();},60000);
 }
 const themeSettings=$('themeDialog')?.querySelector('.dialog-inner');
 const weatherBox=el('section','sync-guide r61-legacy-weather'),cityName=el('p','dialog-note'),cityInput=el('input','field'),citySearch=btn('搜尋城市'),cityResults=el('select','field'),cityApply=btn('使用選定城市'),weatherNow=btn('更新城市天氣'),climateReadout=el('p','dialog-note'),weatherMirror=el('select','field'),lightMirror=el('select','field');
 weatherBox.append(el('strong','','🌦 森林時光 · 智慧天氣'));
 lightMirror.setAttribute('aria-label','森林背景光影');weatherMirror.setAttribute('aria-label','森林背景天氣');fillSelect(lightMirror,lightChoices,settings.light);fillSelect(weatherMirror,weatherChoices,settings.weather);
 cityInput.placeholder='輸入城市，例如 Toronto';cityInput.setAttribute('aria-label','搜尋天氣城市');cityInput.maxLength=80;
 cityResults.setAttribute('aria-label','城市搜尋結果');cityResults.hidden=true;cityApply.hidden=true;
 const cityHelp=el('p','dialog-note','僅使用選定城市的約略座標，不要求 GPS 或住址。天氣由 Open-Meteo 提供。離線情境不會查詢天氣。');
 const sourceLink=el('a','','Open-Meteo');sourceLink.href='https://open-meteo.com/';sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';
 weatherBox.append(lightMirror,weatherMirror,cityName,cityInput,citySearch,cityResults,cityApply,weatherNow,climateReadout,cityHelp,sourceLink);themeSettings?.append(weatherBox);
 let cities=[],cityController=null;
 citySearch.addEventListener('click',async()=>{
  const q=cityInput.value.trim();if(q.length<2){cityName.textContent='請輸入至少兩個字元的城市名稱';return;}
  if(cityController)cityController.abort();const c=new AbortController();cityController=c;const generation=++climateCityGeneration;
  const timeout=setTimeout(()=>c.abort(),10000);citySearch.disabled=true;cityResults.hidden=true;cityApply.hidden=true;
  try{
   const p=new URLSearchParams({name:q,count:'6',language:'en',format:'json'});
   const res=await fetch('https://geocoding-api.open-meteo.com/v1/search?'+p,{signal:c.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!res.ok)throw Error('City search failed');const result=await res.json();if(generation!==climateCityGeneration)return;
   cities=(Array.isArray(result.results)?result.results:[]).filter(v=>Number.isFinite(v.latitude)&&Number.isFinite(v.longitude)).map(v=>ptClimateCity({name:[v.name,v.admin1,v.country].filter(Boolean).join(', '),lat:v.latitude,lon:v.longitude}));
   cityResults.replaceChildren();cities.forEach((v,i)=>cityResults.add(new Option(v.name,String(i))));
   cityResults.hidden=!cities.length;cityApply.hidden=!cities.length;if(!cities.length)cityName.textContent='找不到城市，請換一個名稱。';
  }catch(_){if(generation===climateCityGeneration)cityName.textContent='城市搜尋暫時失敗，原設定不變。';}
  finally{clearTimeout(timeout);if(generation===climateCityGeneration){citySearch.disabled=false;cityController=null;}}
 });
 cityApply.addEventListener('click',()=>{const selected=cities[Number(cityResults.value)];if(!selected)return;climateStop();settings.city=selected;climateCache=null;climateAttempt=0;climateError=false;save();cityResults.hidden=true;cityApply.hidden=true;sync();});
 function chooseLight(value){settings.light=value;save();sync();}
 function chooseWeather(value){settings.weather=value;save();sync();}
 light.addEventListener('change',()=>chooseLight(light.value));lightMirror.addEventListener('change',()=>chooseLight(lightMirror.value));
 weatherMirror.addEventListener('change',()=>chooseWeather(weatherMirror.value));
 weatherNow.addEventListener('click',()=>climateRefresh(true));
 function climatePublish(){
  const phase=climateLight(),kind=climateWeather('forest-reading',zone,new Date().getHours());
  if(document.body.dataset.ptClimateLight!==phase)document.body.dataset.ptClimateLight=phase;
  if(document.body.dataset.ptClimateWeather!==kind)document.body.dataset.ptClimateWeather=kind;
  light.value=lightMirror.value=settings.light;weather.value=weatherMirror.value=settings.weather;
  climateStatus.textContent=climateReadout.textContent=climateLabel();
  cityName.textContent='目前天氣城市：'+settings.city.name;weatherNow.disabled=settings.weather==='local'||(settings.weather!=='auto'&&settings.light!=='auto');
 }
 function currentTheme(){return settings.theme==='auto'?(supported.includes(state.uiTheme)?state.uiTheme:'forest-reading'):settings.theme;}
 function refreshMap(reset=false){
  const b=state.current?.book||state.selectedBook||null;
  const m=ptStoryMetrics(b?sortedBookTracks(b):[],state.progresses);unlocked=ptWorldZone(m.completed);
  if(reset||worldBook!==b){zone=unlocked;worldBook=b;}else zone=Math.min(zone,unlocked);
  bookInfo.textContent=(b?bookTitle(b):'尚未選擇小說')+' · 已完成 '+m.completed+' 章 · '+zones[unlocked];map.replaceChildren();
  for(let i=0;i<zones.length;i++){const b=btn(['🌱','🌿','🌲','✨','🌙','🌳'][i]+' '+zones[i]);b.append(el('small','',i<=unlocked?'已解鎖':limits[i]+' 章解鎖'));b.disabled=i>unlocked;b.setAttribute('aria-pressed',String(i===zone));b.addEventListener('click',()=>{zone=i;refreshMap();render();schedule();});map.append(b);}
 }
 function canMove(active){return state.uiTheme!=='royal-forest'&&ptWorldAllowed({enabled:true,visible:!document.hidden&&!suspended,motion:state.themeMotion,eco:document.body.dataset.ptEco==='on',reduced:reduced.matches,supported:true,active});}
 function paint(host,t,z,hour,isAmbient){const id=t+':'+z;if(isAmbient?ambientKey!==id:stageKey!==id){const old=squirrels.get(host),last=old?.position()??270;old?.dispose();squirrels.delete(host);host.innerHTML=scene(t,z,isAmbient);if(isAmbient){host.style.backgroundImage='url("./'+ptWorldArtwork(t,z).background+'")';ambientKey=id;ambientX=270;}else{stageKey=id;panelX=270;}if(t==='forest-reading')squirrels.set(host,ptSquirrelMount(host,host.firstElementChild,isAmbient,p=>{if(host===stage&&dialog.open)status.textContent=({rest:'小松鼠在湖邊休息。',walk:'小松鼠悠閒散步。',forage:'小松鼠正在尋找松果。',eat:'小松鼠正在啃食松果。',observe:'小松鼠正在觀察螢火蟲。',hop:'小松鼠輕輕跳了一下。'})[p]||'';},last));}const art=host.firstElementChild;art.dataset.weather=climateWeather(t,z,hour);const phase=t==='forest-reading'?climateLight():ptStoryScene(hour);(isAmbient?ambient:host).dataset.clock=phase;host.dataset.forestLight=t==='forest-reading'?phase:'off';host.dataset.forestWeather=t==='forest-reading'?art.dataset.weather:'off';const on=canMove(true);art.dataset.moving=on?'on':'off';const squirrel=squirrels.get(host);squirrel?.layout();squirrel?.setActive(on);}
 function ambientEligible(){const slot=state.immersive?immSlot:normalSlot;if(!slot||!supported.includes(state.uiTheme)||dialog.open||document.hidden||suspended)return false;if(!state.immersive&&(state.lyricsMax||state.focusMode))return false;return !!slot.getClientRects().length;}
 function ambientVisible(){return settings.ambient&&ambientEligible();}
 function setAmbient(value){settings.ambient=!!value;save();sync();}
 function render(){
  climatePublish();const hour=new Date().getHours(),t=currentTheme(),slot=state.immersive?immSlot:normalSlot;if(slot&&ambient.nextElementSibling!==slot)slot.before(ambient);ambient.hidden=!ambientVisible();for(const control of quickButtons){control.textContent=settings.ambient?'🌲 收合景觀':'🌲 展開景觀';control.setAttribute('aria-pressed',String(settings.ambient));control.hidden=!supported.includes(state.uiTheme);}ambientToggle.textContent=settings.ambient?'收合主畫面景觀':'🌲 顯示主畫面景觀';ambientToggle.setAttribute('aria-pressed',String(settings.ambient));ambientStatus.textContent=settings.ambient?'已開啟 · 關閉此視窗後顯示':'已收合 · 可在快捷設定展開';
  if(dialog.open){paint(stage,t,zone,hour,false);action.textContent=t==='forest-reading'?'送一顆松果':t==='christmas-season'?'送出聖誕禮物':'放一顆柚子';}
  else if(stage.firstElementChild){stage.firstElementChild.dataset.moving='off';squirrels.get(stage)?.setActive(false);}
  if(!ambient.hidden){const b=state.current?.book||state.selectedBook;const z=ptWorldZone(ptStoryMetrics(b?sortedBookTracks(b):[],state.progresses).completed);paint(ambientArt,state.uiTheme,z,hour,true);}else if(ambientArt.firstElementChild){ambientArt.firstElementChild.dataset.moving='off';squirrels.get(ambientArt)?.setActive(false);}
  action.disabled=!canMove(dialog.open);
  if(dialog.open&&!canMove(true))status.textContent='靜態景觀 · 動態效果已暫停。';
 }
 function move(host,t,x,userAction){
  const art=host.firstElementChild;if(!art||art.dataset.moving!=='on')return x;
  if(t==='forest-reading'){if(userAction==='feed')squirrels.get(host)?.feed();return x;}
  const n=ptWorldNext(t,x,Math.random(),userAction,null),sprite=art.querySelector('.ptw-animal');if(!sprite)return x;
  const y=ptWorldArtwork(t,0).y;n.x=ptWorldSpriteX(t,n.x);
  sprite.style.transform='translate('+n.x+'px,'+y+'px)';const face=sprite.querySelector('.ptw-animal-face');if(face&&n.x!==x)face.style.transform=n.x<x?'scaleX(-1)':'scaleX(1)';
  art.dataset.action=n.kind;art.dataset.gift=userAction==='feed'?'on':'off';
  if(host===stage)status.textContent=userAction==='feed'&&t==='christmas-season'?'聖誕老人正在前往禮物旁。':({sleigh:'聖誕老人與雙馴鹿正在送禮。',soak:'卡比巴拉在暖泉中慢慢漂浮。',yuzu:'卡比巴拉正在靠近柚子。'})[n.kind];
  return n.x;
 }
 function tick(){timer=null;if(!canMove(dialog.open||!ambient.hidden))return;render();if(dialog.open)panelX=move(stage,currentTheme(),panelX);else if(!ambient.hidden)ambientX=move(ambientArt,state.uiTheme,ambientX);schedule();}
 function schedule(reset=false){const allowed=canMove(dialog.open||!ambient.hidden)&&(dialog.open?currentTheme():state.uiTheme)!=='forest-reading';if(timer!==null&&(!allowed||reset)){clearTimeout(timer);timer=null;}if(allowed&&timer===null)timer=setTimeout(tick,5500+Math.random()*4000);}
 function sync(){render();schedule();climateSchedule();}
 function show(){if(state.uiTheme==='royal-forest'){openDialog('themeDialog');return;}refreshMap(true);openDialog(dialog.id);render();if(canMove(true))panelX=move(stage,currentTheme(),panelX);schedule();climateSchedule();}
 function addEntry(host,from){if(!host)return;const b=btn('🌲 生命世界');b.addEventListener('click',()=>{if(from)closeDialog(from);show();});host.append(b);}
 addEntry($('ptUiMoreDialog')?.querySelector('.pt-ui-more-grid'),'ptUiMoreDialog');addEntry($('ptImMoreDialog')?.querySelector('.pt-ui-more-grid'),'ptImMoreDialog');addEntry($('themeDialog')?.querySelector('.dialog-inner'),'themeDialog');addEntry($('ptStoryDashboard')?.querySelector('.dialog-inner'),'ptStoryDashboard');
 close.addEventListener('click',()=>closeDialog(dialog.id));dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog(dialog.id);});dialog.addEventListener('close',sync);
 action.addEventListener('click',()=>{if(canMove(dialog.open)){panelX=move(stage,currentTheme(),panelX,'feed');schedule(true);}});
 theme.addEventListener('change',()=>{settings.theme=theme.value;save();render();if(canMove(dialog.open))panelX=move(stage,currentTheme(),panelX);schedule();climateSchedule();});
 weather.addEventListener('change',()=>chooseWeather(weather.value));ambientToggle.addEventListener('click',()=>setAmbient(!settings.ambient));
 document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',()=>{suspended=true;sync();});window.addEventListener('pageshow',()=>{suspended=false;sync();});
 if(reduced.addEventListener)reduced.addEventListener('change',sync);else if(reduced.addListener)reduced.addListener(sync);
 window.addEventListener('resize',sync,{passive:true});new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class','data-ui-theme','data-theme-motion','data-pt-eco']});
 sync();
}

start();
