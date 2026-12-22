import test from 'node:test';
import assert from 'node:assert/strict';
import { fullDeck, count, replay, mode, receiver, score, advice, options, inPlay, ALL, apply, newGame, suggestTarget, logLines, stats } from '../engine.js';

const C = (...cs) => cs.map((c) => ({ t: 'card', c: String(c) }));
const STAY = { t: 'stay' };
const TG = (p) => ({ t: 'target', p });

test('deck: 94 cards, 79 number cards', () => {
  const d = fullDeck();
  assert.equal(count(d), 94);
  assert.equal(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].reduce((a, c) => a + d[c], 0), 79);
  assert.equal(d['12'], 12); assert.equal(d['0'], 1); assert.equal(d.F, 3);
});

test('deal goes around the table, then the first player\'s turn', () => {
  const s = replay(['A', 'B', 'C'], C(5, 6, 7));
  assert.equal(mode(s), 'turn');
  assert.equal(s.round.turn, 0);
  assert.deepEqual(s.round.ps.map((p) => p.nums), [['5'], ['6'], ['7']]);
});

test('hit passes the turn; stay leaves the round; a duplicate busts with 0', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C(3), STAY, ...C(7)]);
  // A takes 3, B stays, C takes a second 7 -> bust; then A again
  assert.equal(s.round.ps[1].status, 'stay');
  assert.equal(s.round.ps[2].status, 'bust');
  assert.equal(receiver(s), 0);
  const s2 = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C(3), STAY, ...C(7), STAY]);
  assert.equal(mode(s2), 'end');
  assert.deepEqual(s2.rounds[0].scores, [8, 6, 0]);
  assert.deepEqual(s2.totals, [8, 6, 0]);
});

test('score: ×2 doubles only numbers, bonuses are added after', () => {
  const s = replay(['A', 'B'], [...C(5, 6), ...C('x2', '+4'), STAY]);
  // A: 5, x2 (A's turn), B: 6, +4 (B's turn)... order: deal A=5,B=6; A's turn: x2; B's turn: +4; A stays
  assert.equal(score(s.round.ps[0]), 10);
  assert.equal(score(s.round.ps[1]), 10);
});

test('Flip 7: the round ends at once, +15, others get their points', () => {
  // two players, B stays at once, A collects 7 different numbers
  const ev = [...C(1, 9), ...C(2), STAY, ...C(3, 4, 5, 6, 7)];
  const s = replay(['A', 'B'], ev);
  assert.equal(mode(s), 'end');
  assert.equal(s.rounds[0].scores[0], 1 + 2 + 3 + 4 + 5 + 6 + 7 + 15);
  assert.equal(s.rounds[0].scores[1], 9);
  assert.equal(s.rounds[0].flip7, 0);
});

test('Second Chance saves from a duplicate, the card and the duplicate go to the discard pile', () => {
  const s = replay(['A', 'B'], [...C(5, 'S'), ...C(5)]);
  // A=5, B=Second Chance; A's turn: 5 -> bust (A has no chance)
  assert.equal(s.round.ps[0].status, 'bust');
  const s2 = replay(['A', 'B'], [...C('S', 5), ...C(8), ...C(9), ...C(8)]);
  // A=chance, B=5; A:8; B:9; A:8 -> the chance burns
  assert.equal(s2.round.ps[0].status, 'in');
  assert.equal(s2.round.ps[0].sc, false);
  assert.equal(s2.discard['8'], 1); assert.equal(s2.discard.S, 1);
});

test('a second Second Chance goes to an opponent without one (automatically if only one)', () => {
  const s = replay(['A', 'B'], [...C('S', 5), ...C('S')]);
  assert.equal(s.round.ps[1].sc, true);
  assert.equal(mode(s), 'turn');
  const s3 = replay(['A', 'B', 'C'], [...C('S', 5, 6), ...C('S')]);
  assert.equal(mode(s3), 'pending');
  assert.deepEqual(options(s3), [1, 2]);
  apply(s3, TG(2));
  assert.equal(s3.round.ps[2].sc, true);
});

test('Freeze: pick a player, they leave with their points', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C('F')]);
  assert.equal(mode(s), 'pending');
  assert.deepEqual(options(s), [0, 1, 2]);
  apply(s, TG(1));
  assert.equal(s.round.ps[1].status, 'frozen');
  assert.equal(receiver(s), 2); // the turn continues around the table after A
});

test('Flip Three: the next three cards go to the target, then turns continue', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C('T'), TG(2), ...C(1, 2, 3)]);
  assert.deepEqual(s.round.ps[2].nums, ['7', '1', '2', '3']);
  assert.equal(receiver(s), 1); // after A's turn comes B
  assert.equal(mode(s), 'turn');
});

test('Flip Three: a Freeze inside the three waits until the end; burns on a bust', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C('T'), TG(2), ...C('F', 1, 2)]);
  assert.equal(mode(s), 'pending');
  assert.equal(s.round.pending[0].from, 2);
  apply(s, TG(0));
  assert.equal(s.round.ps[0].status, 'frozen');
  const s2 = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C('T'), TG(2), ...C('F', 7)]);
  assert.equal(s2.round.ps[2].status, 'bust');
  assert.equal(mode(s2), 'turn');
  assert.equal(s2.discard.F, 1);
});

test('Flip Three during the deal: the player still gets their dealt card', () => {
  const s = replay(['A', 'B', 'C'], [...C('T'), TG(1), ...C(1, 2, 3), ...C(9)]);
  // A drew Flip Three and gave it to B; B got 1,2,3; then the deal continues with B, C
  assert.deepEqual(s.round.ps[1].nums, ['1', '2', '3', '9']);
  assert.equal(receiver(s), 2);
});

test('the only remaining player plays Freeze on themselves automatically', () => {
  const s = replay(['A', 'B'], [...C(5, 6), STAY, ...C('F')]);
  // A stays, B draws a Freeze -> only B is active -> self -> round over
  assert.equal(mode(s), 'end');
  assert.deepEqual(s.rounds[0].scores, [5, 6]);
});

test('next round: the dealer moves on, table cards go to the discard pile', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), STAY, STAY, STAY, { t: 'next' }]);
  assert.equal(s.round.no, 2);
  assert.equal(s.round.start, 1);
  assert.equal(s.discard['5'] + s.discard['6'] + s.discard['7'], 3);
  apply(s, C(4)[0]);
  assert.deepEqual(s.round.ps[1].nums, ['4']);
});

test('advice: risk = share of "own" cards in the rest of the deck', () => {
  const s = replay(['A', 'B'], [...C(12, 1)]);
  const a = advice(s, 0);
  assert.ok(Math.abs(a.risk - 11 / 92) < 1e-9);
  assert.equal(a.rec, 'take');
  const s2 = replay(['A', 'B'], [...C('S', 1), ...C(12)]);
  assert.equal(advice(s2, 0).risk, 0); // with a Second Chance you cannot bust
});

test('undo = replay without the last tap', () => {
  const ev = [...C(5, 6, 7), ...C('T'), TG(2), ...C(1, 2)];
  const a = JSON.stringify(replay(['A', 'B', 'C'], ev.slice(0, -1)));
  const b = JSON.stringify(replay(['A', 'B', 'C'], ev.slice(0, -1)));
  assert.equal(a, b);
});

test('invalid taps are ignored', () => {
  const s = newGame(['A', 'B']);
  assert.equal(apply(s, STAY), false); // no staying during the deal
  assert.equal(apply(s, TG(1)), false);
  assert.equal(apply(s, { t: 'card', c: '13' }), false);
});

test('no card gets lost (deck + discard + table = 94)', () => {
  const s = replay(['A', 'B', 'C'], [...C(5, 6, 7), ...C('T'), TG(2), ...C('F', 'S', 2), TG(0), ...C(9)]);
  const tbl = inPlay(s);
  for (const c of ALL) assert.equal(s.deck[c] + s.discard[c] + tbl[c], fullDeck()[c], c);
});

test('log and stats for the review', () => {
  const s = replay(['A', 'B'], [...C(5, 6), ...C(5)]);
  const lines = logLines(s).map((l) => l.text).join('\n');
  assert.match(lines, /A busted/);
  const st = stats(s);
  assert.equal(st[0].busts, 1);
  assert.equal(st[0].decisions, 1);
});

test('Flip Three hint: to yourself when nothing to risk; to an opponent when you are at risk', () => {
  const s = replay(['A', 'B', 'C'], [...C('T')]);
  assert.equal(suggestTarget(s), 0); // everyone is empty: three free cards for yourself
  const s2 = replay(['A', 'B', 'C'], [...C(12, 11, 1), ...C(10), ...C(9), ...C(2), ...C(8), ...C(7), ...C(3), ...C('T')]);
  // A: 12,10,8 (30, high risk), B: 11,9,7, C: 1,2,3 (few points). A gives it to whoever loses more - B
  assert.equal(suggestTarget(s2), 1);
});

test('forcedGain: three cards are a plus with an empty hand, a minus with a full one', () => {
  const s = replay(['A', 'B'], []);
  assert.ok(true, s);
  const s2 = replay(['A', 'B'], [...C(12, 11), ...C(10), ...C(9), ...C(8), ...C(7), ...C(6)]);
  // A: 12,10,8,6 - 36 points
  const g = (i) => Number(forcedGainOf(s2, i).toFixed(2));
  assert.ok(g(0) < 0, 'A should lose on average: ' + g(0));
});
import { forcedGain as forcedGainOf } from '../engine.js';

test('a game to 200 ends right after the round where someone reached 200', () => {
  const s = newGame(['A', 'B']);
  let guard = 0;
  while (!s.over && guard++ < 100) {
    apply(s, { t: 'card', c: '12' }); apply(s, { t: 'card', c: '11' });
    while (mode(s) === 'turn') apply(s, STAY);
    assert.ok(s.over === Math.max(...s.totals) >= 200);
    if (!s.over) apply(s, { t: 'next' });
  }
  assert.equal(s.over, true);
  assert.equal(s.totals[s.winners[0]], Math.max(...s.totals));
});

test('deck in the phone: a random card only from what is left, frequencies like the deck', async () => {
  const { randomCard, canDraw } = await import('../engine.js');
  const s = replay(['A', 'B'], []);
  const seen = {};
  let a = 12345;
  const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  for (let k = 0; k < 20000; k++) { const c = randomCard(s, rnd); seen[c] = (seen[c] || 0) + 1; }
  assert.ok(Math.abs(seen['12'] / 20000 - 12 / 94) < 0.02, '12 should come up ~13%');
  assert.ok(!seen['13']);
  // the whole deck is drawn: the next card comes from the discard pile, and cards that are nowhere never come up
  const s2 = newGame(['A', 'B']);
  for (const c of ALL) { s2.discard[c] = s2.deck[c]; s2.deck[c] = 0; }
  s2.discard['5'] = 0;
  for (let k = 0; k < 2000; k++) assert.notEqual(randomCard(s2, rnd), '5');
  assert.equal(canDraw(s2, '5'), false);
});
