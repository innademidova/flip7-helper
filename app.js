import * as E from './engine.js';

// ---------- хранение (только на телефоне) ----------
const KEY = 'flip7.v1';
let S = load();
function load() {
  if (location.search.includes('reset')) { try { localStorage.removeItem(KEY); } catch (e) { console.warn('flip7: не очистить', e); } history.replaceState(null, '', location.pathname); }
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.games)) return d; } catch (e) { console.warn('flip7: не прочитать данные', e); }
  return { games: [], current: null, lastNames: [] };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('flip7: не сохранить', e); toast('Не удалось сохранить — память телефона заполнена', 'bad'); }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const find = (id) => S.games.find((g) => g.id === id);

// ---------- мелочи ----------
const $app = document.getElementById('app');
const $layer = document.getElementById('layer');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pct = (x) => Math.round(x * 100) + '%';
const sign = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1);
const buzz = (ms = 12) => { try { navigator.vibrate?.(ms); } catch (e) { /* вибрации нет — не страшно */ } };
let toastT = null;
function toast(text, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = 'show ' + kind;
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2600);
}
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
const fmtDate = (ms) => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const CARD = { F: '❄ Заморозка', T: '⤵ Тяни ещё 3', S: '♥ Второй шанс', x2: '×2' };
const cname = (c) => CARD[c] || c;

// ---------- экраны ----------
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
    <h1><span class="logo">7</span> Flip 7 <small>помощник</small></h1>
    ${cur && !cur.done ? `<button class="big primary" data-go="#/g/${cur.id}">▶ Продолжить<small>${esc(cur.names.join(', '))}</small></button>` : ''}
    <button class="big ${cur && !cur.done ? '' : 'primary'}" data-go="#/new">＋ Новая игра</button>
    <div class="howto">
      <b>Как пользоваться</b>
      <p><b>📱 Тянет телефон</b> — карты не нужны: телефон сам крупье, жмёшь «Сдать» / «Беру» и видишь карту.</p>
      <p><b>🃏 Настоящая колода</b> — тянете карты как обычно, а на экране тыкаете, какая пришла. Кому она — приложение знает само: раздача, ход по кругу, «Тяни ещё 3».</p>
      <p>Решил не брать — жми <b>✋ Хватит</b>. Карта действия — выбираешь, кому. Очки, вылеты, Flip 7 и вероятности считаются сами.</p>
      <p>Совет: <span class="pill take">БЕРИ</span> <span class="pill edge">50/50</span> <span class="pill stop">ХВАТИТ</span> — по тому, сколько в среднем прибавится или сгорит, если взять ещё карту.</p>
    </div>
    ${list.length ? `<h2>История игр</h2><div class="list">${list.map((g) => {
      const s = E.replay(g.names, g.events);
      const lead = s.totals.indexOf(Math.max(...s.totals));
      return `<button class="item" data-go="#/h/${g.id}"><span><b>${esc(g.names.join(', '))}</b><small>${fmtDate(g.created)} · раундов ${s.rounds.length}</small></span><span class="r">${s.over ? '🏆 ' + esc(s.winners.map((w) => g.names[w]).join(', ')) : 'идёт'}<small>${s.totals[lead] || 0}</small></span></button>`;
    }).join('')}</div>` : ''}
    <p class="foot">Работает без интернета. Всё хранится только на этом телефоне.</p>
  </div>`;
}

function newView() {
  releaseWake();
  let names = S.lastNames.length ? [...S.lastNames] : ['', '', ''];
  let phone = S.lastPhone ?? true;
  const draw = () => {
    $app.innerHTML = `<div class="page">
      <div class="top"><button class="ib" data-go="#/">←</button><h1>Кто играет?</h1></div>
      <p class="hint">По кругу, начиная с того, кто получит первую карту. Сдающий — последний в списке, дальше сдача переходит по кругу.</p>
      <div class="names">${names.map((n, i) => `<div class="nm"><span class="no">${i + 1}</span><input value="${esc(n)}" placeholder="Игрок ${i + 1}" data-i="${i}" autocomplete="off" enterkeyhint="next"><button class="ib x" data-del="${i}" aria-label="Убрать">✕</button></div>`).join('')}</div>
      ${names.length < 18 ? '<button class="big ghost" data-add>＋ Ещё игрок</button>' : ''}
      <h2>Карты</h2>
      <div class="seg"><button class="${phone ? 'on' : ''}" data-phone="1">📱 Тянет телефон<small>колода в телефоне, карты не нужны</small></button><button class="${phone ? '' : 'on'}" data-phone="0">🃏 Настоящая колода<small>тыкаешь, какая пришла</small></button></div>
      <button class="big primary" data-start>Начать игру</button>
    </div>`;
  };
  draw();
  $app.oninput = (e) => { if (e.target.dataset.i != null) names[+e.target.dataset.i] = e.target.value; };
  $app.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    if (b.dataset.phone != null) { phone = b.dataset.phone === '1'; draw(); return; }
    if (b.hasAttribute('data-add')) { names.push(''); draw(); $app.querySelectorAll('input')[names.length - 1].focus(); }
    if (b.dataset.del != null) { if (names.length > 2) { names.splice(+b.dataset.del, 1); draw(); } else toast('Нужно минимум 2 игрока'); }
    if (b.hasAttribute('data-start')) {
      const list = names.map((n, i) => n.trim() || 'Игрок ' + (i + 1));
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

// ---------- игра ----------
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
  if (!g.events.length) return toast('Отменять нечего');
  const e = g.events.pop(); g.done = false; g.updated = Date.now();
  if (g.phone && e.t === 'card') (g.future ||= []).unshift(e.c); // карта возвращается наверх колоды — следующей придёт она же
  save();
  G.s = E.replay(g.names, g.events);
  toast('Отменено: ' + (e.t === 'card' ? cname(e.c) : e.t === 'stay' ? 'хватит' : e.t === 'target' ? 'выбор цели' : e.t === 'next' ? 'новый раунд' : 'перемешивание'));
  renderGame();
}

let fresh = false;
function drawFromPhone() {
  const { g, s } = G;
  g.future ||= [];
  let c = g.future.shift();
  if (c && !E.canDraw(s, c)) { g.future = []; c = null; }
  if (!c) c = E.randomCard(s, rand);
  if (!c) return toast('Колода и сброс пусты', 'bad');
  fresh = true;
  push({ t: 'card', c });
}
const rand = () => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { console.warn('flip7: crypto недоступен', e); return Math.random(); } };

function announce(entries) {
  const N = (i) => G.g.names[i];
  for (const e of entries) {
    if (e.kind === 'bust') { toast(`💥 ${N(e.who)} вылетает — вторая ${e.card}. Ноль за раунд`, 'bad'); buzz([80, 40, 80]); }
    else if (e.kind === 'saved') toast(`🛟 ${N(e.who)}: второй шанс спас от второй ${e.card}`, 'good');
    else if (e.kind === 'flip7') { toast(`🎉 FLIP 7 у ${N(e.who)}! +15`, 'good'); buzz([40, 30, 40, 30, 120]); }
    else if (e.kind === 'warn') toast(`⚠ Карты «${cname(e.card)}» уже не должно быть в колоде. Ошиблись? Жми «Назад»`, 'bad');
    else if (e.kind === 'reshuffle' && e.auto) toast('🔀 Колода кончилась — перемешайте сброс');
    else if (e.kind === 'lost') toast(`${cname(e.card)} уходит в сброс`);
  }
}

function hand(p) {
  const nums = [...p.nums].sort((a, b) => a - b).map((n) => `<span class="cd n">${n}</span>`);
  const mods = p.mods.map((m) => `<span class="cd m">+${m}</span>`);
  if (p.x2) mods.unshift('<span class="cd m">×2</span>');
  if (p.sc) mods.push('<span class="cd s">♥</span>');
  return nums.concat(mods).join('') || '<span class="empty">карт нет</span>';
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
  if (m === 'deal') ctx = g.phone ? 'раздача' : 'раздача — какая карта пришла?';
  else if (m === 'turn') ctx = 'ход: берёт карту или хватит?';
  else if (m === 'forced') ctx = `тянет ещё 3 — карта ${4 - r.forced[0].left} из 3`;
  else if (m === 'pending') ctx = 'выбирает, кому карта';

  let advHtml = '';
  if (p && m === 'turn') {
    const word = { take: 'БЕРИ', stop: 'ХВАТИТ', edge: '50 / 50' }[adv.rec];
    advHtml = `<div class="adv ${adv.rec}"><b>${word}</b><span>${adv.sc ? 'вылет не грозит: есть ♥' : 'риск <big>' + pct(adv.risk) + '</big>'}<br>${p.nums.length ? 'взять: ' + sign(adv.ev) + ' очк. в среднем' : 'в руке пусто'}${adv.why && adv.rec !== 'take' ? '<br>' + adv.why : ''}</span></div>`;
  } else if (p && (m === 'deal' || m === 'forced')) {
    advHtml = `<div class="adv info"><b>${m === 'deal' ? 'РАЗДАЧА' : 'ЕЩЁ 3'}</b><span>выбора нет<br>${p.nums.length ? 'риск ' + pct(adv.risk) : ''}</span></div>`;
  }
  const dup = new Set(p && p.status === 'in' ? p.nums : []);
  const keyDeck = deckLeft > 0 ? s.deck : s.discard;
  const k = (c, cls, label) => `<button class="k ${cls}${dup.has(c) ? ' dup' : ''}${keyDeck[c] ? '' : ' gone'}" data-c="${c}"${['deal', 'turn', 'forced'].includes(m) ? '' : ' disabled'}><b>${label}</b><i>${keyDeck[c]}</i></button>`;

  $app.innerHTML = `<div class="game">
    <header class="bar">
      <button class="ib" data-act="menu" aria-label="Меню">☰</button>
      <div class="ttl">Раунд ${r.no}<small>сдаёт ${esc(g.names[r.dealer])}</small></div>
      <div class="deckc"><b>${deckLeft}</b><small>в колоде</small></div>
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
      ${k('F', 'a f', '❄<small>Заморозка</small>')}
      ${k('T', 'a t', '⤵3<small>Ещё 3</small>')}
      ${k('S', 'a s', '♥<small>2-й шанс</small>')}
      <button class="k undo" data-act="undo"><b>↶</b><small>Назад</small></button>
      <button class="k stay" data-act="stay"${m === 'turn' ? '' : ' disabled'}><b>✋ ХВАТИТ</b><small>${m === 'turn' ? esc(g.names[who]) + ' не берёт' : 'сейчас нельзя'}</small></button>
    </div>`}
  </div>`;
  fresh = false;
  if (m === 'pending') pendingSheet();
  else if (m === 'end' || m === 'over') endSheet();
  else closeLayer();
}

const FACE = { F: ['❄', 'Заморозка', 'f'], T: ['⤵3', 'Тяни ещё 3', 't'], S: ['♥', 'Второй шанс', 's'], x2: ['×2', 'удваивает числа', 'm'] };
function face(c) {
  if (!c) return '<div class="face back"><b>7</b><small>колода перемешана</small></div>';
  const [big, sub, cls] = FACE[c] || (c[0] === '+' ? [c, 'прибавка', 'm'] : [c, '', 'n']);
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
    note = `${N(last.who)} ${last.via === 'deal' ? 'получает' : 'тянет'}: <b>${cname(last.card)}</b>` + (ev ? (ev.kind === 'bust' ? ' — 💥 вылет!' : ev.kind === 'saved' ? ' — 🛟 спас второй шанс' : ' — 🎉 FLIP 7!') : '');
  } else note = 'Сейчас первая карта раунда';
  const busy = !['deal', 'turn', 'forced'].includes(m);
  let btns;
  if (m === 'turn') {
    btns = `<button class="dbtn take ${adv && adv.rec === 'take' ? 'hint' : ''}" data-act="draw"><b>🂠 БЕРУ</b><small>${N(who)} тянет карту</small></button>
      <button class="dbtn stay ${adv && adv.rec === 'stop' ? 'hint' : ''}" data-act="stay"><b>✋ ХВАТИТ</b><small>забрать ${E.score(r.ps[who])}</small></button>`;
  } else {
    btns = `<button class="dbtn take wide" data-act="draw"${busy ? ' disabled' : ''}><b>🂠 ${m === 'forced' ? 'ЕЩЁ КАРТУ' : 'СДАТЬ'}</b><small>${who >= 0 ? 'карта для ' + N(who) : ''}</small></button>`;
  }
  return `<div class="dealer">
    <div class="table"><div class="flip ${fresh ? 'fresh' : ''}">${face(last && last.card)}</div><p class="note">${note}</p></div>
    <div class="dbtns">${btns}</div>
    <button class="dundo" data-act="undo">↶ Назад</button>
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

// ---------- всплывающие окна ----------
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
  F: 'Заморозка: игрок сразу забирает свои очки и выходит из раунда. По правилам можно и себе — это как «хватит», когда риск большой.',
  T: 'Тяни ещё 3: игрок обязан взять 3 карты подряд (вылетит — стоп).',
  S: 'Второй шанс у тебя уже есть — этот отдай сопернику без шанса.',
};
function pendingSheet() {
  const { g, s } = G;
  const it = s.round.pending[0];
  const opts = E.options(s, it);
  const best = E.suggestTarget(s);
  sheet(`<h2>${esc(g.names[it.from])}: ${cname(it.card)}</h2>
    <p class="hint">${ABOUT[it.card]} Кому?</p>
    <div class="targets n${Math.min(opts.length, 6)}">${opts.map((i) => {
      const p = s.round.ps[i], a = E.advice(s, i);
      const extra = it.card === 'T' ? `3 карты: ${sign(E.forcedGain(s, i))}` : `риск ${pct(a.risk)}`;
      return `<button class="tg ${i === best ? 'best' : ''}" data-p="${i}"><b>${i === it.from ? 'Себе' + (it.card === 'F' ? ' <small>(забрать очки)</small>' : '') : esc(g.names[i])}</b><span>${E.score(p)} очк. · ${extra}</span>${i === best ? '<em>★ совет</em>' : ''}</button>`;
    }).join('')}</div>
    <button class="big ghost" data-act="undo">↶ Назад (ошибся картой)</button>`, (b) => {
    if (b.dataset.p != null) push({ t: 'target', p: +b.dataset.p });
  });
}

function endSheet() {
  const { g, s } = G;
  const last = s.rounds[s.rounds.length - 1];
  const order = g.names.map((_, i) => i).sort((a, b) => s.totals[b] - s.totals[a]);
  const title = s.over ? `🏆 ${s.winners.map((w) => esc(g.names[w])).join(' и ')} — победа!` : `Раунд ${last.no} окончен`;
  const sub = last.flip7 >= 0 ? `🎉 FLIP 7 у ${esc(g.names[last.flip7])}` : '';
  sheet(`<h2>${title}</h2>${sub ? `<p class="flip">${sub}</p>` : ''}
    <div class="res">${order.map((i) => `<div class="rr ${s.winners.includes(i) ? 'win' : ''}">
      <b>${esc(g.names[i])}</b><span class="d ${last.scores[i] ? '' : 'zero'}">${last.hands[i].status === 'bust' ? '💥 0' : '+' + last.scores[i]}</span><span class="t">${s.totals[i]}</span>
      <i style="width:${Math.min(100, (s.totals[i] / E.GOAL) * 100)}%"></i></div>`).join('')}</div>
    ${s.over
      ? `<button class="big primary" data-a="again">Ещё партию с ними же</button><button class="big" data-a="log">Разбор игры</button><button class="big ghost" data-a="home">На главную</button>`
      : `<button class="big primary" data-a="next">Следующий раунд ▶</button>`}
    <button class="big ghost" data-act="undo">↶ Назад</button>`, (b) => {
    const a = b.dataset.a;
    if (a === 'next') push({ t: 'next' });
    if (a === 'again') startGame(g.names, !!g.phone);
    if (a === 'log') go('#/h/' + g.id);
    if (a === 'home') go('#/');
  });
}

function menuSheet() {
  const { g } = G;
  sheet(`<h2>Меню</h2>
    <button class="big" data-a="log">📜 Лог и разбор этой игры</button>
    <button class="big" data-a="mode">${g.phone ? '🃏 Перейти на настоящую колоду' : '📱 Пусть карты тянет телефон'}</button>
    ${g.phone ? '' : '<button class="big" data-a="shuffle">🔀 Перемешали сброс в колоду</button>'}
    <button class="big" data-a="home">🏠 На главную (игра сохранится)</button>
    <button class="big ghost" data-act="close">Закрыть</button>`, (b) => {
    const a = b.dataset.a;
    if (a === 'log') go('#/h/' + g.id);
    if (a === 'mode') { g.phone = !g.phone; g.future = []; save(); closeLayer(); renderGame(); toast(g.phone ? 'Теперь карты тянет телефон' : 'Теперь тыкаешь карты из настоящей колоды'); }
    if (a === 'shuffle') { closeLayer(); push({ t: 'shuffle' }); toast('Сброс вернулся в колоду'); }
    if (a === 'home') go('#/');
  }, 'closable');
}

// ---------- история и разбор ----------
function historyView(id) {
  releaseWake();
  const g = find(id);
  if (!g) return go('#/');
  const s = E.replay(g.names, g.events);
  const st = E.stats(s);
  const lines = E.logLines(s);
  const text = () => `Flip 7 · ${fmtDate(g.created)}\nИгроки: ${g.names.join(', ')}\nСчёт: ${g.names.map((n, i) => n + ' ' + s.totals[i]).join(', ')}\n\n` + lines.map((l) => l.text).join('\n');
  $app.innerHTML = `<div class="page">
    <div class="top"><button class="ib" data-go="#/">←</button><h1>Разбор игры</h1></div>
    <p class="hint">${fmtDate(g.created)} · раундов ${s.rounds.length}${s.over ? ' · 🏆 ' + esc(s.winners.map((w) => g.names[w]).join(', ')) : ' · игра идёт'}</p>
    ${s.over ? '' : `<button class="big primary" data-go="#/g/${g.id}">▶ Продолжить игру</button>`}
    <div class="tbl"><table><thead><tr><th>Р</th>${g.names.map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>
      ${s.rounds.map((r) => `<tr><td>${r.no}</td>${r.scores.map((v, i) => `<td class="${r.hands[i].status === 'bust' ? 'b' : r.flip7 === i ? 'f' : ''}">${r.hands[i].status === 'bust' ? '💥' : v}</td>`).join('')}</tr>`).join('')}
      <tr class="sum"><td>Σ</td>${s.totals.map((v) => `<td>${v}</td>`).join('')}</tr></tbody></table></div>
    <h2>Как играли</h2>
    <div class="stats">${g.names.map((n, i) => `<div><b>${esc(n)}</b><span>решений ${st[i].decisions} · по совету ${st[i].decisions ? pct(st[i].followed / st[i].decisions) : '—'}</span><span>вылетов ${st[i].busts}${st[i].bustsAgainst ? ` (против совета ${st[i].bustsAgainst})` : ''} · Flip 7: ${st[i].flip7}</span></div>`).join('')}</div>
    <h2>Лог ходов</h2>
    <div class="actions"><button class="big" data-a="copy">📋 Скопировать лог</button><button class="big ghost" data-a="file">💾 Сохранить файл</button></div>
    <div class="log">${lines.map((l) => `<div class="${l.bad ? 'bad' : l.good ? 'good' : l.head ? 'head' : ''}">${esc(l.text)}</div>`).join('') || '<div>пока пусто</div>'}</div>
    <button class="big ghost danger" data-a="del">Удалить игру</button>
  </div>`;
  $app.oninput = null;
  $app.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    const a = b.dataset.a;
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(text()); toast('Лог скопирован — вставь в чат'); }
      catch (err) { console.warn('flip7: буфер обмена недоступен', err); download(); }
    }
    if (a === 'file') download();
    if (a === 'del' && confirm('Удалить эту игру из истории?')) { S.games = S.games.filter((x) => x.id !== g.id); if (S.current === g.id) S.current = null; save(); go('#/'); }
  };
  function download() {
    const blob = new Blob([text() + '\n\n--- данные ---\n' + JSON.stringify({ names: g.names, events: g.events })], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `flip7-${new Date(g.created).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}

// ---------- экран не гаснет во время игры ----------
let wake = null;
async function holdWake() {
  try { if (!wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } }
  catch (e) { console.warn('flip7: экран может гаснуть', e.message); }
}
function releaseWake() { try { wake?.release(); } catch (e) { console.warn('flip7: wakeLock', e); } wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && G && /#\/g\//.test(location.hash)) holdWake(); });

// ---------- запуск ----------
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('flip7: service worker не запустился', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
}
