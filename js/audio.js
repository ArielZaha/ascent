'use strict';
// All sound is synthesized: no files to load. A soft generative soundtrack plus game sound effects.

const Sound = (() => {
  let ctx = null, master, sfxBus, musicBus, reverb, delay, windGain;
  const settings = { music: 0.6, sfx: 0.8 };

  function impulse(seconds, decay) {
    const len = ctx.sampleRate * seconds, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    reverb = ctx.createConvolver(); reverb.buffer = impulse(3.2, 2.6);
    const rvGain = ctx.createGain(); rvGain.gain.value = 0.5; reverb.connect(rvGain).connect(master);
    delay = ctx.createDelay(1); delay.delayTime.value = 0.357;
    const fb = ctx.createGain(); fb.gain.value = 0.32; const dl = ctx.createBiquadFilter(); dl.frequency.value = 2400;
    delay.connect(dl).connect(fb).connect(delay); dl.connect(reverb); dl.connect(master);
    sfxBus = ctx.createGain(); sfxBus.connect(master); sfxBus.connect(reverb);
    musicBus = ctx.createGain(); musicBus.connect(master); musicBus.connect(reverb);
    // wind: a slow, breathing rush of filtered noise that gets louder the higher you climb
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const ws = ctx.createBufferSource(); ws.buffer = nb; ws.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    ws.connect(bp).connect(windGain).connect(master); ws.start();
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 240; lfo.connect(lg).connect(bp.frequency); lfo.start();
    applyVolumes();
  }
  let windLevel = 0;
  function setWind(v) { windLevel = Math.max(0, Math.min(1, v)); if (windGain) windGain.gain.setTargetAtTime(windLevel * 0.07 * settings.sfx, ctx.currentTime, 0.6); }
  function applyVolumes() {
    if (!ctx) return;
    sfxBus.gain.value = settings.sfx * 0.9;
    musicBus.gain.value = settings.music * 0.55;
    if (windGain) windGain.gain.value = windLevel * 0.07 * settings.sfx;
  }

  // ---------- building blocks ----------
  function tone({ type = 'sine', f = 440, f2 = null, t = 0, dur = 0.2, vol = 0.2, attack = 0.005, bus, filter = null, toDelay = 0 }) {
    const now = ctx.currentTime + t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, now);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    let node = o;
    if (filter) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filter; node.connect(fl); node = fl; }
    node.connect(g); g.connect(bus || sfxBus);
    if (toDelay) { const dg = ctx.createGain(); dg.gain.value = toDelay; g.connect(dg).connect(delay); }
    o.start(now); o.stop(now + dur + 0.05);
  }
  function noise({ t = 0, dur = 0.2, vol = 0.2, from = 2000, to = 400, q = 1, type = 'bandpass' }) {
    const now = ctx.currentTime + t;
    const len = Math.max(1, ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = buf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(from, now); fl.frequency.exponentialRampToValueAtTime(to, now + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(fl).connect(g).connect(sfxBus); s.start(now);
  }
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  // ---------- sound effects ----------
  const SFX = {
    jump()     { tone({ type: 'triangle', f: 330, f2: 620, dur: 0.12, vol: 0.13 }); noise({ dur: 0.08, vol: 0.05, from: 3000, to: 1200 }); },
    walljump() { tone({ type: 'triangle', f: 380, f2: 720, dur: 0.12, vol: 0.13 }); noise({ dur: 0.1, vol: 0.08, from: 1800, to: 600 }); },
    land()     { noise({ dur: 0.07, vol: 0.09, from: 900, to: 200, type: 'lowpass' }); },
    dash()     { noise({ dur: 0.22, vol: 0.22, from: 600, to: 4200, q: 0.8 }); tone({ type: 'sawtooth', f: 180, f2: 90, dur: 0.18, vol: 0.06, filter: 900 }); },
    spring()   { tone({ type: 'square', f: 200, f2: 900, dur: 0.18, vol: 0.07, filter: 2500 }); tone({ type: 'sine', f: 520, f2: 1040, t: 0.04, dur: 0.2, vol: 0.1 }); },
    refill()   { [76, 83, 88].forEach((n, i) => tone({ type: 'sine', f: midi(n), t: i * 0.05, dur: 0.35, vol: 0.12, toDelay: 0.3 })); },
    crumble()  { noise({ dur: 0.25, vol: 0.1, from: 500, to: 120, type: 'lowpass' }); },
    grab()     { noise({ dur: 0.05, vol: 0.05, from: 2500, to: 1500 }); },
    death()    { tone({ type: 'sawtooth', f: 300, f2: 60, dur: 0.45, vol: 0.12, filter: 1400 }); noise({ dur: 0.4, vol: 0.18, from: 3000, to: 200 }); },
    respawn()  { [64, 71, 76].forEach((n, i) => tone({ type: 'sine', f: midi(n), t: i * 0.06, dur: 0.4, vol: 0.06, toDelay: 0.4 })); },
    correct()  { [72, 76, 79, 84, 88].forEach((n, i) => tone({ type: 'triangle', f: midi(n), t: i * 0.07, dur: 0.6, vol: 0.13, toDelay: 0.35 }));
                 tone({ type: 'sine', f: midi(48), dur: 1.2, vol: 0.12 }); },
    wrong()    { tone({ type: 'triangle', f: midi(64), dur: 0.25, vol: 0.12 }); tone({ type: 'triangle', f: midi(63), t: 0.13, dur: 0.25, vol: 0.12 });
                 tone({ type: 'triangle', f: midi(58), t: 0.26, dur: 0.5, vol: 0.12 }); },
    shatter()  { for (let i = 0; i < 6; i++) tone({ type: 'sine', f: 1800 + Math.random() * 2400, t: i * 0.02, dur: 0.15, vol: 0.04 }); noise({ dur: 0.2, vol: 0.12, from: 6000, to: 2000 }); },
    select()   { tone({ type: 'triangle', f: midi(79), dur: 0.08, vol: 0.08 }); },
    confirm()  { tone({ type: 'triangle', f: midi(79), dur: 0.1, vol: 0.09 }); tone({ type: 'triangle', f: midi(86), t: 0.07, dur: 0.18, vol: 0.09, toDelay: 0.3 }); },
    whoosh()   { noise({ dur: 0.6, vol: 0.12, from: 300, to: 3000, q: 0.6 }); },
    super()    { noise({ dur: 0.3, vol: 0.2, from: 400, to: 5000, q: 0.7 }); tone({ type: 'triangle', f: 300, f2: 900, dur: 0.2, vol: 0.12 }); },
    boostIn()  { tone({ type: 'sine', f: 500, f2: 300, dur: 0.15, vol: 0.12 }); noise({ dur: 0.15, vol: 0.06, from: 1200, to: 400, type: 'lowpass' }); },
    boostOut() { tone({ type: 'sine', f: 300, f2: 1200, dur: 0.2, vol: 0.12 }); noise({ dur: 0.2, vol: 0.12, from: 800, to: 4000 }); },
    voidIn()   { tone({ type: 'sine', f: 220, f2: 110, dur: 0.6, vol: 0.12, toDelay: 0.5 }); tone({ type: 'triangle', f: 660, f2: 990, dur: 0.4, vol: 0.05, toDelay: 0.5 }); },
    voidOut()  { tone({ type: 'sine', f: 330, f2: 660, dur: 0.25, vol: 0.1, toDelay: 0.4 }); },
    refill2()  { [79, 86, 91, 95].forEach((n, i) => tone({ type: 'sine', f: midi(n), t: i * 0.045, dur: 0.35, vol: 0.11, toDelay: 0.3 })); },
    smash()    { noise({ dur: 0.35, vol: 0.25, from: 1500, to: 150, type: 'lowpass' }); tone({ type: 'square', f: 120, f2: 50, dur: 0.2, vol: 0.06, filter: 600 }); },
    thud()     { tone({ type: 'sine', f: 110, f2: 40, dur: 0.25, vol: 0.25 }); noise({ dur: 0.15, vol: 0.12, from: 600, to: 100, type: 'lowpass' }); },
    railGo()   { tone({ type: 'sawtooth', f: 80, f2: 320, dur: 0.5, vol: 0.06, filter: 1200 }); noise({ dur: 0.5, vol: 0.06, from: 300, to: 2500 }); },
    railBack() { tone({ type: 'sawtooth', f: 160, f2: 90, dur: 1.4, vol: 0.03, filter: 700 }); },
    lumenTouch() { [84, 88].forEach((n, i) => tone({ type: 'sine', f: midi(n), t: i * 0.06, dur: 0.3, vol: 0.08, toDelay: 0.3 })); },
    lumen()    { [72, 76, 79, 83, 86, 91].forEach((n, i) => tone({ type: 'triangle', f: midi(n), t: i * 0.06, dur: 0.5, vol: 0.1, toDelay: 0.35 })); },
    tired()    { tone({ type: 'sine', f: 180, dur: 0.05, vol: 0.04 }); },
    blip()     { tone({ type: 'square', f: 520 + Math.random() * 120, dur: 0.035, vol: 0.025, filter: 2000 }); },
    chapter()  { [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone({ type: 'triangle', f: midi(n), t: i * 0.09, dur: 1.2, vol: 0.1, toDelay: 0.4 })); tone({ type: 'sine', f: midi(36), dur: 2, vol: 0.15 }); },
    gate()     { [67, 74, 79, 86].forEach((n, i) => tone({ type: 'sine', f: midi(n), t: 0.12 + i * 0.07, dur: 0.7, vol: 0.09, toDelay: 0.4 })); noise({ dur: 0.5, vol: 0.07, from: 6000, to: 800 }); },
    coin()     { tone({ type: 'square', f: 988, dur: 0.07, vol: 0.05, filter: 3000 }); tone({ type: 'square', f: 1319, t: 0.07, dur: 0.16, vol: 0.05, filter: 3000, toDelay: 0.2 }); },
    step()     { noise({ dur: 0.03, vol: 0.025, from: 1400 + Math.random() * 600, to: 700 }); },
  };
  function play(name) { if (!ctx || !SFX[name]) return; try { SFX[name](); } catch (e) {} }

  // ---------- generative music: slow dreamy chords + sparkling melody ----------
  const BPM = 76, BEAT = 60 / BPM;
  const CHORDS = [  // Dmaj9, Bm11, Gmaj7#11, A6sus  (midi notes)
    [50, 57, 61, 64, 66], [47, 54, 57, 62, 64], [43, 50, 54, 57, 61], [45, 52, 54, 57, 59]
  ];
  const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];
  let musicOn = false, nextTime = 0, step = 0, timer = null, lastNote = 4, intensity = 0;

  function pad(notes, t, dur) {
    for (const n of notes) {
      const now = t, o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o1.type = 'sawtooth'; o2.type = 'triangle'; o1.frequency.value = midi(n); o2.frequency.value = midi(n) * 1.004;
      f.type = 'lowpass'; f.frequency.setValueAtTime(500, now); f.frequency.linearRampToValueAtTime(900 + intensity * 600, now + dur / 2); f.frequency.linearRampToValueAtTime(500, now + dur);
      g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.018, now + 1.2); g.gain.linearRampToValueAtTime(0.0001, now + dur + 0.8);
      o1.connect(f); o2.connect(f); f.connect(g).connect(musicBus);
      o1.start(now); o2.start(now); o1.stop(now + dur + 1); o2.stop(now + dur + 1);
    }
  }
  function pluck(n, t, vol) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = midi(n); o2.frequency.value = midi(n + 12);
    const g2 = ctx.createGain(); g2.gain.value = 0.25; o2.connect(g2).connect(g); o.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    g.connect(musicBus); const d = ctx.createGain(); d.gain.value = 0.35; g.connect(d).connect(delay);
    o.start(t); o2.start(t); o.stop(t + 1.7); o2.stop(t + 1.7);
  }
  function bass(n, t, dur) { tone({ type: 'sine', f: midi(n - 12), t: t - ctx.currentTime, dur, vol: 0.09, attack: 0.05, bus: musicBus }); }

  function schedule() {
    while (nextTime < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8), chord = CHORDS[bar % CHORDS.length], s8 = step % 8;
      if (s8 === 0) { pad(chord, nextTime, BEAT * 4); bass(chord[0], nextTime, BEAT * 3.5); }
      if (s8 === 4 && intensity > 0.3) bass(chord[0] + 7, nextTime, BEAT * 1.5);
      // melody: random walk on the scale, denser when the game is busier
      const chance = (s8 % 2 === 0 ? 0.55 : 0.2) + intensity * 0.25;
      if (Math.random() < chance) {
        lastNote = Math.max(0, Math.min(SCALE.length - 1, lastNote + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
        pluck(SCALE[lastNote], nextTime, 0.05 + Math.random() * 0.03);
      }
      if (s8 === 6 && Math.random() < 0.5) pluck(chord[2] + 24, nextTime, 0.025);
      nextTime += BEAT / 2; step++;
    }
  }
  function startMusic() {
    init(); if (musicOn) return; musicOn = true;
    nextTime = ctx.currentTime + 0.1; timer = setInterval(schedule, 60);
  }
  function setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); }

  return { init, play, startMusic, setIntensity, setWind, settings, applyVolumes };
})();
