/*
 * Marble Rush — game, rendering, audio, input
 * Needs physics.js (MarblePhysics) and rules.js (MarbleRules) loaded first.
 */
(function () {
  'use strict';
  const PHY = window.MarblePhysics, RULES = window.MarbleRules, BANK = window.MarbleBank;
  const CFG = PHY.CFG;
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC","Noto Sans SC",system-ui,sans-serif';
  const LS = 'marbleRush.v1.';
  const VIEW_H = 772;            // world rows shown (board + tray)
  const TRAY_Y = 720;            // tray top in world units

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
  const settings = Object.assign({ sound: true, vibe: true, paySpeed: 1, autoSwap: true, script: 'simp', hand: 'right', insertMode: 'auto', look: 'classic', machine: 'standard', autoPower: 0.5, autoCount: 20 }, store.get('settings', {}));
  RULES.setMachine(settings.machine);   // v7: the chosen machine's multiplier table

  // =====================================================================
  //  AUDIO — everything synthesized with Web Audio, no files
  // =====================================================================
  // ---- Simplified / Traditional switch (stage 3): a character map for every character the game uses ----
  const S2T = {"简": "簡", "与": "與", "两": "兩", "个": "個", "为": "為", "乐": "樂", "买": "買", "亏": "虧", "产": "產", "们": "們", "价": "價", "会": "會", "体": "體", "侧": "側", "储": "儲", "关": "關", "写": "寫", "决": "決", "准": "準", "动": "動", "励": "勵", "单": "單", "历": "歷", "压": "壓", "双": "雙", "发": "發", "变": "變", "后": "後", "图": "圖", "备": "備", "复": "復", "奖": "獎", "娱": "娛", "实": "實", "对": "對", "属": "屬", "带": "帶", "并": "並", "异": "異", "弃": "棄", "弹": "彈", "强": "強", "当": "當", "录": "錄", "戏": "戲", "战": "戰", "择": "擇", "拟": "擬", "换": "換", "据": "據", "数": "數", "无": "無", "时": "時", "机": "機", "条": "條", "来": "來", "标": "標", "没": "沒", "浅": "淺", "游": "遊", "滚": "滾", "满": "滿", "灯": "燈", "点": "點", "现": "現", "盘": "盤", "竖": "豎", "篮": "籃", "约": "約", "级": "級", "纪": "紀", "纯": "純", "线": "線", "组": "組", "细": "細", "终": "終", "结": "結", "统": "統", "继": "繼", "绩": "績", "续": "續", "综": "綜", "缩": "縮", "脑": "腦", "获": "獲", "虚": "虛", "补": "補", "装": "裝", "视": "視", "认": "認", "让": "讓", "记": "記", "论": "論", "说": "說", "请": "請", "调": "調", "购": "購", "费": "費", "赢": "贏", "转": "轉", "轮": "輪", "轻": "輕", "过": "過", "还": "還", "这": "這", "进": "進", "选": "選", "里": "裡", "钉": "釘", "钢": "鋼", "铜": "銅", "键": "鍵", "长": "長", "门": "門", "间": "間", "闸": "閘", "阵": "陣", "随": "隨", "顶": "頂", "预": "預", "颗": "顆", "飞": "飛", "验": "驗", "从": "從", "总": "總", "开": "開", "车": "車", "电": "電", "画": "畫", "兑": "兌", "于": "於", "经": "經", "风": "風", "显": "顯", "质": "質", "习": "習", "练": "練", "处": "處", "启": "啟", "暂": "暫", "浏": "瀏", "绘": "繪", "编": "編", "览": "覽", "计": "計", "设": "設", "译": "譯", "试": "試", "误": "誤", "败": "敗", "载": "載", "错": "錯", "闭": "閉", "闲": "閒", "报": "報", "稳": "穩", "挑": "挑", "务": "務", "剩": "剩", "满": "滿", "连": "連", "赢": "贏", "张": "張", "额": "額", "钮": "鈕", "达": "達", "单": "單", "币": "幣", "页": "頁"};
  const T2S = {}; for (const k in S2T) T2S[S2T[k]] = k;
  const convS = (str, map) => { if (typeof str !== 'string' || !str) return str; let o = ''; for (const ch of str) o += map[ch] || ch; return o; };
  const tr = str => settings.script === 'trad' ? convS(str, S2T) : str;
  { // canvas text (LEDs, marquee, labels) goes through the switch when it is drawn
    const P = CanvasRenderingContext2D.prototype;
    for (const f of ['fillText', 'strokeText', 'measureText']) { const o = P[f]; P[f] = function (t) { const a = Array.prototype.slice.call(arguments); a[0] = tr(String(t)); return o.apply(this, a); }; }
  }
  function convertDom(root, map) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const v = convS(n.nodeValue, map); if (v !== n.nodeValue) n.nodeValue = v; }
    root.querySelectorAll && root.querySelectorAll('[title],[aria-label],[placeholder]').forEach(el => { for (const at of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(at); if (v) { const c = convS(v, map); if (c !== v) el.setAttribute(at, c); } } });
  }
  let scriptObs = null;
  function applyScript() {
    const trad = settings.script === 'trad';
    document.documentElement.lang = trad ? 'zh-Hant' : 'zh-Hans';
    document.title = convS(document.title, trad ? S2T : T2S);
    convertDom(document.body, trad ? S2T : T2S);
    if (trad && !scriptObs) {
      scriptObs = new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') { const v = convS(m.target.nodeValue, S2T); if (v !== m.target.nodeValue) m.target.nodeValue = v; } else m.addedNodes.forEach(nd => { if (nd.nodeType === 3) { const v = convS(nd.nodeValue, S2T); if (v !== nd.nodeValue) nd.nodeValue = v; } else if (nd.nodeType === 1) convertDom(nd, S2T); }); } });
      scriptObs.observe(document.body, { subtree: true, childList: true, characterData: true });
    } else if (!trad && scriptObs) { scriptObs.disconnect(); scriptObs = null; }
  }
  const BUS_NAMES = ['ball', 'marble', 'mech', 'fx'];
  // separate volumes: master, steel ball, glass marbles, machine (gates, hopper, baskets), jingles and lamps
  if (!settings.vol) settings.vol = {};
  settings.vol = Object.assign({ master: 1, ball: 1, marble: 1, mech: 1, fx: 0.8 }, settings.vol);
  if (!settings.vibeLevel) settings.vibeLevel = 'normal';
  const busGain = k => settings.vol[k] == null ? 1 : settings.vol[k];
  const Audio = {
    ctx: null, master: null, comp: null, noiseBuf: null, lastHit: 0, hitsThisFrame: 0, tension: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16; this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
      this.master = this.ctx.createGain(); this.master.gain.value = settings.sound ? 0.9 * settings.vol.master : 0;
      this.master.connect(this.comp); this.comp.connect(this.ctx.destination);
      this.bus = {}; for (const k of BUS_NAMES) { const g = this.ctx.createGain(); g.gain.value = busGain(k); g.connect(this.master); this.bus[k] = g; }
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // iOS unlock
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.master); s.start(0);
    },
    on() { return this.ctx && settings.sound && (!this.curName || busGain(this.curName) > 0.001); },
    out() { return (this.cur) || this.master; },
    setBus(k) { if (this.bus && this.bus[k]) this.bus[k].gain.setTargetAtTime(busGain(k), this.ctx.currentTime, 0.03); if (k === 'master' && this.master) this.master.gain.setTargetAtTime(settings.sound ? 0.9 * settings.vol.master : 0, this.ctx.currentTime, 0.02); },
    setEnabled(v) { if (this.master) this.master.gain.setTargetAtTime(v ? 0.9 * settings.vol.master : 0, this.ctx.currentTime, 0.02); },
    env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); },
    tone(type, f, t, a, peak, dec, dest) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); this.env(g, t, a, peak, dec);
      o.connect(g); g.connect(dest || this.out()); o.start(t); o.stop(t + a + dec + 0.05); return o;
    },
    noise(t, dur, peak, fType, fFreq, q, dest) {
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
      const f = this.ctx.createBiquadFilter(); f.type = fType; f.frequency.value = fFreq; f.Q.value = q || 1;
      const g = this.ctx.createGain(); this.env(g, t, 0.003, peak, dur);
      s.connect(f); f.connect(g); g.connect(dest || this.out()); s.start(t, Math.random()); s.stop(t + dur + 0.1);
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
      if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1) * 0.7; out.connect(p); p.connect(this.out()); } else out.connect(this.out());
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
      o.connect(f); f.connect(g); g.connect(this.out()); o.start(t);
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
      this.env(g, t, 0.002, 0.5 * (0.4 + p * 0.6), 0.22); o.connect(g); g.connect(this.out()); o.start(t); o.stop(t + 0.3);
      this.noise(t, 0.08, 0.25, 'lowpass', 1800, 0.8);
      // spring ring (boing)
      const s = c.createOscillator(), sg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      s.type = 'triangle'; s.frequency.value = 230 + p * 90; lfo.frequency.value = 26; lg.gain.value = 40;
      lfo.connect(lg); lg.connect(s.frequency);
      this.env(sg, t + 0.01, 0.003, 0.07 * (0.3 + p), 0.35); s.connect(sg); sg.connect(this.out());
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
      this.env(g, t + 0.03, 0.002, 0.05, 0.12); o.connect(g); g.connect(this.out()); o.start(t + 0.03); o.stop(t + 0.2);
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
      o.connect(f); f.connect(g); g.connect(this.out()); o.start(t); o.stop(t + dur + 0.25);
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
      s.connect(f); f.connect(g); g.connect(this.out()); s.start(t); lfo.start(t); s.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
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
      this.env(g, t, 0.002, 0.12 + 0.25 * v, 0.14); o.connect(g); g.connect(this.out()); o.start(t); o.stop(t + 0.2);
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
        s.connect(f); f.connect(g); g.connect(this.out()); s.start();
        this._rl = { f, g };
      }
      const t = this.ctx.currentTime, lv = settings.sound ? level : 0;
      const sc = settings.sound ? scrub : 0;
      this._rl.g.gain.setTargetAtTime(0.055 * lv + 0.035 * sc * lv, t, 0.05);
      this._rl.f.frequency.setTargetAtTime(380 + 1100 * lv + 1600 * sc, t, 0.05);
    },

    // ---- v6 stage 3: sounds of the new mechanical parts ----
    // a basket tipped into the loading cup: a pour of glass marbles, rate follows how many fall per second
    pourBurst(n) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < Math.min(n, 4); i++) {
        const dt = Math.random() * 0.05;
        const f = 2600 + Math.random() * 2200;
        this.tone('sine', f, t + dt, 0.0006, 0.025 + Math.random() * 0.02, 0.02);
        this.tone('sine', f * 1.47, t + dt, 0.0006, 0.01, 0.012);
      }
      this.noise(t, 0.06, 0.015 + 0.006 * Math.min(n, 4), 'bandpass', 3400, 1.4);
    },
    // a marble rattling down the clear guide chute: hollow plastic knocks that fall in pitch
    chute() {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      if (t - (this._ch || 0) < 0.045) return; this._ch = t;
      for (let i = 0; i < 3; i++) this.tone('triangle', 1300 - i * 260 + Math.random() * 120, t + i * 0.05, 0.001, 0.018, 0.035);
      this.noise(t, 0.04, 0.012, 'bandpass', 1500, 2.5);
    },
    // a marble landing on the pile in a plastic basket: a dull tick plus a small glass click
    basketLand(n) {
      if (!this.on()) return;
      const t = this.ctx.currentTime;
      if (t - (this._bl || 0) < 0.04) return; this._bl = t;
      const fill = clamp(n / 300, 0, 1);
      this.tone('sine', 420 + 220 * fill, t, 0.001, 0.035, 0.05);
      this.tone('sine', 3000 + Math.random() * 1500, t + 0.004, 0.0006, 0.02 + 0.02 * fill, 0.02);
    },
    // the full basket slides along the steel shelf; the empty one drops into place
    basketSwap() {
      if (!this.on()) return;
      const t = this.ctx.currentTime, c = this.ctx;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(600, t + 0.7); f.Q.value = 1.6;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.06); g.gain.setValueAtTime(0.05, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      s.connect(f); f.connect(g); g.connect(this.out()); s.start(t); s.stop(t + 0.8);
      this.tone('sine', 180, t + 0.8, 0.002, 0.12, 0.12);              // the empty basket set down
      this.noise(t + 0.8, 0.05, 0.05, 'lowpass', 900, 0.8);
      this.tone('square', 700, t + 0.95, 0.001, 0.012, 0.03);          // the chute flap clicks back
    },
    // the steel ball drops through the channel hole and runs back behind the board, then is lifted into the lane
    recycle() {
      if (!this.on()) return;
      const t = this.ctx.currentTime, c = this.ctx;
      this.metal(760, 0.25, 0.4, 0.2, 1.2);
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 0.7;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.15); g.gain.exponentialRampToValueAtTime(0.04, t + 0.3); g.gain.setValueAtTime(0.04, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      s.connect(f); f.connect(g); g.connect(this.out()); s.start(t + 0.15); s.stop(t + 0.9);
      this.tone('sine', 240, t + 0.95, 0.002, 0.08, 0.1);               // ball seats on the plunger tip
    },
    // power switch: relay clunk, transformer hum rising, lamps warming
    power(on) {
      if (!this.ctx || !settings.sound) return;
      const t = this.ctx.currentTime;
      this.tone('sine', on ? 95 : 70, t, 0.002, 0.18, 0.12);
      this.noise(t, 0.04, 0.12, 'lowpass', 900, 0.8);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 100;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.025, t + (on ? 0.6 : 0.05)); g.gain.exponentialRampToValueAtTime(0.0001, t + (on ? 1.4 : 0.6));
      o.connect(f); f.connect(g); g.connect(this.out()); o.start(t); o.stop(t + 1.5);
    },
    nudge() { if (this.on()) { const t = this.ctx.currentTime; this.tone('sawtooth', 70, t, 0.01, 0.1, 0.3); this.noise(t, 0.3, 0.06, 'lowpass', 300, 1); } },
    click() { if (this.on()) { const t = this.ctx.currentTime; this.tone('square', 1800, t, 0.001, 0.03, 0.03); this.noise(t, 0.02, 0.04, 'highpass', 3000, 1); } }
  };


  { // every sound goes out through its material's bus, so each volume slider controls one family of sounds
    const MAP = { metal: 'ball', thud: 'ball', tensionStart: 'ball', tensionSet: 'ball', release: 'ball', land: 'ball', glass: 'ball', rollLoop: 'ball', nudge: 'ball',
      marbleClick: 'marble', slotDrop: 'marble', roll: 'marble', pourBurst: 'marble', chute: 'marble', basketLand: 'marble',
      gate: 'mech', hopper: 'mech', click: 'mech', basketSwap: 'mech', recycle: 'mech', power: 'mech', tick: 'mech',
      blip: 'fx', ledOn: 'fx', chase: 'fx', win: 'fx', lose: 'fx', nearMiss: 'fx' };
    for (const k in MAP) {
      const f = Audio[k], b = MAP[k];
      Audio[k] = function () {
        const pc = this.cur, pn = this.curName;
        if (pn) return f.apply(this, arguments);   // nested call (e.g. thud -> metal) stays on the outer bus
        this.curName = b; this.cur = this.bus ? this.bus[b] : null;
        try { return f.apply(this, arguments); } finally { this.cur = pc; this.curName = pn; }
      };
    }
  }

  let lastVibe = 0;
  function vibe(p) {
    if (!settings.vibe || !navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
    const now = performance.now(), ms = Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p;
    const lvl = settings.vibeLevel;                       // light / normal / strong
    if (lvl === 'light' && ms < 12) return;              // light: skip the small ticks
    if (now - lastVibe < (lvl === 'strong' ? 60 : 120) && ms < 25) return;   // never a buzz storm
    lastVibe = now;
    const k = lvl === 'light' ? 0.6 : lvl === 'strong' ? 1.4 : 1;
    try { navigator.vibrate(Array.isArray(p) ? p.map((v, i) => i % 2 ? v : Math.round(v * k)) : Math.round(p * k)); } catch (e) { }
  }

  // =====================================================================
  //  STATE
  // =====================================================================
  const machine = new PHY.Machine({});
  machine.loadBall();

  let G_loadNote = '';
  function newSession() {
    return { start: RULES.startMarbles, balance: RULES.startMarbles, peak: RULES.startMarbles, launches: 0, hits: 0, largest: 0,
      bet: RULES.minBet, history: [RULES.startMarbles], startedAt: Date.now(), returns: 0 };
  }
  let S = store.get('session', null), B = null;   // B: where every marble is (bank.js)
  G_loadNote = '';
  if (S && typeof S.balance === 'number') {
    B = S.bank ? new BANK(S.bank) : BANK.fresh(S.balance);
    // v6 fix: a round that was in progress when the page closed gets its bet back FIRST (into the
    // upper tray, where it came from), and only then is the session checked for "too few marbles"
    if (S.pending) { S.balance += S.pending; B.tray += S.pending; delete S.pending; }
    // a payout that was still running is put where the hopper would have put it
    if (B.tray > BANK.TRAY_CAP) { B.owed += B.tray - BANK.TRAY_CAP; B.tray = BANK.TRAY_CAP; }
    if (B.owed > 0) B.settle(BANK.TRAY_CAP);
    if (B.total() !== S.balance) { G_loadNote = 'bank ' + B.total() + ' != balance ' + S.balance; B = BANK.fresh(S.balance); }
  }
  if (!S || typeof S.balance !== 'number' || S.balance < RULES.minBet) { S = newSession(); B = BANK.fresh(S.balance); }
  B.autoSwap = settings.autoSwap !== false;
  const saveSession = () => { S.bank = B.toJSON(); store.set('session', S); };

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
  //  LAYOUT — the machine is drawn in real 3D by render3d.js (Three.js).
  //  This file keeps the game rules, physics stepping, audio and input;
  //  the renderer only reads state, so the physics stays exactly as tested.
  // =====================================================================
  const gl = document.getElementById('gl');
  const cv = document.getElementById('game');      // 2D overlay: hints, pull gauge, win text
  const ctx = cv.getContext('2d');
  let DPR = 1, VW = 0, VH = 0, ST = 0, SB = 0;
  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  // ---- upper tray geometry and the marble flow timings (shared with the renderer)
  const TR = 4.6;
  const TRAY_L = 30, TRAY_R = 366;          // inner walls
  const GATE_X = 340, HOLE_X0 = 342, HOLE_X1 = 364;
  const FLOOR_L = 754, FLOOR_R = 766;       // floor height at TRAY_L and TRAY_R (about a 2 degree slope toward the slot)
  const floorAt = x => FLOOR_L + (FLOOR_R - FLOOR_L) * (x - TRAY_L) / (TRAY_R - TRAY_L);
  const TRAY_SLOPE = Math.atan2(FLOOR_R - FLOOR_L, TRAY_R - TRAY_L);
  const CHUTE_X = 37;                       // hopper mouth, inside the tray walls
  const ENTRY_X = TRAY_L + TR + 0.6, ENTRY_Y = TRAY_Y + TR + 4;   // outlet of the loading cup into the tray
  const TRAY_CAP = BANK.TRAY_CAP, TRAY_FILL = 100;
  const PAY_RATE = 16, POUR_RATE = 55, CHUTE_DUR = 0.62, POUR_DUR = 0.5, SWAP_DUR = 1.15, LIFT_DUR = 0.55, TIP_DUR = 0.25;
  const TG = { L: TRAY_L, R: TRAY_R, GATE: GATE_X, HOLE0: HOLE_X0, HOLE1: HOLE_X1, floorAt, CHUTE_X, ENTRY_Y };
  // a line on screen when the 3D view can't be drawn, instead of a silent black screen
  function gfxNote(msg) {
    let el = document.getElementById('gfxNote');
    if (!el) { el = document.createElement('div'); el.id = 'gfxNote'; el.style.cssText = 'position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:99;padding:6px 10px;border-radius:8px;background:rgba(40,0,10,.88);color:#ffb3c0;font:12px/1.4 system-ui,sans-serif;pointer-events:none;white-space:pre-wrap'; document.body.appendChild(el); }
    el.textContent = msg; el.style.display = msg ? 'block' : 'none';
  }
  window.addEventListener('error', e => gfxNote('出错：' + String((e && e.message) || e).slice(0, 180)));
  let R3;
  try { R3 = window.MarbleRender3D({ canvas: gl, machine, CFG, RULES, TG }); }
  catch (e) { gfxNote('此设备无法启动 3D 画面（需要 WebGL 2）：' + String(e && e.message || e).slice(0, 160)); throw e; }
  let qualityPref = store.get('quality', 'auto');
  // auto: a phone that reports little memory or few cores starts on medium; either way auto then steps down
  // (high -> medium -> low: fewer pixels, smaller/no shadows, lower/no reflections, simpler glass) if frames run slow
  const weakDevice = () => (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  // phones start on medium too: a 3x screen at full quality needs a lot of graphics memory
  const isPhone = () => (window.matchMedia && matchMedia('(pointer: coarse)').matches) && Math.min(screen.width, screen.height) < 600;
  const autoStart = () => store.get('gfxSafe', 0) ? 'low' : (weakDevice() || isPhone()) ? 'medium' : 'high';
  R3.setQuality(qualityPref === 'auto' ? autoStart() : qualityPref);
  let BR = { x0: 0, x1: 0, y0: 0, y1: 0 };   // the board's rectangle on screen
  function layout() {
    VW = window.innerWidth; VH = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
    const cs = getComputedStyle(probe);
    ST = parseFloat(cs.paddingTop) || 0; SB = parseFloat(cs.paddingBottom) || 0;
    R3.resize(VW, VH, ST + 4, SB + 4);
    BR = R3.boardRect();
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }


  // =====================================================================
  //  MARBLES: the upper tray (2D bodies on the tilted board), the hopper, the guide chute,
  //  the baskets and the loading cup. Every marble the player owns is in exactly one place
  //  (see bank.js); nothing is created, hidden or merged to make the numbers work.
  // =====================================================================
  const tray = [];
  const TRAY_G = 5 / 7 * CFG.gEarth * Math.sin(CFG.tiltDeg * Math.PI / 180);
  const T = { payDelay: 0, hop: false, hopT: 0, dq: 0, dqT: 0, cq: 0, cqT: 0, insT: 0, insert: 0, forced: 0, gate: 0, quiet: false, clicks: 0, motor: 0,
              skip: false, swap: null, pour: null, flights: [], cupLooks: [], startQueued: false, needSwap: false, landed: 0, topWant: 0, topped: 0 };
  const randLook = () => (Math.random() * 4294967296) >>> 0;
  const lookOf = (bseed, slot) => ((bseed ^ Math.imul(slot + 1, 2654435761)) >>> 0);
  function trayLive() { let n = 0; for (const m of tray) if (!m.out && !m.ins) n++; return n; }
  function pourFlights() { let n = 0; for (const f of T.flights) if (f.kind === 'pour') n++; return n; }
  function flightsTo(b) { for (const f of T.flights) if (f.kind === 'chute' && f.b === b) return true; return false; }
  function newMarble(x, y, vx, vy, look) { tray.push({ x, y, vx, vy, look: look >>> 0, out: 0, ins: false, spin: Math.random() * 6.28 }); }
  function spawnFree(x, y) { for (const m of tray) if (!m.out && Math.abs(m.x - x) < 2 * TR && Math.abs(m.y - y) < 2 * TR) return false; return true; }
  function paySpeed() { return T.skip || settings.paySpeed === 'skip' ? 40 : (+settings.paySpeed || 1); }   // skip: 40x (was 16x); every marble still travels
  function initTray() {
    tray.length = 0; T.dq = T.cq = 0; T.insert = 0; T.gate = 0; T.flights.length = 0; T.pour = T.swap = null; T.hop = false; T.payDelay = 0;
    const n = B.tray; let i = 0;
    for (let row = 0; i < n && row < 8; row++) for (let x = GATE_X - TR - 1 - (row % 2) * TR; x > TRAY_L + TR && i < n; x -= TR * 2.02, i++) newMarble(x, floorAt(x) - TR - row * TR * 1.75, 0, 0, randLook());
    T.quiet = true; for (let k = 0; k < 120; k++) trayStep(1 / 60); T.quiet = false;
  }
  function trayClick(speed) {
    if (T.quiet || T.clicks > 3) return;
    T.clicks++;
    Audio.marbleClick(clamp(speed / 450, 0, 1));
  }
  // ---- hopper: pays out one marble at a time; upper tray first, the guide chute when the tray is full
  function startHopper() {
    if (B.owed <= 0) return;
    T.hop = true; T.hopT = 1;
    const est = B.owed / (PAY_RATE * paySpeed());
    T.motor = est; Audio.hopper(Math.min(est, 8), Math.min(1, B.owed / 200));
  }
  function beginSwap() {
    if (T.swap || T.pour) return false;
    const r = B.receiving();
    if (r.n === 0 || flightsTo(r)) return false;
    const moved = B.swap(); if (!moved) return false;
    T.swap = { t: 0, moved }; T.needSwap = false;
    Audio.basketSwap(); vibe(15); saveSession();
    return true;
  }
  // ---- refill: a basket is lifted, tipped into the loading cup, and its marbles roll into the tray
  function wantPour() {
    if (T.pour || T.swap || T.hop || T.payDelay > 0 || B.owed > 0) return 0;
    if (G.phase !== 'idle' && !T.startQueued && !T.topWant) return 0;
    const need = T.topWant > 0 ? T.topWant : settings.insertMode === 'manual' ? Math.max(RULES.minBet, 1) : S.bet;
    if (B.tray >= need) return 0;
    return Math.min(TRAY_FILL - B.tray, B.inBaskets());
  }
  function beginPour(n) {
    const src = B.pourSource(b => flightsTo(b));
    if (!src || n <= 0) return false;
    T.pour = { b: src, left: n, ph: 'lift', t: 0, acc: 0 };
    return true;
  }
  function pourStep(dt) {
    const P = T.pour; if (!P) return;
    P.t += dt;
    if (P.ph === 'lift' && P.t > LIFT_DUR) { P.ph = 'tip'; P.t = 0; }
    else if (P.ph === 'tip' && P.t > TIP_DUR) { P.ph = 'pour'; P.t = 0; }
    else if (P.ph === 'pour') {
      P.acc += dt * POUR_RATE;
      if (B.tray >= TRAY_CAP) P.left = 0;   // the hopper filled the tray meanwhile: stop pouring, the rest stays in the basket
      while (P.acc >= 1 && P.left > 0 && P.b.n > 0 && B.tray < TRAY_CAP) {
        P.acc -= 1; P.left--;
        const slot = B.pourOne(P.b);
        T.flights.push({ kind: 'pour', b: P.b, slot, t: 0, dur: POUR_DUR, look: lookOf(P.b.seed, slot) });
      }
      if (P.left <= 0 || P.b.n <= 0) { P.ph = 'back'; P.t = 0; saveSession(); }
    } else if (P.ph === 'back' && P.t > LIFT_DUR + TIP_DUR) {
      const more = P.left;
      T.pour = null; B.tidy(); saveSession();
      if (more > 0 && B.inBaskets() > 0) beginPour(Math.min(more, B.inBaskets()));
    }
  }
  function trayStep(dt) {
    T.clicks = 0;
    const sp = paySpeed();
    // the payout starts after a short pause (counted here, so a restart / reload can never fire a stale payout)
    if (T.payDelay > 0) { T.payDelay -= dt; if (T.payDelay <= 0) { T.payDelay = 0; startHopper(); } }
    if (T.hop) {
      T.hopT += dt * PAY_RATE * sp;
      while (T.hopT >= 1) {
        if (T.swap) { T.hopT = 0; break; }
        const r = B.dispenseOne(TRAY_CAP);
        if (!r) { T.hop = false; T.skip = false; T.hopT = 0; saveSession(); break; }
        if (r.wait) { T.hopT = 0; if (B.autoSwap) beginSwap(); else T.needSwap = true; break; }
        T.hopT -= 1;
        if (r.to === 'tray') T.dq++;
        else { T.flights.push({ kind: 'chute', b: r.b, slot: r.slot, t: 0, dur: CHUTE_DUR, look: lookOf(r.b.seed, r.slot) }); if (!T.quiet) Audio.chute(); }
        if (!T.quiet && Math.random() < 0.25) vibe(3);
      }
    }
    if (T.swap) { T.swap.t += dt; if (T.swap.t > SWAP_DUR) T.swap = null; }
    // automatic change: as soon as the basket under the chute holds 300 and the last of them has landed
    if (B.autoSwap && !T.swap && !T.pour && B.receiving().n >= BANK.BASKET && !flightsTo(B.receiving())) beginSwap();
    pourStep(dt);
    // marbles on their way down the chute / into the cup
    let cupN = 0;
    for (let i = T.flights.length - 1; i >= 0; i--) {
      const f = T.flights[i]; f.t += dt;
      if (f.t >= f.dur) { T.flights.splice(i, 1); if (f.kind === 'pour') { T.cq++; T.cupLooks.push(f.look); cupN++; } else { T.landed++; if (!T.quiet && T.landed % 2 === 0) Audio.basketLand(f.slot); } }
    }
    if (cupN && !T.quiet) Audio.pourBurst(cupN);
    // hopper mouth and loading-cup outlet: one marble at a time, when there is room for it
    T.dqT += dt; T.cqT += dt;
    if (T.dq > 0 && T.dqT > 0.03 && spawnFree(CHUTE_X, TRAY_Y + 5)) { T.dqT = 0; T.dq--; newMarble(CHUTE_X - 1.5 + Math.random() * 3, TRAY_Y + 5, 140 + Math.random() * 90, 60 + Math.random() * 40, randLook()); }
    if (T.cq > 0 && T.cqT > 0.022 && spawnFree(ENTRY_X, ENTRY_Y)) { T.cqT = 0; T.cq--; newMarble(ENTRY_X, ENTRY_Y, 150 + Math.random() * 60, 30, T.cupLooks.length ? T.cupLooks.shift() : randLook()); }
    // insert gate: lifts while the bet marbles roll into the slot
    if (T.insert > 0) {
      T.insT += dt;
      if (T.insT > 3 + T.insertN * 0.12) { for (const m of tray) if (m.ins && !m.out) { m.out = 1e-3; T.forced++; } T.insert = 0; }
    }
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
        if (m.ins && m.x > GATE_X - 40) m.vx += 260 * h;    // the slot's lip tilts toward the hole
        m.x += m.vx * h; m.y += m.vy * h; m.spin += m.vx * h / TR;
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
        if (m.x < TRAY_L + TR) { m.x = TRAY_L + TR; if (m.vx < 0) { if (-m.vx > 90) trayClick(-m.vx); m.vx *= -0.45; } }
        if (m.x > TRAY_R - TR) { m.x = TRAY_R - TR; if (m.vx > 0) m.vx *= -0.45; }
        if (m.y < TRAY_Y + TR) { m.y = TRAY_Y + TR; if (m.vy < 0) m.vy = 0; }
        if (gateClosed || !m.ins) {
          if (m.x > GATE_X - TR && m.x < GATE_X + 4) { m.x = GATE_X - TR; if (m.vx > 0) { if (m.vx > 90) trayClick(m.vx); m.vx *= -0.35; } }
        }
      }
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
    }
    if (T.motor > 0) T.motor = Math.max(0, T.motor - dt);
  }
  // START: the bet marbles nearest the gate roll into the slot, all of them (no cap)
  function trayInsert(bet) {
    const live = tray.filter(m => !m.out && !m.ins).sort((a, b) => b.x - a.x);
    const n = Math.min(bet, live.length);
    for (let i = 0; i < n; i++) { live[i].ins = true; live[i].vx += 120; }
    T.insert = n; T.insertN = n; T.insT = 0;
  }
  // ---- v7: putting marbles in. One queue for the 投珠 button, the quick-add menu and the cabinet's ＋ key.
  // Marbles can go in while the machine is idle (manual insert mode) or after the multiplier is drawn
  // (a top-up, as on the real machine), up to RULES.maxBet per round. Each one rolls from the tray into the slot.
  function topUpOpen() {
    if (!POWER.on || G.practice || settings.practice || G.bonusRound) return false;
    if (G.phase === 'ready' || G.phase === 'pull') return true;
    return G.phase === 'idle' && settings.insertMode === 'manual';
  }
  // how many more marbles can still go into this round
  function roundRoom() {
    const inRound = (S.pending || 0) + T.topWant;
    return Math.max(0, Math.min(RULES.maxBet - inRound, S.balance - T.topWant));
  }
  function serveTopUp() {
    if (T.topWant <= 0) return;
    const waitPh = G.phase === 'select' || G.phase === 'light' || G.phase === 'pull' || (G.phase === 'idle' && settings.insertMode === 'manual');
    if (!(G.phase === 'ready' || (G.phase === 'idle' && settings.insertMode === 'manual'))) {
      if (!waitPh) { toast('还没投进去的 ' + T.topWant + ' 颗已取消', 1300); T.topWant = 0; }
      return;
    }
    const live = tray.filter(m => !m.out && !m.ins).sort((a, b) => b.x - a.x);
    const k = Math.min(T.topWant, live.length, B.tray, Math.max(0, S.balance));
    if (k <= 0) return;
    for (let i = 0; i < k; i++) { live[i].ins = true; live[i].vx += 120 + i * 4; }
    S.balance -= k; S.pending = (S.pending || 0) + k; B.insert(k);
    T.topWant -= k; T.insert += k; T.insertN = T.insert; T.insT = 0;
    if (G.phase === 'ready') { S.bet = S.pending; T.topped += k; }
    saveSession();
  }
  function queueMarbles(n, quiet) {
    if (!topUpOpen()) return 0;
    const k = Math.min(n, roundRoom());
    if (k <= 0) { if (!quiet) toast('本局最多 ' + Math.min(RULES.maxBet, (S.pending || 0) + S.balance) + ' 颗', 1000); return 0; }
    T.topWant += k; serveTopUp();
    Audio.click(); vibe(6);
    return k;
  }
  // the quick-add menu and the ＋ key: before START (auto insert) this sets the bet; after the draw it tops up
  function addMarbles(n) {
    if (!POWER.on) return 0;
    if (G.phase === 'idle' && (settings.insertMode !== 'manual' || settings.practice)) {
      const nb = clamp(S.bet + n, RULES.minBet, maxBet());
      if (nb === S.bet) { if (n > 0) toast('本局最多 ' + maxBet() + ' 颗', 900); return 0; }
      const d = nb - S.bet; S.bet = nb; Audio.click(); vibe(6); return d;
    }
    if (G.phase === 'select' || G.phase === 'light') { toast('倍率抽出后就可以加注', 1000); return 0; }
    if (G.bonusRound || G.practice) { toast(G.bonusRound ? '奖励局免费，不用加注' : '练习模式不用投珠', 1000); return 0; }
    if (!topUpOpen()) { toast('钢珠发射后不能再加注', 1000); return 0; }
    return queueMarbles(n);
  }
  function insertOne() { return queueMarbles(1) > 0; }
  // tap during a payout: the hopper runs at 16x; every marble still travels to where it goes
  function finishPour() {
    if (T.payDelay > 0) { T.payDelay = 0; startHopper(); }
    if (T.hop || B.owed > 0) { T.skip = true; skipNow(); }
  }
  // instant skip: every marble still owed is counted out at once. Up to the tray's room goes to the
  // hopper mouth (those roll into the tray as usual); the rest is booked straight into the baskets under
  // the chute, which are changed at exactly 300 each. Marbles already in the air finish their way.
  function skipNow() {
    let guard = 0, toBaskets = 0, swaps = 0;
    while (B.owed > 0 && guard++ < 1e6) {
      const r = B.dispenseOne(TRAY_CAP);
      if (!r) break;
      if (r.wait) {
        if (!B.autoSwap) { T.needSwap = true; break; }
        const moved = B.swap(); if (!moved) break;
        T.swap = { t: 0, moved }; T.needSwap = false; swaps++; continue;
      }
      if (r.to === 'tray') T.dq++; else { toBaskets++; T.landed++; }
    }
    if (B.owed <= 0) { T.hop = false; T.skip = false; T.hopT = 0; }
    if (toBaskets) { Audio.pourBurst(Math.min(60, toBaskets)); Audio.basketLand(0); }
    if (swaps) { Audio.basketSwap(); vibe(15); }
    saveSession();
    return { toBaskets, swaps };
  }
  // a new session: the old marbles are cleared away and the new basket arrives
  function resetFlow() { T.topWant = 0; autoStop(); T.cupLooks.length = 0; tray.length = 0; T.flights.length = 0; T.pour = T.swap = null; T.hop = false; T.payDelay = 0; T.dq = T.cq = 0; T.insert = 0; T.skip = false; T.startQueued = false; G.recycle = null; }
  // where each marble is, checked against the balance (used by the tests and the basket panel)
  function census() {
    const bodies = trayLive(), pf = pourFlights();
    return { balance: S.balance, total: B.total(), tray: B.tray, baskets: B.baskets.map(b => b.n), owed: B.owed, full: B.full(),
      trayBodies: bodies, dq: T.dq, cq: T.cq, pourFlights: pf, chuteFlights: T.flights.length - pf, inserting: tray.filter(m => m.ins && !m.out).length,
      trayMatches: bodies + T.dq + T.cq + pf === B.tray, ok: B.total() === S.balance && bodies + T.dq + T.cq + pf === B.tray && B.baskets.every(b => b.n >= 0 && b.n <= BANK.BASKET),
      pour: T.pour ? T.pour.ph : null, swap: !!T.swap, hop: T.hop, forced: T.forced, pending: S.pending || 0 };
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
  function betMin() { S.bet = RULES.minBet; Audio.click(); }
  function changeBet(d, held) {
    if (G.phase !== 'idle') return;
    const step = held > 14 ? 5 : 1;   // v7: one at a time, then by fives while the key is held
    const nb = clamp(S.bet + d * step * RULES.betStep, RULES.minBet, maxBet());
    if (nb !== S.bet) { S.bet = nb; Audio.click(); vibe(8); }
  }

  // ---- power switch (stage 3): the machine starts dark and its lamps warm up one by one ----
  const POWER = { on: true, t: 0 };
  function setPower(on) {
    if (on === POWER.on) return;
    if (!on && (G.phase !== 'idle' || T.hop || T.pour || T.swap || G.recycle)) { toast('请等机台停下后再关机', 1400); return; }
    POWER.on = on; POWER.t = 0; Audio.init(); Audio.power(on); vibe(on ? 20 : 12);
    const b = document.getElementById('powerBtn'); if (b) b.textContent = tr(on ? '关机' : '开机');
    if (!on) toast('已关机，点按机台开机', 1800);
  }
  function powerState() { return POWER.on ? (POWER.t < 1.6 ? POWER.t : null) : -POWER.t; }
  // ---- slow-motion replay of the last ball (stage 3): the recorded path is played back at quarter speed ----
  function startReplay() {
    if (!G.lastRec) { toast('还没有可以重播的一球', 1400); return; }
    if (G.phase !== 'idle' || !POWER.on) { toast('请在空闲时重播', 1400); return; }
    const b = machine.ball; G.rp = { t: 0, save: Object.assign({}, b), speed: 0.25 };
    G.litSet = new Set(G.lastRec.lit); G.mult = G.lastRec.mult; setPhase('replay'); G.trail.length = 0;
  }
  function replayStep(dt) {
    const R = G.lastRec, P = G.rp; P.t += dt * P.speed;
    const i = Math.floor(P.t * 60), f = R.f[Math.min(i, R.f.length - 1)], b = machine.ball;
    b.x = f[0]; b.y = f[1]; b.angle = f[2]; b.rollX = f[3]; b.rollY = f[4]; b.vx = f[5]; b.vy = f[6];
    G.trail.push({ x: b.x, y: b.y, s: Math.hypot(f[5], f[6]) }); if (G.trail.length > 10) G.trail.shift();
    if (i >= R.f.length + 30) endReplay();
  }
  function endReplay() {
    if (G.phase !== 'replay') return;
    Object.assign(machine.ball, G.rp.save); G.rp = null; G.litSet = new Set(); G.mult = 0; G.trail.length = 0; setPhase('idle');
  }
  function pressStart(opt) {
    if (G.phase !== 'idle' || !POWER.on) return;
    const autoIns = !!(opt && opt.auto) || !!AUTO.on;   // auto-launch always counts the bet out by itself
    // v7 bonus: after a hit on the top multiplier, free rounds with every channel lit (nothing goes in)
    if (S.bonus && S.bonus.left > 0 && !settings.practice) {
      if (S.pending) { S.balance += S.pending; B.tray += S.pending; delete S.pending; T.topWant = 0; }
      T.startQueued = false; G.practice = false; G.bonusRound = true; G.topped = 0;
      Audio.click(); vibe([20, 40, 20]);
      G.mult = RULES.bonus.mult; G.lit = []; for (let i = 0; i < RULES.channels; i++) G.lit.push(i);
      G.litSet = new Set(); G.rouletteIdx = -1; G.rouletteSeq = null;
      beginLight(); return;
    }
    G.bonusRound = false;
    if (S.balance < RULES.minBet && !settings.practice) { finishSession(); return; }
    S.bet = clamp(S.bet, RULES.minBet, maxBet());
    // the bet has to be sitting in the upper tray; if not, a basket is tipped into the cup first
    G.practice = !!settings.practice;   // practice: the machine runs a free round, no marbles go in or come out
    G.topped = 0; T.topped = 0;
    if (!G.practice && settings.insertMode === 'manual' && !autoIns) {
      if ((S.pending || 0) < RULES.minBet) { toast('请先点按「投珠」投入至少 ' + RULES.minBet + ' 颗', 1500); return; }
      S.bet = S.pending;
    } else if (!G.practice) {
      if (S.pending) { S.balance += S.pending; B.tray += S.pending; delete S.pending; }
      if (trayLive() < S.bet) { if (!T.startQueued) toast('从珠篮补珠中…', 1200); T.startQueued = true; return; }
      T.startQueued = false; T.topWant = 0;
      S.baseBet = S.bet;   // the bet before any top-up: the next round starts from it again
      S.balance -= S.bet; S.pending = S.bet; B.insert(S.bet); saveSession();
      trayInsert(S.bet);
    }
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
    if (G.rec && G.rec.length > 10) G.lastRec = { f: G.rec, lit: [...G.litSet], ch, mult: G.mult, hit };
    if (G.practice) {   // free round: show where the ball went, pay nothing, keep it out of the real statistics
      G.resultChannel = ch; G.lastResult = hit; G.winAmount = 0; delete S.pending;
      if (hit) { G.chanFlash[ch] = 1; Audio.win(1); } else Audio.lose();
      G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: hit ? '练习：命中' : '练习：未中', t: 0, miss: !hit });
      logRound({ bet: 0, mult: G.mult, win: 0, hit, ch, pull: +(G.lastPull || 0).toFixed(2), practice: 1 });
      setPhase('result'); return;
    }
    if (G.bonusRound) return settleBonus(ch, hit);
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
      G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: '+' + win, t: 0, big: G.mult >= 8 });
      if (G.mult >= 8 && settings.look !== 'real') { G.banner = { text: G.mult >= 10 ? '超级大奖！' : '大奖！', sub: '+' + win + ' 颗', t: 0 }; if (!RM) G.shake = 0.7; }
      B.pay(win); if (!T.hop) T.payDelay = Math.max(T.payDelay, 0.45);
    } else {
      G.winAmount = 0;
      if (G.litSet.has(ch - 1) || G.litSet.has(ch + 1)) {
        Audio.nearMiss(); vibe([15, 40, 15]);
        G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: '差一点！', t: 0, miss: true });
      } else { Audio.lose(); vibe(25); }
    }
    if (S.balance > S.peak) S.peak = S.balance;
    S.history.push(S.balance);
    logRound({ bet: S.bet, mult: G.mult, win: hit ? S.bet * G.mult : 0, hit, ch, pull: +(G.lastPull || 0).toFixed(2), machine: RULES.machine, topped: G.topped || 0 });
    // v7: a hit on this machine's top multiplier earns free bonus rounds
    if (hit && G.mult === RULES.topMult() && RULES.bonus.rounds > 0) {
      S.bonus = { left: RULES.bonus.rounds, of: RULES.bonus.rounds, bet: S.bet };
      setTimeout(() => toast('奖励局 ×' + RULES.bonus.rounds + '：全部槽亮灯，免费发射', 2200), 900);
      vibe([60, 60, 60, 60, 200]);
    }
    challengeRound({ hit, mult: G.mult, win: hit ? S.bet * G.mult : 0, topped: G.topped || 0, pull: G.lastPull || 0 });
    saveSession();
    setPhase('result');
  }
  function settleBonus(ch, hit) {
    const bet = (S.bonus && S.bonus.bet) || RULES.minBet;
    const win = hit ? bet * RULES.bonus.mult : 0;
    G.resultChannel = ch; G.lastResult = hit; G.winAmount = win;
    S.launches++;
    if (hit) {
      S.balance += win; S.hits++; if (win > S.largest) S.largest = win;
      G.chanFlash[ch] = 1; G.flash = 1; Audio.win(RULES.bonus.mult); vibe([30, 40, 60]);
      G.floaters.push({ x: (ch + 0.5) * machine.layout.channelWidth, y: CFG.dividerTop - 10, text: '奖励 +' + win, t: 0 });
      B.pay(win); if (!T.hop) T.payDelay = Math.max(T.payDelay, 0.45);
    } else Audio.lose();
    S.bonus.left--; const done = S.bonus.of - S.bonus.left;
    if (S.bonus.left <= 0) { delete S.bonus; setTimeout(() => toast('奖励局结束', 1400), 700); }
    if (S.balance > S.peak) S.peak = S.balance;
    S.history.push(S.balance);
    logRound({ bet: 0, mult: RULES.bonus.mult, win, hit, ch, pull: +(G.lastPull || 0).toFixed(2), bonus: done, machine: RULES.machine });
    challengeRound({ bonus: true, win });
    saveSession(); setPhase('result');
  }
  // ---- v7: daily challenges. Three a day (same three all day, picked by the date); each pays its reward
  // once, as marbles out of the hopper like a win. Practice rounds don't count; bonus rounds count only toward 'won'.
  function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dailyState() {
    let D = store.get('daily', null); const day = today();
    if (!D || D.day !== day) { D = { day, prog: {}, done: {}, streak: 0 }; store.set('daily', D); }
    D.list = RULES.challengesFor(day);
    return D;
  }
  function challengeRound(r) {
    if (G.practice) return;
    const D = dailyState(), add = (id, n) => { D.prog[id] = (D.prog[id] || 0) + n; };
    if (!r.bonus) {
      add('rounds', 1);
      if (r.hit) { add('hits', 1); D.streak = (D.streak || 0) + 1; } else D.streak = 0;
      D.prog.streak = Math.max(D.prog.streak || 0, D.streak);
      if (r.hit && r.mult >= 6) add('hit6', 1);
      if (r.win >= 100) D.prog.bigwin = 1;
      if (r.hit && r.topped > 0) add('topup', 1);
      if (r.hit && r.pull > 0 && r.pull < 0.4) add('soft', 1);
    }
    if (r.win > 0) add('won', r.win);
    for (const c of D.list) {
      if (D.done[c.id] || (D.prog[c.id] || 0) < c.goal) continue;
      D.done[c.id] = 1;
      S.balance += c.reward; B.pay(c.reward); if (!T.hop) T.payDelay = Math.max(T.payDelay, 0.6);
      if (S.balance > S.peak) S.peak = S.balance;
      S.dailyPaid = (S.dailyPaid || 0) + c.reward;
      setTimeout(() => { toast('每日挑战完成：' + c.text + '  +' + c.reward + ' 颗', 2400); Audio.win(4); vibe([40, 50, 40, 50, 120]); }, 1200);
    }
    store.set('daily', D); updateDailyBtn();
  }
  function updateDailyBtn() {
    const el = document.getElementById('dailyMenuBtn'); if (!el) return;
    const D = dailyState(); el.textContent = '每日挑战（' + D.list.filter(c => D.done[c.id]).length + '/3）';
  }
  function renderDaily() {
    const D = dailyState(), el = document.getElementById('dailyList');
    el.innerHTML = D.list.map(c => { const p = Math.min(c.goal, D.prog[c.id] || 0), done = !!D.done[c.id];
      return `<div class="dc${done ? ' done' : ''}"><div class="dc-top"><span>${c.text}</span><b>${done ? '已完成' : '+' + c.reward + ' 颗'}</b></div><div class="dc-bar"><i style="width:${(p / c.goal * 100).toFixed(0)}%"></i></div><div class="dc-n">${p} / ${c.goal}</div></div>`; }).join('');
  }

  // ---- v7: auto-launch. Each round: START, wait for the draw, pull to the set power, release; until stopped
  const AUTO = { on: false, left: 0, t: 0 };
  function autoBegin() {
    if (!POWER.on) { toast('请先开机', 1000); return; }
    if (settings.insertMode === 'manual' && S.pending) { /* already inserted marbles become this round's bet */ S.bet = clamp(S.pending, RULES.minBet, maxBet()); }
    AUTO.on = true; AUTO.left = settings.autoCount || 0; AUTO.t = 0; updateAutoBtn();
    toast('自动发射：力度 ' + Math.round(settings.autoPower * 100) + '%' + (AUTO.left ? '，' + AUTO.left + ' 局' : '，直到停止'), 1600);
  }
  function autoStop(why) {
    if (!AUTO.on) return;
    AUTO.on = false; updateAutoBtn(); if (why) toast(why, 1500);
  }
  function updateAutoBtn() {
    const b = document.getElementById('autoBtn'); if (!b) return;
    b.classList.toggle('show', AUTO.on);
    b.textContent = AUTO.on ? '停止自动' + (AUTO.left ? ' ' + AUTO.left : '') : '';
  }
  function autoStep(dt) {
    if (!AUTO.on) return;
    if (!POWER.on) return autoStop('自动发射已停止');
    AUTO.t += dt;
    if (G.phase === 'idle') {
      if (AUTO.t < 0.5 || T.startQueued || T.pour) return;
      const free = S.bonus && S.bonus.left > 0;
      if (!free && !settings.practice && S.balance < Math.max(RULES.minBet, S.bet)) {
        if (S.balance >= RULES.minBet) S.bet = clamp(S.balance, RULES.minBet, maxBet());
        else return autoStop('弹珠不足，自动发射已停止');
      }
      AUTO.t = 0; pressStart({ auto: true });
    } else if (G.phase === 'select' || G.phase === 'light') {
      if (G.phaseT > 0.8 && G.phase === 'select') skipRoulette();
    } else if (G.phase === 'ready') {
      if (G.phaseT < 0.45 || G.recycle || T.topWant > 0 || G.pullPointer != null) return;
      G.pullPointer = 'auto'; G.pull = 0; setPhase('pull'); Audio.tensionStart();
    } else if (G.phase === 'pull' && G.pullPointer === 'auto') {
      G.pull = Math.min(settings.autoPower, G.pull + dt * 2.2);
      if (G.pull >= settings.autoPower && G.phaseT > 0.3) {
        G.pullPointer = null; Audio.tensionStop(); launch();
        if (G.phase === 'flight' && AUTO.left > 0) { AUTO.left--; updateAutoBtn(); if (AUTO.left === 0) { AUTO.on = false; AUTO.last = true; updateAutoBtn(); toast('自动发射：已完成设定局数', 1500); } }
      }
    }
  }

  // last rounds, kept across sessions (stage 3: statistics for the last 10 / 50 / 100 rounds)
  function logRound(r) {
    const L = store.get('rounds', []); r.t = Date.now(); L.push(r); store.set('rounds', L.slice(-100));
  }
  function roundStats(n) {
    const L = store.get('rounds', []).filter(r => !r.practice).slice(-n);
    if (!L.length) return null;
    const bets = L.reduce((a, r) => a + r.bet, 0), wins = L.reduce((a, r) => a + r.win, 0), hits = L.filter(r => r.hit).length;
    const pulls = L.filter(r => r.pull > 0).map(r => r.pull);
    return { n: L.length, hits, rate: hits / L.length, bets, wins, net: wins - bets, ret: bets ? wins / bets : 0, pull: pulls.length ? pulls.reduce((a, b) => a + b, 0) / pulls.length : 0 };
  }

  function burst(ch, mult) {
    const cx = (ch + 0.5) * machine.layout.channelWidth, cy = CFG.floorY - 20;
    const n = settings.look === 'real' ? 0 : 30 + mult * 8;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, sp = 150 + Math.random() * 420 + mult * 25;
      G.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.8, t: 0,
        col: ['#ffd36a', '#ff3d7f', '#3ef2ff', '#ffffff'][(Math.random() * 4) | 0], r: 1.5 + Math.random() * 2.5 });
    }
  }

  function endRound() {
    // the steel ball drops through the channel floor and runs back to the launcher behind the board
    G.recycle = { t: 0, dur: 1.05, x: machine.ball.x, y: machine.ball.y }; Audio.recycle();
    machine.loadBall();
    G.litSet = new Set(); G.mult = 0; G.resultChannel = -1; G.ballFade = 1;
    const wasBonus = G.bonusRound; G.bonusRound = false;
    if (S.balance < RULES.minBet && !(S.bonus && S.bonus.left > 0)) { setPhase('over'); toast('弹珠不足 5 颗，本局结束', 1800); return; }
    if (!wasBonus && S.baseBet) { S.bet = S.baseBet; delete S.baseBet; }   // a top-up counts for one round only
    S.bet = clamp(S.bet, RULES.minBet, maxBet());
    setPhase('idle');
  }

  // ---------------- results ----------------
  function finishSession() {
    if (G.phase === 'flight' || G.phase === 'pull') { toast('请等钢珠落定后再结算'); return; }
    autoStop(); T.topWant = 0;
    if (S.pending) { S.balance += S.pending; B.tray += S.pending; delete S.pending; }   // unlaunched bet is returned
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
    S = newSession(); B = BANK.fresh(S.balance); B.autoSwap = settings.autoSwap !== false; saveSession();
    G.litSet = new Set(); G.mult = 0;
    machine.loadBall();
    setPhase('idle');
    resetFlow();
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
    const rows = [10, 50, 100].map(n => { const r = roundStats(n); return r ? `<tr><td>最近 ${n} 局${r.n < n ? `（${r.n}）` : ''}</td><td>${(r.rate * 100).toFixed(0)}%</td><td class="${r.net >= 0 ? 'up' : 'down'}">${fmtSigned(r.net)}</td><td>${r.ret.toFixed(2)}</td></tr>` : ''; }).join('');
    document.getElementById('statBox').innerHTML = rows ? `<table class="stat"><tr><th></th><th>命中率</th><th>盈亏</th><th>回报</th></tr>${rows}</table>` : '';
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
    else if (a === 'daily') { renderDaily(); openSheet('daily'); }
    else if (a === 'autoplay') { if (AUTO.on) { hideAll(); autoStop('已停止自动发射'); return; } window.__autoSheet(); openSheet('autoplay'); }
    else if (a === 'finish') { hideAll(); if (S.launches === 0 && !S.pending) { toast('还没有发射过，先玩一局吧'); return; } finishSession(); }
    else if (a === 'power') { hideAll(); setPower(!POWER.on); }
    else if (a === 'replay') { hideAll(); startReplay(); }
    else if (a === 'newgame') {
      hideAll();
      if (document.getElementById('results').classList.contains('hidden') && S.launches > 0 && a === 'newgame' && b.closest('#menu')) { if (!confirm('放弃当前对局并重新开始？')) return; }
      if (G.phase === 'flight' || G.phase === 'pull') { toast('请等钢珠落定'); return; }
      S = newSession(); B = BANK.fresh(S.balance); B.autoSwap = settings.autoSwap !== false; saveSession(); G.litSet = new Set(); G.mult = 0; machine.loadBall(); setPhase('idle'); resetFlow(); toast('新的一局：一篮 300 颗弹珠');
    } else if (a === 'share') openShare();
  }));
  const optSound = document.getElementById('optSound'), optVibe = document.getElementById('optVibe');
  optSound.checked = settings.sound; optVibe.checked = settings.vibe;
  optSound.addEventListener('change', () => { settings.sound = optSound.checked; Audio.setEnabled(settings.sound); store.set('settings', settings); });
  optVibe.addEventListener('change', () => { settings.vibe = optVibe.checked; store.set('settings', settings); if (settings.vibe) vibe(20); });

  // rules table (v7: the active machine's table, rebuilt when the machine changes)
  function fillRulesTable() {
    const wsum = RULES.table.reduce((a, t) => a + t.weight, 0);
    const rows = RULES.table.map(t => `<tr><td>${t.mult}×</td><td>${(t.weight / wsum * 100).toFixed(0)}%</td><td>${t.lit} 个</td><td>${(t.mult * t.lit / 12 * 100).toFixed(1)}%</td></tr>`).join('');
    document.getElementById('rulesRows').innerHTML = `<tr><td colspan="4" style="text-align:left"><b>${RULES.machines[RULES.machine].name}</b></td></tr>` + rows + `<tr><td colspan="3"><b>综合</b></td><td><b>${(RULES.theoreticalReturn() * 100).toFixed(1)}%</b></td></tr>`;
  }
  fillRulesTable();
  updateDailyBtn();

  // ---- v7: quick-add menu (side button 加珠). Before START in auto insert it sets the bet;
  // in manual insert, and after the multiplier is drawn, each button puts that many marbles in.
  const addBtn = document.getElementById('addBtn'), addPanel = document.getElementById('addPanel');
  let addOpen = false;
  function toggleAddPanel(v) { addOpen = v == null ? !addOpen : !!v; addPanel.classList.toggle('hidden', !addOpen); addBtn.classList.toggle('on', addOpen); Audio.click(); updateAddPanel(true); }
  addBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); Audio.init(); toggleAddPanel(); });
  document.getElementById('apClose').addEventListener('click', () => toggleAddPanel(false));
  document.getElementById('apMin').addEventListener('click', () => { if (G.phase === 'idle' && settings.insertMode !== 'manual') betMin(); });
  addPanel.querySelectorAll('[data-add]').forEach(b => {
    let hold = null; const stop = () => { clearInterval(hold); hold = null; };
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); Audio.init();
      const v = b.dataset.add, n = v === 'max' ? 1000 : +v;
      if (!addMarbles(n) || v === 'max' || v !== '1') return;
      hold = setInterval(() => { if (!addMarbles(1)) stop(); }, 160);   // ＋1 held: keeps adding one by one
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => b.addEventListener(k, stop));
  });
  let apLast = '';
  function updateAddPanel(force) {
    const topping = G.phase === 'ready' || G.phase === 'pull' || G.phase === 'select' || G.phase === 'light';
    const can = (G.phase === 'idle' && !(S.bonus && S.bonus.left > 0 && !settings.practice)) || (topUpOpen() && roundRoom() > 0);
    addBtn.classList.toggle('hot', G.phase === 'ready' && topUpOpen() && roundRoom() > 0);
    if (!addOpen && !force) return;
    const manual = settings.insertMode === 'manual' && !settings.practice;
    const bet = G.bonusRound ? 0 : (topping || manual) ? (S.pending || 0) : S.bet;
    const room = G.phase === 'idle' && !manual ? maxBet() - S.bet : roundRoom();
    const what = topping ? '本局已投入' : manual ? '已投入' : '本局投入';
    const sub = G.bonusRound ? '奖励局不用投珠' : G.practice || (settings.practice && G.phase !== 'idle') ? '练习模式不用投珠'
      : G.phase === 'select' || G.phase === 'light' ? '倍率抽出后可以加注'
      : G.phase === 'flight' || G.phase === 'result' ? '这一局已发射'
      : (T.topWant ? '正在投入 ' + T.topWant + ' 颗 · ' : '') + (room > 0 ? '还可以加 ' + room + ' 颗' : '已到本局上限');
    const key = what + '|' + bet + '|' + sub + '|' + can + '|' + (G.phase === 'idle' && !manual);
    if (key === apLast && !force) return; apLast = key;
    document.getElementById('apWhat').textContent = what;
    document.getElementById('apBet').textContent = bet;
    document.getElementById('apRoom').textContent = sub;
    addPanel.querySelectorAll('[data-add]').forEach(b => { b.disabled = !can || room <= 0; });
    document.getElementById('apMin').style.display = G.phase === 'idle' && !manual ? '' : 'none';
  }

  let chooseMachine = null;
  // ---- v7: choosing the machine (only while idle, with nothing inserted and no bonus rounds waiting)
  function machineNote() {
    const m = RULES.machines[RULES.machine];
    document.getElementById('machineNote').textContent = m.desc + ' · 随机发射理论返还 ' + (RULES.theoreticalReturn() * 100).toFixed(1) + '%';
  }
  { const el = document.getElementById('optMachine');
    const show = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === RULES.machine));
    chooseMachine = id => {
      if (!RULES.machines[id] || id === RULES.machine) return false;
      if (G.phase !== 'idle' || S.pending || T.topWant || AUTO.on) { toast('请在空闲、没有投珠时换机台', 1400); return false; }
      if (S.bonus && S.bonus.left > 0) { toast('先打完奖励局再换机台', 1400); return false; }
      settings.machine = id; store.set('settings', settings); RULES.setMachine(settings.machine);
      if (R3.retext) R3.retext(); fillRulesTable(); machineNote(); show(); Audio.power(true); vibe(15);
      toast('已换成' + RULES.machines[RULES.machine].name, 1400); return true;
    };
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) chooseMachine(b.dataset.v); });
    show(); machineNote(); }

  // ---- v7: auto-launch settings and the stop button
  { const pw = document.getElementById('apow'), pv = document.getElementById('apowVal');
    const showPw = () => { pw.value = Math.round(settings.autoPower * 100); pv.textContent = pw.value + '%'; };
    pw.addEventListener('input', () => { settings.autoPower = clamp(+pw.value / 100, 0.08, 1); pv.textContent = pw.value + '%'; store.set('settings', settings); });
    showPw();
    const ac = document.getElementById('optAutoCount');
    const showAc = () => ac.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === (settings.autoCount || 0)));
    ac.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.autoCount = +b.dataset.v; store.set('settings', settings); showAc(); Audio.click(); });
    showAc();
    document.getElementById('autoGo').addEventListener('click', () => { hideAll(); autoBegin(); });
    document.getElementById('autoBtn').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); autoStop('已停止自动发射'); });
    window.__autoSheet = () => { showPw(); document.getElementById('autoBetNote').textContent = '每局投入 ' + S.bet + ' 颗（用 ＋ / － 或「加珠」先调好）' + (G.lastPull != null ? ' · 你上一次的力度是 ' + Math.round(G.lastPull * 100) + '%' : ''); };
  }

  // =====================================================================
  //  INPUT — taps go to the 3D buttons by ray picking; a drag pulls the knob,
  //  or (started anywhere else) turns the view a little.
  // =====================================================================
  let repeatTimer = null;
  function startRepeat(fn) { let n = 0; fn(n++); clearTimeout(repeatTimer); repeatTimer = setTimeout(function rep() { fn(n++); repeatTimer = setTimeout(rep, n > 14 ? 90 : 70); }, 380); }
  function stopRepeat() { clearTimeout(repeatTimer); repeatTimer = null; }
  const pressed = {}, pressT = {};
  function tapBtn(n) { pressT[n] = G.t + 0.14; }
  function setSound(v) { settings.sound = v; optSound.checked = v; Audio.setEnabled(v); store.set('settings', settings); if (v) Audio.click(); }
  function setVibe(v) { settings.vibe = v; optVibe.checked = v; store.set('settings', settings); if (v) vibe(30); }
  const drag = { id: null, kind: null, x: 0, y: 0, yaw: 0, pitch: 0 };
  const touches = new Map(); let pinch0 = 0, zoom0 = 1;
  // pull: the pointer's movement along the knob's own travel on screen; full pull needs
  // pullRange px, and the range always fits between where the finger starts and the screen edge
  let pullDir = { x: 0, y: 1 };
  function pullRangeFrom(startY) {
    const want = Math.min(220, VH * 0.26), room = VH - SB - 10 - startY;
    return Math.max(44, Math.min(want, room));
  }
  function inPullZone(x, y) {
    const k = R3.knobScreen();
    if (Math.hypot(x - k.x, y - k.y) < 46) return true;
    return y > BR.y0 + (BR.y1 - BR.y0) * 0.45 && y < BR.y1 + 40 && x > BR.x0 - 20 && x < BR.x1 + 30;
  }
  function beginPull(e) {
    G.pullPointer = e.pointerId; G.pullStartX = e.clientX; G.pullStartY = e.clientY; G.pull = 0;
    const a = R3.knobRestScreen(), saved = machine.plunger.c;
    machine.plunger.c = CFG.plungerMaxPull; const b = R3.knobScreen(); machine.plunger.c = saved;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; pullDir = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    if (pullDir.y < 0.5) pullDir = { x: 0, y: 1 };
    G.pullRange = pullRangeFrom(e.clientY);
    try { cv.setPointerCapture(e.pointerId); } catch (er) { }
    setPhase('pull'); Audio.tensionStart(); vibe(10);
  }
  // a cancelled touch (system gesture, call, palm) must not fire the ball
  function cancelPull() {
    if (G.phase !== 'pull') return;
    G.pullPointer = null; G.pull = 0; machine.setPull(0); Audio.tensionStop(); setPhase('ready');
  }
  function act(a, e) {
    if (!a) return false;
    if (a === 'menu') { tapBtn('menu'); Audio.click(); openSheet('menu'); return true; }
    if (a === 'sound') { tapBtn('sound'); setSound(!settings.sound); toast(settings.sound ? '音效：开' : '音效：关', 900); return true; }
    if (a === 'vibe') { tapBtn('vibe'); setVibe(!settings.vibe); toast(settings.vibe ? '震动：开' : '震动：关', 900); return true; }
    if (a === 'minus' || a === 'plus') {
      if (a === 'plus' && G.phase === 'ready') { pressed[a] = 1; startRepeat(n => { if (!addMarbles(n > 14 ? 5 : 1)) stopRepeat(); }); return true; }
      if (a === 'minus' && G.phase === 'ready' && !G.bonusRound && !G.practice) { tapBtn(a); toast('已投进去的弹珠不能取回', 1000); return true; }
      if (G.phase !== 'idle') { tapBtn(a); Audio.click(); return true; }
      if (settings.insertMode === 'manual' && !settings.practice) {
        if (a === 'plus') { pressed[a] = 1; startRepeat(n => { if (!addMarbles(n > 14 ? 5 : 1)) stopRepeat(); }); }
        else { tapBtn(a); toast('已投进去的弹珠不能取回', 1000); }
        return true;
      }
      pressed[a] = 1; startRepeat(n => changeBet(a === 'plus' ? 1 : -1, n)); return true;
    }
    if (a === 'bet') { if (G.phase === 'idle') { S.bet = S.bet === maxBet() ? RULES.minBet : maxBet(); Audio.click(); } return true; }
    if (a === 'start') {
      tapBtn('start'); Audio.click();
      if (G.phase === 'idle') pressStart();
      else if (G.phase === 'select' || G.phase === 'light') skipRoulette();
      return true;
    }
    if (a === 'knob') {
      if (G.phase === 'ready' && !G.recycle) { beginPull(e); return true; }
      if (G.phase === 'idle') { toast('先按「开始」选择倍率', 1200); return true; }
    }
    return false;
  }
  cv.addEventListener('pointerdown', e => {
    Audio.init();
    if (!POWER.on) { setPower(true); return; }
    if (G.phase === 'replay') { endReplay(); return; }
    if (POWER.t < 1.2) return;   // lamps still warming up
    const x = e.clientX, y = e.clientY;
    touches.set(e.pointerId, { x, y });
    if (touches.size === 2) {   // second finger: pinch zoom (a pull in progress is cancelled safely)
      cancelPull(); drag.id = null;
      const [p, q] = [...touches.values()]; pinch0 = Math.hypot(p.x - q.x, p.y - q.y); zoom0 = R3.view.zoom; return;
    }
    if (R3.viewMode === 'baskets') { drag.id = null; return; }
    if (act(R3.pick(x, y), e)) { e.preventDefault(); return; }
    if (G.phase === 'ready' && !G.recycle && inPullZone(x, y) && G.pullPointer == null) { beginPull(e); e.preventDefault(); return; }
    if ((G.phase === 'select' || G.phase === 'light') && y > BR.y0 && y < BR.y1) { skipRoulette(); return; }
    if (G.phase === 'result' && G.phaseT > 0.35 && y > BR.y0 && y < BR.y1) { finishPour(); endRound(); return; }
    if ((B.owed > 0 || T.payDelay > 0) && y > BR.y0) { finishPour(); return; }
    // anything else: turn the view a little
    drag.id = e.pointerId; drag.x = x; drag.y = y; drag.yaw = R3.view.yaw; drag.pitch = R3.view.pitch;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { }
  });
  cv.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch0 > 0) { const [p, q] = [...touches.values()]; R3.view.zoom = clamp(zoom0 * Math.hypot(p.x - q.x, p.y - q.y) / pinch0, 1, 1.8); return; }
    if (G.phase === 'pull' && e.pointerId === G.pullPointer) {
      const d = (e.clientX - G.pullStartX) * pullDir.x + (e.clientY - G.pullStartY) * pullDir.y;
      const p = clamp(d / G.pullRange, 0, 1);
      const step = Math.floor(p * 10), old = Math.floor(G.pull * 10);
      if (step > old) vibe(4);
      G.pull = p;
    } else if (e.pointerId === drag.id) {
      R3.view.yaw = clamp(drag.yaw - (e.clientX - drag.x) * 0.0022, -0.21, 0.21);
      R3.view.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.0018, -0.14, 0.14);
    }
  });
  function endPointer(e) {
    touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0;
    stopRepeat(); pressed.minus = pressed.plus = 0;
    if (e.pointerId === drag.id) drag.id = null;
    if (G.phase === 'pull' && e.pointerId === G.pullPointer) { G.pullPointer = null; Audio.tensionStop(); launch(); }
  }
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', e => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; stopRepeat(); pressed.minus = pressed.plus = 0; if (e.pointerId === drag.id) drag.id = null; if (e.pointerId === G.pullPointer) cancelPull(); });
  cv.addEventListener('lostpointercapture', e => { if (G.phase === 'pull' && e.pointerId === G.pullPointer && touches.has(e.pointerId)) { /* still held: keep pulling */ } });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); R3.view.zoom = clamp(R3.view.zoom * Math.exp(-e.deltaY * 0.0012), 1, 1.8); }, { passive: false });
  document.getElementById('viewReset').addEventListener('click', () => { R3.resetView(); Audio.init(); Audio.click(); });

  // ---- basket view: the baskets beside the machine, the counts, and changing the basket by hand
  const bp = document.getElementById('basketPanel'), bpStats = document.getElementById('bpStats'), bpList = document.getElementById('bpList');
  let bpOpen = false, bpLast = 0;
  function updateBP() {
    const full = B.full(), part = B.baskets.filter(b => b.n > 0 && b.n < BANK.BASKET).reduce((a, b) => a + b.n, 0);
    bpStats.innerHTML = `<b>${S.balance}</b> 颗 = 满篮 ${full} × 300 + 未满篮 ${part} + 上皿 ${B.tray}` + (B.owed > 0 ? ` + 待出 ${B.owed}` : '') + (S.pending ? `（投入中 ${S.pending}）` : '');
    bpList.innerHTML = B.baskets.map((b, i) => `<span class="bk${i === 0 ? ' rcv' : ''}${b.n >= BANK.BASKET ? ' full' : ''}">${i === 0 ? '接珠 ' : ''}${b.n}/300</span>`).join('');
  }
  function setBasketView(on) {
    bpOpen = on; R3.setView(on ? 'baskets' : 'machine'); bp.classList.toggle('hidden', !on);
    document.getElementById('basketBtn').classList.toggle('on', on); if (on) updateBP();
  }
  document.getElementById('basketBtn').addEventListener('click', () => { Audio.init(); Audio.click(); setBasketView(!bpOpen); });
  document.getElementById('bpBack').addEventListener('click', () => { Audio.click(); setBasketView(false); });
  document.getElementById('bpSwap').addEventListener('click', () => {
    Audio.init();
    const r = B.receiving();
    if (r.n === 0) { toast('接珠篮是空的', 1200); return; }
    if (T.pour || T.swap) { toast('正在搬动珠篮，请稍候', 1200); return; }
    if (flightsTo(r)) { toast('等这批弹珠落进篮里再换', 1200); return; }
    if (beginSwap()) { toast('已换上空篮', 1000); updateBP(); }
  });
  // payout speed and automatic basket change (menu)
  // separate volumes and vibration strength (stage 3)
  document.querySelectorAll('input[data-vol]').forEach(el => {
    const k = el.dataset.vol; el.value = Math.round((settings.vol[k] == null ? 1 : settings.vol[k]) * 100);
    el.addEventListener('input', () => { settings.vol[k] = +el.value / 100; Audio.init(); Audio.setBus(k); store.set('settings', settings); });
    el.addEventListener('change', () => { if (k === 'ball') Audio.metal(1200, 0.5, 0.5, 0); else if (k === 'marble') Audio.marbleClick(0.6); else if (k === 'mech') Audio.gate(1); else if (k === 'fx') Audio.blip(2, false); else Audio.click(); });
  });
  // text script and handedness (stage 3)
  function segInit(id, key, after) {
    const el = document.getElementById(id);
    const show = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === settings[key]));
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || settings[key] === b.dataset.v) return; settings[key] = b.dataset.v; store.set('settings', settings); show(); Audio.click(); after(); });
    show();
  }
  segInit('optScript', 'script', () => { applyScript(); if (R3.retext) R3.retext(); });
  segInit('optHand', 'hand', () => document.body.classList.toggle('lefthand', settings.hand === 'left'));
  const insertBtn = document.getElementById('insertBtn');
  { const el = document.getElementById('optQuality');
    const show = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === qualityPref));
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.v === qualityPref) return;
      qualityPref = b.dataset.v; store.set('quality', qualityPref); slow = fast = 0;
      R3.setQuality(qualityPref === 'auto' ? autoStart() : qualityPref); layout(); show(); Audio.click(); });
    show(); }
  segInit('optLook', 'look', () => { toast(settings.look === 'real' ? '写实模式：没有浮动文字、提示和中奖动画' : '经典模式：显示浮动文字、提示和中奖动画', 1800); });
  segInit('optInsert', 'insertMode', () => document.body.classList.toggle('manualins', settings.insertMode === 'manual'));
  document.body.classList.toggle('manualins', settings.insertMode === 'manual');
  { let hold = null; const stop = () => { clearInterval(hold); hold = null; };
    insertBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); Audio.init(); if (insertOne()) hold = setInterval(() => { if (!insertOne()) stop(); }, 180); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => insertBtn.addEventListener(k, stop)); }
  document.body.classList.toggle('lefthand', settings.hand === 'left');
  if (settings.script === 'trad') applyScript();
  const optVibeLvl = document.getElementById('optVibeLvl');
  const showVibeLvl = () => optVibeLvl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === settings.vibeLevel));
  optVibeLvl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.vibeLevel = b.dataset.v; store.set('settings', settings); showVibeLvl(); lastVibe = 0; vibe(20); });
  showVibeLvl();
  const optSpeed = document.getElementById('optSpeed'), optAuto = document.getElementById('optAutoSwap');
  function showSpeed() { optSpeed.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(settings.paySpeed) === b.dataset.v)); }
  optSpeed.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.paySpeed = b.dataset.v === 'skip' ? 'skip' : +b.dataset.v; store.set('settings', settings); showSpeed(); Audio.click(); });
  showSpeed();
  const optPractice = document.getElementById('optPractice');
  optPractice.checked = !!settings.practice;
  optPractice.addEventListener('change', () => { settings.practice = optPractice.checked; store.set('settings', settings); toast(settings.practice ? '练习模式：免费发射，不投珠也不出珠，不计入统计' : '已回到正常对局', 2000); });
  optAuto.checked = settings.autoSwap !== false;
  optAuto.addEventListener('change', () => { settings.autoSwap = optAuto.checked; B.autoSwap = settings.autoSwap; store.set('settings', settings); if (B.autoSwap && T.needSwap) beginSwap(); });

  function launch() {
    machine.setPull(G.pull);
    const ok = machine.release();
    if (!ok) { setPhase('ready'); toast('拉得太浅了，再往下拉一些', 1200); return; }
    Audio.release(G.pull); vibe(Math.round(20 + G.pull * 40));
    if (T.topWant > 0) { toast('还没投进去的 ' + T.topWant + ' 颗已取消', 1300); T.topWant = 0; }
    if (!G.practice && !G.bonusRound && S.pending) S.bet = S.pending;
    G.topped = T.topped;
    G.lastPull = G.pull; store.set('lastPull', G.pull); G.trail.length = 0; G.rec = [];
    setPhase('flight');
  }

  // keyboard
  let spaceDown = false, spaceT = 0;
  window.addEventListener('keydown', e => {
    if (!document.querySelector('.sheet:not(.hidden)') || e.key === 'Escape') {
      if (e.key === 'Escape') { hideAll(); return; }
      if (e.code === 'Space') {
        e.preventDefault(); Audio.init();
        if (G.phase === 'ready' && !G.recycle && !spaceDown) { spaceDown = true; spaceT = 0; G.pull = 0; setPhase('pull'); G.pullPointer = 'kbd'; Audio.tensionStart(); }
      } else if (e.key === 'Enter') { Audio.init(); tapBtn('start'); pressStart(); }
      else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') { tapBtn('plus'); addMarbles(e.shiftKey ? 10 : 1); }
      else if (e.key === 'PageUp') { tapBtn('plus'); addMarbles(10); }
      else if (e.key === 'a' || e.key === 'A') { toggleAddPanel(); }
      else if (e.key === 'ArrowDown' || e.key === '-') { tapBtn('minus'); changeBet(-1); }
      else if (e.key === '0') R3.resetView();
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
    if (G.phase === 'replay') { acc = 0; replayStep(dt); }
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
      if (G.rec && G.rec.length < 60 * 60) G.rec.push([b.x, b.y, b.angle, b.rollX, b.rollY, b.vx, b.vy]);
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
    } else if (G.phase === 'over') {
      if (G.phaseT > 1.6) finishSession();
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
    if (G.recycle) { G.recycle.t += dt; if (G.recycle.t >= G.recycle.dur) G.recycle = null; }
    POWER.t += dt;
    trayStep(Math.min(dt, 1 / 30));
    serveTopUp(); autoStep(dt);
    const np = wantPour(); if (np > 0) beginPour(np);
    if (T.startQueued && G.phase === 'idle' && !T.pour && trayLive() >= S.bet) pressStart({ auto: true });
    if (bpOpen && (G.t - bpLast > 0.25)) { bpLast = G.t; updateBP(); }
  }

  // =====================================================================
  //  RENDER — the 3D machine, then a thin 2D layer for words and the pull gauge
  // =====================================================================
  function caption() {
    if (G.phase === 'idle') return S.bonus && S.bonus.left > 0 && !settings.practice ? '奖励局：按「开始」免费发射（还有 ' + S.bonus.left + ' 局）' : AUTO.on ? '自动发射中' : '按「开始」抽取倍率';
    if (G.bonusRound && (G.phase === 'ready' || G.phase === 'pull' || G.phase === 'light')) return '奖励局 ' + (S.bonus ? S.bonus.of - S.bonus.left + 1 : '') + ' · 全部槽亮灯 · 必得 ' + ((S.bonus && S.bonus.bet) || 0) * RULES.bonus.mult;
    if (G.phase === 'replay') return '慢动作重播 ¼× · 点按结束';
    if (G.phase === 'select' || G.phase === 'light') return '倍率抽取中…';
    if (G.phase === 'ready' || G.phase === 'pull') { const b = G.practice ? S.bet : (S.pending || S.bet); return G.lit.length + ' 个槽亮灯 · 投入 ' + b + (T.topWant ? '（+' + T.topWant + '）' : '') + ' · 命中得 ' + b * G.mult; }
    if (G.phase === 'flight') return '钢珠飞行中';
    if (G.phase === 'result') return G.lastResult ? '命中！+' + G.winAmount : '未命中';
    return '';
  }
  function shownBalance() { return Math.max(0, S.balance - B.owed); }
  const rs = { G, S: null, pressed: {}, enabled: {}, marbles: { tray, flights: T.flights, baskets: null, pour: null, swap: null } };
  function render() {
    rs.S = S;
    rs.shownBalance = shownBalance();
    rs.betShown = G.bonusRound ? ((S.bonus && S.bonus.bet) || 0) : G.phase === 'idle' && settings.insertMode !== 'manual' ? S.bet : (S.pending || (G.phase === 'idle' ? 0 : S.bet));
    updateAddPanel();
    rs.caption = caption();
    const ch = S.balance - S.start;
    rs.statsText = [['总数 ' + S.balance, '#ffd36a'], ['满篮 ' + B.full(), '#e8e2ff'], ['本篮 ' + B.receiving().n + '/300', '#3ef2ff'], ['上皿 ' + B.tray, '#7dff8a'],
      B.owed > 0 ? ['出珠 ' + B.owed, '#ff9a3d'] : settings.practice ? ['练习模式', '#ff9a3d'] : ['盈亏 ' + fmtSigned(ch), ch >= 0 ? '#7dff8a' : '#ff6b8f']];
    for (const n of ['menu', 'sound', 'vibe', 'minus', 'plus', 'start']) rs.pressed[n] = !!pressed[n] || (pressT[n] || 0) > G.t;
    rs.enabled.start = G.phase === 'idle'; rs.enabled.minus = G.phase === 'idle'; rs.enabled.plus = G.phase === 'idle' || (topUpOpen() && roundRoom() > 0);
    rs.sound = settings.sound; rs.vibe = settings.vibe;
    rs.ballVisible = G.phase !== 'over';
    rs.marbles.baskets = B.baskets; rs.marbles.pour = T.pour; rs.marbles.swap = T.swap; rs.marbles.skipping = T.skip;
    rs.trayGateOpen = T.gate; rs.recycle = G.recycle; rs.power = powerState();
    rs.shake = RM ? 0 : G.shake;
    R3.frame(Math.min(G.dt || 0.016, 0.05), rs);
    drawOverlay();
  }
  function drawOverlay() {
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (settings.look === 'real') return;   // realistic mode: no floating text, banners, hints or gauge: only the machine itself
    const bw = BR.x1 - BR.x0, s = bw / 400;
    // floating win text
    for (const f of G.floaters) {
      const a = f.t < 1.2 ? 1 : 1 - (f.t - 1.2) / 0.6;
      const p = R3.project(clamp(f.x, 40, 330), f.y, 30);
      const yy = p.y - easeOut(Math.min(1, f.t / 0.8)) * 60 * s;
      const sz = (f.big ? 34 : f.miss ? 20 : 26) * s * (1 + 0.25 * Math.max(0, 1 - f.t * 4));
      c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.font = `900 ${Math.round(sz)}px ${FONT}`;
      c.lineWidth = 4; c.strokeStyle = 'rgba(30,0,20,.85)'; c.strokeText(f.text, p.x, yy);
      c.fillStyle = f.miss ? '#bff6ff' : '#ffd36a'; c.fillText(f.text, p.x, yy); c.restore();
    }
    if (G.banner) {
      const b = G.banner, k = easeOut(Math.min(1, b.t / 0.35)), a = b.t > 1.5 ? 1 - (b.t - 1.5) / 0.4 : 1;
      const p = R3.project(186, 470, 40);
      c.save(); c.globalAlpha = clamp(a, 0, 1); c.translate(p.x, p.y); c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); c.textAlign = 'center';
      c.font = `900 ${Math.round(48 * s)}px ${FONT}`; c.lineWidth = 6; c.strokeStyle = 'rgba(60,0,30,.85)'; c.strokeText(b.text, 0, 0);
      c.fillStyle = '#ffd36a'; c.fillText(b.text, 0, 0);
      c.font = `900 ${Math.round(22 * s)}px ${FONT}`; c.fillStyle = '#3ef2ff'; c.strokeText(b.sub, 0, 32 * s); c.fillText(b.sub, 0, 32 * s);
      c.restore();
    }
    const hintAt = (text, y, col) => {
      const p = R3.project(186, y, 30);
      c.save(); c.textAlign = 'center'; c.font = `800 ${Math.round(Math.max(12, 14 * s))}px ${FONT}`;
      const w = c.measureText(text).width + 26;
      roundRect(c, p.x - w / 2, p.y - 15, w, 26, 13); c.fillStyle = 'rgba(8,4,18,.72)'; c.fill();
      c.fillStyle = col; c.fillText(text, p.x, p.y + 4); c.restore();
    };
    if (G.phase === 'select' && G.phaseT > 0.5) hintAt('点按棋盘可跳过', 612, '#c8bfe6');
    if (G.phase === 'result' && G.phaseT > 0.5) hintAt(B.owed > 0 && !T.skip ? '点按：快速出珠' : '点按继续', 612, '#c8bfe6');
    else if (G.phase === 'idle' && (T.pour || T.startQueued)) hintAt('从珠篮补珠中…', 612, '#c8bfe6');
    else if (T.needSwap && !B.autoSwap) hintAt('接珠篮已满：打开「珠篮」换篮', 612, '#ffd36a');
    if (G.phase === 'ready' && G.hint > 0.4 && !G.recycle) {
      c.save(); c.globalAlpha = Math.min(1, (G.hint - 0.4) * 3) * (0.75 + 0.25 * Math.sin(G.t * 4));
      hintAt('按住拉杆向下拉，松手发射', 600, '#3ef2ff'); c.restore();
      if (topUpOpen() && roundRoom() > 0 && !AUTO.on) hintAt('还可以加注：点「加珠」或「＋」', 560, '#ffd36a');
    }
    // pull gauge beside the knob: how far the spring is compressed, and last pull
    if (G.phase === 'pull' || G.phase === 'ready') {
      const k = R3.knobRestScreen(), h = Math.max(60, Math.min(140, VH * 0.16)), x = Math.min(VW - 18, k.x + 34), y0 = k.y - h - 26;
      c.save(); roundRect(c, x - 6, y0, 12, h, 6); c.fillStyle = 'rgba(8,4,18,.75)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.18)'; c.stroke();
      const p = G.phase === 'pull' ? G.pull : 0;
      if (p > 0) { const g = c.createLinearGradient(0, y0 + h, 0, y0); g.addColorStop(0, '#3ef2ff'); g.addColorStop(0.7, '#ffd36a'); g.addColorStop(1, '#ff3d7f'); c.fillStyle = g; roundRect(c, x - 4, y0 + h * (1 - p) + 2, 8, h * p - 4 > 0 ? h * p - 4 : 0.1, 4); c.fill(); }
      if (G.lastPull != null) { c.fillStyle = '#fff'; c.fillRect(x - 9, y0 + h * (1 - G.lastPull) - 1, 18, 2); }
      if (G.phase === 'pull') { c.font = `800 13px ${FONT}`; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(Math.round(p * 100) + '%', x, y0 - 6); }
      c.restore();
    }
  }

  // =====================================================================
  //  LOOP
  // =====================================================================
  let fpsAcc = 0, fpsN = 0, slow = 0, fast = 0;
  const perf = { frames: 0, ms: [] };
  // fail-safe rendering: an error in one frame never stops the loop; drawing errors step the quality down,
  // then switch to simpler materials, and say so on screen
  let gfxFail = 0, renderOk = 0, lastGameErr = '';
  function gameErr(e) { const m = String(e && e.message || e); if (m !== lastGameErr) { lastGameErr = m; console.error(e); gfxNote('游戏出错：' + m.slice(0, 160)); } }
  function gfxStep(why) {
    gfxFail++; renderOk = 0;
    if (gfxFail === 1 && R3.quality !== 'low') { try { R3.setQuality('low'); layout(); } catch (e) { } gfxNote('画面出错，已改用低画质：' + why); }
    else if (gfxFail <= 2) { try { R3.setQuality('low'); R3.plain(1); layout(); } catch (e) { } gfxNote('画面出错，已改用简化玻璃材质：' + why); }
    else if (gfxFail <= 3) { try { R3.plain(2); } catch (e) { } gfxNote('画面出错，已改用最简材质：' + why); }
    else gfxNote('画面出错（已是最简画质）：' + why);
  }
  function renderFail(e) { console.error(e); if (gfxFail < 5 || renderOk > 0) gfxStep(String(e && e.message || e).slice(0, 140)); renderOk = 0; }
  function gfxWatch() {
    const g = R3.gfx; if (!g) return;
    if (g.shaderError) { const m = g.shaderError; g.shaderError = null; gfxStep('着色器编译失败 ' + m); }
    // a lost GPU context (the phone freed graphics memory): save, then reload on a lower quality once it is back
    if (g.lost && !g.lostShown) { g.lostShown = true; try { saveSession(); } catch (e) { } gfxNote('图形处理器暂时重置中…'); }
    if (g.restored) { g.restored = false; try { saveSession(); if (qualityPref === 'auto') store.set('gfxSafe', 1); } catch (e) { } gfxNote('图形已恢复，正在重新载入…'); setTimeout(() => location.reload(), 300); }
  }
  function frame(now) {
    requestAnimationFrame(frame);   // scheduled first, so one bad frame can never stop the game
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.25) dt = 0.25;
    G.dt = dt;
    const t0 = performance.now();
    try { update(dt); } catch (e) { gameErr(e); }
    try { render(); renderOk++; if (renderOk === 90 && gfxFail) gfxNote(''); } catch (e) { renderFail(e); }
    gfxWatch();
    const t1 = performance.now();
    perf.frames++; if (perf.ms.length < 3000) perf.ms.push(t1 - t0);
    // automatic quality: step down if the device can't hold the frame rate
    if (qualityPref === 'auto') {
      if (dt > 0.024 && dt < 0.25) slow++; else fast++;
      if (slow + fast >= 150) {
        if (slow > 45) { const q = R3.quality === 'high' ? 'medium' : 'low'; if (q !== R3.quality) { R3.setQuality(q); layout(); } }
        slow = fast = 0;
      }
    }
  }
  window.addEventListener('resize', () => { clearTimeout(layout._t); layout._t = setTimeout(layout, 60); });
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { saveSession(); Audio.tensionStop(); cancelPull(); } last = performance.now(); });

  G.lastPull = store.get('lastPull', null);
  try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { G.dlApi = d || null; }).catch(() => { }); } catch (e) { }
  layout();
  initTray();
  if (G_loadNote) console.warn('marble bank rebuilt:', G_loadNote);
  if (S.launches > 0) setTimeout(() => toast(`继续上次对局：${S.balance} 颗弹珠`, 1800), 300);
  requestAnimationFrame(t => { last = t; frame(t); });

  // test hook (used by the headless browser check)
  window.__marbleRush = {
    G, machine, R3, get S() { return S; }, pressStart, perf, shownBalance, finishPour, endRound, cancelPull,
    trayState() { return Object.assign(census(), { minX: tray.reduce((m, q) => Math.min(m, q.x), 999), gate: +T.gate.toFixed(2) }); },
    census, get B() { return B; }, setBasketView, T, beginSwap, setPaySpeed(v) { settings.paySpeed = v; }, loadNote: () => G_loadNote,
    advanceLive(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { G.dt = 1 / 60; update(1 / 60); rs.marbles.flights = T.flights; rs.marbles.baskets = B.baskets; rs.marbles.pour = T.pour; rs.marbles.swap = T.swap; rs.marbles.skipping = T.skip; R3.ext.frame(1 / 60, rs); } return census(); },
    advance(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { G.dt = 1 / 60; update(1 / 60); } return census(); },
    payTest(win) { S.balance += win; B.pay(win); T.payDelay = 0.01; },
    setLook(v) { settings.look = v; }, skipNow, quality: () => ({ pref: qualityPref, now: R3.quality }), insertOne, setInsertMode(v) { settings.insertMode = v; document.body.classList.toggle('manualins', v === 'manual'); },
    addMarbles, roundRoom, topUpOpen, autoBegin, autoStop, AUTO, dailyState, challengeRound, chooseMachine: id => chooseMachine(id), settings, RULES, toggleAddPanel,
    launchWith(p) { if (G.phase === 'ready') { G.pull = p; launch(); } },
    knob() { return { rest: R3.knobRestScreen(), now: R3.knobScreen(), range: pullRangeFrom(R3.knobRestScreen().y), VH, SB } }
  };
})();
