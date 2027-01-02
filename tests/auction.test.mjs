import test from 'node:test'; import assert from 'node:assert/strict';
import D from '../public/js/data.js'; import * as C from '../public/js/core.js'; import { Game } from '../public/js/engine.js'; import { Driver } from '../public/js/driver.js';
export function play(cfg, seed, humans = []) { const g = new Game(cfg), d = new Driver(g, { seed, humans }); d.rush(() => false, humans); d.stop(); return g; }
function legal(g) {
  for (const t of Object.values(g.teams)) {
    assert.ok(t.squad.length >= 18 && t.squad.length <= 25, `${t.code} has ${t.squad.length}`); assert.ok(C.overseas(t.squad) <= 8); assert.ok(t.purse >= 0);
    assert.equal(t.purse, g.cfg.start[t.code].purse - C.sum(g.bought(t.code), p => p.fee));
  }
  const ids = Object.values(g.teams).flatMap(t => t.squad.map(p => p.id)); assert.equal(new Set(ids).size, ids.length);
}
function rounds(g) {                                        // 128 in the main round, stars, 50 uncapped, then the unsold list
  const again = new Game(g.cfg), seen = { main: [], fast: [], uncapped: [], final: [] }; let unsold;
  for (const a of g.log) { again.apply(a); if (a.t === 'round') { assert.ok(!seen[a.name].length); if (a.name === 'final') unsold = a.ids; } if ((a.t === 'start' || a.t === 'next' || a.t === 'round') && again.phase === 'bidding') seen[again.round].push(again.lot.id); }
  const first = new Game(g.cfg).queue; assert.equal(first.length, 128); if (again.active.some(c => again.teams[c].squad.length < 25)) assert.deepEqual(seen.main, first);
  assert.ok(seen.uncapped.length <= 50 && seen.uncapped.every(id => !g.byId[id].capped)); assert.equal(new Set([...seen.main, ...seen.fast, ...seen.uncapped]).size, seen.main.length + seen.fast.length + seen.uncapped.length);
  return seen;
}
test('starred players always come up, and every unsold player gets a second call', () => {
  const cfg = C.miniConfig(C.firstWorld(D), 77), g = new Game(cfg), d = new Driver(g, { seed: 'st', humans: ['RCB'] }), star = [g.rest[3], g.rest[80], g.rest[150]]; d.stars = new Set(star);
  d.rush(() => g.phase === 'break'); assert.equal(g.next, 'fast'); assert.equal(g.order.length, 128); const a = d.roundAction(); assert.ok(star.every(id => a.ids.includes(id)) && a.ids.length > 10); d.rush(() => g.phase === 'break' && g.next === 'uncapped'); assert.equal(d.roundAction().ids.length, 50);
  d.rush(() => g.phase === 'break' && g.next === 'final'); const was = g.unsold; assert.ok(was.every(id => d.roundAction().ids.includes(id))); d.rush(() => false); d.stop(); assert.equal(g.phase, 'done'); const s = rounds(g); console.log('rounds', Object.entries(s).map(([k, v]) => k + ' ' + v.length).join(', ')); assert.ok(was.every(id => s.final.includes(id)));
  assert.throws(() => g.apply({ t: 'round', name: 'final', ids: [] }));
});
test('mini auctions finish with legal squads and replay exactly', () => {
  for (let s = 1; s <= 8; s++) { const cfg = C.miniConfig(C.firstWorld(D), s), g = play(cfg, 's' + s); legal(g); rounds(g);
    const r = Object.values(g.results).filter(x => x.team).map(x => x.price).sort((a, b) => b - a); console.log(s, 'sold', r.length, 'top', r.slice(0, 5).join(), 'left', Object.values(g.teams).map(t => t.purse).join());
    assert.deepEqual(new Game(cfg, g.log).teams, g.teams); }
});
test('mega auctions finish with legal squads', () => {
  for (let s = 1; s <= 5; s++) { const cfg = C.megaConfig({ ...C.firstWorld(D), year: 2028 }, {}, s), g = play(cfg, 'm' + s); legal(g); rounds(g);
    const r = Object.values(g.results).filter(x => x.team), p = r.map(x => x.price).sort((a, b) => b - a); console.log(s, 'lots', cfg.lots.length, 'sold', r.length, 'rtm', r.filter(x => x.rtm).length, 'top', p.slice(0, 5).join(), 'left', Object.values(g.teams).map(t => t.purse).join(), 'kept', Object.values(g.cfg.start).map(t => t.squad.length).join()); }
});
test('computer teams never pay more than the last fee, and buy what the squad lacks', () => {
  assert.deepEqual([{ prevFee: 1800, capped: true, base: 200 }, { prevFee: 20, base: 30 }, { capped: true, base: 200 }, { capped: false, base: 30 }].map(C.aiCap), [1800, 30, 1000, 200]);
  const w = C.firstWorld(D);
  for (const [cfg, s] of [[C.miniConfig(w, 21), 'a'], [C.miniConfig(w, 22), 'b'], [C.megaConfig({ ...w, year: 2028 }, {}, 23), 'c'], [C.megaConfig({ ...w, year: 2028 }, {}, 24), 'd']]) { const g = play(cfg, s);
    for (const [id, r] of Object.entries(g.results)) if (r.team) assert.ok(r.price <= C.aiCap(g.byId[id]), `${g.byId[id].name} went for ${r.price}`);
    for (const t of Object.values(g.teams)) { const had = C.shape(g.cfg.start[t.code].squad), has = C.shape(t.squad); for (const k in C.GUIDE) assert.ok(has[k] <= Math.max(had[k], C.GUIDE[k]) || t.squad.length <= 18, `${t.code} bought too many ${k}`); assert.ok(has.WK >= 2); } }
});
test('bidding rules', () => {
  const g = new Game(C.miniConfig(C.firstWorld(D), 3)); g.apply({ t: 'start' }); const base = g.player.base;
  g.apply({ t: 'bid', team: 'LSG' }); assert.equal(g.lot.price, base); assert.throws(() => g.apply({ t: 'bid', team: 'LSG' }));
  g.apply({ t: 'bid', team: 'DC' }); assert.equal(g.lot.price, base + C.step(base)); assert.throws(() => g.apply({ t: 'next' }));
  g.apply({ t: 'hammer' }); assert.equal(g.results[g.lot.id].team, 'DC');
  assert.deepEqual([95, 100, 190, 200, 900].map(C.step), [5, 10, 10, 20, 20]);
});
test('two full bars before a sale, and a new bid starts them again', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = new Game(C.miniConfig(C.firstWorld(D), 3)), clocks = [], d = new Driver(g, { seed: 'q', humans: ['LSG', 'MI'], onClock: (ms, n) => clocks.push([ms, n]) }); d.minds.bidder = () => null;
  d.act({ t: 'start' }); assert.deepEqual(clocks.at(-1), [5000, 1]); d.act({ t: 'bid', team: 'LSG' }); assert.deepEqual(clocks.at(-1), [10000, 2]);
  t.mock.timers.tick(9000); d.act({ t: 'bid', team: 'MI' }); t.mock.timers.tick(9999); assert.equal(g.phase, 'bidding'); t.mock.timers.tick(1); assert.equal(g.phase, 'sold'); assert.equal(g.results[g.lot.id].team, 'MI'); d.stop();
});
test('a pass is final for that player only', () => {
  const g = new Game(C.miniConfig(C.firstWorld(D), 3)); g.apply({ t: 'start' }).apply({ t: 'pass', team: 'LSG' }); assert.throws(() => g.apply({ t: 'bid', team: 'LSG' }), /passed/);
  g.apply({ t: 'bid', team: 'DC' }).apply({ t: 'hammer' }).apply({ t: 'next' }).apply({ t: 'bid', team: 'LSG' }); assert.equal(g.lot.leader, 'LSG');
});
test('right to match: raise, then match', () => {
  const cfg = C.megaConfig({ ...C.firstWorld(D), year: 2028 }, {}, 5), g = new Game(cfg); g.apply({ t: 'start' });
  const old = g.player.prev, w = g.active.find(c => c !== old), cards = g.rtm[old]; assert.ok(old);
  g.apply({ t: 'bid', team: w }).apply({ t: 'hammer' }); assert.equal(g.phase, 'rtm'); g.apply({ t: 'rtm', yes: true });
  assert.throws(() => g.apply({ t: 'raise', amount: g.lot.price + 1 })); g.apply({ t: 'raise', amount: g.lot.price + 100 }).apply({ t: 'match', yes: true });
  assert.equal(g.results[g.lot.id].team, old); assert.equal(g.rtm[old], cards - 1);
});
test('trades move fees, and captains and stars can go', () => {
  const w = C.firstWorld(D), A = w.teams.CSK, B = w.teams.MI, a = A.squad.find(p => p.name !== A.captain && !p.os), b = B.squad.find(p => p.name !== B.captain && !p.os), total = A.purse + B.purse, d = { a: 'CSK', b: 'MI', give: [a.id], get: [b.id], cash: 0 };
  for (const mode of ['mini', 'mega']) { const x = C.firstWorld(D), ca = x.teams.CSK.squad.find(p => p.name === x.teams.CSK.captain), cb = x.teams.MI.squad.find(p => p.name === x.teams.MI.captain), swap = { ...d, give: [ca.id], get: [cb.id] };
    assert.equal(C.checkDeal(x, mode, swap), null); C.applyDeal(x, mode, swap); for (const t of [x.teams.CSK, x.teams.MI]) assert.ok(t.squad.some(p => p.name === t.captain)); assert.ok(x.teams.MI.squad.some(p => p.id === ca.id)); }
  if (!C.checkDeal(w, 'mini', d)) { C.applyDeal(w, 'mini', d); assert.equal(A.purse + B.purse, total); assert.ok(A.squad.some(p => p.id === b.id && p.moved)); }
  assert.equal(C.judge(C.firstWorld(D), 'mini', { ...d, give: [], get: [b.id], cash: -1500 }, 1).ans, 'no');
  for (const t of D.teams) assert.ok(Array.isArray(C.offersFor(C.firstWorld(D), 'mini', t.code, 4, [])));
});
test('career runs 2027 to 2029', () => {
  for (let k = 1; k <= 5; k++) { let g = play(C.miniConfig(C.firstWorld(D), k), 'c' + k), w = C.nextWorld(g); assert.equal(w.kind, 'mega');
    g = play(C.megaConfig(w, {}, k + 10), 'd' + k); legal(g); w = C.nextWorld(g); assert.equal(w.kind, 'mini'); assert.equal(w.year, 2029);
    g = play(C.miniConfig(C.releaseWorld(w, 'RR', C.autoRelease(w.teams.RR, k), k + 20), k + 20), 'e' + k); legal(g); }
});
test('keeping five costs the price of the slot and nothing else', () => {
  const t = C.firstWorld(D).teams.MI, capped = t.squad.filter(p => p.capped).slice(0, 5), b = C.keepBill(t, capped.map(p => p.id)); assert.deepEqual(b.kept.map(k => k.price), [1800, 1400, 1100, 1800, 1400]); assert.equal(b.purse, 15000 - 7500); assert.equal(b.rtm, 1);
  const un = Object.values(C.firstWorld(D).teams).find(x => x.squad.some(p => !p.capped)), p = un.squad.find(x => !x.capped), q = un.squad.find(x => x.capped); assert.deepEqual(C.keepBill(un, [p.id, q.id]).kept.map(k => k.price), [400, 1800]);
});
test('the assistant counts what a squad still needs', () => {
  const g = new Game(C.miniConfig(C.firstWorld(D), 3)), t = g.teams.CSK, spin = t.squad.concat(g.cfg.lots).filter(p => C.need(p) === 'SPIN'); t.squad = [...t.squad.filter(p => C.need(p) !== 'SPIN'), spin[0]].slice(-15);
  const n = C.advice(g, 'CSK').needs.find(x => x.k === 'SPIN'); assert.equal(n.have, 1); assert.equal(n.buy, 2); assert.equal(n.names.length, 3); assert.ok(n.names.every(p => C.need(p) === 'SPIN' && !C.blocked(t, p, p.base)));
});
test('online, a bid sent in the last moment still counts', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = new Game(C.miniConfig(C.firstWorld(D), 3)), shown = [], d = new Driver(g, { seed: 'q', humans: ['LSG', 'MI'], lag: 600, onClock: ms => shown.push(ms) }); d.minds.bidder = () => null;
  d.act({ t: 'start' }); d.act({ t: 'bid', team: 'LSG' }); assert.equal(shown.at(-1), 10000); t.mock.timers.tick(10500); assert.equal(g.phase, 'bidding'); d.act({ t: 'bid', team: 'MI' }); t.mock.timers.tick(10600); assert.equal(g.results[g.lot.id].team, 'MI'); d.stop();
});
