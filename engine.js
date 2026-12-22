// Flip 7 engine: the whole game state is derived from the list of taps (events).
// Pure functions without DOM; the tests and the simulator run the same code.
// Events: {t:'card', c:'7'|'+4'|'x2'|'F'|'T'|'S'} · {t:'stay'} · {t:'target', p:player index} · {t:'next'} · {t:'shuffle'}

export const NUMBERS = Array.from({ length: 13 }, (_, i) => String(i));
export const MODS = ['+2', '+4', '+6', '+8', '+10', 'x2'];
export const ACTIONS = ['F', 'T', 'S']; // Freeze, Flip Three, Second Chance
export const ALL = [...NUMBERS, ...MODS, ...ACTIONS];
export const GOAL = 200;
export const FLIP7_BONUS = 15;
const NAME = { F: 'Freeze', T: 'Flip Three', S: 'Second Chance', x2: '×2' };
export const cardName = (c) => NAME[c] || c;
export const isNum = (c) => /^\d+$/.test(c);

// Deck of 94 cards: 0 - one, 1 - one, 2 - two ... 12 - twelve; +2...+10 and ×2 one each; three of each action.
export function fullDeck() {
  const d = {};
  for (const n of NUMBERS) d[n] = Math.max(1, +n);
  for (const m of MODS) d[m] = 1;
  for (const a of ACTIONS) d[a] = 3;
  return d;
}
const zero = () => Object.fromEntries(ALL.map((c) => [c, 0]));
export const count = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const active = (p) => p.status === 'in';

export function newGame(names) {
  const s = { names: [...names], totals: names.map(() => 0), deck: fullDeck(), discard: zero(), dealer: names.length - 1, rounds: [], round: null, over: false, winners: [], log: [], warnings: 0 };
  startRound(s);
  return s;
}

function startRound(s) {
  const n = s.names.length;
  s.round = {
    no: s.rounds.length + 1, dealer: s.dealer, start: (s.dealer + 1) % n, phase: 'deal', turn: -1, turnDone: false,
    forced: [], pending: [], ended: false, flip7: -1,
    ps: s.names.map(() => ({ nums: [], mods: [], x2: false, sc: false, status: 'in', dealt: false, deferred: [], cards: [], flip7: false })),
  };
}

export function score(p) {
  if (p.status === 'bust') return 0;
  const nums = p.nums.reduce((a, b) => a + +b, 0) * (p.x2 ? 2 : 1);
  return nums + p.mods.reduce((a, b) => a + b, 0) + (p.flip7 ? FLIP7_BONUS : 0);
}

const nextActive = (s, from) => {
  const ps = s.round.ps, n = ps.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (active(ps[i])) return i; }
  return -1;
};

// Who gets the next tapped card (-1 means no card is needed now: choosing a target or end of round).
export function receiver(s) {
  const r = s.round;
  if (!r || r.ended || r.pending.length) return -1;
  if (r.forced.length) return r.forced[0].p;
  if (r.phase === 'deal') {
    const n = r.ps.length;
    for (let k = 0; k < n; k++) { const i = (r.start + k) % n; if (active(r.ps[i]) && !r.ps[i].dealt) return i; }
    return -1;
  }
  return r.turn;
}

// What the app is waiting for now: 'deal' | 'turn' | 'forced' | 'pending' | 'end' | 'over'
export function mode(s) {
  const r = s.round;
  if (s.over) return 'over';
  if (r.ended) return 'end';
  if (r.pending.length) return 'pending';
  if (r.forced.length) return 'forced';
  return r.phase === 'deal' ? 'deal' : 'turn';
}

// Who a card from the choice queue can be given to.
export function options(s, item = s.round.pending[0]) {
  if (!item) return [];
  const ps = s.round.ps;
  const idx = ps.map((_, i) => i).filter((i) => active(ps[i]));
  return item.card === 'S' ? idx.filter((i) => i !== item.from && !ps[i].sc) : idx;
}

function log(s, e) { s.log.push({ round: s.round.no, ...e }); }

function draw(s, c) {
  if (count(s.deck) === 0) { s.deck = s.discard; s.discard = zero(); log(s, { kind: 'reshuffle', auto: true }); }
  if ((s.deck[c] || 0) > 0) s.deck[c]--;
  else { s.warnings++; log(s, { kind: 'warn', card: c }); }
}

const discard = (s, c) => { s.discard[c] = (s.discard[c] || 0) + 1; };

function give(s, i, c, inForced) {
  const r = s.round, p = r.ps[i];
  p.cards.push(c);
  if (isNum(c)) {
    if (p.nums.includes(c)) {
      if (p.sc) {
        p.sc = false;
        p.cards.pop(); p.cards.splice(p.cards.indexOf('S'), 1);
        discard(s, c); discard(s, 'S');
        log(s, { kind: 'saved', who: i, card: c });
      } else {
        p.status = 'bust';
        log(s, { kind: 'bust', who: i, card: c });
      }
    } else {
      p.nums.push(c);
      if (p.nums.length === 7) { p.flip7 = true; r.flip7 = i; log(s, { kind: 'flip7', who: i }); endRound(s); }
    }
  } else if (c === 'x2') p.x2 = true;
  else if (c[0] === '+') p.mods.push(+c.slice(1));
  else if (c === 'S') {
    if (!p.sc) p.sc = true;
    else { p.cards.pop(); r.pending.push({ card: 'S', from: i }); }
  } else {
    p.cards.pop();
    if (inForced) p.deferred.push(c); // during Flip Three, Freeze and Flip Three wait until the three cards are done
    else r.pending.push({ card: c, from: i });
  }
}

function resolve(s, item, t) {
  const r = s.round, p = r.ps[t];
  if (item.card === 'F') { p.status = 'frozen'; discard(s, 'F'); }
  else if (item.card === 'T') { r.forced.push({ p: t, left: 3, from: item.from }); discard(s, 'T'); }
  else { p.sc = true; p.cards.push('S'); }
  log(s, { kind: 'target', who: item.from, card: item.card, to: t });
}

function finishForced(s) {
  const r = s.round, f = r.forced.shift(), p = r.ps[f.p];
  const d = p.deferred; p.deferred = [];
  if (active(p)) for (const c of d) r.pending.push({ card: c, from: f.p });
  else for (const c of d) { discard(s, c); log(s, { kind: 'lost', who: f.p, card: c }); }
}

function advance(s) {
  const r = s.round;
  for (;;) {
    if (r.ended) return;
    if (r.pending.length) {
      const it = r.pending[0], o = options(s, it);
      if (o.length > 1) return;
      r.pending.shift();
      if (o.length === 1) resolve(s, it, o[0]);
      else { discard(s, it.card); log(s, { kind: 'lost', who: it.from, card: it.card }); }
      continue;
    }
    if (r.forced.length) {
      const f = r.forced[0];
      if (!active(r.ps[f.p]) || f.left <= 0) { finishForced(s); continue; }
      return;
    }
    if (!r.ps.some(active)) { endRound(s); return; }
    if (r.phase === 'deal') {
      if (receiver(s) >= 0) return;
      r.phase = 'play'; r.turnDone = false;
      r.turn = nextActive(s, r.start - 1 + r.ps.length);
      return;
    }
    if (r.turnDone || !active(r.ps[r.turn])) { r.turn = nextActive(s, r.turn); r.turnDone = false; }
    return;
  }
}

function endRound(s) {
  const r = s.round;
  r.ended = true; r.forced = []; r.pending = [];
  const scores = r.ps.map(score);
  scores.forEach((v, i) => { s.totals[i] += v; });
  for (const p of r.ps) { for (const c of [...p.cards, ...p.deferred]) discard(s, c); }
  s.rounds.push({ no: r.no, dealer: r.dealer, scores, totals: [...s.totals], flip7: r.flip7, hands: r.ps.map((p) => ({ nums: [...p.nums], mods: [...p.mods], x2: p.x2, status: p.status })) });
  log(s, { kind: 'end', scores, totals: [...s.totals] });
  const best = Math.max(...s.totals);
  if (best >= GOAL) { s.over = true; s.winners = s.totals.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0); }
}

// Advice for player i: chance to bust on the next card and the average score change if they take a card.
export function advice(s, i) {
  const r = s.round, p = r.ps[i];
  const deck = count(s.deck) > 0 ? s.deck : s.discard; // empty deck: the next card comes from the shuffled discard pile
  const T = count(deck) || 1;
  const cur = score(p), numSum = p.nums.reduce((a, b) => a + +b, 0), mult = p.x2 ? 2 : 1;
  let bust = 0, ev = 0;
  for (const c of ALL) {
    const k = deck[c] || 0;
    if (!k) continue;
    const pr = k / T;
    if (isNum(c)) {
      if (p.nums.includes(c)) { bust += pr; ev -= pr * (p.sc ? 0 : cur); }
      else ev += pr * (+c * mult + (p.nums.length === 6 ? FLIP7_BONUS : 0));
    } else if (c === 'x2') ev += p.x2 ? 0 : pr * numSum;
    else if (c[0] === '+') ev += pr * +c.slice(1);
  }
  const risk = p.sc ? 0 : bust;
  let rec, why = '';
  const mine = s.totals[i] + cur;
  const rival = Math.max(-1, ...r.ps.map((q, j) => (j === i ? -1 : s.totals[j] + score(q))));
  if (!p.nums.length) { rec = 'take'; why = 'empty hand - nothing to risk'; }
  else if (mine >= GOAL && mine > rival) { rec = 'stop'; why = `already ${mine} - enough to win`; }
  else if (Math.abs(ev) < 1) { rec = 'edge'; why = 'makes almost no difference'; }
  else rec = ev > 0 ? 'take' : 'stop';
  return { risk, bust, ev, rec, why, sc: p.sc, left: T };
}

// Exact expected score change if the player must take k cards in a row (no cards return to the deck).
// Action cards count as "empty" cards; Second Chance protects against one duplicate.
export function forcedGain(s, j, k = 3) {
  const p = s.round.ps[j];
  const deck = { ...(count(s.deck) > 0 ? s.deck : s.discard) };
  const cur = score(p);
  const go = (nums, mods, x2, sc, left, n7) => {
    const val = () => nums.reduce((a, b) => a + +b, 0) * (x2 ? 2 : 1) + mods + (n7 ? FLIP7_BONUS : 0);
    if (!left || n7) return val();
    const T = count(deck);
    if (!T) return val();
    let e = 0;
    for (const c of ALL) {
      const m = deck[c];
      if (!m) continue;
      const pr = m / T;
      deck[c]--;
      if (isNum(c)) {
        if (nums.includes(c)) e += pr * (sc ? go(nums, mods, x2, false, left - 1, false) : 0);
        else { const nn = [...nums, c]; e += pr * go(nn, mods, x2, sc, left - 1, nn.length === 7); }
      } else if (c === 'x2') e += pr * go(nums, mods, true, sc, left - 1, false);
      else if (c[0] === '+') e += pr * go(nums, mods + +c.slice(1), x2, sc, left - 1, false);
      else if (c === 'S') e += pr * go(nums, mods, x2, true, left - 1, false);
      else e += pr * go(nums, mods, x2, sc, left - 1, false);
      deck[c]++;
    }
    return e;
  };
  return go(p.nums, p.mods.reduce((a, b) => a + b, 0), p.x2, p.sc, k, false) - cur;
}

// Hint for who should get an action card (for the choice sheet).
export function suggestTarget(s) {
  const item = s.round.pending[0];
  const o = options(s, item);
  if (!o.length) return -1;
  const evOf = (j) => advice(s, j).ev;
  let best = -1, bestV = -Infinity;
  for (const j of o) {
    let v;
    const self = j === item.from;
    if (item.card === 'T') v = self ? forcedGain(s, j) : -forcedGain(s, j);
    else if (item.card === 'F') v = self ? Math.max(0, -evOf(j)) + 0.01 * score(s.round.ps[j]) : Math.max(0, evOf(j)) + 0.001 * s.totals[j];
    else v = -(s.totals[j] + score(s.round.ps[j])); // Second Chance goes to the weakest opponent
    if (v > bestV) { bestV = v; best = j; }
  }
  return best;
}

export function apply(s, e) {
  const r = s.round;
  if (e.t === 'shuffle') { for (const c of ALL) { s.deck[c] += s.discard[c]; } s.discard = zero(); log(s, { kind: 'reshuffle' }); return true; }
  if (e.t === 'next') {
    if (!r.ended || s.over) return false;
    s.dealer = (s.dealer + 1) % s.names.length; startRound(s); return true;
  }
  if (e.t === 'target') {
    const it = r.pending[0];
    if (!it || !options(s, it).includes(e.p)) return false;
    r.pending.shift(); resolve(s, it, e.p); advance(s); return true;
  }
  if (e.t === 'stay') {
    if (mode(s) !== 'turn') return false;
    const i = r.turn;
    log(s, { kind: 'stay', who: i, adv: advice(s, i), pts: score(r.ps[i]) });
    r.ps[i].status = 'stay'; r.turnDone = true; advance(s); return true;
  }
  if (e.t === 'card') {
    if (!ALL.includes(e.c)) return false;
    const i = receiver(s);
    if (i < 0) return false;
    const m = mode(s), p = r.ps[i];
    const adv = m === 'turn' ? advice(s, i) : null;
    if (m === 'turn') r.turnDone = true;
    if (m === 'deal') p.dealt = true;
    draw(s, e.c);
    const f = m === 'forced' ? r.forced[0] : null;
    if (f) f.left--;
    log(s, { kind: 'card', who: i, card: e.c, via: m, adv, forcedLeft: f ? f.left : undefined });
    give(s, i, e.c, !!f);
    if (r.ended) return true;
    if (f && r.forced[0] === f && (f.left <= 0 || !active(p))) finishForced(s);
    log(s, { kind: 'pts', who: i, pts: score(p) });
    advance(s);
    return true;
  }
  return false;
}

export function replay(names, events) {
  const s = newGame(names);
  for (const e of events) apply(s, e);
  return s;
}

// Cards lying on the table now (to check that no card got lost).
export function inPlay(s) {
  const o = zero();
  if (!s.round.ended) {
    for (const p of s.round.ps) for (const c of [...p.cards, ...p.deferred]) o[c]++;
    for (const it of s.round.pending) o[it.card]++;
  }
  return o;
}

const pct = (x) => Math.round(x * 100) + '%';
const REC = { take: 'hit', stop: 'stay', edge: 'no difference' };
// Log lines for the game review.
export function logLines(s) {
  const N = (i) => s.names[i];
  const out = [];
  let pendingPts = null;
  for (const e of s.log) {
    const R = 'R' + e.round + ' · ';
    switch (e.kind) {
      case 'card': {
        let how = e.via === 'deal' ? 'deal' : e.via === 'forced' ? `Flip Three (${e.forcedLeft} left)` : 'hit';
        let tail = '';
        if (e.adv) tail = ` [risk ${pct(e.adv.risk)}, expected ${e.adv.ev >= 0 ? '+' : ''}${e.adv.ev.toFixed(1)}, advice: ${REC[e.adv.rec]}${e.adv.rec === 'stop' ? ' ✗ ignored' : ''}]`;
        pendingPts = { text: `${R}${N(e.who)}: ${how} ${cardName(e.card)}${tail}`, who: e.who };
        out.push(pendingPts);
        break;
      }
      case 'pts': if (pendingPts && pendingPts.who === e.who) pendingPts.text += ` → ${e.pts}`; pendingPts = null; break;
      case 'stay': out.push({ text: `${R}${N(e.who)}: STAY with ${e.pts} [risk was ${pct(e.adv.risk)}, advice: ${REC[e.adv.rec]}${e.adv.rec === 'take' ? ' ✗ ignored' : ''}]` }); break;
      case 'bust': out.push({ text: `${R}💥 ${N(e.who)} busted - second ${e.card}`, bad: true }); break;
      case 'saved': out.push({ text: `${R}🛟 ${N(e.who)}: Second Chance saved them from a second ${e.card}` }); break;
      case 'flip7': out.push({ text: `${R}🎉 ${N(e.who)}: FLIP 7! +${FLIP7_BONUS}`, good: true }); break;
      case 'target': out.push({ text: `${R}${N(e.who)} → ${cardName(e.card)} → ${e.to === e.who ? 'self' : N(e.to)}` }); break;
      case 'lost': out.push({ text: `${R}${cardName(e.card)} (${N(e.who)}) went to the discard pile` }); break;
      case 'reshuffle': out.push({ text: `${R}🔀 discard pile shuffled into the deck${e.auto ? ' (the deck ran out)' : ''}` }); break;
      case 'warn': out.push({ text: `${R}⚠ the ${cardName(e.card)} card was no longer in the deck - check`, bad: true }); break;
      case 'end': out.push({ text: `${R}RESULT: ` + s.names.map((n, i) => `${n} +${e.scores[i]} = ${e.totals[i]}`).join(', '), head: true }); break;
    }
  }
  return out;
}

// Summary for the review: how often the advice was followed and how it ended.
export function stats(s) {
  const per = s.names.map(() => ({ decisions: 0, followed: 0, busts: 0, bustsAgainst: 0, flip7: 0, stays: 0 }));
  let lastAdv = null;
  for (const e of s.log) {
    if ((e.kind === 'card' && e.adv) || e.kind === 'stay') {
      const st = per[e.who]; st.decisions++;
      const took = e.kind === 'card';
      if (e.kind === 'stay') st.stays++;
      if (e.adv.rec === 'edge' || (took ? e.adv.rec === 'take' : e.adv.rec === 'stop')) st.followed++;
      lastAdv = took ? { who: e.who, rec: e.adv.rec } : null;
    } else if (e.kind === 'bust') {
      per[e.who].busts++;
      if (lastAdv && lastAdv.who === e.who && lastAdv.rec === 'stop') per[e.who].bustsAgainst++;
    } else if (e.kind === 'flip7') per[e.who].flip7++;
    if (e.kind === 'card' && !e.adv) lastAdv = null;
  }
  return per;
}

// Deck in the phone: a random card from what is really left (like the top card of a shuffled deck).
// The deck is empty: take from the discard pile (it is shuffled when taken).
export function randomCard(s, rnd = Math.random) {
  const src = count(s.deck) > 0 ? s.deck : s.discard;
  const T = count(src);
  if (!T) return null;
  let x = Math.floor(rnd() * T);
  for (const c of ALL) { x -= src[c] || 0; if (x < 0) return c; }
  return null;
}
export function canDraw(s, c) { const src = count(s.deck) > 0 ? s.deck : s.discard; return (src[c] || 0) > 0; }
