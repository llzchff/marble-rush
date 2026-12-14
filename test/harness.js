// v7 logic harness: runs the real game.js (rules, bank, tray, round flow, top-ups, bonus, challenges,
// auto-launch) in Node with a do-nothing stand-in for the DOM and the 3D renderer. The physics is the real
// physics.js. Used because this cloud session has no headless browser. It checks logic, not drawing.
const fs = require('fs'), path = require('path'), vm = require('vm');
function stub(name) {
  const store = {}, fn = function () { return stub(name + '()'); };
  return new Proxy(fn, {
    get(t, k) {
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return h => h === 'string' ? '' : 0;
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === Symbol.iterator) return function* () { };
      if (k === 'classList') return store[k] = { toggle() { }, add() { }, remove() { }, contains() { return false; } };
      if (k === 'style') return store[k] = {};
      if (k === 'dataset') return store[k] = {};
      if (k === 'querySelectorAll') return () => [];
      if (k === 'getAttribute') return () => null;
      return store[k] = stub(name + '.' + String(k));
    },
    set(t, k, v) { store[k] = v; return true; },
    apply() { return stub(name + '()'); },
    construct() { return stub('new ' + name); }
  });
}
module.exports = function load(opts) {
  opts = opts || {};
  const els = {}, LS = opts.storage || {};
  const toasts = [];
  const doc = stub('document');
  const getEl = id => { if (!els[id]) { els[id] = stub('#' + id); if (id === 'toast') { const e = els[id]; Object.defineProperty(e, 'textContent', { set(v) { toasts.push(v); }, get() { return toasts[toasts.length - 1] || ''; } }); } } return els[id]; };
  const g = {
    console, Math, Date, JSON, Object, Array, Set, Map, Float32Array, Uint32Array, Uint8Array, Int32Array, Float64Array, Number, String, Boolean, Symbol, Promise, Error, Proxy, Reflect, parseInt, parseFloat, isFinite, isNaN,
    setTimeout: (f, ms) => { g.__timers.push([f, ms]); return 1; }, clearTimeout() { }, setInterval() { return 1; }, clearInterval() { },
    __timers: [],
    performance: { now: () => Date.now() },
    requestAnimationFrame() { }, cancelAnimationFrame() { },
    localStorage: { getItem: k => k in LS ? LS[k] : null, setItem: (k, v) => { LS[k] = String(v); }, removeItem: k => { delete LS[k]; } },
    navigator: { vibrate: p => { g.__vibes.push(p); return true; }, hardwareConcurrency: 8, deviceMemory: 8, userAgent: 'node' },
    __vibes: [],
    screen: { width: 1200, height: 900 },
    matchMedia: () => ({ matches: false, addEventListener() { } }),
    getComputedStyle: () => ({ display: 'block' }),
    innerWidth: 390, innerHeight: 844, devicePixelRatio: 1,
    addEventListener() { }, removeEventListener() { },
    MutationObserver: function () { return { observe() { }, disconnect() { } }; },
    CanvasRenderingContext2D: { prototype: {} },
    NodeFilter: { SHOW_TEXT: 4 },
    confirm: () => true, alert() { },
    crypto: { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 4294967296) >>> 0; return a; } }
  };
  g.window = g; g.globalThis = g; g.self = g;
  g.document = new Proxy({}, { get(t, k) {
    if (k === 'getElementById') return getEl;
    if (k === 'querySelector') return () => null;
    if (k === 'querySelectorAll') return () => [];
    if (k === 'createElement') return () => stub('el');
    if (k === 'body' || k === 'documentElement') return getEl('__' + k);
    if (k === 'createTreeWalker') return () => ({ nextNode: () => null });
    if (k === 'title') return 'x';
    return stub('document.' + String(k));
  }, set() { return true; } });
  g.MarbleRender3D = function () {
    const r = stub('R3');
    r.view = { yaw: 0, pitch: 0, zoom: 1 };
    r.quality = 'high'; r.viewMode = 'machine';
    r.pick = () => null; r.knobScreen = () => ({ x: 300, y: 700 }); r.knobRestScreen = () => ({ x: 300, y: 700 });
    r.project = () => ({ x: 0, y: 0 }); r.boardRect = () => ({ x0: 0, x1: 390, y0: 0, y1: 700 });
    r.frame = () => { }; r.ext = { frame() { } }; r.retext = () => { g.__retext = (g.__retext || 0) + 1; };
    return r;
  };
  vm.createContext(g);
  const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  for (const f of ['physics.js', 'rules.js', 'bank.js', 'game.js']) vm.runInContext(src(f), g, { filename: f });
  const M = g.__marbleRush;
  M.toasts = toasts; M.g = g; M.LS = LS; M.els = els;
  return M;
};
