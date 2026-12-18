/* Local bridge diagnostics only. No transport, storage, or theme writes. */
(()=>{'use strict';
if(window.RoyalIntegrationBridge)throw Error('Duplicate Royal Integration Bridge');
const q=()=>document.body.dataset.uiTheme==='royal-forest';
function inspect(){const g=window.RoyalGuardianEngine?.inspect(),c=window.RoyalClimate?.inspect(),f=window.RoyalFlagship?.inspect();const tags=[...document.querySelectorAll('script[src]')].map(x=>new URL(x.src).pathname);return {owner:'F4',theme:q(),ready:!!(g&&c&&f),guardian:g,climate:c,flagship:f,legacyRoyalScripts:tags.filter(x=>x.includes('/themes/royal-forest/')),backdrops:document.querySelectorAll('.rc-backdrop').length,guardianMounts:document.querySelectorAll('.rg-canvas').length,settings:document.querySelectorAll('#rg-settings').length,legacySettings:document.querySelectorAll('#rfSettings').length,release:window.PineTreeAppRelease};}
window.RoyalIntegrationBridge=Object.freeze({inspect});
})();
