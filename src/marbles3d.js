/*
 * Marble Rush v6 — stage 2 renderer parts: glass marbles, baskets, guide chute,
 * loading cup, basket shelf, the line of baskets beside the machine, and the
 * basket view camera. Like render3d.js it only READS the game state.
 *
 * Glass marbles are two-part instanced meshes: a glass shell (real transmission
 * on high/medium quality) and, inside it, an opaque core: the four vanes of a
 * cat's-eye, the twisted ribbon of a swirl, or a few air bubbles.
 */
(function () {
  'use strict';
  function MarbleStage2(E) {
    const T3 = E.T3, cab = E.cab, scene = E.scene, BX = E.BX, BY = E.BY, M = E.M;
    const MR = 4.6, PILE = window.MarblePile, BASKET_N = 300;
    const D2R = Math.PI / 180;
    const tmpV = new T3.Vector3(), tmpV2 = new T3.Vector3(), tmpQ = new T3.Quaternion(), tmpQ2 = new T3.Quaternion(), tmpQ3 = new T3.Quaternion(), tmpM = new T3.Matrix4(), tmpS = new T3.Vector3(1, 1, 1), tmpC = new T3.Color();
    const Y_AXIS = new T3.Vector3(0, 1, 0);

    // ---------------------------------------------------------------- looks
    function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const CLEAR_T = [0xeef7f3, 0xe8f3ea, 0xf3f2ea, 0xe9f0f6];
    const TINT = [0xc98d45, 0x4566b8, 0x4f8d62, 0x8d8a85, 0x8f72ad, 0x3f8f97];
    const MILK = [0x9cc2a3, 0xe6e1d6, 0xd2b184, 0xa5bfd3, 0xcf968a, 0xb9a7cf];
    const VANE = [0xb8362a, 0x2a62c4, 0xd89a1e, 0x2a8a52, 0xe4e1da, 0x6a3a98, 0xd0602a];
    const RIB = [[0xc23b2a, 0xece4d2], [0x2a6f92, 0xefe6d0], [0xd98f2e, 0x3a52c0], [0x3a8a52, 0xe8dfc8], [0x7a3a9a, 0xe0d8c0], [0x1e1e22, 0xd8a33a]];
    const KIND_P = [0.18, 0.48, 0.70, 0.88, 1];   // clear | cat's-eye | swirl | milky | tinted
    const lookCache = new Map();
    function look(seed) {
      let L = lookCache.get(seed); if (L) return L;
      if (lookCache.size > 30000) lookCache.clear();
      const r = rng(seed), u = r();
      const k = u < KIND_P[0] ? 0 : u < KIND_P[1] ? 1 : u < KIND_P[2] ? 2 : u < KIND_P[3] ? 3 : 4;
      const pick = a => a[(r() * a.length) | 0];
      L = { k, shell: 0, c1: 0, c2: 0, bub: false, milky: k === 3 };
      if (k === 0) { L.shell = pick(CLEAR_T); L.bub = true; }
      else if (k === 1) { L.shell = pick(CLEAR_T); L.c1 = pick(VANE); L.bub = r() < 0.35; }
      else if (k === 2) { L.shell = pick(CLEAR_T); const p = pick(RIB); L.c1 = p[0]; L.c2 = p[1]; }
      else if (k === 3) { L.shell = pick(MILK); }
      else { L.shell = pick(TINT); L.bub = true; }
      // a fixed random orientation, so no two cores line up the same way
      const a1 = r() * 6.2832, a2 = Math.acos(2 * r() - 1), a3 = r() * 6.2832;
      L.q = new T3.Quaternion().setFromEuler(new T3.Euler(a2, a1, a3));
      lookCache.set(seed, L); return L;
    }
    const lookOf = (bseed, slot) => ((bseed ^ Math.imul(slot + 1, 2654435761)) >>> 0);

    // ---------------------------------------------------------------- marble meshes
    const MAXI = 7000;
    const shellGeo = new T3.SphereGeometry(MR, 16, 11);   // stage 3: fewer triangles per marble (was 20x14)
    const clearMat = new T3.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.03, transmission: 1, thickness: 6.5, ior: 1.5, specularIntensity: 1, envMapIntensity: 1.2 });
    const milkMat = new T3.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.22, transmission: 0.45, thickness: 9, ior: 1.5, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1 });
    // cores: vanes (one colour) and the swirl ribbon (two colours: aStripe picks colour 2)
    const coreMat = new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0, side: T3.DoubleSide });
    coreMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aCol2; attribute float aStripe; varying vec3 vCol2; varying float vStripe;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCol2 = aCol2; vStripe = aStripe;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol2; varying float vStripe;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vCol2, vStripe);');
    };
    function vaneGeo() {
      const a = new T3.SphereGeometry(1, 18, 10); a.scale(MR * 0.8, MR * 0.66, MR * 0.07);
      const b = a.clone(); b.rotateY(Math.PI / 2);
      const g = E.mergeGeometries([a.toNonIndexed(), b.toNonIndexed()]);
      g.setAttribute('aStripe', new T3.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
      return g;
    }
    function ribbonGeo() {
      const U = 22, V = 8, pos = [], nor = [], st = [], idx = [];
      for (let i = 0; i <= U; i++) {
        const u = -0.84 + 1.68 * i / U, y = u * MR, w = 0.58 * MR * Math.sqrt(Math.max(0.02, 1 - u * u / 0.75)), a = u * Math.PI * 1.1;
        for (let j = 0; j <= V; j++) {
          const v = -1 + 2 * j / V; pos.push(Math.cos(a) * v * w, y, Math.sin(a) * v * w); nor.push(-Math.sin(a), 0, Math.cos(a));
          st.push(Math.abs(v) < 0.38 ? 1 : 0);
        }
      }
      for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + 1, c = a + V + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3));
      g.setAttribute('aStripe', new T3.Float32BufferAttribute(st, 1)); g.setIndex(idx);
      return g;
    }
    function bubbleGeo() {
      const parts = [[0.42, 0.2, 0.12, 0.1], [-0.32, -0.38, 0.22, 0.065], [0.1, 0.48, -0.36, 0.05], [-0.2, 0.1, -0.5, 0.04]].map(([x, y, z, r]) => { const s = new T3.SphereGeometry(MR * r, 8, 6); s.translate(x * MR, y * MR, z * MR); return s.toNonIndexed(); });
      return E.mergeGeometries(parts);
    }
    function inst(geo, mat, cast) {
      const m = new T3.InstancedMesh(geo, mat, MAXI); m.count = 0; m.frustumCulled = false;
      m.castShadow = !!cast; m.receiveShadow = true;
      m.instanceMatrix.setUsage(T3.DynamicDrawUsage);
      m.setColorAt(0, tmpC.set(0xffffff)); m.instanceColor.setUsage(T3.DynamicDrawUsage);
      scene.add(m); return m;
    }
    const mClear = inst(shellGeo, clearMat, true), mMilk = inst(shellGeo, milkMat, true);
    const vg = vaneGeo(), rg = ribbonGeo();
    const col2V = new T3.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3), col2R = new T3.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3);
    vg.setAttribute('aCol2', col2V); rg.setAttribute('aCol2', col2R);
    const mVane = inst(vg, coreMat, false), mRib = inst(rg, coreMat, false);
    const mBub = inst(bubbleGeo(), new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0.2, envMapIntensity: 2.4 }), false);
    const counts = { clear: 0, milk: 0, vane: 0, rib: 0, bub: 0 };
    function addMarble(pos, q, L) {
      tmpM.compose(pos, q, tmpS);
      if (L.milky) { if (counts.milk < MAXI) { mMilk.setMatrixAt(counts.milk, tmpM); mMilk.setColorAt(counts.milk, tmpC.set(L.shell)); counts.milk++; } }
      else if (counts.clear < MAXI) { mClear.setMatrixAt(counts.clear, tmpM); mClear.setColorAt(counts.clear, tmpC.set(L.shell)); counts.clear++; }
      if (L.k === 1 && counts.vane < MAXI) { mVane.setMatrixAt(counts.vane, tmpM); mVane.setColorAt(counts.vane, tmpC.set(L.c1)); counts.vane++; }
      if (L.k === 2 && counts.rib < MAXI) { const i = counts.rib++; mRib.setMatrixAt(i, tmpM); mRib.setColorAt(i, tmpC.set(L.c1)); tmpC.set(L.c2); col2R.setXYZ(i, tmpC.r, tmpC.g, tmpC.b); }
      if (L.bub && counts.bub < MAXI) { mBub.setMatrixAt(counts.bub, tmpM); counts.bub++; }
    }
    function flush() {
      for (const [m, n] of [[mClear, counts.clear], [mMilk, counts.milk], [mVane, counts.vane], [mRib, counts.rib], [mBub, counts.bub]]) {
        m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      col2R.needsUpdate = true;
      counts.clear = counts.milk = counts.vane = counts.rib = counts.bub = 0;
    }
    let total = 0;

    // ---------------------------------------------------------------- pile template
    const SLOT = []; for (let i = 0; i < BASKET_N; i++) SLOT.push(new T3.Vector3(PILE.p[i * 3] / 10, PILE.p[i * 3 + 1] / 10, PILE.p[i * 3 + 2] / 10));
    // slots seen from outside when a basket is full (the rest are buried under them)
    const TOPSLOTS = (function () {
      const cell = 7, top = new Map(), key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
      for (const p of SLOT) { const k = key(p.x, p.z); top.set(k, Math.max(top.get(k) || 0, p.y)); }
      const out = []; SLOT.forEach((p, i) => { if (p.y > (top.get(key(p.x, p.z)) || 0) - 1.4 * MR || Math.abs(p.x) > PILE.hx - 1.3 * MR || Math.abs(p.z) > PILE.hz - 1.3 * MR) out.push(i); });
      return out;
    })();

    // ---------------------------------------------------------------- fixed parts: chute, shelf, stand, cup
    cab.updateMatrixWorld(true);
    const W = (x, y, z) => cab.localToWorld(new T3.Vector3(x, y, z));
    const CHUTE_BX = BX(E.TG.CHUTE_X);
    const P0 = W(CHUTE_BX, E.DECK_B + 2, 22);                 // where the guide chute leaves the cabinet
    const P1 = P0.clone().add(new T3.Vector3(0, -46, 58));      // its mouth over the basket
    const BH = 48, BW = 2 * PILE.hx + 6, BD = 2 * PILE.hz + 6;  // basket outside sizes
    const RIM_Y = P1.y - 7, SHELF_Y = RIM_Y - BH;
    const SLOT0 = new T3.Vector3(P1.x - PILE.drop[0], SHELF_Y, P1.z - PILE.drop[1]);
    const SHELF_STEP = BW + 12, SHELF_N = 4;
    const SHELF_X0 = SLOT0.x - BW / 2 - 10, SHELF_X1 = SLOT0.x + (SHELF_N - 1) * SHELF_STEP + BW / 2 + 10;
    const TOWER_X0 = Math.max(E.CABW + 120, SHELF_X1 + 90), STACK = new T3.Vector3(-E.CABW - 150, 0, SLOT0.z);
    const metal = M.brushed, paint = M.paint;
    function wbox(w, h, d, mat, x, y, z, cast) { const m = new T3.Mesh(new T3.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast !== false; m.receiveShadow = true; scene.add(m); return m; }
    // stand under the cabinet, the shelf in front of it, and the shelf's lip
    const deckLow = W(0, E.DECK_B, 0);
    wbox(2 * E.CABW, deckLow.y, 560, paint, 0, deckLow.y / 2, deckLow.z - 290);
    wbox(SHELF_X1 - SHELF_X0, 8, BD + 26, metal, (SHELF_X0 + SHELF_X1) / 2, SHELF_Y - 4, SLOT0.z);
    for (const sx of [SHELF_X0 + 6, SHELF_X1 - 6]) wbox(8, 60, 8, metal, sx, SHELF_Y - 38, SLOT0.z - BD / 2);
    wbox(SHELF_X1 - SHELF_X0, 16, 4, M.black, (SHELF_X0 + SHELF_X1) / 2, SHELF_Y - 6, SLOT0.z + BD / 2 + 15);
    // basket counter on the shelf lip, in front of the basket under the chute
    const ledC = E.cnv(160, 48), ledT = E.tex(ledC);
    { const g = new T3.Mesh(new T3.PlaneGeometry(40, 12), new T3.MeshBasicMaterial({ map: ledT, toneMapped: false })); g.position.set(SLOT0.x - 4, SHELF_Y - 6, SLOT0.z + BD / 2 + 17.2); scene.add(g);
      const lc = E.cnv(128, 48), lx = lc.getContext('2d'); lx.fillStyle = '#000'; lx.fillRect(0, 0, 128, 48); lx.fillStyle = '#ffcf6a'; lx.font = '800 30px sans-serif'; lx.textBaseline = 'middle'; lx.fillText('/300', 6, 26);
      const l2 = new T3.Mesh(new T3.PlaneGeometry(30, 11), new T3.MeshBasicMaterial({ map: E.tex(lc), toneMapped: false })); l2.position.set(SLOT0.x + 32, SHELF_Y - 6, SLOT0.z + BD / 2 + 17.2); scene.add(l2); }
    let ledText = null;
    // the guide chute: a clear tube from the cabinet down to the basket mouth, with collars
    const tubeMat = new T3.MeshPhysicalMaterial({ color: 0xdff4ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: T3.DoubleSide, specularIntensity: 1 });
    { const len = P0.distanceTo(P1); const t = new T3.Mesh(new T3.CylinderGeometry(7.2, 7.2, len, 20, 1, true), tubeMat); t.position.copy(P0).add(P1).multiplyScalar(0.5);
      t.quaternion.setFromUnitVectors(Y_AXIS, tmpV.copy(P0).sub(P1).normalize()); t.renderOrder = 5; scene.add(t);
      for (const [p, r] of [[P0, 9.5], [P1, 8.6]]) { const c = new T3.Mesh(new T3.CylinderGeometry(r, r, 5, 20, 1, true), M.chrome); c.position.copy(p); c.quaternion.copy(t.quaternion); scene.add(c); } }
    // loading cup on the left of the glass: a basket is tipped into it and the marbles roll into the tray
    const CUP_L = new T3.Vector3(-E.W2 - 8, BY(694), 34);
    { const g = new T3.Group(); g.position.copy(CUP_L);
      const cup = new T3.Mesh(new T3.CylinderGeometry(15, 10, 22, 24, 1, true), M.chrome); cup.rotation.x = Math.PI / 2; cup.material.side = T3.DoubleSide; g.add(cup);
      const bot = new T3.Mesh(new T3.CircleGeometry(10, 20), M.dark); bot.position.z = -10; g.add(bot);
      const ring = new T3.Mesh(new T3.TorusGeometry(15, 1.6, 8, 28), M.chrome); ring.position.z = 11; g.add(ring);
      cab.add(g); }
    const CUP = W(CUP_L.x, CUP_L.y, CUP_L.z + 10);
    // where the marbles come out into the tray, and the steel ball's return hole in the launch lane
    { const h = new T3.Mesh(new T3.CircleGeometry(MR + 1.4, 18), M.dark); h.rotation.y = Math.PI / 2; h.position.set(BX(E.TG.L) + 0.3, BY(E.TG.ENTRY_Y), MR + 0.5); cab.add(h); }
    const ballRest = { x: E.machine.ball.x, y: E.machine.ball.y };
    { const h = new T3.Mesh(new T3.CircleGeometry(E.CFG.ballR + 1.5, 24), M.dark); h.position.set(BX(ballRest.x), BY(ballRest.y), 0.35); cab.add(h); }

    // ---------------------------------------------------------------- baskets
    const bWall = new T3.MeshPhysicalMaterial({ color: 0x7a1c2c, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.38, depthWrite: false, side: T3.DoubleSide, specularIntensity: 0.9 });
    const bRim = new T3.MeshStandardMaterial({ color: 0x8e2234, roughness: 0.35, metalness: 0 });
    const bFloor = new T3.MeshStandardMaterial({ color: 0x2a0c12, roughness: 0.6 });
    // stage 3 performance: each basket is 3 meshes (floor, clear walls, rim) sharing geometry built once,
    // instead of 9 separate boxes with their own geometry
    const boxAt = (w, h, d, x, y, z) => { const g = new T3.BoxGeometry(w, h, d); g.translate(x, y, z); return g.toNonIndexed(); };
    const BG_FLOOR = new T3.BoxGeometry(BW, 3, BD).translate(0, -1.5, 0);
    const BG_WALLS = E.mergeGeometries([boxAt(BW, BH, 2.6, 0, BH / 2, BD / 2 - 1.3), boxAt(BW, BH, 2.6, 0, BH / 2, -BD / 2 + 1.3),
      boxAt(2.6, BH, BD - 5, BW / 2 - 1.3, BH / 2, 0), boxAt(2.6, BH, BD - 5, -BW / 2 + 1.3, BH / 2, 0)]);
    const BG_RIM = E.mergeGeometries([[BW + 3, 4, 0, BD / 2], [BW + 3, 4, 0, -BD / 2], [4, BD, BW / 2, 0], [4, BD, -BW / 2, 0]].map(([w, d, x, z]) => boxAt(w, 3.4, d, x, BH + 1, z)));
    // after Stage 3: all baskets are drawn as 3 instanced meshes (floor, clear walls, rim) for the whole scene,
    // so the draw calls no longer grow with the number of baskets. Each basket keeps a plain group for its place.
    const BCAP = 512, bGroups = new Set();
    const iFloor = new T3.InstancedMesh(BG_FLOOR, bFloor, BCAP), iWalls = new T3.InstancedMesh(BG_WALLS, bWall, BCAP), iRim = new T3.InstancedMesh(BG_RIM, bRim, BCAP);
    iFloor.receiveShadow = iFloor.castShadow = true; iRim.castShadow = true; iWalls.renderOrder = 6;
    for (const m of [iFloor, iWalls, iRim]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T3.DynamicDrawUsage); scene.add(m); }
    function basketMesh() { const g = new T3.Group(); scene.add(g); bGroups.add(g); return g; }
    function dropBasket(g) { scene.remove(g); bGroups.delete(g); }
    function syncBaskets() {
      let i = 0;
      for (const g of bGroups) { if (i >= BCAP) break; g.updateMatrixWorld(true); iFloor.setMatrixAt(i, g.matrixWorld); iWalls.setMatrixAt(i, g.matrixWorld); iRim.setMatrixAt(i, g.matrixWorld); i++; }
      for (const m of [iFloor, iWalls, iRim]) { m.count = i; m.instanceMatrix.needsUpdate = true; }
    }
    // a stack of empty baskets on the floor to the left
    for (let i = 0; i < 3; i++) { const g = basketMesh(); g.position.set(STACK.x, i * 7 + 1.5, STACK.z); }
    const bmap = new Map();   // basket id -> { g, from, to, t, dur, q... }
    function lineSpot(i) {
      if (i < SHELF_N) return { p: new T3.Vector3(SLOT0.x + i * SHELF_STEP, SHELF_Y, SLOT0.z), tilt: 0 };
      const k = i - SHELF_N, col = Math.floor(k / 5), lvl = k % 5;
      return { p: new T3.Vector3(TOWER_X0 + col * (BW + 14), lvl * (BH + 4.6) + 1.5, SLOT0.z - 30 - (col % 2) * 6), tilt: 0 };
    }
    const POUR = new T3.Vector3(CUP.x + BW / 2 + 6, CUP.y + 34, CUP.z + 26);
    function setTarget(o, p, tilt) {
      if (o.to && o.to.distanceTo(p) < 0.5 && Math.abs(o.tiltTo - tilt) < 1e-3) return;
      o.from = o.g.position.clone(); o.to = p.clone(); o.tiltFrom = o.g.rotation.z; o.tiltTo = tilt; o.t = 0;
      const d = o.from.distanceTo(o.to); o.dur = Math.min(1.0, 0.22 + d / 900); o.arc = Math.min(90, d * 0.18);
    }
    function stepBasket(o, dt) {
      if (!o.to) return;
      o.t = Math.min(1, o.t + dt / o.dur);
      const s = o.t < 0.5 ? 2 * o.t * o.t : 1 - Math.pow(-2 * o.t + 2, 2) / 2;
      o.g.position.lerpVectors(o.from, o.to, s); o.g.position.y += o.arc * 4 * s * (1 - s);
      o.g.rotation.z = o.tiltFrom + (o.tiltTo - o.tiltFrom) * s;
    }

    // ---------------------------------------------------------------- live landing in a basket: a free pile
    // A marble that comes out of the guide tube drops into the basket under the tube mouth and is a real body:
    // gravity, contact with the floor, the walls and every marble already lying there, restitution, rolling
    // friction and spin. When it comes to rest it goes to sleep exactly where it stopped, and that is where it
    // stays and is drawn: the heap grows by itself, so no two baskets look alike. Counting never depends on it.
    // Marbles that land with no live body (skip, more than 48 landing at once, or after a reload) are put at the
    // spot the offline pile gives for them if it is free, otherwise dropped instantly with the same physics.
    const SET = { g: -9810, e: 0.3, fr: 3.0, h: 1 / 600, maxN: 48, lift: 2.2 * MR, sleepV: 22, sleepT: 0.08, maxT: 3.0, jit: 6, jv: 220 };
    const CELL = 2 * MR, R2 = 2 * MR, HX = PILE.hx - MR, HZ = PILE.hz - MR;
    const ck = (x, y, z) => ((Math.floor(x / CELL) + 32) * 64 + (Math.floor(y / CELL) + 4)) * 64 + (Math.floor(z / CELL) + 32);
    const settleStats = { spawned: 0, slept: 0, timeouts: 0, skipped: 0, slotPlaced: 0, quickPlaced: 0, maxActive: 0, maxPenAtRest: 0, maxHeight: 0, sumT: 0 };
    function pileOf(o) {
      if (!o.pile) o.pile = { pos: new Float32Array(BASKET_N * 3), q: new Float32Array(BASKET_N * 4), free: new Uint8Array(BASKET_N), final: new Uint8Array(BASKET_N), grid: new Map(), scan: 0, top: null, act: new Map() };
      return o.pile;
    }
    function gridAdd(pl, s) { const k = ck(pl.pos[s * 3], pl.pos[s * 3 + 1], pl.pos[s * 3 + 2]); let a = pl.grid.get(k); if (!a) pl.grid.set(k, a = []); a.push(s); }
    function setFinal(pl, s, x, y, z, q, free) {
      pl.pos[s * 3] = x; pl.pos[s * 3 + 1] = y; pl.pos[s * 3 + 2] = z;
      if (q) { pl.q[s * 4] = q.x; pl.q[s * 4 + 1] = q.y; pl.q[s * 4 + 2] = q.z; pl.q[s * 4 + 3] = q.w; } else { pl.q[s * 4] = pl.q[s * 4 + 1] = pl.q[s * 4 + 2] = 0; pl.q[s * 4 + 3] = 1; }
      pl.free[s] = free ? 1 : 0; pl.final[s] = 1; gridAdd(pl, s); pl.top = null;
      if (y > settleStats.maxHeight) settleStats.maxHeight = y;
    }
    // deepest overlap of a sphere at (x,y,z) with the marbles lying in the basket
    function overlap(pl, x, y, z, skip) {
      let worst = 0; const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const L = pl.grid.get(((cx + a + 32) * 64 + (cy + b + 4)) * 64 + cz + c + 32); if (!L) continue;
        for (const j of L) { if (j === skip) continue; const dx = x - pl.pos[j * 3], dy = y - pl.pos[j * 3 + 1], dz = z - pl.pos[j * 3 + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < R2 * R2) worst = Math.max(worst, R2 - Math.sqrt(d2)); }
      }
      return worst;
    }
    // height of the heap under the tube mouth, so a new marble starts just above it
    function dropHeight(pl) {
      let top = 0; const dx0 = PILE.drop[0], dz0 = PILE.drop[1];
      for (const [, L] of pl.grid) for (const j of L) { const dx = pl.pos[j * 3] - dx0, dz = pl.pos[j * 3 + 2] - dz0; if (dx * dx + dz * dz < 9 * MR * MR) top = Math.max(top, pl.pos[j * 3 + 1]); }
      return top;
    }
    const axV = new T3.Vector3(), rq = new T3.Quaternion();
    function newBody(pl, slot) {
      const r1 = (Math.sin(slot * 12.9898 + pl.grid.size) * 43758.5453) % 1, r2 = (Math.sin(slot * 78.233) * 12543.123) % 1;
      return { slot, x: PILE.drop[0] + r1 * SET.jit, y: Math.max(MR, dropHeight(pl) + SET.lift), z: PILE.drop[1] + r2 * SET.jit,
        vx: 140 + r1 * SET.jv, vy: -380, vz: r2 * SET.jv, t: 0, still: 0, q: new T3.Quaternion() };
    }
    // one step of one body; `others` are live bodies that came earlier and have the right of way
    function stepOne(pl, b, h, others) {
      b.t += h; b.vy += SET.g * h;
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      let touching = false;
      const hit = (qx, qy, qz, ov) => {
        const dx = b.x - qx, dy = b.y - qy, dz = b.z - qz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R2 * R2 || d2 < 1e-9) return;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = R2 - d;
        b.x += nx * pen; b.y += ny * pen; b.z += nz * pen; touching = true;
        let rvx = b.vx, rvy = b.vy, rvz = b.vz; if (ov) { rvx -= ov.vx; rvy -= ov.vy; rvz -= ov.vz; }
        const vn = rvx * nx + rvy * ny + rvz * nz;
        if (vn < 0) { const j = -(1 + SET.e) * vn; b.vx += j * nx; b.vy += j * ny; b.vz += j * nz; }
      };
      const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL), cz = Math.floor(b.z / CELL);
      for (let a = -1; a <= 1; a++) for (let bb = -1; bb <= 1; bb++) for (let c = -1; c <= 1; c++) {
        const L = pl.grid.get(((cx + a + 32) * 64 + (cy + bb + 4)) * 64 + cz + c + 32); if (!L) continue;
        for (const j of L) hit(pl.pos[j * 3], pl.pos[j * 3 + 1], pl.pos[j * 3 + 2], null);
      }
      if (others) for (const ob of others) if (ob !== b && ob.slot < b.slot) hit(ob.x, ob.y, ob.z, ob);
      if (b.y < MR) { b.y = MR; if (b.vy < 0) b.vy *= -SET.e; touching = true; }
      if (b.x < -HX) { b.x = -HX; if (b.vx < 0) b.vx *= -SET.e; } else if (b.x > HX) { b.x = HX; if (b.vx > 0) b.vx *= -SET.e; }
      if (b.z < -HZ) { b.z = -HZ; if (b.vz < 0) b.vz *= -SET.e; } else if (b.z > HZ) { b.z = HZ; if (b.vz > 0) b.vz *= -SET.e; }
      if (touching) { const f = Math.max(0, 1 - SET.fr * h); b.vx *= f; b.vz *= f; if (b.vy > 0) b.vy *= f; }
      const vh = Math.hypot(b.vx, b.vz);
      if (vh > 1e-3) { axV.set(b.vz / vh, 0, -b.vx / vh); rq.setFromAxisAngle(axV, vh * h / MR); b.q.premultiply(rq); }
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      b.still = (sp < SET.sleepV && touching) ? b.still + h : 0;
      return b.still > SET.sleepT || b.t > SET.maxT;
    }
    // before a marble is laid to rest, push it clear of any marble it still presses into (a few small moves)
    function relax(pl, b, skip) {
      for (let it = 0; it < 60; it++) {
        let mx = 0, my = 0, mz = 0, worst = 0;
        const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL), cz = Math.floor(b.z / CELL);
        for (let a = -1; a <= 1; a++) for (let bb = -1; bb <= 1; bb++) for (let c = -1; c <= 1; c++) {
          const L = pl.grid.get(((cx + a + 32) * 64 + (cy + bb + 4)) * 64 + cz + c + 32); if (!L) continue;
          for (const j of L) { if (j === skip) continue; const dx = b.x - pl.pos[j * 3], dy = b.y - pl.pos[j * 3 + 1], dz = b.z - pl.pos[j * 3 + 2], d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < R2 * R2 && d2 > 1e-9) { const d = Math.sqrt(d2), pen = R2 - d; mx += dx / d * pen; my += dy / d * pen; mz += dz / d * pen; worst = Math.max(worst, pen); } }
        }
        if (worst < 0.05) break;
        b.x += mx * 0.8; b.y += my * 0.8; b.z += mz * 0.8;
        b.x = Math.max(-HX, Math.min(HX, b.x)); b.z = Math.max(-HZ, Math.min(HZ, b.z)); b.y = Math.max(MR, b.y);
      }
    }
    function sleepBody(pl, b) {
      relax(pl, b, -1);
      const pen = overlap(pl, b.x, b.y, b.z, -1);
      if (pen > 0.4) {
        if (b.t < SET.maxT + 1) { b.vy = 160; b.vx += (Math.random() - 0.5) * 80; b.vz += (Math.random() - 0.5) * 80; b.still = 0; settleStats.nudged = (settleStats.nudged || 0) + 1; return false; }   // wedged: it lifts free and rolls on
        settleStats.redropped = (settleStats.redropped || 0) + 1; placeNow(pl, b.slot, true); return true;
      }
      if (b.t > SET.maxT) settleStats.timeouts++;
      if (pen > settleStats.maxPenAtRest) settleStats.maxPenAtRest = pen;
      setFinal(pl, b.slot, b.x, b.y, b.z, b.q, true); settleStats.slept++; settleStats.sumT += b.t; return true;
    }
    // a marble that lands with no live body: the offline pile's spot if it is free, otherwise an instant drop
    function placeNow(pl, s, noSlot) {
      const P = SLOT[s];
      if (!noSlot && overlap(pl, P.x, P.y, P.z, -1) < 0.6) { setFinal(pl, s, P.x, P.y, P.z, null, false); settleStats.slotPlaced++; return; }
      let best = null, bestPen = 1e9;
      for (let k = 0; k < 6 && bestPen > 0.4; k++) {   // dropped again from a nearby spot if it wedged in
        const b = newBody(pl, s); let n = 0;
        if (k) { b.x += Math.sin(s * 3.1 + k * 1.7) * 6 * k; b.z += Math.cos(s * 2.3 + k * 2.9) * 4 * k; b.x = Math.max(-HX, Math.min(HX, b.x)); b.z = Math.max(-HZ, Math.min(HZ, b.z)); }
        while (!stepOne(pl, b, 1 / 300, null) && ++n < 1500) { /* fall and roll */ }
        relax(pl, b, -1);
        const pen = overlap(pl, b.x, b.y, b.z, -1); if (pen < bestPen) { bestPen = pen; best = b; }
      }
      setFinal(pl, s, best.x, best.y, best.z, best.q, true); settleStats.quickPlaced++;
      if (bestPen > settleStats.maxPenAtRest) settleStats.maxPenAtRest = bestPen;
    }
    function activeCount() { let a = 0; for (const [, x] of bmap) if (x.pile) a += x.pile.act.size; return a; }
    function spawnBody(o, slot) {
      const pl = pileOf(o);
      if (activeCount() >= SET.maxN) { settleStats.skipped++; return; }
      pl.act.set(slot, newBody(pl, slot)); settleStats.spawned++;
      const a = activeCount(); if (a > settleStats.maxActive) settleStats.maxActive = a;
    }
    // keep the basket's record in step with its count: settle what is new, forget what was poured out
    function syncPile(o, present, pouring) {
      const pl = pileOf(o);
      if (present < pl.scan || (present === 0 && pl.scan)) {   // poured out: drop the records above the new count
        for (let s = present; s < BASKET_N; s++) pl.final[s] = 0;
        pl.grid.clear(); for (let s = 0; s < present; s++) if (pl.final[s]) gridAdd(pl, s);
        pl.scan = present; pl.act.clear(); pl.top = null;
      }
      if (pouring) return;
      for (let s = pl.scan; s < present; s++) if (!pl.final[s] && !pl.act.has(s)) placeNow(pl, s);
      while (pl.scan < present && pl.final[pl.scan]) pl.scan++;
    }
    function stepBodies(o, dt) {
      const pl = o.pile; if (!pl || !pl.act.size) return;
      const bodies = [...pl.act.values()].sort((a, b) => a.slot - b.slot);
      let left = Math.min(dt, 0.05);
      while (left > 1e-6 && bodies.length) {
        const h = Math.min(SET.h, left); left -= h;
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i];
          if (stepOne(pl, b, h, bodies) && sleepBody(pl, b)) { pl.act.delete(b.slot); bodies.splice(i, 1); i--; }
        }
      }
    }
    // where marble s of a basket lies (basket coordinates)
    function posOf(o, s, out) { const pl = o.pile; if (pl && pl.final[s]) return out.set(pl.pos[s * 3], pl.pos[s * 3 + 1], pl.pos[s * 3 + 2]); return out.copy(SLOT[s]); }
    // a full basket shows only the marbles that can be seen (top of the heap and against the walls)
    function topOf(pl) {
      if (pl.top) return pl.top;
      const key = (x, z) => Math.round(x / (1.6 * MR)) + '|' + Math.round(z / (1.6 * MR)), top = new Map();
      for (let s = 0; s < BASKET_N; s++) { const k = key(pl.pos[s * 3], pl.pos[s * 3 + 2]); top.set(k, Math.max(top.get(k) || 0, pl.pos[s * 3 + 1])); }
      const out = [];
      for (let s = 0; s < BASKET_N; s++) { const x = pl.pos[s * 3], y = pl.pos[s * 3 + 1], z = pl.pos[s * 3 + 2]; if (y > (top.get(key(x, z)) || 0) - 1.4 * MR || Math.abs(x) > PILE.hx - 1.3 * MR || Math.abs(z) > PILE.hz - 1.3 * MR) out.push(s); }
      return (pl.top = out);
    }

    // ---------------------------------------------------------------- per frame
    const cabM = new T3.Matrix4(), cabQ = new T3.Quaternion();
    let prevCh = new Set();
    function frame(dt, st) {
      const MS = st.marbles; if (!MS) return;
      cab.updateMatrixWorld(true); cabM.copy(cab.matrixWorld); cab.getWorldQuaternion(cabQ);
      // baskets: line positions, the one being tipped, new ones from the stack, emptied ones back to it
      const seen = new Set();
      MS.baskets.forEach((b, i) => {
        seen.add(b.id);
        let o = bmap.get(b.id);
        if (!o) { o = { g: basketMesh(), id: b.id }; o.g.position.copy(STACK).add(tmpV.set(0, 22, 0)); bmap.set(b.id, o); }
        o.b = b; o.i = i;
        const pour = MS.pour && MS.pour.b === b;
        if (pour) setTarget(o, POUR, (MS.pour.ph === 'tip' || MS.pour.ph === 'pour') ? 72 * D2R : 0);
        else { const sp = lineSpot(i); setTarget(o, sp.p, 0); }
        stepBasket(o, dt);
      });
      for (const [id, o] of bmap) if (!seen.has(id)) {
        setTarget(o, tmpV2.copy(STACK).add(tmpV.set(0, 22, 0)), 0); stepBasket(o, dt); o.b = null;
        if (o.t >= 1) { dropBasket(o.g); bmap.delete(id); }
      }
      // marbles that just came out of the guide tube become live bodies in their basket
      const curCh = new Set();
      for (const f of MS.flights) if (f.kind === 'chute') curCh.add(f);
      for (const f of prevCh) if (!curCh.has(f) && f.t >= f.dur - 1e-6) { const o = bmap.get(f.b.id); if (o && !(MS.pour && MS.pour.b === f.b) && !MS.skipping) spawnBody(o, f.slot); }
      prevCh = curCh;
      const inAir = new Map();
      for (const f of MS.flights) if (f.kind === 'chute') inAir.set(f.b.id, (inAir.get(f.b.id) || 0) + 1);
      for (const [, o] of bmap) {
        if (!o.b) continue;
        const pouring = !!(MS.pour && MS.pour.b === o.b);
        stepBodies(o, dt); syncPile(o, o.b.n - (inAir.get(o.b.id) || 0), pouring);
        if (o.i === 0) o.dropY = dropHeight(o.pile);
      }
      // marbles resting in the baskets (the top of the pile is the last one in)
      const inFlight = new Map();
      for (const f of MS.flights) if (f.kind === 'chute') inFlight.set(f.b.id, (inFlight.get(f.b.id) || 0) + 1);
      // stage 3 performance: a basket that sits under another one in a tower shows none of its marbles
      // (they are hidden by the basket on top); it still counts in every total
      const tops = new Map();
      for (const [, o] of bmap) if (o.b && (!o.to || o.t >= 1)) { const k = Math.round(o.g.position.x) + '|' + Math.round(o.g.position.z); tops.set(k, Math.max(tops.has(k) ? tops.get(k) : -1e9, o.g.position.y)); }
      for (const [, o] of bmap) {
        if (!o.b) continue;
        if (!o.to || o.t >= 1) { const k = Math.round(o.g.position.x) + '|' + Math.round(o.g.position.z); if (tops.get(k) > o.g.position.y + BH * 0.5) continue; }
        o.g.updateMatrixWorld(true); o.g.getWorldQuaternion(tmpQ2);
        const n = o.b.n - (inFlight.get(o.b.id) || 0);
        const pl = o.pile, live = pl && pl.act.size ? pl.act : null;
        const full = n >= BASKET_N && !live && !(MS.pour && MS.pour.b === o.b);
        const list = full ? (pl && pl.final[BASKET_N - 1] ? topOf(pl) : TOPSLOTS) : null;
        const cnt = list ? list.length : n;
        for (let j = 0; j < cnt; j++) {
          const s = list ? list[j] : j;
          const lb = live && live.get(s), L = look(lookOf(o.b.seed, s));
          if (lb) { tmpV.set(lb.x, lb.y, lb.z); tmpQ3.multiplyQuaternions(lb.q, L.q); }
          else if (pl && pl.final[s]) { tmpV.set(pl.pos[s * 3], pl.pos[s * 3 + 1], pl.pos[s * 3 + 2]); tmpQ3.set(pl.q[s * 4], pl.q[s * 4 + 1], pl.q[s * 4 + 2], pl.q[s * 4 + 3]).multiply(L.q); }
          else { tmpV.copy(SLOT[s]); tmpQ3.copy(L.q); }
          tmpV.applyMatrix4(o.g.matrixWorld); tmpQ.multiplyQuaternions(tmpQ2, tmpQ3); addMarble(tmpV, tmpQ, L);
        }
      }
      // marbles in the upper tray (2D bodies on the tilted board)
      const TG = E.TG;
      for (const m of MS.tray) {
        let zz = MR; if (m.out) zz = MR - m.out * 60;
        tmpV.set(BX(m.x), BY(m.y), zz).applyMatrix4(cabM);
        const L = look(m.look);
        tmpQ2.setFromAxisAngle(Y_AXIS, -m.spin); tmpQ.multiplyQuaternions(cabQ, tmpQ2).multiply(L.q);
        addMarble(tmpV, tmpQ, L);
      }
      // marbles on their way: down the guide chute into the basket, or from a tipped basket into the cup
      for (const f of MS.flights) {
        const L = look(f.look), s = Math.min(1, f.t / f.dur);
        if (f.kind === 'chute') {
          const o = bmap.get(f.b.id); if (!o) continue;
          const hid = 0.42, tube = 0.62;
          if (s < hid) continue;   // still inside the cabinet
          if (s < tube) tmpV.lerpVectors(P0, P1, (s - hid) / (tube - hid));
          else { tmpV2.set(PILE.drop[0], (o.dropY || 0) + SET.lift, PILE.drop[1]); tmpV2.applyMatrix4(o.g.matrixWorld); const k = (s - tube) / (1 - tube); tmpV.lerpVectors(P1, tmpV2, k); tmpV.y = P1.y + (tmpV2.y - P1.y) * k * k; }
        } else {
          if (!f.p0) { const o = bmap.get(f.b.id); if (!o) continue; o.g.updateMatrixWorld(true); f.p0 = posOf(o, f.slot, new T3.Vector3()).applyMatrix4(o.g.matrixWorld); }
          if (s >= 0.999) continue;  // in the cup
          const c1 = tmpV2.copy(f.p0).add(tmpV.set(-22, 6, 0));
          const a = 1 - s; tmpV.set(a * a * f.p0.x + 2 * a * s * c1.x + s * s * CUP.x, a * a * f.p0.y + 2 * a * s * c1.y + s * s * CUP.y, a * a * f.p0.z + 2 * a * s * c1.z + s * s * CUP.z);
        }
        tmpQ2.setFromAxisAngle(Y_AXIS, f.t * 9); tmpQ.multiplyQuaternions(tmpQ2, L.q);
        addMarble(tmpV, tmpQ, L);
      }
      total = counts.clear + counts.milk;
      flush(); syncBaskets();
      // basket counter LED
      const r = MS.baskets[0], lt = String(r ? r.n : 0);
      if (lt !== ledText) { ledText = lt; E.drawDigits(ledC.getContext('2d'), lt, 3, 160, 48, '255,207,106'); ledT.needsUpdate = true; }
    }

    // ---------------------------------------------------------------- quality and the basket view
    function setQuality(q) {
      const hi = q !== 'low';
      clearMat.transmission = hi ? 1 : 0; clearMat.transparent = !hi; clearMat.opacity = hi ? 1 : 0.42; clearMat.depthWrite = hi;
      milkMat.transmission = hi ? 0.45 : 0; milkMat.roughness = hi ? 0.22 : 0.3;
      clearMat.needsUpdate = milkMat.needsUpdate = true;
      mBub.visible = q === 'high';
    }
    // points the machine view tries to keep in frame (in cabinet coordinates)
    function fitPointsLocal() {
      const out = [];
      for (const x of [SHELF_X0, SLOT0.x + BW]) for (const y of [SHELF_Y - 14, RIM_Y + 6]) out.push(cab.worldToLocal(new T3.Vector3(x, y, SLOT0.z + BD / 2 + 18)));
      return out;
    }
    const view = { want: 0, k: 0 };
    const bcam = { pos: new T3.Vector3(), tgt: new T3.Vector3() };
    function fitBasketCam(camera, aspect) {
      const nb = bmap.size, cols = Math.max(1, Math.ceil(Math.max(0, nb - SHELF_N) / 5));
      // the shelf and the chute always; the towers once there are any; the empty stack only on wide screens
      const pts = [new T3.Vector3(SHELF_X0 - 10, SHELF_Y - 16, SLOT0.z + BD / 2 + 14), new T3.Vector3(SHELF_X1 + 10, SHELF_Y - 16, SLOT0.z + BD / 2 + 14),
        new T3.Vector3(SHELF_X0 - 10, RIM_Y + 24, SLOT0.z - BD / 2), new T3.Vector3(SHELF_X1 + 10, RIM_Y + 24, SLOT0.z - BD / 2), new T3.Vector3(SLOT0.x, P0.y + 26, P0.z)];
      if (nb > SHELF_N) pts.push(new T3.Vector3(TOWER_X0 - BW / 2, 0, SLOT0.z), new T3.Vector3(TOWER_X0 + cols * (BW + 14), Math.min(5, nb - SHELF_N) * (BH + 5) + 10, SLOT0.z - 40));
      if (aspect > 1.2) pts.push(new T3.Vector3(STACK.x - BW / 2 - 10, 0, STACK.z), new T3.Vector3(STACK.x, 3 * BH, STACK.z));
      const tgt = new T3.Vector3(); pts.forEach(p => tgt.add(p)); tgt.multiplyScalar(1 / pts.length);
      const dir = new T3.Vector3(0.1, aspect > 1 ? 0.62 : 0.8, 1).normalize();
      const cam = camera.clone(); cam.aspect = aspect; cam.updateProjectionMatrix();
      let D = 1600;
      for (let it = 0; it < 6; it++) {
        cam.position.copy(tgt).addScaledVector(dir, D); cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.updateMatrixWorld(true);
        let m = 0; for (const p of pts) { tmpV.copy(p).project(cam); m = Math.max(m, Math.abs(tmpV.x), Math.abs(tmpV.y) * (aspect > 1 ? 1.5 : 1.08)); }
        D *= m / 0.9;
      }
      bcam.pos.copy(tgt).addScaledVector(dir, D); bcam.tgt.copy(tgt);
    }
    function applyView(camera, dt, machineTgt) {
      view.k += ((view.want ? 1 : 0) - view.k) * Math.min(1, dt * 5);
      if (view.k < 0.002) return false;
      fitBasketCam(camera, camera.aspect);
      const k = view.k * view.k * (3 - 2 * view.k);
      const tgt = tmpV2.copy(machineTgt).lerp(bcam.tgt, k);
      camera.position.lerp(bcam.pos, k);
      camera.up.lerp(Y_AXIS, k).normalize(); camera.lookAt(tgt); camera.updateMatrixWorld(true);
      return true;
    }
    return {
      frame, setQuality, fitPointsLocal, applyView,
      setView(v, instant) { view.want = v === 'baskets' ? 1 : 0; if (instant) view.k = view.want; }, get view() { return view.want ? 'baskets' : 'machine'; },
      settle() { for (const [, o] of bmap) if (o.to) stepBasket(o, 1e3); },   // test hook: finish every basket move at once
      settleStats, activeBodies: activeCount, pileCheck() { const out = []; for (const [, o] of bmap) { if (!o.pile || !o.b) continue; const pl = o.pile; let worst = 0, freeN = 0, maxY = 0; for (let s = 0; s < BASKET_N; s++) if (pl.final[s]) { worst = Math.max(worst, overlap(pl, pl.pos[s * 3], pl.pos[s * 3 + 1], pl.pos[s * 3 + 2], s)); freeN += pl.free[s]; maxY = Math.max(maxY, pl.pos[s * 3 + 1]); } let bad = []; for (let s = 0; s < BASKET_N && bad.length < 4; s++) if (pl.final[s]) for (let j = 0; j < s; j++) if (pl.final[j]) { const d = Math.hypot(pl.pos[s*3]-pl.pos[j*3], pl.pos[s*3+1]-pl.pos[j*3+1], pl.pos[s*3+2]-pl.pos[j*3+2]); if (d < R2 - 1) bad.push([j, s, pl.free[j], pl.free[s], +d.toFixed(1)]); }
 out.push({ bad, n: o.b.n, recorded: pl.final.reduce((a, v) => a + v, 0), free: freeN, worstOverlapMm: +worst.toFixed(2), topMm: +(maxY + MR).toFixed(1) }); } return out; },
      info() { let moving = 0; for (const [, o] of bmap) if (o.to && o.t < 1) moving++; return { marbles: total, baskets: bmap.size, moving, topSlots: TOPSLOTS.length }; },
      look, lookOf, ballRest,
      cupWorld: CUP, chuteTop: P0, chuteMouth: P1
    };
  }
  window.MarbleStage2 = MarbleStage2;
})();
