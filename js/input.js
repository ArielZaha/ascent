'use strict';
// Keyboard, gamepad and touch merged into one set of actions.
// held[a]  = button is down this frame
// pressed[a] = went down since last frame (taps between frames are never lost)

const Input = (() => {
  const MAP = {
    left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
    jump: ['KeyC', 'Space', 'KeyK'], dash: ['KeyX', 'KeyJ', 'ShiftLeft', 'ShiftRight'], grab: ['KeyZ', 'KeyL', 'KeyV'],
    pause: ['Escape', 'KeyP'], confirm: ['Enter', 'Space', 'KeyC', 'KeyK'], back: ['Escape', 'Backspace'],
  };
  const ACTIONS = Object.keys(MAP);
  const raw = new Set(), touch = new Set();
  const tapped = new Set();
  const held = {}, pressed = {}, prev = {};
  let lastDevice = 'keyboard';

  const actionsFor = code => ACTIONS.filter(a => MAP[a].includes(code));

  window.addEventListener('keydown', e => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    raw.add(e.code); lastDevice = 'keyboard';
    for (const a of actionsFor(e.code)) tapped.add(a);
  });
  window.addEventListener('keyup', e => raw.delete(e.code));
  window.addEventListener('blur', () => { raw.clear(); touch.clear(); });

  // Touch buttons: any element with data-act="left|right|..." in #touch
  function bindTouch(root) {
    const active = new Map(); // pointerId -> [actions]
    const stick = root.querySelector('.stick'), nub = stick && stick.querySelector('.nub');
    let stickId = null;
    const stickDirs = (x, y) => {
      const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = x - cx, dy = y - cy; const d = Math.hypot(dx, dy), max = r.width / 2;
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      nub.style.transform = `translate(${dx * 0.6}px, ${dy * 0.6}px)`;
      if (d < max * 0.25) return [];
      const a = Math.atan2(dy, dx), out = [];
      if (Math.cos(a) > 0.38) out.push('right'); if (Math.cos(a) < -0.38) out.push('left');
      if (Math.sin(a) > 0.38) out.push('down'); if (Math.sin(a) < -0.38) out.push('up');
      return out;
    };
    const at = (x, y, id) => {
      if (id === stickId) return stickDirs(x, y);
      const el = document.elementFromPoint(x, y), a = el && el.dataset ? el.dataset.act : null;
      if (a === 'stick') { stickId = id; return stickDirs(x, y); }
      return a ? [a] : [];
    };
    const refresh = () => {
      touch.clear(); for (const list of active.values()) for (const a of list) touch.add(a);
      root.querySelectorAll('.tb').forEach(b => b.classList.toggle('on', touch.has(b.dataset.act)));
    };
    const set = (id, list) => {
      const old = active.get(id) || [];
      for (const a of list) if (!old.includes(a)) tapped.add(a);
      active.set(id, list); refresh();
    };
    root.addEventListener('pointerdown', e => { e.preventDefault(); lastDevice = 'touch'; set(e.pointerId, at(e.clientX, e.clientY, e.pointerId)); });
    window.addEventListener('pointermove', e => { if (active.has(e.pointerId)) set(e.pointerId, at(e.clientX, e.clientY, e.pointerId)); });
    const end = e => {
      if (!active.has(e.pointerId)) return;
      if (e.pointerId === stickId) { stickId = null; if (nub) nub.style.transform = ''; }
      active.delete(e.pointerId); refresh();
    };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  }

  function pollGamepad() {
    const out = new Set();
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const b = i => p.buttons[i] && p.buttons[i].pressed;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      if (ax < -0.4 || b(14)) out.add('left');
      if (ax > 0.4 || b(15)) out.add('right');
      if (ay < -0.5 || b(12)) out.add('up');
      if (ay > 0.5 || b(13)) out.add('down');
      if (b(0)) { out.add('jump'); out.add('confirm'); }
      if (b(2) || b(1)) out.add('dash');
      if (b(4) || b(5) || b(6) || b(7)) out.add('grab');
      if (b(9)) out.add('pause');
      if (b(1)) out.add('back');
      if (out.size) lastDevice = 'gamepad';
    }
    return out;
  }

  function update() {
    const pad = pollGamepad();
    for (const a of ACTIONS) {
      const h = MAP[a].some(c => raw.has(c)) || touch.has(a) || pad.has(a);
      held[a] = h;
      pressed[a] = tapped.has(a) || (h && !prev[a]);
      prev[a] = h;
    }
    tapped.clear();
  }
  function consume(a) { pressed[a] = false; }

  return { held, pressed, update, consume, bindTouch, device: () => lastDevice };
})();
