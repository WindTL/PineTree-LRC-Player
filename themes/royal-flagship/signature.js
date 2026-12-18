/* F2 visual roles only. Never writes audio, Media Session or storage. */
(()=>{'use strict';
const map={themeOpen:'settings',imTheme:'settings',bookManagerOpen:'library',bookManagerOpenSecondary:'library',quickResume:'compass',cloudOpen:'cloud',imCloud:'cloud',syncOpenSecondary:'cloud',imChapters:'chapters',libraryJumpBtn:'chapters',mobileTabChapters:'chapters',imExit:'library',immersiveEnter:'landscape',immersiveEnterSecondary:'landscape',mobileImmersiveEnter:'landscape'};
function glyph(e,name){if(!e||e.querySelector(':scope > .rf-f2-glyph'))return;const g=document.createElement('span');g.className='rf-f2-glyph';g.dataset.rfF2Glyph=name;g.setAttribute('aria-hidden','true');e.classList.add('rf-f2-target');e.prepend(g);}
for(const [id,name] of Object.entries(map))glyph(document.getElementById(id),name);
const headings=[...document.querySelectorAll('#rg-settings .rg-section-title > strong')];const roles=['crest','crown','eco','climate','light','landscape','settings','sound'];headings.forEach((e,i)=>glyph(e,roles[i]||'crown'));
const eco=document.querySelector('#rg-eco')?.closest('label')?.querySelector('span>strong');glyph(eco,'eco');
})();
