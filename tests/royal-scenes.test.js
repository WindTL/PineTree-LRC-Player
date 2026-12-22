'use strict';
// Exercise the live climate controller with simulated media queries and image loads.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
const json = file => JSON.parse(read(file));
const noop = () => {};
const surfaces = [];
function element() {
  const classes = new Set();
  return {
    dataset: {}, style: {}, children: [], setAttribute: noop,
    classList: {add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k)},
    append(node) { this.children.push(node); },
    prepend(node) { surfaces.push(node); }
  };
}
const body = element();
body.dataset.uiTheme = 'royal-forest';
const media = new Map();
const ctx = vm.createContext({
  URL, Intl, CustomEvent, setInterval: () => 1, clearInterval: noop,
  setTimeout: () => 1, clearTimeout: noop,
  window: {addEventListener: noop},
  document: {
    body, baseURI: 'https://local.test/PineTree/', createElement: element,
    querySelector: element, getElementById: () => null, addEventListener: noop, dispatchEvent: noop
  },
  Image: class {
    set src(url) { this.url = url; if (url) this.onload(); }
    get src() { return this.url; }
  },
  MutationObserver: class { observe() {} },
  localStorage: {
    getItem: k => k.endsWith('climate-v1') ? '{"scene":"1","network":false,"transition":0}' : null,
    setItem: noop
  },
  matchMedia(q) {
    const item = {matches: false, addEventListener(event, fn) { this.change = fn; }};
    media.set(q, item);
    return item;
  }
});
for (const file of ['royal-climate/catalog', 'royal-bridge/eco-catalog', 'royal-flagship/anchors', 'royal-climate/climate']) {
  vm.runInContext(read('themes/' + file + '.js').toString(), ctx);
}
const {RoyalClimate: climate, RoyalClimateCatalog: normal, RoyalEcoCatalog: eco,
       RoyalForestAnchors: anchors, RoyalWildlifeRoutes: routes} = ctx.window;
const hashes = JSON.parse(read('sw.js').toString().match(/const ROYAL_HASHES=Object.freeze\((.*)\);/)[1]);
for (const [catalog, file] of [[normal,'themes/royal-climate/scene-manifest.json'], [eco,'themes/royal-bridge/eco-manifest.json'],
                                [anchors,'F1-Scene-Anchors.json'], [routes,'themes/royal-bridge/wildlife-routes.json']]) {
  assert.deepEqual(JSON.parse(JSON.stringify(catalog)), json(file));
}
for (const table of [normal, eco, anchors]) assert.equal(Object.keys(table).length, 102);
assert.equal(surfaces.length, 2);
function resize(width, height) {
  for (const [q, m] of media) {
    const ratio = q.match(/min-aspect-ratio: (\d+)\/(\d+)/);
    const next = ratio ? width / height >= ratio[1] / ratio[2] : q.includes('portrait') && width <= height;
    if (next !== m.matches) { m.matches = next; m.change(); }
  }
}
const unique = new Set();
for (const [w,h,variant] of [[390,844,'M'],[1920,1080,'D'],[3840,1080,'UW']]) {
  resize(w,h);
  assert(climate.inspect().active.endsWith('-' + variant));
  for (const [quality, table] of [['original', normal], ['eco', eco]]) {
    for (let i = 1; i <= 34; i++) {
      const key = 'RF-' + String(i).padStart(3,'0') + '-' + variant;
      climate.configure({scene: String(i), quality});
      assert.equal(climate.inspect().active, key);
      assert.equal(climate.inspect().activeQuality, quality);
      const item = table[key], bytes = read(item.path);
      assert(item.path.endsWith('/' + key + '.webp'));
      assert.equal(bytes.length, item.bytes);
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), item.sha256);
      assert.equal(hashes[item.path], item.sha256);
      assert.equal(anchors[key].sourceSha256, normal[key].sha256);
      assert.equal(eco[key].sourceSha256, normal[key].sourceSha256);
      if (i === 18) assert.equal(routes[key].sourceSha256, normal[key].sha256);
      unique.add(item.sha256);
      for (const root of surfaces) {
        const layer = root.children.find(layer => layer.classList.contains('rc-on'));
        const url = new URL(item.path, ctx.document.baseURI);
        url.searchParams.set('v', item.sha256.slice(0,12));
        assert.equal(layer.style.backgroundImage, 'url("' + url.href + '")');
      }
    }
  }
}
assert.equal(unique.size, 204);
for (const [w,h,v] of [[844,390,'D'], [2560,1080,'UW'], [1024,1366,'M']]) {
  resize(w,h);
  assert.equal(climate.inspect().active, 'RF-034-' + v);
}
for (const [time,id] of [['night',4],['day',7]]) {
  assert.equal(climate.resolve(new Date(), 'WI', {scene:'auto', weather:'snow', time}, null).id, id);
}
console.log('PASS 34 scenes × 3 compositions × 2 qualities, both reading surfaces, hashes and resize');

// A long artistic crossfade must not delay a change of composition or quality.
climate.configure({transition:20});
for (const [w,h,v] of [[1920,1080,'D'], [3840,1080,'UW'], [390,844,'M']]) {
  resize(w,h);
  assert.equal(climate.inspect().active,'RF-034-'+v);
  assert.equal(climate.inspect().transitioning,false);
  assert.equal(climate.inspect().retainedLayers,2);
}
climate.configure({quality:'original'});
assert.equal(climate.inspect().transitioning,false);
climate.configure({scene:'33'});
assert.equal(climate.inspect().transitioning,true);
assert.equal(climate.inspect().retainedLayers,3);
resize(3840,1080);
assert.equal(climate.inspect().active,'RF-033-UW');
assert.equal(climate.inspect().transitioning,false);
assert.equal(climate.inspect().retainedLayers,2);
console.log('PASS instant composition swaps with 20s scene transitions enabled');
