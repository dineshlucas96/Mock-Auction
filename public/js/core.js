// Shared rules and numbers. Pure: no DOM, no clock, no Math.random. Money is in lakh rupees.
export const RULES = { maxSquad: 25, minSquad: 18, maxOverseas: 8, minBase: 30, cap: 13000, megaPurse: 15000,
  slabs: [1800, 1400, 1100, 1800, 1400], uncappedKeep: 400, maxKeep: 5, maxUncappedKeep: 2, keepPlusRtm: 6,
  deals: { mini: 1, mega: 2 }, side: 3, maxCash: 2000, megaCash: 1500, strikes: 3 };
export const GUIDE = { BAT: 7, WK: 2, AR: 5, PACE: 7, SPIN: 4 };
export const ROLE = { BAT: 'Batter', WK: 'Wicketkeeper', AR: 'All-rounder', BOWL: 'Bowler' };
const CATS = [['BA', 'batters', p => p.role === 'BAT'], ['AL', 'all-rounders', p => p.role === 'AR'], ['WK', 'wicketkeepers', p => p.role === 'WK'],
  ['FA', 'fast bowlers', p => p.role === 'BOWL' && p.bowl !== 'spin'], ['SP', 'spinners', p => p.role === 'BOWL' && p.bowl === 'spin']];

export function hash(...parts) {            // steady number in [0,1) for the same parts
  let h = 2166136261; const s = parts.join('|');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const gauss = (...p) => Math.sqrt(-2 * Math.log(1 - hash(...p, 'a'))) * Math.cos(6.283185 * hash(...p, 'b'));
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
export function shuffle(list, seed) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(hash(seed, 'shuffle', i) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const need = p => p.role === 'BOWL' ? (p.bowl === 'spin' ? 'SPIN' : 'PACE') : p.role;
export const shape = squad => squad.reduce((s, p) => (s[need(p)]++, s), { BAT: 0, WK: 0, AR: 0, PACE: 0, SPIN: 0 });
export const overseas = squad => squad.filter(p => p.os).length;
export const step = at => at < 100 ? 5 : at < 200 ? 10 : 20;
export const money = l => l == null ? '–' : Math.abs(l) >= 100 ? `₹${(l / 100).toFixed(2).replace(/\.?0+$/, '')} cr` : `₹${l} lakh`;
export const roundStep = l => Math.max(25, Math.round(l / 25) * 25);

// What the room thinks a player is worth. Our own game formula, not a forecast.
const RISING = { 'Vaibhav Sooryavanshi': 1900, 'Priyansh Arya': 900, 'Prabhsimran Singh': 900, 'Rajat Patidar': 1200, 'Digvesh Singh Rathi': 500, 'Ayush Mhatre': 700, 'Will Jacks': 700, 'Tim David': 800, 'Krunal Pandya': 700, 'Phil Salt': 1250 };
export function worth(p) {
  const age = p.age ?? 28, agef = age > 35 ? .55 : age > 32 ? .8 : age < 24 ? 1.2 : 1;
  if (p.fee != null) return Math.max(RISING[p.name] || 0, Math.round(60 + p.fee * .92 * (p.age ? agef : 1)));
  const [t, o, tt] = p.caps || [0, 0, 0], ipl = Math.min(p.ipl || 0, 140), prev = p.prevFee || 0;
  if (!p.capped) return Math.round((p.base + ipl * 4 + prev * .5) * agef);
  return Math.round((p.base + Math.min((t || 0) * .3 + (o || 0) * .6 + (tt || 0) * 1.4, 130) * 3 + ipl * 2 + prev * .45) * agef);
}
// How far a computer team may go: within ₹5 crore of his last fee. Without one, ₹10 crore for a capped player and ₹2 crore for an uncapped one.
export const AI = { swing: 500, capped: 1000, uncapped: 200 };
export const aiRange = p => p.prevFee != null ? [Math.max(0, p.prevFee - AI.swing), p.prevFee + AI.swing] : [0, p.capped ? AI.capped : AI.uncapped];
export const rating = p => Math.round(clamp(40 + 7.4 * Math.log2(Math.max(30, worth(p)) / 30), 36, 94));

// The four rounds. The first `main` players all come up; then starred players, 50 random uncapped players, and the unsold list.
export const MAIN = 128, UNCAPPED = 50;
export const ROUNDS = { main: 'Main round', fast: 'Accelerated round', uncapped: 'Uncapped round', final: 'Unsold round' };
export const NEXT = { main: 'fast', fast: 'uncapped', uncapped: 'final' };

// A team may bid when the hammer price still leaves the minimum base price for every slot up to 18.
export function maxBid(team) {
  if (team.squad.length >= RULES.maxSquad) return 0;
  return Math.max(0, team.purse - RULES.minBase * Math.max(0, RULES.minSquad - team.squad.length - 1));
}
export function blocked(team, p, amount) {
  if (team.squad.length >= RULES.maxSquad) return 'Squad is full (25)';
  if (p.os && overseas(team.squad) >= RULES.maxOverseas) return 'All 8 overseas places are filled';
  if (amount > maxBid(team)) return `Over your limit of ${money(maxBid(team))}`;
  return null;
}

// ---- The world: squads, purses and the list for one year ----
const copy = p => ({ ...p });
export function firstWorld(D) {
  return { year: 2027, kind: 'mini', cap: RULES.cap, sets: D.sets, list: D.list.map(copy),
    teams: Object.fromEntries(D.teams.map(t => [t.code, { code: t.code, name: t.name, captain: t.captain, purse: t.purse, squad: t.squad.map(copy) }])) };
}
// Anyone can be traded. Computer teams just do not offer these players themselves.
const untouchable = (team, p) => p.name === team.captain || team.squad.slice().sort((a, b) => worth(b) - worth(a)).slice(0, 2).some(x => x.id === p.id);

const captainOf = t => t.squad.some(p => p.name === t.captain) ? t.captain : t.squad.slice().sort((a, b) => worth(b) - worth(a))[0]?.name;

export function checkDeal(world, mode, d, deals = []) {     // d: {a, b, give:[ids from a], get:[ids from b], cash: paid by a (minus = received)}
  const A = world.teams[d.a], B = world.teams[d.b], c = d.cash;
  if (!A || !B || A === B) return 'Pick two teams';
  if (!Array.isArray(d.give) || !Array.isArray(d.get) || !(d.give.length + d.get.length)) return 'Pick at least one player';
  if (d.give.length > RULES.side || d.get.length > RULES.side) return 'Three players a side at most';
  if (!Number.isInteger(c) || Math.abs(c) > (mode === 'mega' ? RULES.megaCash : RULES.maxCash)) return 'Too much cash in one trade';
  if (new Set([...d.give, ...d.get]).size !== d.give.length + d.get.length) return 'A player is in the trade twice';
  const give = d.give.map(id => A.squad.find(p => p.id === id)), get = d.get.map(id => B.squad.find(p => p.id === id));
  if ([...give, ...get].some(p => !p)) return 'A player has already moved';
  if ([...give, ...get].some(p => p.moved)) return 'A player moves once in a window';
  const used = t => deals.filter(x => x.a === t).length;
  if (used(d.a) >= RULES.deals[mode]) return 'No trades left in this window';
  const fees = mode === 'mega' ? 0 : sum(get, p => p.fee) - sum(give, p => p.fee);
  if (mode !== 'mega') for (const [t, change, add, lose] of [[A, -fees - c, get, give], [B, fees + c, give, get]]) {
    const squad = t.squad.filter(p => !lose.includes(p)).concat(add), after = t.purse + change;
    if (squad.length > RULES.maxSquad) return `${t.code} would have more than 25 players`;
    if (overseas(squad) > RULES.maxOverseas) return `${t.code} would have more than 8 overseas players`;
    if (after < RULES.minBase * Math.max(0, RULES.minSquad - squad.length)) return `${t.code} could not fill its squad after this`;
  }
  return null;
}
export function judge(world, mode, d, seed) {               // team b (computer) answers: yes | cash | no
  const A = world.teams[d.a], B = world.teams[d.b], mega = mode === 'mega';
  const have = shape(B.squad), val = (p, coming) => {
    const w = worth(p) * (1 + .12 * gauss(seed, d.b, p.id)), short = GUIDE[need(p)] - have[need(p)];
    return Math.max(20, w * (coming ? (short > 0 ? 1.08 : .88) : 1.02) - (mega ? 0 : p.fee * .75));
  };
  const side = (ids, t, coming) => ids.map(id => val(t.squad.find(p => p.id === id), coming)).sort((x, y) => y - x).reduce((s, v, i) => s + v * [1, .85, .7][i], 0);
  const gain = side(d.give, A, true) + d.cash * .85, loss = side(d.get, B, false);
  const want = loss * 1.08 + 40;
  if (gain >= want) return { ans: 'yes' };
  const cash = d.cash + Math.ceil((want - gain) / .85 / 25) * 25;
  if (gain > loss * .45 && !checkDeal(world, mode, { ...d, cash })) return { ans: 'cash', cash };
  return { ans: 'no' };
}
export function applyDeal(world, mode, d) {
  const A = world.teams[d.a], B = world.teams[d.b], mega = mode === 'mega';
  const give = A.squad.filter(p => d.give.includes(p.id)), get = B.squad.filter(p => d.get.includes(p.id));
  const fees = mega ? 0 : sum(get, p => p.fee) - sum(give, p => p.fee);
  A.purse -= fees + d.cash; B.purse += fees + d.cash;
  A.cash = (A.cash || 0) - d.cash; B.cash = (B.cash || 0) + d.cash;
  A.squad = A.squad.filter(p => !give.includes(p)).concat(get.map(p => ({ ...p, moved: true, from: d.b })));
  B.squad = B.squad.filter(p => !get.includes(p)).concat(give.map(p => ({ ...p, moved: true, from: d.a })));
  for (const t of [A, B]) t.captain = captainOf(t);           // a traded captain is replaced
}
export function withDeals(world, mode, deals) { const w = structuredClone(world); deals.forEach(d => applyDeal(w, mode, d)); return w; }
export function offersFor(world, mode, code, seed, deals) {  // two computer teams come with an offer
  const out = [], me = world.teams[code];
  for (const t of shuffle(Object.keys(world.teams).filter(c => c !== code), seed + 'o')) {
    const mine = shuffle(me.squad.filter(p => !p.moved && p.name !== me.captain && worth(p) > 120), seed + t).slice(0, 5);
    const theirs = world.teams[t].squad.filter(p => !p.moved && !untouchable(world.teams[t], p));
    for (const m of mine) {
      const g = theirs.map(p => ({ p, gap: Math.abs(worth(p) - worth(m)) })).sort((x, y) => x.gap - y.gap)[0]; if (!g) continue;
      let d = { a: code, b: t, give: [m.id], get: [g.p.id], cash: 0 };
      const j = judge(world, mode, d, seed); if (j.ans === 'cash') d.cash = j.cash; else if (j.ans === 'no') continue;
      if (d.cash > 500 || checkDeal(world, mode, d, deals)) continue;
      out.push(d); break;
    }
    if (out.length === 2) break;
  }
  return out;
}

// ---- Mega Auction: keep up to five, at the fixed price of each slot ----
export const ask = p => roundStep(worth(p) * (.88 + .3 * hash(p.name, 'ask')));   // what a player traded in before a Mega Auction costs
export function keepBill(team, ids) {
  let slot = 0;
  const kept = ids.map(id => team.squad.find(p => p.id === id)).filter(Boolean).map(p => ({ p, price: p.capped ? RULES.slabs[slot++] ?? 1800 : RULES.uncappedKeep }));
  const stay = team.squad.filter(p => p.moved).map(p => ({ p, price: Math.max(RULES.uncappedKeep, ask(p)) }));
  const purse = RULES.megaPurse + (team.cash || 0) - sum(kept, k => k.price) - sum(stay, k => k.price);
  return { kept, stay, purse, rtm: RULES.keepPlusRtm - kept.length };
}
export function checkKeep(team, ids) {
  if (!Array.isArray(ids) || ids.length > RULES.maxKeep || new Set(ids).size !== ids.length) return 'Keep five players at most';
  const ps = ids.map(id => team.squad.find(p => p.id === id));
  if (ps.some(p => !p || p.moved)) return 'You cannot keep that player';
  if (ps.filter(p => !p.capped).length > RULES.maxUncappedKeep) return 'Two uncapped players at most';
  const b = keepBill(team, ids);
  if (b.purse < RULES.minBase * (RULES.minSquad - ids.length - b.stay.length)) return 'Your purse cannot cover that';
  return null;
}
export function autoKeep(team, seed) {
  const pool = team.squad.filter(p => !p.moved).map(p => ({ p, v: worth(p) * (1 + .15 * gauss(seed, team.code, p.id)) })).sort((a, b) => b.v - a.v);
  let ids = [];
  for (const { p, v } of pool) {
    if (ids.length === RULES.maxKeep) break;
    const next = [...ids, p.id]; if (checkKeep(team, next)) continue;
    const price = keepBill(team, next).kept.at(-1).price;
    if (v * 1.2 >= price && keepBill(team, next).purse >= 6500) ids = next;
  }
  return ids;
}

// What a squad still needs: how many more of each role, and the best three who can still come up.
export const WANT = { BAT: 6, WK: 2, AR: 4, PACE: 6, SPIN: 3 };
export function advice(g, code) {
  const t = g.teams[code], have = shape(t.squad), places = RULES.maxSquad - t.squad.length; if (g.phase === 'done' || places <= 0) return null;
  const pool = [...new Set([...g.queue.slice(g.pos + 1), ...g.rest, ...(g.round === 'final' ? [] : g.unsold)])].map(id => g.byId[id]).filter(p => !blocked(t, p, p.base)).sort((a, b) => worth(b) - worth(a));
  const needs = Object.keys(WANT).map(k => ({ k, have: have[k], buy: Math.max(0, WANT[k] - have[k]) })).filter(n => n.buy).sort((a, b) => b.buy / WANT[b.k] - a.buy / WANT[a.k]).map(n => ({ ...n, names: pool.filter(p => need(p) === n.k).slice(0, 3) }));
  return { needs, places, os: RULES.maxOverseas - overseas(t.squad), to18: Math.max(0, RULES.minSquad - t.squad.length), each: Math.floor(t.purse / Math.max(1, sum(needs, n => n.buy), RULES.minSquad - t.squad.length)) };
}

// ---- Game configs: everything the engine needs, as plain JSON ----
export const miniConfig = (world, seed, extra = {}) => ({ mode: 'mini', year: world.year, seed, sets: world.sets, lots: world.list, rtm: {}, start: structuredClone(world.teams), teams: world.teams, ...extra });

export function groupSets(players, size = 8, marquee = false) {
  const sets = [], lots = []; let rest = players.slice().sort((a, b) => worth(b) - worth(a));
  if (marquee) {
    const n = Math.max(12, rest.filter(p => worth(p) >= 1000).length), top = rest.slice(0, n); rest = rest.slice(n);
    for (let i = 0; i * size < n; i++) { sets.push({ code: 'M' + (i + 1), label: 'Marquee ' + (i + 1) }); top.slice(i * size, i * size + size).forEach(p => lots.push({ ...p, set: 'M' + (i + 1) })); }
  }
  const groups = [true, false].flatMap(c => CATS.map(([k, label, f]) => ({ k: (c ? '' : 'U') + k, label: (c ? 'Capped ' : 'Uncapped ') + label, ps: rest.filter(p => p.capped === c && f(p)) })));
  for (let i = 0; groups.some(g => g.ps.length > i * size); i++) for (const g of groups) {
    const ps = g.ps.slice(i * size, i * size + size); if (!ps.length) continue;
    const code = g.k + (i + 1); sets.push({ code, label: `${g.label} ${i + 1}` }); ps.forEach(p => lots.push({ ...p, set: code }));
  }
  return { sets, lots };
}
export const baseFor = p => p.base ?? (p.capped ? (worth(p) > 600 ? 200 : worth(p) > 250 ? 150 : 100) : worth(p) > 400 ? 50 : 30);
const release = (p, code) => ({ ...p, prev: code, prevFee: p.fee, base: baseFor(p) });
const signed = (k, how) => ({ ...k.p, fee: k.price, how });

export function megaConfig(world, keeps, seed, extra = {}) { // keeps: {code: {ids}}
  const teams = {}, rtm = {}, out = [];
  for (const t of Object.values(world.teams)) {
    const k = keeps[t.code] || { ids: autoKeep(t, seed) }, b = keepBill(t, k.ids);
    teams[t.code] = { ...t, purse: b.purse, squad: [...b.kept.map(x => signed(x, 'kept')), ...b.stay.map(x => signed(x, 'traded'))] };
    rtm[t.code] = b.rtm;
    out.push(...t.squad.filter(p => !p.moved && !k.ids.includes(p.id)).map(p => release(p, t.code)));
  }
  const g = groupSets([...out, ...world.list], 8, true);
  return { mode: 'mega', year: world.year, seed, sets: g.sets, lots: g.lots, rtm, start: structuredClone(teams), teams, ...extra };
}

// ---- Career: carry the squads into the next year ----
export const LAST_YEAR = 2029;
const capFor = year => year > 2028 ? RULES.megaPurse + 500 * (year - 2028) : RULES.cap + 500 * (year - 2027);   // after a mega auction the cap grows from the mega purse
export const modeOf = year => (year - 2028) % 3 === 0 ? 'mega' : 'mini';
export function nextWorld(game) {                            // a finished auction becomes next year's world
  const year = game.cfg.year + 1, id = p => ({ ...p, fee: p.fee, age: p.age ? p.age + 1 : undefined, how: undefined, moved: undefined });
  const teams = {};
  for (const t of Object.values(game.teams)) {
    const squad = t.squad.map(id), cap = captainOf({ ...t, squad });
    teams[t.code] = { code: t.code, name: t.name, captain: cap, squad, purse: capFor(year) - sum(squad, p => p.fee) };
  }
  const bought = new Set(Object.values(game.teams).flatMap(t => t.squad.map(p => p.id)));
  const list = game.cfg.lots.filter(p => !bought.has(p.id)).map(p => ({ ...p, set: undefined, age: p.age ? p.age + 1 : undefined }));
  return { year, kind: modeOf(year), cap: capFor(year), teams, list, sets: [] };
}
export function autoRelease(team, seed) {                    // ids a computer team lets go before a mini auction
  const sorted = team.squad.slice().sort((a, b) => (worth(a) / (a.fee + 60)) * (1 + .3 * gauss(seed, a.id)) - (worth(b) / (b.fee + 60)) * (1 + .3 * gauss(seed, b.id)));
  const n = clamp(3 + Math.floor(hash(seed, team.code) * 5), Math.max(0, team.squad.length - 19), Math.max(0, team.squad.length - 12));
  return sorted.filter(p => p.name !== team.captain).slice(0, n).map(p => p.id);
}
export function releaseWorld(world, mine, ids, seed) {
  const w = structuredClone(world), out = [];
  for (const t of Object.values(w.teams)) {
    const go = new Set(t.code === mine ? ids : autoRelease(t, seed));
    out.push(...t.squad.filter(p => go.has(p.id)).map(p => release(p, t.code)));
    t.squad = t.squad.filter(p => !go.has(p.id)); t.purse = w.cap - sum(t.squad, p => p.fee);
  }
  const g = groupSets([...out, ...w.list.map(p => ({ ...p, base: baseFor(p), fee: p.fee }))]);
  return { ...w, list: g.lots, sets: g.sets, released: true };
}
