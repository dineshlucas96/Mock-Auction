// Runs a Game: computer teams, the clock, fast-forward. Used in the browser (solo) and on the server (rooms).
import { GUIDE, RULES, UNCAPPED, aiCap, blocked, clamp, gauss, hash, maxBid, need, overseas, shape, shuffle, step, sum, worth } from './core.js';

export class Minds {                                         // what each computer team will pay; never sent to other players
  constructor(game, seed) {
    this.g = game; this.seed = seed; this.v = {};
    for (const p of game.cfg.lots) {
      const luck = hash(seed, p.id, 'luck'), young = !p.capped && (p.age || 25) <= 24;
      this.v[p.id] = Math.pow(worth(p), 1.12) * Math.exp(.42 * gauss(seed, p.id, 'mood')) * (luck > .94 ? (young ? 7 : 1.9) : 1);
    }
    const act = game.active.map(c => game.teams[c]), slots = sum(act, t => Math.max(2, 22 - t.squad.length));
    const tops = Object.values(this.v).sort((a, b) => b - a).slice(0, slots);
    this.k = clamp(sum(act, t => t.purse) * .95 / sum(tops), .3, 6); this.lists = {};
    this.norm = sum(act, t => t.purse) / slots;
  }
  likes(code, p) { return this.v[p.id] * Math.exp(.24 * gauss(this.seed, code, p.id)); }   // every team has its own eye for a player
  list(code, key) { return this.lists[code + key] ||= this.g.cfg.lots.filter(p => key === 'OS' ? p.os : need(p) === key).map(p => [p, this.likes(code, p)]).sort((a, b) => b[1] - a[1]).map(x => x[0]); }
  // Is he among the few this team is after? It counts the better players still to come that it can pay for.
  target(code, key, p, places, budget) {
    const g = this.g; if (this.at !== g.pos + g.round) { this.at = g.pos + g.round; this.coming = new Set(g.queue.slice(g.pos + 1)); }   // during a round only its own players count; between rounds a team stars a wider list
    let ahead = 0; for (const q of this.list(code, key)) { if (q === p) return true; if ((g.phase === 'break' ? !g.results[q.id] : this.coming.has(q.id)) && Math.min(this.k * this.v[q.id], aiCap(q)) <= budget && ++ahead >= places * (g.phase === 'break' ? 6 : 2)) return false; }
    return true;
  }
  wants(code, p, budget) {                                   // a team buys what its squad lacks, not everyone who comes up
    const g = this.g, t = g.teams[code], k = need(p), open = Math.min(GUIDE[k] - shape(t.squad)[k], RULES.maxSquad - t.squad.length);
    if (g.round === 'final' && t.squad.length < RULES.minSquad) return true;   // the last chance to reach a legal squad
    return open > 0 && this.target(code, k, p, open, budget) && (!p.os || this.target(code, 'OS', p, RULES.maxOverseas - overseas(t.squad), budget));
  }
  limit(code, p, late = this.g.round !== 'main') {
    const g = this.g, t = g.teams[code], short = GUIDE[need(p)] - shape(t.squad)[need(p)], to18 = RULES.minSquad - t.squad.length;
    if (blocked(t, p, p.base)) return 0;
    let v = this.k * this.likes(code, p) * (1 + .07 * Math.max(0, short));
    const left = Math.max(1, 22 - t.squad.length), places = 24 - t.squad.length - 1, keep = { main: 60, fast: 45, uncapped: 40, final: 0 }[late && g.round === 'main' ? 'fast' : g.round];
    const spare = Math.max(Math.min(maxBid(t), to18 > 0 ? p.base : 0), Math.min(maxBid(t), t.purse - keep * Math.max(0, places)));   // money put aside for the rounds still to come
    const most = spare * (left <= 2 ? 1 : left <= 5 ? .7 : .45); if (!this.wants(code, p, most)) return 0;
    const each = spare / left;                               // money for each open place: a rich team goes further, a poor one waits for its price
    v *= late || g.pos > 70 ? 1 + clamp(each / 150, 0, 5) : clamp(each / this.norm, .7, 2.5);
    if (late && each > p.base * 1.5 && t.squad.length < 23) v = Math.max(v, p.base * 1.2);   // money left and a place to fill
    v = Math.min(v, most);
    if (to18 > 0 && v < p.base && p.base <= 75 && (g.round === 'final' || hash(this.seed, code, p.id, 'fill') < .25)) v = p.base + 5;
    // Teams keep about three places for the later rounds, unless a real star comes up. Later on they take a chance on more players.
    if (!late && t.squad.length >= RULES.maxSquad - 3 && v < 450) return 0;
    if (late && hash(this.seed, code, p.id, 'late', g.round) < (t.squad.length < 22 ? .13 : .06)) v = Math.max(v, p.base * (1.15 + 2.2 * hash(this.seed, code, p.id, 'how')));
    if (to18 <= 0 && v < p.base * 1.1) return 0;
    return Math.min(v, spare, Math.max(p.base, aiCap(p) * (.85 + .15 * hash(this.seed, code, p.id, 'stop'))));   // never above his last fee, and not every team goes all the way
  }
  takes(code, p, price, slack) { return price <= aiCap(p) && this.limit(code, p) >= price * slack; }   // right to match: a little above the limit is fine, above the cap is not
  bidder(skip) {
    const g = this.g, amount = g.nextBid, can = g.active.filter(c => !skip.includes(c) && !g.whyNot(c) && this.limit(c, g.player) >= amount);
    return can.length ? can[Math.floor(hash(this.seed, g.log.length, 'who') * can.length)] : null;
  }
  stars(skip) {                                              // the players each computer team has starred among those not called yet
    const g = this.g, out = new Set();
    for (const c of g.active) if (!skip.includes(c)) {
      const n = g.teams[c].squad.length >= RULES.maxSquad ? 0 : clamp(Math.round((25 - g.teams[c].squad.length) * 1.2), 3, 16);
      g.rest.map(id => [id, this.limit(c, g.byId[id], true)]).filter(([id, v]) => v >= g.byId[id].base).sort((a, b) => b[1] - a[1]).slice(0, n).forEach(([id]) => out.add(id));
    }
    return out;
  }
  fillers(skip) {                                            // cheap players for computer teams that are still short of a full side
    const g = this.g, out = new Set(), pool = g.rest.map(id => g.byId[id]).filter(p => !p.os);
    for (const c of g.active) if (!skip.includes(c)) {
      const t = g.teams[c], n = Math.max(0, 19 - t.squad.length), s = shape(t.squad); if (!n) continue;
      pool.filter(p => !out.has(p.id)).sort((a, b) => a.base - b.base || (GUIDE[need(b)] - s[need(b)]) - (GUIDE[need(a)] - s[need(a)])).slice(0, n + 3).forEach(p => out.add(p.id));
    }
    return [...out];
  }
}

export const CLOCK = 5000, QUICK = 1300;                    // one bar, and one bar when no person is still in
export class Driver {
  // humans: list of team codes played by people. onAction(action) runs after every step.
  constructor(game, { seed, humans = [], room = false, onAction = () => {}, onClock = () => {}, speed = 1, lag = 0 }) {
    Object.assign(this, { game, humans, room, onAction, onClock, speed, lag, away: new Set(), stars: new Set(), timer: null });
    this.minds = new Minds(game, seed); this.seed = seed;
  }
  stop() { clearTimeout(this.timer); this.timer = null; }
  do(a) { this.game.apply(a); this.onAction(a); }
  // Is a person still able to bid for this player?
  live(solo = this.humans) { const g = this.game, here = solo.filter(c => !this.away.has(c)); return (here.length ? here : solo).some(c => !g.lot.passed.includes(c) && (g.lot.leader === c || !g.whyNot(c))); }
  // A player is sold only after two full bars without a new bid. With no bid at all, one bar and he is unsold.
  bars(solo) { return [this.live(solo) ? CLOCK : QUICK, this.game.lot.leader ? 2 : 1]; }
  // The next automatic step for this phase: [action, delay in ms at 1x], or null to wait for a person.
  plan(solo = this.humans) {
    const g = this.game, l = g.lot, human = c => solo.includes(c), think = (c, ms) => this.away.has(c) ? 4000 : ms, r = hash(this.seed, g.log.length, 'delay');
    switch (g.phase) {
      case 'bidding': {
        const team = this.minds.bidder(solo); if (team) return [{ t: 'bid', team }, this.live(solo) ? (l.leader && r > .9 ? CLOCK * 1.35 : 700 + r * 1900) : 350 + r * 700];   // now and then a team waits for the second bar
        const [bar, n] = this.bars(solo); return [{ t: 'hammer' }, bar * n];
      }
      case 'rtm': { const c = g.player.prev; return human(c) ? [{ t: 'rtm', yes: false }, think(c, 20000)] : [{ t: 'rtm', yes: this.minds.takes(c, g.player, l.price, .98) }, 2800]; }
      case 'raise': {
        if (human(l.leader)) return [{ t: 'raise', amount: 0 }, think(l.leader, 30000)];
        const lim = this.minds.limit(l.leader, g.player), one = step(l.price), n = Math.min(3, Math.floor((Math.min(lim * 1.05, aiCap(g.player)) - l.price) / one)), amount = l.price + one * n;
        return [{ t: 'raise', amount: n > 0 && !blocked(g.teams[l.leader], g.player, amount) ? amount : 0 }, 2800];
      }
      case 'match': { const c = g.player.prev, ok = !blocked(g.teams[c], g.player, l.price); return human(c) ? [{ t: 'match', yes: false }, think(c, 20000)] : [{ t: 'match', yes: ok && this.minds.takes(c, g.player, l.price, .95) }, 2800]; }
      case 'sold': return [{ t: 'next' }, !l.leader ? 1300 : g.log.at(-1).t === 'hammer' ? 2300 : 3800];
      case 'break': {                                        // people get time to star players before the accelerated round
        const a = this.roundAction(solo); if (!solo.length || !a.ids.length && g.next !== 'fast') return [a, 0];
        return [a, g.next === 'fast' ? 40000 : 6000];
      }
    }
    return null;                                             // ready, done
  }
  // Who comes up in the next round. `stars` holds the players starred by people.
  roundAction(solo = this.humans) {
    const g = this.game, name = g.next, mine = g.rest.filter(id => this.stars.has(id)); let ids;
    if (name === 'fast') { const all = this.minds.stars(solo); mine.forEach(id => all.add(id)); ids = g.rest.filter(id => all.has(id)); }
    else if (name === 'uncapped') { const free = g.rest.filter(id => !g.byId[id].capped); ids = shuffle([...mine.filter(id => free.includes(id)), ...shuffle(free.filter(id => !this.stars.has(id)), this.seed + 'u')].slice(0, UNCAPPED), this.seed + 'v'); }
    else ids = [...new Set([...g.unsold, ...mine, ...this.minds.fillers(solo)])];
    return { t: 'round', name, ids };
  }
  tick() {                                                   // schedule the next automatic step
    this.stop();
    const p = this.plan(); if (!p) return this.onClock(0);
    const g = this.game, wait = this.lag && g.phase === 'bidding' && this.live() ? (p[0].t === 'hammer' ? this.lag : this.lag / 2) : 0, ms = p[1] / this.speed + wait;   // online, a bid needs a moment to travel: the hammer waits a little longer than the bar shows
    // People see the full clock; a computer bid simply lands before it runs out.
    const [bar, n] = g.phase === 'bidding' ? this.bars() : [p[1], 1]; this.onClock(bar * n / this.speed, n);
    this.timer = setTimeout(() => {
      this.do(p[0].t === 'round' ? this.roundAction() : p[0]);   // stars may have changed while waiting
      if (ms < 1) for (let i = 0, q; i < 40 && (q = this.plan()) && q[1] / this.speed < 1; i++) this.do(q[0]);   // test speeds only
      this.tick();
    }, ms);
  }
  act(a) { this.do(a); if (a.t === 'pass' && this.timer && this.live()) return; this.tick(); }   // a pass does not give the others more time
                         // a person did something (throws when it is not allowed)
  // Play on at once until `until()` is true. Teams in `auto` are bid for by the computer.
  rush(until, auto = []) {
    this.stop(); const solo = this.humans.filter(c => !auto.includes(c)); let guard = 60000;
    while (guard-- && !until() && this.game.phase !== 'done') {
      const g = this.game; if (g.phase === 'ready') { this.do({ t: 'start' }); continue; }
      if (g.phase === 'break') { this.do(this.roundAction(solo)); continue; }
      this.do(this.plan(solo)[0]);
    }
    this.tick();
  }
}
