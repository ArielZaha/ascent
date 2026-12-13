'use strict';
// Vocabulary list + a small spaced-repetition memory (Leitner boxes) saved in localStorage.

const VOCAB = [
  { word: "image", pos: "n", def: "A picture in your mind, on a screen, or on paper." },
  { word: "in", pos: "prep", def: "Inside or enclosed by something." },
  { word: "in terms of something", pos: "chunk", def: "Regarding or relating to a specific topic." },
  { word: "in actual fact", pos: "chunk", def: "In reality; actually." },
  { word: "in connection with something", pos: "chunk", def: "Related to or concerning a specific thing." },
  { word: "in that case", pos: "chunk", def: "If that happens; because of that situation." },
  { word: "in the meantime", pos: "chunk", def: "During the time before something else happens; meanwhile." },
  { word: "initial", pos: "adj", def: "Occurring at the beginning; first." },
  { word: "instruction", pos: "n", def: "A direction or rule telling you how to do something." },
  { word: "intelligence", pos: "n", def: "The ability to learn, think, and understand." },
  { word: "interest", pos: "n, v", def: "The feeling of wanting to know more about something." },
  { word: "introduce", pos: "v", def: "To make someone or something known for the first time." },
  { word: "invest", pos: "v", def: "To put time, money, or effort into something hoping for a good result." },
  { word: "investigate", pos: "v", def: "To look into closely; to examine or explore." },
  { word: "just about", pos: "chunk", def: "Almost; very nearly." },
  { word: "keep on doing something", pos: "v", def: "To continue performing an action without stopping." },
  { word: "kind of", pos: "chunk", def: "Slightly or partly; sort of." },
  { word: "knowledge", pos: "n", def: "Information, facts, and skills you have learned." },
  { word: "lack", pos: "v", def: "To not have something, or to not have enough of it." },
  { word: "landscape", pos: "n", def: "The visible features of an area of land, such as mountains or fields." },
  { word: "likely", pos: "adj, adv", def: "Probable to happen, or probably." },
  { word: "limited", pos: "adj", def: "Kept within a certain size or amount; restricted." },
  { word: "little", pos: "adj", def: "Small in size or amount." },
  { word: "look at something", pos: "chunk", def: "To direct your eyes toward a subject to see it." },
  { word: "low", pos: "adv", def: "In a position close to the ground, or in a quiet tone." },
  { word: "material", pos: "n", def: "What something is made of, such as wood, cloth, or metal." },
  { word: "mean", pos: "v", def: "To express, represent, or signify a specific idea." },
  { word: "means", pos: "n", def: "A way or method of doing something." },
  { word: "measure", pos: "n", def: "An action taken to achieve a goal, or a specific amount/size." },
  { word: "mention", pos: "v, n", def: "To briefly speak or write about something." },
  { word: "miss", pos: "v", def: "To fail to hit, catch, attend, or reach something." },
  { word: "misunderstand", pos: "v", def: "To understand someone or something incorrectly." },
  { word: "more or less", pos: "chunk", def: "Approximately; mostly." },
  { word: "must", pos: "v", def: "To be required or forced to do something." },
  { word: "naturally", pos: "adv", def: "In a normal, typical, or expected way; of course." },
  { word: "nature", pos: "n", def: "The physical world, including plants, animals, and landscapes." },
  { word: "necessarily", pos: "adv", def: "As a required or unavoidable result." },
  { word: "nevertheless", pos: "adv", def: "Despite what has just been said; however." },
  { word: "not at all", pos: "chunk", def: "In no way; absolutely not." },
  { word: "not only", pos: "chunk", def: "Used to state that two related things are true." },
  { word: "notice", pos: "n", def: "Attention, observation, or a written warning/announcement." },
  { word: "objective", pos: "n", def: "A goal or purpose you are trying to achieve." },
  { word: "occasional", pos: "adj", def: "Happening sometimes, but not regularly." },
  { word: "official", pos: "adj", def: "Approved by someone in authority; formal." },
  { word: "once", pos: "conj", def: "As soon as; when." },
  { word: "others", pos: "pron", def: "People or things different from the ones already mentioned." },
  { word: "otherwise", pos: "conj, adv", def: "If not, or else, or differently." },
  { word: "participate", pos: "v", def: "To take part or join in an activity." },
  { word: "particular", pos: "n", def: "A specific detail or fact." },
  { word: "past", pos: "adj", def: "Gone by in time; belonging to an earlier time." },
  { word: "personality", pos: "n", def: "The qualities and traits that make up a person's character." },
  { word: "personally", pos: "adv", def: "Done by you yourself, or speaking for your own opinion." },
  { word: "planet", pos: "n", def: "A large round object in space that orbits a star, like Earth." },
  { word: "planning", pos: "n", def: "The process of making plans for something." },
  { word: "plant", pos: "v", def: "To put a seed or young tree in the ground so it can grow." },
  { word: "policy", pos: "n", def: "A set of rules or a plan of action chosen by a business." },
  { word: "pollution", pos: "n", def: "Harmful substances introduced into the environment." },
  { word: "popular", pos: "adj", def: "Liked or enjoyed by many people." },
  { word: "population", pos: "n", def: "All the people or animals living in a specific area." },
  { word: "prevent", pos: "v", def: "To stop something from happening." },
  { word: "priority", pos: "n", def: "The most important thing that needs attention first." }
];

const POS_NAMES = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition',
  conj: 'conjunction', pron: 'pronoun', chunk: 'phrase' };
function posLabel(pos) { return pos.split(',').map(p => POS_NAMES[p.trim()] || p.trim()).join(' · '); }

const MASTER_BOX = 3;   // a word in box 3+ counts as mastered
const MAX_BOX = 5;

const Bank = (() => {
  const KEY = 'ascent.v2.progress';
  const fresh = () => ({ words: {}, turn: 0, best: 0, streak: 0, rooms: 0, deaths: 0, correct: 0, wrong: 0, time: 0, lumens: {},
    coins: 0, earned: 0, owned: { classic: true }, skin: 'classic' });
  const st = fresh();
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  st.owned = st.owned || { classic: true }; st.owned.classic = true; st.skin = st.skin || 'classic';
  st.coins = st.coins || 0; st.earned = st.earned || 0;

  const rec = w => st.words[w] || (st.words[w] = { box: 0, seen: 0, ok: 0, miss: 0, last: -99 });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const mainPos = v => v.pos.split(',')[0].trim();

  function weightedPick(list) {
    const total = list.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [v, w] of list) { if ((r -= w) <= 0) return v; }
    return list[list.length - 1][0];
  }

  // Choose the next word to practise: low boxes and unseen words first, nothing seen in the last few rooms.
  function nextQuestion() {
    st.turn++;
    const scored = VOCAB.map(v => {
      const r = rec(v.word);
      const since = st.turn - r.last;
      if (since < 5) return [v, 0.0001];
      let w = Math.pow(0.4, r.box) * (r.seen ? 1 : 1.5) * Math.min(3, 0.5 + since / 8);
      if (r.miss > r.ok) w *= 1.6;          // words you keep missing come back more often
      return [v, w];
    });
    const target = weightedPick(scored);
    rec(target.word).last = st.turn;

    // Distractors: same part of speech when possible, never a word containing the other.
    const clash = (a, b) => a.includes(b) || b.includes(a);
    let pool = VOCAB.filter(v => v !== target && mainPos(v) === mainPos(target) && !clash(v.word, target.word));
    if (pool.length < 2) pool = VOCAB.filter(v => v !== target && !clash(v.word, target.word));
    pool = pool.slice().sort(() => Math.random() - 0.5);
    const options = [target, pool[0], pool[1]].sort(() => Math.random() - 0.5);
    save();
    return { target, options };
  }

  function answer(targetWord, pickedWord, firstTry) {
    const r = rec(targetWord);
    r.seen++;
    if (pickedWord === targetWord) {
      st.correct++;
      if (firstTry) { r.ok++; r.box = Math.min(MAX_BOX, r.box + 1); st.streak++; st.best = Math.max(st.best, st.streak); }
    } else {
      st.wrong++; r.miss++; r.box = 0; st.streak = 0;
      const p = rec(pickedWord); p.box = Math.max(0, p.box - 1);
    }
    save();
  }

  return {
    st, rec, save, nextQuestion, answer,
    mastered: () => VOCAB.filter(v => rec(v.word).box >= MASTER_BOX).length,
    reset() { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, fresh()); save(); },
    addCoins(n) { st.coins += n; st.earned += n; save(); },
    spend(n) { if (st.coins < n) return false; st.coins -= n; save(); return true; },
    hasLumen: k => !!(st.lumens || {})[k],
    addLumen(k) { st.lumens = st.lumens || {}; st.lumens[k] = true; save(); },
    lumenCount: () => Object.keys(st.lumens || {}).length
  };
})();
