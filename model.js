// Pure rules of the feed, no page code. Checked by live_feed/test_site.mjs.
// A game lasts ~45.5 s everywhere. Its number grows by 1 or by 2, depending on the server.
export const ROUND = 45500, FRESH = 65000, TWIN = 180000;
export const WHEEL = {W: 9, R: 6, G: 4, Y: 1};   // sectors out of 20

const sound = raw => Object.values(raw || {}).filter(g => g && WHEEL[g.c] && Number.isFinite(g.n) && Number.isFinite(g.t));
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
  const d = (a.n-b.n)/step;
  return Number.isInteger(d) && d > 0 && d <= 8 + 2.4*(a.t-b.t)/ROUND ? d : null;
}
// The ribbon follows numbers: a game nobody saw keeps its own empty place,
// a long silence becomes one mark with the count. Newest first.
// Timing only affects the leading empty cells. Closed intervals use recorded numbers.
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
      if (d) empty(d - 1, next.t, g.t, g.n - step, false);
      else out.push({boundary:true});
    }
  });
  return out;
}

export function stats({step, list}, now) {
  const total = list.length, count = {W: 0, R: 0, G: 0, Y: 0}, since = {};
  list.forEach((g, i) => { count[g.c]++; since[g.c] ??= i; });
  let best = {n: 0}, run = null;
  list.forEach((g, i) => {            // only numbers that really go one after another
    const prev = list[i - 1];
    run = prev && prev.c === g.c && prev.n - g.n === step ? {...run, n: run.n + 1} : {c: g.c, n: 1};
    if (run.n > best.n) best = run;
  });
  const hour = list.filter(g => now - g.t < 3600000).length;
  const yellow = list.map((g, i) => g.c === 'Y' ? i : -1).filter(i => i >= 0);
  const pauses = yellow.slice(1).map((v, i) => ({n: v - yellow[i] - 1, until: list[yellow[i]]})).reverse();
  const tens = [];
  for (let i = 0; i + 10 <= total; i += 10) {
    const part = list.slice(i, i + 10), c = {W: 0, R: 0, G: 0, Y: 0};
    part.forEach(g => c[g.c]++); tens.unshift({c, from: part[9], to: part[0]});
  }
  return {total, count, since, best, hour, hourMax: Math.floor(3600000 / ROUND), pauses, tens};
}
