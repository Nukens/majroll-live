import {ROUND, FRESH, preview, elapsedRounds, WHEEL, clean, shared, slots, stats, moscowDay, periodBounds, decades} from './model.js?v=19';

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
const overGames = n => 'за '+n.toLocaleString('ru')+' '+plural(n,'игру','игры','игр');
const zone = 'Europe/Moscow';
const clock = t => new Date(t).toLocaleTimeString('ru', {timeZone:zone,hour: '2-digit', minute: '2-digit'});
const day = t => new Date(t).toLocaleDateString('ru', {timeZone:zone,day: 'numeric', month: 'long'});
const shortDay = new Intl.DateTimeFormat('ru',{timeZone:zone,day:'numeric',month:'short'});
function dated(t,now=Date.now()) {
  const delta=moscowDay(now)-moscowDay(t);
  return (delta===0?'Сегодня':delta===1?'Вчера':shortDay.format(t))+', '+clock(t);
}
const when = t => moscowDay(t) === moscowDay(Date.now()) ? clock(t) : `${day(t)}, ${clock(t)}`;

const raw = {M: [], O: [], G: []}, came = new Set(), seen = new Set();
const fromHash = () => Object.keys(hashes).find(id => hashes[id] === location.hash);
let project = fromHash() || 'M', sign = '';
function select(id) {
  if (project !== id) {by('charts').replaceChildren(); lastStats=lastRibbon=failed='';}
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
    button.title='Последние 12 интервалов. Новые слева, пустые деления без записей.';
    label.textContent = top ? dated(top.t) : came.has(id) ? 'Нет записей' : 'Загрузка…';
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
    by('download').disabled = true; by('coverage').textContent = ''; by('current').hidden=true; by('retry').hidden = true;
    by('coverage').textContent = by('state').classList.contains('off')?'Нет связи с лентой. Повторяем подключение…':'Загружаем игры…';
    for (const id of ['ribbon','charts']) by(id).replaceChildren();
    return;
  }
  const now = Date.now(), l = groups[project], age = l ? now - l.list[0].t : Infinity;
  if (l && age < FRESH) countdown(age);
  // Redraw only when something changed: a game, a choice or one more silent round.
  const next = [project, moscowDay(now), l?.list[0].n, l?.list.length, Math.floor(now/15000), age < FRESH, l && elapsedRounds(age)].join();
  if (!force && next === sign) return;
  sign = next;

  paintTabs();
  refreshStats(now);
}
let lastRibbon = '';

function drawNow(l, age) {
  const top = l?.list[0];
  if (top && age < FRESH) {
    const bar = $('div', 'left', $('i'));
    by('now').replaceChildren($('div', 'big c-' + top.c, X[top.c]), $('div', '', $('strong', '', '#' + top.n), $('p', '', `${NAME[top.c]}, ${clock(top.t)}. Ждём следующую игру`), bar));
    countdown(age);
  } else {
    const empty=$('div','big none',$('span','','Нет данных'));
    const recent=raw[project][0];
    const message=top?'Лента на паузе':recent?'За этот период игр нет':'Ждём первую игру';
    const detail=recent?'Последняя запись — '+dated(recent.t).toLowerCase()+' МСК':'Новая игра появится здесь автоматически';
    const jump=$('button','outline','Открыть историю →');
    jump.onclick=()=>choose('history');
    by('now').replaceChildren(empty,$('div','quiet',$('strong','',message),$('p','',detail)),top?null:jump);
  }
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
const colors=Object.keys(X);
function svg(name,attrs) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  return el;
}
const pct = v => (100*v).toLocaleString('ru',{maximumFractionDigits:1})+'%';
const inspect = (label,...parts) => {
  const button = note($('button','inspect',...parts),label);
  button.setAttribute('aria-label',label);
  return button;
};
function overview(list) {
  const count={W:0,R:0,G:0,Y:0};
  for (const g of list) count[g.c]++;
  const total=list.length;
  const ring=svg('svg',{viewBox:'0 0 300 300','aria-hidden':true});
  // A fixed angular scale surrounds the actual distribution.
  for(let i=0;i<100;i++){
    ring.append(svg('path',{d:'M150 3v'+(i%5===0?9:4),transform:'rotate('+i*3.6+' 150 150)',stroke:i%5===0?'#838689':'#414549','stroke-width':1.4}));
  }
  const number=$('b','',total.toLocaleString('ru'));
  const unit=$('span','',plural(total,'игра','игры','игр'));
  const wheel=$('div','wheel',ring,$('div','hub',number,unit));
  const table=$('div','frequency',$('div','share labels',...['Цвет','Игр','','В ленте','На колесе'].map(t=>$('span','',t))));
  number.style.fontSize=Math.min(1,4.6/number.textContent.length)+'em';
  let cursor=0;
  const point=angle=>(150+112*Math.sin(angle))+' '+(150-112*Math.cos(angle));
  const reset=()=>{
    ring.removeAttribute('data-selected');
    for(const arc of ring.querySelectorAll('.selected'))arc.classList.remove('selected');
    for(const row of table.querySelectorAll('.selected'))row.classList.remove('selected');
  };
  for (const c of colors) {
    const n=count[c], v=n/total, w=WHEEL[c]/20;
    const theta=v*2*Math.PI;
    const inset=Math.min(.016,theta*.08);
    const d='M'+point(cursor+inset)+' A112 112 0 '+(theta-2*inset>Math.PI?1:0)+' 1 '+point(cursor+theta-inset);
    const arc=svg('path',{class:'arc',d,fill:'none',stroke:'var(--'+c+')','stroke-width':34});
    if (n) ring.append(arc);
    cursor+=theta;
    const bar=$('i','c-'+c), mark=$('u');
    bar.style.width = v*100+'%'; mark.style.left=w*100+'%';
    const row=$('button','share inspect',
      $('span','swatch',$('i','x c-'+c,X[c]),$('strong','',NAME[c])),
      $('span','amount',n.toLocaleString('ru')),$('span','track',bar,mark),
      $('b','',pct(v)),$('span','base',pct(w)));
    row.setAttribute('aria-label',X[c]+', '+NAME[c]+'. В ленте '+n+' из '+total+', '+pct(v)+'. На колесе '+pct(w));
    row.title='Доля в ленте — '+pct(v)+'. Риска на шкале — доля секторов на колесе.';
    const showColor=()=>{
      reset();
      ring.setAttribute('data-selected',c);
      arc.classList.add('selected');
      row.classList.add('selected');
    };
    row.onfocus=row.onclick=arc.onpointerenter=showColor;
    row.onpointermove=()=>{if(!row.classList.contains('selected'))showColor();};
    row.onblur=row.onpointerleave=arc.onpointerleave=reset;
    table.append(row);
  }
  return $('div','overview',wheel,table);
}

const compactChart=matchMedia('(max-width: 520px)');
compactChart.addEventListener('change',()=>by('charts').querySelector('.decades')?.dispatchEvent(new Event('resize-slices')));
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.flow')) by('charts').querySelector('.flow.pinned')?.dispatchEvent(new Event('dismiss-slice'));
});
function decadeHistory(list) {
  const count=Math.floor(list.length/10);
  if (!count) return block('Цвета по десяткам','',pending('До первой десятки ещё '+games(10-list.length)));
  const previous=by('charts').querySelector('.decades');
  let offset=Number(previous?.dataset.offset)||0;
  const prev=$('button','older','←'), next=$('button','newer','→'), position=$('span');
  prev.setAttribute('aria-label','Предыдущие десятки');
  next.setAttribute('aria-label','Следующие десятки');
  const controls=$('div','pager',prev,position,next);
  const title=$('h2','','Цвета по десяткам игр');
  const holder=$('div','flow-container');
  const host=$('section','decades',$('div','section-title',title,controls),holder);
  let batch;
  function render() {
    batch=compactChart.matches?5:10;
    offset=Math.min(Math.floor(offset/batch)*batch,Math.floor((count-1)/batch)*batch);
    host.dataset.offset=offset;
    prev.disabled=offset+batch>=count;
    next.disabled=offset===0;
    controls.hidden=count<=batch;
    const groups=decades(list,offset,batch), w=groups.length;
    position.textContent=(count-offset-w+1)+'–'+(count-offset)+' из '+count;

    // One x coordinate per observed group. The SVG paths, grid, cursor and
    // labels share the same knots. Only hit regions end halfway between knots.
    const span=Math.max(1,w-1);
    const x=i=>w===1 ? .5 : i/span;
    const plot=svg('svg',{viewBox:'0 0 '+span+' 10',preserveAspectRatio:'none','aria-hidden':true});
    const heights=Array(w).fill(0);
    for(const k of colors) {
      let d='',last;
      groups.forEach((g,i)=>{
        const y=heights[i]+=g.c[k];
        // Same easing on every layer keeps the four heights nonnegative
        // and summing to ten, even when a colour vanishes.
        d+=i?' C'+(i-2/3)+' '+last+' '+(i-1/3)+' '+y+' '+i+' '+y:'M0 '+y;
        last=y;
      });
      if(w===1)d+=' H1';
      if(groups.some(g=>g.c[k]))plot.prepend(svg('path',{d:d+' V0 H0Z',fill:'var(--'+k+')'}));
      if(k!=='Y')plot.append(svg('path',{d,stroke:'#111315','stroke-width':1.3,'vector-effect':'non-scaling-stroke',fill:'none'}));
    }
    const grid=$('div','cuts'), hits=$('div','hits');
    const card=$('div','slice-card'), cursor=$('div','cursor');
    const graph=$('div','flow',plot,grid,hits,cursor,card);
    const dismiss=$('button','dismiss','×');
    grid.setAttribute('aria-hidden','true');
    dismiss.setAttribute('aria-label','Закрыть десятку');
    const buttons=[], ticks=[];
    let active=-1, pinned=-1;
    const range=g=>dated(g.from.t)+' — '+(moscowDay(g.from.t)===moscowDay(g.to.t)?clock(g.to.t):dated(g.to.t));
    function show(i) {
      if(i===active)return;
      if(active>=0)ticks[active].classList.remove('lit');
      active=i;
      cursor.hidden=card.hidden=i<0;
      if(i<0)return;
      const g=groups[i], at=x(i);
      ticks[i].classList.add('lit');
      graph.style.setProperty('--at',at*100+'%');
      card.classList.toggle('before',at>.5);
      const rect=graph.getBoundingClientRect();
      card.classList.toggle('below',rect.top<155 || rect.bottom+180<=window.innerHeight);
      const totals=$('div','totals',...colors.map(c=>$('span','',$('i','c-'+c,X[c]),$('b','',String(g.c[c])))));
      const cells=$('div','ten-cells',...g.games.map(game=>{
        return inspect('#'+game.n+', '+X[game.c]+', '+dated(game.t),$('span','c-'+game.c,X[game.c]));
      }));
      card.replaceChildren($('div','slice-title',$('time','',range(g)),dismiss),totals,cells);
      card.inert=pinned<0;
      const knots=[];
      let sum=0;
      for(const c of colors){
        sum+=g.c[c];
        if(g.c[c] && sum<10){
          const mark=$('i');
          mark.style.top=sum*10+'%';
          knots.push(mark);
        }
      }
      cursor.replaceChildren(...knots);
    }
    function pin(i) {
      if(pinned>=0)buttons[pinned].setAttribute('aria-pressed','false');
      pinned=i;
      graph.classList.toggle('pinned',i>=0);
      if(i>=0)buttons[i].setAttribute('aria-pressed','true');
      show(i);
      card.inert=i<0;
    }
    const close=()=>pin(-1);
    dismiss.onclick=close;
    graph.addEventListener('dismiss-slice',close);
    groups.forEach((g,i)=>{
      const at=x(i), left=i===0?0:(x(i-1)+at)/2, right=i===w-1?1:(at+x(i+1))/2;
      const tick=$('div','cut',$('time','',clock(g.to.t)));
      tick.style.left=at*100+'%';
      if(w>1&&i===0)tick.classList.add('start');
      if(w>1&&i===w-1)tick.classList.add('end');
      grid.append(tick); ticks.push(tick);
      const btn=$('button');
      btn.style.left=left*100+'%';
      btn.style.width=(right-left)*100+'%';
      btn.setAttribute('aria-label','Десятка '+(count-offset-w+i+1)+', '+range(g)+'. '+colors.map(k=>X[k]+' — '+g.c[k]).join(', ')+'. По порядку: '+g.games.map(game=>X[game.c]).join(', '));
      btn.setAttribute('aria-pressed','false');
      btn.onfocus=()=>{if(pinned<0)show(i);};
      btn.onpointermove=e=>{if(e.pointerType==='mouse' && pinned<0)show(i);};
      btn.onclick=()=>pin(pinned===i?-1:i);
      btn.onkeydown=e=>{
        const shift=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
        if(!shift)return;
        e.preventDefault();
        const target=Math.min(w-1,Math.max(0,i+shift));
        if(pinned>=0)pin(target);
        buttons[target].focus({preventScroll:true});
      };
      hits.append(btn);buttons.push(btn);
    });
    graph.onpointerleave=()=>{if(pinned<0)show(-1);};
    graph.onfocusout=e=>{if(e.relatedTarget && !graph.contains(e.relatedTarget))close();};
    graph.onkeydown=e=>{if(e.key==='Escape'){buttons[active]?.focus({preventScroll:true});close();}};
    card.hidden=cursor.hidden=true;
    holder.replaceChildren(graph);
  }
  prev.onclick=()=>{offset+=batch;render();};
  next.onclick=()=>{offset-=batch;render();};
  host.addEventListener('resize-slices',render);
  render();
  return host;
}

function drawCharts(list,now) {
  hide();
  const panel=by('charts');
  if (!list.length) {
    if(view==='live') {panel.replaceChildren();return;}
    const recent=raw[project][0];
    const action=$('button','outline',recent?'К последним играм':'Сейчас');
    action.onclick=()=>{
      if (!recent) return choose('live');
      const day=moscowDay(recent.t);
      if (day>=moscowDay(Date.now())-1) return choose('history','both');
      custom=[recent.t-86400000+1,recent.t];choose('history','custom');
    };
    panel.replaceChildren($('div','empty',pending(recent?'За этот период игр нет':'В этом проекте пока нет записей'),action));
    return;
  }
  if(view==='history') {
    panel.replaceChildren(overview(list),decadeHistory(list));
    return;
  }
  const s=stats(shared(list),now);
  const odds = score => score>Math.log(10000) ? 'менее 0,01%' :
    (100*Math.exp(-score)).toLocaleString('ru',{maximumFractionDigits:2})+'%';
  const delays=s.delays.map(d=>{
    const {c,n,score,last,open,limit,highlight}=d;
    const value=(open?'≥ ':'')+games(n);
    const time=last ? dated(last.t,now) : 'Нет в периоде';
    const hint=[
      X[c]+(last ? ', '+time+' МСК, #'+last.n : ' за период не встречался'),
      open ? 'Подряд без цвета — '+value+'. Дальше граница периода или пробел.' :
        n ? 'После выпадения — '+games(n)+'.' : 'Выпал в последней записанной игре.',
      n ? 'Вероятность не увидеть '+X[c]+' '+overGames(n)+' — '+odds(score)+'.' : '',
      'Редкая пауза от '+limit+' игр. При независимых вращениях шанс '+X[c]+' остаётся '+pct(WHEEL[c]/20)+'%.'
    ].filter(Boolean).join('\n');
    const fill=$('i','c-'+c);
    // Keep the visual boundary exactly at the first qualifying whole game.
    fill.style.width=Math.min(100,n/limit*75)+'%';
    const gauge=$('span','gauge',fill);
    const flag=highlight ? (score>=Math.log(100)?'Очень редко':'Редкая пауза') : 'Редко от '+limit+' игр';
    const row=inspect(hint,$('span','x c-'+c,X[c]),last ? $('time','',time) : $('span','missing',time),
      $('span','meter',$('span','meter-top',$('b','',value),$('span','flag',flag)),gauge));
    row.classList.add('delay');
    if (highlight) row.classList.add('outlier',score>=Math.log(100)?'extreme':'rare');
    return row;
  });
  function record(label,r,streak=false) {
    if (!r || (streak && r.n<2)) return $('div','record',$('small','',label),$('b','','Нет повторов'));
    const title=streak ? r.n+' подряд' : games(r.n)+' без';
    const text=dated(r.from.t,now)+' — '+dated(r.to.t,now)+' МСК\n#'+r.from.n+' → #'+r.to.n+
      '\n'+(streak ? X[r.c]+' во всех играх' : 'Без '+X[r.c])+' ('+games(r.n)+'). Вероятность на заданном отрезке — '+odds(r.score)+'.';
    const mark=$('span','x c-'+r.c,X[r.c]);
    const line=streak ? $('b','',mark,title) : $('b','',title,mark);
    const rare = r.score>=Math.log(20);
    const oneDay=moscowDay(r.from.t)===moscowDay(r.to.t);
    const interval = dated(r.from.t,now)+' — '+(oneDay?clock(r.to.t):dated(r.to.t,now));
    const item=inspect(text,$('small','',label),line,$('time','',interval,rare ? $('strong','exception',odds(r.score)) : null));
    item.classList.add('record');
    return item;
  }
  const same = s.longest.c===s.rarest.c && s.longest.n===s.rarest.n;
  const records=$('div','records',record('Самая длинная серия',s.best,true),
    record(same ? 'Самая длинная и редкая пауза' : 'Самая длинная пауза',s.longest),
    same ? null : record('Самая редкая пауза',s.rarest));
  if (same) records.classList.add('pair');
  const about=$('details','math',$('summary','','Почему у цветов разные шкалы?'),
    $('p','','Возьмём 100 отрезков по шесть игр. В среднем в трёх из них не будет белого, а в 74 не будет жёлтого. Поэтому при одинаковой паузе полоса белого длиннее.'),
    $('p','','Риска на шкале паузы отмечает, со скольких игр пауза считается редкой. Такие отрезки встречаются не чаще чем в 5 случаях из 100, очень редкие — не чаще чем в 1 из 100. Подсвечиваем до двух самых необычных пауз.'),
    $('p','','Считаем до последней записи выбранного периода. Знак ≥ означает, что известна только часть паузы. Время без записей в расчёт не входит.'),
    $('p','','Проценты у рекордов относятся к заранее выбранному отрезку этой длины. Найти такой отрезок во всей истории проще. При независимых вращениях шанс следующего цвета остаётся прежним.'));
  about.open=!!panel.querySelector('.math[open]');
  const {pauses}=s;
  function scroller(kind,body) {
    const old = panel.querySelector('.'+kind);
    const distance = old ? old.scrollWidth-old.clientWidth-old.scrollLeft : 0;
    const pan = $('div','pan '+kind,body);
    requestAnimationFrame(()=>{pan.scrollLeft=pan.scrollWidth-pan.clientWidth-distance;});
    return pan;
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
  const head=(cls,...labels)=>$('div','chart-head '+cls,...labels.map(t=>$('span','',t)));
  const gaps=$('div','delays',$('h2','','Паузы по цветам'),
    head('delay-head','Последнее выпадение','Игр подряд без цвета'),...delays);
  const partial=s.delays.find(d=>d.open);
  if (partial) gaps.append($('p','break-note',partial.n < s.total
    ? '≥ означает «не меньше». Подряд после пропуска в ленте — '+games(partial.n)+'.'
    : '≥ означает «не меньше». Пауза могла начаться до первой записи.'));
  gaps.append(about);
  const liveGrid=$('div','live-stats',gaps);
  if (s.total>=2) liveGrid.append($('section','highlights',$('h2','','Рекорды периода'),records));
  panel.replaceChildren(liveGrid,block('Паузы между 10X','Число записанных игр между двумя 10X',bars()));
}
setInterval(() => document.hidden || draw(), 1000);
document.addEventListener('visibilitychange', () => document.hidden || draw());

// The number of confirmations is asked only for the game under the pointer.
const minute = 60000;
const localInput = t => new Date(t + 180*minute).toISOString().slice(0,16);
by('start').value = localInput(Date.now()-3600000);
by('end').value = localInput(Date.now());
let exported = [], lastStats = '', waiting, failed = '';
const archive = {M:new Map(), O:new Map(), G:new Map()};
const keyOf = g => g.n + '_' + g.d;
const stamp = t => shortDay.format(t)+', '+clock(t);
const longDate=new Intl.DateTimeFormat('ru',{timeZone:zone,day:'numeric',month:'short',year:'numeric'});
const fullDate=t=>longDate.format(t);
const main=document.querySelector('main');
let view='history', period='1440', custom;
const selections={history:'1440',live:'60'};
const shortPeriods=new Set(['15','60','180','today']);
const chooser=by('chooser'), presets=[...by('periods').children];
function setControls() {
  main.dataset.view=view;
  by('current').hidden=view!=='live';
  by('heading').textContent=view==='history'?'Частота цветов':'Лента игр';
  for(const b of by('modes').children) b.setAttribute('aria-pressed', b.dataset.view===view);
  for(const b of presets) {
    b.hidden=view==='live' && !shortPeriods.has(b.dataset.p);
    b.setAttribute('aria-pressed',b.dataset.p===period);
    if(b.dataset.p===period) by('selected-period').textContent=b.textContent;
  }
}
function choose(next,range) {
  view=next;
  period=selections[view]=range||selections[view];
  chooser.open=false;
  by('range').hidden=true;
  by('ribbon').scrollLeft=0;
  hide();
  failed=''; lastStats=''; lastRibbon='';
  setControls();
  by('charts').replaceChildren();
  draw(true);
}
for (const b of by('modes').children) b.onclick=()=>choose(b.dataset.view);
for (const b of presets) b.onclick=()=>{
  chooser.open=false;
  chooser.querySelector('summary').focus({preventScroll:true});
  if (b.dataset.p!=='custom') return choose(view,b.dataset.p);
  by('range').hidden=false;
  by('start').focus();
};
document.addEventListener('click',e=>{if(!chooser.contains(e.target)) chooser.open=false;});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && (chooser.open || !by('range').hidden)) {
    chooser.open=false; by('range').hidden=true; chooser.querySelector('summary').focus();
  }
});
by('cancelRange').onclick=()=>{by('range').hidden=true;chooser.querySelector('summary').focus();};
setControls();
by('range').onsubmit = e => {
  e.preventDefault();
  const a = +new Date(by('start').value+'+03:00'), b = +new Date(by('end').value+'+03:00');
  if (b < a || a > Date.now() || b-a >= 7*86400000) {
    by('end').setCustomValidity('Выберите до 7 суток. Начало должно быть в прошлом и не позже конца.');
    by('end').reportValidity(); return;
  }
  custom = [a, Math.min(Date.now(),b+minute-1)]; choose('history','custom');
};
by('range').oninput = () => by('end').setCustomValidity('');
by('retry').onclick = () => { failed = ''; refreshStats(Date.now()); };
function refreshStats(now) {
  const id=project, [start,end]=periodBounds(period,now,custom), history=archive[id];
  const query=[id,view,period,custom,moscowDay(now)].join('/');
  const oldest=raw[id].at(-1)?.t;
  const until=Math.min(end,oldest-1);
  if(history.snapshot!==raw[id]){
    if (history.previous<oldest && raw[id].some(g=>keyOf(g)===history.lastKey)) {
      for(const range of history.ranges||[]) if(range[1]>=history.previous-1) range[1]=Math.max(range[1],oldest-1);
    }
    history.snapshot=raw[id];
    history.previous=oldest;
    history.lastKey=raw[id].length?keyOf(raw[id][0]):null;
    for(const g of raw[id])history.set(keyOf(g),g);
    history.sorted=null;
  }
  const covered=history.ranges?.some(([a,b])=>a<=start && b>=until);
  const need=DB && raw[id].length>=LIMIT && until>=start && !covered;
  const status=by('coverage'), retry=by('retry'), dl=by('download');
  if (waiting && (!need || waiting.query!==query)) {waiting.controller.abort(); waiting=null;}
  retry.hidden=true;
  if (need) {
    dl.disabled=true; exported=[];lastStats=lastRibbon='';
    by('charts').replaceChildren();by('current').hidden=true;
    retry.hidden=failed!==query;
    if(!retry.hidden) status.textContent='Не удалось загрузить весь период';
    if (!waiting && retry.hidden) {
      status.textContent='Загружаем историю…';
      const job=waiting={query,controller:new AbortController()};
      older(id,start,until,job.controller.signal,n=>{
        if(waiting===job)status.textContent='Загружаем историю… '+games(n);
      }).catch(()=>{if(waiting===job)failed=query;}).finally(()=>{
        if(waiting===job){waiting=null;refreshStats(Date.now());}
      });
    }
    return;
  }
  const list=history.sorted??= [...history.values()].sort((a,b)=>b.t-a.t || b.n-a.n);
  // Newest first. Keep wide, already downloaded ranges out of subsequent short renders.
  let lo=0, hi=list.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].t>end)lo=mid+1;else hi=mid;}
  const first=lo; hi=list.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].t>=start)lo=mid+1;else hi=mid;}
  const count=lo-first, last=list[first];
  let scope=stamp(start)+' — '+stamp(end)+' МСК';
  if(period==='all'){
    scope='Всё время';
    if(count){
      scope=fullDate(list[lo-1].t);
      if(moscowDay(list[lo-1].t)!==moscowDay(last.t))scope+=' — '+fullDate(last.t);
    }
  }
  const text=scope+(view==='live'?' / '+games(count):'');
  if(status.textContent!==text)status.textContent=text;
  dl.disabled=!count;
  by('current').hidden=view!=='live';
  const k=[query,first,count,last?.t,list[lo-1]?.t,moscowDay(now)].join();
  if (lastStats!==k) {
    lastStats=k;
    exported=count===list.length?list:list.slice(first,lo);
    drawCharts(exported,now);
  }
  if(view==='live') {
    const age=count?now-last.t:Infinity;
    const ribbonKey=[k,elapsedRounds(age),age<FRESH].join();
    if(ribbonKey!==lastRibbon){
      lastRibbon=ribbonKey;
      const lane=count?shared(exported):null;
      drawNow(lane,age); drawRibbon(lane,now);
    }
  }
}

// Covered intervals are inclusive and merged as pages arrive. A cancelled
// request can resume at the next missing interval without rereading the tail.
function rememberRange(history,a,b) {
  const ranges=(history.ranges||[]).concat([[a,b]]).sort((x,y)=>x[0]-y[0]);
  history.ranges=[];
  for(const [left,right] of ranges) {
    const prev=history.ranges.at(-1);
    if(prev && left<=prev[1]+1)prev[1]=Math.max(prev[1],right);
    else history.ranges.push([left,right]);
  }
}
async function older(id,start,cursor,signal,progress) {
  const history=archive[id];
  while(cursor>=start) {
    const range=history.ranges?.findLast(([a])=>a<=cursor);
    if(range && range[1]>=cursor){cursor=range[0]-1;continue;}
    const from=Math.max(start,range?range[1]+1:0);
    const request=new AbortController();
    const cancel=()=>request.abort();
    const timeout=setTimeout(cancel,15000);
    signal.addEventListener('abort',cancel,{once:true});
    let data;
    try {
      const r=await fetch(url('feed/'+id,'orderBy=%22t%22&limitToLast=300&startAt='+from+'&endAt='+cursor),{signal:request.signal});
      if(!r.ok)throw Error('history');
      data=await r.json();
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort',cancel);
    }
    const page=clean(id,data);
    if(signal.aborted)return;
    for(const g of page)history.set(keyOf(g),g);
    history.sorted=null;
    progress(history.size);
    // Keep a full page's oldest millisecond for the next query in case of ties.
    const next=Object.keys(data||{}).length<300?from-1:page.at(-1)?.t;
    if(next==null || next>=cursor)throw Error('cursor');
    rememberRange(history,next+1,cursor);
    cursor=next;
  }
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

function openMini() {
  if(['#about','#mini'].includes(location.hash)) document.querySelector(location.hash+' details').open=true;
}
for(const a of document.querySelectorAll('a[href="#about"]'))a.onclick=()=>document.querySelector('#about details').open=true;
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
      if (s.val()) { online = true; clearTimeout(fallback); stopPolling(); state('', 'Автообновление включено'); }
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
