// Simulator: a real shuffled deck, players with different strategies "press buttons" in the engine.
// After every tap we check: no cards get lost, the engine's deck matches the real one,
// points = sum of rounds, the game ends at 200. At the end, the win rate of each strategy.
// Run: node tests/simulate.mjs [games] [seed]
import { newGame, apply, mode, receiver, advice, options, suggestTarget, inPlay, fullDeck, ALL, count, logLines, stats } from '../engine.js';
import fs from 'fs';

const GAMES = +(process.argv[2] || 400);
let seed = +(process.argv[3] || 7);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fromCounts = (o) => shuffle(Object.entries(o).flatMap(([c, k]) => Array(k).fill(c)));

const STRATS = {
  'follows advice': (a) => a.rec !== 'stop',
  'careful (stop at risk ≥ 20%)': (a, s, i) => s.round.ps[i].nums.length === 0 || a.risk < 0.2,
  'bold (stop at risk ≥ 40%)': (a, s, i) => s.round.ps[i].nums.length === 0 || a.risk < 0.4,
  'up to 25 points': (a, s, i) => advice(s, i) && scoreOf(s, i) < 25,
  'random': () => rnd() < 0.6,
};
import { score } from '../engine.js';
const scoreOf = (s, i) => score(s.round.ps[i]);

const names = Object.keys(STRATS);
const wins = Object.fromEntries(names.map((n) => [n, 0]));
const played = Object.fromEntries(names.map((n) => [n, 0]));
let events = 0, rounds = 0, flip7 = 0, busts = 0, reshuffles = 0, problems = 0, longest = 0;
const samples = [];

function check(cond, msg, s) { if (!cond) { problems++; if (problems < 10) console.log('ERROR:', msg, 'round', s.round.no); } }

for (let g = 0; g < GAMES; g++) {
  const n = 3 + Math.floor(rnd() * 4); // 3-6 players
  const seats = shuffle([...names]).concat(shuffle([...names])).slice(0, n);
  const s = newGame(seats);
  let deck = fromCounts(fullDeck());
  const evs = [];
  let guard = 0;
  while (!s.over && guard++ < 5000) {
    const m = mode(s);
    let e;
    if (m === 'end') e = { t: 'next' };
    else if (m === 'pending') {
      const o = options(s);
      e = { t: 'target', p: STRATS[seats[s.round.pending[0].from]] === STRATS['random'] ? o[Math.floor(rnd() * o.length)] : suggestTarget(s) };
    } else if (m === 'turn' && !STRATS[seats[receiver(s)]](advice(s, receiver(s)), s, receiver(s))) e = { t: 'stay' };
    else {
      if (!deck.length) deck = fromCounts(s.discard); // the deck ran out: shuffle the discard pile, like at the table
      e = { t: 'card', c: deck.pop() };
    }
    check(apply(s, e), 'engine rejected a valid tap ' + JSON.stringify(e) + ' in mode ' + m, s);
    evs.push(e); events++;
    // invariants
    const tbl = inPlay(s), full = fullDeck();
    for (const c of ALL) check(s.deck[c] + s.discard[c] + tbl[c] === full[c], 'lost card ' + c, s);
    const real = {}; for (const c of deck) real[c] = (real[c] || 0) + 1;
    if (count(s.deck) > 0) for (const c of ALL) check((real[c] || 0) === s.deck[c], `engine deck mismatch for ${c}: ${s.deck[c]} vs ${real[c] || 0}`, s);
    if (!s.round.ended) for (const p of s.round.ps) check(p.status === 'bust' || new Set(p.nums).size === p.nums.length, 'duplicate in hand without a bust', s);
  }
  check(s.over, 'game did not end', s);
  check(s.warnings === 0, 'card warnings: ' + s.warnings, s);
  for (let i = 0; i < n; i++) check(s.rounds.reduce((a, r) => a + r.scores[i], 0) === s.totals[i], 'total is not the sum of rounds', s);
  check(Math.max(...s.totals) >= 200, 'win without 200', s);
  check(s.rounds.slice(0, -1).every((r) => Math.max(...r.totals) < 200), 'game did not end at 200', s);
  rounds += s.rounds.length; longest = Math.max(longest, s.rounds.length);
  flip7 += s.rounds.filter((r) => r.flip7 >= 0).length;
  busts += s.log.filter((e) => e.kind === 'bust').length;
  reshuffles += s.log.filter((e) => e.kind === 'reshuffle').length;
  for (const i of seats.keys()) played[seats[i]]++;
  for (const w of s.winners) wins[seats[w]] += 1 / s.winners.length;
  if (samples.length < 2 && n === 4) samples.push({ seats, s, evs });
}

console.log(`Games played: ${GAMES}, taps: ${events}, rounds: ${rounds} (average ${(rounds / GAMES).toFixed(1)}, max ${longest})`);
console.log(`Flip 7: ${flip7} times, busts: ${busts}, deck reshuffled: ${reshuffles} times`);
console.log('Win rate by strategy (fair share = 1/number of players at the table):');
for (const k of names.sort((a, b) => wins[b] / played[b] - wins[a] / played[a])) console.log(`  ${(100 * wins[k] / played[k]).toFixed(1).padStart(5)}%  ${k}  (${played[k]} seats)`);
console.log(problems ? `PROBLEMS: ${problems}` : 'Checks passed: no cards lost, deck matches, scores add up, game ends at 200.');

const out = new URL('./sample-games.txt', import.meta.url);
fs.writeFileSync(out, samples.map(({ seats, s }) => {
  const st = stats(s);
  return `GAME: ${seats.join(', ')}\nWinner: ${s.winners.map((w) => seats[w]).join(', ')} (${s.totals.join(' / ')})\n` +
    st.map((x, i) => `  ${seats[i]}: decisions ${x.decisions}, followed advice ${x.followed}, busts ${x.busts}, Flip 7: ${x.flip7}`).join('\n') + '\n\n' +
    logLines(s).map((l) => l.text).join('\n');
}).join('\n\n==========\n\n'));
console.log('Sample logs of two games: tests/sample-games.txt');
process.exitCode = problems ? 1 : 0;
