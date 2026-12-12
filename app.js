const PROJECTS = {M: 'Majestic', O: 'Россия Онлайн', G: 'GTA5RP'};
const TITLES = {S: 'Majestic и Россия Онлайн', ...PROJECTS};
const X = {W: '2X', R: '3X', G: '5X', Y: '10X'}, NAME = {W: 'белый', R: 'красный', G: 'зелёный', Y: 'жёлтый'};
const LIMIT = 150, PAGE = 15, QUIET = 180000;
const params = new URLSearchParams(location.search), local = ['localhost', '127.0.0.1'].includes(location.hostname);
const DB = (local && params.get('db')) || window.LIVE_FEED_DB, NS = local && params.get('ns');
const $ = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const state = (cls, text) => { const s = document.getElementById('state'); s.className = cls; s.textContent = text; };
const url = (path, query = '') => `${DB}/${path}.json?${query}${NS ? '&ns=' + NS : ''}`;
const boards = {};

for (const [id, title] of Object.entries(TITLES)) {
  const box = $('section'), last = $('div', 'last'), tabs = $('div', 'tabs'), counts = $('div', 'counts'), list = $('ol'), more = $('button', 'more', 'Показать ещё');
  box.setAttribute('aria-label', title); more.type = 'button'; more.hidden = true;
  box.append($('h2', '', title), last, tabs, counts, list, more);
  document.querySelector('main').append(box);
  const b = boards[id] = {box, last, tabs, counts, list, more, shown: PAGE, pick: null, seen: new Set(), ready: false, lanes: []};
  more.onclick = () => { b.shown += 30; draw(id); };
}

// One project has several servers, each counting games on its own. Numbers that
// continue each other belong to one wheel.
function split(games) {
  const lanes = [];
  for (const g of games) {            // newest first
    const lane = lanes.find(l => { const p = l.at(-1), d = p.n - g.n; return d >= 0 && d <= 40 + (p.t - g.t) / 15000; });
    if (!lane) lanes.push([g]);
    else if (lane.at(-1).n !== g.n) lane.push(g);
  }
  return lanes;
}
const clean = (id, raw) => Object.values(raw || {}).map(g => ({...g, p: id})).filter(g => g && X[g.c] && Number.isFinite(g.n) && Number.isFinite(g.t)).sort((a, b) => b.t - a.t || b.n - a.n);
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const clock = t => new Date(t).toLocaleTimeString('ru', {hour: '2-digit', minute: '2-digit'});
const day = t => new Date(t).toLocaleDateString('ru', {day: 'numeric', month: 'long'});
const when = t => day(t) === day(Date.now()) ? clock(t) : `${day(t)}, ${clock(t)}`;
const square = g => $('span', 'x c-' + g.c, X[g.c]);
const gap = text => $('li', 'gap', text);

// Majestic and Russia Online seem to turn one wheel. The page joins them only
// on proof: the same number, the same minute and the same colour many times.
const games = {M: [], O: [], G: []}, NEED = 10;
const remembered = () => { try { return Date.now() - localStorage.oneWheel < 7 * 86400000; } catch { return false; } };
let one = remembered();
function compare() {
  const other = new Map(games.O.map(g => [g.n, g]));
  const pairs = games.M.map(g => [g, other.get(g.n)]).filter(([a, b]) => b && Math.abs(a.t - b.t) < QUIET);
  const same = pairs.filter(([a, b]) => a.c === b.c).length;
  if (pairs.length >= NEED) one = same / pairs.length >= .9;
  else if (pairs.length >= 4 && same / pairs.length < .6) one = false;
  try { one ? pairs.length >= NEED && (localStorage.oneWheel = Date.now()) : localStorage.removeItem('oneWheel'); } catch { /* private mode */ }
}
function joined() {
  const all = [];
  for (const g of [...games.M, ...games.O].sort((a, b) => b.t - a.t || b.n - a.n)) {
    const twin = all.findLast(x => x.n === g.n && x.t - g.t < QUIET);
    if (!twin) all.push({...g, also: []});
    else if (twin.p !== g.p && twin.c === g.c) twin.also.push(g);
  }
  return all;
}
function feed(id, raw) {
  games[id] = clean(id, raw);
  if (id === 'G') { boards.G.lanes = split(games.G); return draw('G'); }
  const before = one; compare();
  if (one) { boards.S.lanes = split(joined()); draw('S'); }
  if (!one || before !== one) for (const p of 'MO') { boards[p].lanes = split(games[p]); draw(p); }
  arrange();
}
function arrange() {
  const visible = one ? ['S', 'G'] : ['M', 'O', 'G'];
  document.querySelector('main').classList.toggle('two', one);
  for (const id of Object.keys(boards)) {
    const box = boards[id].box; box.hidden = !visible.includes(id);
    box.classList.toggle('first', id === visible[0]); box.classList.toggle('end', id === visible.at(-1));
  }
}
arrange();

function draw(id) {
  const b = boards[id];
  const lanes = b.lanes; b.loaded = true;
  const focused = b.list.contains(document.activeElement) && document.activeElement.dataset.key;
  for (const e of [b.last, b.tabs, b.counts, b.list]) e.replaceChildren();
  b.counts.hidden = !lanes.length; b.more.hidden = true;
  if (!lanes.length) { b.last.append($('span', 'sub', 'Пока не было ни одной записи')); b.ready = true; return; }
  // Keep the chosen wheel while its numbers grow.
  let lane = lanes.find(l => l.some(g => g.n === b.pick)) || lanes[0];
  // Nobody chose by hand and this wheel went quiet: show the active one.
  if (!b.manual && lanes[0][0].t - lane[0].t > 600000) lane = lanes[0];
  const top = lane[0]; b.pick = top.n;
  const text = $('div'); text.append($('strong', '', '#' + top.n), $('span', 'sub', when(top.t)));
  b.last.append(square(top), text);
  if (lanes.length > 1) for (const l of lanes.slice(0, 6)) {
    const t = $('button', '', `Счёт #${l[0].n}`); t.type = 'button'; t.title = 'Отдельный сервер со своим счётом игр';
    t.setAttribute('aria-pressed', l === lane); t.onclick = () => { b.pick = l[0].n; b.manual = true; b.shown = PAGE; draw(id); }; b.tabs.append(t);
  }
  for (const c of 'WRGY') {
    const n = lane.filter(g => g.c === c).length; if (!n) continue;
    const part = $('span', 'x c-' + c, n); part.style.flex = n; part.title = `${X[c]}: ${n} из ${lane.length} последних записей`; b.counts.append(part);
  }
  const silent = Date.now() - top.t;
  if (silent > QUIET) b.list.append(gap(`С ${when(top.t)} не было ни одной записи`));
  lane.slice(0, b.shown).forEach((g, i) => {
    const key = `${g.n}_${g.d}`, li = $('li', b.ready && !b.seen.has(key) ? 'new' : ''), row = $('button', 'row'), at = $('time', '', clock(g.t));
    row.type = 'button'; row.dataset.key = key; row.dataset.p = id; row.dataset.c = g.c; row.dataset.from = [g, ...(g.also || [])].map(x => `${x.p}/${x.n}_${x.d}`).join(' '); at.dateTime = new Date(g.t).toISOString();
    row.append(square(g), $('span', '', '#' + g.n), at); li.append(row); b.list.append(li);
    if (focused === key) row.focus({preventScroll: true});
    const next = lane[i + 1]; if (!next) return;
    const lost = g.n - next.n - 1;
    if (g.t - next.t > QUIET) b.list.append(gap(`С ${when(next.t)} до ${when(g.t)} не было ни одной записи`));
    else if (lost > 1) b.list.append(gap(`Нет записей о ${lost} ${plural(lost, 'номере', 'номерах', 'номерах')}`));
  });
  lane.forEach(g => b.seen.add(`${g.n}_${g.d}`));
  b.more.hidden = lane.length <= b.shown; b.ready = true;
}
setInterval(() => Object.keys(boards).forEach(id => boards[id].loaded && draw(id)), 30000);

// The number of confirmations is asked only for the game under the pointer.
const tip = document.getElementById('tip'); let shown = null, wait = 0;
function place(row) {
  const r = row.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left + 60, innerWidth - t.width - 8)) + 'px';
  tip.style.top = (r.top - t.height - 6 > 8 ? r.top - t.height - 6 : r.bottom + 6) + 'px';
}
function show(row) {
  if (shown === row.dataset.p + row.dataset.key) return;
  const {p, key, c} = row.dataset, id = shown = p + key;
  clearTimeout(wait);
  wait = setTimeout(async () => {
    const head = `${TITLES[p]}, #${key.split('_')[0]}, ${X[c]} ${NAME[c]}`;
    const fill = text => { if (shown !== id) return; tip.replaceChildren($('b', '', head), text); tip.hidden = false; place(document.querySelector(`.row[data-p="${p}"][data-key="${key}"]`) || row); };
    fill('Считаю подтверждения…');
    try {
      const parts = await Promise.all(row.dataset.from.split(' ').map(async path => {
        const r = await fetch(url('votes/' + path)); if (!r.ok) throw 0;
        return [PROJECTS[path[0]], 1 + (Number(await r.json()) || 0)];
      }));
      const n = parts.reduce((sum, [, k]) => sum + k, 0);
      const who = p === 'S' ? ` (${parts.map(([name, k]) => `${name}: ${k}`).join(', ')})` : '';
      fill((n === 1 ? 'Прислал 1 игрок' : `Одинаково прислали ${n} ${plural(n, 'игрок', 'игрока', 'игроков')}`) + who);
    } catch { fill('Не удалось узнать число подтверждений'); }
  }, 150);
}
const hide = () => { clearTimeout(wait); shown = null; tip.hidden = true; };
const rowOf = e => e.target.closest?.('.row');
document.addEventListener('pointerover', e => { const r = rowOf(e); r ? show(r) : hide(); });
document.addEventListener('focusin', e => { const r = rowOf(e); if (r) show(r); });
document.addEventListener('click', e => { const r = rowOf(e); r ? show(r) : hide(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
document.addEventListener('scroll', hide, {passive: true});
document.documentElement.addEventListener('pointerleave', hide);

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
