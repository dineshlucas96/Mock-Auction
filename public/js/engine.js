// The auction as a pure state machine. Same config + same actions = same game, on every device.
import { MAIN, NEXT, RULES, UNCAPPED, blocked, shuffle, step, worth } from './core.js';

export class Game {
  constructor(cfg, log = []) {
    this.cfg = cfg; this.log = [];
    this.teams = structuredClone(cfg.teams); this.rtm = { ...cfg.rtm };
    this.byId = Object.fromEntries(cfg.lots.map(p => [p.id, p]));
    this.queue = cfg.sets.flatMap(s => shuffle(cfg.lots.filter(p => p.set === s.code), cfg.seed + s.code)).map(p => p.id);
    this.rest = this.queue.splice(cfg.main || MAIN);          // not called in the main round
    this.pos = -1; this.from = 0; this.phase = 'ready'; this.round = 'main'; this.next = null; this.results = {}; this.order = []; this.lot = null;
    log.forEach(a => this.apply(a));
  }
  get player() { return this.lot && this.byId[this.lot.id]; }
  get active() { return Object.keys(this.teams).filter(c => !(this.cfg.idle || []).includes(c)); }
  get nextBid() { return !this.lot ? 0 : this.lot.leader ? this.lot.price + step(this.lot.price) : this.player.base; }
  get unsold() { return this.order.filter(id => this.results[id]?.unsold); }
  setOf(id) { return this.cfg.sets.find(s => s.code === this.byId[id].set); }
  whyNot(code) {
    if (this.phase !== 'bidding') return 'Bidding is not open';
    if (!this.active.includes(code)) return 'This team is sitting out';
    if (this.lot.passed.includes(code)) return 'You passed on this player';
    if (this.lot.leader === code) return 'You hold the top bid';
    return blocked(this.teams[code], this.player, this.nextBid);
  }
  rtmTeam() {                                    // the old team may match, if it has a card and room
    const p = this.player, l = this.lot;
    if (!l.leader || !p.prev || p.prev === l.leader || !(this.rtm[p.prev] > 0) || !this.active.includes(p.prev)) return null;
    return blocked(this.teams[p.prev], p, l.price) ? null : p.prev;
  }
  settle(code, price, viaRtm) {
    const p = this.player, t = this.teams[code];
    t.purse -= price; t.squad.push({ ...p, fee: price, how: viaRtm ? 'rtm' : 'bought' });
    if (viaRtm) this.rtm[code]--;
    this.results[p.id] = { team: code, price, rtm: !!viaRtm }; this.order.push(p.id); this.phase = 'sold';
  }
  open(i) { this.pos = i; this.lot = { id: this.queue[i], price: 0, leader: null, bids: [], passed: [] }; this.phase = 'bidding'; }
  allowed(name) { return name === 'final' ? [...this.unsold, ...this.rest] : name === 'uncapped' ? this.rest.filter(id => !this.byId[id].capped) : this.rest; }
  advance() {
    const i = this.pos + 1;
    if (this.active.every(c => this.teams[c].squad.length >= RULES.maxSquad)) this.next = null;
    else if (i < this.queue.length) return this.open(i);
    else this.next = NEXT[this.round];
    if (this.next && !this.allowed(this.next).length) { this.round = this.next; return this.advance(); }
    this.lot = null;
    if (this.next) { this.phase = 'break'; return; }
    this.rest.forEach(id => { this.results[id] = { uncalled: true }; }); this.phase = 'done';
  }
  apply(a) {
    const l = this.lot, bad = m => { throw new Error(m); }, is = ph => this.phase === ph || bad(`Not possible now (${this.phase})`);
    switch (a.t) {
      case 'start': is('ready'); this.open(0); break;
      case 'bid': { const w = this.whyNot(a.team); if (w) bad(w); const price = this.nextBid; l.price = price; l.leader = a.team; l.bids.push([a.team, price]); break; }
      case 'pass': is('bidding'); if (!this.active.includes(a.team) || l.leader === a.team) bad('You cannot pass now'); if (!l.passed.includes(a.team)) l.passed.push(a.team); break;
      case 'hammer': is('bidding');
        if (!l.leader) { this.results[l.id] = { unsold: true }; this.order.push(l.id); this.phase = 'sold'; }
        else if (this.rtmTeam()) this.phase = 'rtm'; else this.settle(l.leader, l.price); break;
      case 'rtm': is('rtm'); if (a.yes) this.phase = 'raise'; else this.settle(l.leader, l.price); break;
      case 'raise': { is('raise'); const n = a.amount || 0;
        if (n) { if (!Number.isInteger(n) || n < l.price + step(l.price) || n % 5) bad('Raise by at least one bid step'); const w = blocked(this.teams[l.leader], this.player, n); if (w) bad(w); l.price = n; l.raised = true; this.phase = 'match'; }
        else this.settle(this.player.prev, l.price, true); break; }
      case 'match': is('match'); if (a.yes) { const w = blocked(this.teams[this.player.prev], this.player, l.price); if (w) bad(w); this.settle(this.player.prev, l.price, true); } else this.settle(l.leader, l.price); break;
      case 'next': is('sold'); this.advance(); break;
      case 'round': { is('break'); if (a.name !== this.next) bad('That is not the next round');
        const ok = new Set(this.allowed(a.name)), ids = [...new Set(a.ids)].filter(id => ok.has(id)).slice(0, a.name === 'uncapped' ? UNCAPPED : undefined), now = new Set(ids);
        ids.forEach(id => delete this.results[id]); this.order = this.order.filter(id => !now.has(id)); this.rest = this.rest.filter(id => !now.has(id));
        const before = this.queue.filter(id => !now.has(id)); this.queue = [...before, ...ids]; this.pos = before.length - 1; this.from = before.length; this.round = a.name; this.advance(); break; }
      default: bad('Unknown action');
    }
    this.log.push(a); return this;
  }
  bought(code) { return this.teams[code].squad.filter(p => p.how === 'bought' || p.how === 'rtm'); }
  problems(code) {
    const s = this.teams[code].squad, out = [];
    if (s.length < RULES.minSquad) out.push(`${s.length} players, a squad needs ${RULES.minSquad}`);
    if (!s.some(p => p.role === 'WK')) out.push('No wicketkeeper');
    if (s.filter(p => p.role === 'BOWL' || p.role === 'AR').length < 5) out.push('Fewer than five bowling options');
    return out;
  }
  badges(code) {
    const mine = this.bought(code), t = this.teams[code], all = Object.values(this.results).filter(r => r.team), out = [], top = Math.max(0, ...all.map(r => r.price));
    if (mine.some(p => p.fee === top && top)) out.push(['Record breaker', 'Bought the most expensive player']);
    if (mine.some(p => p.fee <= 50 && worth({ ...p, fee: null }) >= 200)) out.push(['Bargain hunter', 'A proven name for ₹50 lakh or less']);
    if (t.squad.length === RULES.maxSquad) out.push(['Full house', 'All 25 places filled']);
    if (mine.filter(p => !p.capped).length >= 5) out.push(['Talent scout', 'Five or more uncapped players']);
    if (mine.some(p => p.how === 'rtm')) out.push(['Welcome home', 'Won a player back with a right-to-match card']);
    if (t.purse >= 500) out.push(['Careful keeper', 'Left ₹5 crore or more in the purse']);
    if (t.purse <= 50) out.push(['All in', 'Spent nearly every rupee']);
    if (!this.problems(code).length) out.push(['Match ready', 'A squad that meets every rule']);
    return out;
  }
}
