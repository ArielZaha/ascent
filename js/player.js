'use strict';
// The climber. Fixed 60 Hz step, integer-pixel collision with sub-pixel remainders.
// Moves: run, variable jump, coyote time, jump buffer, half gravity at apex, fast fall,
// wall slide, wall jump, climb (stamina), climb jump, climb hop, crouch,
// 8-way dash, super jump, hyper / wavedash, wall bounce, corner correction,
// lift boost from moving blocks, bubble boost, phase-block travel.

const PHYS = {
  MAX_RUN: 90, RUN_ACCEL: 1000, RUN_REDUCE: 400, AIR_MULT: 0.65,
  GRAVITY: 900, HALF_GRAV: 40, MAX_FALL: 160, FAST_FALL: 240, FAST_FALL_ACCEL: 300,
  JUMP: 105, JUMP_HBOOST: 40, VARJUMP: 0.2,
  WALLJUMP_H: 130, WALLJUMP_FORCE: 0.16, WALL_SLIDE_START: 20, WALL_SLIDE_TIME: 1.2, WALL_CHECK: 3,
  SUPER_WJ_SPEED: 160, SUPER_WJ_H: 170, SUPER_WJ_VAR: 0.25,
  CLIMB_UP: 45, CLIMB_DOWN: 80, CLIMB_ACCEL: 900, STAMINA: 110, CLIMB_UP_COST: 100 / 2.2, CLIMB_STILL_COST: 10, CLIMB_JUMP_COST: 27.5, TIRED: 20,
  DASH: 240, END_DASH: 160, END_DASH_UP: 0.75, DASH_TIME: 0.15, DASH_COOLDOWN: 0.2, DASH_REFILL_CD: 0.1, DODGE_SLIDE: 1.2,
  SUPER_H: 260, HYPER_X: 1.25, HYPER_Y: 0.5, DUCK_FRICTION: 500,
  COYOTE: 0.1, BUFFER: 0.1, DASH_BUFFER: 0.08, SPRING: 185, CORNER: 4,
  LIFT_X: 250, LIFT_Y: -130, BOOST_TIME: 0.25, VOID_SPEED: 240,
};
const H_STAND = 11, H_DUCK = 6;
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);

class Player {
  constructor(world, x, y) {
    this.w = 8; this.h = H_STAND; this.world = world;
    this.x = x; this.y = y; this.rx = 0; this.ry = 0;
    this.vx = 0; this.vy = 0; this.facing = 1; this.inputX = 0; this.inputY = 0;
    this.state = 'normal'; this.ducking = false;
    this.onGround = true; this.coyote = 0; this.jumpBuf = 0; this.dashBuf = 0;
    this.varJumpTimer = 0; this.varJumpSpeed = 0; this.autoJump = false; this.maxFall = PHYS.MAX_FALL;
    this.forceX = 0; this.forceTimer = 0; this.wallSlide = PHYS.WALL_SLIDE_TIME;
    this.dashes = 1; this.dashTimer = 0; this.dashCooldown = 0; this.dashRefillCd = 0; this.dashDir = { x: 1, y: 0 };
    this.stamina = PHYS.STAMINA; this.grabToggle = false;
    this.lift = { x: 0, y: 0 }; this.liftTimer = 0;
    this.boost = null; this.boostTimer = 0;
    this.sx = 1; this.sy = 1; this.flash = 0; this.afterTimer = 0; this.runTimer = 0; this.t = 0;
    this.deadTimer = 0; this.deathDir = { x: 0, y: -1 };
    this.hair = Array.from({ length: 9 }, () => ({ x: x + 4, y: y + 3 }));
    this.spawnTimer = 0.35;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get phasing() { return this.state === 'dash' || this.state === 'void'; }
  collideAt(x, y, h = this.h) { return this.world.collide(x, y, this.w, h, this.phasing); }
  wallAt(dir, dist = 1) { return this.collideAt(this.x + dir * dist, this.y); }
  groundAt() { return this.collideAt(this.x, this.y + 1) || this.world.jumpthruAt(this.x, this.y + this.h, this.w); }

  // ---------- movement with collision ----------
  blocked(nx, ny) {
    if (!this.collideAt(nx, ny)) return false;
    if (this.state === 'dash' && this.world.breakAt(nx, ny, this.w, this.h, this)) return this.collideAt(nx, ny);
    return true;
  }
  moveX(amount) {
    this.rx += amount; let m = Math.round(this.rx);
    if (!m) return; this.rx -= m;
    const s = Math.sign(m);
    while (m) {
      if (!this.blocked(this.x + s, this.y)) { this.x += s; m -= s; continue; }
      if (this.state === 'void') return this.die(-s, 0);
      if (this.state === 'dash') { // slide around small corners
        let fixed = false;
        const order = this.dashDir.y > 0 ? [1, -1] : [-1, 1];
        for (let i = 1; i <= PHYS.CORNER && !fixed; i++)
          for (const d of order) if (!this.collideAt(this.x + s, this.y + i * d)) { this.y += i * d; this.x += s; m -= s; fixed = true; break; }
        if (fixed) continue;
      }
      this.vx = 0; this.rx = 0; break;
    }
  }
  moveY(amount) {
    this.ry += amount; let m = Math.round(this.ry);
    if (!m) return; this.ry -= m;
    const s = Math.sign(m);
    while (m) {
      const thru = s > 0 && this.state !== 'void' && this.world.jumpthruAt(this.x, this.y + this.h, this.w);
      if (!thru && !this.blocked(this.x, this.y + s)) { this.y += s; m -= s; continue; }
      if (this.state === 'void') return this.die(0, -s);
      if (s < 0 && this.state !== 'climb') { // bumped a ceiling: nudge sideways around corners
        const pref = Math.sign(this.vx) || this.inputX || 1;
        let fixed = false;
        for (let i = 1; i <= PHYS.CORNER && !fixed; i++)
          for (const d of [pref, -pref]) if (!this.collideAt(this.x + i * d, this.y - 1)) { this.x += i * d; this.y -= 1; m += 1; fixed = true; break; }
        if (fixed) continue;
        this.varJumpTimer = 0;
      }
      if (s > 0 && this.vy > 60) this.land(this.vy);
      this.vy = 0; this.ry = 0; break;
    }
  }
  setDuck(on) {
    if (on === this.ducking) return true;
    if (on) { this.y += H_STAND - H_DUCK; this.h = H_DUCK; this.ducking = true; return true; }
    if (this.world.collide(this.x, this.y - (H_STAND - H_DUCK), this.w, H_STAND, this.phasing)) return false;
    this.y -= H_STAND - H_DUCK; this.h = H_STAND; this.ducking = false; return true;
  }

  land(speed) {
    this.sx = 1 + Math.min(0.5, speed / 400); this.sy = 1 - Math.min(0.4, speed / 500);
    FX.dust(this.cx, this.y + this.h, 5 + (speed > 150 ? 4 : 0));
    Sound.play('land');
  }

  // ---------- actions ----------
  applyLift() {
    if (this.liftTimer <= 0) return;
    this.vx += Math.max(-PHYS.LIFT_X, Math.min(PHYS.LIFT_X, this.lift.x));
    this.vy += Math.max(PHYS.LIFT_Y, Math.min(0, this.lift.y));
    this.liftTimer = 0;
  }
  jump(fromGround = true) {
    this.jumpBuf = 0; this.coyote = 0; this.autoJump = false;
    this.varJumpTimer = PHYS.VARJUMP;
    this.vx += PHYS.JUMP_HBOOST * this.inputX;
    this.vy = -PHYS.JUMP;
    this.applyLift(); this.varJumpSpeed = this.vy;
    this.sx = 0.65; this.sy = 1.4;
    if (fromGround) FX.dust(this.cx, this.y + this.h, 6);
    Sound.play('jump');
  }
  superJump() { // dash along the ground, then jump: long, fast leap. Crouched: a low, very fast "hyper" leap.
    const duck = this.ducking;
    this.jump();
    this.vx = PHYS.SUPER_H * this.facing;
    if (duck) { this.vx *= PHYS.HYPER_X; this.vy *= PHYS.HYPER_Y; this.varJumpSpeed = this.vy; this.setDuck(false); }
    this.sx = 1.4; this.sy = 0.7; this.state = 'normal';
    FX.shake(2, 0.1); FX.dust(this.cx, this.y + this.h, 8); Sound.play('super');
  }
  wallJump(dir) { // dir = direction to jump towards (away from the wall)
    this.jumpBuf = 0; this.autoJump = false; this.varJumpTimer = PHYS.VARJUMP;
    if (this.inputX !== 0) { this.forceX = dir; this.forceTimer = PHYS.WALLJUMP_FORCE; }
    this.vx = PHYS.WALLJUMP_H * dir; this.vy = -PHYS.JUMP;
    this.applyLift(); this.varJumpSpeed = this.vy;
    this.facing = dir; this.sx = 0.7; this.sy = 1.3; this.state = 'normal'; this.setDuck(false);
    FX.wallDust(dir > 0 ? this.x : this.x + this.w, this.cy, dir);
    Sound.play('walljump');
  }
  superWallJump(dir) { // up-dash next to a wall, then jump: a huge wall bounce
    this.jumpBuf = 0; this.autoJump = false; this.varJumpTimer = PHYS.SUPER_WJ_VAR;
    this.vx = PHYS.SUPER_WJ_H * dir; this.vy = -PHYS.SUPER_WJ_SPEED;
    this.applyLift(); this.varJumpSpeed = this.vy;
    this.facing = dir; this.sx = 0.6; this.sy = 1.5; this.state = 'normal';
    FX.wallDust(dir > 0 ? this.x : this.x + this.w, this.cy, dir, 8); FX.shake(2, 0.1);
    Sound.play('super');
  }
  climbJump() {
    if (!this.onGround && !Settings.infStamina) this.stamina -= PHYS.CLIMB_JUMP_COST;
    this.state = 'normal'; this.jump(false);
    FX.wallDust(this.facing > 0 ? this.x + this.w : this.x, this.cy, -this.facing);
  }
  startDash(free = false) {
    this.dashBuf = 0; if (!free && !Settings.infDash) this.dashes--;
    this.dashCooldown = PHYS.DASH_COOLDOWN; this.dashRefillCd = PHYS.DASH_REFILL_CD;
    let dx = this.inputX, dy = this.inputY;
    if (this.forceTimer > 0) dx = Input.held.right ? 1 : Input.held.left ? -1 : 0;
    if (!dx && !dy) dx = this.facing;
    const len = Math.hypot(dx, dy); dx /= len; dy /= len;
    this.dashDir = { x: dx, y: dy };
    const bx = this.vx;
    this.vx = dx * PHYS.DASH; this.vy = dy * PHYS.DASH;
    if (Math.sign(bx) === Math.sign(this.vx) && Math.abs(bx) > Math.abs(this.vx)) this.vx = bx;
    if (dx) this.facing = Math.sign(dx);
    this.state = 'dash'; this.dashTimer = PHYS.DASH_TIME; this.afterTimer = 0; this.forceTimer = 0;
    this.varJumpTimer = 0; this.autoJump = false;
    this.sx = dx ? 1.4 : 0.7; this.sy = dx ? 0.7 : 1.4;
    FX.freeze(0.05); FX.shake(2.5, 0.12); FX.dashBurst(this.cx, this.cy, dx, dy);
    Sound.play('dash');
  }
  refillDash(n = 1) {
    if (this.dashes >= n && this.stamina >= PHYS.STAMINA) return false;
    this.dashes = Math.max(this.dashes, n); this.stamina = PHYS.STAMINA; this.flash = 0.15;
    return true;
  }
  spring(sp) {
    this.state = 'normal'; this.setDuck(false);
    if (sp.dir === 'up') {
      this.y = Math.min(this.y, sp.y + 4 - this.h); this.ry = 0;
      this.vy = -PHYS.SPRING; this.varJumpSpeed = this.vy; this.varJumpTimer = PHYS.VARJUMP; this.autoJump = true;
      this.vx *= 0.5; this.sx = 0.6; this.sy = 1.5;
    } else { // side springs push you sideways and a little up
      const d = sp.dir === 'right' ? 1 : -1;
      this.vx = 240 * d; this.vy = -140; this.varJumpSpeed = this.vy; this.varJumpTimer = PHYS.VARJUMP; this.autoJump = true;
      this.facing = d; this.forceX = d; this.forceTimer = 0.3; this.sx = 1.4; this.sy = 0.7;
    }
    this.dashes = Math.max(this.dashes, 1); this.stamina = PHYS.STAMINA; this.jumpBuf = 0; sp.anim = 1;
    FX.burst(sp.x + 4, sp.y + 6, 10, ['#ffe7a3', '#ffb648'], 60);
    Sound.play('spring');
  }
  enterBoost(b) {
    this.state = 'boost'; this.boost = b; this.boostTimer = PHYS.BOOST_TIME;
    this.vx = 0; this.vy = 0; this.setDuck(false);
    this.dashes = Math.max(this.dashes, 1); this.stamina = PHYS.STAMINA; this.flash = 0.1;
    Sound.play('boostIn');
  }
  enterVoid() {
    this.state = 'void'; this.vx = this.dashDir.x * PHYS.VOID_SPEED; this.vy = this.dashDir.y * PHYS.VOID_SPEED;
    if (!this.vx && !this.vy) this.vx = this.facing * PHYS.VOID_SPEED;
    Sound.play('voidIn');
  }

  die(dirx = 0, diry = -1) {
    if (this.state === 'dead' || this.state === 'frozen') return;
    this.state = 'dead'; this.deadTimer = 0;
    const len = Math.hypot(dirx, diry) || 1; this.deathDir = { x: dirx / len, y: diry / len };
    FX.freeze(0.08); FX.shake(5, 0.3); Sound.play('death');
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate(60); } catch (e) {}
  }

  // ---------- per-frame update ----------
  update(dt) {
    this.t += dt;
    this.updateHair(dt);
    this.sx = approach(this.sx, 1, 2.5 * dt); this.sy = approach(this.sy, 1, 2.5 * dt);
    if (this.flash > 0) this.flash -= dt;
    if (this.state === 'dead') { this.deadTimer += dt; return; }
    if (this.state === 'frozen') { // room cleared: drift to a stop and float a little
      this.vx = approach(this.vx, 0, 600 * dt); this.vy = approach(this.vy, -10, 600 * dt);
      this.moveX(this.vx * dt); this.moveY(this.vy * dt); this.onGround = this.groundAt(); return;
    }
    if (this.spawnTimer > 0) { this.spawnTimer -= dt; return; }

    const I = Input.held;
    this.inputX = (I.right ? 1 : 0) - (I.left ? 1 : 0);
    this.inputY = (I.down ? 1 : 0) - (I.up ? 1 : 0);
    if (Settings.grabMode === 'toggle') { if (Input.pressed.grab) this.grabToggle = !this.grabToggle; this.grab = this.grabToggle; }
    else this.grab = I.grab;
    if (Input.pressed.jump) this.jumpBuf = PHYS.BUFFER;
    if (Input.pressed.dash) this.dashBuf = PHYS.DASH_BUFFER;
    this.jumpBuf -= dt; this.dashBuf -= dt; this.dashCooldown -= dt; this.dashRefillCd -= dt; this.liftTimer -= dt;
    if (this.forceTimer > 0) { this.forceTimer -= dt; this.inputX = this.forceX; }
    if (Settings.infStamina) this.stamina = PHYS.STAMINA;

    this.onGround = this.vy >= 0 && this.state !== 'void' && this.groundAt();
    if (this.onGround) {
      this.coyote = PHYS.COYOTE; this.wallSlide = PHYS.WALL_SLIDE_TIME;
      if (this.dashRefillCd <= 0 && this.state !== 'dash') this.dashes = Math.max(this.dashes, 1);
      this.stamina = PHYS.STAMINA; this.autoJump = false;
      this.world.touchBelow(this);
    } else this.coyote -= dt;

    if (this.state === 'dash') this.updateDash(dt);
    else if (this.state === 'climb') this.updateClimb(dt);
    else if (this.state === 'boost') return this.updateBoost(dt);
    else if (this.state === 'void') this.updateVoid(dt);
    else this.updateNormal(dt);
    if (this.state === 'dead') return;

    this.moveX(this.vx * dt);
    if (this.state === 'dead') return;
    this.moveY(this.vy * dt);
    if (this.state === 'dead') return;
    this.world.applyWind(this, dt);

    if (this.onGround && Math.abs(this.vx) > 20 && this.state === 'normal' && !this.ducking) {
      this.runTimer += dt;
      if (this.runTimer > 0.18) { this.runTimer = 0; Sound.play('step'); if (Math.random() < 0.5) FX.dust(this.cx, this.y + this.h, 1); }
    }
    this.world.interact(this);
  }

  gripAt(dir, d) { return this.world.grabAt(this.x + dir * d, this.y, this.w, this.h); }
  canGrab(dir) { return this.gripAt(dir, 1) || this.gripAt(dir, 2); }

  updateNormal(dt) {
    const I = Input.held;
    // crouch
    if (this.onGround && this.inputY > 0) this.setDuck(true);
    else if (this.ducking && this.inputY <= 0) this.setDuck(false);
    // start climbing
    if (this.grab && this.stamina > 0 && !this.ducking) {
      if (this.inputX) this.facing = this.inputX;
      const dir = this.canGrab(this.facing) ? this.facing : (this.canGrab(-this.facing) ? -this.facing : 0);
      if (dir && (this.vy >= -30 || !this.onGround) && !this.world.spikeAbove(this, dir, 0)) {
        this.facing = dir; this.state = 'climb';
        let guard = 3; while (!this.gripAt(dir, 1) && guard--) this.x += dir; // snap against the wall
        this.vx = 0; this.vy *= 0.2; this.varJumpTimer = 0; this.autoJump = false;
        Sound.play('grab');
        return this.updateClimb(dt);
      }
    }
    // horizontal
    if (this.ducking && this.onGround) this.vx = approach(this.vx, 0, PHYS.DUCK_FRICTION * dt);
    else {
      const mult = this.onGround ? 1 : PHYS.AIR_MULT;
      const target = PHYS.MAX_RUN * this.inputX;
      if (Math.abs(this.vx) > PHYS.MAX_RUN && Math.sign(this.vx) === this.inputX)
        this.vx = approach(this.vx, target, PHYS.RUN_REDUCE * mult * dt);
      else this.vx = approach(this.vx, target, PHYS.RUN_ACCEL * mult * dt);
      if (this.inputX && this.forceTimer <= 0) this.facing = this.inputX;
    }
    // vertical
    const fast = this.inputY > 0 && this.vy >= PHYS.MAX_FALL;
    this.maxFall = approach(this.maxFall, fast ? PHYS.FAST_FALL : PHYS.MAX_FALL, PHYS.FAST_FALL_ACCEL * dt);
    let maxFall = this.maxFall;
    if (this.inputX && this.vy > 0 && !this.onGround && this.wallAt(this.inputX) && this.gripAt(this.inputX, 1) && this.inputY <= 0) {
      this.wallSlide = Math.max(0, this.wallSlide - dt);
      maxFall = PHYS.WALL_SLIDE_START + (PHYS.MAX_FALL - PHYS.WALL_SLIDE_START) * (1 - this.wallSlide / PHYS.WALL_SLIDE_TIME);
      if (Math.random() < 0.3) FX.wallDust(this.inputX > 0 ? this.x + this.w : this.x, this.y + this.h - 2, -this.inputX, 1);
      this.facing = this.inputX;
    }
    if (!this.onGround) {
      const half = Math.abs(this.vy) < PHYS.HALF_GRAV && (I.jump || this.autoJump);
      this.vy = approach(this.vy, maxFall, PHYS.GRAVITY * (half ? 0.5 : 1) * dt);
    }
    if (this.varJumpTimer > 0) {
      this.varJumpTimer -= dt;
      if (I.jump || this.autoJump) this.vy = Math.min(this.vy, this.varJumpSpeed);
      else this.varJumpTimer = 0;
    }
    // jump / wall jump
    if (this.jumpBuf > 0) {
      if (this.coyote > 0) { this.setDuck(false); this.jump(); }
      else if (this.wallAt(1, PHYS.WALL_CHECK)) this.wallJump(-1);
      else if (this.wallAt(-1, PHYS.WALL_CHECK)) this.wallJump(1);
    }
    if (this.dashBuf > 0 && this.dashes > 0 && this.dashCooldown <= 0) this.startDash();
  }

  updateClimb(dt) {
    if (this.dashBuf > 0 && this.dashes > 0 && this.dashCooldown <= 0) return this.startDash();
    if (this.jumpBuf > 0) {
      if (this.inputX === -this.facing) this.wallJump(-this.facing); else this.climbJump();
      return;
    }
    if (!this.grab || this.stamina <= 0) { this.state = 'normal'; return; }
    if (!this.gripAt(this.facing, 1)) {
      if (this.vy < 0) { // climbed past the top edge: hop up onto the ledge
        this.state = 'normal'; this.vy = -120; this.vx = this.facing * 60;
        this.forceX = this.facing; this.forceTimer = 0.12; FX.dust(this.cx, this.y + this.h, 3);
      } else this.state = 'normal';
      return;
    }
    this.world.touchSide(this, this.facing);
    let target = 0;
    if (this.inputY < 0) target = -PHYS.CLIMB_UP;
    else if (this.inputY > 0) target = this.onGround ? 0 : PHYS.CLIMB_DOWN;
    if (target < 0 && this.world.spikeAbove(this, this.facing)) target = 0;
    this.vy = approach(this.vy, target, PHYS.CLIMB_ACCEL * dt);
    this.vx = 0;
    if (!Settings.infStamina) {
      if (target < 0) this.stamina -= PHYS.CLIMB_UP_COST * dt;
      else if (target === 0) this.stamina -= PHYS.CLIMB_STILL_COST * dt;
    }
    if (this.stamina < PHYS.TIRED && Math.random() < 0.1) Sound.play('tired');
    if (target < 0 && Math.random() < 0.15) FX.wallDust(this.facing > 0 ? this.x + this.w : this.x, this.y + 2, -this.facing, 1);
  }

  updateDash(dt) {
    this.dashTimer -= dt; this.afterTimer -= dt;
    if (this.afterTimer <= 0) { this.afterTimer = 0.03; FX.afterimage(this); }
    if (Math.random() < 0.7) FX.trail(this.cx, this.cy);
    // a down-diagonal dash that hits the ground turns into a crouched slide (wavedash)
    if (this.onGround && this.dashDir.y > 0 && this.dashDir.x !== 0) {
      this.dashDir = { x: Math.sign(this.dashDir.x), y: 0 }; this.vy = 0; this.vx *= PHYS.DODGE_SLIDE;
      this.setDuck(true);
    }
    // jumping out of a dash
    if (this.jumpBuf > 0) {
      if (this.coyote > 0 && this.dashDir.y >= 0 && this.dashDir.x !== 0) return this.superJump();
      if (this.dashDir.y < 0 && this.dashDir.x === 0) {
        if (this.wallAt(1, 5)) return this.superWallJump(-1);
        if (this.wallAt(-1, 5)) return this.superWallJump(1);
      } else if (this.wallAt(1, PHYS.WALL_CHECK)) return this.wallJump(-1);
      else if (this.wallAt(-1, PHYS.WALL_CHECK)) return this.wallJump(1);
    }
    if (this.dashTimer <= 0) {
      this.state = 'normal';
      if (this.dashDir.y <= 0) { this.vx = this.dashDir.x * PHYS.END_DASH; this.vy = this.dashDir.y * PHYS.END_DASH; }
      if (this.vy < 0) this.vy *= PHYS.END_DASH_UP;
    }
  }

  updateBoost(dt) {
    const b = this.boost, tx = b.x - this.w / 2, ty = b.y - this.h / 2;
    this.x = Math.round(this.x + (tx - this.x) * 0.3); this.y = Math.round(this.y + (ty - this.y) * 0.3);
    this.boostTimer -= dt;
    if (this.boostTimer <= 0 || (this.dashBuf > 0 && this.boostTimer < PHYS.BOOST_TIME - 0.05)) {
      this.x = Math.round(tx); this.y = Math.round(ty);
      if (this.collideAt(this.x, this.y)) { this.state = 'normal'; return; }
      b.pop();
      this.startDash(true);
    }
  }

  updateVoid(dt) {
    this.afterTimer -= dt;
    if (this.afterTimer <= 0) { this.afterTimer = 0.04; FX.afterimage(this, '#c7a6ff'); }
    if (!this.world.inVoid(this)) {
      this.state = 'normal'; this.dashes = Math.max(this.dashes, 1); this.flash = 0.1;
      if (this.vy < 0) this.vy = Math.max(this.vy, -PHYS.JUMP); this.coyote = 0.08;
      FX.burst(this.cx, this.cy, 10, ['#e6d6ff', '#a37bff'], 60); Sound.play('voidOut');
    }
  }

  updateHair(dt) {
    const s = this.hair, k = Math.min(1, dt * 60);
    const climbing = this.state === 'climb', crouch = this.ducking ? 0.62 : 1;
    // the ponytail grows from the back of the head
    s[0].x = this.cx - this.facing * (climbing ? 3.5 : 3.5);
    s[0].y = this.y + this.h - 12 * crouch * this.sy;
    for (let i = 1; i < s.length; i++) {
      const p = s[i], q = s[i - 1];
      const wave = Math.sin(this.t * 6 + i * 0.8) * 0.45;
      const tx = q.x - this.facing * 1.5 - this.vx * 0.005;
      const ty = q.y + 0.85 + wave - this.vy * 0.005;
      p.x += (tx - p.x) * 0.5 * k; p.y += (ty - p.y) * 0.5 * k;
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy), max = 2.1;
      if (d > max) { p.x = q.x + dx / d * max; p.y = q.y + dy / d * max; }
    }
  }
}
