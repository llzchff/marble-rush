/*
 * Marble Rush — game, rendering, audio, input
 * Needs physics.js (MarblePhysics) and rules.js (MarbleRules) loaded first.
 */
(function () {
  'use strict';
  const PHY = window.MarblePhysics, RULES = window.MarbleRules;
  const CFG = PHY.CFG;
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC","Noto Sans SC",system-ui,sans-serif';
  const LS = 'marbleRush.v1.';
  const VIEW_H = 772;            // world rows shown (board + tray)
  const TRAY_Y = 720;            // tray top in world units
  const TRAY_CAP = 90;           // marbles drawn in the tray at most

  // ---------- fair randomness for the roulette (not for physics) ----------
  function rnd() {
    if (window.crypto && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
    return Math.random();
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);

  // ---------- storage ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  const settings = Object.assign({ sound: true, vibe: true }, store.get('settings', {}));

  // =====================================================================
  //  AUDIO — everything synthesized with Web Audio, no files
  // =====================================================================
  const Audio = {
    ctx: null, master: null, comp: null, noiseBuf: null, lastHit: 0, hitsThisFrame: 0, tension: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16; this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
      this.master = this.ctx.createGain(); this.master.gain.value = settings.sound ? 0.9 : 0;
      this.master.connect(this.comp); this.comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // iOS unlock
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.master); s.start(0);
    },
    on() { return this.ctx && settings.sound; },
    setEnabled(v) { if (this.master) this.master.gain.setTargetAtTime(v ? 0.9 : 0, this.ctx.currentTime, 0.02); },
    env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); },
    tone(type, f, t, a, peak, dec, dest) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); this.env(g, t, a, peak, dec);
      o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + a + dec + 0.05); return o;
    },
    noise(t, dur, peak, fType, fFreq, q, dest) {
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
      const f = this.ctx.createBiquadFilter(); f.type = fType; f.frequency.value = fFreq; f.Q.value = q || 1;
      const g = this.ctx.createGain(); this.env(g, t, 0.003, peak, dur);
      s.connect(f); f.connect(g); g.connect(dest || this.master); s.start(t, Math.random()); s.stop(t + dur + 0.1);
    },
    // metallic ping: inharmonic partials of a struck steel rod
    metal(freq, vel, bright, pan, dk) {
      dk = dk || 1;
      if (!this.on()) return;
      const now = this.ctx.currentTime;
      if (now - this.lastHit < 0.012) return;
      this.lastHit = now;
      const t = now + 0.001;
      const v = clamp(vel, 0, 1);
      const out = this.ctx.createGain(); out.gain.value = 1;
      let dest = out;
      if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1) * 0.7; out.connect(p); p.connect(this.master); } else out.connect(this.master);
      const parts = [1, 2.756, 5.404, 8.933];
      for (let i = 0; i < parts.length; i++) {
        const amp = (0.20 * v + 0.02) * Math.pow(bright * 0.55 + 0.25, i) / (i + 1);
        this.tone('sine', freq * parts[i] * (1 + (Math.random() - 0.5) * 0.004), t, 0.001, Math.max(amp, 0.0002), (0.06 + 0.32 * v / (i + 1)) * dk, dest);
      }
      this.noise(t, 0.02, 0.05 * v + 0.005, 'highpass', 4000, 0.7, dest);
    },
    thud(vel, pan) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      const v = clamp(vel, 0, 1);
      this.tone('sine', 140 + 60 * v, t, 0.002, 0.15 * v + 0.01, 0.09);
      this.noise(t, 0.05, 0.08 * v + 0.01, 'bandpass', 900, 1.2);
      this.metal(620 + Math.random() * 60, v * 0.4, 0.3, pan);
    },
    tensionStart() {
      if (!this.on() || this.tension) return;
      const c = this.ctx, t = c.currentTime;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300; f.Q.value = 6;
      const g = c.createGain(); g.gain.value = 0.0001;
      o.connect(f); f.connect(g); g.connect(this.master); o.start(t);
      this.tension = { o, f, g, lastStep: 0 };
    },
    tensionSet(p) {
      if (!this.tension) return;
      const c = this.ctx, t = c.currentTime, T = this.tension;
      T.o.frequency.setTargetAtTime(48 + p * 70, t, 0.03);
      T.f.frequency.setTargetAtTime(220 + p * 1300, t, 0.03);
      T.g.gain.setTargetAtTime(0.012 + p * 0.05, t, 0.04);
      const step = Math.floor(p * 24);
      if (step !== T.lastStep) { // ratchet clicks of the plunger rod
        T.lastStep = step;
        this.noise(t, 0.018, 0.10, 'bandpass', 2400 + p * 1500, 3);
        this.tone('square', 900 + p * 500, t, 0.001, 0.015, 0.015);
      }
    },
    tensionStop() {
      if (!this.tension) return;
      const T = this.tension, t = this.ctx.currentTime;
      T.g.gain.setTargetAtTime(0.0001, t, 0.02); T.o.stop(t + 0.15); this.tension = null;
    },
    release(p) {
      if (!this.on()) return;
      const c = this.ctx, t = c.currentTime;
      // knock of the plunger against the stop
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
      this.env(g, t, 0.002, 0.5 * (0.4 + p * 0.6), 0.22); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.3);
      this.noise(t, 0.08, 0.25, 'lowpass', 1800, 0.8);
      // spring ring (boing)
      const s = c.createOscillator(), sg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      s.type = 'triangle'; s.frequency.value = 230 + p * 90; lfo.frequency.value = 26; lg.gain.value = 40;
      lfo.connect(lg); lg.connect(s.frequency);
      this.env(sg, t + 0.01, 0.003, 0.07 * (0.3 + p), 0.35); s.connect(sg); sg.connect(this.master);
      s.start(t); lfo.start(t); s.stop(t + 0.45); lfo.stop(t + 0.45);
      this.metal(1450, 0.35, 0.6, 0.6);
    },
    blip(i, final) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      const f = [523, 659, 784, 988, 1175][i % 5];
      this.tone('square', f, t, 0.002, final ? 0.08 : 0.045, final ? 0.25 : 0.05);
      if (final) { this.tone('sine', f * 2, t + 0.04, 0.003, 0.08, 0.5); this.tone('sine', f * 1.5, t + 0.08, 0.003, 0.06, 0.5); }
    },
    ledOn(n) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 6; i++) this.tone('sine', 1100 + i * 260, t + i * 0.035, 0.002, 0.05, 0.12);
      this.noise(t, 0.25, 0.02, 'highpass', 6000, 0.5);
    },
    chase() { if (this.on()) this.tone('square', 1500 + Math.random() * 200, this.ctx.currentTime, 0.001, 0.02, 0.025); },
    win(mult) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      const base = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
      const n = mult >= 8 ? 6 : mult >= 4 ? 5 : 4;
      for (let i = 0; i < n; i++) {
        this.tone('square', base[i], t + i * 0.07, 0.003, 0.05, 0.18);
        this.tone('sine', base[i] * 2, t + i * 0.07, 0.003, 0.05, 0.3);
      }
      const end = t + n * 0.07;
      [1046.5, 1318.5, 1568].forEach(f => this.tone('triangle', f, end, 0.01, 0.07, mult >= 8 ? 1.4 : 0.8));
      if (mult >= 8) for (let i = 0; i < 14; i++) this.tone('sine', 2000 + Math.random() * 2500, end + 0.1 + i * 0.06, 0.002, 0.03, 0.15);
    },
    lose() {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      this.tone('triangle', 392, t, 0.01, 0.06, 0.25);
      this.tone('triangle', 311, t + 0.18, 0.01, 0.05, 0.45);
    },
    // glass marble on glass marble: a bright, very short clack whose pitch and level follow the impact
    marbleClick(vel) {
      if (!this.on()) return;
      const now = this.ctx.currentTime;
      if (now - (this._mc || 0) < 0.009) return; this._mc = now;
      const v = clamp(vel, 0.05, 1);
      const f = 2300 + Math.random() * 1600 + v * 1400;
      this.tone('sine', f, now, 0.0006, 0.07 * v, 0.018 + 0.03 * v);
      this.tone('sine', f * 2.32, now, 0.0006, 0.03 * v, 0.012);
      this.noise(now, 0.008, 0.04 * v, 'highpass', 5000, 0.8);
    },
    // a marble drops through the insert slot: knock on the slot edge, then a rattle down the inside chute
    slotDrop() {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      if (t - (this._sd || 0) < 0.03) return; this._sd = t;
      this.tone('sine', 3100 + Math.random() * 400, t, 0.0006, 0.05, 0.03);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(520, t + 0.03); o.frequency.exponentialRampToValueAtTime(190, t + 0.16);
      this.env(g, t + 0.03, 0.002, 0.05, 0.12); o.connect(g); g.connect(this.master); o.start(t + 0.03); o.stop(t + 0.2);
      for (let i = 0; i < 3; i++) this.tone('sine', 1700 + Math.random() * 900, t + 0.06 + i * 0.035, 0.0006, 0.018, 0.02);
    },
    gate(open) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      this.tone('square', open ? 760 : 520, t, 0.001, 0.025, 0.03);
      this.noise(t, 0.03, 0.05, 'bandpass', open ? 2600 : 1800, 2);
    },
    // payout hopper: the motor hums and marbles clatter down the dispenser chute for `dur` seconds
    hopper(dur, amount) {
      if (!this.on()) return;
      const c = this.ctx, t = c.currentTime;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(92, t + 0.15);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035 + 0.03 * amount, t + 0.08);
      g.gain.setValueAtTime(0.035 + 0.03 * amount, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
      o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.25);
      this.roll(dur + 0.1, amount);
    },
    roll(dur, amount) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 0.9;
      const g = this.ctx.createGain(); const pk = 0.03 + 0.07 * amount;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.08);
      g.gain.setValueAtTime(pk, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain(); lfo.frequency.value = 17; lg.gain.value = 500; lfo.connect(lg); lg.connect(f.frequency);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t); lfo.start(t); s.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    },
    tick(v) { if (this.on()) { const t = this.ctx.currentTime; this.tone('sine', 1800 + v * 700, t, 0.001, 0.035 * (0.5 + v), 0.05); } },
    nearMiss() { if (this.on()) { const t = this.ctx.currentTime; this.tone('triangle', 660, t, 0.01, 0.05, 0.12); this.tone('triangle', 622, t + 0.12, 0.01, 0.05, 0.3); } },
    // continuous rolling whirr whose level follows the ball's speed
    // the steel ball drops onto the channel floor: a deep knock through the cabinet
    land(vel, pan) {
      if (!this.on()) return;
      const t = this.ctx.currentTime, v = clamp(vel, 0, 1);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(150 + 60 * v, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.12);
      this.env(g, t, 0.002, 0.12 + 0.25 * v, 0.14); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.2);
      this.noise(t, 0.06, 0.05 + 0.1 * v, 'lowpass', 1200, 0.8);
      this.metal(560 + Math.random() * 50, v * 0.45, 0.35, pan, 1.3);
    },
    // a hard hit makes the cover glass buzz briefly
    glass(vel) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      if (t - (this._gl || 0) < 0.08) return; this._gl = t;
      this.noise(t, 0.05, 0.03 * vel, 'bandpass', 5200, 4);
      this.tone('sine', 4100 + Math.random() * 300, t, 0.001, 0.012 * vel, 0.08);
    },
    rollLoop(level, scrub) {
      scrub = scrub || 0;
      if (!this.ctx) return;
      if (!this._rl) {
        const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
        const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.7;
        const g = this.ctx.createGain(); g.gain.value = 0;
        s.connect(f); f.connect(g); g.connect(this.master); s.start();
        this._rl = { f, g };
      }
      const t = this.ctx.currentTime, lv = settings.sound ? level : 0;
      const sc = settings.sound ? scrub : 0;
      this._rl.g.gain.setTargetAtTime(0.055 * lv + 0.035 * sc * lv, t, 0.05);
      this._rl.f.frequency.setTargetAtTime(380 + 1100 * lv + 1600 * sc, t, 0.05);
    },
    nudge() { if (this.on()) { const t = this.ctx.currentTime; this.tone('sawtooth', 70, t, 0.01, 0.1, 0.3); this.noise(t, 0.3, 0.06, 'lowpass', 300, 1); } },
    click() { if (this.on()) { const t = this.ctx.currentTime; this.tone('square', 1800, t, 0.001, 0.03, 0.03); this.noise(t, 0.02, 0.04, 'highpass', 3000, 1); } }
  };

  function vibe(p) { if (settings.vibe && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { } } }

  // =====================================================================
  //  STATE
  // =====================================================================
  const machine = new PHY.Machine({});
  machine.loadBall();

  function newSession() {
    return { start: RULES.startMarbles, balance: RULES.startMarbles, peak: RULES.startMarbles, launches: 0, hits: 0, largest: 0,
      bet: RULES.minBet, history: [RULES.startMarbles], startedAt: Date.now(), returns: 0 };
  }
  let S = store.get('session', null);
  if (!S || typeof S.balance !== 'number' || S.balance < RULES.minBet) S = newSession();
  // a round that was in progress when the page closed gets its bet back
  if (S.pending) { S.balance += S.pending; delete S.pending; }
  const saveSession = () => store.set('session', S);

  const G = {
    phase: 'idle',      // idle | select | light | ready | pull | flight | result | over
    t: 0, phaseT: 0,
    mult: 0, lit: [], litSet: new Set(), rouletteIdx: -1, rouletteSeq: null, rouletteStepAt: 0,
    chasePos: -1,
    pull: 0, pullPointer: null, pullStartY: 0,
    lastResult: null, winAmount: 0, resultChannel: -1,
    pinFlash: null, chanFlash: new Array(12).fill(0), shake: 0, flash: 0,
    particles: [], floaters: [], msg: null, msgT: 0,
    lastPull: null, trail: [], anticT: 0, banner: null,
    hint: 0, ballFade: 1
  };
  G.pinFlash = new Float32Array(machine.layout.pins.length);

  // =====================================================================
  //  LAYOUT
  // =====================================================================
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  let DPR = 1, VW = 0, VH = 0, dprCap = 2.5;
  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const L = {};
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);

  function layout() {
    VW = window.innerWidth; VH = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, dprCap);
    cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
    const cs = getComputedStyle(probe);
    const st = parseFloat(cs.paddingTop) || 0, sb = parseFloat(cs.paddingBottom) || 0;
    const topH = 100, deckH = 90;
    const availH = VH - st - sb - topH - deckH - 6;
    // v5: the board leans back, so on screen it is foreshortened by FORE
    const s = Math.max(0.3, Math.min((VW - 26) / CFG.W, availH / (VIEW_H * FORE), 1.25));
    L.s = s;
    L.fw = CFG.W * s; L.fh = VIEW_H * s;
    L.cw = Math.min(VW - 6, Math.max(L.fw + 26, Math.min(VW - 6, 460)));     // cabinet width
    L.cx = (VW - L.cw) / 2;
    // board layer (drawn flat, then shown in perspective): margin M for the bezel
    L.M = Math.round(14 * s + 6);
    L.bw = L.fw + 2 * L.M; L.bh = L.fh + 2 * L.M;
    const fhS = L.bh * (persY((L.M + L.fh) / L.bh) - persY(L.M / L.bh));
    const totalH = topH + fhS + deckH;
    L.top = st + Math.max(0, (VH - st - sb - totalH) / 2);
    L.fx = (VW - L.fw) / 2; L.fy = L.top + topH;
    L.lt = L.fy - L.bh * persY(L.M / L.bh);      // screen y of the board layer's top edge
    L.bcx = VW / 2;                               // screen x of the board's centre line
    L.fhS = fhS;
    L.topH = topH; L.deckH = deckH;
    L.deckY = L.fy + fhS;
    L.bottom = L.deckY + deckH;
    // buttons (CSS px)
    const cw = L.cw, x0 = L.cx;
    const by = L.deckY + 12, bh = deckH - 22;
    const knobW = Math.min(76, cw * 0.18);
    L.knob = { x: x0 + cw - knobW - 10, y: L.deckY + 6, w: knobW, h: deckH - 12 };
    const startW = Math.min(132, cw * 0.30);
    L.btnStart = { x: L.knob.x - startW - 10, y: by, w: startW, h: bh };
    const small = Math.min(48, (L.btnStart.x - x0 - 20) / 3.6);
    L.btnMinus = { x: x0 + 10, y: by + (bh - small) / 2, w: small, h: small };
    L.betBox = { x: L.btnMinus.x + small + 6, y: by + 4, w: Math.max(52, L.btnStart.x - (x0 + 10) - small * 2 - 22), h: bh - 8 };
    L.btnPlus = { x: L.betBox.x + L.betBox.w + 6, y: L.btnMinus.y, w: small, h: small };
    const ty = L.top + 6;
    L.btnMenu = { x: x0 + 8, y: ty, w: 36, h: 30 };
    L.btnVibe = { x: x0 + cw - 44, y: ty, w: 36, h: 30 };
    L.btnSound = { x: x0 + cw - 84, y: ty, w: 36, h: 30 };
    L.led = { y: L.top + 40, h: 36 };
    buildStatic();
  }

  const wx = x => L.fx + x * L.s;
  const wy = y => L.fy + y * L.s;

  // ---------- v5 perspective: the board is a plane leaning back from the player ----------
  // A row at layer height v (0 = top edge, 1 = bottom edge) is drawn k(v) wide; rows are
  // foreshortened by k², so the far (top) end looks narrower and shorter, as a tilted plane does.
  const PERS_A = 0.11, PK0 = 1 - PERS_A;
  const persK = v => PK0 + PERS_A * v;
  const persY = v => (Math.pow(persK(v), 3) - PK0 * PK0 * PK0) / (3 * PERS_A);   // ∫0..v k²
  const FORE = persY(1);
  // world (mm) -> screen, for things drawn on top of the warped board
  function px(x, y) { const ly = L.M + (y == null ? 500 : y) * L.s; return L.bcx + (L.M + x * L.s - L.bw / 2) * persK(ly / L.bh); }
  function py(y) { return L.lt + L.bh * persY((L.M + y * L.s) / L.bh); }
  // depth: things standing off the board are drawn shifted up the screen by height·VIEW_UP
  const VIEW_UP = 0.42;

  // =====================================================================
  //  STATIC LAYER (pre-rendered once per resize)
  // =====================================================================
  let staticCv = null, glassCv = null;
  function mkCanvas() { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; return c; }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function chromeGrad(c, x1, y1, x2, y2) {
    const g = c.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, '#5b6474'); g.addColorStop(0.18, '#e9eef5'); g.addColorStop(0.35, '#9aa4b3');
    g.addColorStop(0.55, '#f7f9fc'); g.addColorStop(0.75, '#7c8696'); g.addColorStop(1, '#3a414d');
    return g;
  }

  function boardPath(c) {
    // field outline: arc on top, straight sides, flat bottom, in world coords
    c.beginPath();
    c.moveTo(wx(0), wy(200));
    c.arc(wx(200), wy(200), 200 * L.s, Math.PI, 0);
    c.lineTo(wx(400), wy(VIEW_H)); c.lineTo(wx(0), wy(VIEW_H)); c.closePath();
  }

  function mkLayer() { const c = document.createElement('canvas'); c.width = Math.ceil(L.bw * DPR); c.height = Math.ceil(L.bh * DPR); return c; }
  let boardStaticCv = null;
  // run fn with wx/wy pointing at the flat board layer instead of the screen
  function inLayer(fn) {
    const fx = L.fx, fy = L.fy; L.fx = L.M; L.fy = L.M;
    try { fn(); } finally { L.fx = fx; L.fy = fy; }
  }
  // the board layer's outline on screen (for the recess behind it)
  function layerCorner(lx, ly) { const v = ly / L.bh; return [L.bcx + (lx - L.bw / 2) * persK(v), L.lt + L.bh * persY(v)]; }

  function buildStatic() {
    staticCv = mkCanvas(); boardStaticCv = mkLayer();
    const c = staticCv.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const s = L.s;

    // --- room background ---
    const bg = c.createRadialGradient(VW / 2, VH * 0.35, 10, VW / 2, VH * 0.45, Math.max(VW, VH) * 0.8);
    bg.addColorStop(0, '#2a1240'); bg.addColorStop(0.5, '#120822'); bg.addColorStop(1, '#05030a');
    c.fillStyle = bg; c.fillRect(0, 0, VW, VH);

    // --- cabinet body ---
    const cx = L.cx, cw = L.cw, top = L.top, bot = L.bottom;
    c.save();
    roundRect(c, cx, top, cw, bot - top, 22);
    const body = c.createLinearGradient(cx, 0, cx + cw, 0);
    body.addColorStop(0, '#1b0f2e'); body.addColorStop(0.08, '#3a1d58'); body.addColorStop(0.5, '#1d1032'); body.addColorStop(0.92, '#3a1d58'); body.addColorStop(1, '#1b0f2e');
    c.fillStyle = body; c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,211,106,.55)'; c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(255,211,106,.25)'; c.lineWidth = 1;
    roundRect(c, cx + 4, top + 4, cw - 8, bot - top - 8, 18); c.stroke();

    // --- top marquee panel ---
    const mq = c.createLinearGradient(0, top, 0, top + L.topH);
    mq.addColorStop(0, '#2b1446'); mq.addColorStop(1, '#140a24');
    c.fillStyle = mq; roundRect(c, cx + 6, top + 6, cw - 12, L.topH - 10, 16); c.fill();

    // --- v5: the recess the tilted board sits in. Its side walls show where the far
    //     end of the board is narrower than the near end ---
    {
      const m = L.M * 0.55;
      const [tlx, tly] = layerCorner(m, m), [trx] = layerCorner(L.bw - m, m);
      const [blx, bly] = layerCorner(m, L.bh - m), [brx] = layerCorner(L.bw - m, L.bh - m);
      c.save();
      c.fillStyle = '#07040d';
      c.beginPath(); c.moveTo(blx, tly - 4); c.lineTo(brx, tly - 4); c.lineTo(brx, bly); c.lineTo(blx, bly); c.closePath(); c.fill();
      const wall = (x0, xTop, dir) => {
        const g = c.createLinearGradient(x0, 0, xTop, 0);
        g.addColorStop(0, dir < 0 ? '#2a1844' : '#1a0f2c'); g.addColorStop(1, '#0a0614');
        c.fillStyle = g; c.beginPath(); c.moveTo(x0, tly - 4); c.lineTo(xTop, tly); c.lineTo(x0, bly); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(255,211,106,.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, tly - 4); c.lineTo(xTop, tly); c.stroke();
      };
      wall(blx, tlx, -1); wall(brx, trx, 1);
      // top inner wall (the board's far edge sits lower than the bezel line)
      const tg = c.createLinearGradient(0, tly - 10, 0, tly + 4);
      tg.addColorStop(0, 'rgba(0,0,0,0)'); tg.addColorStop(1, 'rgba(0,0,0,.6)');
      c.fillStyle = tg; c.fillRect(blx, tly - 10, brx - blx, 14);
      c.restore();
    }

    inLayer(() => buildBoardLayer());
    // the flat board artwork, shown in perspective once per resize (fine strips, smooth sampling)
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingQuality = 'high';
    const W = boardStaticCv.width, H = boardStaticCv.height, N = 360;
    for (let j = 0; j < N; j++) {
      const v0 = j / N, v1 = (j + 1) / N, k = persK((v0 + v1) / 2);
      const y0 = (L.lt + L.bh * persY(v0)) * DPR, y1 = (L.lt + L.bh * persY(v1)) * DPR, dw = W * k;
      c.drawImage(boardStaticCv, 0, v0 * H, W, (v1 - v0) * H, L.bcx * DPR - dw / 2, y0, dw, y1 - y0 + 0.6);
    }
    // the board outline on screen, for clipping the moving parts
    const P = new Path2D();
    for (let i = 0; i <= 48; i++) { const a = Math.PI + Math.PI * i / 48, x = 200 + Math.cos(a) * 200, y = 200 + Math.sin(a) * 200; if (i) P.lineTo(px(x, y), py(y)); else P.moveTo(px(x, y), py(y)); }
    P.lineTo(px(400, VIEW_H), py(VIEW_H)); P.lineTo(px(0, VIEW_H), py(VIEW_H)); P.closePath();
    L.clip = P;
  }
  // draw moving parts straight onto the screen: near world row yw the perspective is an affine map
  // (x scaled by k, y by k², as in the static board), so each part is drawn with the map at its own row
  let SHX = 0, SHY = 0;
  function atY(c, yw, fn) {
    const ly0 = L.M + yw * L.s, v0 = ly0 / L.bh, k = persK(v0), k2 = k * k;
    const tx = L.bcx + SHX - k * L.bw / 2, ty = L.lt + SHY + L.bh * persY(v0) - k2 * ly0;
    c.setTransform(DPR * k, 0, 0, DPR * k2, DPR * tx, DPR * ty);
    inLayer(fn);
  }

  // flat board artwork, drawn once per resize into the board layer
  function buildBoardLayer() {
    const c = boardStaticCv.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const s = L.s, UP = VIEW_UP * s;

    // --- field frame (chrome bezel) ---
    c.save();
    c.lineJoin = 'round';
    boardPath(c);
    c.lineWidth = 14 * s + 4; c.strokeStyle = '#0a0612'; c.stroke();
    c.lineWidth = 9 * s + 2; c.strokeStyle = chromeGrad(c, L.fx, L.fy, L.fx + L.fw, L.fy + L.fh); c.stroke();
    c.lineWidth = 1.2; c.strokeStyle = 'rgba(255,211,106,.8)'; c.stroke();
    c.restore();

    // --- backboard ---
    c.save();
    boardPath(c); c.clip();
    const bb = c.createLinearGradient(0, L.fy, 0, L.fy + L.fh);
    bb.addColorStop(0, '#0d0730'); bb.addColorStop(0.45, '#1a0c44'); bb.addColorStop(0.8, '#120b33'); bb.addColorStop(1, '#0a0720');
    c.fillStyle = bb; c.fillRect(L.fx, L.fy, L.fw, L.fh);
    const gl = c.createRadialGradient(wx(200), wy(150), 5, wx(200), wy(150), 220 * s);
    gl.addColorStop(0, 'rgba(255,61,127,.35)'); gl.addColorStop(0.5, 'rgba(120,40,200,.15)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gl; c.fillRect(L.fx, L.fy, L.fw, L.fh);
    // cabinet light falls on the near (lower) half of the board
    const lit = c.createLinearGradient(0, wy(250), 0, wy(772));
    lit.addColorStop(0, 'rgba(255,255,255,0)'); lit.addColorStop(1, 'rgba(160,140,255,.05)');
    c.fillStyle = lit; c.fillRect(L.fx, L.fy, L.fw, L.fh);
    c.strokeStyle = 'rgba(160,120,255,.07)'; c.lineWidth = 1;
    for (let k = -800; k < 800; k += 18) {
      c.beginPath(); c.moveTo(wx(k), wy(0)); c.lineTo(wx(k + 772), wy(772)); c.stroke();
      c.beginPath(); c.moveTo(wx(k + 772), wy(0)); c.lineTo(wx(k), wy(772)); c.stroke();
    }
    for (let i = 0; i < 4; i++) {
      c.beginPath(); c.arc(wx(200), wy(150), (70 + i * 26) * s, Math.PI * 1.02, Math.PI * 1.98);
      c.strokeStyle = `rgba(255,211,106,${0.18 - i * 0.035})`; c.lineWidth = 1.2; c.stroke();
    }
    // launch lane (a recessed metal channel)
    const lg = c.createLinearGradient(wx(373), 0, wx(400), 0);
    lg.addColorStop(0, '#040309'); lg.addColorStop(0.35, '#1c1630'); lg.addColorStop(0.7, '#141026'); lg.addColorStop(1, '#030207');
    c.fillStyle = lg; c.fillRect(wx(373), wy(200), 27 * s, (VIEW_H - 200) * s);
    // channel windows: each landing channel is a little box with a floor and back wall
    const cwW = machine.layout.channelWidth;
    for (let i = 0; i < 12; i++) {
      const x0 = i * cwW;
      const g2 = c.createLinearGradient(0, wy(CFG.dividerTop), 0, wy(CFG.floorY));
      g2.addColorStop(0, 'rgba(0,0,0,.25)'); g2.addColorStop(1, 'rgba(255,255,255,0.07)');
      c.fillStyle = g2; c.fillRect(wx(x0 + 2), wy(CFG.dividerTop + 4), (cwW - 4) * s, (CFG.floorY - CFG.dividerTop - 4) * s);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.textAlign = 'center';
      c.font = `800 ${Math.max(8, Math.round(10 * s))}px ${FONT}`;
      c.fillText(String(i + 1), wx(x0 + cwW / 2), wy(CFG.floorY - 6));
    }
    // channel floor ledge (a raised strip with a lit front edge)
    c.fillStyle = '#05040a'; c.fillRect(wx(0), wy(CFG.floorY), FR_S(), 4 * s);
    c.fillStyle = 'rgba(255,211,106,.35)'; c.fillRect(wx(0), wy(CFG.floorY) - UP * 3, FR_S(), 1);
    drawTrayStatic(c);
    // plunger housing at the lane bottom
    const ph = c.createLinearGradient(wx(374), 0, wx(400), 0);
    ph.addColorStop(0, '#2a2f3a'); ph.addColorStop(0.5, '#8a93a3'); ph.addColorStop(1, '#2a2f3a');
    c.fillStyle = ph; c.fillRect(wx(375), wy(756), 25 * s, (VIEW_H - 756) * s);
    c.restore();

    // --- rails, walls, dividers: chrome strips that stand 12 mm off the board ---
    c.save();
    c.lineCap = 'round';
    const segs = machine.layout.segs;
    const HS = 12 * UP;
    for (const sg of segs) {   // shadows first, cast down-right by the cabinet light
      if (sg.kind === 'wall' || sg.kind === 'floor' || sg.kind === 'gate') continue;
      const w = Math.max(2, (sg.r * 2) * s + 1.5);
      c.beginPath(); c.moveTo(wx(sg.x1) + 3 * s, wy(sg.y1) + 4 * s); c.lineTo(wx(sg.x2) + 3 * s, wy(Math.min(sg.y2, VIEW_H)) + 4 * s);
      c.lineWidth = w + 3 * s; c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke();
    }
    for (const sg of segs) {
      if (sg.kind === 'wall' || sg.kind === 'floor' || sg.kind === 'gate') continue;
      const w = Math.max(2, (sg.r * 2) * s + 1.5);
      const x1 = wx(sg.x1), y1 = wy(sg.y1), x2 = wx(sg.x2), y2 = wy(Math.min(sg.y2, VIEW_H));
      // side face: the band between the foot on the board and the top edge
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x2, y2 - HS); c.lineTo(x1, y1 - HS); c.closePath();
      c.lineJoin = 'round'; c.lineWidth = w; c.strokeStyle = '#3b4250'; c.stroke(); c.fillStyle = '#4a5262'; c.fill();
      // top edge (chrome)
      c.beginPath(); c.moveTo(x1, y1 - HS); c.lineTo(x2, y2 - HS);
      c.lineWidth = w; c.strokeStyle = chromeGrad(c, x1 - w, y1 - w, x1 + w, y1 + w); c.stroke();
      c.lineWidth = Math.max(0.8, w * 0.3); c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke();
    }
    // the outer guide rail is a wall around the arch: its inner face shows below the gold rim
    const RR = (200 - 1.5) * s;
    c.beginPath(); c.arc(wx(200), wy(200), RR, Math.PI, 0);
    c.lineWidth = HS + 2; c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke();
    const rw = c.createLinearGradient(0, wy(0), 0, wy(200));
    rw.addColorStop(0, '#6b5320'); rw.addColorStop(1, '#2c220c');
    c.beginPath(); c.arc(wx(200), wy(200) - HS / 2, RR, Math.PI, 0); c.lineWidth = HS; c.strokeStyle = rw; c.stroke();
    c.beginPath(); c.arc(wx(200), wy(200) - HS, RR, Math.PI, 0);
    c.lineWidth = 3 * s + 1; c.strokeStyle = '#ffcf5a'; c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.75)'; c.stroke();
    c.restore();

    drawRosetteRings(c);
    // --- nails: a shaft standing 14 mm off the board with a turned head on top ---
    const pins = machine.layout.pins, HN = 14 * UP;
    for (const p of pins) {     // shadows on the board (light from the upper left, in front)
      const x = wx(p.x), y = wy(p.y), pr = (p.r || CFG.pinR) * s;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 5 * s, y + 7 * s);
      c.lineCap = 'round'; c.lineWidth = pr * 1.1; c.strokeStyle = 'rgba(0,0,0,.32)'; c.stroke();
      const sh = c.createRadialGradient(x + 5 * s, y + 7 * s, pr * 0.2, x + 5 * s, y + 7 * s, pr * 1.6);
      sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sh; c.beginPath(); c.arc(x + 5 * s, y + 7 * s, pr * 1.6, 0, Math.PI * 2); c.fill();
    }
    for (const p of pins) {
      const x = wx(p.x), y = wy(p.y), pr = (p.r || CFG.pinR) * s, yh = y - HN;
      const brass = p.mat === 'brass';
      // shaft
      const sw = pr * 0.62;
      const sg = c.createLinearGradient(x - sw, 0, x + sw, 0);
      if (brass) { sg.addColorStop(0, '#5a3506'); sg.addColorStop(0.35, '#f3c55a'); sg.addColorStop(1, '#5a3506'); }
      else { sg.addColorStop(0, '#30353f'); sg.addColorStop(0.35, '#e8edf4'); sg.addColorStop(1, '#30353f'); }
      c.fillStyle = sg; c.fillRect(x - sw, yh, sw * 2, HN);
      c.beginPath(); c.ellipse(x, y, sw, sw * 0.45, 0, 0, Math.PI * 2); c.fillStyle = brass ? '#3a2204' : '#1c2028'; c.fill();
      // head: a short cylinder (rim) with a domed top
      c.beginPath(); c.arc(x, yh + pr * 0.18, pr, 0, Math.PI * 2); c.fillStyle = brass ? '#4a2a05' : '#262b34'; c.fill();
      const g = c.createRadialGradient(x - pr * 0.35, yh - pr * 0.4, pr * 0.05, x, yh, pr * 0.95);
      if (brass) { g.addColorStop(0, '#fff6cf'); g.addColorStop(0.25, '#ffd773'); g.addColorStop(0.6, '#c58a1c'); g.addColorStop(1, '#6b3f07'); }
      else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#e3e8f0'); g.addColorStop(0.68, '#8d96a6'); g.addColorStop(1, '#3a404b'); }
      c.beginPath(); c.arc(x, yh, pr * 0.9, 0, Math.PI * 2); c.fillStyle = g; c.fill();
      c.lineWidth = Math.max(0.6, pr * 0.12); c.strokeStyle = brass ? 'rgba(255,236,170,.45)' : 'rgba(255,255,255,.35)';
      c.beginPath(); c.arc(x, yh, pr * 0.55, Math.PI * 0.95, Math.PI * 1.75); c.stroke();
      c.beginPath(); c.arc(x - pr * 0.38, yh - pr * 0.42, Math.max(0.6, pr * 0.2), 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill();
    }

    // --- glass: reflections drawn into the static layer, over the nails ---
    const gc = c;
    gc.setTransform(DPR, 0, 0, DPR, 0, 0);
    gc.save();
    boardPath(gc); gc.clip();
    const gg = gc.createLinearGradient(L.fx, L.fy, L.fx + L.fw, L.fy + L.fh);
    gg.addColorStop(0, 'rgba(255,255,255,.12)'); gg.addColorStop(0.22, 'rgba(255,255,255,.02)'); gg.addColorStop(0.5, 'rgba(255,255,255,0)'); gg.addColorStop(1, 'rgba(255,255,255,.05)');
    gc.fillStyle = gg; gc.fillRect(L.fx, L.fy, L.fw, L.fh);
    gc.globalCompositeOperation = 'lighter';
    const streak = (x, w, a) => {
      gc.beginPath(); gc.moveTo(wx(x), wy(0)); gc.lineTo(wx(x + w), wy(0)); gc.lineTo(wx(x + w - 300), wy(772)); gc.lineTo(wx(x - 300), wy(772)); gc.closePath();
      const sg = gc.createLinearGradient(wx(x), 0, wx(x + w), 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, `rgba(220,230,255,${a})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
      gc.fillStyle = sg; gc.fill();
    };
    streak(250, 60, 0.05); streak(330, 18, 0.06); streak(560, 90, 0.035);
    // the glass sits off the board: its edge throws a thin bright line along the bezel
    gc.globalCompositeOperation = 'source-over';
    boardPath(gc); gc.lineWidth = 3; gc.strokeStyle = 'rgba(255,255,255,.10)'; gc.stroke();
    gc.restore();
    gc.save(); boardPath(gc); gc.clip();
    const vg = gc.createRadialGradient(wx(200), wy(390), 100 * L.s, wx(200), wy(390), 470 * L.s);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)');
    gc.fillStyle = vg; gc.fillRect(L.fx, L.fy, L.fw, L.fh);
    // far end of the board is darker (it is further from the cabinet light)
    const fe = gc.createLinearGradient(0, wy(0), 0, wy(300));
    fe.addColorStop(0, 'rgba(0,0,0,.28)'); fe.addColorStop(1, 'rgba(0,0,0,0)');
    gc.fillStyle = fe; gc.fillRect(L.fx, L.fy, L.fw, L.fh);
    gc.restore();
    gc.setTransform(1, 0, 0, 1, 0, 0);
  }
  const FR_S = () => CFG.fieldRight * L.s;

  // =====================================================================
  //  7-SEGMENT LED DISPLAYS
  // =====================================================================
  const SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', '+': 'g', ' ': '' };
  function segPath(c, seg, x, y, w, h, t) {
    const hh = h / 2, k = t * 0.5, g = t * 0.25;
    c.beginPath();
    const H = (x1, x2, yy) => { c.moveTo(x1 + k + g, yy); c.lineTo(x1 + t + g, yy - k); c.lineTo(x2 - t - g, yy - k); c.lineTo(x2 - k - g, yy); c.lineTo(x2 - t - g, yy + k); c.lineTo(x1 + t + g, yy + k); c.closePath(); };
    const V = (xx, y1, y2) => { c.moveTo(xx, y1 + k + g); c.lineTo(xx + k, y1 + t + g); c.lineTo(xx + k, y2 - t - g); c.lineTo(xx, y2 - k - g); c.lineTo(xx - k, y2 - t - g); c.lineTo(xx - k, y1 + t + g); c.closePath(); };
    switch (seg) {
      case 'a': H(x, x + w, y + k); break;
      case 'g': H(x, x + w, y + hh); break;
      case 'd': H(x, x + w, y + h - k); break;
      case 'f': V(x + k, y, y + hh); break;
      case 'b': V(x + w - k, y, y + hh); break;
      case 'e': V(x + k, y + hh, y + h); break;
      case 'c': V(x + w - k, y + hh, y + h); break;
    }
  }
  const ledCache = {};
  function ledImage(text, digits, h, color, key) {
    const k = key + '|' + text + '|' + h + '|' + DPR;
    if (ledCache[key] && ledCache[key].k === k) return ledCache[key].c;
    const dw = h * 0.56, gap = h * 0.16, pad = h * 0.22;
    const W = Math.ceil(pad * 2 + digits * dw + (digits - 1) * gap + h * 0.2), Hh = Math.ceil(h + pad * 2);
    const c = document.createElement('canvas'); c.width = Math.ceil(W * DPR); c.height = Math.ceil(Hh * DPR);
    const x = c.getContext('2d'); x.scale(DPR, DPR);
    const str = String(text).padStart(digits, ' ').slice(-digits);
    const t = h * 0.13;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < digits; i++) {
        const ch = str[i];
        const ox = pad + h * 0.12 + i * (dw + gap), oy = pad;
        x.save(); x.translate(ox, oy); x.transform(1, 0, -0.08, 1, h * 0.05, 0);
        for (const sg of 'abcdefg') {
          const on = (SEG[ch] || '').indexOf(sg) >= 0;
          if (pass === 0 && !on) { segPath(x, sg, 0, 0, dw, h, t); x.fillStyle = 'rgba(255,255,255,.055)'; x.fill(); }
          if (pass === 1 && on) { segPath(x, sg, 0, 0, dw, h, t * 2.2); x.fillStyle = color.replace('1)', '.22)'); x.fill(); }
          if (pass === 2 && on) { segPath(x, sg, 0, 0, dw, h, t); x.fillStyle = color; x.fill(); segPath(x, sg, 0, 0, dw, h, t * 0.35); x.fillStyle = 'rgba(255,255,255,.55)'; x.fill(); }
        }
        x.restore();
      }
    }
    ledCache[key] = { k, c, w: W, h: Hh };
    return c;
  }
  function drawLED(c, label, text, digits, x, y, w, h, color, key) {
    // recessed black window
    roundRect(c, x, y, w, h, 7); c.fillStyle = '#05040a'; c.fill();
    c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.12)'; c.stroke();
    const dh = h * 0.56;
    const img = ledImage(text, digits, dh, color, key);
    const iw = img.width / DPR, ih = img.height / DPR;
    c.drawImage(img, x + w - iw - 2, y + (h - ih) / 2 + 3, iw, ih);
    c.fillStyle = 'rgba(255,211,106,.85)'; c.font = `700 ${Math.round(Math.min(10, h * 0.27))}px ${FONT}`; c.textAlign = 'left';
    c.fillText(label, x + 6, y + 11);
  }

  // =====================================================================
  //  TRAY: the player's own marbles, simulated as small rolling glass spheres
  // =====================================================================
  // The tray lies on the same tilted board, so a marble feels 5/7·g·sin(tilt) toward the
  // floor (rolling sphere). Its floor slopes about 2° down to the insert slot on the right.
  // Up to TRAY_CAP marbles are live bodies; the rest sit in the reserve heap on the left.
  const tray = [];
  const MARBLE_COLORS = ['#ff4f8b', '#3ef2ff', '#ffd36a', '#7dff8a', '#b38cff', '#ff9a3d', '#e9f2ff'];
  const TR = 4.6;
  const TRAY_G = 5 / 7 * CFG.gEarth * Math.sin(CFG.tiltDeg * Math.PI / 180);
  const TRAY_L = 30, TRAY_R = 366;          // inner walls (left wall is the reserve heap's side)
  const GATE_X = 340, HOLE_X0 = 342, HOLE_X1 = 364;
  const FLOOR_L = 754, FLOOR_R = 766;       // floor height at TRAY_L and TRAY_R (about a 2° slope toward the slot)
  const floorAt = x => FLOOR_L + (FLOOR_R - FLOOR_L) * (x - TRAY_L) / (TRAY_R - TRAY_L);
  const TRAY_SLOPE = Math.atan2(FLOOR_R - FLOOR_L, TRAY_R - TRAY_L);
  const T = { insT: 0, pour: 0, pourT: 0, pourPer: 0.05, feed: 0, feedT: 0, insert: 0, gate: 0, quiet: false, clicks: 0, motor: 0 };
  function trayLive() { let n = 0; for (const m of tray) if (!m.out && !m.ins && !m.merge) n++; return n; }
  function trayTarget() { return Math.min(S.balance, TRAY_CAP); }
  function trayHeap() { return Math.max(0, S.balance - trayLive() - T.pour - T.feed); }
  function newMarble(x, y, vx, vy) {
    tray.push({ x, y, vx, vy, col: MARBLE_COLORS[(Math.random() * MARBLE_COLORS.length) | 0], out: 0, ins: false, merge: 0, spin: Math.random() * 6.28 });
  }
  function initTray() {
    tray.length = 0; T.pour = T.feed = T.insert = 0; T.gate = 0;
    const n = trayTarget(); let i = 0;
    for (let row = 0; i < n && row < 6; row++) for (let x = TRAY_R - TR - (row % 2) * TR; x > TRAY_L + TR && i < n; x -= TR * 2.02, i++) newMarble(x, floorAt(x) - TR - row * TR * 1.75, 0, 0);
    T.quiet = true; for (let k = 0; k < 90; k++) trayStep(1 / 60); T.quiet = false;
  }
  function trayClick(speed) {
    if (T.quiet || T.clicks > 3) return;
    T.clicks++;
    Audio.marbleClick(clamp(speed / 450, 0, 1));
  }
  function trayStep(dt) {
    T.clicks = 0;
    // dispenser chute: payout marbles drop out of it one by one
    if (T.pour > 0) {
      T.pourT += dt;
      while (T.pourT > T.pourPer && T.pour > 0) {
        T.pourT -= T.pourPer; T.pour--;
        newMarble(18 + Math.random() * 3, TRAY_Y + 5, 140 + Math.random() * 90, 60 + Math.random() * 40);
        if (trayLive() > TRAY_CAP) { const m = tray[tray.length - 1]; m.merge = 0.001; }   // tray full: this one rolls into the reserve
        if (!T.quiet && Math.random() < 0.5) vibe(4);
      }
    }
    // the reserve heap tops the tray back up after a bet
    if (T.feed > 0) {
      T.feedT += dt;
      while (T.feedT > 0.04 && T.feed > 0) { T.feedT -= 0.04; T.feed--; newMarble(TRAY_L + TR + 1, floorAt(TRAY_L) - TR - 14, 90 + Math.random() * 60, 0); }
    }
    // insert gate: lifts while the bet marbles roll into the slot
    if (T.insert > 0) { T.insT += dt; if (T.insT > 3.5) { for (const m of tray) if (m.ins && !m.out) m.out = 1e-3; T.insert = 0; } }
    const want = T.insert > 0 ? 1 : 0;
    if (want !== (T.gate > 0.5 ? 1 : 0) && Math.abs(T.gate - want) > 0.9 && !T.quiet) Audio.gate(want);
    T.gate += (want - T.gate) * Math.min(1, dt * 14);
    const gateClosed = T.gate < 0.5;
    const sub = 4, h = dt / sub;
    for (let k = 0; k < sub; k++) {
      for (const m of tray) {
        if (m.out) continue;
        m.vy += TRAY_G * h;
        m.vx *= 1 - 0.6 * h; m.vy *= 1 - 0.6 * h;          // rolling resistance + air
        m.x += m.vx * h; m.y += m.vy * h; m.spin += m.vx * h / TR;
        // floor (sloped) — over the slot there is no floor for an inserted marble
        const overHole = m.x > HOLE_X0 + 2 && m.x < HOLE_X1;
        if (!(overHole && m.ins)) {
          const fy = floorAt(m.x) - TR;
          if (m.y > fy) {
            const nx = Math.sin(TRAY_SLOPE), ny = -Math.cos(TRAY_SLOPE);
            m.y = fy;
            const vn = m.vx * nx + m.vy * ny;
            if (vn < 0) { if (-vn > 90) trayClick(-vn * 0.7); m.vx -= 1.45 * vn * nx; m.vy -= 1.45 * vn * ny; }
          }
        } else if (m.y > floorAt(m.x) - TR + 4) { m.out = 1e-3; Audio.slotDrop(); vibe(5); T.insert = Math.max(0, T.insert - 1); }
        // walls
        if (m.x < TRAY_L + TR) { m.x = TRAY_L + TR; if (m.vx < 0) { if (-m.vx > 90) trayClick(-m.vx); m.vx *= -0.45; } }
        if (m.x > TRAY_R - TR) { m.x = TRAY_R - TR; if (m.vx > 0) m.vx *= -0.45; }
        if (m.y < TRAY_Y + TR) { m.y = TRAY_Y + TR; if (m.vy < 0) m.vy = 0; }
        if (gateClosed || !m.ins) {
          if (m.x > GATE_X - TR && m.x < GATE_X + 4) { m.x = GATE_X - TR; if (m.vx > 0) { if (m.vx > 90) trayClick(m.vx); m.vx *= -0.35; } }
        }
      }
      // marble-marble contacts (sweep over the list, sorted by x once per frame)
      if (k === 0) tray.sort((a, b) => a.x - b.x);
      for (let i = 0; i < tray.length; i++) {
        const a = tray[i]; if (a.out) continue;
        for (let j = i + 1; j < tray.length; j++) {
          const b = tray[j]; if (b.x - a.x > TR * 2) break; if (b.out) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 >= 4 * TR * TR || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = 2 * TR - d;
          a.x -= nx * pen * 0.5; a.y -= ny * pen * 0.5; b.x += nx * pen * 0.5; b.y += ny * pen * 0.5;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) { const j2 = -rv * 0.78; a.vx -= nx * j2; a.vy -= ny * j2; b.vx += nx * j2; b.vy += ny * j2; if (-rv > 110) trayClick(-rv); }
        }
      }
    }
    for (let i = tray.length - 1; i >= 0; i--) {
      const m = tray[i];
      if (m.out) { m.out += dt; m.vy += TRAY_G * dt; m.y += m.vy * dt * 0.3; if (m.out > 0.22) tray.splice(i, 1); }
      else if (m.merge) { if (Math.hypot(m.vx, m.vy) < 60 || m.merge > 0.05) m.merge += dt; if (m.merge > 0.6) tray.splice(i, 1); }
    }
    if (T.motor > 0) T.motor = Math.max(0, T.motor - dt);
  }
  // after a balance change: bring the live marbles in line with the balance
  function syncTray(fromChute) {
    const t = trayTarget(), live = trayLive() + T.pour + T.feed;
    if (t > live) { if (fromChute) T.pour += t - live; else T.feed += t - live; }
    else if (t < live) { // quietly return extras to the reserve
      let x = live - t; for (let i = tray.length - 1; i >= 0 && x > 0; i--) if (!tray[i].out && !tray[i].ins && !tray[i].merge) { tray[i].merge = 0.06; x--; }
    }
  }
  // START: the bet marbles nearest the gate roll into the slot (the rest of the bet comes from the reserve)
  function trayInsert(bet) {
    const live = tray.filter(m => !m.out && !m.ins && !m.merge).sort((a, b) => b.x - a.x);
    const n = Math.min(bet, live.length, 30);
    for (let i = 0; i < n; i++) { live[i].ins = true; live[i].vx += 120; }
    T.insert = n; T.insT = 0;
    // refill from the reserve once the inserted marbles are gone
    setTimeout(() => syncTray(false), 260 + n * 45);
  }
  // a win: the payout drops out of the dispenser, faster for bigger payouts
  function trayPayout(win) {
    const before = trayLive() + T.pour + T.feed;
    const vis = Math.max(1, Math.min(win, 60, TRAY_CAP + 25));
    const dur = clamp(0.4 + 0.02 * Math.pow(win, 0.75), 0.5, 3.0);
    T.pour += vis; T.pourPer = dur / vis; T.pourT = 0; T.motor = dur;
    Audio.hopper(dur, Math.min(1, win / 200));
    // anything beyond the live cap lands straight in the reserve heap
    void before;
  }
  function drawTrayStatic(c) {
    const s = L.s, UP = VIEW_UP * s;
    // trough: back wall, sloped floor, front lip is drawn over the marbles each frame
    const tg = c.createLinearGradient(0, wy(TRAY_Y), 0, wy(VIEW_H));
    tg.addColorStop(0, '#11141b'); tg.addColorStop(0.5, '#1d222c'); tg.addColorStop(1, '#2c3240');
    c.fillStyle = tg; roundRect(c, wx(4), wy(TRAY_Y), 364 * s, (VIEW_H - TRAY_Y - 3) * s, 8 * s); c.fill();
    c.strokeStyle = chromeGrad(c, wx(4), 0, wx(368), 0); c.lineWidth = 2; c.stroke();
    // the sloped floor
    c.beginPath(); c.moveTo(wx(TRAY_L), wy(FLOOR_L)); c.lineTo(wx(HOLE_X0), wy(floorAt(HOLE_X0))); c.lineTo(wx(HOLE_X0), wy(VIEW_H - 4)); c.lineTo(wx(TRAY_L), wy(VIEW_H - 4)); c.closePath();
    const fg = c.createLinearGradient(0, wy(FLOOR_L), 0, wy(VIEW_H));
    fg.addColorStop(0, '#6b7486'); fg.addColorStop(0.2, '#3a404d'); fg.addColorStop(1, '#151820');
    c.fillStyle = fg; c.fill();
    // insert slot: a dark hole past the gate
    const hg = c.createLinearGradient(0, wy(floorAt(HOLE_X0)), 0, wy(VIEW_H));
    hg.addColorStop(0, '#000'); hg.addColorStop(1, '#1a0d28');
    c.fillStyle = hg; roundRect(c, wx(HOLE_X0), wy(floorAt(HOLE_X0) - 2), (HOLE_X1 - HOLE_X0) * s, (VIEW_H - 4 - floorAt(HOLE_X0) + 2) * s, 3 * s); c.fill();
    c.strokeStyle = 'rgba(62,242,255,.5)'; c.lineWidth = 1; c.stroke();
    // reserve heap alcove (left) and dispenser chute mouth
    const ag = c.createLinearGradient(wx(4), 0, wx(TRAY_L), 0); ag.addColorStop(0, '#07080c'); ag.addColorStop(1, '#1c2029');
    c.fillStyle = ag; c.fillRect(wx(6), wy(TRAY_Y + 14), (TRAY_L - 6) * s, (VIEW_H - TRAY_Y - 18) * s);
    c.fillStyle = '#05060a'; roundRect(c, wx(10), wy(TRAY_Y + 1), 18 * s, 8 * s, 3 * s); c.fill();
    c.strokeStyle = 'rgba(255,211,106,.6)'; c.lineWidth = 1; c.stroke();
    c.font = `800 ${Math.max(7, Math.round(7.5 * s))}px ${FONT}`; c.textAlign = 'center';
    c.fillStyle = 'rgba(255,211,106,.8)'; c.fillText('出珠口', wx(19), wy(TRAY_Y + 15));
    c.fillStyle = 'rgba(62,242,255,.85)'; c.fillText('投珠口', wx((HOLE_X0 + HOLE_X1) / 2), wy(TRAY_Y + 9));
    void UP;
  }
  // one pre-drawn sprite per colour: shadow on the trough plus the glass sphere raised by its own height
  const marbleSprites = {};
  function marbleSprite(col) {
    const r = TR * L.s, key = col + '|' + r.toFixed(2) + '|' + DPR;
    if (marbleSprites[col] && marbleSprites[col].key === key) return marbleSprites[col];
    const S2 = Math.ceil(r * 3.2), cnv = document.createElement('canvas');
    cnv.width = Math.ceil(S2 * DPR); cnv.height = Math.ceil(S2 * DPR);
    const c = cnv.getContext('2d'); c.scale(DPR, DPR);
    const x = S2 * 0.45, y = S2 * 0.5, yy = y - r * VIEW_UP;
    c.globalAlpha = 0.6; c.fillStyle = '#000';
    c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.55, r * 0.95, r * 0.6, 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    const g = c.createRadialGradient(x - r * 0.35, yy - r * 0.4, r * 0.1, x, yy, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, col); g.addColorStop(1, 'rgba(0,0,0,.85)');
    c.beginPath(); c.arc(x, yy, r, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    return (marbleSprites[col] = { key, cnv, S2, ox: x, oy: y });
  }
  function drawMarble(c, x, y, r, col, spin, a) {
    const sp = marbleSprite(col), k = r / (TR * L.s);
    c.globalAlpha = a;
    c.drawImage(sp.cnv, x - sp.ox * k, y - sp.oy * k, sp.S2 * k, sp.S2 * k);
    // the swirl inside the glass turns as the marble rolls
    if (k > 0.95) {
      const yy = y - r * VIEW_UP;
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(0.6, r * 0.22);
      c.beginPath(); c.arc(x, yy, r * 0.55, spin, spin + 1.8); c.stroke();
    }
    c.globalAlpha = 1;
  }
  function drawTray(c) {
    const s = L.s, r = TR * s;
    // reserve heap: a mound whose size follows the marbles held back
    const heap = trayHeap();
    if (heap > 0) {
      const hh = Math.min(30, 6 + Math.log2(1 + heap) * 3);
      c.save();
      c.beginPath(); c.moveTo(wx(6), wy(VIEW_H - 4)); c.quadraticCurveTo(wx(18), wy(VIEW_H - 4 - hh * 1.6), wx(TRAY_L + 8), wy(VIEW_H - 4)); c.closePath(); c.clip();
      for (let i = 0; i < 18; i++) {
        const xx = 9 + (i * 7.3) % 24, yy = VIEW_H - 7 - ((i * 13) % 7) * 3.6;
        drawMarble(c, wx(xx), wy(yy), r * 0.9, MARBLE_COLORS[i % MARBLE_COLORS.length], i, 0.9);
      }
      c.restore();
    }
    for (const m of tray) {
      const a = m.out ? Math.max(0, 1 - m.out / 0.22) : m.merge ? Math.max(0, 1 - m.merge / 0.6) : 1;
      const rr = m.out ? r * (1 - m.out * 2.5) : r;
      if (rr <= 0.3) continue;
      drawMarble(c, wx(m.x), wy(m.y), rr, m.col, m.spin, a);
    }
    // the slot gate: a small flap that lifts while the bet goes in
    c.save(); c.translate(wx(GATE_X + 1), wy(floorAt(GATE_X)));
    c.rotate(-T.gate * 1.2);
    c.fillStyle = chromeGrad(c, 0, -14 * s, 3 * s, 0); c.fillRect(-1.5 * s, -14 * s, 3 * s, 14 * s);
    c.restore();
    // reserve count on the glass, readable over a full tray
    if (heap > 0) {
      const tx = wx(TRAY_L + 6), ty = wy(TRAY_Y + 9);
      c.font = `800 ${Math.max(7, Math.round(7.5 * s))}px ${FONT}`; c.textAlign = 'left';
      const tw = c.measureText('储备 ' + heap).width;
      c.fillStyle = 'rgba(8,5,18,.72)'; roundRect(c, tx - 3, ty - 9 * s, tw + 6, 11 * s, 3); c.fill();
      c.fillStyle = 'rgba(255,211,106,.95)'; c.fillText('储备 ' + heap, tx, ty);
    }
    // front lip of the trough, over the marbles
    const lp = c.createLinearGradient(0, wy(VIEW_H - 7), 0, wy(VIEW_H - 2));
    lp.addColorStop(0, '#9aa4b3'); lp.addColorStop(1, '#2a2f3a');
    c.fillStyle = lp; c.fillRect(wx(6), wy(VIEW_H - 6), 360 * s, 3.5 * s);
  }

  // =====================================================================
  //  GAME FLOW
  // =====================================================================
  function setPhase(p) { G.phase = p; G.phaseT = 0; }
  function toast(text, ms) {
    const el = document.getElementById('toast'); el.textContent = text; el.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hidden'), ms || 1600);
  }
  function maxBet() { return Math.max(RULES.minBet, Math.min(RULES.maxBet, Math.floor(S.balance / RULES.betStep) * RULES.betStep)); }
  function changeBet(d) {
    if (G.phase !== 'idle') return;
    const nb = clamp(S.bet + d * RULES.betStep, RULES.minBet, maxBet());
    if (nb !== S.bet) { S.bet = nb; Audio.click(); vibe(8); }
  }

  function pressStart() {
    if (G.phase !== 'idle') return;
    if (S.balance < RULES.minBet) { finishSession(); return; }
    S.bet = clamp(S.bet, RULES.minBet, maxBet());
    S.balance -= S.bet; S.pending = S.bet; saveSession();
    trayInsert(S.bet);
    Audio.click(); vibe(15);
    const round = RULES.drawRound(rnd);
    G.mult = round.mult; G.lit = round.lit; G.litSet = new Set();
    // roulette: decelerating steps that end on the drawn multiplier
    const mi = RULES.table.findIndex(t => t.mult === G.mult);
    const steps = 10 + mi + 5;
    const seq = []; let tt = 0;
    for (let i = 0; i <= steps; i++) { const p = i / steps; tt += 0.03 + 0.15 * p * p * p; seq.push({ t: tt, idx: (mi - steps + i + 500) % 5 }); }
    G.rouletteSeq = seq; G.rouletteIdx = -1; G.rouletteStep = 0;
    setPhase('select');
  }

  function skipRoulette() {
    if (G.phase === 'select') { const seq = G.rouletteSeq; G.rouletteIdx = seq[seq.length - 1].idx; G.rouletteStep = seq.length; Audio.blip(G.rouletteIdx, true); }
    beginReady();
  }
  function beginLight() {
    setPhase('light'); G.chaseStep = 0;
  }
  function beginReady() {
    setPhase('ready'); G.litSet = new Set(G.lit); G.hint = 0;
    Audio.ledOn(G.lit.length); vibe([10, 30, 10]);
  }

  function onSettled(ch) {
    const hit = G.litSet.has(ch);
    S.launches++;
    S.mstats = S.mstats || {}; const ms = S.mstats[G.mult] = S.mstats[G.mult] || [0, 0]; ms[0]++; if (hit) ms[1]++;
    delete S.pending;
    G.resultChannel = ch; G.lastResult = hit;
    if (hit) {
      const win = S.bet * G.mult;
      S.balance += win; S.hits++; if (win > S.largest) S.largest = win;
      G.winAmount = win;
      G.chanFlash[ch] = 1;
      G.flash = 1;
      Audio.win(G.mult);
      vibe(G.mult >= 8 ? [40, 40, 40, 40, 120] : [30, 40, 60]);
      burst(ch, G.mult);
      G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: '+' + win, t: 0, big: G.mult >= 8 });
      if (G.mult >= 8) { G.banner = { text: G.mult >= 10 ? '超级大奖！' : '大奖！', sub: '+' + win + ' 颗', t: 0 }; if (!RM) G.shake = 0.7; }
      setTimeout(() => trayPayout(win), 450);
    } else {
      G.winAmount = 0;
      if (G.litSet.has(ch - 1) || G.litSet.has(ch + 1)) {
        Audio.nearMiss(); vibe([15, 40, 15]);
        G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: '差一点！', t: 0, miss: true });
      } else { Audio.lose(); vibe(25); }
    }
    if (S.balance > S.peak) S.peak = S.balance;
    S.history.push(S.balance);
    saveSession();
    setPhase('result');
  }

  function burst(ch, mult) {
    const cx = (ch + 0.5) * machine.layout.channelWidth, cy = CFG.floorY - 20;
    const n = 30 + mult * 8;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, sp = 150 + Math.random() * 420 + mult * 25;
      G.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.8, t: 0,
        col: ['#ffd36a', '#ff3d7f', '#3ef2ff', '#ffffff'][(Math.random() * 4) | 0], r: 1.5 + Math.random() * 2.5 });
    }
  }

  function endRound() {
    machine.loadBall();
    G.litSet = new Set(); G.mult = 0; G.resultChannel = -1; G.ballFade = 1;
    if (S.balance < RULES.minBet) { setPhase('over'); setTimeout(() => { toast('弹珠不足 5 颗，本局结束', 1800); }, 100); setTimeout(finishSession, 1600); return; }
    S.bet = clamp(S.bet, RULES.minBet, maxBet());
    setPhase('idle');
  }

  // ---------------- results ----------------
  function finishSession() {
    if (G.phase === 'flight' || G.phase === 'pull') { toast('请等钢珠落定后再结算'); return; }
    if (S.pending) { S.balance += S.pending; delete S.pending; }   // unlaunched bet is returned
    const best = store.get('best', { peak: 0, final: 0 });
    const res = {
      date: Date.now(), start: S.start, final: S.balance, peak: S.peak, launches: S.launches, hits: S.hits,
      acc: S.launches ? S.hits / S.launches : 0, largest: S.largest, change: S.balance - S.start,
      history: S.history.slice(-400), mstats: S.mstats || null
    };
    const hadBest = best.peak > 0 || best.final > 0;
    const newPB = hadBest ? (res.peak > best.peak || res.final > best.final) : res.final > res.start;
    const nb = { peak: Math.max(best.peak, res.peak), final: Math.max(best.final, res.final) };
    store.set('best', nb);
    const hist = store.get('history', []); hist.unshift(Object.assign({}, res, { history: undefined, h: res.history.filter((_, i, a) => a.length < 120 || i % Math.ceil(a.length / 120) === 0) }));
    store.set('history', hist.slice(0, 50));
    G.lastSession = res; G.lastBest = nb; G.lastPB = newPB;
    showResults(res, nb, newPB);
    S = newSession(); saveSession();
    G.litSet = new Set(); G.mult = 0;
    machine.loadBall();
    setPhase('idle');
    syncTray(true);
  }

  function fmtSigned(n) { return (n > 0 ? '+' : '') + n; }
  function showResults(r, best, pb) {
    hideAll();
    document.getElementById('resFinal').textContent = r.final;
    document.getElementById('resSub').textContent = `起始 ${r.start} 颗 · 变化 ${fmtSigned(r.change)} 颗`;
    document.getElementById('resPB').classList.toggle('hidden', !pb);
    const items = [
      ['起始弹珠', r.start], ['最终弹珠', r.final], ['最高弹珠', r.peak], ['发射次数', r.launches],
      ['命中次数', r.hits], ['命中率', (r.acc * 100).toFixed(1) + '%'], ['单局最大奖励', '+' + r.largest], ['总变化', fmtSigned(r.change)],
      ['个人最佳（最高）', best.peak], ['个人最佳（结算）', best.final]
    ];
    if (r.mstats) RULES.table.forEach(t => { const m = r.mstats[t.mult]; if (m) items.push([t.mult + '× 命中', m[1] + ' / ' + m[0]]); });
    document.getElementById('resGrid').innerHTML = items.map(([k, v]) => `<div><span>${k}</span><b class="${k === '总变化' ? (r.change >= 0 ? 'up' : 'down') : ''}">${v}</b></div>`).join('');
    document.getElementById('results').classList.remove('hidden');
    requestAnimationFrame(() => drawChart(document.getElementById('resChart'), r.history, false));
  }

  function drawChart(canvas, data, big) {
    const r = canvas.getBoundingClientRect();
    const w = big ? canvas.width : Math.max(10, r.width), h = big ? canvas.height : Math.max(10, r.height);
    const d = big ? 1 : DPR;
    if (!big) { canvas.width = w * d; canvas.height = h * d; }
    const c = canvas.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    if (!big) c.clearRect(0, 0, w, h);
    drawChartInto(c, 0, 0, w, h, data, big ? 2.6 : 1);
  }
  function drawChartInto(c, x, y, w, h, data, k) {
    const pad = 10 * k, left = 34 * k;
    if (!data || data.length < 2) data = [RULES.startMarbles, RULES.startMarbles];
    let mn = Math.min.apply(null, data), mx = Math.max.apply(null, data);
    mn = Math.min(mn, RULES.startMarbles); mx = Math.max(mx, RULES.startMarbles);
    if (mx - mn < 10) { mx += 5; mn -= 5; }
    const X = i => x + left + (w - left - pad) * i / (data.length - 1);
    const Y = v => y + pad + (h - pad * 2) * (1 - (v - mn) / (mx - mn));
    c.font = `600 ${10 * k}px ${FONT}`; c.fillStyle = 'rgba(200,190,230,.7)'; c.textAlign = 'right';
    for (let i = 0; i <= 3; i++) {
      const v = mn + (mx - mn) * i / 3, yy = Y(v);
      c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1 * k; c.beginPath(); c.moveTo(x + left, yy); c.lineTo(x + w - pad, yy); c.stroke();
      c.fillText(Math.round(v), x + left - 5 * k, yy + 3 * k);
    }
    // start line
    c.setLineDash([4 * k, 4 * k]); c.strokeStyle = 'rgba(255,211,106,.45)';
    c.beginPath(); c.moveTo(x + left, Y(RULES.startMarbles)); c.lineTo(x + w - pad, Y(RULES.startMarbles)); c.stroke(); c.setLineDash([]);
    const grad = c.createLinearGradient(0, y, 0, y + h); grad.addColorStop(0, 'rgba(255,61,127,.45)'); grad.addColorStop(1, 'rgba(255,61,127,0)');
    c.beginPath(); c.moveTo(X(0), Y(data[0]));
    for (let i = 1; i < data.length; i++) c.lineTo(X(i), Y(data[i]));
    c.lineTo(X(data.length - 1), y + h - pad); c.lineTo(X(0), y + h - pad); c.closePath(); c.fillStyle = grad; c.fill();
    c.beginPath(); c.moveTo(X(0), Y(data[0]));
    for (let i = 1; i < data.length; i++) c.lineTo(X(i), Y(data[i]));
    c.strokeStyle = '#ff6fa3'; c.lineWidth = 2.2 * k; c.lineJoin = 'round'; c.stroke();
    // peak marker
    let pi = 0; for (let i = 1; i < data.length; i++) if (data[i] > data[pi]) pi = i;
    c.beginPath(); c.arc(X(pi), Y(data[pi]), 4 * k, 0, Math.PI * 2); c.fillStyle = '#ffd36a'; c.fill();
  }

  // ---------------- share image ----------------
  function makeShareImage(r, best, pb) {
    const W = 1080, H = 1440;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a1046'); bg.addColorStop(0.5, '#150a2a'); bg.addColorStop(1, '#07040f');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    const gl = x.createRadialGradient(W / 2, 330, 20, W / 2, 330, 640); gl.addColorStop(0, 'rgba(255,61,127,.35)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, W, H);
    // decorative steel balls
    const ball = (bx, by, br) => {
      const g = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.05, bx, by, br);
      g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#d7dde6'); g.addColorStop(0.7, '#6a7383'); g.addColorStop(1, '#1d222b');
      x.beginPath(); x.arc(bx, by, br, 0, Math.PI * 2); x.fillStyle = g; x.fill();
    };
    ball(110, 140, 46); ball(980, 230, 30); ball(950, 1310, 54); ball(140, 1290, 26);
    // border
    x.strokeStyle = 'rgba(255,211,106,.6)'; x.lineWidth = 4; roundRect(x, 30, 30, W - 60, H - 60, 40); x.stroke();
    for (let i = 0; i < 46; i++) { const t = i / 46; x.beginPath(); x.arc(30 + (W - 60) * t, 30, 5, 0, 7); x.fillStyle = i % 2 ? '#ff3d7f' : '#ffd36a'; x.fill(); x.beginPath(); x.arc(30 + (W - 60) * t, H - 30, 5, 0, 7); x.fill(); }
    x.textAlign = 'center';
    const tg = x.createLinearGradient(0, 120, 0, 230); tg.addColorStop(0, '#fff6d5'); tg.addColorStop(0.6, '#ffd36a'); tg.addColorStop(1, '#e09020');
    x.fillStyle = tg; x.font = `900 110px ${FONT}`; x.fillText('弹珠狂潮', W / 2, 220);
    x.fillStyle = '#3ef2ff'; x.font = `700 34px ${FONT}`; x.fillText('300 弹珠挑战 · 本局成绩', W / 2, 280);
    x.fillStyle = 'rgba(255,255,255,.75)'; x.font = `600 34px ${FONT}`; x.fillText('最终弹珠', W / 2, 380);
    const ng = x.createLinearGradient(0, 400, 0, 560); ng.addColorStop(0, '#fffbe8'); ng.addColorStop(0.5, '#ffd36a'); ng.addColorStop(1, '#d98a16');
    x.fillStyle = ng; x.font = `900 190px ${FONT}`; x.fillText(String(r.final), W / 2, 550);
    x.fillStyle = r.change >= 0 ? '#4dffa6' : '#ff6b8f'; x.font = `800 44px ${FONT}`; x.fillText(`${fmtSigned(r.change)} 颗`, W / 2, 620);
    if (pb) { x.fillStyle = '#ff3d7f'; roundRect(x, W / 2 - 120, 650, 240, 64, 32); x.fill(); x.fillStyle = '#fff'; x.font = `900 36px ${FONT}`; x.fillText('新纪录！', W / 2, 695); }
    // stats grid
    const items = [['起始弹珠', r.start], ['最高弹珠', r.peak], ['发射次数', r.launches], ['命中次数', r.hits],
      ['命中率', (r.acc * 100).toFixed(1) + '%'], ['单局最大奖励', '+' + r.largest], ['个人最佳', best.peak], ['总变化', fmtSigned(r.change)]];
    const gx = 90, gy = 750, cw = (W - 180 - 30) / 2, ch = 104;
    items.forEach(([k, v], i) => {
      const cx = gx + (i % 2) * (cw + 30), cy = gy + Math.floor(i / 2) * (ch + 18);
      x.fillStyle = 'rgba(255,255,255,.06)'; roundRect(x, cx, cy, cw, ch, 22); x.fill();
      x.strokeStyle = 'rgba(255,211,106,.25)'; x.lineWidth = 2; x.stroke();
      x.textAlign = 'left'; x.fillStyle = 'rgba(220,210,245,.8)'; x.font = `600 28px ${FONT}`; x.fillText(k, cx + 26, cy + 40);
      x.fillStyle = '#fff'; x.font = `800 42px ${FONT}`; x.fillText(String(v), cx + 26, cy + 88);
    });
    // chart
    x.fillStyle = 'rgba(12,7,24,.85)'; roundRect(x, 90, 1250 - 0, W - 180, 0, 0); x.fill();
    const cyy = gy + 4 * (ch + 18) + 10;
    x.fillStyle = 'rgba(10,6,20,.8)'; roundRect(x, 90, cyy, W - 180, H - cyy - 130, 24); x.fill();
    drawChartInto(x, 100, cyy + 10, W - 200, H - cyy - 150, r.history, 2.4);
    x.textAlign = 'center'; x.fillStyle = 'rgba(200,190,230,.6)'; x.font = `500 26px ${FONT}`;
    const d = new Date(r.date);
    x.fillText(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} · 纯娱乐，虚拟弹珠无任何价值`, W / 2, H - 70);
    return c;
  }
  function openShare() {
    if (!G.lastSession) return;
    const c = makeShareImage(G.lastSession, G.lastBest, G.lastPB);
    const url = c.toDataURL('image/png');
    document.getElementById('shareImg').src = url;
    const dl = document.getElementById('shareDl');
    dl.href = url; dl.onclick = null;
    // inside the Claude artifact viewer, plain download links are blocked: use its downloads capability
    if (G.dlApi) dl.onclick = ev => {
      ev.preventDefault();
      c.toBlob(b => { if (b) G.dlApi.save({ filename: 'marble-rush-result.png', data: b }).catch(() => toast('未能保存，可长按图片保存', 1600)); }, 'image/png');
    };
    const nat = document.getElementById('shareNative');
    nat.classList.add('hidden');
    if (navigator.canShare && c.toBlob) {
      c.toBlob(b => {
        if (!b) return;
        const f = new File([b], '弹珠狂潮成绩.png', { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) {
          nat.classList.remove('hidden');
          nat.onclick = () => navigator.share({ files: [f], title: '弹珠狂潮', text: `我在弹珠狂潮滚出了 ${G.lastSession.final} 颗弹珠！` }).catch(() => { });
        }
      }, 'image/png');
    }
    hideAll(); document.getElementById('share').classList.remove('hidden');
  }

  // ---------------- sheets ----------------
  function hideAll() { document.querySelectorAll('.sheet').forEach(e => e.classList.add('hidden')); }
  function openSheet(id) {
    hideAll();
    if (id === 'history') renderHistory();
    document.getElementById(id).classList.remove('hidden');
  }
  function renderHistory() {
    const best = store.get('best', { peak: 0, final: 0 });
    document.getElementById('bestBox').innerHTML = `<div><b>${best.peak || '—'}</b><span>最高弹珠纪录</span></div><div><b>${best.final || '—'}</b><span>最高结算纪录</span></div>`;
    const h = store.get('history', []);
    if (!h.length) { document.getElementById('histList').innerHTML = '<div class="small center" style="padding:18px">还没有完成的对局</div>'; return; }
    document.getElementById('histList').innerHTML = h.map(r => {
      const d = new Date(r.date);
      const ds = `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `<div class="hrow"><div><div class="v">${r.final} 颗</div><div class="d">${ds} · 发射 ${r.launches} 次 · 命中率 ${(r.acc * 100).toFixed(0)}%</div></div><div class="v ${r.change >= 0 ? 'up' : 'down'}">${fmtSigned(r.change)}</div></div>`;
    }).join('');
  }
  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', e => {
    Audio.init(); Audio.click();
    const a = b.getAttribute('data-act');
    if (a === 'close') hideAll();
    else if (a === 'rules' || a === 'history') openSheet(a);
    else if (a === 'finish') { hideAll(); if (S.launches === 0 && !S.pending) { toast('还没有发射过，先玩一局吧'); return; } finishSession(); }
    else if (a === 'newgame') {
      hideAll();
      if (document.getElementById('results').classList.contains('hidden') && S.launches > 0 && a === 'newgame' && b.closest('#menu')) { if (!confirm('放弃当前对局并重新开始？')) return; }
      if (G.phase === 'flight' || G.phase === 'pull') { toast('请等钢珠落定'); return; }
      S = newSession(); saveSession(); G.litSet = new Set(); G.mult = 0; machine.loadBall(); setPhase('idle'); syncTray(true); toast('新的一局：300 颗弹珠');
    } else if (a === 'share') openShare();
  }));
  const optSound = document.getElementById('optSound'), optVibe = document.getElementById('optVibe');
  optSound.checked = settings.sound; optVibe.checked = settings.vibe;
  optSound.addEventListener('change', () => { settings.sound = optSound.checked; Audio.setEnabled(settings.sound); store.set('settings', settings); });
  optVibe.addEventListener('change', () => { settings.vibe = optVibe.checked; store.set('settings', settings); if (settings.vibe) vibe(20); });

  // rules table
  (function () {
    const wsum = RULES.table.reduce((a, t) => a + t.weight, 0);
    const rows = RULES.table.map(t => `<tr><td>${t.mult}×</td><td>${(t.weight / wsum * 100).toFixed(0)}%</td><td>${t.lit} 个</td><td>${(t.mult * t.lit / 12 * 100).toFixed(1)}%</td></tr>`).join('');
    const tbl = document.querySelector('.rt');
    tbl.insertAdjacentHTML('beforeend', rows + `<tr><td colspan="3"><b>综合</b></td><td><b>${(RULES.theoreticalReturn() * 100).toFixed(1)}%</b></td></tr>`);
  })();

  // =====================================================================
  //  INPUT
  // =====================================================================
  function inBox(b, x, y, pad) { pad = pad || 0; return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad; }
  let repeatTimer = null;
  function startRepeat(fn) { fn(); clearTimeout(repeatTimer); repeatTimer = setTimeout(function rep() { fn(); repeatTimer = setTimeout(rep, 70); }, 380); }
  function stopRepeat() { clearTimeout(repeatTimer); repeatTimer = null; }
  const pressed = {};

  cv.addEventListener('pointerdown', e => {
    Audio.init();
    const x = e.clientX, y = e.clientY;
    if (inBox(L.btnMenu, x, y, 6)) { Audio.click(); openSheet('menu'); return; }
    if (inBox(L.btnSound, x, y, 4)) { settings.sound = !settings.sound; optSound.checked = settings.sound; Audio.setEnabled(settings.sound); store.set('settings', settings); if (settings.sound) Audio.click(); toast(settings.sound ? '音效：开' : '音效：关', 900); return; }
    if (inBox(L.btnVibe, x, y, 4)) { settings.vibe = !settings.vibe; optVibe.checked = settings.vibe; store.set('settings', settings); if (settings.vibe) vibe(30); toast(settings.vibe ? '震动：开' : '震动：关', 900); return; }
    if (G.phase === 'idle') {
      if (inBox(L.btnMinus, x, y, 8)) { pressed.minus = 1; startRepeat(() => changeBet(-1)); return; }
      if (inBox(L.btnPlus, x, y, 8)) { pressed.plus = 1; startRepeat(() => changeBet(1)); return; }
      if (inBox(L.betBox, x, y, 2)) { if (S.bet === maxBet()) S.bet = RULES.minBet; else S.bet = maxBet(); Audio.click(); return; }
      if (inBox(L.btnStart, x, y, 6)) { pressed.start = 1; pressStart(); return; }
    }
    if ((G.phase === 'select' || G.phase === 'light') && y > L.fy && y < L.fy + L.fhS) { skipRoulette(); return; }
    if (G.phase === 'result' && G.phaseT > 0.35) { endRound(); return; }
    if (G.phase === 'ready') {
      const onKnob = inBox(L.knob, x, y, 10);
      const inPullZone = y > L.fy + L.fhS * 0.35 || onKnob;
      if (inPullZone && G.pullPointer == null) {
        G.pullPointer = e.pointerId; G.pullStartY = y; G.pull = 0;
        try { cv.setPointerCapture(e.pointerId); } catch (er) { }
        setPhase('pull'); Audio.tensionStart(); vibe(10);
        e.preventDefault();
      }
    } else if (G.phase === 'idle' && inBox(L.knob, x, y, 8)) {
      toast('先按「开始」选择倍率', 1200);
    }
  });
  function pullRange() { return Math.max(120, Math.min(220, VH * 0.26)); }
  cv.addEventListener('pointermove', e => {
    if (G.phase === 'pull' && e.pointerId === G.pullPointer) {
      const p = clamp((e.clientY - G.pullStartY) / pullRange(), 0, 1);
      const step = Math.floor(p * 10), old = Math.floor(G.pull * 10);
      if (step !== old && step > old) vibe(4);
      G.pull = p;
    }
  });
  function endPull(e) {
    stopRepeat(); pressed.minus = pressed.plus = pressed.start = 0;
    if (G.phase === 'pull' && (!e || e.pointerId === G.pullPointer)) {
      G.pullPointer = null; Audio.tensionStop();
      launch();
    }
  }
  cv.addEventListener('pointerup', endPull);
  cv.addEventListener('pointercancel', endPull);
  cv.addEventListener('contextmenu', e => e.preventDefault());

  function launch() {
    machine.setPull(G.pull);
    const ok = machine.release();
    if (!ok) { setPhase('ready'); toast('拉得太浅了，再往下拉一些', 1200); return; }
    Audio.release(G.pull); vibe(Math.round(20 + G.pull * 40));
    G.lastPull = G.pull; store.set('lastPull', G.pull); G.trail.length = 0;
    setPhase('flight');
  }

  // keyboard
  let spaceDown = false, spaceT = 0;
  window.addEventListener('keydown', e => {
    if (!document.querySelector('.sheet:not(.hidden)') || e.key === 'Escape') {
      if (e.key === 'Escape') { hideAll(); return; }
      if (e.code === 'Space') {
        e.preventDefault(); Audio.init();
        if (G.phase === 'ready' && !spaceDown) { spaceDown = true; spaceT = 0; G.pull = 0; setPhase('pull'); G.pullPointer = 'kbd'; Audio.tensionStart(); }
      } else if (e.key === 'Enter') { Audio.init(); pressStart(); }
      else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') changeBet(1);
      else if (e.key === 'ArrowDown' || e.key === '-') changeBet(-1);
    }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'Space' && spaceDown) { spaceDown = false; if (G.phase === 'pull' && G.pullPointer === 'kbd') { G.pullPointer = null; Audio.tensionStop(); launch(); } }
  });

  // =====================================================================
  //  UPDATE
  // =====================================================================
  let acc = 0, last = performance.now();
  const STEP = CFG.STEP_DT;
  function handleEvents(ev) {
    for (const e of ev) {
      if (e.type === 'hit') {
        const v = clamp(e.speed / 2600, 0, 1), vv = Math.pow(v, 0.8);
        const pan = (e.x / CFG.W) * 2 - 1;
        if (e.kind === 'pin') {
          const p = machine.layout.pins[e.idx];
          G.pinFlash[e.idx] = Math.min(1, 0.4 + v);
          // pitch from the nail's height, position and material: brass rings lower and longer, nickel-silver higher and drier
          const brass = p.mat === 'brass';
          const f = (1150 + (10 - Math.max(0, p.row)) * 55 + ((p.x * 7) % 40) * 3 + (p.row < 0 ? 260 : 0)) * (brass ? 0.86 : 1.1);
          Audio.metal(f, vv, (brass ? 0.3 : 0.55) + v * 0.45, pan, brass ? 1.3 : 0.8);
          if (e.speed > 3000) Audio.glass(v);
          haptic(e.speed);
        } else if (e.kind === 'divider') { Audio.metal(980 + e.idx * 25, vv * 0.85, 0.75, pan, 0.6); haptic(e.speed * 0.9); }
        else if (e.kind === 'rail') { if (v > 0.12) Audio.metal(640, vv * 0.5, 0.25, pan, 1.4); }
        else if (e.kind === 'floor') { Audio.land(vv, pan); vibe(Math.round(10 + 22 * v)); }
        else if (e.kind === 'plunger') { /* release sound covers it */ }
        else { Audio.thud(vv, pan); haptic(e.speed * 0.8); }
      } else if (e.type === 'settled') {
        if (G.phase === 'flight') onSettled(e.channel);
      } else if (e.type === 'returned') {
        if (G.phase === 'flight') { S.returns = (S.returns || 0) + 1; setPhase('ready'); toast('力度不足，钢珠已退回，请重新发射', 1600); vibe(20); }
      } else if (e.type === 'nudge') {
        G.shake = 1; Audio.nudge(); vibe(60); toast('机台震动', 900);
      }
    }
  }

  let lastHaptic = 0;
  // a short buzz for a hard hit; stronger hits buzz longer, at most one every 55 ms
  function haptic(speed) {
    if (speed < 1300) return;
    const now = performance.now(); if (now - lastHaptic < 55) return; lastHaptic = now;
    vibe(speed > 2600 ? 16 : speed > 1900 ? 10 : 6);
  }
  // a mark on the ball's surface, turned by the ball's roll on the board (x right, y down, z toward the player)
  const rollP = [0.45, -0.35, 0.82];
  let lastSlip = 0;
  function turnBall(dt) {
    const b = machine.ball, u = Math.hypot(b.ux, b.uy);
    if (u < 1e-3) return;
    const kx = -b.uy / u, ky = b.ux / u, th = u * dt / CFG.ballR, co = Math.cos(th), si = Math.sin(th);
    const [x, y, z] = rollP, kp = kx * x + ky * y;
    // Rodrigues rotation about (kx, ky, 0)
    rollP[0] = x * co + (ky * z) * si + kx * kp * (1 - co);
    rollP[1] = y * co + (-kx * z) * si + ky * kp * (1 - co);
    rollP[2] = z * co + (kx * y - ky * x) * si;
    const n = Math.hypot(rollP[0], rollP[1], rollP[2]); rollP[0] /= n; rollP[1] /= n; rollP[2] /= n;
  }
  function update(dt) {
    G.t += dt; G.phaseT += dt;
    // physics: fixed step, accumulator, capped to avoid a spiral after a stall
    acc += dt; if (acc > 0.1) acc = 0.1;
    if (G.phase === 'pull') { machine.setPull(G.pull); Audio.tensionSet(G.pull); }
    if (G.phase === 'pull' && G.pullPointer === 'kbd') { spaceT += dt; G.pull = clamp(spaceT / 1.6, 0, 1); }
    while (acc >= STEP) { handleEvents(machine.step()); acc -= STEP; }

    if (G.phase === 'select') {
      const seq = G.rouletteSeq;
      while (G.rouletteStep < seq.length && G.phaseT >= seq[G.rouletteStep].t) {
        G.rouletteIdx = seq[G.rouletteStep].idx; G.rouletteStep++;
        const final = G.rouletteStep === seq.length;
        Audio.blip(G.rouletteIdx, final); if (final) vibe(25); else vibe(3);
      }
      if (G.rouletteStep >= seq.length && G.phaseT > seq[seq.length - 1].t + 0.35) beginLight();
    } else if (G.phase === 'light') {
      const step = Math.floor(G.phaseT / 0.045);
      if (step !== G.chaseStep) { G.chaseStep = step; Audio.chase(); }
      if (G.phaseT > 0.6) beginReady();
    } else if (G.phase === 'flight') {
      const b = machine.ball, sp = Math.hypot(b.vx, b.vy);
      G.trail.push({ x: b.x, y: b.y, s: sp }); if (G.trail.length > 10) G.trail.shift();
      const ru = Math.hypot(b.ux, b.uy), slipRate = (machine.slipWork - lastSlip) / Math.max(dt, 1e-3);
      Audio.rollLoop(b.x < CFG.fieldRight ? clamp(ru / 2400, 0, 1) : 0, clamp(Math.sqrt(Math.max(0, slipRate)) / 1000, 0, 1));
      // anticipation: the ball is low and over a lit channel
      const ch = Math.floor(b.x / machine.layout.channelWidth);
      G.antic = b.y > CFG.dividerTop - 70 && b.x < CFG.fieldRight && G.litSet.has(ch) ? ch : -1;
      G.anticT += dt;
      if (G.antic >= 0 && G.anticT > 0.16) { G.anticT = 0; Audio.tick(clamp((b.y - CFG.dividerTop + 70) / 150, 0, 1)); }
    } else if (G.phase === 'ready') {
      G.hint += dt;
    } else if (G.phase === 'result') {
      if (G.phaseT > 0.9) G.ballFade = Math.max(0, 1 - (G.phaseT - 0.9) * 2.5);
      if (G.phaseT > 1.7) endRound();
    }
    if (G.phase !== 'flight') { G.antic = -1; if (Audio._rl) Audio.rollLoop(0); }
    if (G.banner) { G.banner.t += dt; if (G.banner.t > 1.9) G.banner = null; }
    // decay effects
    for (let i = 0; i < G.pinFlash.length; i++) if (G.pinFlash[i] > 0) G.pinFlash[i] = Math.max(0, G.pinFlash[i] - dt * 3);
    G.shake = Math.max(0, G.shake - dt * 3); G.flash = Math.max(0, G.flash - dt * 1.6);
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i]; p.t += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.99;
      if (p.t > p.life) G.particles.splice(i, 1);
    }
    for (let i = G.floaters.length - 1; i >= 0; i--) { const f = G.floaters[i]; f.t += dt; if (f.t > 1.8) G.floaters.splice(i, 1); }
    turnBall(dt); lastSlip = machine.slipWork;
    trayStep(Math.min(dt, 1 / 30));
  }

  // =====================================================================
  //  RENDER
  // =====================================================================
  function drawBall(c, b, alpha) {
    const s = L.s, R = CFG.ballR * s;
    const x = wx(b.x), y0 = wy(b.y), y = y0 - CFG.ballR * VIEW_UP * s;
    c.save(); c.globalAlpha = alpha;
    // shadow where the ball touches the board, stretched away from the cabinet light
    const sh = c.createRadialGradient(x + R * 0.35, y0 + R * 0.5, R * 0.15, x + R * 0.35, y0 + R * 0.5, R * 1.3);
    sh.addColorStop(0, 'rgba(0,0,0,.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.beginPath(); c.ellipse(x + R * 0.35, y0 + R * 0.5, R * 1.3, R * 1.0, 0.5, 0, Math.PI * 2); c.fill();
    // body: polished steel reflecting the cabinet
    const g = c.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.05, x, y, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#eef2f7'); g.addColorStop(0.45, '#a8b1bf');
    g.addColorStop(0.7, '#4c5462'); g.addColorStop(0.88, '#2a1f3c'); g.addColorStop(1, '#8a5fb0');
    c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    c.save(); c.beginPath(); c.arc(x, y, R * 0.98, 0, Math.PI * 2); c.clip();
    // two small scuffs on the steel turn with the ball's roll, so rolling and sliding look different
    for (const sg of [1, -1]) {
      const zx = rollP[0] * sg, zy = rollP[1] * sg, zz = rollP[2] * sg;
      if (zz > 0.05) { c.fillStyle = `rgba(30,24,50,${0.55 * zz})`; c.beginPath(); c.ellipse(x + zx * R * 0.92, y + zy * R * 0.92, R * 0.17 * Math.sqrt(zz) + 0.4, R * 0.17, Math.atan2(zy, zx), 0, Math.PI * 2); c.fill(); }
    }
    // environment band (reflected LED strip) rotates with the spin about the board normal
    c.translate(x, y); c.rotate(b.angle);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = 'rgba(255,61,127,.22)'; c.fillRect(-R, R * 0.25, R * 2, R * 0.16);
    c.fillStyle = 'rgba(62,242,255,.16)'; c.fillRect(-R, -R * 0.62, R * 2, R * 0.1);
    c.restore();
    c.beginPath(); c.ellipse(x - R * 0.38, y - R * 0.42, R * 0.28, R * 0.18, -0.6, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.95)'; c.fill();
    c.beginPath(); c.arc(x + R * 0.42, y + R * 0.48, R * 0.12, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.35)'; c.fill();
    c.restore();
  }

  function drawTrail(c) {
    const s = L.s, n = G.trail.length;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n - 1; i++) {
      const p = G.trail[i], k = (i + 1) / n, a = clamp((p.s - 900) / 2500, 0, 1) * k * 0.28;
      if (a <= 0.01) continue;
      c.fillStyle = `rgba(190,215,255,${a})`;
      c.beginPath(); c.arc(wx(p.x), wy(p.y) - CFG.ballR * VIEW_UP * s, CFG.ballR * s * (0.45 + 0.5 * k), 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  // v4: a faint inlaid ring around each nail rosette (the windmills are gone)
  function drawRosetteRings(c) {
    const s = L.s;
    c.save();
    for (const ro of CFG.rosettes) {
      c.beginPath(); c.arc(wx(ro.x), wy(ro.y), 44 * s, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(62,242,255,.22)'; c.lineWidth = 1.5; c.stroke();
      c.beginPath(); c.arc(wx(ro.x), wy(ro.y), 41 * s, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(255,211,106,.12)'; c.lineWidth = 1; c.stroke();
    }
    c.restore();
  }

  function drawMultiplierDisplay(c) {
    const s = L.s, cx = wx(200), cy = wy(150);
    const t = G.t;
    // lamps on an arc
    const n = RULES.table.length;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (1.15 + 0.7 * i / (n - 1));
      const x = cx + Math.cos(a) * 92 * s, y = cy + Math.sin(a) * 92 * s + 22 * s;
      const m = RULES.table[i].mult;
      let on = false, final = false;
      if (G.phase === 'select') on = G.rouletteIdx === i;
      else if (G.mult === m) { on = true; final = true; }
      const r = 17 * s;
      c.beginPath(); c.arc(x, y, r + 3 * s, 0, Math.PI * 2); c.fillStyle = '#0a0614'; c.fill();
      c.lineWidth = 1.5; c.strokeStyle = on ? '#ffd36a' : 'rgba(255,211,106,.35)'; c.stroke();
      if (on) {
        const pulse = final ? 0.75 + 0.25 * Math.sin(t * 10) : 1;
        const g = c.createRadialGradient(x, y, 1, x, y, r * 2.2);
        g.addColorStop(0, `rgba(255,220,120,${0.9 * pulse})`); g.addColorStop(0.45, `rgba(255,61,127,${0.45 * pulse})`); g.addColorStop(1, 'rgba(255,61,127,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.2, 0, Math.PI * 2); c.fill();
      }
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
      const lg = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      if (on) { lg.addColorStop(0, '#fff7d6'); lg.addColorStop(0.6, '#ffb02e'); lg.addColorStop(1, '#c2410c'); }
      else { lg.addColorStop(0, '#3a2a55'); lg.addColorStop(1, '#160d26'); }
      c.fillStyle = lg; c.fill();
      c.fillStyle = on ? '#3a1200' : 'rgba(255,211,106,.55)';
      c.font = `900 ${Math.round(13 * s)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(m + '×', x, y + 0.5);
    }
    c.textBaseline = 'alphabetic';
    // central readout
    const big = G.mult ? G.mult + '×' : (G.phase === 'select' && G.rouletteIdx >= 0 ? RULES.table[G.rouletteIdx].mult + '×' : '——');
    c.textAlign = 'center';
    c.font = `900 ${Math.round(40 * s)}px ${FONT}`;
    const tg = c.createLinearGradient(0, cy, 0, cy + 44 * s); tg.addColorStop(0, '#fff6d5'); tg.addColorStop(0.6, '#ffd36a'); tg.addColorStop(1, '#ff7a2e');
    c.fillStyle = 'rgba(255,61,127,.35)'; c.fillText(big, cx, cy + 44 * s + 2);
    c.fillStyle = tg; c.fillText(big, cx, cy + 42 * s);
    c.font = `700 ${Math.round(10 * s)}px ${FONT}`; c.fillStyle = 'rgba(62,242,255,.75)';
    let caption = '倍率';
    if (G.phase === 'idle') caption = '按「开始」抽取倍率';
    else if (G.phase === 'select') caption = '倍率抽取中…';
    else if (G.phase === 'ready' || G.phase === 'pull') caption = `${G.lit.length} 个槽亮灯 · 命中得 ${S.bet * G.mult}`;
    else if (G.phase === 'flight') caption = '钢珠飞行中';
    else if (G.phase === 'result') caption = G.lastResult ? `命中！+${G.winAmount}` : '未命中';
    c.fillText(caption, cx, cy + 60 * s);
  }

  function drawRailLights(c) {
    // LED dots along the gold rail, chasing
    const s = L.s, n = 40, t = G.t;
    const speed = G.phase === 'flight' ? 22 : G.phase === 'select' ? 30 : 7;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + Math.PI * i / n;
      const xw = 200 + Math.cos(a) * 193.5, yw = 200 + Math.sin(a) * 193.5 - 12 * VIEW_UP;
      const x = px(xw, yw) + SHX, y = py(yw) + SHY;
      const ph = (i - t * speed) % 8; const on = (ph + 8) % 8 < 2.2;
      const col = G.phase === 'result' && G.lastResult ? (i % 2 ? '#ffd36a' : '#ff3d7f') : (i % 3 === 0 ? '#ff3d7f' : i % 3 === 1 ? '#3ef2ff' : '#ffd36a');
      c.beginPath(); c.arc(x, y, (on ? 2.2 : 1.3) * s + 0.4, 0, Math.PI * 2);
      c.fillStyle = on ? col : 'rgba(255,255,255,.12)'; c.fill();
    }
  }

  function drawChannels(c) {
    const s = L.s, cwW = machine.layout.channelWidth, t = G.t;
    for (let i = 0; i < 12; i++) {
      const x0 = wx(i * cwW + 2.5), w = (cwW - 5) * s;
      const yTop = wy(CFG.dividerTop + 2), h = (CFG.floorY - CFG.dividerTop - 2) * s;
      let lit = G.litSet.has(i);
      let chase = false;
      if (G.phase === 'light') chase = (G.chaseStep % 12) === i || (G.chaseStep * 7 % 12) === i;
      const winning = G.phase === 'result' && G.lastResult && G.resultChannel === i;
      if (lit || chase || winning) {
        const near = G.antic === i;
        const pulse = winning ? 0.6 + 0.4 * Math.sin(t * 18) : near ? 1.15 + 0.35 * Math.sin(t * 30) : lit ? 0.7 + 0.3 * Math.sin(t * 5 + i) : 0.8;
        const col = winning ? '255,211,106' : G.mult >= 8 ? '255,61,127' : G.mult >= 6 ? '255,140,60' : '62,242,255';
        const g = c.createLinearGradient(0, yTop, 0, yTop + h);
        g.addColorStop(0, `rgba(${col},${0.05 * pulse})`); g.addColorStop(1, `rgba(${col},${0.55 * pulse})`);
        c.fillStyle = g; c.fillRect(x0, yTop, w, h);
        // light spill upward
        const g2 = c.createRadialGradient(x0 + w / 2, yTop + h, 1, x0 + w / 2, yTop + h, 70 * s);
        g2.addColorStop(0, `rgba(${col},${0.35 * pulse})`); g2.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g2; c.fillRect(x0 - 30 * s, yTop - 40 * s, w + 60 * s, h + 40 * s);
        // LED bar at channel bottom
        c.fillStyle = `rgba(${col},${0.9 * pulse})`; c.fillRect(x0 + 2, wy(CFG.floorY - 3), w - 4, 2.5 * s);
        if (lit && G.mult) {
          c.fillStyle = '#fff'; c.font = `900 ${Math.round(9.5 * s)}px ${FONT}`; c.textAlign = 'center';
          c.fillText(G.mult + '×', x0 + w / 2, yTop + 16 * s);
        }
      } else {
        c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(x0 + 2, wy(CFG.floorY - 3), w - 4, 2 * s);
      }
    }
  }

  function drawPinFlashes(c) {
    const s = L.s, pins = machine.layout.pins;
    for (let i = 0; i < pins.length; i++) {
      const f = G.pinFlash[i]; if (f <= 0.01) continue;
      atY(c, pins[i].y, () => {
        c.save(); c.globalCompositeOperation = 'lighter';
        const x = wx(pins[i].x), y = wy(pins[i].y) - 14 * VIEW_UP * s, r = ((pins[i].r || 3) + 2 + 9 * f) * s;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,240,200,${0.9 * f})`); g.addColorStop(0.4, `rgba(255,61,127,${0.45 * f})`); g.addColorStop(1, 'rgba(255,61,127,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        c.restore();
      });
    }
  }

  function drawPlunger(c) {
    const s = L.s, pl = machine.plunger;
    const face = CFG.plungerRestY + pl.c;
    const x0 = wx(377), w = 21 * s;
    // spring coils between the face and the housing
    const springTop = wy(face + 6), springBot = wy(772);
    const coils = 9;
    c.save();
    c.beginPath(); c.rect(wx(375), wy(face), 25 * s, (772 - face) * s); c.clip();
    c.lineWidth = 2 * s; c.strokeStyle = '#c6ccd6';
    c.beginPath();
    for (let i = 0; i <= coils * 2; i++) {
      const yy = lerp(springTop, springBot, i / (coils * 2));
      const xx = i % 2 ? x0 + w - 3 * s : x0 + 3 * s;
      if (i === 0) c.moveTo(xx, yy); else c.lineTo(xx, yy);
    }
    c.stroke();
    c.restore();
    // plunger head
    const hg = c.createLinearGradient(x0, 0, x0 + w, 0);
    hg.addColorStop(0, '#3a414d'); hg.addColorStop(0.3, '#f2f5fa'); hg.addColorStop(0.6, '#9aa4b3'); hg.addColorStop(1, '#2d333d');
    c.fillStyle = hg; roundRect(c, x0, wy(face), w, 6 * s, 2 * s); c.fill();
    c.fillStyle = '#ff3d7f'; c.fillRect(x0 + 2, wy(face) + 6 * s, w - 4, 1.5 * s);
    // power gauge next to the lane
    if (G.phase === 'pull' || G.phase === 'ready') {
      const gx = wx(366), gy0 = wy(650), gh = 100 * s;
      c.fillStyle = 'rgba(0,0,0,.55)'; roundRect(c, gx - 4 * s, gy0 - gh, 5 * s, gh, 2 * s); c.fill();
      const p = G.phase === 'pull' ? G.pull : 0;
      const th = CFG.pullKnee || 0.25; // below this the spring only takes up slack
      c.fillStyle = 'rgba(255,90,90,.35)'; c.fillRect(gx - 4 * s, gy0 - gh * th, 5 * s, gh * th);
      const g = c.createLinearGradient(0, gy0, 0, gy0 - gh); g.addColorStop(0, '#3ef2ff'); g.addColorStop(0.6, '#ffd36a'); g.addColorStop(1, '#ff3d7f');
      c.fillStyle = g; c.fillRect(gx - 4 * s, gy0 - gh * p, 5 * s, gh * p);
      if (G.lastPull != null) { // last shot's pull, so a good shot can be repeated
        const ly = gy0 - gh * G.lastPull;
        c.fillStyle = '#ffffff'; c.fillRect(gx - 7 * s, ly - 1, 11 * s, 2);
        if (G.phase === 'ready') { c.font = `700 ${Math.round(9 * s)}px ${FONT}`; c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText('上次 ' + Math.round(G.lastPull * 100) + '%', gx - 9 * s, ly + 3 * s); }
      }
      if (G.phase === 'pull') {
        c.font = `800 ${Math.round(11 * s)}px ${FONT}`; c.textAlign = 'right'; c.fillStyle = p < th ? '#ff8a8a' : '#ffd36a';
        c.fillText(Math.round(p * 100) + '%', gx - 7 * s, gy0 - gh * p + 4 * s);
      }
    }
  }

  function drawGate(c) {
    const s = L.s;
    const g = machine.layout.segs.find(q => q.kind === 'gate');
    if (!g) return;
    const open = !machine.gateArmed && G.phase === 'flight';
    // compact one-way flap hinged at the cabinet wall; it lifts while the ball comes up the lane
    c.save(); c.lineCap = 'round';
    c.translate(wx(g.x1), wy(g.y1) - 12 * VIEW_UP * s);
    const ang = Math.atan2(g.y2 - g.y1, g.x2 - g.x1) + (open ? 0.9 : 0);
    const len = Math.hypot(g.x1 - g.x2, g.y1 - g.y2) * s;
    c.rotate(ang);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(len, 0);
    c.lineWidth = 6 * s; c.strokeStyle = 'rgba(0,0,0,.5)'; c.stroke();
    c.lineWidth = 4 * s; c.strokeStyle = chromeGrad(c, 0, -3, 0, 3); c.stroke();
    c.lineWidth = 1; c.strokeStyle = '#ffd36a'; c.stroke();
    const hg = c.createRadialGradient(-1 * s, -1 * s, 0, 0, 0, 4 * s); hg.addColorStop(0, '#fff2c0'); hg.addColorStop(1, '#8a5a12');
    c.beginPath(); c.arc(0, 0, 3.6 * s, 0, Math.PI * 2); c.fillStyle = hg; c.fill();
    c.restore();
  }

  function drawTop(c) {
    const cx = L.cx, cw = L.cw, top = L.top;
    // title
    c.textAlign = 'center';
    const ts = Math.min(22, cw * 0.06);
    c.font = `900 ${ts}px ${FONT}`;
    const tg = c.createLinearGradient(0, top + 8, 0, top + 32); tg.addColorStop(0, '#fff6d5'); tg.addColorStop(0.55, '#ffd36a'); tg.addColorStop(1, '#ff8a2e');
    c.fillStyle = 'rgba(255,61,127,.45)'; c.fillText('弹珠狂潮', cx + cw / 2, top + 29);
    c.fillStyle = tg; c.fillText('弹珠狂潮', cx + cw / 2, top + 28);
    // icon buttons
    const icon = (b, draw, on) => {
      roundRect(c, b.x, b.y, b.w, b.h, 9); c.fillStyle = 'rgba(255,255,255,.06)'; c.fill();
      c.strokeStyle = 'rgba(255,211,106,.35)'; c.lineWidth = 1; c.stroke();
      c.save(); c.translate(b.x + b.w / 2, b.y + b.h / 2); c.strokeStyle = c.fillStyle = on === false ? 'rgba(255,255,255,.35)' : '#ffd36a'; c.lineWidth = 1.8; draw(); c.restore();
    };
    icon(L.btnMenu, () => { for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(-8, i * 5); c.lineTo(8, i * 5); c.stroke(); } });
    icon(L.btnSound, () => {
      c.beginPath(); c.moveTo(-8, -3); c.lineTo(-4, -3); c.lineTo(1, -7); c.lineTo(1, 7); c.lineTo(-4, 3); c.lineTo(-8, 3); c.closePath(); c.fill();
      if (settings.sound) { c.beginPath(); c.arc(2, 0, 5, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(2, 0, 8.5, -0.9, 0.9); c.stroke(); }
      else { c.beginPath(); c.moveTo(4, -4); c.lineTo(10, 4); c.moveTo(10, -4); c.lineTo(4, 4); c.stroke(); }
    }, settings.sound);
    icon(L.btnVibe, () => {
      roundRect(c, -4, -8, 8, 16, 2); c.stroke();
      if (settings.vibe) { c.beginPath(); c.moveTo(-8, -4); c.lineTo(-6.5, 0); c.lineTo(-8, 4); c.moveTo(8, -4); c.lineTo(6.5, 0); c.lineTo(8, 4); c.stroke(); }
    }, settings.vibe);
    // LED row
    const ly = L.led.y, lh = L.led.h, pad = 10;
    const avail = cw - pad * 2 - 12;
    const w1 = avail * 0.40, w2 = avail * 0.28, w3 = avail * 0.32;
    drawLED(c, '弹珠', String(S.balance), 6, cx + pad, ly, w1, lh, 'rgba(255,211,106,1)', 'bal');
    drawLED(c, '本局投入', String(G.phase === 'idle' ? S.bet : (S.pending || S.bet)), 3, cx + pad + w1 + 6, ly, w2, lh, 'rgba(62,242,255,1)', 'bet');
    drawLED(c, '倍率', G.mult ? String(G.mult) : '--', 2, cx + pad + w1 + w2 + 12, ly, w3, lh, 'rgba(255,61,127,1)', 'mult');
    // small stats line
    const net = S.balance + (S.pending || 0) - S.start;
    c.font = `700 ${Math.min(11.5, cw * 0.029)}px ${FONT}`; c.textAlign = 'center';
    const sy = ly + lh + 13;
    const parts = [['盈亏', fmtSigned(net), net >= 0 ? '#4dffa6' : '#ff6b8f'], ['最高', String(S.peak), '#ffd36a'], ['发射', String(S.launches), '#3ef2ff']];
    parts.forEach((p, i) => {
      const xx = cx + cw * (i + 0.5) / 3;
      c.fillStyle = 'rgba(200,190,230,.75)'; c.textAlign = 'right'; c.fillText(p[0] + ' ', xx, sy);
      c.fillStyle = p[2]; c.textAlign = 'left'; c.fillText(p[1], xx, sy);
    });
  }

  function drawButton(c, b, label, opt) {
    opt = opt || {};
    const down = opt.down, enabled = opt.enabled !== false;
    const y = b.y + (down ? 2 : 0);
    c.save();
    if (!enabled) c.globalAlpha = 0.4;
    roundRect(c, b.x, b.y + 4, b.w, b.h, opt.r || 12); c.fillStyle = opt.base || '#0b0716'; c.fill();
    roundRect(c, b.x, y, b.w, b.h, opt.r || 12);
    const g = c.createLinearGradient(0, y, 0, y + b.h);
    (opt.colors || ['#3a2a62', '#1d1438']).forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
    c.fillStyle = g; c.fill();
    c.strokeStyle = opt.stroke || 'rgba(255,255,255,.18)'; c.lineWidth = 1.2; c.stroke();
    // gloss
    roundRect(c, b.x + 3, y + 2, b.w - 6, b.h * 0.42, (opt.r || 12) - 3); c.fillStyle = 'rgba(255,255,255,.14)'; c.fill();
    c.fillStyle = opt.text || '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${opt.size || 18}px ${FONT}`; c.fillText(label, b.x + b.w / 2, y + b.h / 2 + 1);
    if (opt.sub) { c.font = `700 ${Math.round((opt.size || 18) * 0.48)}px ${FONT}`; c.globalAlpha *= 0.8; c.fillText(opt.sub, b.x + b.w / 2, y + b.h * 0.8); }
    c.textBaseline = 'alphabetic';
    c.restore();
  }

  function drawDeck(c) {
    const idle = G.phase === 'idle';
    drawButton(c, L.btnMinus, '－', { enabled: idle && S.bet > RULES.minBet, down: pressed.minus, size: 22, r: 24 });
    drawButton(c, L.btnPlus, '＋', { enabled: idle && S.bet < maxBet(), down: pressed.plus, size: 22, r: 24 });
    // bet LED
    const bb = L.betBox;
    roundRect(c, bb.x, bb.y, bb.w, bb.h, 9); c.fillStyle = '#05040a'; c.fill(); c.strokeStyle = 'rgba(62,242,255,.3)'; c.lineWidth = 1; c.stroke();
    const img = ledImage(String(G.phase === 'idle' ? S.bet : (S.pending || S.bet)), 3, bb.h * 0.42, 'rgba(62,242,255,1)', 'bet2');
    const iw = img.width / DPR, ih = img.height / DPR;
    c.drawImage(img, bb.x + (bb.w - iw) / 2, bb.y + bb.h * 0.38 - ih / 2 + 4, iw, ih);
    c.fillStyle = 'rgba(200,190,230,.75)'; c.font = `700 ${Math.min(10.5, bb.w * 0.16)}px ${FONT}`; c.textAlign = 'center';
    c.fillText(idle ? '投入 · 点按最大' : '本局投入', bb.x + bb.w / 2, bb.y + bb.h - 6);
    // START
    const glow = idle ? 0.6 + 0.4 * Math.sin(G.t * 4) : 0;
    if (idle) {
      c.save(); c.globalCompositeOperation = 'lighter';
      const sb = L.btnStart;
      const g = c.createRadialGradient(sb.x + sb.w / 2, sb.y + sb.h / 2, 5, sb.x + sb.w / 2, sb.y + sb.h / 2, sb.w * 0.8);
      g.addColorStop(0, `rgba(255,80,120,${0.35 * glow})`); g.addColorStop(1, 'rgba(255,80,120,0)');
      c.fillStyle = g; c.fillRect(sb.x - sb.w * 0.3, sb.y - sb.h * 0.6, sb.w * 1.6, sb.h * 2.2); c.restore();
    }
    const label = G.phase === 'idle' ? '开始' : G.phase === 'select' || G.phase === 'light' ? '抽取中' : G.phase === 'ready' || G.phase === 'pull' ? '请拉杆' : G.phase === 'over' ? '结束' : '进行中';
    drawButton(c, L.btnStart, label, { enabled: idle, down: pressed.start, size: Math.min(24, L.btnStart.w * 0.2), colors: ['#ff6f9a', '#ff2a60', '#b0103d'], base: '#5a0620', stroke: 'rgba(255,220,230,.7)', r: 18, sub: idle ? 'START' : '' });
    // plunger knob in its slot
    const k = L.knob;
    roundRect(c, k.x + k.w * 0.32, k.y + 4, k.w * 0.36, k.h - 8, k.w * 0.18); c.fillStyle = '#05040a'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.stroke();
    const pull = G.phase === 'pull' ? G.pull : machine.plunger.c / CFG.plungerMaxPull;
    const kr = Math.min(k.w * 0.42, 24);
    const ky = k.y + kr + 2 + pull * (k.h - kr * 2 - 4);
    const ready = G.phase === 'ready';
    if (ready) { // invite to pull
      const a = 0.5 + 0.5 * Math.sin(G.t * 5);
      c.fillStyle = `rgba(62,242,255,${0.5 * a})`; c.font = `900 ${Math.round(kr * 0.8)}px ${FONT}`; c.textAlign = 'center';
      const off = (G.t * 30) % 14;
      c.fillText('▼', k.x + k.w / 2, k.y + k.h - 6 - 14 + off);
    }
    const kg = c.createRadialGradient(k.x + k.w / 2 - kr * 0.35, ky - kr * 0.35, 1, k.x + k.w / 2, ky, kr);
    kg.addColorStop(0, '#ffffff'); kg.addColorStop(0.35, '#ff7aa5'); kg.addColorStop(0.8, '#c0144a'); kg.addColorStop(1, '#4a0418');
    c.beginPath(); c.arc(k.x + k.w / 2 + 1.5, ky + 3, kr, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.5)'; c.fill();
    c.beginPath(); c.arc(k.x + k.w / 2, ky, kr, 0, Math.PI * 2); c.fillStyle = kg; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,220,230,.7)'; c.stroke();
    c.fillStyle = '#fff'; c.font = `900 ${Math.round(kr * 0.55)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('发射', k.x + k.w / 2, ky + 1); c.textBaseline = 'alphabetic';
  }

  function drawOverlays(c) {
    const s = L.s;
    // particles
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const p of G.particles) {
      const a = 1 - p.t / p.life;
      c.fillStyle = p.col; c.globalAlpha = a;
      c.beginPath(); c.arc(px(p.x, p.y), py(p.y), p.r * s, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // floating win text
    for (const f of G.floaters) {
      const a = f.t < 1.2 ? 1 : 1 - (f.t - 1.2) / 0.6;
      const yy = py(f.y) - easeOut(Math.min(1, f.t / 0.8)) * 60 * s;
      const sz = (f.big ? 34 : f.miss ? 20 : 26) * s * (1 + 0.25 * Math.max(0, 1 - f.t * 4));
      c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.font = `900 ${Math.round(sz)}px ${FONT}`;
      c.lineWidth = 4; c.strokeStyle = 'rgba(60,0,30,.8)'; c.strokeText(f.text, px(clamp(f.x, 40, 330), f.y), yy);
      const g = c.createLinearGradient(0, yy - sz, 0, yy); if (f.miss) { g.addColorStop(0, '#e8fbff'); g.addColorStop(1, '#3ef2ff'); } else { g.addColorStop(0, '#fffbe8'); g.addColorStop(1, '#ffb02e'); }
      c.fillStyle = g; c.fillText(f.text, px(clamp(f.x, 40, 330), f.y), yy); c.restore();
    }
    // big win banner
    if (G.banner) {
      const b = G.banner, k = easeOut(Math.min(1, b.t / 0.35)), a = b.t > 1.5 ? 1 - (b.t - 1.5) / 0.4 : 1;
      const tx = px(186, 470), ty = py(470);
      c.save(); c.globalAlpha = clamp(a, 0, 1); c.translate(tx, ty); c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); c.textAlign = 'center';
      c.font = `900 ${Math.round(52 * s)}px ${FONT}`;
      c.lineWidth = 6; c.strokeStyle = 'rgba(80,0,40,.85)'; c.strokeText(b.text, 0, 0);
      const g = c.createLinearGradient(0, -50 * s, 0, 0); g.addColorStop(0, '#fff6d5'); g.addColorStop(0.6, '#ffd36a'); g.addColorStop(1, '#ff7a2e');
      c.fillStyle = g; c.fillText(b.text, 0, 0);
      c.font = `900 ${Math.round(24 * s)}px ${FONT}`; c.fillStyle = '#3ef2ff'; c.strokeText(b.sub, 0, 34 * s); c.fillText(b.sub, 0, 34 * s);
      c.restore();
    }
    if ((G.phase === 'select' && G.phaseT > 0.5) || (G.phase === 'result' && G.phaseT > 0.5)) {
      c.save(); c.globalAlpha = 0.55; c.textAlign = 'center'; c.font = `700 ${Math.round(10 * s + 2)}px ${FONT}`; c.fillStyle = '#c8bfe6';
      c.fillText(G.phase === 'select' ? '点按棋盘可跳过' : '点按继续', px(186, 612), py(612)); c.restore();
    }
    // pull hint
    if (G.phase === 'ready' && G.hint > 0.4) {
      const a = Math.min(1, (G.hint - 0.4) * 3) * (0.75 + 0.25 * Math.sin(G.t * 4));
      c.save(); c.globalAlpha = a; c.textAlign = 'center';
      c.font = `900 ${Math.round(15 * s + 3)}px ${FONT}`;
      const tx = px(186, 610), ty = py(610);
      roundRect(c, tx - 92 * s - 20, ty - 18 * s - 8, 184 * s + 40, 26 * s + 14, 14); c.fillStyle = 'rgba(10,5,22,.75)'; c.fill();
      c.strokeStyle = 'rgba(62,242,255,.6)'; c.lineWidth = 1; c.stroke();
      c.fillStyle = '#3ef2ff'; c.fillText('按住下方向下拉，松手发射', tx, ty);
      c.restore();
    }
  }

  function render() {
    const c = ctx;
    SHX = SHY = 0;
    if (G.shake > 0 && !RM) { SHX = (Math.random() - 0.5) * 4 * G.shake; SHY = (Math.random() - 0.5) * 4 * G.shake; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (SHX || SHY) { c.fillStyle = '#05030a'; c.fillRect(0, 0, cv.width, cv.height); }
    c.drawImage(staticCv, Math.round(SHX * DPR), Math.round(SHY * DPR));
    // moving parts of the board, clipped to the board outline
    c.save();
    c.setTransform(DPR, 0, 0, DPR, DPR * SHX, DPR * SHY); c.clip(L.clip);
    atY(c, 150, () => drawMultiplierDisplay(c));
    atY(c, 670, () => drawChannels(c));
    drawPinFlashes(c);
    atY(c, 226, () => drawGate(c));
    atY(c, 745, () => drawTray(c));
    atY(c, 700, () => drawPlunger(c));
    const by = machine.ball.y;
    atY(c, by, () => { if (G.phase === 'flight') drawTrail(c); if (G.phase !== 'over') drawBall(c, machine.ball, G.ballFade); });
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawRailLights(c);
    c.restore();
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawTop(c);
    drawOverlays(c);
    if (G.flash > 0) { c.fillStyle = `rgba(255,220,150,${G.flash * (RM ? 0.08 : 0.18)})`; c.fillRect(0, 0, VW, VH); }
    drawDeck(c);
  }

  // =====================================================================
  //  LOOP
  // =====================================================================
  let slowFrames = 0, fastFrames = 0;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    // adaptive resolution: drop the canvas density if the device can't keep up
    if (dt > 0.026 && dt < 0.25) slowFrames++; else fastFrames++;
    if (fastFrames + slowFrames >= 120) {
      if (slowFrames > 40 && dprCap > 1.25) { dprCap = Math.max(1.25, Math.min(dprCap, DPR) - 0.5); layout(); }
      slowFrames = fastFrames = 0;
    }
    if (dt > 0.25) dt = 0.25;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { clearTimeout(layout._t); layout._t = setTimeout(layout, 60); });
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { saveSession(); Audio.tensionStop(); if (G.phase === 'pull') { G.pullPointer = null; setPhase('ready'); } } last = performance.now(); });

  G.lastPull = store.get('lastPull', null);
  try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { G.dlApi = d || null; }).catch(() => { }); } catch (e) { }
  layout();
  initTray();
  if (S.launches > 0) setTimeout(() => toast(`继续上次对局：${S.balance} 颗弹珠`, 1800), 300);
  requestAnimationFrame(t => { last = t; frame(t); });

  // test hook (used by the headless browser check)
  window.__marbleRush = { G, machine, get S() { return S; }, pressStart, trayState() { return { live: trayLive(), heap: trayHeap(), bodies: tray.length, inserting: T.insert, pour: T.pour, gate: +T.gate.toFixed(2) }; }, trayPayout, launchWith(p) { if (G.phase === 'ready') { G.pull = p; launch(); } } };
})();
