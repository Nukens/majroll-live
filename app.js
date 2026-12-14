import {ROUND, FRESH, preview, elapsedRounds, WHEEL, clean, shared, slots, stats} from './model.js?v=15';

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
const zone = 'Europe/Moscow';
const clock = t => new Date(t).toLocaleTimeString('ru', {timeZone:zone,hour: '2-digit', minute: '2-digit'});
const day = t => new Date(t).toLocaleDateString('ru', {timeZone:zone,day: 'numeric', month: 'long'});
const when = t => day(t) === day(Date.now()) ? clock(t) : `${day(t)}, ${clock(t)}`;

const raw = {M: [], O: [], G: []}, came = new Set(), seen = new Set();
const fromHash = () => Object.keys(hashes).find(id => hashes[id] === location.hash);
let project = fromHash() || 'M', sign = '';
function select(id) {
  if (project !== id) by('charts').replaceChildren();
  project = id;
  by("ribbon").scrollLeft = 0;
  hide();
  draw(true);
}
window.addEventListener('hashchange', () => { if (fromHash()) select(fromHash()); });

// One permanent control per Firebase source, even when two streams coincide.
const tabs = {}, groups = {};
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
    const selected = groups[id], top = selected?.list[0];
    label.textContent = top ? when(top.t) : came.has(id) ? 'Нет записей' : 'Загрузка…';
    strip.replaceChildren(...preview(selected, Date.now()).map(c =>
      $('i', c ? 'c-' + c : 'blank')));
  }
}
paintTabs();
function feed(id, value) {
  const fresh = clean(id, value).slice(0,LIMIT);
  if (came.has(id) && fresh.length === raw[id].length && fresh.every((g,i) => g.t === raw[id][i].t && g.n === raw[id][i].n && g.c === raw[id][i].c)) return;
  raw[id] = fresh;
  groups[id] = shared(raw[id]);
  came.add(id);
  if (project === id) { lastStats = ""; draw(true); } else paintTabs();
}

function draw(force) {
  const tick = Object.keys(tabs).map(id => {
    const g = groups[id]?.list[0];
    return g && Math.min(12, elapsedRounds(Date.now() - g.t));
  }).join();
  if (tick !== tabTick) { tabTick = tick; paintTabs(); }
  if (!came.has(project)) {
    paintTabs();
    waiting?.controller.abort(); waiting = null; lastStats = '';
    by('download').disabled = true; by('coverage').textContent = ''; by('retry').hidden = true;
    by('now').textContent = 'Ждём данные проекта…';
    for (const id of ['ribbon','charts']) by(id).replaceChildren();
    return;
  }
  const now = Date.now(), l = groups[project], age = l ? now - l.list[0].t : Infinity;
  if (l && age < FRESH) countdown(age);
  // Redraw only when something changed: a game, a choice or one more silent round.
  const next = [project, l?.list[0].n, l?.list.length, Math.floor(now/15000), age < FRESH, l && elapsedRounds(age)].join();
  if (!force && next === sign) return;
  sign = next;

  paintTabs();
  const ribbonKey = [project, l?.list[0].t, l?.list.length, elapsedRounds(age), age < FRESH].join();
  if (force || ribbonKey !== lastRibbon) {
    lastRibbon = ribbonKey;
    drawNow(l, age); drawRibbon(l, now);
  }
  refreshStats(now);
}
let lastRibbon = '';

function drawNow(l, age) {
  const top = l?.list[0];
  if (top && age < FRESH) {
    const bar = $('div', 'left', $('i'));
    by('now').replaceChildren($('div', 'big c-' + top.c, X[top.c]), $('div', '', $('strong', '', '#' + top.n), $('p', '', `${NAME[top.c]}, ${clock(top.t)}. Ждём следующую игру`), bar));
    countdown(age);
  } else by('now').replaceChildren($('div', 'big none', 'Нет данных'), $('div', '', $('strong', '', top ? 'Перерыв в ленте' : 'Ждём первую игру'),
    $('p', '', top ? `#${top.n}, ${when(top.t)} МСК` : '')));
}
const countdown = age => { const i = document.querySelector('#now .left i'); if (i) i.style.transform = `scaleX(${Math.max(0, 1 - age / ROUND)})`; };

function drawRibbon(l, now) {
  const rail = by('ribbon'), offset = rail.scrollLeft;
  const anchor = offset > 4 && [...rail.querySelectorAll('button')].find(b => b.getBoundingClientRect().right > rail.getBoundingClientRect().left);
  const x = anchor && anchor.getBoundingClientRect().left;
  const focus = document.activeElement?.dataset?.key;
  by('ribbon').hidden = !l;
  by('ribbon').replaceChildren(...(l ? slots(l, now) : []).slice(0, 160).map(s => {
    if (s.boundary) return $('li','gap','Смена нумерации');
    if (s.gap) { const e = $('li', 'gap', $('b', '', (s.guess ? '≈ ' : '') + games(s.gap)), `без записей, ${when(s.from)}–${s.guess ? 'сейчас' : when(s.until)}`); return e; }
    if (s.empty) { const e = $('div', 'cell none', $('span'), $('small', '', s.guess ? '≈' : s.empty)); e.title = s.guess ? 'Оценка по времени, номер пока неизвестен' : `#${s.empty}: никто не прислал`; return $('li', '', e); }
    const g = s.game, key = `${g.n}_${g.d}`, b = $('button', 'cell', $('span', 'c-' + g.c, X[g.c]), $('small', '', g.n));
    b.type = 'button'; Object.assign(b.dataset, {key, c: g.c, t: g.t, from: [g, ...(g.also || [])].map(x => `${x.p}/${x.n}_${x.d}`).join(' ')});
    b.setAttribute('aria-label', `Игра ${g.n}, ${X[g.c]}, ${when(g.t)}`);
    const li = $('li', seen.size && !seen.has(project + key) ? 'new' : '', b); return li;
  }));
  for (const b of by('ribbon').querySelectorAll('button')) { seen.add(project + b.dataset.key); if (anchor && b.dataset.key === anchor.dataset.key) rail.scrollLeft += b.getBoundingClientRect().left - x; if (b.dataset.key === focus) b.focus({preventScroll: true}); }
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
  const panel = by('charts');
  if (shown && [...panel.querySelectorAll('[data-tip]')].some(el=>el.dataset.tip===shown)) hide();
  panel.hidden = false;
  const colors = Object.keys(X);
  const a = 'Частота цветов', b = 'Цвета по десяткам игр', c = 'Паузы между 10X';
  if (!l) {
    panel.replaceChildren(block(a,'',pending('Нет записей за период')),block('С последнего выпадения','',pending('Нет записей за период')),block(b,'',pending('Нет игр за период')),block(c,'',pending('Нужно два 10X')));
    return;
  }
  const s = stats(l, now);
  const pct = v => (100*v).toLocaleString('ru',{maximumFractionDigits:1});
  const inspect = (label,...parts) => {
    const button = note($('button','inspect',...parts),label);
    button.setAttribute('aria-label',label);
    return button;
  };
  const top = Math.max(.5, ...'WRGY'.split('').map(c => s.count[c] / s.total));
  const share = 'WRGY'.split('').map(c => {
    const v = s.count[c] / s.total, w = WHEEL[c] / 20, bar = $('i', 'c-' + c), mark = $('u');
    bar.style.width = v / top * 100 + '%'; mark.style.left = `calc(${w / top * 100}% - 1px)`;
    return note($('button', 'inspect share', $('span', 'x c-' + c, X[c]), $('div', 'track', bar, mark), $('em', '', $('b', '', pct(v) + '%'), ` / ${pct(w)}%`)), `${X[c]}: ${s.count[c]} из ${s.total}. На колесе ${WHEEL[c]} из 20 секторов, это ${pct(w)}%`);
  });
  const odds = score => score>Math.log(10000) ? 'менее 0,01%' :
    (100*Math.exp(-score)).toLocaleString('ru',{maximumFractionDigits:2})+'%';
  const elapsed = ms => {
    const m=Math.floor(ms/60000);
    if (m<1) return Math.floor(ms/1000)+' с назад';
    if (m<60) return m+' мин назад';
    return Math.floor(m/60)+' ч '+m%60+' мин назад';
  };
  const lastTime=l.list[0].t;
  const delays=s.delays.map(d=>{
    const {c,n,score,last,open}=d;
    const limit=Math.ceil(Math.log(.05)/Math.log1p(-WHEEL[c]/20));
    const time=last ? (open ? when(last.t) : n ? elapsed(lastTime-last.t) : clock(last.t)) : 'нет в периоде';
    const value=open ? '≥ '+games(n) : n ? games(n) : 'Последняя';
    const hint=[
      X[c]+(last ? ', '+when(last.t)+' МСК, #'+last.n : ' за период не встречался'),
      open ? 'Подряд без цвета — ≥ '+games(n)+'. Дальше граница периода или пробел.' :
        n ? 'После выпадения — '+games(n)+'.' : 'Выпал в последней игре.',
      'Доля на колесе '+pct(WHEEL[c]/20)+'%.'+(n ? ' Вероятность такой паузы на заданном отрезке — '+odds(score)+'.' : ''),
      'Порог редкости 5% — '+games(limit)+'.'
    ].join('\n');
    const fill=$('i','c-'+c);
    fill.style.width=Math.min(100,score/Math.log(100)*100)+'%';
    const gauge=$('span','gauge',fill);
    const tag=d.highlight ? $('strong','flag',score>=Math.log(100)?'Очень редко':'Редко') : null;
    const row=inspect(hint,$('span','x c-'+c,X[c]),$('span','ago',$('b','',value),$('small','',time)),gauge,tag);
    row.classList.add('delay');
    if(d.highlight) row.classList.add('outlier');
    return row;
  });
  function record(label,r,streak=false) {
    if (!r || (streak && r.n<2)) return $('div','record',$('small','',label),$('b','','Нет повторов'));
    const title=streak ? r.n+' подряд' : games(r.n)+' без';
    const text=when(r.from.t)+' — '+when(r.to.t)+' МСК\n#'+r.from.n+' → #'+r.to.n+
      '\n'+(streak ? X[r.c]+' во всех играх' : 'Без '+X[r.c])+' ('+games(r.n)+'). Вероятность на заданном отрезке — '+odds(r.score)+'.';
    const mark=$('span','x c-'+r.c,X[r.c]);
    const line=streak ? $('b','',mark,title) : $('b','',title,mark);
    const rare = r.score>=Math.log(20);
    const interval = clock(r.from.t)+' — '+clock(r.to.t);
    const item=inspect(text,$('small','',label),line,$('time','',interval,rare ? $('strong','exception',odds(r.score)) : null));
    item.classList.add('record');
    return item;
  }
  const same = s.longest.c===s.rarest.c && s.longest.n===s.rarest.n;
  const records=$('div','records',record('Самая длинная серия',s.best,true),
    record(same ? 'Самая длинная и редкая пауза' : 'Самая длинная пауза',s.longest),
    same ? null : record('Самая редкая пауза',s.rarest));
  if (same) records.classList.add('pair');
  const about=$('details','math',$('summary','','Как читать шкалы'),
    $('p','','Отсчёт идёт от последней игры периода. Знак ≥ означает, что до границы периода или пробела цвет не встретился. Серии и паузы считаем только по непрерывным записям.'),
    $('p','','Для цвета с долей p вероятность пропустить k игр подряд равна (1 − p)ᵏ, а выпасть k раз подряд — pᵏ. При равной длине паузы шкала растёт быстрее у частых цветов. Риска соответствует 5%, конец шкалы — 1%. Подсвечиваем до двух самых редких текущих пауз за риской.'),
    $('p','','Расчёт предполагает независимые вращения и равные сектора. Процент рядом с рекордом показывает, как часто такое событие встретилось бы в заранее выбранном отрезке этой длины. В длинной истории найти хотя бы один такой отрезок проще. Прошлые результаты не меняют шансы следующей игры.'));
  about.open=!!panel.querySelector('.math[open]');
  const {tens,pauses} = s;
  const svg = (name,attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    return el;
  };
  function scroller(kind,body) {
    const old = panel.querySelector('.'+kind);
    const distance = old ? old.scrollWidth-old.clientWidth-old.scrollLeft : 0;
    const pan = $('div','pan '+kind,body);
    requestAnimationFrame(()=>{pan.scrollLeft=pan.scrollWidth-pan.clientWidth-distance;});
    return pan;
  }
  function flow() {
    if (!tens.length) return pending('До первой десятки ещё '+games(10-s.total));
    const w=tens.length, hits=$('div','hits');
    const plot=svg('svg',{viewBox:'0 0 '+w+' 10',preserveAspectRatio:'none','aria-hidden':true});
    // Interpolate cumulative boundaries with identical easing. Every centre
    // remains exact, layers never cross and all four always add up to ten.
    const heights = Array(w).fill(0);
    for (const k of colors) {
      let d='', prev;
      tens.forEach((group,i)=>{
        const y = heights[i] += group.c[k];
        d += i ? ' C'+i+' '+prev+' '+i+' '+y+' '+(i+.5)+' '+y : 'M0 '+y+' H.5';
        prev = y;
      });
      const path=d+' H'+w;
      plot.prepend(svg('path',{d:path+' V0 H0Z',fill:'var(--'+k+')'}));
      if(k!=='Y') plot.append(svg('path',{d:path,stroke:'#101215','stroke-width':1.2,'vector-effect':'non-scaling-stroke',fill:'none'}));
    }
    const label = $('div','legend');
    const show = group => label.replaceChildren($('time','',clock(group.to.t)),...colors.map(k=>$('span','',$('i','c-'+k),X[k],$('b','',String(group.c[k])))));
    show(tens.at(-1));
    tens.forEach((g,i)=>{
      const tip=when(g.from.t)+' — '+clock(g.to.t)+'\n#'+g.from.n+' → #'+g.to.n+'\n'+colors.map(k=>X[k]+': '+g.c[k]).join('   ');
      const btn=inspect(tip,$('time','',clock(g.to.t)));
      btn.onpointerenter=btn.onfocus=btn.onclick=()=>{
        hits.querySelector('.current')?.classList.remove('current');
        btn.classList.add('current');
        show(g);
      };
      hits.append(btn);
    });
    const reset = () => {
      hits.querySelector('.current')?.classList.remove('current');
      hits.lastElementChild.classList.add('current');
      show(tens.at(-1));
    };
    reset();
    hits.onpointerleave=hits.onfocusout=reset;
    const graph=$('div','flow',plot,hits);
    graph.style.minWidth=w*50+'px';
    return $('div','',scroller('series',graph),label);
  }
  function bars() {
    if (!pauses.length) return pending('Нужно ещё '+(2-s.count.Y)+' × 10X');
    const max=Math.max(1,...pauses.map(p=>p.n));
    const row=$('div','bars',...pauses.map(({n,until})=>{
      const bar=$('i','c-Y',$('b','',String(n)));
      bar.style.height=n/max*100+'%';
      return inspect(when(until.t)+', #'+until.n+'\n'+games(n)+' между 10X',bar,$('time','',clock(until.t)));
    }));
    return scroller('intervals',row);
  }
  panel.replaceChildren(block(a,'Риска показывает долю на колесе',...share),block('С последнего выпадения','На '+when(lastTime)+' МСК. Порог 5%',...delays),
    ...(s.total>=2 ? [$('div','highlights',records,about)] : []),
    block(b,'Каждая отметка — 10 записей, новые справа',flow()),
    block(c,'Число записанных игр между двумя 10X',bars()));
}
setInterval(() => document.hidden || draw(), 1000);
document.addEventListener('visibilitychange', () => document.hidden || draw());

// The number of confirmations is asked only for the game under the pointer.
const minute = 60000;
const localInput = t => new Date(t + 180*minute).toISOString().slice(0,16);
by('start').value = localInput(Date.now()-3600000);
by('end').value = localInput(Date.now());
let period = '1440', custom, exported = [], lastStats = '', waiting, failed = '';
const archive = {M:new Map(), O:new Map(), G:new Map()};
const keyOf = g => g.n + '_' + g.d;
const stamp = t => new Date(t).toLocaleString('ru',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
function bounds(now) {
  const midnight = Math.floor((now+10800000)/86400000)*86400000-10800000;
  if (period === 'today') return [midnight, now];
  if (period === 'yesterday') return [midnight-86400000, midnight-1];
  if (period === 'custom') return custom;
  return [now - Number(period)*minute, now];
}
function choose(p) {
  by('charts').replaceChildren(); lastStats = '';
  period = p; failed = '';
  for (const b of by('periods').children) b.setAttribute('aria-pressed', b.dataset.p === p);
  if (came.has(project)) refreshStats(Date.now());
}
for (const b of by('periods').children) b.onclick = () => {
  by('range').hidden = b.dataset.p !== 'custom';
  if (b.dataset.p !== 'custom') choose(b.dataset.p);
  else by('start').focus();
};
by('range').onsubmit = e => {
  e.preventDefault();
  const a = +new Date(by('start').value+'+03:00'), b = +new Date(by('end').value+'+03:00');
  if (b < a || a > Date.now() || b-a >= 7*86400000) {
    by('end').setCustomValidity('Выберите до 7 суток. Начало должно быть в прошлом и не позже конца.');
    by('end').reportValidity(); return;
  }
  custom = [a, Math.min(Date.now(),b+minute-1)]; choose('custom');
};
by('range').oninput = () => by('end').setCustomValidity('');
by('retry').onclick = () => { failed = ''; refreshStats(Date.now()); };
function refreshStats(now) {
  const id = project, [start,end] = bounds(now), history = archive[id];
  const query = [id,period,custom].join('/');
  for (const g of raw[id]) history.set(keyOf(g),g);
  const list = [...history.values()].sort((a,b)=>b.t-a.t || b.n-a.n);
  const oldest = raw[id].at(-1)?.t;
  const until = Math.min(end,oldest);
  if (raw[id].length >= LIMIT) {
    if (oldest > history.previous && raw[id].some(g => keyOf(g) === history.lastKey)) {
      for (const interval of history.ranges || []) {
        if (interval[1] >= history.previous) interval[1] = Math.max(interval[1],oldest);
      }
    }
    history.previous = oldest;
    history.lastKey = keyOf(raw[id][0]);
  }
  const covered = history.ranges?.some(([a,b]) => a <= start && b >= until);
  const need = DB && raw[id].length >= LIMIT && until >= start && !covered;
  const status = by('coverage'), retry = by('retry'), dl = by('download');
  const label = stamp(start)+' — '+stamp(end)+' МСК';
  if (waiting && (!need || waiting.query !== query)) { waiting.controller.abort(); waiting = null; }
  retry.hidden = true;
  if (need) {
    dl.disabled = true; exported = []; lastStats = '';
    by('charts').replaceChildren();
    retry.hidden = failed !== query;
    status.textContent = label + (retry.hidden ? ', Загружаем историю…' : ', История загрузилась не полностью');
    if (!waiting && retry.hidden) {
      const job = waiting = {query, controller:new AbortController()};
      older(id,start,until,job.controller.signal).catch(() => {
        if (waiting === job) failed = query;
      }).finally(() => {
        if (waiting === job) { waiting = null; refreshStats(Date.now()); }
      });
    }
    return;
  }
  exported = list.filter(g => g.t >= start && g.t <= end);
  dl.disabled = !exported.length;
  const text = label+', '+(exported.length ? games(exported.length) : 'Нет записей за период');
  if (status.textContent !== text) status.textContent = text;
  const k = [query,exported.length,exported[0]?.t,exported.at(-1)?.t,now - exported[0]?.t > 600000,day(now)].join();
  if (lastStats === k) return;
  lastStats = k;
  drawCharts(exported.length ? {list:exported,step:exported.length > 1 ? shared(exported).step : 1} : null,now);
}
async function older(id,start,cursor,signal) {
  const history = archive[id];
  const until = cursor;
  while (cursor >= start) {
    const r = await fetch(url('feed/'+id,'orderBy=%22t%22&limitToLast=300&startAt='+start+'&endAt='+cursor),{signal});
    if (!r.ok) throw Error('history');
    const page = clean(id,await r.json());
    if (signal.aborted) return;
    for (const g of page) history.set(keyOf(g),g);
    if (page.length < 300 || page.at(-1).t === start) break;
    const next = page.at(-1).t;
    if (next >= cursor) throw Error('cursor');
    cursor = next;
  }
  (history.ranges ||= []).push([start,until]);
}
by('download').onclick = () => {
  const rows = exported.map(g => [PROJECTS[project],new Date(g.t).toISOString(),g.n,NAME[g.c],X[g.c]].join(';'));
  const file = new Blob(['\ufeffПроект;Время UTC;Игра;Цвет;Множитель\r\n'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a = $('a'); a.href = URL.createObjectURL(file); a.download = 'MajRoll-'+project+'-'+period+'.csv'; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};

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
document.addEventListener('focusout', hide);
document.addEventListener('focusin', e => { const r = target(e); if (r) show(r); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
document.addEventListener('scroll', hide, {passive: true, capture: true});
document.documentElement.addEventListener('pointerleave', hide);

function openMini() { if (location.hash === '#mini') document.querySelector('#mini details').open = true; }
openMini(); window.addEventListener('hashchange', openMini);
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
    if (polling) state('', 'Обновление каждые 15 с');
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
      if (s.val()) { online = true; clearTimeout(fallback); stopPolling(); state('', 'Лента подключена'); }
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
