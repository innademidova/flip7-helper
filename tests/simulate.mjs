// Эмулятор: настоящая перемешанная колода, игроки с разными стратегиями «жмут кнопки» в движок.
// После каждого нажатия проверяем: карты не теряются, колода движка совпадает с настоящей,
// очки = сумма раундов, игра кончается на 200. В конце — у кого какой процент побед.
// Запуск: node tests/simulate.mjs [партий] [seed]
import { newGame, apply, mode, receiver, advice, options, suggestTarget, inPlay, fullDeck, ALL, count, logLines, stats } from '../engine.js';
import fs from 'fs';

const GAMES = +(process.argv[2] || 400);
let seed = +(process.argv[3] || 7);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fromCounts = (o) => shuffle(Object.entries(o).flatMap(([c, k]) => Array(k).fill(c)));

const STRATS = {
  'по совету': (a) => a.rec !== 'stop',
  'осторожный (стоп при риске ≥ 20%)': (a, s, i) => s.round.ps[i].nums.length === 0 || a.risk < 0.2,
  'смелый (стоп при риске ≥ 40%)': (a, s, i) => s.round.ps[i].nums.length === 0 || a.risk < 0.4,
  'до 25 очков': (a, s, i) => advice(s, i) && scoreOf(s, i) < 25,
  'случайный': () => rnd() < 0.6,
};
import { score } from '../engine.js';
const scoreOf = (s, i) => score(s.round.ps[i]);

const names = Object.keys(STRATS);
const wins = Object.fromEntries(names.map((n) => [n, 0]));
const played = Object.fromEntries(names.map((n) => [n, 0]));
let events = 0, rounds = 0, flip7 = 0, busts = 0, reshuffles = 0, problems = 0, longest = 0;
const samples = [];

function check(cond, msg, s) { if (!cond) { problems++; if (problems < 10) console.log('ОШИБКА:', msg, 'раунд', s.round.no); } }

for (let g = 0; g < GAMES; g++) {
  const n = 3 + Math.floor(rnd() * 4); // 3–6 игроков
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
      e = { t: 'target', p: STRATS[seats[s.round.pending[0].from]] === STRATS['случайный'] ? o[Math.floor(rnd() * o.length)] : suggestTarget(s) };
    } else if (m === 'turn' && !STRATS[seats[receiver(s)]](advice(s, receiver(s)), s, receiver(s))) e = { t: 'stay' };
    else {
      if (!deck.length) deck = fromCounts(s.discard); // колода кончилась — мешаем сброс, как за столом
      e = { t: 'card', c: deck.pop() };
    }
    check(apply(s, e), 'движок отверг допустимое нажатие ' + JSON.stringify(e) + ' в режиме ' + m, s);
    evs.push(e); events++;
    // инварианты
    const tbl = inPlay(s), full = fullDeck();
    for (const c of ALL) check(s.deck[c] + s.discard[c] + tbl[c] === full[c], 'потерялась карта ' + c, s);
    const real = {}; for (const c of deck) real[c] = (real[c] || 0) + 1;
    if (count(s.deck) > 0) for (const c of ALL) check((real[c] || 0) === s.deck[c], `колода движка не совпала по ${c}: ${s.deck[c]} vs ${real[c] || 0}`, s);
    if (!s.round.ended) for (const p of s.round.ps) check(p.status === 'bust' || new Set(p.nums).size === p.nums.length, 'повтор в руке без вылета', s);
  }
  check(s.over, 'игра не закончилась', s);
  check(s.warnings === 0, 'предупреждения о картах: ' + s.warnings, s);
  for (let i = 0; i < n; i++) check(s.rounds.reduce((a, r) => a + r.scores[i], 0) === s.totals[i], 'итог не равен сумме раундов', s);
  check(Math.max(...s.totals) >= 200, 'победа без 200', s);
  check(s.rounds.slice(0, -1).every((r) => Math.max(...r.totals) < 200), 'игра не закончилась на 200', s);
  rounds += s.rounds.length; longest = Math.max(longest, s.rounds.length);
  flip7 += s.rounds.filter((r) => r.flip7 >= 0).length;
  busts += s.log.filter((e) => e.kind === 'bust').length;
  reshuffles += s.log.filter((e) => e.kind === 'reshuffle').length;
  for (const i of seats.keys()) played[seats[i]]++;
  for (const w of s.winners) wins[seats[w]] += 1 / s.winners.length;
  if (samples.length < 2 && n === 4) samples.push({ seats, s, evs });
}

console.log(`Сыграно партий: ${GAMES}, нажатий: ${events}, раундов: ${rounds} (в среднем ${(rounds / GAMES).toFixed(1)}, максимум ${longest})`);
console.log(`Flip 7: ${flip7} раз, вылетов: ${busts}, колода перемешивалась: ${reshuffles} раз`);
console.log('Процент побед по стратегиям (честная доля = 1/число игроков за столом):');
for (const k of names.sort((a, b) => wins[b] / played[b] - wins[a] / played[a])) console.log(`  ${(100 * wins[k] / played[k]).toFixed(1).padStart(5)}%  ${k}  (${played[k]} мест)`);
console.log(problems ? `ПРОБЛЕМ: ${problems}` : 'Проверки пройдены: карты не теряются, колода совпадает, счёт сходится, конец игры на 200.');

const out = new URL('./sample-games.txt', import.meta.url);
fs.writeFileSync(out, samples.map(({ seats, s }) => {
  const st = stats(s);
  return `ИГРА: ${seats.join(', ')}\nПобедил: ${s.winners.map((w) => seats[w]).join(', ')} (${s.totals.join(' / ')})\n` +
    st.map((x, i) => `  ${seats[i]}: решений ${x.decisions}, по совету ${x.followed}, вылетов ${x.busts}, Flip 7: ${x.flip7}`).join('\n') + '\n\n' +
    logLines(s).map((l) => l.text).join('\n');
}).join('\n\n==========\n\n'));
console.log('Пример логов двух партий: tests/sample-games.txt');
process.exitCode = problems ? 1 : 0;
