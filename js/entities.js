'use strict';
// Room objects. Each has update(dt, world, player) and draw(b, t).
// Solid ones (falling, rail, breakable, phase blocks) block movement and carry a player who stands on or climbs them.

const rectHit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// move the player a few pixels; if crush is set and something blocks the way, they are squashed
function nudgePlayer(p, dx, dy, crush) {
  for (const [d, ax] of [[dx, 'x'], [dy, 'y']]) {
    const s = Math.sign(d);
    for (let i = 0; i < Math.abs(d); i++) {
      const nx = ax === 'x' ? p.x + s : p.x, ny = ax === 'y' ? p.y + s : p.y;
      if (!p.collideAt(nx, ny)) { p.x = nx; p.y = ny; }
      else { if (crush) p.die(ax === 'x' ? -s : 0, ax === 'y' ? -s : 0); return; }
    }
  }
}

class SolidEnt {
  constructor(x, y, w, h) { this.x = x; this.y = y; this.w = w; this.h = h; this.x0 = x; this.y0 = y; this.solid = true; this.rx = 0; this.ry = 0; this.vx = 0; this.vy = 0; }
  riding(p) {
    if (!p || p.state === 'dead' || p.state === 'void') return false;
    const overX = p.x + p.w > this.x && p.x < this.x + this.w, overY = p.y + p.h > this.y && p.y < this.y + this.h;
    if (overX && p.y + p.h === this.y && p.vy >= 0) return true;
    if (p.state === 'climb' && overY) return p.facing > 0 ? p.x + p.w === this.x : p.x === this.x + this.w;
    return false;
  }
  move(dx, dy, p, dt) {
    this.rx += dx; this.ry += dy;
    const mx = Math.round(this.rx), my = Math.round(this.ry); this.rx -= mx; this.ry -= my;
    this.vx = dx / dt; this.vy = dy / dt;
    if (!mx && !my) return;
    const ride = this.riding(p);
    this.solid = false;
    if (mx) { this.x += mx; if (p && p.state !== 'dead') {
      if (rectHit(p, this)) nudgePlayer(p, mx > 0 ? this.x + this.w - p.x : this.x - (p.x + p.w), 0, true);
      else if (ride) nudgePlayer(p, mx, 0, false); } }
    if (my) { this.y += my; if (p && p.state !== 'dead') {
      if (rectHit(p, this)) nudgePlayer(p, 0, my > 0 ? this.y + this.h - p.y : this.y - (p.y + p.h), true);
      else if (ride) nudgePlayer(p, 0, my, false); } }
    this.solid = true;
    if (ride && p) { p.lift = { x: this.vx, y: this.vy }; p.liftTimer = 0.16; }
  }
  reset() { this.x = this.x0; this.y = this.y0; this.rx = this.ry = this.vx = this.vy = 0; this.solid = true; }
  drawBlock(b, x, y, base, light, dark) {
    b.fillStyle = dark; b.fillRect(x, y, this.w, this.h);
    b.fillStyle = base; b.fillRect(x + 1, y + 1, this.w - 2, this.h - 2);
    b.fillStyle = light; b.fillRect(x + 1, y + 1, this.w - 2, 1); b.fillRect(x + 1, y + 1, 1, this.h - 2);
  }
}

// Falls a moment after you stand on or grab it, then rests where it lands.
class FallBlock extends SolidEnt {
  constructor(x, y, w, h) { super(x, y, w, h); this.kind = 'fall'; this.state = 'idle'; this.timer = 0; }
  trigger() { if (this.state === 'idle') { this.state = 'shake'; this.timer = 0.4; Sound.play('crumble'); } }
  update(dt, world, p) {
    if (this.state === 'idle' && this.riding(p)) this.trigger();
    if (this.state === 'shake' && (this.timer -= dt) <= 0) { this.state = 'fall'; this.vy = 0; }
    if (this.state === 'fall') {
      this.fallV = approach(this.fallV || 0, 160, 500 * dt);
      let want = this.fallV * dt + this.ry, steps = Math.floor(want); this.ry = want - steps;
      for (let i = 0; i < steps; i++) {
        if (world.collideTiles(this.x, this.y + 1, this.w, this.h) || this.y > VIEW_H + 40) {
          if (this.y < VIEW_H) { this.state = 'rest'; FX.shake(3, 0.15); Sound.play('thud');
            for (let k = 0; k < this.w; k += 3) FX.dust(this.x + k, this.y + this.h, 1); }
          this.vy = 0; break;
        }
        this.ry = 0; this.move(0, 1, p, dt); if (this.state !== 'fall') break;
      }
      if (this.state !== 'fall') { this.fallV = 0; this.ry = 0; }
    } else this.vy = 0;
  }
  reset() { super.reset(); this.state = 'idle'; this.fallV = 0; }
  draw(b) {
    const sh = this.state === 'shake' ? Math.round((Math.random() - 0.5) * 2) : 0;
    this.drawBlock(b, this.x + sh, this.y, '#7a5a44', '#b48a62', '#2a1a12');
    b.fillStyle = '#4a3326';
    for (let i = 4; i < this.w - 2; i += 6) b.fillRect(this.x + sh + i, this.y + 3, 1, this.h - 6);
    b.fillStyle = '#f4f2ff'; b.fillRect(this.x + sh, this.y, this.w, 1);
  }
}

// Rides along a rail to its end when touched, waits, then slides back.
class RailBlock extends SolidEnt {
  constructor(x, y, w, h, tx, ty) { super(x, y, w, h); this.kind = 'rail'; this.tx = tx; this.ty = ty; this.state = 'idle'; this.k = 0; this.timer = 0; }
  update(dt, world, p) {
    if (this.state === 'idle' && this.riding(p)) { this.state = 'go'; this.k = 0; Sound.play('railGo'); }
    let k = this.k;
    if (this.state === 'go') { k = Math.min(1, k + dt / 0.55); if (k >= 1) { this.state = 'wait'; this.timer = 0.5; FX.shake(3, 0.2); Sound.play('thud'); } }
    else if (this.state === 'wait') { if ((this.timer -= dt) <= 0) { this.state = 'back'; Sound.play('railBack'); } }
    else if (this.state === 'back') { k = Math.max(0, k - dt / 1.6); if (k <= 0) { this.state = 'pause'; this.timer = 0.4; } }
    else if (this.state === 'pause') { if ((this.timer -= dt) <= 0) this.state = 'idle'; }
    this.k = k;
    const e = this.state === 'go' ? k * k * k : k; // accelerate hard on the way out, ease back
    const nx = this.x0 + (this.tx - this.x0) * e, ny = this.y0 + (this.ty - this.y0) * e;
    this.move(nx - (this.x + this.rx), ny - (this.y + this.ry), p, dt);
  }
  reset() { super.reset(); this.state = 'idle'; this.k = 0; }
  drawRail(b) {
    const ax = this.x0 + this.w / 2, ay = this.y0 + this.h / 2, bx = this.tx + this.w / 2, by = this.ty + this.h / 2;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 3));
    for (let i = 0; i <= n; i++) { b.fillStyle = i % 2 ? '#3b3358' : '#6c6190'; b.fillRect(Math.round(ax + (bx - ax) * i / n), Math.round(ay + (by - ay) * i / n), 1, 1); }
    for (const [x, y] of [[ax, ay], [bx, by]]) { b.fillStyle = '#6c6190'; b.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); }
  }
  draw(b, t) {
    this.drawBlock(b, this.x, this.y, '#3c4a6e', '#6d82b8', '#141a2e');
    const moving = this.state === 'go' || this.state === 'back';
    const cx = this.x + Math.floor(this.w / 2), cy = this.y + Math.floor(this.h / 2);
    b.fillStyle = '#141a2e'; b.fillRect(cx - 3, cy - 3, 6, 6);
    b.fillStyle = moving ? '#ff5a5a' : (this.state === 'idle' ? '#5aff9a' : '#ffd166'); b.fillRect(cx - 1, cy - 1, 2, 2);
    const spin = Math.floor((t * (moving ? 20 : 2)) % 4);
    b.fillStyle = '#a7b7e6'; [[0, -3], [3, 0], [0, 3], [-3, 0]].forEach(([ox, oy], i) => { if ((i + spin) % 2 === 0) b.fillRect(cx + ox - (ox > 0 ? 1 : 0), cy + oy - (oy > 0 ? 1 : 0), 1, 1); });
    b.fillStyle = '#f4f2ff'; b.fillRect(this.x, this.y, this.w, 1);
  }
}

// Breaks when you dash into it.
class DashBlock extends SolidEnt {
  constructor(x, y, w, h) { super(x, y, w, h); this.kind = 'dashblock'; }
  smash() {
    this.solid = false; this.broken = true; FX.shake(3, 0.15); Sound.play('smash');
    for (let i = 0; i < this.w * this.h / 10; i++) FX.add({ x: this.x + Math.random() * this.w, y: this.y + Math.random() * this.h,
      vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 120, g: 400, life: 0.7, color: ['#9a8bb8', '#5d527a', '#d2c8ee'][i % 3], size: 2, drag: 0.97 });
  }
  update() {}
  reset() { super.reset(); this.broken = false; }
  draw(b) {
    if (this.broken) return;
    this.drawBlock(b, this.x, this.y, '#5d527a', '#9a8bb8', '#1e1830');
    b.fillStyle = '#1e1830';
    for (let y = this.y + 4; y < this.y + this.h - 1; y += 4) for (let x = this.x + ((y / 4) % 2 ? 2 : 4); x < this.x + this.w - 1; x += 6) b.fillRect(x, y, 3, 1);
    b.fillStyle = '#f4f2ff'; b.fillRect(this.x, this.y, this.w, 1);
  }
}

// Solid, except while dashing: dash in and you glide straight through, dash refilled on exit.
class VoidBlock extends SolidEnt {
  constructor(x, y, w, h) { super(x, y, w, h); this.kind = 'void'; this.motes = Array.from({ length: Math.ceil(w * h / 40) }, () => ({ x: Math.random() * w, y: Math.random() * h, c: Math.floor(Math.random() * 3), p: Math.random() * 6 })); }
  update() {}
  draw(b, t) {
    b.fillStyle = '#0b0618'; b.fillRect(this.x, this.y, this.w, this.h);
    for (const m of this.motes) {
      const x = this.x + ((m.x + t * (4 + m.c * 3)) % this.w), y = this.y + m.y;
      b.fillStyle = ['#7d5cff', '#c7a6ff', '#ff9ef0'][m.c]; b.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + m.p);
      b.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    }
    b.globalAlpha = 1; b.fillStyle = '#e6d6ff';
    for (let i = 0; i < this.w; i++) { const o = Math.round(Math.sin(t * 4 + i * 0.6) * 0.6); b.fillRect(this.x + i, this.y + o, 1, 1); b.fillRect(this.x + i, this.y + this.h - 1 - o, 1, 1); }
    for (let j = 0; j < this.h; j++) { const o = Math.round(Math.sin(t * 4 + j * 0.6) * 0.6); b.fillRect(this.x + o, this.y + j, 1, 1); b.fillRect(this.x + this.w - 1 - o, this.y + j, 1, 1); }
  }
}

// Bubble: catches you, then launches a free dash in the direction you hold.
class Booster {
  constructor(x, y) { this.kind = 'booster'; this.x = x; this.y = y; this.active = true; this.timer = 0; this.t = Math.random() * 6; }
  update(dt, world, p) {
    this.t += dt;
    if (!this.active && (this.timer -= dt) <= 0) { this.active = true; FX.burst(this.x, this.y, 8, ['#b6ffcf'], 30); }
    if (this.active && p && p.state !== 'boost' && p.state !== 'dead' && p.spawnTimer <= 0 && Math.hypot(p.cx - this.x, p.cy - this.y) < 9) p.enterBoost(this);
  }
  pop() { this.active = false; this.timer = 1; FX.burst(this.x, this.y, 14, ['#b6ffcf', '#5fe39a', '#fff'], 90); Sound.play('boostOut'); }
  reset() { this.active = true; this.timer = 0; }
  draw(b, t) {
    const r = 7 + Math.sin(this.t * 4) * 0.6;
    b.globalAlpha = this.active ? 1 : 0.25;
    b.fillStyle = 'rgba(95,227,154,0.35)'; b.beginPath(); b.arc(this.x, this.y, r, 0, 7); b.fill();
    b.strokeStyle = '#b6ffcf'; b.lineWidth = 1; b.beginPath(); b.arc(this.x, this.y, r, 0, 7); b.stroke();
    b.fillStyle = '#fff'; b.fillRect(Math.round(this.x - 3), Math.round(this.y - 4), 2, 1); b.fillRect(Math.round(this.x - 4), Math.round(this.y - 3), 1, 2);
    b.globalAlpha = 1;
  }
}

// Spinning thorn: touching it is deadly.
class Thorn {
  constructor(x, y) { this.kind = 'thorn'; this.x = x; this.y = y; this.t = Math.random() * 6; }
  update(dt, world, p) {
    this.t += dt;
    if (p && p.state !== 'dead' && p.spawnTimer <= 0) {
      const nx = Math.max(p.x, Math.min(this.x, p.x + p.w)), ny = Math.max(p.y, Math.min(this.y, p.y + p.h));
      if (Math.hypot(this.x - nx, this.y - ny) < 5) p.die(Math.sign(p.cx - this.x), Math.sign(p.cy - this.y) || -1);
    }
  }
  reset() {}
  draw(b) {
    const a = this.t * 2;
    b.fillStyle = '#5a2a4a';
    for (let i = 0; i < 6; i++) { const ang = a + i * Math.PI / 3; b.fillRect(Math.round(this.x + Math.cos(ang) * 6) - 1, Math.round(this.y + Math.sin(ang) * 6) - 1, 2, 2); }
    b.fillStyle = '#c94f7c'; b.beginPath(); b.arc(this.x, this.y, 4.5, 0, 7); b.fill();
    b.fillStyle = '#ff9ec0'; b.fillRect(Math.round(this.x) - 2, Math.round(this.y) - 2, 2, 2);
    b.fillStyle = '#ffe0ec';
    for (let i = 0; i < 6; i++) { const ang = a + i * Math.PI / 3 + 0.5; b.fillRect(Math.round(this.x + Math.cos(ang) * 5), Math.round(this.y + Math.sin(ang) * 5), 1, 1); }
  }
}

// Pink crystal: gives you two dashes until you use them.
class TwinCrystal {
  constructor(x, y) { this.kind = 'twin'; this.x = x; this.y = y; this.active = true; this.timer = 0; this.t = Math.random() * 6; }
  update(dt, world, p) {
    this.t += dt;
    if (!this.active && (this.timer -= dt) <= 0) { this.active = true; FX.burst(this.x + 4, this.y + 4, 8, ['#ffc4ec', '#fff'], 30); }
    if (this.active && p && p.state !== 'dead' && rectHit(p, { x: this.x - 1, y: this.y - 1, w: 10, h: 10 }) && p.refillDash(2)) {
      this.active = false; this.timer = 2.5; FX.freeze(0.05);
      FX.burst(this.x + 4, this.y + 4, 18, ['#ffc4ec', '#ff7ad9', '#fff'], 90); Sound.play('refill2');
    }
  }
  reset() { this.active = true; this.timer = 0; }
  draw(b) {
    const cx = this.x + 4, cy = this.y + 4 + Math.round(Math.sin(this.t * 3) * 1.5);
    if (!this.active) { b.fillStyle = 'rgba(255,196,236,0.3)'; b.fillRect(cx - 3, cy, 1, 1); b.fillRect(cx + 3, cy, 1, 1); b.fillRect(cx, cy - 4, 1, 1); return; }
    for (const ox of [-2, 2]) for (let j = -4; j <= 4; j++) { const w = Math.floor((4 - Math.abs(j)) * 0.6); b.fillStyle = j < 0 ? '#ffc4ec' : '#e04fae'; b.fillRect(cx + ox - w, cy + j, w * 2 + 1, 1); }
    b.fillStyle = '#fff'; b.fillRect(cx - 3, cy - 2, 1, 2);
  }
}

// Optional collectible: a glowing moth. It follows you and is kept once you land safely. Dying sends it home.
class Lumen {
  constructor(x, y, key) { this.kind = 'lumen'; this.x0 = x; this.y0 = y; this.x = x; this.y = y; this.key = key; this.state = 'home'; this.t = Math.random() * 6; this.ground = 0; this.had = Bank.hasLumen(key); }
  update(dt, world, p) {
    this.t += dt;
    if (this.state === 'home' && p && p.state !== 'dead' && Math.hypot(p.cx - this.x, p.cy - this.y) < 9) { this.state = 'follow'; Sound.play('lumenTouch'); FX.burst(this.x, this.y, 8, ['#fff3b0'], 40); }
    if (this.state === 'follow' && p) {
      const tx = p.cx - p.facing * 10, ty = p.y - 6 + Math.sin(this.t * 3) * 2;
      this.x += (tx - this.x) * Math.min(1, dt * 6); this.y += (ty - this.y) * Math.min(1, dt * 6);
      if (p.state === 'dead') { this.state = 'return'; }
      else if (p.onGround && p.state === 'normal') { if ((this.ground += dt) > 0.15) this.collect(); } else this.ground = 0;
    }
    if (this.state === 'return') { this.x += (this.x0 - this.x) * Math.min(1, dt * 4); this.y += (this.y0 - this.y) * Math.min(1, dt * 4); if (Math.hypot(this.x - this.x0, this.y - this.y0) < 1) this.state = 'home'; }
    if (this.state === 'home') { this.x = this.x0 + Math.cos(this.t) * 2; this.y = this.y0 + Math.sin(this.t * 2) * 2; }
  }
  collect() {
    this.state = 'got'; Bank.addLumen(this.key); Game.onLumen && Game.onLumen(this, this.had);
    FX.burst(this.x, this.y, 24, ['#fff3b0', '#ffd166', '#fff'], 100); Sound.play('lumen');
  }
  reset() { if (this.state !== 'got') { this.state = 'home'; this.x = this.x0; this.y = this.y0; this.ground = 0; } }
  draw(b) {
    if (this.state === 'got') return;
    const flap = Math.sin(this.t * 18) > 0, x = Math.round(this.x), y = Math.round(this.y);
    b.globalAlpha = this.had ? 0.45 : 1;
    b.fillStyle = '#fff3b0'; b.fillRect(x - (flap ? 4 : 3), y - 2, flap ? 3 : 2, 3); b.fillRect(x + 2, y - 2, flap ? 3 : 2, 3);
    b.fillStyle = '#ffd166'; b.fillRect(x - 1, y - 2, 2, 4);
    b.fillStyle = '#fff'; b.fillRect(x - 1, y - 3, 1, 1);
    b.globalAlpha = 1;
  }
}
