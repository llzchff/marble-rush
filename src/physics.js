/*
 * Marble Rush — physics core
 * --------------------------------------------------------------
 * A small, deterministic rigid-body simulation written for this game.
 * It runs unchanged in the browser (the game) and in Node (the test suite).
 *
 * Units: millimetres, seconds. The playfield is a glass-covered board
 * tilted back from vertical, so gravity along the board is g·sin(tilt).
 *
 * What is simulated
 *   - one steel ball (solid sphere: mass, radius, moment of inertia 2/5·m·r²)
 *   - gravity, rolling/air drag, restitution, Coulomb friction with spin
 *     coupling (the ball picks up and sheds spin at every contact)
 *   - static colliders: pins (circles), walls/dividers (capsules), the
 *     curved top guide rail (inner arc), rotating windmills (kinematic)
 *   - a spring plunger (mass + spring + damper + end stop) that pushes the
 *     ball; launch speed comes out of the spring physics, never set directly
 *
 * Fixed time step: STEP_DT = 1/240 s, each split into SUBSTEPS sub-steps
 * (1/1440 s). At the 6 m/s speed cap the ball moves at most 4.2 mm per
 * sub-step, less than the thinnest collider (ball r 11 + wall r 2), so the
 * ball cannot tunnel through anything.
 *
 * Nothing in here knows about marbles, bets, multipliers or lit channels.
 * The landing channel is whatever the simulation produces.
 */
(function (root) {
  'use strict';

  // ---------- seeded random (mulberry32) ----------
  function makeRng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- configuration ----------
  const CFG = {
    W: 400,              // board width (mm)
    H: 770,              // board height incl. plunger housing (mm)
    fieldRight: 371,     // inner surface of the launch-lane wall
    floorY: 714,         // bottom of the landing channels
    channels: 12,
    dividerTop: 628,

    ballR: 11,           // 22 mm steel ball
    ballMass: 0.0438,    // kg (7.85 g/cm³)
    g: 5400,             // mm/s², ≈ 9810·sin(33.4°)
    airDrag: 0.035,      // linear drag per second (rolling + air)
    spinDrag: 0.25,      // spin decay per second
    maxSpeed: 6000,      // safety cap (mm/s); the test suite counts any hit

    pinR: 3.0,
    // v3 nail board
    nailR: 4.5, nailRLow: 3.8,
    rimBumps: [145, 160, 172],
    rimInner: [100, 118, 136, 154], rimInnerR: 165,
    leftWallBumps: [],
    leftSki: [[0.5, 0], [4, 11], [9, 21], [16, 30], [25, 37], [35, 42]], leftSkiY: 210,
    lowWallBumps: [590],
    innerArch: [54, 66, 78, 90, 102, 114, 126],
    rightArcs: [368, 482], leftArcs: [300, 440, 495],
    wallArc: [[0.5, 0], [5.5, 11], [12.5, 20], [20.5, 27]],
    ePin: 0.56, eWall: 0.42, eDivider: 0.38, eFloor: 0.30, eSpinner: 0.50,
    muPin: 0.16, muWall: 0.20,
    restingVn: 45,       // below this normal speed, contacts don't bounce

    // plunger
    laneX: 387.5,
    plungerRestY: 700,   // y of the plunger face at rest
    plungerMaxPull: 52,  // mm of spring compression
    plungerMinPull: 4,
    // v2: the first 5% of the player's pull takes up the spring's slack, the rest
    // maps to 26-100% compression, so almost the whole stroke is usable
    pullKnee: 0.05, pullFloor: 0.26,
    plungerMass: 0.060,
    springK: 213,        // N/m in mm-kg-s units (kg/s²)
    springDamp: 0.6,
    springPreload: 124,   // mm the spring is already compressed at rest (held by the end stop)
    plungerTolerance: 0.006, // ±0.6 % mechanical tolerance of the spring per shot

    STEP_DT: 1 / 240,
    SUBSTEPS: 6,

    // windmills: centre, arm length, angular speed (rad/s)
    spinners: [
      { x: 104, y: 455, len: 22, w: -2.4, arms: 4 },
      { x: 267, y: 455, len: 22, w: 2.4, arms: 4 },
      { x: 186, y: 352, len: 20, w: 3.0, arms: 4 }   // v2: centre windmill mixes left/right entries
    ]
  };

  // ---------- geometry builders ----------
  // v3: hand-placed, zoned nail board in the style of a classic marble machine.
  // Rule for every gap: either wider than the ball (>= 22.5 mm, it passes) or
  // narrower than ~5 mm (a nail "rail" or a wall bump the ball can't enter), so
  // the ball can never wedge. test/simulate.js audits this.
  function buildLayout(cfg) {
    const pins = [];
    const segs = [];   // capsules: {x1,y1,x2,y2,r,e,mu,kind}
    const arcs = [];   // inner arcs: {cx,cy,R,e,mu}
    const W = cfg.W, FR = cfg.fieldRight;
    const NR = cfg.nailR, BR = cfg.nailRLow;
    const nail = (x, y, r, mat, zone) => pins.push({ x: +x.toFixed(2), y: +y.toFixed(2), r, e: cfg.ePin, mu: cfg.muPin, mat, zone,
      row: zone === 'rim' ? -1 : Math.max(0, Math.min(10, Math.round((y - 250) / 35))) });

    // outer frame
    arcs.push({ cx: W / 2, cy: 200, R: W / 2, e: cfg.eWall, mu: cfg.muWall, kind: 'rail' });
    segs.push({ x1: 0, y1: 200, x2: 0, y2: cfg.floorY + 4, r: 0.01, e: cfg.eWall, mu: cfg.muWall, kind: 'wall' });
    segs.push({ x1: W, y1: 200, x2: W, y2: cfg.H, r: 0.01, e: cfg.eWall, mu: cfg.muWall, kind: 'wall' });
    // launch lane inner wall (capsule, 4 mm thick)
    segs.push({ x1: FR + 2, y1: 238, x2: FR + 2, y2: cfg.H, r: 2, e: cfg.eWall, mu: cfg.muWall, kind: 'lane' });
    // compact one-way flap at the arch entrance: the rising ball passes, and once
    // it is out, a ball dropping onto the flap rolls off into the field
    segs.push({ x1: W - 0.5, y1: 218, x2: FR + 6, y2: 234, r: 2, e: cfg.eWall, mu: cfg.muWall, kind: 'gate', oneWay: true });
    // floor of the landing channels
    segs.push({ x1: 0, y1: cfg.floorY, x2: FR, y2: cfg.floorY, r: 0.01, e: cfg.eFloor, mu: 0.35, kind: 'floor' });
    // channel dividers (rounded tops)
    const cw = FR / cfg.channels;
    for (let i = 1; i < cfg.channels; i++) {
      const x = i * cw;
      segs.push({ x1: x, y1: cfg.dividerTop, x2: x, y2: cfg.floorY, r: 2, e: cfg.eDivider, mu: cfg.muWall, kind: 'divider', idx: i });
    }

    // 1. upper arch: brass bumps set into the rim (ball can't pass outside them,
    //    so a ball sliding round the rail is kicked inward at a point that depends
    //    on launch force), plus an inner row of brass nails clear of the display
    for (const deg of cfg.rimBumps) {
      const a = deg * Math.PI / 180, rr = 200 - 1.5 - NR;
      nail(200 + rr * Math.cos(a), 200 - rr * Math.sin(a), NR, 'brass', 'rim');
    }
    for (const deg of cfg.rimInner) {
      const a = deg * Math.PI / 180, rr = cfg.rimInnerR;
      nail(200 + rr * Math.cos(a), 200 - rr * Math.sin(a), NR, 'brass', 'rim');
    }
    // wall bumps on the vertical side walls just below the arch
    for (const y of cfg.leftWallBumps) nail(NR + 0.5, y, NR, 'brass', 'rim');
    // a short curved brass nail ramp where the left rim meets the wall: a ball coming
    // down the rail is thrown back into the field, further the faster it comes
    for (const [dx, dy] of cfg.leftSki) nail(NR + dx, cfg.leftSkiY + dy, NR, 'brass', 'rim');

    // 2. crown arch under the display: a curved row of nails catching balls off the rail
    for (let k = 0; k <= 10; k++) {
      const a = (40 + k * 10) * Math.PI / 180;
      nail(186 + 185 * Math.cos(a), 420 - 185 * Math.sin(a), NR, 'silver', 'crown');
    }
    // a second, inner arch staggered against the first
    for (const deg of cfg.innerArch) {
      const a = deg * Math.PI / 180;
      nail(186 + 152 * Math.cos(a), 420 - 152 * Math.sin(a), NR, 'silver', 'crown');
    }

    // 3. guide lanes around the three windmills: a horseshoe of nails over each
    //    with an open mouth at the top that funnels balls onto the arms
    for (const sp of cfg.spinners) {
      for (const deg of [30, 64, 116, 150]) {
        const a = deg * Math.PI / 180;
        nail(sp.x + 55 * Math.cos(a), sp.y - 55 * Math.sin(a), NR, 'silver', 'ring');
      }
    }

    // 4. diamond and V clusters
    for (const [x, y] of [[186, 430], [168, 459], [204, 459], [186, 488]]) nail(x, y, NR, 'silver', 'diamond');   // centre diamond
    for (const [x, y] of [[61, 330], [41, 362], [81, 362]]) nail(x, y, NR, 'silver', 'v');      // left V (point up)
    for (const [x, y] of [[311, 330], [291, 362], [331, 362]]) nail(x, y, NR, 'silver', 'v');   // right V
    // fans under the side windmills (concave up)
    for (const cx of [104, 267]) for (const [dx, dy] of [[-31, 0], [0, 10], [31, 0]]) nail(cx + dx, 514 + dy, NR, 'silver', 'fan');
    // brass mini-arcs (3-4 nails) on the side walls instead of slanted sticks
    const wallArc = cfg.wallArc;
    for (const y0 of cfg.rightArcs) for (const [dx, dy] of wallArc) nail(FR - NR - dx, y0 + dy, NR, 'brass', 'wallarc');
    for (const y0 of cfg.leftArcs) for (const [dx, dy] of wallArc) nail(NR + dx, y0 + dy, NR, 'brass', 'wallarc');

    // 5. bottom guard rows on the 12-lane pitch: nails right above the 11
    //    dividers, a staggered row over the lane centres, and another divider row
    for (let i = 1; i < cfg.channels; i++) nail(i * cw, cfg.dividerTop - 17, BR, 'silver', 'guard');
    for (let i = 1; i < cfg.channels - 1; i++) nail((i + 0.5) * cw, cfg.dividerTop - 44, BR, 'silver', 'guard');
    for (let i = 1; i < cfg.channels; i++) nail(i * cw, cfg.dividerTop - 71, BR, 'silver', 'guard');

    // nails on the side walls just above the channels so wall-hugging balls can reach channels 2 and 11
    for (const y of cfg.lowWallBumps) { nail(BR + 0.5, y, BR, 'silver', 'guard'); nail(FR - BR - 0.5, y, BR, 'silver', 'guard'); }

    return { pins, segs, arcs, channelWidth: cw };
  }

  // ---------- the machine ----------
  function Machine(opts) {
    opts = opts || {};
    this.cfg = Object.assign({}, CFG, opts.cfg || {});
    this.layout = buildLayout(this.cfg);
    this.rng = makeRng(opts.seed == null ? (Date.now() & 0xffffffff) : opts.seed);
    this.time = 0;
    this.spinPhase = [];
    for (let i = 0; i < this.cfg.spinners.length; i++) this.spinPhase.push(this.rng() * Math.PI * 2);
    this.ball = { x: this.cfg.laneX, y: this.cfg.plungerRestY - this.cfg.ballR, vx: 0, vy: 0, w: 0, angle: 0 };
    this.plunger = { c: 0, v: 0, held: false, k: this.cfg.springK };
    this.state = 'ready';     // ready | pulling | flight | settled
    this.leftLane = false;    // ball has climbed past the lane wall top
    this.settleTimer = 0;
    this.slowTimer = 0;
    this.nudges = 0;
    this.clamped = 0;
    this.escaped = false;
    this.flightTime = 0;
    this.result = null;
    this.hitCount = 0;
    this.maxSpeedSeen = 0;
    this.maxPenetration = 0;
  }

  Machine.prototype.loadBall = function () {
    const c = this.cfg;
    this.ball.x = c.laneX; this.ball.y = c.plungerRestY + this.plunger.c - c.ballR;
    this.ball.vx = 0; this.ball.vy = 0; this.ball.w = 0;
    this.state = 'ready'; this.leftLane = false; this.gateArmed = false; this.result = null;
    this.settleTimer = 0; this.slowTimer = 0; this.flightTime = 0; this.nudges = 0;
    this.hitCount = 0; this.maxSpeedSeen = 0; this.escaped = false;
  };

  // player's pull (0..1) -> fraction of full spring compression
  function effectivePull(p, c) {
    const k = c.pullKnee || 0, f = c.pullFloor || 0;
    if (!k && !f) return p;
    return p < k ? (p / k) * f : f + (1 - f) * (p - k) / (1 - k);
  }
  // pull: 0..1 position of the player's drag
  Machine.prototype.setPull = function (pull) {
    const c = this.cfg;
    pull = Math.max(0, Math.min(1, pull));
    this.plunger.held = true;
    this.plunger.c = effectivePull(pull, c) * c.plungerMaxPull;
    this.plunger.v = 0;
    if (this.state === 'ready') this.state = 'pulling';
    // the ball rests on the plunger face and is drawn down with it
    if (this.state === 'pulling' && this.ball.x > c.fieldRight + 2) {
      this.ball.y = c.plungerRestY + this.plunger.c - c.ballR; this.ball.vy = 0; this.ball.vx = 0;
    }
  };

  // let go of the plunger. The spring constant gets a tiny random tolerance,
  // like a real spring that never behaves exactly the same twice.
  Machine.prototype.release = function () {
    const c = this.cfg;
    this.plunger.held = false;
    this.plunger.k = c.springK * (1 + (this.rng() * 2 - 1) * c.plungerTolerance);
    if (this.plunger.c < c.plungerMinPull) { this.plunger.c = 0; this.state = 'ready'; return false; }
    this.state = 'flight';
    return true;
  };

  Machine.prototype.spinnerAngle = function (i) {
    return this.spinPhase[i] + this.cfg.spinners[i].w * this.time;
  };

  // resolve one contact; n points from obstacle into the ball, pen > 0 is overlap,
  // (svx, svy) is the obstacle surface velocity at the contact (moving parts)
  Machine.prototype._contact = function (nx, ny, pen, e, mu, svx, svy, ev, info) {
    const b = this.ball, r = this.cfg.ballR;
    b.x += nx * pen; b.y += ny * pen;
    if (pen > this.maxPenetration) this.maxPenetration = pen;
    const rvx = b.vx - svx, rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    const ee = (-vn < this.cfg.restingVn) ? 0 : e;
    const jn = -(1 + ee) * vn;               // per unit mass
    // tangential: velocity of the contact point relative to the surface
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty - b.w * r;
    let jt = -vt * (2 / 7);                   // impulse that would stop slipping (solid sphere)
    const maxJt = mu * jn;
    if (jt > maxJt) jt = maxJt; else if (jt < -maxJt) jt = -maxJt;
    b.vx += jn * nx + jt * tx;
    b.vy += jn * ny + jt * ty;
    b.w += -jt * r / (0.4 * r * r) * 1;       // Δω = −r·jt / (I/m), I/m = 2/5·r²
    if (-vn > 60 && ev) {
      ev.push({ type: 'hit', kind: info.kind, idx: info.idx, speed: -vn, x: b.x - nx * r, y: b.y - ny * r });
      this.hitCount++;
    }
  };

  Machine.prototype._collide = function (ev, subdt) {
    const b = this.ball, c = this.cfg, R = c.ballR, L = this.layout;
    // pins
    for (let i = 0; i < L.pins.length; i++) {
      const p = L.pins[i];
      const dx = b.x - p.x, dy = b.y - p.y;
      const rr = R + p.r;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 1e-9) {
        const d = Math.sqrt(d2);
        this._contact(dx / d, dy / d, rr - d, p.e, p.mu, 0, 0, ev, { kind: 'pin', idx: i });
      }
    }
    // capsules
    for (let i = 0; i < L.segs.length; i++) {
      const s = L.segs[i];
      if (s.oneWay && !this.gateArmed) continue;
      const ex = s.x2 - s.x1, ey = s.y2 - s.y1;
      const len2 = ex * ex + ey * ey;
      let t = ((b.x - s.x1) * ex + (b.y - s.y1) * ey) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = s.x1 + ex * t, qy = s.y1 + ey * t;
      const dx = b.x - qx, dy = b.y - qy;
      const rr = R + s.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr) {
        let d = Math.sqrt(d2), nx, ny;
        if (d < 1e-6) { nx = 0; ny = -1; d = 0; } else { nx = dx / d; ny = dy / d; }
        this._contact(nx, ny, rr - d, s.e, s.mu, 0, 0, ev, { kind: s.kind, idx: s.idx == null ? i : s.idx });
      }
    }
    // inner arc (top rail): only for the upper half
    for (let i = 0; i < L.arcs.length; i++) {
      const a = L.arcs[i];
      if (b.y > a.cy) continue;
      const dx = b.x - a.cx, dy = b.y - a.cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const lim = a.R - R;
      if (d > lim) {
        this._contact(-dx / d, -dy / d, d - lim, a.e, a.mu, 0, 0, ev, { kind: 'rail', idx: i });
      }
    }
    // windmills (kinematic rotating arms + hub)
    for (let i = 0; i < c.spinners.length; i++) {
      const sp = c.spinners[i];
      const dx0 = b.x - sp.x, dy0 = b.y - sp.y;
      if (dx0 * dx0 + dy0 * dy0 > (sp.len + R + 4) * (sp.len + R + 4)) continue;
      const ang = this.spinnerAngle(i);
      // hub
      const hubR = 5;
      const dh = Math.sqrt(dx0 * dx0 + dy0 * dy0);
      if (dh < hubR + R && dh > 1e-6) {
        this._contact(dx0 / dh, dy0 / dh, hubR + R - dh, c.eSpinner, c.muWall, 0, 0, ev, { kind: 'spinner', idx: i });
      }
      for (let k = 0; k < sp.arms; k++) {
        const a = ang + k * Math.PI * 2 / sp.arms;
        const ex = Math.cos(a) * sp.len, ey = Math.sin(a) * sp.len;
        const len2 = ex * ex + ey * ey;
        let t = ((b.x - sp.x) * ex + (b.y - sp.y) * ey) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = sp.x + ex * t, qy = sp.y + ey * t;
        const dx = b.x - qx, dy = b.y - qy;
        const rr = R + 2;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 1e-9) {
          const d = Math.sqrt(d2);
          // surface velocity of the arm at the contact: ω × r
          const rx = qx - sp.x, ry = qy - sp.y;
          const svx = -sp.w * ry, svy = sp.w * rx;
          this._contact(dx / d, dy / d, rr - d, c.eSpinner, c.muWall, svx, svy, ev, { kind: 'spinner', idx: i });
        }
      }
    }
  };

  // advance one fixed step (STEP_DT). Returns an array of events.
  Machine.prototype.step = function () {
    const c = this.cfg, b = this.ball, pl = this.plunger;
    const ev = [];
    const n = c.SUBSTEPS, h = c.STEP_DT / n;
    for (let s = 0; s < n; s++) {
      this.time += h;
      // --- plunger: mass on a spring, end stop at rest position ---
      if (!pl.held) {
        const acc = (-pl.k * (pl.c + c.springPreload) - c.springDamp * pl.v) / c.plungerMass;
        pl.v += acc * h;
        pl.c += pl.v * h;
        if (pl.c < 0) { pl.c = 0; if (pl.v < 0) { if (pl.v < -400 && ev) ev.push({ type: 'plungerStop', speed: -pl.v }); pl.v = (pl.v < -300) ? -pl.v * 0.18 : 0; } }
        if (pl.c === 0 && pl.v < 400) pl.v = 0; // small rebounds die out against the preloaded stop
        if (pl.c > c.plungerMaxPull) { pl.c = c.plungerMaxPull; pl.v = 0; }
      }
      // --- ball integration (semi-implicit Euler) ---
      b.vy += c.g * h;
      const drag = 1 - c.airDrag * h;
      b.vx *= drag; b.vy *= drag;
      b.w *= (1 - c.spinDrag * h);
      let sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > c.maxSpeed * c.maxSpeed) { const k = c.maxSpeed / Math.sqrt(sp2); b.vx *= k; b.vy *= k; this.clamped++; }
      b.x += b.vx * h; b.y += b.vy * h;
      b.angle += b.w * h;

      // --- ball on the plunger face (two-body contact along the lane) ---
      if (b.x > c.fieldRight + 2) {
        const face = c.plungerRestY + pl.c;
        if (b.y + c.ballR > face) {
          b.y = face - c.ballR;
          const mb = c.ballMass, mp = c.plungerMass;
          const rel = b.vy - pl.v;               // >0 means closing
          if (rel > 0) {
            const e = rel > 80 ? 0.12 : 0;
            if (pl.held) { b.vy = -e * rel + pl.v; }
            else if (pl.c < 0.5 && pl.v > -300) {
              // plunger at rest on its end stop: the preloaded spring (k·c0 ≈ 26 N)
              // is far stronger than the ball's weight, so it behaves as a fixed floor
              pl.c = 0; pl.v = 0; b.vy = -e * rel;
            }
            else {
              const j = (1 + e) * rel / (1 / mb + 1 / mp);
              b.vy -= j / mb; pl.v += j / mp;
            }
            if (rel > 300) ev.push({ type: 'hit', kind: 'plunger', speed: rel, x: b.x, y: face });
          }
          b.vx *= 0.98; // lane keeps the ball centred
        }
      }

      // --- collisions with the board (two passes for stacked contacts) ---
      this._collide(ev, h);
      this._collide(null, h);
    }

    // --- bookkeeping ---
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > this.maxSpeedSeen) this.maxSpeedSeen = speed;
    if (!isFinite(b.x) || !isFinite(b.y) || b.x < -5 || b.x > c.W + 5 || b.y < -5 || b.y > c.H + 5) {
      this.escaped = true;
    }
    if (this.state === 'flight') {
      this.flightTime += c.STEP_DT;
      if (b.y < 236 - c.ballR) this.leftLane = true;
      if (b.y < 190 - c.ballR || b.x < c.fieldRight - c.ballR) this.gateArmed = true;
      const inLane = b.x > c.fieldRight + 2;
      // fell back down the lane onto the plunger: free relaunch
      if (inLane && this.leftLane && b.y > c.plungerRestY - c.ballR - 2 && speed < 40 && pl.c < 0.5) {
        this.state = 'ready'; this.result = { returned: true };
        ev.push({ type: 'returned' });
      } else if (inLane && !this.leftLane && pl.c < 0.5 && Math.abs(pl.v) < 20 && speed < 40 && this.flightTime > 0.3) {
        // too weak to leave the lane at all
        this.state = 'ready'; this.result = { returned: true };
        ev.push({ type: 'returned' });
      }
      // landed in a channel
      if (!inLane && b.y > c.floorY - c.ballR - 8) {
        if (speed < 25) this.settleTimer += c.STEP_DT; else this.settleTimer = 0;
        if (this.settleTimer > 0.12) {
          let ch = Math.floor(b.x / this.layout.channelWidth);
          ch = Math.max(0, Math.min(c.channels - 1, ch));
          this.state = 'settled';
          this.result = { channel: ch };
          ev.push({ type: 'settled', channel: ch });
        }
      }
      // stuck detection: slow for a long time anywhere else -> mechanical nudge
      if (this.state === 'flight' && !(b.y > c.floorY - c.ballR - 8) && !(inLane && b.y > 600)) {
        if (speed < 12) this.slowTimer += c.STEP_DT; else this.slowTimer = 0;
        if (this.slowTimer > 2.0) {
          // the cabinet's shaker motor: small random kick
          const a = this.rng() * Math.PI * 2;
          b.vx += Math.cos(a) * 220; b.vy += -Math.abs(Math.sin(a)) * 120;
          this.nudges++; this.slowTimer = 0;
          ev.push({ type: 'nudge' });
        }
      }
    }
    return ev;
  };

  // ---------- headless helper used by the test suite ----------
  // Runs one full launch at the given pull (0..1). Returns what happened.
  function simulateLaunch(pull, seed, opts) {
    opts = opts || {};
    const m = new Machine({ seed: seed, cfg: opts.cfg });
    if (opts.time != null) m.time = opts.time;
    m.loadBall();
    // let the ball settle on the plunger, then pull the way the game does
    for (let i = 0; i < 30; i++) m.step();
    m.setPull(pull);
    for (let i = 0; i < 20; i++) m.step();
    m.release();
    const maxSteps = (opts.maxSeconds || 40) / m.cfg.STEP_DT;
    let steps = 0, pinHits = 0, wallHits = 0, launchSpeed = 0, fieldMax = 0, spinnerHits = 0;
    // v3: how often the ball crosses from one lane column to the next in the last stretch above the channels
    let laneCrossings = 0, prevCol = -1;
    const rattleY = m.cfg.dividerTop - 75, cwid = m.cfg.fieldRight / m.cfg.channels;
    while (steps < maxSteps && m.state !== 'settled' && m.state !== 'ready' && !m.escaped) {
      const ev = m.step();
      for (const e of ev) if (e.type === 'hit') { if (e.kind === 'pin') pinHits++; else if (e.kind === 'spinner') spinnerHits++; else wallHits++; }
      if (m.ball.y > rattleY && m.ball.x < m.cfg.fieldRight) { const col = Math.floor(m.ball.x / cwid); if (prevCol >= 0 && col !== prevCol) laneCrossings++; prevCol = col; }
      const sp = Math.hypot(m.ball.vx, m.ball.vy);
      if (m.flightTime < 0.25) { if (sp > launchSpeed) launchSpeed = sp; }
      else if (m.ball.x < m.cfg.fieldRight) { if (sp > fieldMax) fieldMax = sp; }
      steps++;
    }
    return {
      pull: pull,
      channel: m.state === 'settled' ? m.result.channel : null,
      returned: m.state === 'ready',
      timedOut: m.state === 'flight' && !m.escaped,
      escaped: m.escaped,
      seconds: m.flightTime,
      nudges: m.nudges,
      clamped: m.clamped,
      pinHits: pinHits, wallHits: wallHits, spinnerHits: spinnerHits, fieldMaxSpeed: fieldMax,
      maxSpeed: m.maxSpeedSeen,
      maxPenetration: m.maxPenetration,
      launchSpeed: launchSpeed, finalX: m.ball.x, laneCrossings: laneCrossings
    };
  }

  const api = { CFG: CFG, Machine: Machine, buildLayout: buildLayout, makeRng: makeRng, simulateLaunch: simulateLaunch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MarblePhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
