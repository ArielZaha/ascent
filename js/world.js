'use strict';
// A loaded room: tile collision, objects, spikes, word gems. Plus FX (particles, shake, freeze frames, afterimages).

const FX = {
  parts: [], after: [], shakeAmt: 0, shakeTime: 0, freezeTime: 0, flashTime: 0, flashColor: '#fff',
  reset() { this.parts.length = 0; this.after.length = 0; },
  shake(a, t) { if (!Settings.shake) return; this.shakeAmt = Math.max(this.shakeAmt, a); this.shakeTime = Math.max(this.shakeTime, t); },
  freeze(t) { this.freezeTime = Math.max(this.freezeTime, t); },
  flash(t, c = '#fff') { if (!Settings.flashes) return; this.flashTime = t; this.flashColor = c; },
  add(p) { if (this.parts.length < 900) this.parts.push(Object.assign({ vx: 0, vy: 0, g: 0, drag: 0.9, size: 1, life: 0.5, color: '#fff' }, p, { max: p.life || 0.5 })); },
  burst(x, y, n, colors, speed = 80, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.add(Object.assign({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + Math.random() * 0.5,
        color: colors[i % colors.length], size: Math.random() < 0.3 ? 2 : 1, drag: 0.88 }, opts));
    }
  },
  dust(x, y, n) {
    for (let i = 0; i < n; i++) this.add({ x: x + (Math.random() - 0.5) * 6, y: y - 1, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 20,
      life: 0.3 + Math.random() * 0.3, color: Math.random() < 0.5 ? '#c9c3e6' : '#8f86b8', size: Math.random() < 0.4 ? 2 : 1, drag: 0.85 });
  },
  wallDust(x, y, dir, n = 4) {
    for (let i = 0; i < n; i++) this.add({ x, y: y + (Math.random() - 0.5) * 6, vx: dir * (20 + Math.random() * 40), vy: (Math.random() - 0.5) * 30,
      life: 0.25 + Math.random() * 0.25, color: '#c9c3e6', drag: 0.85 });
  },
  dashBurst(x, y, dx, dy) {
    for (let i = 0; i < 14; i++) {
      const a = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.6, s = 40 + Math.random() * 90;
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.25 + Math.random() * 0.3, color: Math.random() < 0.5 ? '#fff' : '#ffd27a', drag: 0.86 });
    }
  },
  trail(x, y) { this.add({ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 8, life: 0.3, color: '#ffe3a3', drag: 0.8 }); },
  afterimage(p, color) { this.after.push({ x: p.x, y: p.y, h: p.h, life: 0.3, max: 0.3, color: color || hairColor(p) }); },
  update(dt) {
    if (this.shakeTime > 0) { this.shakeTime -= dt; if (this.shakeTime <= 0) this.shakeAmt = 0; }
    if (this.flashTime > 0) this.flashTime -= dt;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vx *= Math.pow(p.drag, dt * 60); p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = this.after.length - 1; i >= 0; i--) if ((this.after[i].life -= dt) <= 0) this.after.splice(i, 1);
  },
};
// the hair colour tells you how many dashes you have: red = one, blue = none, pink = two
const hairColor = p => Skins.main(p);
const hairShade = p => Skins.hair(p, 0, 0);

class World {
  constructor(def, question) {
    this.def = def; this.grid = buildGrid(def); this.t = 0;
    this.springs = []; this.refills = []; this.crumbles = new Map(); this.spikes = []; this.gems = []; this.ents = []; this.winds = [];
    const T = TILE;
    // block objects: one per rectangle
    for (const [ch, x, y, w, h] of def.rects) {
      const make = { D: DashBlock, F: FallBlock, '~': VoidBlock }[ch];
      if (!make) continue;
      this.ents.push(new make(x * T, y * T, w * T, h * T));
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.grid[j][i] === ch) this.grid[j][i] = '.';
    }
    for (const [x, y, w, h, tx, ty] of def.rails || []) this.ents.push(new RailBlock(x * T, y * T, w * T, h * T, tx * T, ty * T));
    for (const [x, y, w, h, fx, fy] of def.wind || []) this.winds.push({ x: x * T, y: y * T, w: w * T, h: h * T, fx, fy });
    let lumenN = 0;
    for (let ty = 0; ty < ROOM_H; ty++) for (let tx = 0; tx < ROOM_W; tx++) {
      const c = this.grid[ty][tx], x = tx * T, y = ty * T;
      const clear = () => { this.grid[ty][tx] = '.'; };
      if (c === 'S') { this.springs.push({ x, y, anim: 0, dir: 'up' }); clear(); }
      else if (c === 'R') { this.springs.push({ x, y, anim: 0, dir: 'right' }); clear(); }
      else if (c === 'Q') { this.springs.push({ x, y, anim: 0, dir: 'left' }); clear(); }
      else if (c === '*') { this.refills.push({ x, y, active: true, timer: 0, t: Math.random() * 6 }); clear(); }
      else if (c === '%') { this.ents.push(new TwinCrystal(x, y)); clear(); }
      else if (c === 'O') { this.ents.push(new Thorn(x + 4, y + 4)); clear(); }
      else if (c === 'B') { this.ents.push(new Booster(x + 4, y + 4)); clear(); }
      else if (c === 'L') { this.ents.push(new Lumen(x + 4, y + 4, def.name + '#' + (lumenN++))); clear(); }
      else if (c === '=') this.crumbles.set(ty * ROOM_W + tx, { tx, ty, state: 'solid', timer: 0 });
      else if ('^v<>'.includes(c)) {
        const box = c === '^' ? { x, y: y + 3, w: 8, h: 5 } : c === 'v' ? { x, y, w: 8, h: 5 }
                  : c === '<' ? { x: x + 3, y, w: 5, h: 8 } : { x, y, w: 5, h: 8 };
        this.spikes.push(Object.assign(box, { dir: c, tx, ty }));
      }
    }
    this.solids = this.ents.filter(e => e instanceof SolidEnt);
    const [sx, sy] = def.spawn; this.spawn = { x: sx * T, y: (sy + 1) * T - 11 };
    if (question) this.gems = question.options.map((opt, i) => {
      const [gx, gy] = def.gems[i];
      return { x: gx * T + 4, y: gy * T + 4, word: opt.word, entry: opt, correct: opt === question.target, alive: true, t: Math.random() * 6, hit: 0 };
    });
    this.windParts = [];
    this.tilesDirty = true;
    // exit doorway: a glowing gate keeps it shut until the right word is found
    this.gap = def.gap; this.exitOpen = false; this.solved = false; this.gateAnim = 0;
    this.gate = { x: def.gap * T, y: 0, w: 2 * T, h: T };   // the shimmering field across the gap in the ceiling
    this.palIdx = 0;
  }
  solve() {
    this.solved = true; this.exitOpen = true;
    for (const g of this.gems) if (g.alive) { g.alive = false; FX.burst(g.x, g.y, 14, ['#ffd166', '#fff'], 70, { g: 120 }); }
    FX.burst(this.gate.x + 8, this.gate.y + 4, 26, ['#9fe8ff', '#fff', '#5ad1ff'], 90);
  }

  // ---------- collision ----------
  tileSolid(tx, ty) {
    if (tx < 0 || tx >= ROOM_W) return true;
    if (ty < 0) return !(this.exitOpen && tx >= this.gap && tx < this.gap + 2);   // the sky above is only open at the gap
    if (ty >= ROOM_H) return false;
    const c = this.grid[ty][tx];
    if (c === '#' || c === 'X') return true;
    if (c === '=') return this.crumbles.get(ty * ROOM_W + tx).state !== 'gone';
    return false;
  }
  collideTiles(x, y, w, h) {
    const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 1) / TILE), y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 1) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.tileSolid(tx, ty)) return true;
    return false;
  }
  collide(x, y, w, h, phasing) {
    if (this.collideTiles(x, y, w, h)) return true;
    const r = { x, y, w, h };
    if (!this.exitOpen && rectHit(r, this.gate)) return true;
    for (const e of this.solids) if (e.solid && !(phasing && e.kind === 'void') && rectHit(r, e)) return true;
    return false;
  }
  // can the climber hold on to something at this spot? Barrier walls (X) are too smooth to grab.
  grabAt(x, y, w, h) {
    const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 1) / TILE), y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 1) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || tx >= ROOM_W || ty < 0 || ty >= ROOM_H) continue;
      const c = this.grid[ty][tx];
      if (c === '#' || (c === '=' && this.crumbles.get(ty * ROOM_W + tx).state !== 'gone')) return true;
    }
    const r = { x, y, w, h };
    for (const e of this.solids) if (e.solid && e.kind !== 'void' && rectHit(r, e)) return true;
    return false;
  }
  jumpthruAt(x, bottom, w) {
    if (bottom % TILE !== 0) return false;
    const ty = bottom / TILE; if (ty < 0 || ty >= ROOM_H) return false;
    for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 1) / TILE); tx++) if (tx >= 0 && tx < ROOM_W && this.grid[ty][tx] === '-') return true;
    return false;
  }
  breakAt(x, y, w, h) {
    let any = false; const r = { x, y, w, h };
    for (const e of this.solids) if (e.kind === 'dashblock' && e.solid && rectHit(r, e)) { e.smash(); any = true; }
    return any;
  }
  inVoid(p) { return this.solids.some(e => e.kind === 'void' && rectHit(p, e)); }
  spikeHit(r) { return this.spikes.find(s => rectHit(r, s)); }
  spikeAbove(p, dir, up = 3) { return !!this.spikeHit({ x: p.x, y: p.y - up, w: p.w, h: p.h }); }

  touchBelow(p) {
    const ty = Math.floor((p.y + p.h) / TILE);
    for (let tx = Math.floor(p.x / TILE); tx <= Math.floor((p.x + p.w - 1) / TILE); tx++) this.triggerCrumble(tx, ty);
  }
  touchSide(p, dir) {
    const tx = Math.floor((dir > 0 ? p.x + p.w : p.x - 1) / TILE);
    for (let ty = Math.floor(p.y / TILE); ty <= Math.floor((p.y + p.h - 1) / TILE); ty++) this.triggerCrumble(tx, ty);
  }
  triggerCrumble(tx, ty) {
    const get = x => this.crumbles.get(ty * ROOM_W + x);
    const c = get(tx);
    if (!c || c.state !== 'solid') return;
    for (let x = tx; get(x) && get(x).state === 'solid'; x++) { get(x).state = 'shaking'; get(x).timer = 0.45; }
    for (let x = tx - 1; get(x) && get(x).state === 'solid'; x--) { get(x).state = 'shaking'; get(x).timer = 0.45; }
    Sound.play('crumble');
  }

  applyWind(p, dt) {
    if (p.state !== 'normal' && p.state !== 'climb') return;
    for (const z of this.winds) if (rectHit(p, z)) {
      if (p.state === 'normal' && z.fx) p.moveX(z.fx * dt);
      if (z.fy && p.state === 'normal') { p.vy = approach(p.vy, z.fy, 1400 * dt); }
    }
  }

  interact(p) {
    const box = { x: p.x, y: p.y, w: p.w, h: p.h };
    for (const s of this.spikes) {
      if (!rectHit(box, s) || p.state === 'void') continue;
      const lethal = (s.dir === '^' && p.vy >= 0) || (s.dir === 'v' && p.vy <= 0) || (s.dir === '<' && p.vx >= 0) || (s.dir === '>' && p.vx <= 0);
      if (lethal) { const d = { '^': [0, -1], 'v': [0, 1], '<': [-1, 0], '>': [1, 0] }[s.dir]; return p.die(d[0], d[1]); }
    }
    for (const sp of this.springs) {
      if (sp.dir === 'up' && p.vy >= 0 && rectHit(box, { x: sp.x + 1, y: sp.y + 4, w: 6, h: 4 })) p.spring(sp);
      else if (sp.dir === 'right' && p.vx <= 0 && rectHit(box, { x: sp.x, y: sp.y + 1, w: 4, h: 6 })) p.spring(sp);
      else if (sp.dir === 'left' && p.vx >= 0 && rectHit(box, { x: sp.x + 4, y: sp.y + 1, w: 4, h: 6 })) p.spring(sp);
    }
    for (const r of this.refills) {
      if (r.active && rectHit(box, { x: r.x - 1, y: r.y - 1, w: 10, h: 10 }) && p.refillDash(1)) {
        r.active = false; r.timer = 2.5; FX.freeze(0.05);
        FX.burst(r.x + 4, r.y + 4, 16, ['#9dffb0', '#3ee07a', '#fff'], 90);
        Sound.play('refill');
      }
    }
    if (p.state === 'dash' && this.inVoid(p)) p.enterVoid();
    for (const g of this.gems) {
      if (!g.alive) continue;
      const nx = Math.max(p.x, Math.min(g.x, p.x + p.w)), ny = Math.max(p.y, Math.min(g.y, p.y + p.h));
      if (Math.hypot(g.x - nx, g.y - ny) < 7) { Game.onGem(g); return; }
    }
    if (p.y > ROOM_H * TILE + 4) p.die(0, -1);
  }

  update(dt, player) {
    this.t += dt; this.gateAnim += dt;
    for (const e of this.ents) e.update(dt, this, player);
    for (const sp of this.springs) sp.anim = Math.max(0, sp.anim - dt * 4);
    for (const r of this.refills) {
      r.t += dt;
      if (!r.active && (r.timer -= dt) <= 0) { r.active = true; FX.burst(r.x + 4, r.y + 4, 8, ['#9dffb0', '#fff'], 30); }
    }
    for (const c of this.crumbles.values()) {
      if (c.state === 'shaking' && (c.timer -= dt) <= 0) {
        c.state = 'gone'; c.timer = 2.2; this.tilesDirty = true;
        for (let i = 0; i < 4; i++) FX.add({ x: c.tx * TILE + Math.random() * 8, y: c.ty * TILE + Math.random() * 8, vy: 10, g: 300, life: 0.6, color: i % 2 ? '#6d5f9a' : '#a493d6', size: 2, drag: 0.98 });
      } else if (c.state === 'gone' && (c.timer -= dt) <= 0) {
        const r = { x: c.tx * TILE, y: c.ty * TILE, w: TILE, h: TILE };
        if (!player || !rectHit(r, player)) { c.state = 'solid'; this.tilesDirty = true; FX.burst(r.x + 4, r.y + 4, 5, ['#a493d6'], 20); }
        else c.timer = 0.1;
      }
    }
    // wind streaks
    for (const z of this.winds) if (Math.random() < z.w * z.h / 9000) {
      this.windParts.push({ x: z.fx > 0 ? z.x : z.fx < 0 ? z.x + z.w : z.x + Math.random() * z.w, y: z.fy < 0 ? z.y + z.h : z.fy > 0 ? z.y : z.y + Math.random() * z.h, z, life: 2 });
    }
    for (let i = this.windParts.length - 1; i >= 0; i--) {
      const w = this.windParts[i]; w.x += w.z.fx * 1.6 * dt; w.y += w.z.fy * 1.6 * dt; w.life -= dt;
      if (w.life <= 0 || !rectHit({ x: w.x, y: w.y, w: 1, h: 1 }, w.z)) this.windParts.splice(i, 1);
    }
    for (const g of this.gems) { g.t += dt; if (g.hit > 0) g.hit -= dt; }
  }

  resetEntities() {
    for (const r of this.refills) { r.active = true; r.timer = 0; }
    for (const c of this.crumbles.values()) { c.state = 'solid'; c.timer = 0; }
    for (const e of this.ents) e.reset();
    this.tilesDirty = true;
  }
}
