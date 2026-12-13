import {ROUND, FRESH, preview, elapsedRounds, WHEEL, clean, split, slots, stats} from './model.js?v=11';

const PROJECTS = {M: 'Majestic RP', O: 'Россия Онлайн', G: 'GTA5RP'};
const hashes = {M:'#majestic', O:'#russia', G:'#gta5rp'};
const X = {W: '2X', R: '3X', G: '5X', Y: '10X'}, NAME = {W: 'белый', R: 'красный', G: 'зелёный', Y: 'жёлтый'};
const LIMIT = 250;
const params = new URLSearchParams(location.search), local = ['localhost', '127.0.0.1'].includes(location.hostname);
const DB = (local && params.get('db')) || window.LIVE_FEED_DB, NS = local && params.get('ns');
const by = id => document.getElementById(id);
const $ = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e; };
const state = (cls, text) => { by('state').className = cls; by('state').textContent = text; };
const url = (path, query = '') => `${DB}/${path}.json?${query}${NS ? '&ns=' + NS : ''}`;
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const games = n => `${n.toLocaleString('ru')} ${plural(n, 'игра', 'игры', 'игр')}`;
const clock = t => new Date(t).toLocaleTimeString('ru', {hour: '2-digit', minute: '2-digit'});
const day = t => new Date(t).toLocaleDateString('ru', {day: 'numeric', month: 'long'});
const when = t => day(t) === day(Date.now()) ? clock(t) : `${day(t)}, ${clock(t)}`;

const raw = {M: [], O: [], G: []}, came = new Set(), seen = new Set(), chosen = {};
const fromHash = () => Object.keys(hashes).find(id => hashes[id] === location.hash);
let project = fromHash() || 'M', sign = '';
function select(id) {
  project = id;
  hide();
  draw(true);
}
window.addEventListener('hashchange', () => { if (fromHash()) select(fromHash()); });

// One permanent control per Firebase source, even when two streams coincide.
const tabs = {}, groups = {M:[], O:[], G:[]};
for (const [id, name] of Object.entries(PROJECTS)) {
  const strip = $('span', 'strip');
  strip.setAttribute('aria-hidden', 'true');
  const label = $('small');
  const button = $('button', '', $('strong', '', name), label, strip);
  button.type = 'button';
  button.onclick = () => {
    history.replaceState(null, '', hashes[id]);
    select(id);
  };
  tabs[id] = {button, label, strip};
  by('pick').append(button);
}
let tabTick;
function paintTabs() {
  for (const [id, {button, label, strip}] of Object.entries(tabs)) {
    button.setAttribute('aria-pressed', id === project);
    const selected = lane(id)[1], top = selected?.list[0];
    label.textContent = top ? when(top.t) : came.has(id) ? 'Нет записей' : 'Загрузка…';
    strip.replaceChildren(...preview(selected, Date.now()).map(c =>
      $('i', c ? 'c-' + c : 'blank')));
  }
}
paintTabs();
function feed(id, value) {
  raw[id] = clean(id, value);
  groups[id] = split(raw[id]);
  came.add(id);
  draw(true);
}

function lane(id = project) {
  const lanes = groups[id];
  const c = chosen[id];
  let l = c && lanes.find(l => l.list.some(g => g.n === c.n));
  if (l && !c.hand && lanes[0].list[0].t - l.list[0].t > 120000) l = null;
  l ||= lanes[0];
  if (l) chosen[id] = {n: l.list[0].n, hand: !!(c && c.hand && l.list.some(g => g.n === c.n))};
  return [lanes, l];
}

function draw(force) {
  const tick = Object.keys(tabs).map(id => {
    const g = lane(id)[1]?.list[0];
    return g && Math.min(12, elapsedRounds(Date.now() - g.t));
  }).join();
  if (tick !== tabTick) { tabTick = tick; paintTabs(); }
  if (!came.has(project)) {
    paintTabs();
    by('now').textContent = 'Ждём данные проекта…';
    for (const id of ['servers','ribbon','charts']) by(id).replaceChildren();
    return;
  }
  const now = Date.now(), [lanes, l] = lane(), age = l ? now - l.list[0].t : Infinity;
  if (l && age < FRESH) countdown(age);
  // Redraw only when something changed: a game, a choice or one more silent round.
  const next = [project, l?.list[0].n, l?.list.length, lanes.length, age < FRESH, l && elapsedRounds(age)].join();
  if (!force && next === sign) return;
  sign = next;

  paintTabs();
  by('servers').replaceChildren(...(lanes.length > 1 ? ['Серверы:', ...lanes.slice(0, 6).map(x => {
    const b = $('button', '', '#' + x.list[0].n); b.type = 'button'; b.title = 'У каждого сервера свой счёт игр'; b.setAttribute('aria-pressed', x === l);
    b.onclick = () => { chosen[project] = {n: x.list[0].n, hand: true}; hide(); draw(true); }; return b;
  })] : []));
  drawNow(l, age); drawRibbon(l, now); drawCharts(l, now);
}

function drawNow(l, age) {
  const top = l?.list[0];
  if (top && age < FRESH) {
    const bar = $('div', 'left', $('i'));
    by('now').replaceChildren($('div', 'big c-' + top.c, X[top.c]), $('div', '', $('strong', '', '#' + top.n), $('p', '', `${NAME[top.c]}, ${clock(top.t)}. Ждём следующую игру`), bar));
    countdown(age);
  } else by('now').replaceChildren($('div', 'big none', 'Нет данных'), $('div', '', $('strong', '', top ? 'Сейчас никто не присылает игры' : 'Пока не было ни одной записи'),
    $('p', '', top ? `Последняя известная игра: #${top.n}, ${when(top.t)}. Новая появится здесь сама.` : 'Первая игра появится здесь сама.')));
}
const countdown = age => { const i = document.querySelector('#now .left i'); if (i) i.style.transform = `scaleX(${Math.max(0, 1 - age / ROUND)})`; };

function drawRibbon(l, now) {
  const focus = document.activeElement?.dataset?.key;
  by('ribbon').hidden = !l;
  by('ribbon').replaceChildren(...(l ? slots(l, now) : []).slice(0, 160).map(s => {
    if (s.gap) { const e = $('li', 'gap', $('b', '', (s.guess ? 'около ' : '') + games(s.gap)), `без записей, ${when(s.from)}–${s.guess ? 'сейчас' : clock(s.until)}`); return e; }
    if (s.empty) { const e = $('div', 'cell none', $('span'), $('small', '', s.guess ? '≈' : s.empty)); e.title = s.guess ? 'Оценка по времени, номер пока неизвестен' : `#${s.empty}: никто не прислал`; return $('li', '', e); }
    const g = s.game, key = `${g.n}_${g.d}`, b = $('button', 'cell', $('span', 'c-' + g.c, X[g.c]), $('small', '', g.n));
    b.type = 'button'; Object.assign(b.dataset, {key, c: g.c, t: g.t, from: [g, ...(g.also || [])].map(x => `${x.p}/${x.n}_${x.d}`).join(' ')});
    b.setAttribute('aria-label', `Игра ${g.n}, ${X[g.c]}, ${when(g.t)}`);
    const li = $('li', seen.size && !seen.has(project + key) ? 'new' : '', b); return li;
  }));
  for (const b of by('ribbon').querySelectorAll('button')) { seen.add(project + b.dataset.key); if (b.dataset.key === focus) b.focus({preventScroll: true}); }
}

function pending(label) {
  const bars = $('div', 'ghost', ...[3,5,4,8,6,9,4,5,7,3,6,8,4,6,3,5,7,4].map(n => {
    const bar = $('i'); bar.style.height = n * 10 + '%'; return bar;
  }));
  bars.setAttribute('aria-hidden','true');
  return $('div', 'pending', bars, $('b', '', '?'), $('span', '', label));
}
const block = (title, sub, ...body) => $('div', '', $('h2', '', title), body[0]?.className === 'pending' ? null : $('p', 'sub', sub), ...body);
const note = (e, text) => { e.dataset.tip = text; return e; };
function drawCharts(l, now) {
  by('charts').hidden = false;
  if (!l) {
    by('charts').replaceChildren(block('Как часто выпадал цвет', '', pending('Ещё 10 игр')), block('Цвета по десяткам игр','', pending('Ещё 20 игр')), block('Паузы между 10X','', pending('Ещё 3 выпадения 10X')));
    return;
  }
  const s = stats(l, now), pct = v => Math.round(v * 100);
  const top = Math.max(.5, ...'WRGY'.split('').map(c => s.count[c] / s.total));
  const share = 'WRGY'.split('').map(c => {
    const v = s.count[c] / s.total, w = WHEEL[c] / 20, bar = $('i', 'c-' + c), mark = $('u');
    bar.style.width = v / top * 100 + '%'; mark.style.left = `calc(${w / top * 100}% - 1px)`;
    return note($('div', 'share', $('span', 'x c-' + c, X[c]), $('div', 'track', bar, mark), $('em', '', $('b', '', pct(v) + '%'), ` / ${pct(w)}%`)), `${X[c]}: ${s.count[c]} из ${s.total}. На колесе ${WHEEL[c]} из 20 секторов, это ${pct(w)}%`);
  });
  const fact = (name, value, small) => $('div', '', $('dt', '', name), $('dd', '', value, small ? $('small', '', ' ' + small) : null));
  const ago = c => s.since[c] == null ? ['не было', ''] : now - l.list[0].t > 600000 ? [when(l.list[s.since[c]].t), ''] : s.since[c] === 0 ? ['в последней игре', ''] : [String(s.since[c]), plural(s.since[c], 'игру назад', 'игры назад', 'игр назад')];
  const facts = $('dl', 'facts', fact('Последний 10X', ...ago('Y')), fact('Последний 5X', ...ago('G')),
    fact('Самая длинная серия', s.best.n > 1 ? `${s.best.n} × ${X[s.best.c]}` : 'нет', s.best.n > 1 ? 'подряд' : ''), fact('Записано за час', String(s.hour), `из ${s.hourMax} игр`));
  const tens = s.tens.slice(-20), longest = Math.max(1, ...s.pauses.map(p => p.n)), pauses = s.pauses.slice(-24);
  const cols = (items, make) => $('div', 'cols', ...items.map(make));
  const col = (label, text, ...parts) => { const b = $('button', '', ...parts); b.type = 'button'; b.setAttribute('aria-label', text); return note(b, text); };
  by('charts').replaceChildren(
    block('Как часто выпадал цвет', `${games(s.total)} из ленты. Белая риска показывает долю цвета на колесе.`, ...(s.total < 10 ? [pending(`Ещё ${games(10 - s.total)}`)] : share)),
    block('Что сейчас в ленте', 'Считаются только записанные игры.', facts),
    block('Цвета по десяткам игр', 'Один столбик — десять записанных игр. Свежие справа.', ...(tens.length > 1 ? [
      cols(tens, t => col('', `С #${t.from.n} по #${t.to.n}: ` + 'WRGY'.split('').filter(c => t.c[c]).map(c => `${X[c]} — ${t.c[c]}`).join(', '), ...'YGRW'.split('').filter(c => t.c[c]).map(c => { const i = $('i', 'c-' + c); i.style.height = t.c[c] * 10 + '%'; return i; }))),
      $('div', 'axis', $('span', '', clock(tens[0].from.t)), $('span', '', clock(tens.at(-1).to.t))),
      $('div', 'legend', ...'WRGY'.split('').map(c => $('span', '', $('i', 'c-' + c), X[c])))] : [pending(`Ещё ${games(20 - s.total)}`)])),
    block('Паузы между 10X', `Сколько записанных игр прошло от одного 10X до другого.`, ...(pauses.length > 1 ? [
      cols(pauses, p => { const i = $('i', 'c-Y'); i.style.height = Math.max(2, p.n / longest * 100) + '%'; return col('', `Перед 10X в игре #${p.until.n} прошло ${games(p.n)} без 10X`, i); }),
      $('div', 'axis', $('span', '', `самая длинная: ${longest}`), $('span', '', `обычно: ${[...s.pauses].map(p => p.n).sort((a, b) => a - b)[Math.floor(s.pauses.length / 2)]}`))] : [pending('Ещё ' + (3 - s.count.Y) + (s.count.Y === 2 ? ' выпадение' : ' выпадения') + ' 10X')])));
}
setInterval(() => document.hidden || draw(), 1000);
document.addEventListener('visibilitychange', () => document.hidden || draw());

// The number of confirmations is asked only for the game under the pointer.
const tip = by('tip'); let shown = null, wait = 0;
function place(e) {
  const r = e.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - t.width / 2, innerWidth - t.width - 8)) + 'px';
  tip.style.top = (r.top - t.height - 8 > 8 ? r.top - t.height - 8 : r.bottom + 8) + 'px';
}
function show(e) {
  const id = e.dataset.tip || e.dataset.key;
  if (shown === id) return;
  shown = id; clearTimeout(wait);
  const fill = (...kids) => { if (shown !== id) return; tip.replaceChildren(...kids); tip.hidden = false; place(e.isConnected ? e : document.querySelector(`[data-key="${id}"]`) || e); };
  if (e.dataset.tip) return fill(id);
  const {key, c, t, from} = e.dataset, head = `#${key.split('_')[0]}, ${X[c]} ${NAME[c]}, ${when(+t)}`;
  wait = setTimeout(async () => {
    fill($('b', '', head), 'Считаю подтверждения…');
    try {
      const parts = await Promise.all(from.split(' ').map(async path => {
        const r = await fetch(url('votes/' + path)); if (!r.ok) throw 0;
        return [PROJECTS[path[0]], 1 + (Number(await r.json()) || 0)];
      }));
      const n = parts.reduce((sum, [, k]) => sum + k, 0);
      fill($('b', '', head), (n === 1 ? 'Прислал 1 игрок' : `Одинаково прислали ${n} ${plural(n, 'игрок', 'игрока', 'игроков')}`) + ` (${parts.map(([name, k]) => `${name}: ${k}`).join(', ')})`);
    } catch { fill($('b', '', head), 'Не удалось узнать число подтверждений'); }
  }, 150);
}
const hide = () => { clearTimeout(wait); shown = null; tip.hidden = true; };
const target = e => e.target.closest?.('[data-key],[data-tip]');
for (const name of ['pointerover', 'click']) document.addEventListener(name, e => { const r = target(e); r ? show(r) : hide(); });
document.addEventListener('focusin', e => { const r = target(e); if (r) show(r); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
document.addEventListener('scroll', hide, {passive: true, capture: true});
document.documentElement.addEventListener('pointerleave', hide);

const rail = by('slides'), pages = [...rail.children];
function movePage(delta) {
  const index = Math.round(rail.scrollLeft / rail.clientWidth);
  pages[(index + delta + pages.length) % pages.length].scrollIntoView({block:'nearest',inline:'start'});
}
by('prev').onclick = () => movePage(-1);
by('next').onclick = () => movePage(1);
rail.onkeydown = e => {
  if (['ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); movePage(e.key === 'ArrowLeft' ? -1 : 1); }
};
rail.onscroll = () => {
  const i = Math.round(rail.scrollLeft / rail.clientWidth);
  by('position').textContent = (i+1) + ' / ' + pages.length;
};
for (const b of document.querySelectorAll('[data-doc]')) b.onclick = () => {
  const d = by(b.dataset.doc); d.showModal(); d.scrollTop = 0;
  d.onclick = e => { if (e.target === d) d.close(); };
};
// Free plan: 100 live connections. Everybody above that asks every 15 seconds.
let polling = 0, fetched = 0;
const cache = {};
async function poll() {
  if (document.hidden && fetched) return;          // nobody looks: spend no traffic
  const limit = Date.now() - fetched < 120000 ? 8 : LIMIT;   // then only the newest games
  try {
    await Promise.all(Object.keys(PROJECTS).map(async id => {
      const r = await fetch(url('feed/' + id, `orderBy=%22t%22&limitToLast=${limit}`));
      if (!r.ok) throw new Error(r.status);
      cache[id] = limit === LIMIT ? await r.json() || {} : {...cache[id], ...await r.json()};
      feed(id, cache[id]);
    }));
    fetched = Date.now();
    if (polling) state('', 'Обновляется раз в 15 секунд');
  } catch { if (polling) state('off', 'Нет связи с лентой, пробую снова'); }
}
const startPolling = () => { if (!polling) { polling = setInterval(poll, 15000); poll(); } };
const stopPolling = () => { clearInterval(polling); polling = 0; };

if (!DB) { state('off', 'Лента ещё не подключена'); Object.keys(PROJECTS).forEach(id => feed(id, {})); }
else {
  const fallback = setTimeout(startPolling, 8000);
  let online = false;
  try {
    const V = 'https://www.gstatic.com/firebasejs/10.14.1/';
    const [{initializeApp}, db] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-database.js')]);
    const base = db.getDatabase(initializeApp({databaseURL: NS ? `${DB}?ns=${NS}` : DB}));
    db.onValue(db.ref(base, '.info/connected'), s => {
      if (s.val()) { online = true; clearTimeout(fallback); stopPolling(); state('', 'Новые игры появляются сами'); }
      else if (online) { online = false; state('off', 'Связь пропала, подключаюсь снова'); setTimeout(() => { if (!online) startPolling(); }, 8000); }
    });
    for (const id of Object.keys(PROJECTS))
      db.onValue(db.query(db.ref(base, 'feed/' + id), db.orderByChild('t'), db.limitToLast(LIMIT)), s => feed(id, s.val()), startPolling);
  } catch { startPolling(); }
}

// How many copies of MajRoll are open now: each one leaves an anonymous mark every 4 minutes.
async function online() {
  if (!DB || document.hidden) return;
  try {
    const r = await fetch(url('online', `orderBy=%22%24value%22&limitToLast=1000&startAt=${Date.now() - 360000}`));
    if (!r.ok) throw 0;
    const n = Object.keys(await r.json() || {}).length, box = document.getElementById('online');
    box.hidden = !n; box.replaceChildren('Сейчас в MajRoll: ', $('b', '', n));
  } catch { document.getElementById('online').hidden = true; }
}
online(); setInterval(online, 120000);
document.addEventListener('visibilitychange', online);
