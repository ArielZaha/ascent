'use strict';
// Skins for the climber. Every skin keeps the same rule: the hair tells you how many dashes you have.
// hair/dark are [one dash, no dash, two dashes]. grad (optional) makes the hair shimmer between two colours per state.
// A skin unlocks once you have climbed `rooms` rooms (and mastered `words` words), then it can be bought with shards.

const mixHex = (a, b, k) => {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
};

const SKINS = [
  { id: 'classic', name: 'Classic', desc: 'The first climber on the mountain. Red hair, blue parka.', price: 0, req: {},
    hair: ['#ec3b3b', '#4fa8ff', '#ff8ad8'], dark: ['#a82424', '#2f6fd0', '#c24fa0'],
    coat: '#3d63b8', coat2: '#6a8fe0', trim: '#f4f2ff', pants: '#2c2540', boot: '#4a2f2a', skin: '#ffd9b3', eye: '#241a3a', deco: 'none', hairLen: 9, trail: null },

  { id: 'frost', name: 'Frostbite', desc: 'Ice-blue hair and a snowflake brooch. Leaves a trail of snow.', price: 40, req: { rooms: 3 },
    hair: ['#8fefff', '#5a6bd6', '#ffffff'], dark: ['#3fb6d6', '#3a47a8', '#b8c8ff'],
    coat: '#cfe8f5', coat2: '#f0fbff', trim: '#7fd3f0', pants: '#35508a', boot: '#e6f4fa', skin: '#ffe3d2', eye: '#1f3a66', deco: 'frost', hairLen: 8,
    trail: { kind: 'snow', colors: ['#ffffff', '#bfeaff', '#8fefff'] } },

  { id: 'ember', name: 'Ember', desc: 'Hair like a campfire and a coat of cinders. Sparks rise as you run.', price: 80, req: { rooms: 5 },
    hair: ['#ffa21f', '#7a3fc4', '#fff08a'], dark: ['#e0561a', '#4d2487', '#ffc23d'],
    coat: '#3a2a30', coat2: '#6b4650', trim: '#ff8a2a', pants: '#2a1c24', boot: '#6a2a1e', skin: '#f6c49c', eye: '#3a1208', deco: 'ember', hairLen: 8,
    trail: { kind: 'ember', colors: ['#ffd36a', '#ff9a2a', '#ff5a1a'] } },

  { id: 'blossom', name: 'Blossom', desc: 'Cherry-pink hair with a flower pin. Petals follow every step.', price: 120, req: { rooms: 8 },
    hair: ['#ff7fb2', '#8a6fe0', '#ffd1e6'], dark: ['#d94f86', '#5a3fb0', '#f09ac0'],
    coat: '#f7e3d7', coat2: '#ffffff', trim: '#e8688f', pants: '#5a3a5e', boot: '#8a4a5a', skin: '#ffe0cf', eye: '#3a1a2a', deco: 'blossom', hairLen: 9,
    trail: { kind: 'petal', colors: ['#ffc2dc', '#ff9ec7', '#ffffff'] } },

  { id: 'verdant', name: 'Verdant', desc: 'A moss-green parka and a crown of leaves. Leaves drift behind you.', price: 160, req: { rooms: 11 },
    hair: ['#6fe36a', '#3a8fb0', '#e6ff8a'], dark: ['#2f9a3a', '#1f5f80', '#9ac83a'],
    coat: '#3f7a4a', coat2: '#6fb26a', trim: '#e6d29a', pants: '#3a2f22', boot: '#5a3f26', skin: '#e9bf94', eye: '#1c2a14', deco: 'verdant', hairLen: 7,
    trail: { kind: 'leaf', colors: ['#7fe06a', '#4fb04a', '#c8f08a'] } },

  { id: 'nightfall', name: 'Nightfall', desc: 'A hooded star-cloak and violet hair. Dark wisps trail behind.', price: 220, req: { rooms: 14 },
    hair: ['#b07dff', '#4a63ff', '#ff9ef0'], dark: ['#6a3fc4', '#2a3ac4', '#c04fb0'],
    coat: '#1f1b48', coat2: '#3b3489', trim: '#c9a6ff', pants: '#14112e', boot: '#2a2468', skin: '#f2d6e6', eye: '#e8d6ff', deco: 'night', hairLen: 9,
    trail: { kind: 'wisp', colors: ['#6a3fc4', '#9a6bff', '#d9c2ff'] } },

  { id: 'aurora', name: 'Aurora', desc: 'Hair that shimmers like the northern lights. Ribbons of colour follow you.', price: 320, req: { rooms: 18 },
    hair: ['#46f0b0', '#6a7cff', '#ff9ec7'], dark: ['#1fb08a', '#4a4ccf', '#d46fb0'],
    grad: { one: ['#46f0b0', '#5ad1ff'], zero: ['#4a5cff', '#b06aff'], two: ['#ff8ad8', '#ffd36a'] },
    coat: '#12324a', coat2: '#2a6a86', trim: '#9fffe6', pants: '#10243a', boot: '#2a5a7a', skin: '#f0dcc8', eye: '#0a2a3a', deco: 'aurora', hairLen: 9,
    trail: { kind: 'ribbon', colors: ['#46f0b0', '#5ad1ff', '#b06aff', '#ff8ad8'] } },

  { id: 'golden', name: 'Golden Summit', desc: 'For those who truly know their words. Golden hair, a halo, and starlight.', price: 500, req: { mastered: 25 },
    hair: ['#ffd24a', '#7aa0ff', '#fff3b0'], dark: ['#d99a1a', '#4a6fd0', '#ffd24a'],
    coat: '#f8f0dc', coat2: '#ffffff', trim: '#e6b43a', pants: '#7a5a2a', boot: '#d9a83a', skin: '#ffdcb8', eye: '#4a2f0a', deco: 'golden', hairLen: 9,
    trail: { kind: 'star', colors: ['#fff3b0', '#ffd24a', '#ffffff'] } },
];

const Skins = {
  list: SKINS,
  byId: id => SKINS.find(s => s.id === id) || SKINS[0],
  current() { return this.byId(Bank.st.skin); },
  owned: id => !!Bank.st.owned[id],
  // what you still need before this skin can be bought
  lacking(s) {
    const need = [];
    if (s.req.rooms && Bank.st.rooms < s.req.rooms) need.push(`Climb ${s.req.rooms} rooms (${Bank.st.rooms}/${s.req.rooms})`);
    if (s.req.mastered && Bank.mastered() < s.req.mastered) need.push(`Master ${s.req.mastered} words (${Bank.mastered()}/${s.req.mastered})`);
    return need;
  },
  unlocked(s) { return this.lacking(s).length === 0; },
  idx: p => p.dashes >= 2 ? 2 : p.dashes > 0 ? 0 : 1,
  // hair colour of segment i (0 = root). shade=true gives the darker tone used on alternate segments.
  hair(p, i = 0, t = 0, skin = this.current()) {
    const k = this.idx(p), shade = i % 2 === 0;
    if (skin.grad) {
      const g = skin.grad[['one', 'zero', 'two'][k]], w = (Math.sin(t * 2.2 - i * 0.55) + 1) / 2;
      const c = mixHex(g[0], g[1], w); return shade ? mixHex(c, '#000000', 0.22) : c;
    }
    return shade ? skin.dark[k] : skin.hair[k];
  },
  // the one colour used for glows, dash afterimages and the death burst
  main(p, skin = this.current()) { return skin.grad ? mixHex(...skin.grad[['one', 'zero', 'two'][this.idx(p)]], 0.5) : skin.hair[this.idx(p)]; },

  // particles that follow the climber
  emit(p, dt) {
    const s = this.current(), tr = s.trail;
    if (!tr || p.state === 'dead' || p.spawnTimer > 0) return;
    const speed = Math.hypot(p.vx, p.vy), moving = speed > 25, dash = p.state === 'dash';
    const rate = (dash ? 1.2 : moving ? 0.5 : 0.07) * dt * 60;
    if (Math.random() > rate) return;
    const c = tr.colors[Math.floor(Math.random() * tr.colors.length)];
    const x = p.cx + (Math.random() - 0.5) * 6, y = p.y + 2 + Math.random() * (p.h - 4);
    const add = o => FX.add(Object.assign({ x, y, color: c, size: 1 }, o));
    switch (tr.kind) {
      case 'snow':   add({ vx: (Math.random() - 0.5) * 14, vy: 6 + Math.random() * 10, g: 20, drag: 0.97, life: 0.9, size: Math.random() < 0.3 ? 2 : 1 }); break;
      case 'ember':  add({ vx: (Math.random() - 0.5) * 16, vy: -10 - Math.random() * 22, g: -10, drag: 0.96, life: 0.7 }); break;
      case 'petal':  add({ vx: -p.facing * (6 + Math.random() * 10), vy: 4 + Math.random() * 8, g: 8, drag: 0.97, life: 1.1, size: 2 }); break;
      case 'leaf':   add({ vx: -p.facing * (8 + Math.random() * 12), vy: (Math.random() - 0.3) * 14, g: 14, drag: 0.96, life: 1.0, size: 2 }); break;
      case 'wisp':   add({ vx: (Math.random() - 0.5) * 12, vy: -4 - Math.random() * 12, g: 0, drag: 0.95, life: 0.9, size: Math.random() < 0.4 ? 2 : 1 }); break;
      case 'ribbon': add({ vx: -p.vx * 0.08, vy: (Math.random() - 0.5) * 8, g: 0, drag: 0.93, life: 0.8, size: 2 }); break;
      case 'star':   add({ vx: (Math.random() - 0.5) * 18, vy: -6 - Math.random() * 14, g: 0, drag: 0.95, life: 0.8, size: 1 }); break;
    }
  },
};
