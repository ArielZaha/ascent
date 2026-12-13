'use strict';
// Pixel-art renderer. The game is drawn at 320x184 into a small buffer, scaled up crisply,
// then word labels and text are drawn sharp on top at full screen resolution.

const VIEW_W = ROOM_W * TILE, VIEW_H = ROOM_H * TILE;

const PALETTES = [
  { name: 'dusk',   sky: ['#0e0a24', '#2c1a52', '#8a3f72', '#f08a6a'], moon: '#ffe6c2', layers: ['#6b4a8a', '#4a3370', '#2e2150', '#1b1433'],
    tile: { base: '#1b1533', deep: '#120e25', speck: '#272044', edge: '#8b7cd0', dark: '#08060f', snow: '#f4f2ff', snow2: '#b9b6e6' } },
  { name: 'night',  sky: ['#050816', '#0d1a3d', '#1f3a6b', '#4f78a8'], moon: '#e8f1ff', layers: ['#2f4a78', '#22385f', '#172846', '#0d1730'],
    tile: { base: '#121a30', deep: '#0b1122', speck: '#1b2642', edge: '#6f8fd0', dark: '#05080f', snow: '#eef6ff', snow2: '#a9c1e8' } },
  { name: 'dawn',   sky: ['#1d1638', '#5a3a6e', '#d77a7a', '#ffd29a'], moon: '#fff4d6', layers: ['#9a6a8a', '#6e4a72', '#47315a', '#2a1d3d'],
    tile: { base: '#24182f', deep: '#180f21', speck: '#33243f', edge: '#c08aa8', dark: '#0c0710', snow: '#fff6ee', snow2: '#e6c4c8' } },
  { name: 'aurora', sky: ['#03101a', '#06283a', '#0f5257', '#3fa38a'], moon: '#e6fff4', layers: ['#1f5a62', '#174450', '#10303c', '#081c26'],
    tile: { base: '#0e2026', deep: '#08161b', speck: '#153038', edge: '#4fb3a6', dark: '#030a0c', snow: '#f0fffb', snow2: '#a6dccf' } },
];

function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const hash = (x, y) => { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; };

// Small extras per skin. back() draws behind the body, front() on top of the head. Coordinates: feet at (0,0), y up is negative.
const SKIN_DECO = {
  frost: { front({ R, t, bob }) {
    R('#8fefff', 0, -8, 1, 1); R('#ffffff', 1, -8, 1, 1); R('#8fefff', 2, -8, 1, 1); R('#8fefff', 1, -9, 1, 1); R('#8fefff', 1, -7, 1, 1);
    R('#ffffff', -4, -12 + bob, 2, 2); R('#dff6ff', -4, -12 + bob, 1, 1);
    if (Math.sin(t * 5) > 0.6) { R('#ffffff', 3, -18 + bob, 1, 1); R('#8fefff', 3, -19 + bob, 1, 1); } } },
  ember: { front({ R, t, bob }) {
    const f = Math.floor(t * 10) % 2;
    R('#ff5a1a', -1, -20 - f + bob, 2, 2); R('#ffc23d', -1, -19 + bob, 1, 1); R('#ffe9a0', 0, -19 - f + bob, 1, 1); R('#ff8a2a', 1, -19 + bob, 1, 1);
    R('#ff8a2a', -3, -5, 7, 1); R('#ffd36a', 0, -5, 1, 1); } },
  blossom: { back({ R }) { R('#e8688f', -6, -8, 2, 2); R('#ff9ec7', -7, -7, 1, 1); },
    front({ R, bob }) {
      R('#fff0f6', 2, -20 + bob, 1, 1); R('#fff0f6', 1, -19 + bob, 1, 1); R('#fff0f6', 3, -19 + bob, 1, 1); R('#fff0f6', 2, -18 + bob, 1, 1); R('#ffd24a', 2, -19 + bob, 1, 1);
      R('#e8688f', -3, -6, 7, 2); R('#ff9ec7', -3, -6, 7, 1); } },
  verdant: { front({ R, bob }) {
    R('#3a9a46', -3, -18 + bob, 2, 1); R('#5fd16b', -1, -19 + bob, 2, 1); R('#8aef7a', 1, -18 + bob, 2, 1); R('#5fd16b', 3, -17 + bob, 1, 1);
    R('#ff5a6a', 0, -18 + bob, 1, 1); R('#5fd16b', 2, -9, 2, 1); R('#3a9a46', 3, -8, 1, 1); } },
  night: { back({ R, t }) {
    R('#17143a', -5, -10, 3, 9); R('#2a2468', -6, -8, 1, 7); R('#3b3489', -5, -10, 3, 1);
    if (Math.sin(t * 4) > 0) R('#ffffff', -5, -6, 1, 1); R('#c9a6ff', -4, -3, 1, 1); },
    front({ R, t }) {
      R('#c9a6ff', 1, -10, 1, 1); R('#ffffff', -2, -8, 1, 1); if (Math.sin(t * 3 + 1) > 0.2) R('#ffffff', 2, -6, 1, 1); R('#9a6bff', -1, -5, 1, 1); } },
  aurora: { front({ R, p, t, skin, bob }) {
    for (let i = 0; i < 7; i++) R(Skins.hair(p, i + 1, t, skin), -3 + i, -7 - (i % 2), 1, 1);
    R('#ffffff', 3, -17 + bob, 1, 1); R(Skins.hair(p, 2, t, skin), 3, -18 + bob, 1, 1); } },
  golden: { front({ R, t, bob }) {
    const g = 0.7 + Math.sin(t * 3) * 0.3;
    R('#ffe27a', -3, -22 + bob, 7, 1); R('#fff3b0', -4, -21 + bob, 1, 1); R('#fff3b0', 4, -21 + bob, 1, 1); R('#d99a1a', -3, -20 + bob, 1, 1); R('#d99a1a', 3, -20 + bob, 1, 1);
    R('#e6b43a', -3, -9, 7, 1); R('#e6b43a', 2, -10, 2, 1);
    if (g > 0.85) { R('#ffffff', 5, -23 + bob, 1, 1); R('#ffe27a', 4, -22 + bob, 1, 1); } } },
};

const Renderer = {
  init(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.buf = document.createElement('canvas'); this.buf.width = VIEW_W; this.buf.height = VIEW_H;
    this.b = this.buf.getContext('2d');
    this.flakes = Array.from({ length: 90 }, () => ({ x: Math.random() * VIEW_W, y: Math.random() * VIEW_H, z: Math.random(), p: Math.random() * 6 }));
    this.bgs = {}; this.palIdx = -1; this.setPalette(0);
    window.addEventListener('resize', () => this.resize()); this.resize();
  },
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.floor(window.innerWidth * dpr), H = Math.floor(window.innerHeight * dpr);
    this.canvas.width = W; this.canvas.height = H; this.dpr = dpr;
    // keep a band at the top free for the definition card so it never covers the room
    const top = this.hud ? Math.round((window.innerWidth < 760 ? 104 : 84) * dpr) : 0;
    let s = Math.min(W / VIEW_W, (H - top) / VIEW_H);
    if (s >= 2) s = Math.floor(s);
    this.scale = s; this.ox = Math.floor((W - VIEW_W * s) / 2);
    this.oy = top + Math.floor((H - top - VIEW_H * s) / 2);
  },

  // ---------- background (pre-rendered once per palette) ----------
  setPalette(i) {
    i = ((i % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.palIdx = i; this.cur = this.getBg(i); this.pal = this.cur.pal;
  },
  getBg(i) {
    if (this.bgs[i]) return this.bgs[i];
    const P = PALETTES[i], BW = VIEW_W + 60;
    const mk = () => { const c = document.createElement('canvas'); c.width = BW; c.height = VIEW_H; return c; };
    const sky = mk(), g = sky.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, VIEW_H);
    gr.addColorStop(0, P.sky[0]); gr.addColorStop(0.45, P.sky[1]); gr.addColorStop(0.75, P.sky[2]); gr.addColorStop(1, P.sky[3]);
    g.fillStyle = gr; g.fillRect(0, 0, BW, VIEW_H);
    const r = rng(7 + i * 31);
    for (let k = 0; k < 120; k++) { g.globalAlpha = 0.3 + r() * 0.7; g.fillStyle = '#fff'; g.fillRect(Math.floor(r() * BW), Math.floor(r() * VIEW_H * 0.55), 1, 1); }
    g.globalAlpha = 1;
    const mx = 250, my = 46;
    const halo = g.createRadialGradient(mx, my, 4, mx, my, 70); halo.addColorStop(0, P.moon + 'aa'); halo.addColorStop(1, P.moon + '00');
    g.fillStyle = halo; g.fillRect(mx - 70, my - 70, 140, 140);
    g.fillStyle = P.moon; g.beginPath(); g.arc(mx, my, 15, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.beginPath(); g.arc(mx - 4, my - 3, 4, 0, 7); g.arc(mx + 5, my + 4, 3, 0, 7); g.fill();
    const layers = P.layers.map((col, li) => {
      const c = mk(), x = c.getContext('2d'), rr = rng(100 + li * 17 + i * 5);
      const base = 92 + li * 22, amp = 46 - li * 8;
      const pts = []; let h = base - rr() * amp;
      for (let px = 0; px <= BW; px += 2) {
        h += (rr() - 0.5) * (li < 2 ? 7 : 4); h = Math.max(base - amp, Math.min(base + 10, h));
        if (rr() < 0.04) h -= rr() * 14;
        pts.push(h);
      }
      x.fillStyle = col; x.beginPath(); x.moveTo(0, VIEW_H);
      pts.forEach((y, k) => x.lineTo(k * 2, Math.floor(y))); x.lineTo(BW, VIEW_H); x.fill();
      if (li < 2) {
        x.save(); x.clip(); x.fillStyle = 'rgba(255,255,255,' + (li === 0 ? 0.35 : 0.2) + ')';
        pts.forEach((y, k) => { if (y < base - amp * 0.55) x.fillRect(k * 2, Math.floor(y), 2, Math.floor((base - amp * 0.55 - y) * 0.8) + 1); });
        x.restore();
      }
      if (li === 3) {
        for (let k = 0; k < 40; k++) {
          const tx = Math.floor(rr() * BW), ty = Math.floor(pts[Math.floor(tx / 2)] || base) + 2, th = 6 + Math.floor(rr() * 10);
          for (let j = 0; j < th; j++) { const w = Math.floor((j / th) * 4) + 1; x.fillRect(tx - w, ty - th + j, w * 2 + 1, 1); }
        }
      }
      const hz = x.createLinearGradient(0, base - amp, 0, VIEW_H); hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(1, P.sky[2] + (li < 2 ? '55' : '22'));
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = hz; x.fillRect(0, 0, BW, VIEW_H);
      return c;
    });
    return (this.bgs[i] = { pal: P, sky, layers, idx: i });
  },
  // shift: how far the camera has risen (px). Far layers slide down slowly, near ones faster, so climbing feels like climbing.
  drawBackground(b, bg, par, parY, t, alpha, shift = 0) {
    b.globalAlpha = alpha;
    b.drawImage(bg.sky, -30 - par * 4, Math.round(shift * 0.05));
    const keep = this.pal; this.pal = bg.pal; this.drawAurora(b, t, alpha); this.pal = keep;
    bg.layers.forEach((L, i) => b.drawImage(L, Math.round(-30 - par * (8 + i * 10)), Math.round(-parY * (2 + i * 2) + shift * (0.12 + i * 0.1))));
    b.globalAlpha = 1;
  },

  // ---------- tiles (one canvas per room, re-rendered when crumble blocks change) ----------
  renderTiles(world) {
    if (!world.tileCanvas) { world.tileCanvas = document.createElement('canvas'); world.tileCanvas.width = VIEW_W; world.tileCanvas.height = VIEW_H; }
    const c = world.tileCanvas.getContext('2d'), T = PALETTES[world.palIdx].tile;
    c.clearRect(0, 0, VIEW_W, VIEW_H);
    const solid = (x, y) => (x < 0 || x >= ROOM_W) ? true : (y < 0 ? true : (y >= ROOM_H ? ['#', 'X'].includes(world.grid[ROOM_H - 1][x]) : ['#', 'X'].includes(world.grid[y][x])));
    for (let ty = 0; ty < ROOM_H; ty++) for (let tx = 0; tx < ROOM_W; tx++) {
      const ch = world.grid[ty][tx], x = tx * TILE, y = ty * TILE;
      if (ch === 'X') {
        // smooth, glassy barrier wall: nothing to hold on to
        c.fillStyle = '#18203a'; c.fillRect(x, y, 8, 8);
        c.fillStyle = '#222d50'; c.fillRect(x, y + 1 + (tx + ty) % 3, 8, 1); c.fillRect(x, y + 5 - (tx + ty) % 2, 8, 1);
        c.fillStyle = '#35487e'; const o = (ty * 3 + tx) % 5; c.fillRect(x + o, y + 2, 2, 1); c.fillRect(x + 7 - o, y + 6, 1, 1);
        const lf = tx > 0 && solid(tx - 1, ty), rt = tx < ROOM_W - 1 && solid(tx + 1, ty);
        if (!rt) { c.fillStyle = '#9db6f0'; c.fillRect(x + 7, y, 1, 8); c.fillStyle = '#5f7cc4'; c.fillRect(x + 6, y, 1, 8); }
        if (!lf) { c.fillStyle = '#9db6f0'; c.fillRect(x, y, 1, 8); c.fillStyle = '#5f7cc4'; c.fillRect(x + 1, y, 1, 8); }
        if (!solid(tx, ty - 1) && ty > 0) { c.fillStyle = '#9db6f0'; c.fillRect(x, y, 8, 1); }
        if (!solid(tx, ty + 1)) { c.fillStyle = '#9db6f0'; c.fillRect(x, y + 7, 8, 1); }
      } else if (ch === '#') {
        const up = solid(tx, ty - 1), dn = solid(tx, ty + 1), lf = solid(tx - 1, ty), rt = solid(tx + 1, ty);
        const deep = up && dn && lf && rt && solid(tx - 1, ty - 1) && solid(tx + 1, ty + 1) && solid(tx + 1, ty - 1) && solid(tx - 1, ty + 1);
        c.fillStyle = deep ? T.deep : T.base; c.fillRect(x, y, 8, 8);
        for (let k = 0; k < 3; k++) { const h = hash(tx * 3 + k, ty * 7 + k); c.fillStyle = h > 0.5 ? T.speck : T.deep; c.fillRect(x + Math.floor(h * 7), y + Math.floor(hash(ty + k, tx) * 7), h > 0.8 ? 2 : 1, 1); }
        if (!lf) { c.fillStyle = T.edge; c.fillRect(x, y, 1, 8); c.fillStyle = T.speck; c.fillRect(x + 1, y, 1, 8); }
        if (!rt) { c.fillStyle = T.edge; c.fillRect(x + 7, y, 1, 8); c.fillStyle = T.speck; c.fillRect(x + 6, y, 1, 8); }
        if (!dn) { c.fillStyle = T.dark; c.fillRect(x, y + 7, 8, 1); }
        if (!up) {
          c.fillStyle = T.snow; c.fillRect(x, y, 8, 2);
          c.fillStyle = T.snow2; c.fillRect(x, y + 2, 8, 1);
          const h = hash(tx, ty + 99);
          if (h > 0.6) { c.fillStyle = T.snow2; c.fillRect(x + Math.floor(h * 6), y + 3, 1, 1 + (h > 0.85 ? 1 : 0)); }
          if (!lf) { c.fillStyle = T.snow; c.fillRect(x - 1, y, 1, 2); }
          if (!rt) { c.fillStyle = T.snow; c.fillRect(x + 8, y, 1, 2); }
        }
      } else if (ch === '-') {
        c.fillStyle = '#8a6a4a'; c.fillRect(x, y, 8, 3); c.fillStyle = '#c49a6c'; c.fillRect(x, y, 8, 1);
        c.fillStyle = '#4a3326'; c.fillRect(x, y + 3, 8, 1); if (tx % 2 === 0) { c.fillStyle = '#5a4030'; c.fillRect(x + 1, y + 4, 1, 3); }
      } else if ('^v<>'.includes(ch)) this.drawSpike(c, x, y, ch);
    }
    world.tilesDirty = false;
  },
  drawSpike(c, x, y, d) {
    const light = '#e9e6ff', mid = '#a7a2d6', dark = '#57508a';
    for (let k = 0; k < 2; k++) for (let j = 0; j < 5; j++) {
      const len = j < 2 ? 1 : (j < 4 ? 2 : 3), off = 2 - Math.floor(len / 2) - (len === 2 ? 0 : 0);
      for (let i = 0; i < 4; i++) {
        const inside = Math.abs(i - 1.5) <= (j + 1) * 0.4; if (!inside) continue;
        c.fillStyle = i < 2 ? light : (j > 3 ? dark : mid);
        if (d === '^') c.fillRect(x + k * 4 + i, y + 3 + j, 1, 1);
        else if (d === 'v') c.fillRect(x + k * 4 + i, y + 4 - j, 1, 1);
        else if (d === '<') c.fillRect(x + 3 + j, y + k * 4 + i, 1, 1);
        else c.fillRect(x + 4 - j, y + k * 4 + i, 1, 1);
      }
    }
  },

  // ---------- main frame ----------
  drawWorld(b, world, t) {
    if (world.tilesDirty || !world.tileCanvas) this.renderTiles(world);
    b.globalAlpha = 0.35; b.drawImage(world.tileCanvas, 2, 2); b.globalAlpha = 1;
    b.drawImage(world.tileCanvas, 0, 0);
    this.drawCrumbles(b, world);
    for (const e of world.ents) if (e.kind === 'rail') e.drawRail(b);
    b.fillStyle = 'rgba(220,235,255,0.55)';
    for (const w of world.windParts) b.fillRect(Math.round(w.x), Math.round(w.y), w.z.fx ? 4 : 1, w.z.fy ? 4 : 1);
    for (const e of world.ents) e.draw(b, t);
    this.drawSprings(b, world);
    this.drawRefills(b, world, t);
    this.drawGems(b, world, t);
    this.drawGate(b, world, t);
  },
  // The way out is a gap in the ceiling: a shimmering field while shut, a rising beam of light once the word is found.
  drawGate(b, world, t) {
    const g = world.gate;
    // the ceiling itself: a glassy lip along the top edge, broken by the gap
    b.fillStyle = '#18203a'; b.fillRect(0, 0, g.x, 2); b.fillRect(g.x + g.w, 0, VIEW_W - g.x - g.w, 2);
    b.fillStyle = '#9db6f0'; b.fillRect(0, 2, g.x, 1); b.fillRect(g.x + g.w, 2, VIEW_W - g.x - g.w, 1);
    b.fillStyle = '#9db6f0'; b.fillRect(g.x - 1, 0, 1, 3); b.fillRect(g.x + g.w, 0, 1, 3);
    if (!world.exitOpen) {
      const a = 0.55 + Math.sin(t * 6) * 0.12;
      b.fillStyle = 'rgba(90,209,255,' + (a * 0.3) + ')'; b.fillRect(g.x, 0, g.w, 7);
      for (let i = 0; i < g.w; i += 2) { const o = Math.round(Math.sin(t * 5 + i * 0.6) * 1.5); b.fillStyle = 'rgba(190,240,255,' + a + ')'; b.fillRect(g.x + i, 2 + o, 2, 1); }
      return;
    }
    // open: a beam rising out of the gap and chevrons pointing up
    const bx = g.x, w = g.w;
    const grad = b.createLinearGradient(0, 0, 0, 46); grad.addColorStop(0, 'rgba(159,232,255,0.55)'); grad.addColorStop(1, 'rgba(159,232,255,0)');
    b.fillStyle = grad; b.fillRect(bx, 0, w, 46);
    b.fillStyle = '#e6fbff';
    for (let i = 0; i < 3; i++) {
      const ph = (t * 1.6 + i * 0.33) % 1, y = Math.round(40 - ph * 36), cx = bx + w / 2;
      b.globalAlpha = Math.sin(ph * Math.PI);
      for (let k = 0; k < 4; k++) { b.fillRect(cx - k - 1, y + k, 1, 1); b.fillRect(cx + k, y + k, 1, 1); }
    }
    b.globalAlpha = 1;
  },
  frame(game) {
    const b = this.b, t = game.time, pan = game.pan;
    let world = game.world, p = game.player;
    // parallax follows the player (during a room change it eases between the two rooms)
    let par, parY;
    if (pan) { par = pan.parA + (pan.parB - pan.parA) * pan.k; parY = pan.parYA + (pan.parYB - pan.parYA) * pan.k; }
    else { const px = p ? p.cx : VIEW_W / 2, py = p ? p.cy : VIEW_H / 2; par = (px - VIEW_W / 2) / VIEW_W; parY = (py - VIEW_H / 2) / VIEW_H; }
    if (pan) { this.drawBackground(b, pan.fromBg, par, parY, t, 1, pan.k * VIEW_H); this.drawBackground(b, pan.toBg, par, parY, t, pan.k, (pan.k - 1) * VIEW_H); }
    else this.drawBackground(b, this.cur, par, parY, t, 1);
    this.drawClouds(b, t);
    this.drawFlakes(b, t, false);
    b.globalAlpha = 0.22; b.fillStyle = this.pal.sky[2]; b.fillRect(0, 0, VIEW_W, VIEW_H); b.globalAlpha = 1;

    let sx = 0, sy = 0;
    if (FX.shakeAmt > 0) { sx = Math.round((Math.random() * 2 - 1) * FX.shakeAmt); sy = Math.round((Math.random() * 2 - 1) * FX.shakeAmt); }
    this.shakeX = sx; this.shakeY = sy;
    if (pan) {
      const camX = Math.round(pan.k * pan.ox), camY = Math.round(pan.k * pan.oy);
      this.cam = { x: camX, y: camY };
      b.save(); b.translate(-camX, -camY);
      this.drawWorld(b, pan.from, t);
      b.translate(pan.ox, pan.oy); this.drawWorld(b, pan.to, t); b.translate(-pan.ox, -pan.oy);
      this.drawAfterimages(b);
      this.drawPlayer(b, p, t);
      this.drawParticles(b);
      this.drawGlow(b, pan.from, p, t);
      b.translate(pan.ox, pan.oy); this.drawGlow(b, pan.to, null, t); b.translate(-pan.ox, -pan.oy);
      b.restore();
    } else if (world) {
      this.cam = null;
      b.save(); b.translate(sx, sy);
      this.drawWorld(b, world, t);
      this.drawAfterimages(b);
      if (p) this.drawPlayer(b, p, t);
      this.drawParticles(b);
      this.drawGlow(b, world, p, t);
      b.restore();
    }
    this.drawFlakes(b, t, true);
    // vignette
    if (!this.vig) {
      this.vig = document.createElement('canvas'); this.vig.width = VIEW_W; this.vig.height = VIEW_H;
      const v = this.vig.getContext('2d'), gr = v.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.75);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.55)'); v.fillStyle = gr; v.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    b.drawImage(this.vig, 0, 0);
    if (FX.flashTime > 0) { b.globalAlpha = Math.min(0.6, FX.flashTime * 3); b.fillStyle = FX.flashColor; b.fillRect(0, 0, VIEW_W, VIEW_H); b.globalAlpha = 1; }
    if (game.wipe) this.drawWipe(b, game.wipe);

    // composite to screen
    const ctx = this.ctx, S = this.scale;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = this.pal.sky[0]; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.buf, this.ox, this.oy, VIEW_W * S, VIEW_H * S);
    if (pan) this.drawLabels(ctx, pan.to, t, pan.ox - this.cam.x, pan.oy - this.cam.y);
    else if (world && !game.wipe) this.drawLabels(ctx, world, t, 0, 0);
  },

  drawAurora(b, t, alpha = 1) {
    if (this.pal.name !== 'aurora' && this.pal.name !== 'night') return;
    b.save(); b.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      b.globalAlpha = 0.07 * alpha; b.fillStyle = k === 1 ? '#7affc8' : '#5ad1ff';
      for (let x = 0; x < VIEW_W; x += 2) {
        const y = 30 + k * 10 + Math.sin(x * 0.02 + t * 0.4 + k) * 10 + Math.sin(x * 0.05 - t * 0.3) * 4;
        b.fillRect(x, y, 2, 18 + Math.sin(x * 0.03 + t) * 8);
      }
    }
    b.restore();
  },
  drawClouds(b, t) {
    b.save(); b.globalAlpha = 0.12; b.fillStyle = '#fff';
    for (let k = 0; k < 5; k++) {
      const x = ((k * 97 + t * (3 + k)) % (VIEW_W + 120)) - 60, y = 20 + k * 17;
      b.fillRect(Math.round(x), y, 46, 2); b.fillRect(Math.round(x) + 8, y - 2, 26, 2); b.fillRect(Math.round(x) + 14, y + 2, 40, 1);
    }
    b.restore();
  },
  drawFlakes(b, t, front) {
    b.fillStyle = '#fff';
    const alt = this.alt01 || 0, count = 45 + Math.floor(45 * alt), gust = 1 + alt * 0.9;
    for (let fi = 0; fi < count; fi++) {
      const f = this.flakes[fi];
      if ((f.z > 0.75) !== front) continue;
      f.x += (12 + f.z * 22 + Math.sin(t * 0.7 + f.p) * 6) * gust / 60; f.y += (8 + f.z * 18) / 60;
      if (f.x > VIEW_W + 2) f.x = -2; if (f.y > VIEW_H + 2) { f.y = -2; f.x = Math.random() * VIEW_W; }
      b.globalAlpha = front ? 0.8 : 0.25 + f.z * 0.4;
      const s = front ? 2 : 1; b.fillRect(Math.round(f.x), Math.round(f.y), s, s);
    }
    b.globalAlpha = 1;
  },
  drawCrumbles(b, world) {
    for (const c of world.crumbles.values()) {
      const x = c.tx * TILE, y = c.ty * TILE;
      if (c.state === 'gone') { b.fillStyle = 'rgba(200,190,255,0.18)'; b.fillRect(x + 1, y + 3, 6, 1); continue; }
      const ox = c.state === 'shaking' ? Math.round((Math.random() - 0.5) * 2) : 0, oy = c.state === 'shaking' ? Math.round(Math.random()) : 0;
      b.fillStyle = '#6d5f9a'; b.fillRect(x + ox, y + oy, 8, 8);
      b.fillStyle = '#a493d6'; b.fillRect(x + ox, y + oy, 8, 2);
      b.fillStyle = '#463b6e'; b.fillRect(x + ox + 3, y + oy + 3, 1, 3); b.fillRect(x + ox + 4, y + oy + 5, 2, 1); b.fillRect(x + ox, y + oy + 7, 8, 1);
    }
  },
  drawSprings(b, world) {
    for (const s of world.springs) {
      const ext = Math.round(s.anim * 4);
      if (s.dir !== 'up') {
        const L = s.dir === 'right', bx = L ? s.x : s.x + 6, px = L ? s.x + 2 + ext : s.x + 4 - ext;
        b.fillStyle = '#7a6a9a'; b.fillRect(bx, s.y + 1, 2, 6);
        b.fillStyle = '#c9c3e6'; b.fillRect(Math.min(bx, px), s.y + 2, Math.abs(px - bx) + 1, 1); b.fillRect(Math.min(bx, px), s.y + 5, Math.abs(px - bx) + 1, 1);
        b.fillStyle = '#ffb648'; b.fillRect(px, s.y, 2, 8); b.fillStyle = '#ffe7a3'; b.fillRect(L ? px + 1 : px, s.y, 1, 8);
        continue;
      }
      b.fillStyle = '#7a6a9a'; b.fillRect(s.x + 1, s.y + 6, 6, 2);
      b.fillStyle = '#c9c3e6'; b.fillRect(s.x + 2, s.y + 5 - ext, 1, 1 + ext); b.fillRect(s.x + 5, s.y + 5 - ext, 1, 1 + ext);
      b.fillStyle = '#ffb648'; b.fillRect(s.x, s.y + 4 - ext, 8, 2);
      b.fillStyle = '#ffe7a3'; b.fillRect(s.x, s.y + 4 - ext, 8, 1);
    }
  },
  drawRefills(b, world, t) {
    for (const r of world.refills) {
      const cx = r.x + 4, cy = r.y + 4 + Math.round(Math.sin(r.t * 3) * 1.5);
      if (!r.active) { b.fillStyle = 'rgba(157,255,176,0.25)'; b.fillRect(cx, cy - 4, 1, 1); b.fillRect(cx, cy + 3, 1, 1); b.fillRect(cx - 3, cy, 1, 1); b.fillRect(cx + 3, cy, 1, 1); continue; }
      for (let j = -4; j <= 4; j++) { const w = 4 - Math.abs(j); b.fillStyle = j < 0 ? '#9dffb0' : '#2fbf63'; b.fillRect(cx - w, cy + j, w * 2 + 1, 1); }
      b.fillStyle = '#fff'; b.fillRect(cx - 1, cy - 2, 1, 2);
    }
  },
  drawGems(b, world, t) {
    for (const g of world.gems) {
      if (!g.alive) continue;
      const cx = Math.round(g.x), cy = Math.round(g.y + Math.sin(g.t * 2.2) * 2);
      const pulse = 0.5 + 0.5 * Math.sin(g.t * 4);
      for (let j = -6; j <= 6; j++) {
        const w = Math.round((6 - Math.abs(j)) * 0.75);
        b.fillStyle = j < -2 ? '#fff4c9' : j < 2 ? '#ffd166' : '#e08a2e'; b.fillRect(cx - w, cy + j, w * 2 + 1, 1);
      }
      b.fillStyle = '#9c4f1a'; b.fillRect(cx, cy - 4, 1, 9);
      const sh = Math.floor((g.t * 6) % 14) - 6; if (Math.abs(sh) < 5) { b.fillStyle = '#fff'; b.fillRect(cx - 1, cy + sh, 1, 1); }
      if (pulse > 0.9) { b.fillStyle = '#fff'; b.fillRect(cx + 4, cy - 6, 1, 1); }
    }
  },
  drawAfterimages(b) {
    for (const a of FX.after) {
      b.globalAlpha = (a.life / a.max) * 0.6; b.fillStyle = a.color;
      b.fillRect(a.x + 1, a.y + 1, 6, a.h - 1); b.fillRect(a.x, a.y + Math.min(3, a.h - 3), 8, Math.min(5, a.h - 1));
    }
    b.globalAlpha = 1;
  },
  drawParticles(b) {
    for (const p of FX.parts) {
      b.globalAlpha = Math.min(1, (p.life / p.max) * 1.5); b.fillStyle = p.color;
      b.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    b.globalAlpha = 1;
  },
  drawGlow(b, world, p, t) {
    b.save(); b.globalCompositeOperation = 'lighter';
    const glow = (x, y, r, col, a) => { const g = b.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); b.globalAlpha = a; b.fillStyle = g; b.fillRect(x - r, y - r, r * 2, r * 2); };
    for (const g of world.gems) if (g.alive) glow(g.x, g.y + Math.sin(g.t * 2.2) * 2, 22, '#ffb648', 0.35 + 0.1 * Math.sin(g.t * 4));
    for (const r of world.refills) if (r.active) glow(r.x + 4, r.y + 4, 14, '#3ee07a', 0.3);
    for (const e of world.ents) {
      if (e.kind === 'booster' && e.active) glow(e.x, e.y, 16, '#5fe39a', 0.25);
      else if (e.kind === 'twin' && e.active) glow(e.x + 4, e.y + 4, 14, '#ff7ad9', 0.3);
      else if (e.kind === 'lumen' && e.state !== 'got') glow(e.x, e.y, 14, '#fff3b0', 0.35);
      else if (e.kind === 'thorn') glow(e.x, e.y, 10, '#c94f7c', 0.15);
    }
    if (p && p.state !== 'dead') glow(p.cx, p.cy, p.state === 'dash' || p.state === 'void' ? 26 : 16, p.state === 'void' ? '#a37bff' : hairColor(p), p.state === 'dash' ? 0.35 : 0.15);
    b.restore();
  },

  // ---------- the climber, drawn in whichever skin is equipped (or a skin given for previews) ----------
  drawPlayer(b, p, t, skin = Skins.current()) {
    const white = p.flash > 0;
    const main = white ? '#ffffff' : Skins.main(p, skin);
    if (p.state === 'void') { // a glowing streak while gliding through a phase block
      b.fillStyle = '#e6d6ff'; b.fillRect(Math.round(p.x) + 1, Math.round(p.y) + 1, p.w - 2, p.h - 2);
      b.fillStyle = '#a37bff'; b.fillRect(Math.round(p.x) + 2, Math.round(p.y) + 2, p.w - 4, p.h - 4); return;
    }
    if (p.state === 'dead') return this.drawDeath(b, p, main);
    if (p.spawnTimer > 0) { // materialise
      const k = p.spawnTimer / 0.35;
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t * 6, r = k * 18; b.fillStyle = i % 2 ? '#fff' : main; b.fillRect(Math.round(p.cx + Math.cos(a) * r) - 1, Math.round(p.cy + Math.sin(a) * r) - 1, 2, 2); }
      if (k > 0.3) return;
    }
    const hairAt = i => white ? (i % 2 ? '#ffffff' : '#e8e8ff') : Skins.hair(p, i, t, skin);
    const hair = hairAt(1), hairDark = hairAt(0);
    // long hair streaming behind
    const s = p.hair, n = Math.min(s.length, skin.hairLen || 9);
    for (let i = n - 1; i >= 1; i--) {
      b.fillStyle = hairAt(i);
      const sz = i <= 2 ? 3 : (i <= Math.round(n * 0.7) ? 2 : 1), o = sz === 3 ? 1 : (sz === 2 ? 1 : 0);
      b.fillRect(Math.round(s[i].x) - o, Math.round(s[i].y) - (sz > 1 ? 1 : 0), sz, sz);
    }
    const fx = Math.round(p.x + 4), fy = Math.round(p.y + p.h);
    const tired = p.stamina < PHYS.TIRED && Math.floor(t * 10) % 2 === 0;
    const C = white ? { coat: '#fff', coat2: '#fff', trim: '#fff', pants: '#fff', boot: '#fff', skin: '#fff', eye: '#fff' }
      : { coat: tired ? '#9aa6d8' : skin.coat, coat2: tired ? '#c9d2f2' : skin.coat2, trim: skin.trim, pants: skin.pants, boot: skin.boot, skin: skin.skin, eye: skin.eye };
    b.save(); b.translate(fx, fy);
    b.scale(p.facing * p.sx, p.sy * (p.ducking ? 0.62 : 1));
    const run = p.onGround && Math.abs(p.vx) > 20 && p.state === 'normal';
    const ph = run ? Math.floor(p.t * 12) % 4 : 0;
    const R = (c, x, y, w, h) => { b.fillStyle = c; b.fillRect(x, y, w, h); };
    const bob = run && (ph === 1 || ph === 3) ? -1 : 0;
    const air = !p.onGround && p.state !== 'climb';
    const D = (!white && SKIN_DECO[skin.deco]) || {}, dc = { R, C, t, p, skin, bob, hair, hairDark, hairAt };
    if (D.back) D.back(dc);
    // legs / boots
    if (p.state === 'climb') { R(C.pants, -3, -4, 2, 2); R(C.pants, 0, -3, 2, 2); R(C.boot, -3, -2, 2, 2); R(C.boot, 1, -1, 2, 1); }
    else if (air) { R(C.pants, -3, -4, 2, 2); R(C.pants, 1, -4, 2, 1); R(C.boot, -3, -2, 2, 1); R(C.boot, 2, -3, 2, 2); }
    else {
      const l = [[0, 0], [-1, 1], [0, 0], [1, -1]][ph];
      R(C.pants, -3, -4, 2, 2); R(C.pants, 1, -4, 2, 2);
      R(C.boot, -3 + l[0], -2, 2, 2); R(C.boot, 1 + l[1], -2, 2, 2);
    }
    // body: a padded parka with a collar
    R(C.coat, -3, -9 + bob, 7, 5); R(C.coat2, -3, -9 + bob, 7, 1); R(C.coat2, 2, -8 + bob, 1, 3);
    R(C.trim, -3, -10 + bob, 7, 1);
    // arm
    if (p.state === 'climb') R(C.coat, 3, -11 + bob + (Math.floor(p.t * 8) % 2), 2, 3);
    else if (air && p.vy < 0) R(C.coat, 2, -11 + bob, 2, 3);
    else R(C.coat, 1, -7 + bob + (run ? (ph < 2 ? 0 : 1) : 0), 2, 3);
    // head
    R(C.skin, -2, -14 + bob, 5, 5);
    if (!white) { R(C.eye, 1, -13 + bob, 1, 2); R('#f5a3a3', 2, -11 + bob, 1, 1); R('rgba(255,255,255,0.7)', 1, -13 + bob, 1, 1); }
    // hair: cap, fringe and the base of the ponytail
    R(hair, -3, -17 + bob, 7, 3); R(hairDark, -3, -15 + bob, 2, 1);
    R(hair, -4, -15 + bob, 2, 5); R(hairDark, -4, -11 + bob, 2, 1);
    R(hair, 1, -14 + bob, 3, 1);
    if (!white) R('rgba(255,255,255,0.35)', -2, -17 + bob, 3, 1); // a glint on the hair
    if (D.front) D.front(dc);
    b.restore();
  },
  // A little static portrait of a skin for the shop (hair chain is built here instead of simulated).
  previewSkin(canvas, skin, t, dashes = 1) {
    const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, canvas.width, canvas.height);
    const p = { x: 16, y: 19, w: 8, h: 11, facing: 1, sx: 1, sy: 1, ducking: false, stamina: 110, t, onGround: true, vx: 0, vy: 0, state: 'normal', flash: 0, dashes, spawnTimer: 0, hair: [] };
    p.cx = p.x + 4; p.cy = p.y + 5;
    let hx = p.cx - 3.5, hy = p.y + p.h - 12;
    for (let i = 0; i < 9; i++) { p.hair.push({ x: hx, y: hy }); hx -= 1.5; hy += 0.85 + Math.sin(t * 3 + i * 0.8) * 0.45 * (i / 4); }
    this.drawPlayer(c, p, t, skin);
  },
  drawDeath(b, p, col) {
    const t = p.deadTimer;
    if (t < 0.15) {
      const k = t / 0.15, x = p.cx - p.deathDir.x * k * 8, y = p.cy - p.deathDir.y * k * 8;
      b.fillStyle = Math.floor(t * 40) % 2 ? '#fff' : col; b.fillRect(Math.round(x) - 4, Math.round(y) - 5, 8, 10);
      return;
    }
    const k = Math.min(1, (t - 0.15) / 0.5), r = Math.sin(k * Math.PI) * 22 + k * 6, sz = Math.max(1, Math.round(4 * (1 - k)));
    const x0 = p.cx - p.deathDir.x * 8, y0 = p.cy - p.deathDir.y * 8;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + k * 2;
      b.fillStyle = i % 2 ? '#fff' : col;
      b.beginPath(); b.arc(Math.round(x0 + Math.cos(a) * r), Math.round(y0 + Math.sin(a) * r), sz, 0, Math.PI * 2); b.fill();
    }
  },
  drawWipe(b, w) {
    // w.k: 0 = fully open, 1 = fully closed
    const maxR = Math.hypot(VIEW_W, VIEW_H);
    const r = Math.max(0, (1 - w.k) * maxR);
    b.fillStyle = '#07050f'; b.beginPath(); b.rect(0, 0, VIEW_W, VIEW_H);
    if (r > 0) { b.moveTo(w.x + r, w.y); b.arc(w.x, w.y, r, 0, Math.PI * 2, true); }
    b.fill('evenodd');
  },

  // ---------- crisp text over the pixel art ----------
  toScreen(x, y) { return [this.ox + (x + (this.shakeX || 0)) * this.scale, this.oy + (y + (this.shakeY || 0)) * this.scale]; },
  drawLabels(ctx, world, t, offX = 0, offY = 0) {
    const S = this.scale, fs = Math.max(11, Math.round(S * 4.2));
    ctx.save(); ctx.font = `700 ${fs}px "Pixelify Sans", "Nunito", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const g of world.gems) {
      if (!g.alive) continue;
      const [sx, sy] = this.toScreen(g.x + offX, g.y + offY + Math.sin(g.t * 2.2) * 2 - 13);
      const w = ctx.measureText(g.word).width + fs * 1.1, h = fs * 1.6;
      let x = sx, y = sy;
      if (!offX && !offY) { x = Math.max(this.ox + w / 2 + 4, Math.min(this.ox + VIEW_W * S - w / 2 - 4, sx)); y = Math.max(this.oy + h / 2 + 4, sy); }
      else if (x + w / 2 < this.ox || x - w / 2 > this.ox + VIEW_W * S || y + h / 2 < this.oy || y - h / 2 > this.oy + VIEW_H * S) continue; // still off screen during a room change
      ctx.fillStyle = 'rgba(12,8,28,0.82)'; ctx.strokeStyle = g.hit > 0 ? '#ff6b6b' : 'rgba(255,209,102,0.75)'; ctx.lineWidth = Math.max(1, S * 0.4);
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe9b0'; ctx.fillText(g.word, x, y + 1);
    }
    ctx.restore();
  },
};
