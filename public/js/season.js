// The season after the auction. Pure and seeded. Ratings, fixtures and scores are made up for the game.
import { clamp, gauss, hash, overseas, rating, shuffle, sum } from './core.js';
export const MAX_OS = 4;
const rnd = m => { m.rs = (m.rs + 1) | 0; return hash(m.seed, m.rs); };
export function skills(p) {
  const r = rating(p), wob = 4 * gauss(p.name, 'skill');
  if (p.role === 'BOWL') return { bat: Math.round(clamp(16 + r * .2 + wob, 10, 42)), bowl: r };
  if (p.role === 'AR') return { bat: Math.round(clamp(r * .93 + wob, 25, 92)), bowl: Math.round(clamp(r * .93 - wob, 25, 92)) };
  return { bat: r, bowl: 12 };
}
const slim = p => ({ id: p.id, name: p.name, role: p.role, bowl: p.bowl, os: p.os, hand: p.hand, ...{ sk: skills(p) } });
export const canBowl = p => p.role === 'BOWL' || p.role === 'AR';

export function fixtures(codes, seed) {                      // circle method: 9 rounds, then 5 return rounds
  let c = shuffle(codes, seed + 'fx'); const rounds = [];
  for (let r = 0; r < 9; r++) { rounds.push(c.slice(0, 5).map((a, i) => r % 2 ? [a, c[9 - i]] : [c[9 - i], a])); c = [c[0], c[9], ...c.slice(1, 9)]; }
  return [...rounds, ...rounds.slice(0, 5).map(r => r.map(([a, b]) => [b, a]))];
}
export function newSeason(teams, mine, year, seed) {
  const codes = Object.keys(teams), s = { v: 1, year, seed, mine, round: 0, stage: 'league', fx: fixtures(codes, seed), results: [], stats: {}, out: {}, champion: null, runner: null, po: [],
    squads: Object.fromEntries(codes.map(c => [c, teams[c].squad.map(slim)])), table: Object.fromEntries(codes.map(c => [c, { p: 0, w: 0, l: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0 }])) };
  s.sheet = bestSheet(s, mine); return s;
}
export const fit = (s, code) => s.squads[code].filter(p => !(s.out[p.id] > 0));
export function sheetProblem(s, code, sh) {
  const by = Object.fromEntries(s.squads[code].map(p => [p.id, p])), xi = sh.xi.map(i => by[i]), all = [...xi, by[sh.impact]].filter(Boolean);
  if (xi.length !== 11 || xi.some(p => !p)) return `Pick 11 players (${xi.filter(Boolean).length} so far)`;
  if (!sh.impact || !by[sh.impact] || sh.xi.includes(sh.impact)) return 'Pick an impact player from the bench';
  if (all.some(p => s.out[p.id] > 0)) return 'An injured player is in the side';
  if (overseas(all) > MAX_OS) return 'Four overseas players at most, impact player included';
  if (!xi.some(p => p.role === 'WK')) return 'You need a wicketkeeper';
  if (xi.filter(canBowl).length < 5) return 'You need five bowling options in the eleven';
  return null;
}
export function bestSheet(s, code) {
  const pool = fit(s, code), xi = []; let os = 0;
  const best = f => pool.filter(p => !xi.includes(p) && f(p) && (!p.os || os < MAX_OS)), take = p => { if (p) { xi.push(p); if (p.os) os++; } };
  const top = (f, v) => take(best(f).sort((a, b) => v(b) - v(a))[0]);
  top(p => p.role === 'WK', p => p.sk.bat);
  for (let i = 0; i < 4; i++) top(p => p.role === 'BOWL', p => p.sk.bowl);
  for (let i = 0; i < 2; i++) top(p => p.role === 'AR', p => p.sk.bat + p.sk.bowl);
  while (xi.length < 11 && best(p => p.role === 'BAT' || p.role === 'WK').length) top(p => p.role === 'BAT' || p.role === 'WK', p => p.sk.bat);
  while (xi.length < 11 && best(() => true).length) top(() => true, p => Math.max(p.sk.bat, p.sk.bowl));
  while (xi.filter(canBowl).length < 5 && best(canBowl).length) { const drop = xi.filter(p => !canBowl(p)).sort((a, b) => a.sk.bat - b.sk.bat).find(p => p.role !== 'WK' || xi.filter(x => x.role === 'WK').length > 1); if (!drop) break; xi.splice(xi.indexOf(drop), 1); if (drop.os) os--; top(canBowl, p => p.sk.bowl); }
  xi.sort((a, b) => b.sk.bat - a.sk.bat);
  const n = xi.length; top(() => true, p => Math.max(p.sk.bat - 4, p.sk.bowl)); const impact = xi.length > n ? xi.pop() : null;
  const swap = impact && (canBowl(impact) && impact.sk.bowl > impact.sk.bat ? xi.filter(p => !canBowl(p) && (p.role !== 'WK')).at(-1) : xi.filter(canBowl).at(-1)) || xi.at(-1);
  return { xi: xi.map(p => p.id), impact: impact?.id, swap: swap?.id };
}
function side(s, code, sh) {                                 // the better batter of the pair bats, the better bowler bowls
  const by = Object.fromEntries(s.squads[code].map(p => [p.id, p])), xi = sh.xi.map(i => by[i]).filter(Boolean), a = by[sh.swap], b = by[sh.impact];
  if (!a || !b) return { bat: xi, bowl: xi };
  const change = xi.map(p => p === a ? b : p);
  return { bat: b.sk.bat > a.sk.bat ? change : xi, bowl: b.sk.bowl > a.sk.bowl ? change : xi };
}
export function openMatch(s, a, b, tag = '') {
  const seed = [s.seed, s.year, s.stage, s.round, a, b, tag].join('.'), m = { seed, rs: 0, a, b, inn: [], done: false, win: null, supers: 0, sides: {} };
  for (const c of [a, b]) m.sides[c] = side(s, c, c === s.mine && !sheetProblem(s, c, s.sheet) ? s.sheet : bestSheet(s, c));
  m.toss = rnd(m) < .5 ? a : b; return m;
}
export function startInnings(m, bat, sup = false) {
  const bowl = bat === m.a ? m.b : m.a, prev = m.inn.at(-1), target = prev && prev.sup === sup && prev.bat !== bat && !prev.closed ? prev.runs + 1 : null;
  if (prev) prev.closed = target != null;
  let order = m.sides[bat].bat; if (sup) order = order.slice().sort((x, y) => y.sk.bat - x.sk.bat).slice(0, 3);
  m.inn.push({ bat, bowl, sup, target, order: order.map(p => p.id), runs: 0, wk: 0, balls: 0, max: sup ? 6 : 120, maxWk: sup ? 2 : 10, s: 0, n: 1, next: 2, bowler: null, last: null, bs: {}, ws: {}, overs: [], ex: 0, log: [], closed: target != null });
  return m.inn.at(-1);
}
export const cur = m => m.inn.at(-1);
export const who = (m, code, id) => [...m.sides[code].bat, ...m.sides[code].bowl].find(p => p.id === id);
export function bowlers(m) {                                 // who may bowl the next over
  const i = cur(m); return m.sides[i.bowl].bowl.filter(p => canBowl(p) && p.id !== i.last && (i.ws[p.id]?.b || 0) < 24);
}
function chooseBowler(m) {
  const i = cur(m), over = i.balls / 6, left = Math.ceil((120 - i.balls) / 6), c = bowlers(m); if (!c.length) return m.sides[i.bowl].bowl.find(p => p.id !== i.last && (i.ws[p.id]?.b || 0) < 24);
  // never leave one bowler with overs that he would have to bowl back to back
  const rem = p => 4 - (i.ws[p.id]?.b || 0) / 6, forced = c.filter(p => rem(p) * 2 > left && !i.sup);
  return (forced.length ? forced : c).slice().sort((x, y) => score(y) - score(x))[0];
  function score(p) { return p.sk.bowl + (over < 6 || over >= 16 ? (p.bowl === 'spin' ? -8 : 6) : p.bowl === 'spin' ? 8 : 0) + rem(p) * 5 + hash(m.seed, i.balls, p.id) * 10; }
}
const APP = { steady: .82, normal: 1, attack: 1.22 }, FIELD = { defend: [.86, .86, 1.1], normal: [1, 1, 1], attack: [1.18, 1.12, .92] };
const OUTS = [['caught', .62], ['bowled', .2], ['lbw', .1], ['run out', .05], ['stumped', .03]];
export function ball(m, o = {}) {                            // o: approach, field, bowler, hand {q, loft}, aim (0..1)
  const i = cur(m);
  if (i.balls % 6 === 0 && !i.live) { const pick = o.bowler && bowlers(m).find(p => p.id === o.bowler); i.bowler = (pick || chooseBowler(m)).id; i.overs.push({ r: 0, w: 0 }); i.live = true; }
  const bat = who(m, i.bat, i.order[i.s]), bow = who(m, i.bowl, i.bowler), over = Math.floor(i.balls / 6);
  const B = i.bs[bat.id] ||= { r: 0, b: 0, f: 0, x: 0 }, W = i.ws[bow.id] ||= { b: 0, r: 0, w: 0 }, r = rnd(m);
  let approach = o.approach;
  if (!approach || approach === 'auto') { const req = i.target ? (i.target - i.runs) / Math.max(1, i.max - i.balls) * 6 : 0; approach = i.sup || over >= 16 || req > 10.5 ? 'attack' : i.wk > 5 && over < 14 || req && req < 6 ? 'steady' : 'normal'; }
  const f = FIELD[o.field] || FIELD.normal, ap = APP[approach], ph = over < 6 ? 1.06 : over < 16 && !i.sup ? .9 : 1.25;
  const d = clamp((bat.sk.bat - bow.sk.bowl) / 100 - (o.aim != null ? (o.aim - .5) * .55 : 0), -.8, .7), set = Math.min(B.b, 20) / 20;
  let wk = clamp(.047 * ph * ap * ap * f[0] * (1 - d * .95) * (1.12 - .24 * set), .012, .3), four = .115 * ph * ap * f[1] * (1 + d * .6), six = .058 * ph * ap * ap * f[1] * (1 + d * .9) * (.85 + .3 * set), one = .37 * f[2], two = .06, wide = .034;
  let ev = { runs: 0, bat: bat.id, bow: bow.id, over, n: i.balls % 6 + 1 };
  if (o.hand) { const { q, loft } = o.hand; wide = 0; wk = q > .78 ? .004 : q > .5 ? (loft ? .07 : .02) : q > .2 ? (loft ? .24 : .1) : (loft ? .42 : .26); six = loft ? (q > .78 ? .72 : q > .5 ? .24 : .02) : 0; four = q > .78 ? (loft ? .22 : .68) : q > .5 ? .24 : .03; one = q > .2 ? .4 : .12; }
  const cut = [['wide', wide], ['w', wk], ['6', six], ['4', four], ['2', two], ['1', one]]; let x = r, k = '0';
  for (const [name, p] of cut) { if (x < p) { k = name; break; } x -= p; }
  const O = i.overs.at(-1);
  if (k === 'wide') { i.runs++; i.ex++; W.r++; O.r++; ev.wide = true; ev.runs = 1; ev.k = 'wd'; }
  else {
    i.balls++; B.b++; W.b++; ev.k = k;
    if (k === 'w') {
      let y = rnd(m), how = 'caught'; for (const [n, p] of OUTS) { if (y < p) { how = n; break; } y -= p; }
      if (how === 'stumped' && bow.bowl !== 'spin') how = 'bowled';
      const keeper = m.sides[i.bowl].bowl.find(p => p.role === 'WK'), others = m.sides[i.bowl].bowl.filter(p => p !== bow), fl = how === 'stumped' ? keeper || others[0] : rnd(m) < .25 && keeper ? keeper : others[Math.floor(rnd(m) * others.length)];
      B.out = how === 'caught' ? `c ${fl.name} b ${bow.name}` : how === 'stumped' ? `st ${fl.name} b ${bow.name}` : how === 'run out' ? `run out (${fl.name})` : how === 'lbw' ? `lbw b ${bow.name}` : `b ${bow.name}`;
      if (how !== 'run out') W.w++; i.wk++; O.w++; ev.how = B.out; if (i.wk < i.maxWk) i.s = i.next++;
    } else { const n = +k; ev.runs = n; i.runs += n; B.r += n; W.r += n; O.r += n; if (n === 4) B.f++; if (n === 6) B.x++; if (n % 2) [i.s, i.n] = [i.n, i.s]; }
    if (i.balls % 6 === 0) { [i.s, i.n] = [i.n, i.s]; i.last = i.bowler; i.live = false; ev.overEnd = true; }
  }
  i.log.push(ev.k === 'w' ? 'W' : ev.k); if (i.log.length > 12) i.log.shift();
  if (i.balls >= i.max || i.wk >= i.maxWk || i.target && i.runs >= i.target) { i.over = true; if (i.target) finish(m); }
  return ev;
}
function finish(m) {
  const [x, y] = m.inn.slice(-2);
  if (x.runs === y.runs) { if (m.supers >= 5) { m.win = rnd(m) < .5 ? m.a : m.b; m.done = true; m.note = 'decided by the toss of a coin after five super overs'; } else { m.tied = true; } return; }
  m.win = x.runs > y.runs ? x.bat : y.bat; m.done = true; m.tied = false;
  m.note = x.sup ? 'won the super over' : y.runs > x.runs ? `won by ${10 - y.wk} wicket${10 - y.wk === 1 ? '' : 's'}` : `won by ${x.runs - y.runs} run${x.runs - y.runs === 1 ? '' : 's'}`;
}
export function nextInnings(m) {                             // after an innings ends: the chase, or a super over
  const i = cur(m); if (m.done) return null;
  if (m.tied) { m.supers++; m.tied = false; return startInnings(m, i.bat, true); }
  return startInnings(m, i.bowl, i.sup);
}
export function playOut(m, o) { if (!m.inn.length) startInnings(m, m.first || (rnd(m) < .5 ? m.a : m.b)); let g = 3000; while (!m.done && g--) { if (cur(m).over) nextInnings(m); ball(m, typeof o === 'function' ? o(m) : o); } return m; }
export function best(m) {
  const pts = {}, add = (id, c, v) => { (pts[id] ||= { id, c, v: 0 }).v += v; };
  m.inn.filter(i => !i.sup).forEach(i => { Object.entries(i.bs).forEach(([id, b]) => add(id, i.bat, b.r + b.f + b.x * 2)); Object.entries(i.ws).forEach(([id, w]) => add(id, i.bowl, w.w * 24 + Math.max(0, w.b * 1.4 - w.r))); });
  Object.values(pts).forEach(p => { if (p.c === m.win) p.v *= 1.15; }); return Object.values(pts).sort((x, y) => y.v - x.v)[0];
}
function record(s, m) {
  const main = m.inn.slice(0, 2), seen = new Set();
  main.forEach(i => {
    const st = id => { const x = s.stats[id] ||= { m: 0, r: 0, b: 0, hs: 0, f: 0, x: 0, w: 0, bb: 0, rc: 0, bw: 0, br: 0 }; if (!seen.has(id)) { seen.add(id); x.m++; } return x; };
    for (const [id, b] of Object.entries(i.bs)) { const x = st(id); x.r += b.r; x.b += b.b; x.f += b.f; x.x += b.x; x.hs = Math.max(x.hs, b.r); }
    for (const [id, w] of Object.entries(i.ws)) { const x = st(id); x.w += w.w; x.bb += w.b; x.rc += w.r; if (w.w > x.bw || w.w === x.bw && w.r < x.br) { x.bw = w.w; x.br = w.r; } }
  });
  const pom = best(m), r = { a: m.a, b: m.b, win: m.win, note: m.note, sc: main.map(i => [i.bat, i.runs, i.wk, i.balls]), pom: pom && who(m, pom.c, pom.id).name, stage: s.stage, round: s.round };
  s.results.push(r);
  if (s.stage === 'league') for (const c of [m.a, m.b]) {
    const t = s.table[c], me = main.find(i => i.bat === c), op = main.find(i => i.bat !== c), bf = i => i.wk === 10 ? 120 : i.balls;
    t.p++; if (m.win === c) { t.w++; t.pts += 2; } else t.l++; t.rf += me.runs; t.bf += bf(me); t.ra += op.runs; t.ba += bf(op);
  }
  return r;
}
export const nrr = t => t.p ? t.rf / t.bf * 6 - t.ra / t.ba * 6 : 0;
export const standings = s => Object.entries(s.table).map(([code, t]) => ({ code, ...t, nrr: nrr(t) })).sort((a, b) => b.pts - a.pts || b.nrr - a.nrr || b.w - a.w);
export function myMatch(s) { return pairs(s).find(p => p.includes(s.mine)) || null; }
export function pairs(s) { return s.stage === 'league' ? s.fx[s.round] : s.stage === 'done' ? [] : s.po; }
export function closeRound(s, mine) {                        // record my match, play the others, move the season on
  for (const [a, b] of pairs(s)) { const m = mine && [mine.a, mine.b].includes(a) && [mine.a, mine.b].includes(b) ? mine : playOut(openMatch(s, a, b)); record(s, m); }
  for (const id of Object.keys(s.out)) if (--s.out[id] <= 0) delete s.out[id];
  if (mine) for (const p of [...mine.sides[s.mine].bat]) if (hash(s.seed, s.year, s.stage, s.round, p.id, 'inj') < .022 && Object.keys(s.out).length < 3) s.out[p.id] = 1 + Math.floor(hash(p.id, s.round, 'len') * 3);
  const last = s.results.slice(-pairs(s).length), lose = r => r.win === r.a ? r.b : r.a;
  if (s.stage === 'league') { if (++s.round === 14) { const t = standings(s).map(x => x.code); s.stage = 'first'; s.top = t.slice(0, 4); s.po = [[t[0], t[1]], [t[2], t[3]]]; } }
  else if (s.stage === 'first') { s.stage = 'q2'; s.f1 = last[0].win; s.po = [[lose(last[0]), last[1].win]]; }
  else if (s.stage === 'q2') { s.stage = 'final'; s.po = [[s.f1, last[0].win]]; }
  else if (s.stage === 'final') { s.champion = last[0].win; s.runner = lose(last[0]); s.stage = 'done'; s.po = []; }
  if (sheetProblem(s, s.mine, s.sheet)) { s.sheet = bestSheet(s, s.mine); s.fixed = true; }
}
export function leaders(s, key) {
  const team = {}; Object.entries(s.squads).forEach(([c, sq]) => sq.forEach(p => { team[p.id] = { ...p, c }; }));
  return Object.entries(s.stats).map(([id, x]) => ({ ...x, p: team[id] })).sort((a, b) => b[key] - a[key] || (key === 'w' ? a.rc / (a.bb || 1) - b.rc / (b.bb || 1) : b.r / (b.b || 1) - a.r / (a.b || 1))).slice(0, 10);
}
export const total = s => sum(s.results, r => r.sc[0][1]) / Math.max(1, s.results.length);
