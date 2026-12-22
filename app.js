import * as E from './engine.js';

// ---------- storage (on the phone only) ----------
const KEY = 'flip7.v1';
let S = load();
function load() {
  if (location.search.includes('reset')) { try { localStorage.removeItem(KEY); } catch (e) { console.warn('flip7: cannot clear', e); } history.replaceState(null, '', location.pathname); }
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.games)) return d; } catch (e) { console.warn('flip7: cannot read data', e); }
  return { games: [], current: null, lastNames: [] };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('flip7: cannot save', e); toast('Could not save: phone storage is full', 'bad'); }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const find = (id) => S.games.find((g) => g.id === id);

// ---------- small helpers ----------
const $app = document.getElementById('app');
const $layer = document.getElementById('layer');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pct = (x) => Math.round(x * 100) + '%';
const sign = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1);
const buzz = (ms = 12) => { try { navigator.vibrate?.(ms); } catch (e) { /* no vibration, that is fine */ } };
let toastT = null;
function toast(text, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = 'show ' + kind;
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2600);
}
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
const fmtDate = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const CARD = { F: '❄ Freeze', T: '⤵ Flip Three', S: '♥ Second Chance', x2: '×2' };
const cname = (c) => CARD[c] || c;

// ---------- screens ----------
function route() {
  closeLayer();
  const h = location.hash || '#/';
  let m;
  if ((m = h.match(/^#\/g\/(.+)$/))) return gameView(m[1]);
  if ((m = h.match(/^#\/h\/(.+)$/))) return historyView(m[1]);
  if (h === '#/new') return newView();
  return homeView();
}

function homeView() {
  releaseWake();
  $app.oninput = null;
  $app.onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); };
  const cur = S.current && find(S.current);
  const list = [...S.games].sort((a, b) => b.updated - a.updated);
  $app.innerHTML = `<div class="page">
    <h1><span class="logo">7</span> Flip 7 <small>helper</small></h1>
    ${cur && !cur.done ? `<button class="big primary" data-go="#/g/${cur.id}">▶ Continue<small>${esc(cur.names.join(', '))}</small></button>` : ''}
    <button class="big ${cur && !cur.done ? '' : 'primary'}" data-go="#/new">＋ New game</button>
    <div class="howto">
      <b>How to use</b>
      <p><b>📱 Phone draws</b> - no cards needed: the phone is the dealer, tap "Deal" / "Hit" and see the card.</p>
      <p><b>🃏 Real deck</b> - draw cards as usual and tap on screen which one came. The app knows whose it is: the deal, turns in order, "Flip Three".</p>
      <p>Decided not to take more - tap <b>✋ Stay</b>. Action card - pick who gets it. Points, busts, Flip 7 and probabilities are calculated for you.</p>
      <p>Advice: <span class="pill take">HIT</span> <span class="pill edge">50/50</span> <span class="pill stop">STAY</span> - based on how much you gain or lose on average if you take another card.</p>
    </div>
    ${list.length ? `<h2>Game history</h2><div class="list">${list.map((g) => {
      const s = E.replay(g.names, g.events);
      const lead = s.totals.indexOf(Math.max(...s.totals));
      return `<button class="item" data-go="#/h/${g.id}"><span><b>${esc(g.names.join(', '))}</b><small>${fmtDate(g.created)} · rounds ${s.rounds.length}</small></span><span class="r">${s.over ? '🏆 ' + esc(s.winners.map((w) => g.names[w]).join(', ')) : 'in progress'}<small>${s.totals[lead] || 0}</small></span></button>`;
    }).join('')}</div>` : ''}
    <p class="foot">Works offline. Everything is stored only on this phone.</p>
  </div>`;
}

function newView() {
  releaseWake();
  let names = S.lastNames.length ? [...S.lastNames] : ['', '', ''];
  let phone = S.lastPhone ?? true;
  const draw = () => {
    $app.innerHTML = `<div class="page">
      <div class="top"><button class="ib" data-go="#/">←</button><h1>Who is playing?</h1></div>
      <p class="hint">In turn order, starting with whoever gets the first card. The dealer is last in the list; the deal then passes around the table.</p>
      <div class="names">${names.map((n, i) => `<div class="nm"><span class="no">${i + 1}</span><input value="${esc(n)}" placeholder="Player ${i + 1}" data-i="${i}" autocomplete="off" enterkeyhint="next"><button class="ib x" data-del="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
      ${names.length < 18 ? '<button class="big ghost" data-add>＋ Another player</button>' : ''}
      <h2>Cards</h2>
      <div class="seg"><button class="${phone ? 'on' : ''}" data-phone="1">📱 Phone draws<small>deck in the phone, no cards needed</small></button><button class="${phone ? '' : 'on'}" data-phone="0">🃏 Real deck<small>tap which card came</small></button></div>
      <button class="big primary" data-start>Start game</button>
    </div>`;
  };
  draw();
  $app.oninput = (e) => { if (e.target.dataset.i != null) names[+e.target.dataset.i] = e.target.value; };
  $app.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    if (b.dataset.phone != null) { phone = b.dataset.phone === '1'; draw(); return; }
    if (b.hasAttribute('data-add')) { names.push(''); draw(); $app.querySelectorAll('input')[names.length - 1].focus(); }
    if (b.dataset.del != null) { if (names.length > 2) { names.splice(+b.dataset.del, 1); draw(); } else toast('At least 2 players are needed'); }
    if (b.hasAttribute('data-start')) {
      const list = names.map((n, i) => n.trim() || 'Player ' + (i + 1));
      S.lastPhone = phone;
      startGame(list, phone);
    }
  };
}

function startGame(names, phone = S.lastPhone ?? true) {
  const g = { id: uid(), names, events: [], created: Date.now(), updated: Date.now(), done: false, phone, future: [] };
  S.games.push(g); S.current = g.id; S.lastNames = names; save();
  go('#/g/' + g.id);
}

// ---------- game ----------
let G = null; // {g, s}
function gameView(id) {
  const g = find(id);
  if (!g) return go('#/');
  S.current = id; save();
  G = { g, s: E.replay(g.names, g.events) };
  holdWake();
  $app.onclick = onGameClick; $app.oninput = null;
  renderGame();
}

function push(e) {
  const { g, s } = G;
  const before = s.log.length;
  if (!E.apply(s, e)) { buzz(60); return; }
  g.events.push(e); g.updated = Date.now(); g.done = s.over; save();
  buzz();
  announce(s.log.slice(before));
  renderGame();
}

function undo() {
  const { g } = G;
  if (!g.events.length) return toast('Nothing to undo');
  const e = g.events.pop(); g.done = false; g.updated = Date.now();
  if (g.phone && e.t === 'card') (g.future ||= []).unshift(e.c); // the card goes back on top of the deck, so the same one comes next
  save();
  G.s = E.replay(g.names, g.events);
  toast('Undone: ' + (e.t === 'card' ? cname(e.c) : e.t === 'stay' ? 'stay' : e.t === 'target' ? 'target choice' : e.t === 'next' ? 'new round' : 'shuffle'));
  renderGame();
}

let fresh = false;
function drawFromPhone() {
  const { g, s } = G;
  g.future ||= [];
  let c = g.future.shift();
  if (c && !E.canDraw(s, c)) { g.future = []; c = null; }
  if (!c) c = E.randomCard(s, rand);
  if (!c) return toast('Deck and discard pile are empty', 'bad');
  fresh = true;
  push({ t: 'card', c });
}
const rand = () => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { console.warn('flip7: crypto unavailable', e); return Math.random(); } };

function announce(entries) {
  const N = (i) => G.g.names[i];
  for (const e of entries) {
    if (e.kind === 'bust') { toast(`💥 ${N(e.who)} busts - second ${e.card}. Zero this round`, 'bad'); buzz([80, 40, 80]); }
    else if (e.kind === 'saved') toast(`🛟 ${N(e.who)}: Second Chance saved them from a second ${e.card}`, 'good');
    else if (e.kind === 'flip7') { toast(`🎉 FLIP 7 for ${N(e.who)}! +15`, 'good'); buzz([40, 30, 40, 30, 120]); }
    else if (e.kind === 'warn') toast(`⚠ The "${cname(e.card)}" card should not be in the deck any more. Mistake? Tap "Back"`, 'bad');
    else if (e.kind === 'reshuffle' && e.auto) toast('🔀 The deck ran out - shuffle the discard pile');
    else if (e.kind === 'lost') toast(`${cname(e.card)} goes to the discard pile`);
  }
}

function hand(p) {
  const nums = [...p.nums].sort((a, b) => a - b).map((n) => `<span class="cd n">${n}</span>`);
  const mods = p.mods.map((m) => `<span class="cd m">+${m}</span>`);
  if (p.x2) mods.unshift('<span class="cd m">×2</span>');
  if (p.sc) mods.push('<span class="cd s">♥</span>');
  return nums.concat(mods).join('') || '<span class="empty">no cards</span>';
}

const STATUS = { stay: '✋', frozen: '❄', bust: '💥', in: '' };

function renderGame() {
  const { g, s } = G;
  const r = s.round, m = E.mode(s), rc = E.receiver(s);
  const who = rc >= 0 ? rc : m === 'pending' ? r.pending[0].from : -1;
  const p = who >= 0 ? r.ps[who] : null;
  const adv = p ? E.advice(s, who) : null;
  const deckLeft = E.count(s.deck);
  let ctx = '';
  if (m === 'deal') ctx = g.phone ? 'dealing' : 'dealing - which card came?';
  else if (m === 'turn') ctx = 'turn: hit or stay?';
  else if (m === 'forced') ctx = `Flip Three - card ${4 - r.forced[0].left} of 3`;
  else if (m === 'pending') ctx = 'choosing who gets the card';

  let advHtml = '';
  if (p && m === 'turn') {
    const word = { take: 'HIT', stop: 'STAY', edge: '50 / 50' }[adv.rec];
    advHtml = `<div class="adv ${adv.rec}"><b>${word}</b><span>${adv.sc ? 'no bust risk: you have ♥' : 'risk <big>' + pct(adv.risk) + '</big>'}<br>${p.nums.length ? 'hit: ' + sign(adv.ev) + ' pts on average' : 'empty hand'}${adv.why && adv.rec !== 'take' ? '<br>' + adv.why : ''}</span></div>`;
  } else if (p && (m === 'deal' || m === 'forced')) {
    advHtml = `<div class="adv info"><b>${m === 'deal' ? 'DEAL' : 'FLIP 3'}</b><span>no choice<br>${p.nums.length ? 'risk ' + pct(adv.risk) : ''}</span></div>`;
  }
  const dup = new Set(p && p.status === 'in' ? p.nums : []);
  const keyDeck = deckLeft > 0 ? s.deck : s.discard;
  const k = (c, cls, label) => `<button class="k ${cls}${dup.has(c) ? ' dup' : ''}${keyDeck[c] ? '' : ' gone'}" data-c="${c}"${['deal', 'turn', 'forced'].includes(m) ? '' : ' disabled'}><b>${label}</b><i>${keyDeck[c]}</i></button>`;

  $app.innerHTML = `<div class="game">
    <header class="bar">
      <button class="ib" data-act="menu" aria-label="Menu">☰</button>
      <div class="ttl">Round ${r.no}<small>dealer ${esc(g.names[r.dealer])}</small></div>
      <div class="deckc"><b>${deckLeft}</b><small>in deck</small></div>
    </header>
    <div class="strip">${g.names.map((n, i) => `<div class="pl ${i === who ? 'cur' : ''} ${r.ps[i].status}"><b>${STATUS[r.ps[i].status]}${esc(n)}</b><span>${s.totals[i]}<em>${r.ps[i].status === 'bust' ? '+0' : '+' + E.score(r.ps[i])}</em></span></div>`).join('')}</div>
    <section class="now">
      <div class="l">
        <div class="who"><b>${p ? esc(g.names[who]) : '—'}</b>${p ? `<span class="pts">${E.score(p)}</span>` : ''}</div>
        <div class="ctx">${ctx}</div>
        <div class="hand">${p ? hand(p) : ''}</div>
      </div>
      ${advHtml}
    </section>
    ${g.phone ? dealerPad(s, m, who, adv) : `<div class="pad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => k(c, 'n', c)).join('')}
      ${['+2', '+4', '+6', '+8', '+10', 'x2'].map((c) => k(c, 'm', c === 'x2' ? '×2' : c)).join('')}
      ${k('0', 'n z', '0')}
      ${k('F', 'a f', '❄<small>Freeze</small>')}
      ${k('T', 'a t', '⤵3<small>Flip 3</small>')}
      ${k('S', 'a s', '♥<small>2nd chance</small>')}
      <button class="k undo" data-act="undo"><b>↶</b><small>Back</small></button>
      <button class="k stay" data-act="stay"${m === 'turn' ? '' : ' disabled'}><b>✋ STAY</b><small>${m === 'turn' ? esc(g.names[who]) + ' stops' : 'not now'}</small></button>
    </div>`}
  </div>`;
  fresh = false;
  if (m === 'pending') pendingSheet();
  else if (m === 'end' || m === 'over') endSheet();
  else closeLayer();
}

const FACE = { F: ['❄', 'Freeze', 'f'], T: ['⤵3', 'Flip Three', 't'], S: ['♥', 'Second Chance', 's'], x2: ['×2', 'doubles numbers', 'm'] };
function face(c) {
  if (!c) return '<div class="face back"><b>7</b><small>deck shuffled</small></div>';
  const [big, sub, cls] = FACE[c] || (c[0] === '+' ? [c, 'bonus', 'm'] : [c, '', 'n']);
  return `<div class="face ${cls}"><i>${big}</i><b class="${[...big].length > 2 ? 'xl' : [...big].length > 1 ? 'l' : ''}">${big}</b>${sub ? `<small>${sub}</small>` : ''}<i class="br">${big}</i></div>`;
}
function dealerPad(s, m, who, adv) {
  const N = (i) => esc(G.g.names[i]);
  const r = s.round;
  let last = null, note = '';
  for (let j = s.log.length - 1; j >= 0; j--) { const e = s.log[j]; if (e.round !== r.no) break; if (e.kind === 'card') { last = e; break; } }
  if (last) {
    const after = s.log.slice(s.log.indexOf(last) + 1);
    const ev = after.find((e) => ['bust', 'saved', 'flip7'].includes(e.kind) && e.who === last.who);
    note = `${N(last.who)} ${last.via === 'deal' ? 'gets' : 'draws'}: <b>${cname(last.card)}</b>` + (ev ? (ev.kind === 'bust' ? ' - 💥 bust!' : ev.kind === 'saved' ? ' - 🛟 saved by Second Chance' : ' - 🎉 FLIP 7!') : '');
  } else note = 'First card of the round';
  const busy = !['deal', 'turn', 'forced'].includes(m);
  let btns;
  if (m === 'turn') {
    btns = `<button class="dbtn take ${adv && adv.rec === 'take' ? 'hint' : ''}" data-act="draw"><b>🂠 HIT</b><small>${N(who)} draws a card</small></button>
      <button class="dbtn stay ${adv && adv.rec === 'stop' ? 'hint' : ''}" data-act="stay"><b>✋ STAY</b><small>bank ${E.score(r.ps[who])}</small></button>`;
  } else {
    btns = `<button class="dbtn take wide" data-act="draw"${busy ? ' disabled' : ''}><b>🂠 ${m === 'forced' ? 'NEXT CARD' : 'DEAL'}</b><small>${who >= 0 ? 'card for ' + N(who) : ''}</small></button>`;
  }
  return `<div class="dealer">
    <div class="table"><div class="flip ${fresh ? 'fresh' : ''}">${face(last && last.card)}</div><p class="note">${note}</p></div>
    <div class="dbtns">${btns}</div>
    <button class="dundo" data-act="undo">↶ Back</button>
  </div>`;
}

function onGameClick(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.c) return push({ t: 'card', c: b.dataset.c });
  if (b.dataset.act === 'draw') return drawFromPhone();
  const a = b.dataset.act;
  if (a === 'stay') return push({ t: 'stay' });
  if (a === 'undo') return undo();
  if (a === 'menu') return menuSheet();
  if (b.dataset.go) return go(b.dataset.go);
}

// ---------- pop-up sheets ----------
function sheet(html, onClick, cls = '') {
  $layer.innerHTML = `<div class="back"></div><div class="sheet ${cls}">${html}</div>`;
  $layer.className = 'on';
  $layer.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) { if (e.target.classList.contains('back') && cls.includes('closable')) closeLayer(); return; }
    if (b.dataset.act === 'undo') { closeLayer(); return undo(); }
    if (b.dataset.act === 'close') return closeLayer();
    onClick(b);
  };
}
function closeLayer() { $layer.className = ''; $layer.innerHTML = ''; $layer.onclick = null; }

const ABOUT = {
  F: 'Freeze: the player banks their points right away and leaves the round. By the rules you can play it on yourself, like "stay" when the risk is high.',
  T: 'Flip Three: the player must take 3 cards in a row (stops on a bust).',
  S: 'You already have a Second Chance - give this one to an opponent without one.',
};
function pendingSheet() {
  const { g, s } = G;
  const it = s.round.pending[0];
  const opts = E.options(s, it);
  const best = E.suggestTarget(s);
  sheet(`<h2>${esc(g.names[it.from])}: ${cname(it.card)}</h2>
    <p class="hint">${ABOUT[it.card]} Who gets it?</p>
    <div class="targets n${Math.min(opts.length, 6)}">${opts.map((i) => {
      const p = s.round.ps[i], a = E.advice(s, i);
      const extra = it.card === 'T' ? `3 cards: ${sign(E.forcedGain(s, i))}` : `risk ${pct(a.risk)}`;
      return `<button class="tg ${i === best ? 'best' : ''}" data-p="${i}"><b>${i === it.from ? 'Myself' + (it.card === 'F' ? ' <small>(bank points)</small>' : '') : esc(g.names[i])}</b><span>${E.score(p)} pts · ${extra}</span>${i === best ? '<em>★ advice</em>' : ''}</button>`;
    }).join('')}</div>
    <button class="big ghost" data-act="undo">↶ Back (wrong card)</button>`, (b) => {
    if (b.dataset.p != null) push({ t: 'target', p: +b.dataset.p });
  });
}

function endSheet() {
  const { g, s } = G;
  const last = s.rounds[s.rounds.length - 1];
  const order = g.names.map((_, i) => i).sort((a, b) => s.totals[b] - s.totals[a]);
  const title = s.over ? `🏆 ${s.winners.map((w) => esc(g.names[w])).join(' and ')} win!` : `Round ${last.no} over`;
  const sub = last.flip7 >= 0 ? `🎉 FLIP 7 for ${esc(g.names[last.flip7])}` : '';
  sheet(`<h2>${title}</h2>${sub ? `<p class="flip">${sub}</p>` : ''}
    <div class="res">${order.map((i) => `<div class="rr ${s.winners.includes(i) ? 'win' : ''}">
      <b>${esc(g.names[i])}</b><span class="d ${last.scores[i] ? '' : 'zero'}">${last.hands[i].status === 'bust' ? '💥 0' : '+' + last.scores[i]}</span><span class="t">${s.totals[i]}</span>
      <i style="width:${Math.min(100, (s.totals[i] / E.GOAL) * 100)}%"></i></div>`).join('')}</div>
    ${s.over
      ? `<button class="big primary" data-a="again">Another game, same players</button><button class="big" data-a="log">Game review</button><button class="big ghost" data-a="home">Home</button>`
      : `<button class="big primary" data-a="next">Next round ▶</button>`}
    <button class="big ghost" data-act="undo">↶ Back</button>`, (b) => {
    const a = b.dataset.a;
    if (a === 'next') push({ t: 'next' });
    if (a === 'again') startGame(g.names, !!g.phone);
    if (a === 'log') go('#/h/' + g.id);
    if (a === 'home') go('#/');
  });
}

function menuSheet() {
  const { g } = G;
  sheet(`<h2>Menu</h2>
    <button class="big" data-a="log">📜 Log and review of this game</button>
    <button class="big" data-a="mode">${g.phone ? '🃏 Switch to a real deck' : '📱 Let the phone draw the cards'}</button>
    ${g.phone ? '' : '<button class="big" data-a="shuffle">🔀 Shuffled the discard pile into the deck</button>'}
    <button class="big" data-a="home">🏠 Home (the game is saved)</button>
    <button class="big ghost" data-act="close">Close</button>`, (b) => {
    const a = b.dataset.a;
    if (a === 'log') go('#/h/' + g.id);
    if (a === 'mode') { g.phone = !g.phone; g.future = []; save(); closeLayer(); renderGame(); toast(g.phone ? 'Now the phone draws the cards' : 'Now tap the cards from a real deck'); }
    if (a === 'shuffle') { closeLayer(); push({ t: 'shuffle' }); toast('The discard pile is back in the deck'); }
    if (a === 'home') go('#/');
  }, 'closable');
}

// ---------- history and review ----------
function historyView(id) {
  releaseWake();
  const g = find(id);
  if (!g) return go('#/');
  const s = E.replay(g.names, g.events);
  const st = E.stats(s);
  const lines = E.logLines(s);
  const text = () => `Flip 7 · ${fmtDate(g.created)}\nPlayers: ${g.names.join(', ')}\nScore: ${g.names.map((n, i) => n + ' ' + s.totals[i]).join(', ')}\n\n` + lines.map((l) => l.text).join('\n');
  $app.innerHTML = `<div class="page">
    <div class="top"><button class="ib" data-go="#/">←</button><h1>Game review</h1></div>
    <p class="hint">${fmtDate(g.created)} · rounds ${s.rounds.length}${s.over ? ' · 🏆 ' + esc(s.winners.map((w) => g.names[w]).join(', ')) : ' · in progress'}</p>
    ${s.over ? '' : `<button class="big primary" data-go="#/g/${g.id}">▶ Continue game</button>`}
    <div class="tbl"><table><thead><tr><th>R</th>${g.names.map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>
      ${s.rounds.map((r) => `<tr><td>${r.no}</td>${r.scores.map((v, i) => `<td class="${r.hands[i].status === 'bust' ? 'b' : r.flip7 === i ? 'f' : ''}">${r.hands[i].status === 'bust' ? '💥' : v}</td>`).join('')}</tr>`).join('')}
      <tr class="sum"><td>Σ</td>${s.totals.map((v) => `<td>${v}</td>`).join('')}</tr></tbody></table></div>
    <h2>How it went</h2>
    <div class="stats">${g.names.map((n, i) => `<div><b>${esc(n)}</b><span>decisions ${st[i].decisions} · followed advice ${st[i].decisions ? pct(st[i].followed / st[i].decisions) : '—'}</span><span>busts ${st[i].busts}${st[i].bustsAgainst ? ` (against advice ${st[i].bustsAgainst})` : ''} · Flip 7: ${st[i].flip7}</span></div>`).join('')}</div>
    <h2>Move log</h2>
    <div class="actions"><button class="big" data-a="copy">📋 Copy log</button><button class="big ghost" data-a="file">💾 Save file</button></div>
    <div class="log">${lines.map((l) => `<div class="${l.bad ? 'bad' : l.good ? 'good' : l.head ? 'head' : ''}">${esc(l.text)}</div>`).join('') || '<div>nothing yet</div>'}</div>
    <button class="big ghost danger" data-a="del">Delete game</button>
  </div>`;
  $app.oninput = null;
  $app.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    const a = b.dataset.a;
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(text()); toast('Log copied - paste it into a chat'); }
      catch (err) { console.warn('flip7: clipboard unavailable', err); download(); }
    }
    if (a === 'file') download();
    if (a === 'del' && confirm('Delete this game from history?')) { S.games = S.games.filter((x) => x.id !== g.id); if (S.current === g.id) S.current = null; save(); go('#/'); }
  };
  function download() {
    const blob = new Blob([text() + '\n\n--- data ---\n' + JSON.stringify({ names: g.names, events: g.events })], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `flip7-${new Date(g.created).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}

// ---------- keep the screen on during a game ----------
let wake = null;
async function holdWake() {
  try { if (!wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } }
  catch (e) { console.warn('flip7: the screen may turn off', e.message); }
}
function releaseWake() { try { wake?.release(); } catch (e) { console.warn('flip7: wakeLock', e); } wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && G && /#\/g\//.test(location.hash)) holdWake(); });

// ---------- startup ----------
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('flip7: service worker did not start', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
}
