// Pure rules of the feed, no page code. Checked by live_feed/test_site.mjs.
// A game lasts ~45.5 s everywhere. Its number grows by 1 or by 2, depending on the server.
export const ROUND = 45500, FRESH = 65000, TWIN = 180000;
export const WHEEL = {W: 9, R: 6, G: 4, Y: 1};   // sectors out of 20

// Feed v1: Firebase objects are keyed by game number and UTC day.
// Fixtures and normalized snapshots may be passed as arrays.
const sound = raw => Object.entries(raw || {}).flatMap(([key,g]) =>
  g && Object.hasOwn(WHEEL,g.c) && Number.isSafeInteger(g.n) && Number.isSafeInteger(g.d)
    && Number.isSafeInteger(g.t) && g.t > 0 && g.t <= 8640000000000000
    && (Array.isArray(raw) || key === g.n+'_'+g.d) ? [g] : []);
export const clean = (id, raw) => sound(raw).map(g => ({...g, p: id})).sort((a, b) => b.t - a.t || b.n - a.n);

// Majestic and Russia Online turn one wheel: same number, same minutes, same colour.
// Enough contradictions show them separately again.
export function sameWheel(M, O) {
  const other = new Map(O.map(g => [g.n, g]));
  const pairs = M.map(g => [g, other.get(g.n)]).filter(([a, b]) => b && Math.abs(a.t - b.t) < TWIN);
  const same = pairs.filter(([a, b]) => a.c === b.c).length;
  return {pairs: pairs.length, same, one: pairs.length < 4 || same / pairs.length >= .6};
}
export function join(M, O) {
  const all = [];
  for (const g of [...M, ...O].sort((a, b) => b.t - a.t || b.n - a.n)) {
    const twin = all.findLast(x => x.n === g.n && x.t - g.t < TWIN);
    if (!twin) all.push({...g, also: []});
    else if (twin.p !== g.p && twin.c === g.c) twin.also.push(g);
  }
  return all;
}

// How much the number grows per game, read from neighbours close in time.
function stepOf(games) {
  const votes = {1: 0, 2: 0};
  games.forEach((a, i) => games.slice(i + 1, i + 4).forEach(b => {
    const rounds = Math.round((a.t - b.t) / ROUND);
    if (rounds < 1 || rounds > 20 || Math.abs((a.t - b.t) / rounds - ROUND) > 6000) return;
    const step = (a.n - b.n) / rounds;
    if (votes[step] != null) votes[step]++;
  }));
  return votes[2] > votes[1] ? 2 : 1;
}

// Every server counts its own games. Numbers that can continue each other are one wheel.
export function split(games) {
  const lanes = [];
  for (const g of games) {            // newest first
    const lane = lanes.find(l => { const p = l.at(-1), d = p.n - g.n; return d >= 0 && d <= 8 + 2.4 * (p.t - g.t) / ROUND; });
    if (!lane) lanes.push([g]);
    else if (lane.at(-1).n !== g.n) lane.push(g);
  }
  return lanes.flatMap(l => {
    const step = stepOf(l);
    const parts = step === 2 ? [0, 1].map(r => l.filter(g => g.n % 2 === r)).filter(p => p.length) : [l];
    return parts.map(list => ({step, list}));
  }).sort((a, b) => b.list[0].t - a.list[0].t);
}

// Project-wide history. Numbering can restart, but that does not create a server.
export function shared(list) { return list.length ? {list, step:stepOf(list)} : null; }
function distance(a,b,step) {
  const jump = a.n-b.n, dt = a.t-b.t;
  if ((jump === 1 || jump === 2) && Math.abs(dt-ROUND) <= 6000) return 1;
  if (jump === 2 && Math.abs(dt-2*ROUND) <= 12000) return 2;
  const d = jump/step;
  return Number.isInteger(d) && d > 0 && d <= 8 + 2.4*(a.t-b.t)/ROUND ? d : null;
}
// The ribbon follows numbers: a game nobody saw keeps its own empty place,
// a long silence becomes one mark with the count. Newest first.
// Timing resolves a local switch between +1 and +2.
export const elapsedRounds = age => Math.max(0, Math.floor(age / ROUND));
export function preview(lane, now, size = 12) {
  const cells = Array(size).fill(null);
  if (!lane) return cells;
  const {list, step} = lane, offset = elapsedRounds(now - list[0].t);
  let index = offset;
  for (const [i,g] of list.entries()) {
    if (i) {
      const delta = distance(list[i-1],g,step);
      if (!delta) break;
      index += delta;
    }
    if (index >= size) break;
    if (Number.isInteger(index)) cells[index] = g.c;
  }
  return cells;
}
export function slots({step, list}, now, most = 8) {
  const out = [], empty = (count, from, until, next, guess) => {
    if (count <= 0) return;
    if (count > most) out.push({gap: count, from, until, guess});
    else for (let i = 0; i < count; i++) out.push({empty: next - i * step, guess});
  };
  const silent = now - list[0].t, missed = elapsedRounds(silent);
  empty(missed, list[0].t, now, list[0].n + missed * step, true);
  list.forEach((g, i) => {
    out.push({game: g});
    const next = list[i + 1];
    if (next) {
      const d = distance(g,next,step);
      if (d) empty(d - 1, next.t, g.t, g.n - (g.n-next.n)/d, false);
      else out.push({boundary:true});
    }
  });
  return out;
}

// UTC timestamps, calendar boundaries in Moscow. Rolling day and calendar
// pair are intentionally separate choices. Ranges include both endpoints.
const MSK = 10800000, DAY = 86400000;
export const moscowDay = t => Math.floor((t+MSK)/DAY);
export function periodBounds(period,now,custom) {
  const midnight = moscowDay(now)*DAY-MSK;
  if (period === 'all') return [0,now];
  if (period === 'today') return [midnight, now];
  if (period === 'yesterday') return [midnight-DAY, midnight-1];
  if (period === 'both') return [midnight-DAY, now];
  if (period === 'custom') return custom;
  return [now - Number(period)*60000, now];
}

export function stats({step, list}, now) {
  const total = list.length, count = {W: 0, R: 0, G: 0, Y: 0}, since = {};
  list.forEach((g, i) => { count[g.c]++; since[g.c] ??= i; });
  // Scan from newest to oldest. A missing observation splits every streak.
  // Scores are -log(P) for a fixed window under independent spins.
  const colors = Object.keys(WHEEL);
  let best = {n:0}, longest = null, rarest = null, run = 0, span = 0;
  const gaps = Object.fromEntries(colors.map(c=>[c,0]));
  const weight = Object.fromEntries(colors.map(c=>[c,-Math.log1p(-WHEEL[c]/20)]));
  list.forEach((g,i)=>{
    const prev = list[i-1];
    const linked = prev && distance(prev,g,step)===1 &&
      Math.abs(prev.t-g.t-ROUND)<=12000 && [1,2].includes(prev.n-g.n);
    if (!linked) {
      run = 0;
      for(const c of colors) gaps[c]=0;
    }
    if (!i || (linked && span===i)) span++;
    run = linked && prev.c===g.c ? run+1 : 1;
    const score = -run*Math.log(WHEEL[g.c]/20);
    if (run>best.n || (run===best.n && score>best.score))
      best = {c:g.c,n:run,score,from:g,to:list[i-run+1]};
    for (const c of colors) {
      if (c===g.c) { gaps[c]=0; continue; }
      const n=++gaps[c], score=n*weight[c];
      if (!longest || n>longest.n || (n===longest.n && score>longest.score))
        longest={c,n,score,from:g,to:list[i-n+1]};
      if (!rarest || score>rarest.score)
        rarest={c,n,score,from:g,to:list[i-n+1]};
    }
  });
  const delays = colors.map(c=>{
    const n=Math.min(since[c]??span,span);
    const limit=Math.ceil(Math.log(20)/weight[c]);
    return {c,n,score:n*weight[c],limit,open:n===span,last:list[since[c]]};
  });
  const unusual = delays.filter(d=>d.n>=d.limit).sort((a,b)=>b.score-a.score).slice(0,2);
  for (const d of unusual) d.highlight=true;
  const hour = list.filter(g => now - g.t < 3600000).length;
  const yellow = list.map((g, i) => g.c === 'Y' ? i : -1).filter(i => i >= 0);
  const pauses = yellow.slice(1).map((v, i) => ({n: v - yellow[i] - 1, until: list[yellow[i]]})).reverse();
  const tens=decades(list);
  return {total, count, since, best, longest, rarest, delays, hour, hourMax: Math.floor(3600000 / ROUND), pauses, tens};
}

// Only materialize the displayed page. Group backwards from the newest
// observation, then present complete groups chronologically.
export function decades(list,offset=0,size=Infinity) {
  const tens=[];
  const end=Math.min(Math.floor(list.length/10),offset+size);
  for(let i=end-1;i>=offset;i--) {
    const games=list.slice(i*10,i*10+10).reverse();
    const c={W:0,R:0,G:0,Y:0};
    for(const g of games)c[g.c]++;
    tens.push({c,from:games[0],to:games[9],games});
  }
  return tens;
}
