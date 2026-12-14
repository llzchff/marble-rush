/*
 * Marble Rush v6 — real-time 3D renderer (Three.js r187, bundled locally)
 * ---------------------------------------------------------------------
 * Draws the machine as a real 3D object: a cabinet standing in a dim arcade,
 * its board leaning back at the physics tilt, brass and nickel nails with
 * shafts, heads and flanges, a glass cover, a coil-spring launcher, physical
 * buttons and LED modules. It only READS the simulation (physics.js) and the
 * game state; it never changes where the ball goes.
 *
 * Board frame: X = x - 200 (right), Y = 385 - y (up the board), Z = out of the
 * board toward the glass. Units are millimetres, as in the physics.
 */
(function () {
  'use strict';
  const T3 = window.THREE;
  const D2R = Math.PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC","Noto Sans SC",system-ui,sans-serif';

  // ---------- small canvas helpers ----------
  function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(c, srgb) { const t = new T3.CanvasTexture(c); if (srgb !== false) t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 4; return t; }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- 7-segment digits (dark segments stay faintly visible behind the mask) ----------
  const SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
  function segPath(c, seg, x, y, w, h, t) {
    const hh = h / 2, k = t * 0.5, g = t * 0.25;
    c.beginPath();
    const H = (x1, x2, yy) => { c.moveTo(x1 + k + g, yy); c.lineTo(x1 + t + g, yy - k); c.lineTo(x2 - t - g, yy - k); c.lineTo(x2 - k - g, yy); c.lineTo(x2 - t - g, yy + k); c.lineTo(x1 + t + g, yy + k); c.closePath(); };
    const V = (xx, y1, y2) => { c.moveTo(xx, y1 + k + g); c.lineTo(xx + k, y1 + t + g); c.lineTo(xx + k, y2 - t - g); c.lineTo(xx, y2 - k - g); c.lineTo(xx - k, y2 - t - g); c.lineTo(xx - k, y1 + t + g); c.closePath(); };
    switch (seg) {
      case 'a': H(x, x + w, y + k); break; case 'g': H(x, x + w, y + hh); break; case 'd': H(x, x + w, y + h - k); break;
      case 'f': V(x + k, y, y + hh); break; case 'b': V(x + w - k, y, y + hh); break;
      case 'e': V(x + k, y + hh, y + h); break; case 'c': V(x + w - k, y + hh, y + h); break;
    }
  }
  function drawDigits(c, text, digits, W, H, rgb) {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const h = H * 0.72, dw = h * 0.56, gap = h * 0.17, t = h * 0.13;
    const total = digits * dw + (digits - 1) * gap, ox0 = W - total - H * 0.16, oy = (H - h) / 2;
    const str = String(text).padStart(digits, ' ').slice(-digits);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < digits; i++) {
      c.save(); c.translate(ox0 + i * (dw + gap), oy); c.transform(1, 0, -0.07, 1, h * 0.05, 0);
      for (const sg of 'abcdefg') {
        const on = (SEG[str[i]] || '').indexOf(sg) >= 0;
        if (pass === 0 && !on) { segPath(c, sg, 0, 0, dw, h, t); c.fillStyle = `rgba(${rgb},.07)`; c.fill(); }
        if (pass === 1 && on) { segPath(c, sg, 0, 0, dw, h, t); c.fillStyle = `rgb(${rgb})`; c.fill(); segPath(c, sg, 0, 0, dw, h, t * 0.4); c.fillStyle = 'rgba(255,255,255,.5)'; c.fill(); }
      }
      c.restore();
    }
  }

  // =====================================================================
  function MarbleRender3D(o) {
    const machine = o.machine, CFG = o.CFG, RULES = o.RULES;
    const PINS = machine.layout.pins, SEGS = machine.layout.segs, CW = machine.layout.channelWidth;
    const BX = x => x - 200, BY = y => 385 - y;
    const canvas = o.canvas;
    const renderer = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    renderer.outputColorSpace = T3.SRGBColorSpace;
    // fail-safe: a shader that a phone's GPU refuses, or a lost GPU context, is reported instead of leaving a black screen
    const gfx = { shaderError: null, lost: false, plainLevel: 0 };
    renderer.debug.onShaderError = function (gl, program, vs, fs) {
      let log = ''; try { log = (gl.getProgramInfoLog(program) || '') + ' ' + (gl.getShaderInfoLog(fs) || '') + ' ' + (gl.getShaderInfoLog(vs) || ''); } catch (e) { }
      if (!gfx.shaderError) gfx.shaderError = log.replace(/\s+/g, ' ').trim().slice(0, 160) || 'shader compile failed';
      try { console.error('THREE shader error', log); } catch (e) { }
    };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gfx.lost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => { gfx.lost = false; gfx.restored = true; }, false);
    renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
    const scene = new T3.Scene();
    scene.background = new T3.Color(0x07050c);
    const camera = new T3.PerspectiveCamera(30, 1, 30, 30000);
    const pmrem = new T3.PMREMGenerator(renderer);
    const roomEnv = pmrem.fromScene(new T3.RoomEnvironment(), 0.04).texture;
    scene.environment = roomEnv; scene.environmentIntensity = 0.16;

    // ---------------- the room ----------------
    (function room() {
      const fc = cnv(256, 256), f = fc.getContext('2d'), rnd = mulberry(7);
      f.fillStyle = '#17121f'; f.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) { f.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.05})`; f.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5); }
      f.strokeStyle = 'rgba(120,60,170,.18)'; f.lineWidth = 3; for (let i = 0; i < 6; i++) { f.beginPath(); f.arc(rnd() * 256, rnd() * 256, 20 + rnd() * 50, 0, 6.3); f.stroke(); }
      const ft = tex(fc); ft.wrapS = ft.wrapT = T3.RepeatWrapping; ft.repeat.set(14, 14);
      const floor = new T3.Mesh(new T3.PlaneGeometry(14000, 14000), new T3.MeshStandardMaterial({ map: ft, roughness: 0.95, metalness: 0 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
      const wall = new T3.Mesh(new T3.PlaneGeometry(14000, 5000), new T3.MeshStandardMaterial({ color: 0x110c18, roughness: 0.9 }));
      wall.position.set(0, 2500, -1500); scene.add(wall);
      const neon = (col, x, y, w, h) => { const m = new T3.Mesh(new T3.BoxGeometry(w, h, 14), new T3.MeshBasicMaterial({ color: col })); m.position.set(x, y, -1490); scene.add(m); };
      neon(0xff3d7f, -1500, 2100, 900, 18); neon(0x3ef2ff, 1500, 2050, 900, 18); neon(0xffd36a, 0, 2600, 1400, 14);
      // ceiling panels: what the steel ball and the glass reflect from above
      for (const [x, z] of [[-700, 300], [700, 300], [0, 900], [0, -500]]) {
        const p = new T3.Mesh(new T3.PlaneGeometry(900, 360), new T3.MeshBasicMaterial({ color: 0xfff1dc }));
        p.rotation.x = Math.PI / 2; p.position.set(x, 3000, z); scene.add(p);
      }
      // other machines in the dark, left and right
      for (const sx of [-1, 1]) {
        const g = new T3.Mesh(new T3.BoxGeometry(520, 1700, 600), new T3.MeshStandardMaterial({ color: 0x1a1024, roughness: 0.5, metalness: 0.3 }));
        g.position.set(sx * 1150, 850, -250); scene.add(g);
        const s = new T3.Mesh(new T3.PlaneGeometry(420, 300), new T3.MeshBasicMaterial({ color: sx < 0 ? 0x2a1660 : 0x5a1030 }));
        s.position.set(sx * 1150, 1450, 51); scene.add(s);
      }
    })();

    // ---------------- lights ----------------
    scene.add(new T3.HemisphereLight(0xbfb8ff, 0x1a1020, 0.12));
    const key = new T3.DirectionalLight(0xfff3e6, 1.5);
    key.position.set(260, 3200, 1500); key.castShadow = true;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6;
    scene.add(key); scene.add(key.target);
    const fill = new T3.DirectionalLight(0xb9c4ff, 0.35); fill.position.set(-1600, 1400, 1800); scene.add(fill);

    // ---------------- cabinet group in board frame ----------------
    const cab = new T3.Group();
    cab.rotation.x = -(90 - CFG.tiltDeg) * D2R;
    cab.position.set(0, 1080, 0);
    scene.add(cab);
    const W2 = 208, H2 = 393;               // glass opening half sizes (board 400 x 770 + rails)
    const CABW = 236, HEAD_T = 585, DECK_B = -540;

    // materials
    const M = {
      paint: new T3.MeshPhysicalMaterial({ color: 0x1e0833, metalness: 0.15, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.12 }),
      black: new T3.MeshStandardMaterial({ color: 0x0b0910, roughness: 0.55, metalness: 0 }),
      plastic: new T3.MeshStandardMaterial({ color: 0x08070b, roughness: 0.32, metalness: 0 }),
      chrome: new T3.MeshStandardMaterial({ color: 0xe2e6ec, metalness: 1, roughness: 0.1 }),
      brushed: new T3.MeshStandardMaterial({ color: 0x8a909a, metalness: 1, roughness: 0.42 }),
      brass: new T3.MeshStandardMaterial({ color: 0xd7a24c, metalness: 1, roughness: 0.27 }),
      nickel: new T3.MeshStandardMaterial({ color: 0xc8cbd1, metalness: 1, roughness: 0.2 }),
      gold: new T3.MeshStandardMaterial({ color: 0xe3b456, metalness: 1, roughness: 0.18 }),
      rubber: new T3.MeshStandardMaterial({ color: 0x1a1718, roughness: 0.9 }),
      dark: new T3.MeshStandardMaterial({ color: 0x020203, roughness: 0.9 }),
      spring: new T3.MeshStandardMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.25, side: T3.DoubleSide })
    };
    const shadowy = (m, cast, recv) => { m.castShadow = cast !== false; m.receiveShadow = recv !== false; return m; };
    function box(w, h, d, mat, x, y, z, parent) { const m = shadowy(new T3.Mesh(new T3.BoxGeometry(w, h, d), mat)); m.position.set(x, y, z); (parent || cab).add(m); return m; }

    // ---------------- board print (baked into a texture: lacquer, pinstripes, contact shadows) ----------------
    const PXMM = 2.2, TW = Math.round(400 * PXMM), TH = Math.round(770 * PXMM);
    const bc = cnv(TW, TH), b = bc.getContext('2d'), rc = cnv(TW >> 1, TH >> 1), r = rc.getContext('2d');
    function paintBoard() {
      const rnd = mulberry(1212), s = PXMM;
      const g = b.createRadialGradient(TW * 0.5, TH * 0.42, 40, TW * 0.5, TH * 0.5, TH * 0.65);
      g.addColorStop(0, '#3a1462'); g.addColorStop(0.55, '#24093f'); g.addColorStop(1, '#12051f');
      b.fillStyle = g; b.fillRect(0, 0, TW, TH);
      // metal flake in the lacquer
      for (let i = 0; i < 26000; i++) { b.fillStyle = `rgba(255,${200 + rnd() * 55 | 0},${160 + rnd() * 90 | 0},${rnd() * 0.07})`; b.fillRect(rnd() * TW, rnd() * TH, 1, 1); }
      // printed gold pinstripes: inner arch line and lane frames
      b.strokeStyle = 'rgba(227,180,86,.55)'; b.lineWidth = 2;
      b.beginPath(); b.arc(200 * s, 200 * s, 186 * s, Math.PI, 0); b.stroke();
      b.strokeStyle = 'rgba(227,180,86,.25)'; b.lineWidth = 1.2;
      b.beginPath(); b.arc(200 * s, 200 * s, 180 * s, Math.PI, 0); b.stroke();
      // multiplier display surround
      b.strokeStyle = 'rgba(227,180,86,.45)'; b.lineWidth = 2; b.beginPath(); b.arc(200 * s, 172 * s, 112 * s, Math.PI * 1.08, Math.PI * 1.92); b.stroke();
      b.font = `800 ${Math.round(9 * s)}px ${FONT}`; b.textAlign = 'center'; b.fillStyle = 'rgba(227,180,86,.75)';
      for (let i = 0; i < RULES.table.length; i++) { const a = Math.PI * (1.15 + 0.7 * i / (RULES.table.length - 1)); b.fillText(RULES.table[i].lit + ' 槽', (200 + Math.cos(a) * 92) * s, (172 + Math.sin(a) * 92 + 27) * s); }
      // rosette rings
      b.strokeStyle = 'rgba(227,180,86,.3)'; b.lineWidth = 1.5;
      for (const ro of CFG.rosettes) { b.beginPath(); b.arc(ro.x * s, ro.y * s, (CFG.rosetteR + 9) * s, 0, 6.3); b.stroke(); }
      // lane area below the guard rows: darker inlay with channel numbers
      b.fillStyle = 'rgba(0,0,0,.35)'; b.fillRect(0, CFG.dividerTop * s, CFG.fieldRight * s, (CFG.floorY - CFG.dividerTop) * s);
      // tray inlay
      b.fillStyle = '#0d0a12'; b.fillRect(0, 714 * s, 371 * s, 56 * s);
      // soft contact shadows (ambient occlusion) printed where things stand on the board
      const ao = (x, y, rad, a) => { const gg = b.createRadialGradient(x * s, y * s, 0, x * s, y * s, rad * s); gg.addColorStop(0, `rgba(0,0,0,${a})`); gg.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = gg; b.fillRect((x - rad) * s, (y - rad) * s, rad * 2 * s, rad * 2 * s); };
      for (const p of PINS) { ao(p.x, p.y, p.r * 2.6, 0.55); b.fillStyle = 'rgba(0,0,0,.6)'; b.beginPath(); b.arc(p.x * s, p.y * s, p.r * 1.5 * s, 0, 6.3); b.fill(); }
      const aoLine = (x1, y1, x2, y2, wdt, a) => { b.save(); b.strokeStyle = `rgba(0,0,0,${a})`; b.lineCap = 'round'; for (let k = 3; k >= 1; k--) { b.lineWidth = wdt * k * s; b.globalAlpha = 0.35; b.beginPath(); b.moveTo(x1 * s, y1 * s); b.lineTo(x2 * s, y2 * s); b.stroke(); } b.restore(); };
      for (const sg of SEGS) if (sg.kind === 'divider' || sg.kind === 'lane' || sg.kind === 'floor') aoLine(sg.x1, sg.y1, sg.x2, sg.y2, 3.5, 0.8);
      aoLine(0, 200, 0, 770, 5, 0.9); aoLine(400, 200, 400, 770, 5, 0.9);
      b.save(); b.strokeStyle = 'rgba(0,0,0,.5)'; for (let k = 3; k >= 1; k--) { b.lineWidth = 5 * k * s; b.globalAlpha = 0.35; b.beginPath(); b.arc(200 * s, 200 * s, 200 * s, Math.PI, 0); b.stroke(); } b.restore();
      // roughness: lacquer 0.28 with fine variation, worn (rougher) where the ball runs most
      r.fillStyle = 'rgb(72,72,72)'; r.fillRect(0, 0, rc.width, rc.height);
      for (let i = 0; i < 9000; i++) { const v = 60 + rnd() * 40 | 0; r.fillStyle = `rgba(${v},${v},${v},.25)`; r.fillRect(rnd() * rc.width, rnd() * rc.height, 2, 1); }
      const wg = r.createLinearGradient(0, rc.height * 0.6, 0, rc.height); wg.addColorStop(0, 'rgba(140,140,140,0)'); wg.addColorStop(1, 'rgba(140,140,140,.35)');
      r.fillStyle = wg; r.fillRect(0, 0, rc.width, rc.height);
      r.strokeStyle = 'rgba(150,150,150,.12)'; r.lineWidth = 6; r.beginPath(); r.arc(rc.width / 2, rc.width / 2, rc.width / 2 - 14, Math.PI, 0); r.stroke();
    }
    paintBoard();
    const boardTex = tex(bc), boardRough = tex(rc, false);
    const boardMat = new T3.MeshPhysicalMaterial({ map: boardTex, roughnessMap: boardRough, roughness: 1, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.15 });
    // board face: arch on top, square bottom; uv straight from board coords
    {
      const sh = new T3.Shape();
      sh.moveTo(-200, -385); sh.lineTo(200, -385); sh.lineTo(200, 185); sh.absarc(0, 185, 200, 0, Math.PI, false); sh.lineTo(-200, -385);
      const g = new T3.ShapeGeometry(sh, 96), pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 200) / 400, (pos.getY(i) + 385) / 770);
      const m = new T3.Mesh(g, boardMat); m.receiveShadow = true; cab.add(m);
      box(400, 770, 16, M.black, 0, 0, -8.2);
    }
    // the launch lane gets a brushed-steel back plate
    { const m = new T3.Mesh(new T3.PlaneGeometry(26, 385 + 147), M.brushed); m.position.set(187.5, (147 - 385) / 2, 0.15); m.receiveShadow = true; cab.add(m); }

    // ---------------- rails, walls, dividers ----------------
    const RAIL_H = 24;
    {
      const sh = new T3.Shape(); sh.absarc(0, 185, 209, 0, Math.PI, false); sh.lineTo(-200, 185); sh.absarc(0, 185, 200, Math.PI, 0, true); sh.lineTo(209, 185);
      const g = new T3.ExtrudeGeometry(sh, { depth: RAIL_H, bevelEnabled: false, curveSegments: 96 });
      cab.add(shadowy(new T3.Mesh(g, M.gold)));
    }
    box(9, 570, RAIL_H, M.gold, -204.5, 185 - 285, RAIL_H / 2);
    box(9, 570, RAIL_H, M.gold, 204.5, 185 - 285, RAIL_H / 2);
    for (const sg of SEGS) {
      if (sg.kind === 'divider' || sg.kind === 'lane' || sg.kind === 'floor') {
        const x1 = BX(sg.x1), y1 = BY(sg.y1), x2 = BX(sg.x2), y2 = BY(sg.y2), len = Math.hypot(x2 - x1, y2 - y1);
        const th = sg.kind === 'floor' ? 6 : Math.max(2, sg.r * 2), hh = sg.kind === 'divider' ? 19 : RAIL_H;
        const m = box(sg.kind === 'floor' ? len : th, sg.kind === 'floor' ? th : len, hh, sg.kind === 'floor' ? M.brushed : M.chrome, (x1 + x2) / 2, (y1 + y2) / 2 - (sg.kind === 'floor' ? 3 : 0), hh / 2);
        if (sg.kind === 'divider') { const c = shadowy(new T3.Mesh(new T3.CylinderGeometry(sg.r, sg.r, hh, 16), M.chrome)); c.rotation.x = Math.PI / 2; c.position.set(x1, y1, hh / 2); cab.add(c); }
        void m;
      }
    }
    // one-way gate flap at the top of the launch lane, hinged on the cabinet wall
    const gateSeg = SEGS.find(q => q.kind === 'gate');
    const gate = new T3.Group();
    if (gateSeg) {
      const len = Math.hypot(gateSeg.x2 - gateSeg.x1, gateSeg.y2 - gateSeg.y1);
      gate.position.set(BX(gateSeg.x1), BY(gateSeg.y1), 0);
      gate.userData.base = -Math.atan2(gateSeg.y2 - gateSeg.y1, gateSeg.x2 - gateSeg.x1);
      const leaf = box(len, 3, 18, M.chrome, len / 2, 0, 10, gate);
      const pin = shadowy(new T3.Mesh(new T3.CylinderGeometry(3.4, 3.4, 22, 16), M.brass)); pin.rotation.x = Math.PI / 2; pin.position.set(0, 0, 11); gate.add(pin);
      void leaf; cab.add(gate);
    }

    // ---------------- nails: shaft + flange + domed head, one instanced mesh per metal ----------------
    function nailGeometry() {
      const parts = [];
      const shaft = new T3.CylinderGeometry(1, 1, 19, 20, 1, true); shaft.translate(0, 9.5, 0); parts.push(shaft);
      const flange = new T3.CylinderGeometry(1.45, 1.6, 1.2, 20); flange.translate(0, 0.6, 0); parts.push(flange);
      const head = new T3.CylinderGeometry(1.24, 1.24, 1.4, 20); head.translate(0, 19.7, 0); parts.push(head);
      const dome = new T3.SphereGeometry(1.24, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.55, 1); dome.translate(0, 20.4, 0); parts.push(dome);
      const g = T3.mergeGeometries(parts.map(p => p.toNonIndexed()));
      g.rotateX(Math.PI / 2);          // Y-up -> along board Z
      return g;
    }
    const nailGeo = nailGeometry();
    const nailMeshes = {};
    for (const mat of ['brass', 'silver']) {
      const list = PINS.filter(p => p.mat === mat);
      const im = shadowy(new T3.InstancedMesh(nailGeo, mat === 'brass' ? M.brass : M.nickel, list.length));
      const mm = new T3.Matrix4(), q = new T3.Quaternion(), rnd = mulberry(mat === 'brass' ? 3 : 4);
      list.forEach((p, i) => {
        q.setFromAxisAngle(new T3.Vector3(0, 0, 1), rnd() * 6.28);   // random turn so the heads' highlights differ
        mm.compose(new T3.Vector3(BX(p.x), BY(p.y), 0), q, new T3.Vector3(p.r, p.r, 1 + (rnd() - 0.5) * 0.03));
        im.setMatrixAt(i, mm);
      });
      cab.add(im); nailMeshes[mat] = im;
    }

    // ---------------- side blocks above the arch, frame, glass, screws ----------------
    {
      const sh = new T3.Shape(); sh.moveTo(-W2, 185); sh.lineTo(-W2, H2 + 1); sh.lineTo(W2, H2 + 1); sh.lineTo(W2, 185); sh.absarc(0, 185, 208.5, 0, Math.PI, false);
      const g = new T3.ExtrudeGeometry(sh, { depth: 26, bevelEnabled: false, curveSegments: 96 });
      cab.add(shadowy(new T3.Mesh(g, M.paint)));
    }
    box(8, 18, 26, M.paint, -204, -385 - 4, 13); box(8, 18, 26, M.paint, 204, -385 - 4, 13);
    box(2 * W2, 8, 26, M.paint, 0, -389, 13);
    // cabinet shell behind and around the board
    box(CABW * 2, HEAD_T - DECK_B, 130, M.paint, 0, (HEAD_T + DECK_B) / 2, -82);
    for (const sx of [-1, 1]) {
      box(CABW - W2, 2 * H2 + 16, 34, M.paint, sx * (W2 + (CABW - W2) / 2), 0, 0);
      box(4, HEAD_T - DECK_B, 150, M.chrome, sx * (CABW + 2), (HEAD_T + DECK_B) / 2, -60);   // chrome side trim
    }
    // glass edge (5 mm float glass, its green edge visible at the frame)
    const glassZ = 25.5;
    const edgeMat = new T3.MeshPhysicalMaterial({ color: 0x8fd6c0, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.55 });
    box(2 * W2 + 4, 4, 5, edgeMat, 0, H2 + 1, glassZ); box(2 * W2 + 4, 4, 5, edgeMat, 0, -H2 - 1, glassZ);
    box(4, 2 * H2, 5, edgeMat, -W2 - 1, 0, glassZ); box(4, 2 * H2, 5, edgeMat, W2 + 1, 0, glassZ);
    // chrome bezel frame over the glass edge
    const BZ = 16;
    box(2 * W2 + 2 * BZ, BZ, 8, M.chrome, 0, H2 + BZ / 2 - 2, glassZ + 5); box(2 * W2 + 2 * BZ, BZ, 8, M.chrome, 0, -H2 - BZ / 2 + 2, glassZ + 5);
    box(BZ, 2 * H2, 8, M.chrome, -W2 - BZ / 2 + 2, 0, glassZ + 5); box(BZ, 2 * H2, 8, M.chrome, W2 + BZ / 2 - 2, 0, glassZ + 5);
    // screws: domed heads with a slot
    const screwPos = [];
    for (let y = -H2 + 30; y <= H2 - 20; y += 92) { screwPos.push([-W2 - 6, y], [W2 + 6, y]); }
    for (let x = -W2 + 20; x <= W2; x += 104) { screwPos.push([x, H2 + 6], [x, -H2 - 6]); }
    {
      const dome = new T3.SphereGeometry(3.3, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.42, 1); dome.rotateX(Math.PI / 2);
      const sm = shadowy(new T3.InstancedMesh(dome, M.chrome, screwPos.length), false);
      const slot = new T3.InstancedMesh(new T3.BoxGeometry(5.6, 0.9, 0.8), M.dark, screwPos.length);
      const mm = new T3.Matrix4(), q = new T3.Quaternion(), rnd = mulberry(9);
      screwPos.forEach(([x, y], i) => {
        mm.makeTranslation(x, y, glassZ + 9); sm.setMatrixAt(i, mm);
        q.setFromAxisAngle(new T3.Vector3(0, 0, 1), rnd() * 3.14); mm.compose(new T3.Vector3(x, y, glassZ + 10.25), q, new T3.Vector3(1, 1, 1)); slot.setMatrixAt(i, mm);
      });
      cab.add(sm); cab.add(slot);
    }
    // glass: only its reflection is added (it would otherwise darken what's behind), plus a faint tint
    const scratchC = cnv(512, 512); (function () {
      const c = scratchC.getContext('2d'), rnd = mulberry(55); c.fillStyle = 'rgb(18,18,18)'; c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 160; i++) { c.strokeStyle = `rgba(255,255,255,${0.05 + rnd() * 0.12})`; c.lineWidth = 0.6; const x = rnd() * 512, y = rnd() * 512, a = rnd() * 6.28, l = 6 + rnd() * 60; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
      for (let i = 0; i < 40; i++) { c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 0.5; c.beginPath(); const x = rnd() * 512, y = rnd() * 512; c.arc(x, y, 30 + rnd() * 140, rnd() * 6, rnd() * 6 + 0.6); c.stroke(); }
    })();
    const glassRough = tex(scratchC, false);
    const glassReflect = new T3.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.05, roughnessMap: glassRough, specularIntensity: 1, ior: 1.52,
      transparent: true, blending: T3.AdditiveBlending, depthWrite: false, envMapIntensity: 0.45 });
    const glassTint = new T3.MeshBasicMaterial({ color: 0x0a1a1c, transparent: true, opacity: 0.06, depthWrite: false });
    const glassGeo = new T3.PlaneGeometry(2 * W2, 2 * H2);
    const glass1 = new T3.Mesh(glassGeo, glassTint); glass1.position.z = glassZ - 0.5; glass1.renderOrder = 10; cab.add(glass1);
    const glass2 = new T3.Mesh(glassGeo, glassReflect); glass2.position.z = glassZ + 2; glass2.renderOrder = 11; cab.add(glass2);

    // ---------------- header: marquee, LED modules, buttons ----------------
    const HEAD_Y0 = H2 + BZ - 2, HEAD_Z = 58;
    box(CABW * 2, HEAD_T - HEAD_Y0, HEAD_Z - 26, M.paint, 0, (HEAD_T + HEAD_Y0) / 2, 26 + (HEAD_Z - 26) / 2);
    box(CABW * 2 + 4, 5, HEAD_Z + 6, M.chrome, 0, HEAD_Y0 - 1, HEAD_Z / 2 - 2);   // chrome lip
    box(CABW * 2 + 4, 5, HEAD_Z + 6, M.chrome, 0, HEAD_T + 2, HEAD_Z / 2 - 2);
    // printed header face
    const hc = cnv(1024, 512), hx = hc.getContext('2d');
    const HEAD_H = HEAD_T - HEAD_Y0;
    const hmm = (x, y) => [(x + CABW) / (2 * CABW) * 1024, (HEAD_T - y) / HEAD_H * 512];
    const retexters = [], headLabels = [];   // stage 3: fixed cabinet text is repainted when 简/繁 changes
    retexters.push(() => { paintBoard(); boardTex.needsUpdate = true; });   // v7: the board's 'N 槽' labels follow the machine
    function paintHeadBg() {
      const g = hx.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#30104f'); g.addColorStop(1, '#1a0830');
      hx.fillStyle = g; hx.fillRect(0, 0, 1024, 512);
      const rnd = mulberry(77); for (let i = 0; i < 9000; i++) { hx.fillStyle = `rgba(255,220,170,${rnd() * 0.06})`; hx.fillRect(rnd() * 1024, rnd() * 512, 1, 1); }
      hx.strokeStyle = 'rgba(227,180,86,.6)'; hx.lineWidth = 3; rr(hx, 14, 14, 996, 484, 26); hx.stroke();
    }
    paintHeadBg();
    function headLabel(text, x, y) { if (text) headLabels.push([text, x, y]); const [px, py] = hmm(x, y); hx.font = `800 26px ${FONT}`; hx.textAlign = 'left'; hx.fillStyle = 'rgba(255,211,106,.9)'; hx.fillText(text, px, py); }
    const headMat = new T3.MeshPhysicalMaterial({ map: null, roughness: 0.4, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 });
    const headFace = new T3.Mesh(new T3.PlaneGeometry(CABW * 2, HEAD_H), headMat); headFace.position.set(0, (HEAD_T + HEAD_Y0) / 2, HEAD_Z + 0.05); headFace.receiveShadow = true; cab.add(headFace);

    // marquee: back-lit translucent panel with the title
    const mq = cnv(1024, 160), mqx = mq.getContext('2d');
    function paintMarquee() {
      const g = mqx.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, '#2a0a3a'); g.addColorStop(0.5, '#4a1250'); g.addColorStop(1, '#2a0a3a');
      mqx.fillStyle = g; mqx.fillRect(0, 0, 1024, 160);
      mqx.font = `900 104px ${FONT}`; mqx.textAlign = 'center'; mqx.textBaseline = 'middle';
      const tg = mqx.createLinearGradient(0, 30, 0, 130); tg.addColorStop(0, '#fff6d5'); tg.addColorStop(0.55, '#ffd36a'); tg.addColorStop(1, '#ff8a2e');
      mqx.fillStyle = 'rgba(255,61,127,.55)'; mqx.fillText('弹珠狂潮', 512, 86); mqx.fillStyle = tg; mqx.fillText('弹珠狂潮', 512, 82);
      mqx.font = `800 22px ${FONT}`; mqx.fillStyle = 'rgba(62,242,255,.8)'; mqx.fillText('MARBLE  RUSH  ·  300', 512, 145);
    }
    paintMarquee();
    const MQ_W = 330, MQ_H = 52, MQ_Y = HEAD_T - 40;
    const mqTex = tex(mq);
    retexters.push(() => { paintMarquee(); mqTex.needsUpdate = true; });
    const mqMat = new T3.MeshStandardMaterial({ map: mqTex, emissiveMap: mqTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 });
    const mqMesh = new T3.Mesh(new T3.PlaneGeometry(MQ_W, MQ_H), mqMat); mqMesh.position.set(0, MQ_Y, HEAD_Z + 2.3); cab.add(mqMesh);
    box(MQ_W + 10, MQ_H + 10, 3, M.chrome, 0, MQ_Y, HEAD_Z + 0.2).castShadow = false;
    box(MQ_W + 4, MQ_H + 4, 3.2, M.dark, 0, MQ_Y, HEAD_Z + 0.3).castShadow = false;

    // LED module: black housing, segment display (unlit segments faintly visible), smoked acrylic mask
    const leds = {};
    function ledModule(keyName, label, digits, rgb, x, y, w, h) {
      const c = cnv(Math.round(w * 4), Math.round(h * 4)), t = tex(c);
      const g = new T3.Group(); g.position.set(x, y, HEAD_Z);
      box(w + 8, h + 8, 6, M.plastic, 0, 0, 1, g);
      box(w + 3, h + 3, 6.4, M.chrome, 0, 0, 1, g).castShadow = false;
      box(w + 1, h + 1, 6.6, M.plastic, 0, 0, 1.2, g).castShadow = false;
      const disp = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ map: t, toneMapped: false })); disp.position.z = 4.9; g.add(disp);
      const mask = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshPhysicalMaterial({ color: 0x1a0610, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, specularIntensity: 0.6, envMapIntensity: 0.6 }));
      mask.position.z = 5.6; g.add(mask);
      cab.add(g);
      if (label) headLabel(label, x - w / 2, y + h / 2 + 10);
      leds[keyName] = { c, t, digits, rgb, text: null, group: g };
      return leds[keyName];
    }
    ledModule('bal', '弹珠', 6, '255,200,90', -118, HEAD_Y0 + 92, 180, 50);
    ledModule('bet', '本局投入', 3, '62,242,255', 46, HEAD_Y0 + 92, 100, 50);
    ledModule('mult', '倍率', 2, '255,61,127', 160, HEAD_Y0 + 92, 72, 50);
    // VFD-style stats strip
    const vf = cnv(1024, 64), vfx = vf.getContext('2d'), vfTex = tex(vf);
    const vfMesh = new T3.Mesh(new T3.PlaneGeometry(420, 24), new T3.MeshBasicMaterial({ map: vfTex, toneMapped: false }));
    vfMesh.position.set(0, HEAD_Y0 + 34, HEAD_Z + 3.8); cab.add(vfMesh);
    box(428, 30, 6, M.plastic, 0, HEAD_Y0 + 34, HEAD_Z + 0.5);
    { const mk = new T3.Mesh(new T3.PlaneGeometry(420, 24), new T3.MeshPhysicalMaterial({ color: 0x041410, roughness: 0.06, transparent: true, opacity: 0.3, specularIntensity: 1 })); mk.position.set(0, HEAD_Y0 + 34, HEAD_Z + 4.2); cab.add(mk); }
    let vfText = null;

    // physical push buttons (cap travels in, springs back with a little overshoot)
    const pickables = [];
    const buttons = {};
    function iconTex(draw, col) {
      const c = cnv(128, 128), x = c.getContext('2d');
      x.fillStyle = col || '#1c1428'; x.fillRect(0, 0, 128, 128);
      x.translate(64, 64); x.strokeStyle = x.fillStyle = '#ffd36a'; x.lineWidth = 7; x.lineCap = 'round'; draw(x);
      return tex(c);
    }
    function pushButton(name, opts) {
      const g = new T3.Group(); g.position.set(opts.x, opts.y, opts.z);
      const round = opts.round !== false;
      const r0 = opts.r;
      // bezel
      if (round) {
        const bez = shadowy(new T3.Mesh(new T3.TorusGeometry(r0 + 2.5, 2.6, 12, 40), M.chrome)); bez.position.z = 1.5; g.add(bez);
        const well = new T3.Mesh(new T3.CylinderGeometry(r0 + 1, r0 + 1, 4, 40), M.dark); well.rotation.x = Math.PI / 2; well.position.z = 0.5; g.add(well);
      } else { box(r0 * 2 + 8, r0 * 2 + 8, 3, M.chrome, 0, 0, 1, g); box(r0 * 2 + 3, r0 * 2 + 3, 3.4, M.dark, 0, 0, 1.2, g); }
      // cap: translucent plastic with the legend underneath
      const capMat = new T3.MeshPhysicalMaterial({ color: opts.legend ? 0xffffff : opts.color, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05,
        map: opts.legend || null, emissive: opts.glow || 0x000000, emissiveIntensity: 0, emissiveMap: opts.legend || null });
      let capGeo;
      if (round) { capGeo = new T3.CylinderGeometry(r0, r0 * 1.02, opts.h, 40); capGeo.rotateX(Math.PI / 2); }
      else { capGeo = new T3.BoxGeometry(r0 * 2, r0 * 2, opts.h); }
      const cap = shadowy(new T3.Mesh(capGeo, capMat)); cap.position.z = opts.h / 2 + 2; g.add(cap);
      let top = null;
      if (round) {
        const tg = new T3.CircleGeometry(r0 * 0.98, 40); top = new T3.Mesh(tg, capMat); top.position.z = opts.h / 2 + 0.01; cap.add(top);
        const dome = new T3.SphereGeometry(r0 * 0.98, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.16, 1); dome.rotateX(Math.PI / 2);
        const dm = new T3.Mesh(dome, capMat); dm.position.z = opts.h / 2; cap.add(dm);
      }
      cab.add(g);
      cap.userData.act = name; pickables.push(cap); if (top) { top.userData.act = name; }
      const hit = new T3.Mesh(round ? new T3.CircleGeometry(r0 + 8, 24) : new T3.PlaneGeometry(r0 * 2 + 14, r0 * 2 + 14), new T3.MeshBasicMaterial({ visible: false }));
      hit.position.z = opts.h + 3; hit.userData.act = name; g.add(hit); pickables.push(hit);
      buttons[name] = { g, cap, capMat, baseZ: opts.h / 2 + 2, x: 0, v: 0, target: 0, glow: opts.glow || 0 };
      return buttons[name];
    }
    pushButton('menu', { x: -CABW + 26, y: HEAD_T - 26, z: HEAD_Z, r: 11, h: 7, round: false, color: 0x2a1c3c,
      legend: iconTex(x => { for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(-30, i * 20); x.lineTo(30, i * 20); x.stroke(); } }) });
    const soundTex = on => iconTex(x => { x.beginPath(); x.moveTo(-34, -12); x.lineTo(-16, -12); x.lineTo(4, -30); x.lineTo(4, 30); x.lineTo(-16, 12); x.lineTo(-34, 12); x.closePath(); x.fill();
      if (on) { x.beginPath(); x.arc(8, 0, 20, -0.9, 0.9); x.stroke(); x.beginPath(); x.arc(8, 0, 34, -0.9, 0.9); x.stroke(); } else { x.beginPath(); x.moveTo(16, -16); x.lineTo(40, 16); x.moveTo(40, -16); x.lineTo(16, 16); x.stroke(); } });
    const vibeTex = on => iconTex(x => { rr(x, -16, -32, 32, 64, 7); x.stroke(); if (on) { x.beginPath(); x.moveTo(-32, -16); x.lineTo(-26, 0); x.lineTo(-32, 16); x.moveTo(32, -16); x.lineTo(26, 0); x.lineTo(32, 16); x.stroke(); } });
    const iconTexs = { s1: soundTex(true), s0: soundTex(false), v1: vibeTex(true), v0: vibeTex(false) };
    pushButton('sound', { x: CABW - 60, y: HEAD_T - 26, z: HEAD_Z, r: 11, h: 7, round: false, color: 0x2a1c3c, legend: iconTexs.s1 });
    pushButton('vibe', { x: CABW - 26, y: HEAD_T - 26, z: HEAD_Z, r: 11, h: 7, round: false, color: 0x2a1c3c, legend: iconTexs.v1 });
    headLabel('', 0, 0);
    const headTex = tex(hc); headMat.map = headTex; headMat.needsUpdate = true;
    retexters.push(() => { paintHeadBg(); const keep = headLabels.splice(0); for (const [t, x, y] of keep) headLabel(t, x, y); headTex.needsUpdate = true; });

    // ---------------- deck (control panel under the board) ----------------
    const DECK_T = -H2 - BZ + 2, DECK_Z = 50;
    box(CABW * 2, DECK_T - DECK_B, DECK_Z - 26, M.paint, 0, (DECK_T + DECK_B) / 2, 26 + (DECK_Z - 26) / 2);
    box(CABW * 2 + 4, 5, DECK_Z + 6, M.chrome, 0, DECK_B - 2, DECK_Z / 2 - 2);
    const deckPlate = box(CABW * 2 - 20, DECK_T - DECK_B - 16, 2, M.black, 0, (DECK_T + DECK_B) / 2, DECK_Z + 1); deckPlate.castShadow = false;
    const DY = (DECK_T + DECK_B) / 2;
    const legendTex = (txt, sub, col, bg) => { const c = cnv(256, 256), x = c.getContext('2d');
      const paint = () => { x.fillStyle = bg; x.fillRect(0, 0, 256, 256);
        x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 ${sub ? 78 : 120}px ${FONT}`; x.fillText(txt, 128, sub ? 112 : 132);
        if (sub) { x.font = `800 34px ${FONT}`; x.fillText(sub, 128, 178); } };
      paint(); const t = tex(c); retexters.push(() => { paint(); t.needsUpdate = true; }); return t; };
    pushButton('minus', { x: -186, y: DY, z: DECK_Z + 2, r: 17, h: 9, color: 0x3d4a6a, legend: legendTex('－', '', '#e8f2ff', '#3d4a6a'), glow: 0x9fc4ff });
    pushButton('plus', { x: -36, y: DY, z: DECK_Z + 2, r: 17, h: 9, color: 0x3d4a6a, legend: legendTex('＋', '', '#e8f2ff', '#3d4a6a'), glow: 0x9fc4ff });
    pushButton('start', { x: 70, y: DY, z: DECK_Z + 2, r: 30, h: 12, color: 0xc0143c, legend: legendTex('开始', 'START', '#fff2f5', '#c0143c'), glow: 0xff3060 });
    // bet LED on the deck
    {
      const w = 92, h = 40, c = cnv(w * 4, h * 4), t = tex(c), g = new T3.Group(); g.position.set(-111, DY + 4, DECK_Z + 2);
      box(w + 8, h + 8, 6, M.plastic, 0, 0, 1, g); box(w + 3, h + 3, 6.4, M.chrome, 0, 0, 1, g).castShadow = false; box(w + 1, h + 1, 6.6, M.plastic, 0, 0, 1.2, g).castShadow = false;
      const disp = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ map: t, toneMapped: false })); disp.position.z = 4.9; g.add(disp);
      const mask = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshPhysicalMaterial({ color: 0x06141a, roughness: 0.06, transparent: true, opacity: 0.22, specularIntensity: 0.6 })); mask.position.z = 5.6; g.add(mask);
      const hit = new T3.Mesh(new T3.PlaneGeometry(w + 10, h + 10), new T3.MeshBasicMaterial({ visible: false })); hit.position.z = 7; hit.userData.act = 'bet'; g.add(hit); pickables.push(hit);
      cab.add(g); leds.bet2 = { c, t, digits: 3, rgb: '62,242,255', text: null };
    }
    // plunger knob slot and knob (the knob is on the plunger rod, so it moves exactly with the plunger)
    const KNOB_X = BX(CFG.laneX), KNOB_Y0 = DECK_T - 22;
    box(12, 96, 3, M.dark, KNOB_X, KNOB_Y0 - 40, DECK_Z + 1.6).castShadow = false;
    box(18, 102, 2.5, M.chrome, KNOB_X, KNOB_Y0 - 40, DECK_Z + 1.2).castShadow = false;
    const knob = new T3.Group(); cab.add(knob);
    {
      const stem = shadowy(new T3.Mesh(new T3.CylinderGeometry(3.2, 3.2, 26, 16), M.chrome)); stem.rotation.x = Math.PI / 2; stem.position.z = DECK_Z + 12; knob.add(stem);
      const kb = shadowy(new T3.Mesh(new T3.SphereGeometry(15, 32, 20), new T3.MeshPhysicalMaterial({ color: 0xd0164a, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04 })));
      kb.position.z = DECK_Z + 28; knob.add(kb); kb.userData.act = 'knob'; pickables.push(kb);
      const hit = new T3.Mesh(new T3.CircleGeometry(30, 20), new T3.MeshBasicMaterial({ visible: false })); hit.position.z = DECK_Z + 44; hit.userData.act = 'knob'; knob.add(hit); pickables.push(hit);
    }

    // ---------------- launcher: rod, plunger head with rubber pad, coil spring, end stop ----------------
    const LZ = CFG.ballR;                         // the rod runs at ball-centre height
    const LX = BX(CFG.laneX);
    const plHead = new T3.Group(); cab.add(plHead);
    {
      const pad = shadowy(new T3.Mesh(new T3.CylinderGeometry(9.5, 9.5, 3, 24), M.rubber)); pad.position.y = -1.5; plHead.add(pad);
      const head = shadowy(new T3.Mesh(new T3.CylinderGeometry(10.5, 10.5, 6, 24), M.chrome)); head.position.y = -6; plHead.add(head);
      const washer = shadowy(new T3.Mesh(new T3.CylinderGeometry(8.6, 8.6, 1.6, 24), M.brushed)); washer.position.y = -9.6; plHead.add(washer);
    }
    const rod = shadowy(new T3.Mesh(new T3.CylinderGeometry(2.6, 2.6, 1, 12), M.chrome)); cab.add(rod);
    const STOP_Y = BY(792);
    { const st = box(26, 4, 22, M.brushed, LX, STOP_Y - 2, 11); void st; const bush = shadowy(new T3.Mesh(new T3.CylinderGeometry(5, 5, 8, 16), M.brass)); bush.position.set(LX, STOP_Y + 2, LZ); cab.add(bush); }
    // coil spring as a deformable tube: wire 1.7 mm, coil radius 8 mm, 12 turns, closed ends
    const SPR = { turns: 12, R: 8, w: 0.85, seg: 18, rad: 8 };
    const sprN = SPR.turns * SPR.seg + 1;
    const sprGeo = new T3.BufferGeometry();
    const sprPos = new Float32Array(sprN * SPR.rad * 3), sprNor = new Float32Array(sprN * SPR.rad * 3), sprIdx = [];
    for (let i = 0; i < sprN - 1; i++) for (let j = 0; j < SPR.rad; j++) { const a = i * SPR.rad + j, b2 = i * SPR.rad + (j + 1) % SPR.rad, c = a + SPR.rad, d = b2 + SPR.rad; sprIdx.push(a, c, b2, b2, c, d); }
    sprGeo.setAttribute('position', new T3.BufferAttribute(sprPos, 3).setUsage(T3.DynamicDrawUsage));
    sprGeo.setAttribute('normal', new T3.BufferAttribute(sprNor, 3).setUsage(T3.DynamicDrawUsage));
    sprGeo.setIndex(sprIdx);
    const spring = shadowy(new T3.Mesh(sprGeo, M.spring)); spring.frustumCulled = false; cab.add(spring);
    const surge = { a: 0, t: 0, lastC: 0 };
    function updateSpring(yTop, yBot, dt) {
      surge.t += dt; const A = surge.a * Math.exp(-surge.t / 0.22);
      const L = yTop - yBot, dead = 0.9 / SPR.turns, solid = 2 * SPR.w;
      const activeLen = Math.max(L - 2 * 0.9 * solid, SPR.turns * solid * 0.8);
      for (let i = 0; i < sprN; i++) {
        const s = i / (sprN - 1), th = s * SPR.turns * Math.PI * 2;
        let ax;
        if (s < dead) ax = yBot + s / dead * 0.9 * solid;
        else if (s > 1 - dead) ax = yTop - (1 - s) / dead * 0.9 * solid;
        else ax = yBot + 0.9 * solid + (s - dead) / (1 - 2 * dead) * activeLen;
        ax += A * Math.sin(Math.PI * s) * Math.sin(surge.t * 2 * Math.PI * 26);    // surge wave after release
        const cx = LX + SPR.R * Math.cos(th), cz = LZ + SPR.R * Math.sin(th);
        for (let j = 0; j < SPR.rad; j++) {
          const ph = j / SPR.rad * Math.PI * 2, cr = Math.cos(ph), sr = Math.sin(ph);
          const nx = Math.cos(th) * cr, ny = sr, nz = Math.sin(th) * cr, k = (i * SPR.rad + j) * 3;
          sprNor[k] = nx; sprNor[k + 1] = ny; sprNor[k + 2] = nz;
          sprPos[k] = cx + nx * SPR.w; sprPos[k + 1] = ax + ny * SPR.w; sprPos[k + 2] = cz + nz * SPR.w;
        }
      }
      sprGeo.attributes.position.needsUpdate = true; sprGeo.attributes.normal.needsUpdate = true;
    }

    // ---------------- multiplier display inlaid in the board (flush lenses: the ball can roll over them) ----------------
    const multLens = [];
    for (let i = 0; i < RULES.table.length; i++) {
      const a = Math.PI * (1.15 + 0.7 * i / (RULES.table.length - 1));
      const x = 200 + Math.cos(a) * 92, y = 172 + Math.sin(a) * 92;
      const c = cnv(128, 128), x2 = c.getContext('2d');
      // v7: painted from the active machine's table, repainted when the machine changes
      const paintLens = () => {
        const lg = x2.createRadialGradient(54, 50, 6, 64, 64, 64); lg.addColorStop(0, '#fff2c8'); lg.addColorStop(0.6, '#ffb02e'); lg.addColorStop(1, '#a8320c');
        x2.fillStyle = lg; x2.fillRect(0, 0, 128, 128);
        const lbl = RULES.table[i].mult + '×';
        x2.fillStyle = '#3a1200'; x2.font = `900 ${lbl.length > 3 ? 40 : 50}px ${FONT}`; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(lbl, 64, 66); };
      paintLens();
      const t = tex(c); retexters.push(() => { paintLens(); t.needsUpdate = true; });
      const mat = new T3.MeshPhysicalMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.15, clearcoat: 1, color: 0x6a4a3a });
      const lens = new T3.Mesh(new T3.CircleGeometry(16.5, 40), mat); lens.position.set(BX(x), BY(y), 0.35); cab.add(lens);
      const ring = shadowy(new T3.Mesh(new T3.RingGeometry(16.5, 19.5, 40), M.gold), false); ring.position.set(BX(x), BY(y), 0.4); cab.add(ring);
      multLens.push(mat);
    }
    const ro = cnv(512, 256), rox = ro.getContext('2d'), roTex = tex(ro);
    const roMesh = new T3.Mesh(new T3.PlaneGeometry(132, 66), new T3.MeshBasicMaterial({ map: roTex, toneMapped: false })); roMesh.position.set(0, BY(178), 0.35); cab.add(roMesh);
    { const fr = shadowy(new T3.Mesh(new T3.RingGeometry(0.5, 1, 4, 1), M.gold), false); fr.visible = false; cab.add(fr); }
    box(138, 3, 0.8, M.gold, 0, BY(178) + 34.5, 0.4).castShadow = false; box(138, 3, 0.8, M.gold, 0, BY(178) - 34.5, 0.4).castShadow = false;
    box(3, 72, 0.8, M.gold, -67.5, BY(178), 0.4).castShadow = false; box(3, 72, 0.8, M.gold, 67.5, BY(178), 0.4).castShadow = false;
    let roKey = null;

    // ---------------- rail LED bulbs ----------------
    const RL_N = 41;
    const bulbs = new T3.InstancedMesh(new T3.SphereGeometry(1.9, 10, 8), new T3.MeshBasicMaterial({ toneMapped: false }), RL_N);
    { const mm = new T3.Matrix4(); for (let i = 0; i < RL_N; i++) { const a = Math.PI * i / (RL_N - 1); mm.makeTranslation(Math.cos(a) * 204.5, 185 + Math.sin(a) * 204.5, RAIL_H + 1.2); bulbs.setMatrixAt(i, mm); bulbs.setColorAt(i, new T3.Color(0x222222)); } }
    cab.add(bulbs);

    // ---------------- channel lamps: frosted lenses behind each channel + a light pool ----------------
    const chanMats = [];
    for (let i = 0; i < 12; i++) {
      const x0 = i * CW + 3, w = CW - 6, y0 = CFG.dividerTop + 4, y1 = CFG.floorY - 2;
      const mat = new T3.MeshStandardMaterial({ color: 0x241a30, roughness: 0.55, emissive: 0x000000, emissiveIntensity: 1 });
      const m = new T3.Mesh(new T3.PlaneGeometry(w, y1 - y0), mat); m.position.set(BX(x0 + w / 2), BY((y0 + y1) / 2), 0.3); m.receiveShadow = true; cab.add(m);
      chanMats.push(mat);
    }
    const lampPool = [];
    for (let i = 0; i < 5; i++) { const l = new T3.PointLight(0xffffff, 0, 300, 2); l.position.set(0, BY(690), 9); cab.add(l); lampPool.push(l); }
    // warm marquee light under the header lip, lighting the top of the board
    const lip = new T3.PointLight(0xffe2b0, 0, 1400, 2); lip.position.set(0, H2 + 10, 150); cab.add(lip);

    // ---------------- steel ball ----------------
    const ballScratch = cnv(512, 256); (function () {
      const c = ballScratch.getContext('2d'), rnd = mulberry(31); c.fillStyle = 'rgb(20,20,20)'; c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 90; i++) { c.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.25})`; c.lineWidth = 0.7 + rnd(); const x = rnd() * 512, y = 30 + rnd() * 196, a = rnd() * 6.28, l = 4 + rnd() * 26; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
      for (let i = 0; i < 50; i++) { c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(rnd() * 512, 20 + rnd() * 216, 0.8 + rnd() * 1.2, 0, 6.3); c.fill(); }
    })();
    const ballRough = tex(ballScratch, false);
    const ballMat = new T3.MeshStandardMaterial({ color: 0xc6cad1, metalness: 1, roughness: 0.45, roughnessMap: ballRough, envMapIntensity: 1 });
    const ball = new T3.Mesh(new T3.SphereGeometry(CFG.ballR, 48, 32), ballMat); ball.castShadow = true; cab.add(ball);
    // soft contact shadow under the ball (ambient occlusion where it touches the board)
    const blobC = cnv(64, 64); { const c = blobC.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.35, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    const blobMat = new T3.MeshBasicMaterial({ map: tex(blobC), transparent: true, depthWrite: false });
    const blob = new T3.Mesh(new T3.PlaneGeometry(26, 26), blobMat); blob.renderOrder = 2; cab.add(blob);
    let cubeRT = null, cubeCam = null, cubeEvery = 1, cubeTick = 0, cubeIdle = 99; const lastCube = { x: -99, y: -99 };
    function setupCube(size) {
      if (cubeRT) { cubeRT.dispose(); cubeRT = null; }
      if (!size) { ballMat.envMap = null; ballMat.needsUpdate = true; return; }
      cubeRT = new T3.WebGLCubeRenderTarget(size, { type: T3.HalfFloatType });
      cubeCam = new T3.CubeCamera(4, 20000, cubeRT);
      ballMat.envMap = cubeRT.texture; ballMat.needsUpdate = true;
    }
    const ballQ = new T3.Quaternion();

    // ---------------- upper tray walls, insert gate and the hopper mouth (marbles: marbles3d.js) ----------------
    let trayGeoBuilt = false;
    function buildTray(TG) {
      if (trayGeoBuilt) return; trayGeoBuilt = true;
      const fl = (x1, y1, x2, y2, hgt, mat) => { const X1 = BX(x1), Y1 = BY(y1), X2 = BX(x2), Y2 = BY(y2), len = Math.hypot(X2 - X1, Y2 - Y1); const m = box(len, 3, hgt, mat, (X1 + X2) / 2, (Y1 + Y2) / 2 - 1.5, hgt / 2); m.rotation.z = Math.atan2(Y2 - Y1, X2 - X1); };
      fl(TG.L, TG.floorAt(TG.L) + 1.5, TG.HOLE0, TG.floorAt(TG.HOLE0) + 1.5, 12, M.brushed);
      box(3, 54, 14, M.brushed, BX(TG.L) - 1.5, BY(744), 7); box(3, 54, 14, M.brushed, BX(TG.R) + 1.5, BY(744), 7);
      const hole = new T3.Mesh(new T3.PlaneGeometry(TG.HOLE1 - TG.HOLE0, 26), M.dark); hole.position.set(BX((TG.HOLE0 + TG.HOLE1) / 2), BY(TG.floorAt(TG.HOLE0) + 8), 0.4); cab.add(hole);
      // the chute the payout drops out of (above the bounded tray area, so new marbles start inside it)
      box(16, 10, 16, M.chrome, BX(TG.CHUTE_X), BY(717), 8);
      box(12, 3, 16.5, M.dark, BX(TG.CHUTE_X), BY(721), 8).castShadow = false;
      const gm = new T3.Group(); gm.position.set(BX(TG.GATE + 1), BY(TG.floorAt(TG.GATE)), 0); box(3, 14, 12, M.chrome, 0, 7, 6, gm); cab.add(gm); trayGate = gm;
    }
    let trayGate = null;
    buildTray(o.TG);
    const ext = window.MarbleStage2({ T3, scene, cab, camera, renderer, M, BX, BY, CFG, machine, TG: o.TG, DECK_B, CABW, W2, cnv, tex, drawDigits, mergeGeometries: T3.mergeGeometries });

    // =====================================================================
    //  CAMERA
    // =====================================================================
    const view = { yaw: 0, pitch: 0, zoom: 1 };
    const fit = { D: 2000, tx: 0, ty: 0, VW: 1, VH: 1, st: 0, sb: 0 };
    const tmpV = new T3.Vector3(), tmpV2 = new T3.Vector3();
    const camBase = { tilt: 20 * D2R }, camTgtW = new T3.Vector3();
    function camDir() {
      const p = camBase.tilt + view.pitch, y = view.yaw;
      return new T3.Vector3(Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p));
    }
    function placeCamera(D, tx, ty, shakeX, shakeY) {
      const d = camDir();
      const tgt = new T3.Vector3(tx, ty, 20);
      const pos = tgt.clone().addScaledVector(d, D);
      cab.updateMatrixWorld(true);
      camera.position.copy(cab.localToWorld(pos.clone()));
      if (shakeX || shakeY) camera.position.add(new T3.Vector3(shakeX, shakeY, 0));
      camera.up.copy(new T3.Vector3(0, 1, 0).applyQuaternion(cab.quaternion));
      camTgtW.copy(cab.localToWorld(tgt.clone())); camera.lookAt(camTgtW);
      camera.updateMatrixWorld(true);
    }
    const FIT_PTS = [];
    function fitCamera() {
      const narrow = fit.VW / fit.VH < 0.8;
      const xe = narrow ? W2 + 14 : CABW + 6;
      FIT_PTS.length = 0;
      for (const x of [-xe, xe]) for (const y of [HEAD_T + 4, DECK_B - 4]) for (const z of [0, y > 0 ? HEAD_Z : DECK_Z + 40]) FIT_PTS.push(new T3.Vector3(x, y, z));
      if (FIT_PTS_EXTRA) for (const p of FIT_PTS_EXTRA) FIT_PTS.push(p);
      camera.aspect = fit.VW / fit.VH; camera.fov = narrow ? 30 : 26; camera.updateProjectionMatrix();
      const topN = 1 - 2 * fit.st / fit.VH, botN = -1 + 2 * fit.sb / fit.VH;
      let D = 2400, tx = 0, ty = 20;
      for (let it = 0; it < 7; it++) {
        placeCamera(D, tx, ty);
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (const p of FIT_PTS) { tmpV.copy(p); cab.localToWorld(tmpV); tmpV.project(camera); x0 = Math.min(x0, tmpV.x); x1 = Math.max(x1, tmpV.x); y0 = Math.min(y0, tmpV.y); y1 = Math.max(y1, tmpV.y); }
        const wR = (x1 - x0) / 1.98, hR = (y1 - y0) / ((topN - botN) * 0.985);
        D *= Math.max(wR, hR);
        // re-centre: shift target by the bbox offset converted back to board mm (approximate)
        const mmPerN = (HEAD_T - DECK_B + (FIT_PTS_EXTRA ? 200 : 0)) / Math.max(0.2, y1 - y0);
        ty += ((y0 + y1) / 2 - (topN + botN) / 2) * mmPerN;
        tx += ((x0 + x1) / 2) * mmPerN;
      }
      fit.D = D; fit.tx = tx; fit.ty = ty;
    }
    function fitWithShelf() {
      fitCamera(); const base = { D: fit.D, tx: fit.tx, ty: fit.ty };
      const extra = ext.fitPointsLocal(); const keep = FIT_PTS.slice();
      FIT_PTS_EXTRA = extra; fitCamera(); FIT_PTS_EXTRA = null;
      if (fit.D > base.D * (camera.aspect > 1 ? 1.35 : 1.1)) { fit.D = base.D; fit.tx = base.tx; fit.ty = base.ty; fit.shelf = false; } else fit.shelf = true;
      void keep;
    }
    let FIT_PTS_EXTRA = null;

    // =====================================================================
    //  QUALITY
    // =====================================================================
    let quality = 'high', pixelRatio = 1;
    function setQuality(q) {
      quality = q;
      const dpr = window.devicePixelRatio || 1;
      pixelRatio = q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 1);
      renderer.setPixelRatio(pixelRatio);
      renderer.shadowMap.enabled = q !== 'low';
      const ms = q === 'high' ? 2048 : 1024;
      if (key.shadow.mapSize.x !== ms) { key.shadow.mapSize.set(ms, ms); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
      key.shadow.radius = q === 'high' ? 3 : 1;
      setupCube(q === 'high' ? 128 : q === 'medium' ? 64 : 0);
      cubeEvery = q === 'high' ? 1 : 2;
      ballMat.roughness = q === 'low' ? 0.6 : 0.45;
      if (ext) ext.setQuality(q);
      scene.traverse(o2 => { if (o2.material) { const ms2 = Array.isArray(o2.material) ? o2.material : [o2.material]; ms2.forEach(m => m.needsUpdate = true); } });
      renderer.setSize(fit.VW, fit.VH, false);
      renderer.shadowMap.needsUpdate = true;
    }
    function setupShadowCam() {
      // shadow frustum hugging the cabinet front, in light space
      const sc = key.shadow.camera;
      sc.left = -520; sc.right = 520; sc.top = 720; sc.bottom = -720; sc.near = 1500; sc.far = 5200;
      cab.updateMatrixWorld(true);
      key.target.position.copy(cab.localToWorld(new T3.Vector3(0, 0, 0)));
      key.position.copy(key.target.position).add(new T3.Vector3(260, 3000, 1600));
      sc.updateProjectionMatrix();
    }
    setupShadowCam();

    // =====================================================================
    //  PER-FRAME UPDATE
    // =====================================================================
    const colMult = m => m >= 8 ? [255, 61, 127] : m >= 6 ? [255, 140, 60] : [62, 242, 255];
    const tmpM = new T3.Matrix4(), tmpQ = new T3.Quaternion(), tmpS = new T3.Vector3(1, 1, 1), tmpC = new T3.Color();
    let time = 0, sinkZ = 0, lastPhase = '';
    function updateLED(L, text) {
      if (L.text === text) return; L.text = text;
      drawDigits(L.c.getContext('2d'), text, L.digits, L.c.width, L.c.height, L.rgb); L.t.needsUpdate = true;
    }
    // ---- power (stage 3): every lamp, LED and light of the cabinet follows the mains switch ----
    let powerSet = null;
    function powerParts() {
      if (powerSet) return powerSet;
      const mats = new Set(), lights = [];
      cab.traverse(o => {
        if (o.isLight) { lights.push(o); o.__d = Math.random() * 0.8; }
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0 || m.emissiveMap || (m.isMeshBasicMaterial && m.map && m.toneMapped === false)) mats.add(m);
      });
      for (const m of mats) m.__d = Math.random() * 0.8;
      return (powerSet = { mats: [...mats], lights });
    }
    function powerLevel(p, d) {
      // p: seconds since the switch, negative when switching off. Each lamp warms up after its own delay with a short flicker.
      if (p == null) return 1;
      if (p < 0) return Math.max(0, 1 + p / 0.35) * (1 - 0.15 * Math.random() * (p > -0.3 ? 1 : 0));
      const k = (p - 0.25 - d) / 0.35;
      if (k <= 0) return 0;
      if (k >= 1) return 1;
      return k * (0.55 + 0.45 * (Math.sin(k * 47 + d * 90) > 0 ? 1 : 0.2));
    }
    function powerBefore() { if (!powerSet) return; for (const m of powerSet.mats) { if (m.__base != null) m.emissiveIntensity = m.__base; if (m.__col) m.color.copy(m.__col); } for (const l of powerSet.lights) if (l.__base != null) l.intensity = l.__base; }
    function powerAfter(p) {
      if (p === 1 || p == null) { if (powerSet) { for (const m of powerSet.mats) { m.__base = null; if (m.__col) { m.color.copy(m.__col); m.__col = null; } } for (const l of powerSet.lights) l.__base = null; } return; }
      const P = powerParts();
      for (const m of P.mats) { const lv = powerLevel(p, m.__d); if (m.emissiveIntensity != null) { m.__base = m.emissiveIntensity; m.emissiveIntensity *= lv; } if ((m.emissiveMap || m.isMeshBasicMaterial) && m.color) { if (!m.__col) m.__col = m.color.clone(); m.color.copy(m.__col).multiplyScalar((m.isMeshBasicMaterial ? 0.04 : 0.12) + (m.isMeshBasicMaterial ? 0.96 : 0.88) * lv); } }
      for (const l of P.lights) { l.__base = l.intensity; l.intensity *= powerLevel(p, l.__d); }
    }
    function frame(dt, st) {
      time += dt;
      powerBefore();
      const G = st.G, S = st.S, b = machine.ball, pl = machine.plunger;
      // --- LEDs ---
      updateLED(leds.bal, String(st.shownBalance));
      updateLED(leds.bet, String(st.betShown));
      updateLED(leds.bet2, String(st.betShown));
      updateLED(leds.mult, G.mult ? String(G.mult) : '--');
      const vt = st.statsText;
      if (vt !== vfText) {
        vfText = vt; vfx.fillStyle = '#000'; vfx.fillRect(0, 0, 1024, 64);
        vfx.fillStyle = 'rgba(80,255,200,.06)'; for (let x = 0; x < 1024; x += 6) vfx.fillRect(x, 0, 1, 64);
        vfx.font = `800 ${vt.length > 3 ? 29 : 40}px ${FONT}`; vfx.textBaseline = 'middle'; vfx.textAlign = 'center';
        vt.forEach((p, i) => { vfx.fillStyle = p[1]; vfx.fillText(p[0], 1024 * (i + 0.5) / vt.length, 34); });
        vfTex.needsUpdate = true;
      }
      // --- readout inlaid in the board ---
      const big = G.mult ? G.mult + '×' : (G.phase === 'select' && G.rouletteIdx >= 0 ? RULES.table[G.rouletteIdx].mult + '×' : '--');
      const rk = big + '|' + st.caption;
      if (rk !== roKey) {
        roKey = rk; rox.fillStyle = '#050208'; rox.fillRect(0, 0, 512, 256);
        rox.textAlign = 'center'; rox.textBaseline = 'middle';
        rox.font = `900 128px ${FONT}`; const tg = rox.createLinearGradient(0, 30, 0, 170); tg.addColorStop(0, '#fff6d5'); tg.addColorStop(0.6, '#ffd36a'); tg.addColorStop(1, '#ff7a2e');
        rox.fillStyle = tg; rox.fillText(big, 256, 104);
        rox.font = `700 34px ${FONT}`; rox.fillStyle = 'rgba(62,242,255,.85)'; rox.fillText(st.caption, 256, 214);
        // dot-matrix mask
        rox.fillStyle = 'rgba(0,0,0,.42)'; for (let y = 0; y < 256; y += 5) rox.fillRect(0, y, 512, 1.6); for (let x = 0; x < 512; x += 5) rox.fillRect(x, 0, 1.6, 256);
        roTex.needsUpdate = true;
      }
      // --- multiplier lenses ---
      for (let i = 0; i < multLens.length; i++) {
        const m = RULES.table[i].mult;
        let on = false; if (G.phase === 'select') on = G.rouletteIdx === i; else if (G.mult === m) on = true;
        const target = on ? (G.mult === m && G.phase !== 'select' ? 1.1 + 0.25 * Math.sin(time * 9) : 1.4) : 0;
        multLens[i].emissiveIntensity += (target - multLens[i].emissiveIntensity) * Math.min(1, dt * 30);
      }
      // --- channel lamps and the light pool ---
      let li = 0;
      const lit = G.litSet;
      for (let i = 0; i < 12; i++) {
        let on = lit.has(i), lev = 0;
        const chase = G.phase === 'light' && ((G.chaseStep % 12) === i || ((G.chaseStep * 7) % 12) === i);
        const winning = G.phase === 'result' && G.lastResult && G.resultChannel === i;
        if (winning) lev = 0.75 + 0.25 * Math.sin(time * 18); else if (G.antic === i) lev = 1.1 + 0.3 * Math.sin(time * 30); else if (on) lev = 0.8 + 0.12 * Math.sin(time * 4 + i); else if (chase) lev = 0.9;
        const c = winning ? [255, 211, 106] : colMult(G.mult || 2);
        chanMats[i].emissive.setRGB(c[0] / 255 * lev * 0.55, c[1] / 255 * lev * 0.55, c[2] / 255 * lev * 0.55);
        if (lev > 0 && li < lampPool.length) {
          const l = lampPool[li++]; l.position.set(BX((i + 0.5) * CW), BY(CFG.floorY - 22), 10); l.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255); l.intensity = 9000 * lev;
        }
      }
      for (; li < lampPool.length; li++) lampPool[li].intensity = 0;
      lip.intensity = 30000;
      // --- rail LEDs ---
      const speed = G.phase === 'flight' ? 22 : G.phase === 'select' ? 30 : 7;
      for (let i = 0; i < RL_N; i++) {
        const ph = ((RL_N - 1 - i) - time * speed) % 8, on = (ph + 8) % 8 < 2.2;
        if (on) { const k = G.phase === 'result' && G.lastResult ? (i % 2 ? 0xffd36a : 0xff3d7f) : (i % 3 === 0 ? 0xff3d7f : i % 3 === 1 ? 0x3ef2ff : 0xffd36a); tmpC.set(k).multiplyScalar(1.6); }
        else tmpC.setRGB(0.09, 0.08, 0.1);
        bulbs.setColorAt(i, tmpC);
      }
      bulbs.instanceColor.needsUpdate = true;
      // --- buttons: damped spring travel of each cap ---
      for (const n in buttons) {
        const B = buttons[n], down = st.pressed[n] ? 1 : 0;
        const k = 1400, c = 46; B.v += (k * (down - B.x) - c * B.v) * dt; B.x += B.v * dt; if (B.x < -0.15) { B.x = -0.15; B.v = 0; }
        B.cap.position.z = B.baseZ - B.x * (n === 'start' ? 5 : 3);
        const en = st.enabled[n] !== false;
        B.capMat.emissiveIntensity = n === 'start' ? (en ? 0.35 + 0.3 * Math.sin(time * 4) : 0.02) : (en ? 0.18 : 0.02);
        B.capMat.opacity = 1;
      }
      buttons.sound.capMat.map = buttons.sound.capMat.emissiveMap = st.sound ? iconTexs.s1 : iconTexs.s0;
      buttons.vibe.capMat.map = buttons.vibe.capMat.emissiveMap = st.vibe ? iconTexs.v1 : iconTexs.v0;
      // --- launcher ---
      const faceY = BY(CFG.plungerRestY + pl.c);
      if (surge.lastC - pl.c > 6 && pl.c < 4) { surge.a = clamp((surge.lastC) / CFG.plungerMaxPull, 0.2, 1) * 2.6; surge.t = 0; }
      if (pl.c > surge.lastC + 0.01 || pl.c > 3) surge.peak = pl.c;
      surge.lastC = pl.c;
      plHead.position.set(LX, faceY, LZ);
      updateSpring(faceY - 10.4, STOP_Y + 2, dt);
      const rodTop = faceY - 10, rodBot = KNOB_Y0 - pl.c - 6;
      rod.scale.y = rodTop - rodBot; rod.position.set(LX, (rodTop + rodBot) / 2, LZ); rod.rotation.set(0, 0, 0);
      knob.position.set(KNOB_X, KNOB_Y0 - pl.c, 0);
      // --- gate flap ---
      if (gateSeg) { const open = !machine.gateArmed && G.phase === 'flight' && b.y < 300 && b.x > CFG.fieldRight; const tgt = gate.userData.base - (open ? 0.9 : 0); gate.rotation.z += (tgt - gate.rotation.z) * Math.min(1, dt * 18); }
      // --- ball: rolls on the board; after a round it drops through the channel's recovery hole,
      //     runs back behind the board and rises out of the hole in the launch lane onto the plunger ---
      const RC = st.recycle;
      let bxp = b.x, byp = b.y, z, bvis = st.ballVisible;
      if (RC) {
        const SINK = 0.3, HID = 0.72;
        if (RC.t < SINK) { bxp = RC.x; byp = RC.y; sinkZ = Math.max(sinkZ, RC.t / SINK); z = CFG.ballR - sinkZ * 26; bvis = bvis && sinkZ < 0.98; }
        else if (RC.t < HID) { bvis = false; z = -26; }
        else { const k = clamp((RC.t - HID) / Math.max(0.05, RC.dur - HID), 0, 1); z = -26 + (CFG.ballR + 26) * (1 - Math.pow(1 - k, 3)); sinkZ = 0; }
      } else {
        if (G.phase === 'result' && G.phaseT > 0.9) sinkZ = Math.min(1, sinkZ + dt * 2.6); else if (G.phase !== 'result') sinkZ = 0;
        z = CFG.ballR - sinkZ * 26; bvis = bvis && sinkZ < 0.98;
      }
      const u = Math.hypot(b.ux || 0, b.uy || 0);
      if (u > 1e-3) {
        // board frame: surface velocity (ux, -uy); spin axis n x u
        const ax = new T3.Vector3(b.uy, b.ux, 0).normalize();
        tmpQ.setFromAxisAngle(ax, u * dt / CFG.ballR); ballQ.premultiply(tmpQ);
      }
      ball.position.set(BX(bxp), BY(byp), z); ball.quaternion.copy(ballQ);
      ball.visible = bvis;
      blob.position.set(BX(bxp) + 1.2, BY(byp) - 0.8, 0.45); blob.visible = ball.visible && z > 0; blobMat.opacity = clamp(z / CFG.ballR, 0, 1);
      // --- glass marbles, baskets, chute, cup ---
      ext.frame(dt, st);
      if (trayGate) trayGate.rotation.z = st.trayGateOpen * 1.2;
      // --- camera ---
      const sh = st.shake || 0;
      placeCamera(fit.D / view.zoom, fit.tx, fit.ty, sh ? (Math.random() - 0.5) * 5 * sh : 0, sh ? (Math.random() - 0.5) * 5 * sh : 0);
      ext.applyView(camera, dt, camTgtW);
      if (phaseChanged(G.phase)) renderer.shadowMap.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;
      powerAfter(st.power == null ? null : st.power);
      renderer.render(scene, camera);
      // the ball's reflections come from a cube camera at the ball: nearby LEDs, nails and board show in it
      const moved = Math.abs(b.x - lastCube.x) + Math.abs(b.y - lastCube.y) > 0.5;
      if (cubeCam && ball.visible && (moved || ++cubeIdle > 30) && (++cubeTick % cubeEvery === 0)) {
        lastCube.x = b.x; lastCube.y = b.y; cubeIdle = 0;
        ball.visible = false; blob.visible = false; glass2.visible = false;
        cab.updateMatrixWorld(true); tmpV.set(BX(bxp), BY(byp), z); cab.localToWorld(tmpV); cubeCam.position.copy(tmpV);
        cubeCam.update(renderer, scene);
        ball.visible = true; blob.visible = true; glass2.visible = true;
      }
    }
    function phaseChanged(p) { const c = p !== lastPhase; lastPhase = p; return c; }

    // =====================================================================
    //  API
    // =====================================================================
    const ray = new T3.Raycaster(), ndc = new T3.Vector2();
    const api = {
      renderer, scene, camera, view,
      resize(VW, VH, st, sb) { fit.VW = VW; fit.VH = VH; fit.st = st; fit.sb = sb; renderer.setSize(VW, VH, false); fitWithShelf(); },
      setView(v, instant) { ext.setView(v, instant); }, get viewMode() { return ext.view; }, ext, get shelfInView() { return !!fit.shelf; },
      setQuality, get quality() { return quality; },
      frame,
      pick(x, y) {
        ndc.set(x / fit.VW * 2 - 1, -(y / fit.VH) * 2 + 1); ray.setFromCamera(ndc, camera);
        const h = ray.intersectObjects(pickables, false); return h.length ? h[0].object.userData.act : null;
      },
      // physics coords (mm, y down) + height above the board -> CSS px
      retext() { for (const f of retexters) f(); },
      project(x, y, z) { tmpV2.set(BX(x), BY(y), z || 0); cab.localToWorld(tmpV2); tmpV2.project(camera); return { x: (tmpV2.x + 1) / 2 * fit.VW, y: (1 - tmpV2.y) / 2 * fit.VH }; },
      projectBoard(X, Y, Z) { tmpV2.set(X, Y, Z || 0); cab.localToWorld(tmpV2); tmpV2.project(camera); return { x: (tmpV2.x + 1) / 2 * fit.VW, y: (1 - tmpV2.y) / 2 * fit.VH }; },
      boardRect() { const a = api.project(0, 0, 0), b2 = api.project(400, 770, 0), c = api.project(0, 770, 0), d = api.project(400, 0, 0); return { x0: Math.min(a.x, c.x), x1: Math.max(b2.x, d.x), y0: Math.min(a.y, d.y), y1: Math.max(b2.y, c.y) }; },
      knobScreen() { return api.projectBoard(KNOB_X, KNOB_Y0 - machine.plunger.c, DECK_Z + 28); },
      knobRestScreen() { return api.projectBoard(KNOB_X, KNOB_Y0, DECK_Z + 28); },
      resetView() { view.yaw = 0; view.pitch = 0; view.zoom = 1; },
      gfx,
      // simpler materials for a GPU that can't compile the glass and metal shaders (1: no refraction or clear coat; 2: basic standard materials)
      plain(level) {
        if (level <= gfx.plainLevel) return; gfx.plainLevel = level;
        const seen = new Map();
        scene.traverse(o2 => {
          if (!o2.material) return;
          const list = Array.isArray(o2.material) ? o2.material : [o2.material];
          const out = list.map(m => {
            if (seen.has(m)) return seen.get(m);
            let r = m;
            if (m.isMeshPhysicalMaterial) {
              if (level >= 2) {
                r = new T3.MeshStandardMaterial(); T3.MeshStandardMaterial.prototype.copy.call(r, m);   // keeps maps, offsets, sides and the rest
                r.onBeforeCompile = m.onBeforeCompile; if (m.customProgramCacheKey !== T3.Material.prototype.customProgramCacheKey) r.customProgramCacheKey = m.customProgramCacheKey;
                if (m.transmission > 0) { r.transparent = true; r.opacity = Math.min(m.opacity, 0.45); r.depthWrite = false; }
              } else {
                if (m.transmission > 0) { m.transparent = true; m.opacity = Math.min(m.opacity, 0.45); m.depthWrite = false; }
                m.transmission = 0; m.thickness = 0; m.clearcoat = 0; m.sheen = 0; m.iridescence = 0; if ('dispersion' in m) m.dispersion = 0; m.needsUpdate = true;
              }
            }
            seen.set(m, r); return r;
          });
          o2.material = Array.isArray(o2.material) ? out : out[0];
        });
        gfx.shaderError = null;
      },
      info() { return Object.assign({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, quality, pixelRatio, cube: cubeRT ? cubeRT.width : 0, shelf: !!fit.shelf }, ext.info()); }
    };
    setQuality('high');
    return api;
  }
  window.MarbleRender3D = MarbleRender3D;
})();
