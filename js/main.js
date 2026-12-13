'use strict';
// Game flow: title, chapters, rooms, questions, dialogue, deaths, room-clear and chapter-clear cards, menus, saving.

const Settings = (() => {
  const KEY = 'ascent.v2.settings';
  const s = { music: 0.6, sfx: 0.8, shake: true, flashes: true, speed: 1, infStamina: false, infDash: false, touch: 'auto', grabMode: 'hold', timer: false };
  try { Object.assign(s, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  s.save = () => { try { const { save, ...rest } = s; localStorage.setItem(KEY, JSON.stringify(rest)); } catch (e) {} };
  return s;
})();

const $ = id => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const STEP = 1 / 60;
const ALT_BASE = 1200, ROOM_METRES = 100;
const fmtTime = s => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };

// ---------- Oru's portrait (16x16 pixel art) ----------
const ORU = [
  '................', '....W......W....', '...WWW....WWW...', '...WWWWWWWWWW...', '..WWWWWWWWWWWW..',
  '..WWYYWWWWYYWW..', '..WYKYWWWWYKYW..', '..WWYYWOOWYYWW..', '..WWWWWOOWWWWW..', '..GWWWWWWWWWWG..',
  '..WGWWGWWGWWGW..', '..WWWWWWWWWWWW..', '...WGWWGWWGWW...', '...WWWWWWWWWW...', '....WWW..WWW....', '....OO....OO....'];
function drawOru(canvas, blink) {
  const c = canvas.getContext('2d'), pal = { W: '#f4f2ff', G: '#a9a3cc', Y: '#ffd166', K: '#1a1530', O: '#e08a2e' };
  c.clearRect(0, 0, 16, 16);
  ORU.forEach((row, y) => [...row].forEach((ch, x) => {
    let col = pal[ch]; if (!col) return;
    if (blink && (ch === 'Y' || ch === 'K') && (y === 5 || y === 6 || y === 7)) col = y === 6 ? '#1a1530' : '#f4f2ff';
    c.fillStyle = col; c.fillRect(x, y, 1, 1);
  }));
}

const Game = {
  state: 'title', time: 0, world: null, player: null, question: null, wipe: null,
  firstTry: true, roomCount: 0, clearTimer: 0, saveTimer: 0, menuStack: [], dialog: null,
  chapter: { deaths: 0, time: 0, lumens0: 0 }, pan: null,

  start() {
    Sound.startMusic();
    this.roomCount = Bank.st.rooms;
    this.hideAllPanels(); $('title').classList.add('hidden'); $('hud').classList.remove('hidden');
    Renderer.hud = true; Renderer.resize();
    this.state = 'play';
    this.resetChapterStats();
    this.loadRoom(true);
  },
  resetChapterStats() { this.chapter = { deaths: 0, time: 0, lumens0: Bank.lumenCount() }; },

  // Build everything for room number `count` (without showing it yet).
  prepare(count) {
    const idx = count % TOTAL_ROOMS, def = ROOMS[idx], ch = chapterOf(idx), chi = CHAPTERS.indexOf(ch);
    const question = Bank.nextQuestion();
    const world = new World(def, question);
    world.palIdx = chi === 0 ? Math.floor((idx - ch.first) / 4) : chi + 1;
    return { count, idx, def, ch, chi, question, world, lap: Math.floor(count / TOTAL_ROOMS), num: ROMAN[idx - ch.first] };
  },
  showQuestion(prep) {
    const card = $('def-card');
    card.classList.remove('solved');
    $('def-label').textContent = 'Find the word that means';
    $('def-text').textContent = prep.question.target.def;
    $('def-pos').textContent = posLabel(prep.question.target.pos);
    $('def-pips').innerHTML = '';
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  },
  // Show the room's name and hints, and let Oru greet the player at the start of a chapter.
  announce(prep) {
    const { def, ch, chi, lap, num, idx } = prep;
    $('room-name').textContent = `${ch.name} ${num} · ${def.name}` + (lap ? `  (lap ${lap + 1})` : '');
    $('hint').textContent = def.hint; $('hint').classList.toggle('hidden', prep.count >= TOTAL_ROOMS * 2);
    const ban = $('banner'); ban.innerHTML = `<small>${ch.name} · ${num}</small>${def.name}<span class="ban-alt">▲ ${Math.round(ALT_BASE + prep.count * ROOM_METRES).toLocaleString('en-US')} m</span>`;
    ban.classList.remove('show'); void ban.offsetWidth; ban.classList.add('show');
    const seenKey = `intro:${chi}:${lap}`;
    if (idx === ch.first && !(Bank.st.seen || {})[seenKey]) {
      Bank.st.seen = Bank.st.seen || {}; Bank.st.seen[seenKey] = true; Bank.save();
      this.openDialog(lap === 0 ? ch.intro : [`${ch.name} again. Let's see what stuck.`], () => {});
    }
  },
  loadRoom(first) {
    const prep = this.prepare(this.roomCount);
    this.question = prep.question; this.world = prep.world;
    this.player = new Player(this.world, this.world.spawn.x, this.world.spawn.y);
    this.firstTry = true; FX.reset(); this.pan = null;
    Renderer.setPalette(prep.world.palIdx);
    this.showQuestion(prep); this.updateHud();
    this.wipe = { k: 1, x: this.player.cx, y: this.player.cy, dir: -1, speed: 2.6 };
    if (!first) Sound.play('whoosh');
    this.announce(prep);
  },

  updateHud() {
    $('deaths').textContent = Bank.st.deaths;
    $('streak').textContent = Bank.st.streak;
    $('lumens').textContent = Bank.lumenCount();
    $('coins').textContent = Bank.st.coins;
    const m = Bank.mastered();
    $('mastery-text').textContent = `${m} / ${VOCAB.length}`;
    $('mastery-bar').style.width = (m / VOCAB.length * 100) + '%';
    $('timer').classList.toggle('hidden', !Settings.timer);
  },

  onLumen(l, hadBefore) {
    if (!hadBefore) { this.gain(20); this.toast('<b>Lumen found!</b> <span>+20 shards. It will light your way home.</span>', 'good', 2600); }
    this.updateHud();
  },

  // ---------- shards ----------
  gain(n) {
    if (n <= 0) return;
    Bank.addCoins(n); this.updateHud();
    const pop = $('coin-pop'); pop.textContent = '+' + n; pop.classList.remove('show'); void pop.offsetWidth; pop.classList.add('show');
    const chip = pop.parentElement; chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump');
    Sound.play('coin');
  },
  availableSkins() { return new Set(Skins.list.filter(s => !Skins.owned(s.id) && Skins.unlocked(s)).map(s => s.id)); },

  onGem(g) {
    if (this.state !== 'play' || this.player.state === 'dead' || this.world.solved) return;
    const target = this.question.target;
    g.alive = false;
    if (g.correct) {
      const boxBefore = Bank.rec(target.word).box, availBefore = this.availableSkins();
      Bank.answer(target.word, g.word, this.firstTry);
      Bank.st.rooms = Math.max(Bank.st.rooms, this.roomCount + 1); Bank.save();
      // shards: 10 for the room, +5 first try, +1 per streak step (up to 5), +15 for a newly mastered word
      const parts = [['room', 10]];
      if (this.firstTry) { parts.push(['first try', 5]); const sb = Math.min(5, Bank.st.streak); if (sb > 1) parts.push(['streak', sb]); }
      if (boxBefore < MASTER_BOX && Bank.rec(target.word).box >= MASTER_BOX) parts.push(['word mastered', 15]);
      const earned = parts.reduce((n, [, v]) => n + v, 0);
      this.gain(earned);
      const fresh = [...this.availableSkins()].filter(id => !availBefore.has(id)).map(id => Skins.byId(id).name);
      FX.burst(g.x, g.y, 40, ['#fff4c9', '#ffd166', '#ffb648', '#fff'], 140, { g: 60 });
      FX.freeze(0.1); FX.flash(0.2, '#fff2cc'); FX.shake(3, 0.2);
      Sound.play('correct');
      for (const e of this.world.ents) if (e.kind === 'lumen' && e.state === 'follow') e.collect();
      this.world.solve(); Sound.play('gate');
      // the question card turns into the answer, and the way out opens: no menu, just keep walking
      const r = Bank.rec(target.word), card = $('def-card');
      card.classList.add('solved');
      $('def-label').textContent = this.firstTry ? (Bank.st.streak > 1 ? `First try! Streak ${Bank.st.streak}` : 'First try!') : 'Got it. This word will come back soon';
      $('def-text').textContent = target.word;
      $('def-pos').textContent = posLabel(target.pos) + ' · ' + target.def;
      $('def-pips').innerHTML = Array.from({ length: MAX_BOX }, (_, i) => `<i class="${i < r.box ? 'on' : ''}"></i>`).join('');
      card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
      this.toast(`<b>+${earned} shards</b> <span>(${parts.map(([k, v]) => `${v} ${k}`).join(' · ')})</span><br>The way is open: climb out through the glowing gap at the top.` + (fresh.length ? `<br><b>New skin available: ${fresh.join(', ')}</b> <span>(Skin shop in the pause menu)</span>` : ''), 'good', fresh.length ? 5200 : 3800);
      this.updateHud();
    } else {
      Bank.answer(target.word, g.word, false);
      this.firstTry = false;
      FX.burst(g.x, g.y, 24, ['#ff8a8a', '#ffd166', '#fff'], 110, { g: 200 });
      Sound.play('shatter'); setTimeout(() => Sound.play('wrong'), 80);
      this.toast(`<b>${g.word}</b> <span>(${posLabel(g.entry.pos)})</span> means: ${g.entry.def}`);
      this.player.die(Math.sign(this.player.cx - g.x) || 1, -1);
      this.updateHud();
    }
  },

  toast(html, kind = '', ms = 5200) {
    const t = $('toast'); t.innerHTML = html; t.className = kind; void t.offsetWidth; t.classList.add('show');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  },

  respawn() {
    Bank.st.deaths++; this.chapter.deaths++; Bank.save();
    this.world.resetEntities(); FX.reset();
    this.player = new Player(this.world, this.world.spawn.x, this.world.spawn.y);
    this.wipe = { k: 1, x: this.player.cx, y: this.player.cy, dir: -1, speed: 3.2 };
    Sound.play('respawn'); this.updateHud();
  },

  reachExit() {
    const ch = chapterOf(this.roomCount % TOTAL_ROOMS);
    if (this.roomCount % TOTAL_ROOMS === ch.first + ch.count - 1) this.chapterComplete(ch);
    else this.beginPan();
  },
  // The climber has risen out of the gap in the ceiling: the camera follows them up into the next room,
  // which sits directly above, and they pop out of the shaft in its floor.
  beginPan() {
    const from = this.world, p = this.player;
    const prep = this.prepare(this.roomCount + 1);
    const ox = (from.gap - prep.def.spawn[0]) * TILE, oy = -VIEW_H;   // where the next room sits, in this room's coordinates
    p.setDuck(false); p.vx = 0; p.vy = 0; p.state = 'normal'; p.onGround = false;
    const sx = prep.world.spawn.x + ox;
    this.pan = {
      from, to: prep.world, prep, ox, oy, k: 0, t: 0, dur: 1.5, startX: p.x, startY: p.y,
      endX: Math.max(sx, Math.min(sx + 7, p.x)), endY: prep.world.spawn.y + oy, landed: false,
      fromBg: Renderer.cur, toBg: Renderer.getBg(prep.world.palIdx),
      parA: (p.cx - VIEW_W / 2) / VIEW_W, parB: (p.cx - VIEW_W / 2) / VIEW_W, parYA: 0, parYB: 0,
    };
    this.state = 'pan'; this.showQuestion(prep);
    Sound.play('whoosh');
  },
  tickPan(dt) {
    const pan = this.pan, p = this.player;
    pan.t += dt;
    const u = Math.max(0, Math.min(1, (pan.t - 0.15) / (pan.dur - 0.15)));
    pan.k = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;          // smooth camera move
    // the climber hops up out of the shaft and lands on the plank in the new room
    const s = Math.min(1, pan.t / 0.55), e = s * (2 - s);
    const nx = pan.startX + (pan.endX - pan.startX) * e, ny = pan.startY + (pan.endY - pan.startY) * e - 10 * Math.sin(Math.PI * s);
    p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.x = nx; p.y = ny; p.t += dt;
    p.onGround = s >= 1; if (s >= 1 && !pan.landed) { pan.landed = true; p.vx = 0; p.vy = 0; Sound.play('land'); FX.dust(p.cx, p.y + p.h, 6); }
    p.updateHair(dt);
    pan.to.update(dt, null); FX.update(dt);
    if (pan.t >= pan.dur) this.finishPan();
  },
  finishPan() {
    const pan = this.pan, old = this.player;
    this.roomCount++; this.question = pan.prep.question; this.world = pan.to;
    const np = new Player(this.world, this.world.spawn.x, this.world.spawn.y);
    np.x = old.x - pan.ox; np.y = this.world.spawn.y; np.spawnTimer = 0; np.facing = old.facing;
    np.hair = old.hair.map(h => ({ x: h.x - pan.ox, y: h.y - pan.oy }));
    this.player = np; this.pan = null; this.state = 'play'; this.firstTry = true;
    Renderer.setPalette(pan.to.palIdx); FX.reset();
    this.updateHud(); this.announce(pan.prep);
  },

  // ---------- altitude: every room is 100 m of mountain, and it keeps counting up across rooms ----------
  altitude() {
    const p = this.player; if (!p || !this.world) return ALT_BASE;
    const rise = Math.max(0, (VIEW_H - (p.y + p.h)) / VIEW_H);
    return ALT_BASE + this.roomCount * ROOM_METRES + rise * ROOM_METRES;
  },
  updateAltitude() {
    const alt = Math.round(this.altitude());
    if (alt !== this.altShown) {
      this.altShown = alt; $('alt-val').textContent = alt.toLocaleString('en-US');
      const lap = (alt - ALT_BASE) / (TOTAL_ROOMS * ROOM_METRES), f = lap - Math.floor(lap);
      $('gauge-dot').style.bottom = (f * 100) + '%'; $('gauge-fill').style.height = (f * 100) + '%';
      $('gauge-lap').textContent = lap >= 1 ? 'lap ' + (Math.floor(lap) + 1) : '';
      if (alt > (Bank.st.bestAlt || 0)) { Bank.st.bestAlt = alt; this.bestDirty = true; }
      Renderer.alt01 = Math.max(0, Math.min(1, f + (lap >= 1 ? 0.15 : 0)));
      Sound.setWind(0.15 + 0.85 * Renderer.alt01);
    }
  },

  chapterComplete(ch) {
    this.state = 'chapter';
    const rooms = ROOMS.slice(ch.first, ch.first + ch.count);
    const lumTotal = rooms.reduce((n, r) => n + r.rects.filter(x => x[0] === 'L').length, 0);
    const lumGot = rooms.reduce((n, r) => n + r.rects.filter(x => x[0] === 'L').filter((x, i) => Bank.hasLumen(r.name + '#' + i)).length, 0);
    $('cc-name').textContent = ch.name;
    this.gain(50);
    $('cc-stats').innerHTML = [['Shards earned', '+50'], ['Deaths', this.chapter.deaths], ['Time', fmtTime(this.chapter.time)], ['Lumens', `${lumGot} / ${lumTotal}`], ['Words mastered', `${Bank.mastered()} / ${VOCAB.length}`]]
      .map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
    $('chapter-clear').classList.remove('hidden');
    Sound.play('chapter');
    this.ccTimer = 0;
  },
  closeChapter() {
    $('chapter-clear').classList.add('hidden');
    const ch = chapterOf(this.roomCount % TOTAL_ROOMS);
    this.openDialog(ch.outro, () => { this.resetChapterStats(); this.beginPan(); });
  },

  // ---------- dialogue ----------
  openDialog(lines, done) {
    this.dialog = { lines, i: 0, chars: 0, done, prev: this.state, blink: 0 };
    this.state = 'dialog'; $('dialog').classList.remove('hidden');
    this.renderDialog();
  },
  renderDialog() {
    const d = this.dialog, line = d.lines[d.i];
    $('dlg-text').textContent = line.slice(0, Math.floor(d.chars));
    $('dlg-more').classList.toggle('hidden', d.chars < line.length);
  },
  tickDialog(dt) {
    const d = this.dialog, line = d.lines[d.i];
    if (d.chars < line.length) {
      const before = Math.floor(d.chars); d.chars = Math.min(line.length, d.chars + dt * 45);
      if (Math.floor(d.chars) !== before && Math.floor(d.chars) % 2 === 0 && line[before] !== ' ') Sound.play('blip');
    }
    d.blink += dt; drawOru($('dlg-face'), (d.blink % 3) > 2.85);
    const P = Input.pressed;
    if (P.jump || P.confirm || P.dash || this.dialogTap) {
      this.dialogTap = false;
      if (d.chars < line.length) d.chars = line.length;
      else if (++d.i >= d.lines.length) { $('dialog').classList.add('hidden'); this.state = d.prev === 'dialog' ? 'play' : d.prev; this.dialog = null; Sound.play('select'); return d.done && d.done(); }
      else d.chars = 0;
    }
    this.renderDialog();
  },

  tick(dt) {
    this.time += dt;
    if (this.wipe) {
      const w = this.wipe; w.k += w.dir * w.speed * dt;
      if (w.dir > 0 && w.k >= 1) { w.k = 1; const fn = w.then; w.then = null; if (fn) fn(); else this.wipe = null; }
      else if (w.dir < 0 && w.k <= 0) this.wipe = null;
    }
    if (this.state === 'title') { FX.update(dt); return; }
    if (this.state === 'paused') return;
    if (this.state === 'dialog') { this.tickDialog(dt); FX.update(dt); return; }
    if (this.state === 'chapter') {
      this.ccTimer += dt;
      if (this.ccTimer > 1 && (Input.pressed.jump || Input.pressed.confirm)) { Sound.play('confirm'); this.closeChapter(); }
      return;
    }
    if (this.state === 'pan') { this.tickPan(dt); this.updateAltitude(); return; }
    if (this.state === 'play' && Input.pressed.pause) return this.pause();

    const p = this.player;
    if (FX.freezeTime > 0) { // freeze frames: keep buffered presses so nothing typed during them is lost
      FX.freezeTime -= dt;
      if (p && Input.pressed.jump) p.jumpBuf = PHYS.BUFFER;
      if (p && Input.pressed.dash) p.dashBuf = PHYS.DASH_BUFFER;
      return;
    }
    if (this.state === 'play') {
      Bank.st.time += dt; this.chapter.time += dt;
      if (Settings.timer) $('timer').textContent = fmtTime(this.chapter.time);
      if ((this.saveTimer += dt) > 5) { this.saveTimer = 0; Bank.save(); this.bestDirty = false; }
      p.update(dt); Skins.emit(p, dt); this.updateAltitude();
      if (p.state === 'dead' && p.deadTimer > 0.65 && !this.wipe) {
        this.wipe = { k: 0, x: p.cx, y: p.cy, dir: 1, speed: 4, then: () => this.respawn() };
      }
      if (this.world.solved && p.state !== 'dead' && p.cy < 0) this.reachExit();
      const busy = p.state === 'dash' ? 1 : Math.min(1, Math.hypot(p.vx, p.vy) / 200);
      Sound.setIntensity(busy * 0.6 + (this.roomCount % TOTAL_ROOMS) / TOTAL_ROOMS * 0.4);
    }
    this.world.update(dt, p);
    FX.update(dt);
  },

  // ---------- menus ----------
  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused'; Sound.play('select'); this.openPanel('pause');
  },
  resume() { this.hideAllPanels(); this.state = 'play'; },
  hideAllPanels() { document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden')); this.menuStack = []; },
  openPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
    this.menuStack.push(id); const el = $(id); el.classList.remove('hidden');
    if (id === 'journal') this.fillJournal();
    if (id === 'shop') this.buildShop();
    if (id === 'settings') this.syncSettings();
    this.select(el.querySelector('.item'));
  },
  back() {
    this.menuStack.pop(); const prev = this.menuStack.pop();
    if (prev) this.openPanel(prev);
    else if (this.state === 'paused') this.resume();
    else { this.hideAllPanels(); this.select($('title').querySelector('.item')); }
    Sound.play('select');
  },
  activeMenu() {
    const open = [...document.querySelectorAll('.panel')].find(p => !p.classList.contains('hidden'));
    if (open) return open;
    return this.state === 'title' ? $('title') : null;
  },
  select(el) {
    if (!el) return;
    document.querySelectorAll('.item.sel').forEach(e => e.classList.remove('sel'));
    el.classList.add('sel'); this.sel = el;
    el.scrollIntoView && el.scrollIntoView({ block: 'nearest' });
  },
  menuInput() {
    const menu = this.activeMenu(); if (!menu) return;
    const items = [...menu.querySelectorAll('.item')].filter(e => e.offsetParent !== null);
    if (!items.length) { if (Input.pressed.back || Input.pressed.pause) this.back(); return; }
    let i = items.indexOf(this.sel); if (i < 0) { this.select(items[0]); i = 0; }
    const P = Input.pressed;
    const grid = this.sel.classList.contains('skin');
    if (P.down || (grid && P.right)) { this.select(items[(i + 1) % items.length]); Sound.play('select'); }
    if (P.up || (grid && P.left)) { this.select(items[(i - 1 + items.length) % items.length]); Sound.play('select'); }
    if ((P.left || P.right) && this.sel.dataset.adjust) { this.adjust(this.sel.dataset.adjust, P.right ? 1 : -1); Sound.play('select'); }
    if (P.confirm && !this.sel.dataset.adjust) { Sound.play('confirm'); this.sel.click(); }
    else if (P.confirm && this.sel.dataset.adjust) { this.adjust(this.sel.dataset.adjust, 1); Sound.play('select'); }
    if ((P.back || P.pause) && menu.id !== 'title') this.back();
  },

  // ---------- settings ----------
  adjust(key, d) {
    const S = Settings;
    if (key === 'music' || key === 'sfx') S[key] = Math.round(Math.max(0, Math.min(1, S[key] + d * 0.1)) * 10) / 10;
    else if (key === 'speed') { const v = [0.5, 0.6, 0.7, 0.8, 0.9, 1]; let i = v.indexOf(S.speed); i = Math.max(0, Math.min(v.length - 1, (i < 0 ? v.length - 1 : i) + d)); S.speed = v[i]; }
    else if (key === 'touch') { const v = ['auto', 'on', 'off']; S.touch = v[(v.indexOf(S.touch) + (d > 0 ? 1 : 2)) % 3]; applyTouch(); }
    else if (key === 'grabMode') S.grabMode = S.grabMode === 'hold' ? 'toggle' : 'hold';
    else S[key] = !S[key];
    Sound.settings.music = S.music; Sound.settings.sfx = S.sfx; Sound.applyVolumes();
    S.save(); this.syncSettings(); this.updateHud();
  },
  syncSettings() {
    const S = Settings, bar = v => `<span class="meter"><i style="width:${v * 100}%"></i></span>`, on = v => v ? 'On' : 'Off';
    const set = (k, html) => { const el = document.querySelector(`[data-adjust="${k}"] .val`); if (el) el.innerHTML = html; };
    set('music', bar(S.music)); set('sfx', bar(S.sfx));
    set('shake', on(S.shake)); set('flashes', on(S.flashes)); set('timer', on(S.timer));
    set('speed', Math.round(S.speed * 100) + '%'); set('grabMode', S.grabMode === 'hold' ? 'Hold' : 'Toggle');
    set('infStamina', on(S.infStamina)); set('infDash', on(S.infDash));
    set('touch', { auto: 'Auto', on: 'On', off: 'Off' }[S.touch]);
  },

  // ---------- skin shop ----------
  buildShop() {
    const grid = $('skin-grid');
    if (!grid.children.length) {
      grid.innerHTML = Skins.list.map(s => `<div class="item skin" role="button" data-id="${s.id}">
        <canvas width="36" height="36"></canvas><div class="sk-name">${s.name}</div><div class="sk-desc">${s.desc}</div><div class="sk-state"></div></div>`).join('');
    }
    $('shop-msg').textContent = ''; $('shop-msg').className = '';
    this.refreshShop();
  },
  refreshShop() {
    $('shop-coins').textContent = Bank.st.coins;
    for (const el of $('skin-grid').children) {
      const s = Skins.byId(el.dataset.id), st = el.querySelector('.sk-state'), owned = Skins.owned(s.id), eq = Bank.st.skin === s.id;
      const lack = Skins.lacking(s);
      el.classList.toggle('locked', !owned && lack.length > 0);
      el.querySelector('.sk-lock') && el.querySelector('.sk-lock').remove();
      if (!owned && lack.length) el.insertAdjacentHTML('afterbegin', '<span class="sk-lock">🔒</span>');
      if (eq) { st.className = 'sk-state equipped'; st.textContent = '✓ Equipped'; }
      else if (owned) { st.className = 'sk-state own'; st.textContent = 'Equip'; }
      else if (lack.length) { st.className = 'sk-state need'; st.innerHTML = lack.join('<br>') + `<br>Price: ${s.price} shards`; }
      else if (Bank.st.coins >= s.price) { st.className = 'sk-state buy'; st.textContent = `Buy · ${s.price} shards`; }
      else { st.className = 'sk-state poor'; st.textContent = `${s.price} shards · need ${s.price - Bank.st.coins} more`; }
    }
  },
  shopClick(id) {
    const s = Skins.byId(id), msg = $('shop-msg'), say = (t, bad) => { msg.textContent = t; msg.className = bad ? 'bad' : ''; };
    if (Skins.owned(id)) {
      if (Bank.st.skin === id) return say(`You are already wearing ${s.name}.`);
      Bank.st.skin = id; Bank.save(); Sound.play('confirm'); say(`Now wearing ${s.name}.`);
    } else {
      const lack = Skins.lacking(s);
      if (lack.length) { Sound.play('wrong'); return say(`Locked: ${lack.join(' and ')}.`, true); }
      if (Bank.st.coins < s.price) { Sound.play('wrong'); return say(`You need ${s.price - Bank.st.coins} more shards for ${s.name}.`, true); }
      Bank.spend(s.price); Bank.st.owned[id] = true; Bank.st.skin = id; Bank.save();
      Sound.play('lumen'); say(`${s.name} is yours, and you are wearing it.`);
    }
    this.updateHud(); this.refreshShop();
  },
  animateShop(t) {
    const cycle = [1, 0, 2][Math.floor(t / 1.8) % 3];
    for (const el of $('skin-grid').children) Renderer.previewSkin(el.querySelector('canvas'), Skins.byId(el.dataset.id), t, cycle);
  },

  fillJournal() {
    const st = Bank.st, acc = st.correct + st.wrong ? Math.round(st.correct / (st.correct + st.wrong) * 100) : 0;
    const mins = Math.floor(st.time / 60);
    const lumTotal = ROOMS.reduce((n, r) => n + r.rects.filter(x => x[0] === 'L').length, 0);
    $('j-stats').innerHTML = [['Mastered', `${Bank.mastered()}/${VOCAB.length}`], ['Accuracy', acc + '%'], ['Best streak', st.best],
      ['Rooms', st.rooms], ['Lumens', `${Bank.lumenCount()}/${lumTotal}`], ['Deaths', st.deaths], ['Time', mins < 60 ? mins + 'm' : Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm']]
      .map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
    const sorted = VOCAB.slice().sort((a, b) => Bank.rec(b.word).box - Bank.rec(a.word).box || a.word.localeCompare(b.word));
    $('j-list').innerHTML = sorted.map(v => {
      const r = Bank.rec(v.word), cls = r.box >= MASTER_BOX ? 'm' : (r.seen ? 's' : 'u');
      const pips = Array.from({ length: MAX_BOX }, (_, i) => `<i class="${i < r.box ? 'on' : ''}"></i>`).join('');
      return `<div class="jw ${cls}"><div class="jh"><b>${v.word}</b><span class="pips">${pips}</span></div>
        <em>${posLabel(v.pos)}</em><p>${v.def}</p></div>`;
    }).join('');
  },
};

// ---------- touch controls ----------
function applyTouch() {
  const want = Settings.touch === 'on' || (Settings.touch === 'auto' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && !window.matchMedia('(pointer: fine)').matches);
  $('touch').classList.toggle('hidden', !want);
}

// ---------- boot ----------
function boot() {
  Renderer.init($('screen'));
  Input.bindTouch($('touch')); applyTouch();
  Sound.settings.music = Settings.music; Sound.settings.sfx = Settings.sfx;
  const cont = Bank.st.rooms > 0;
  $('btn-play').querySelector('span').textContent = cont ? 'Continue climb' : 'Begin the climb';
  $('title-progress').textContent = cont
    ? `${Bank.mastered()} of ${VOCAB.length} words mastered · ${Bank.st.rooms} room${Bank.st.rooms === 1 ? '' : 's'} climbed · highest point ${(Bank.st.bestAlt || ALT_BASE).toLocaleString('en-US')} m · ${Bank.lumenCount()} lumens`
    : `${VOCAB.length} words to master · ${TOTAL_ROOMS} rooms · 3 chapters`;
  drawOru($('title-oru'), false);

  const on = (id, fn) => $(id).addEventListener('click', e => { try { Sound.init(); } catch (err) { /* no audio on this device: keep going */ } fn(e); });
  on('btn-play', () => Game.start());
  on('btn-journal', () => Game.openPanel('journal'));
  on('btn-shop', () => Game.openPanel('shop'));
  on('p-shop', () => Game.openPanel('shop'));
  $('skin-grid').addEventListener('click', e => { const c = e.target.closest('.skin'); if (c) Game.shopClick(c.dataset.id); });
  on('btn-settings', () => Game.openPanel('settings'));
  on('btn-how', () => Game.openPanel('how'));
  on('p-resume', () => Game.resume());
  on('p-restart', () => { Game.resume(); Game.player.die(0, -1); });
  on('p-journal', () => Game.openPanel('journal'));
  on('p-settings', () => Game.openPanel('settings'));
  on('p-quit', () => location.reload());
  document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => Game.back()));
  document.querySelectorAll('[data-adjust]').forEach(el => el.addEventListener('click', e => {
    const r = el.getBoundingClientRect(); Game.adjust(el.dataset.adjust, (e.clientX - r.left) < r.width * 0.35 ? -1 : 1);
  }));
  $('btn-reset').addEventListener('click', () => {
    const b = $('btn-reset');
    if (b.dataset.armed) { Bank.reset(); location.reload(); }
    else { b.dataset.armed = '1'; b.querySelector('span').textContent = 'Press again to erase everything'; }
  });
  $('chapter-clear').addEventListener('click', () => { if (Game.state === 'chapter' && Game.ccTimer > 0.6) Game.closeChapter(); });
  $('dialog').addEventListener('pointerdown', () => { Game.dialogTap = true; });
  $('pause-btn').addEventListener('click', () => Game.pause());
  document.querySelectorAll('.item').forEach(el => el.addEventListener('mouseenter', () => Game.select(el)));
  window.addEventListener('pointerdown', () => Sound.init(), { once: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) Game.pause(); });
  Game.select($('btn-play'));

  let acc = 0, last = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    acc += dt * (['play', 'pan'].includes(Game.state) ? Settings.speed : 1);
    while (acc >= STEP) {
      Input.update();
      if (Game.state === 'title' || Game.state === 'paused') Game.menuInput();
      Game.tick(STEP);
      acc -= STEP;
    }
    Renderer.frame(Game);
    if (!$('shop').classList.contains('hidden')) Game.animateShop(now / 1000);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
window.addEventListener('load', boot);
