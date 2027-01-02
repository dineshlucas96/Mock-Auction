// ஏலம் வீடு server: static files, friend rooms, online matchmaking and fan totals. No dependencies.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import D from './public/js/data.js'; import * as C from './public/js/core.js'; import { Game } from './public/js/engine.js'; import { Driver } from './public/js/driver.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(HERE, 'public'), PORT = +process.env.PORT || 4173, SPEED = +process.env.ROOM_SPEED || 1;
const STATS = process.env.STATS_FILE || path.join(HERE, 'stats.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json' };
const rooms = new Map(), codes = D.teams.map(t => t.code), listIds = new Map(D.list.map(p => [p.id, p.name]));
let stats = { games: 0, teams: {}, buys: {} }; try { stats = JSON.parse(fs.readFileSync(STATS, 'utf8')); } catch { /* first run */ }
let statTimer = null; const saveStats = () => { statTimer ||= setTimeout(() => { statTimer = null; fs.writeFile(STATS, JSON.stringify(stats), () => {}); }, 1000); };
const fail = m => { throw Object.assign(new Error(m), { user: true }); };
const secret = () => crypto.randomBytes(16).toString('hex');
const ids = (a, max) => Array.isArray(a) && a.length <= max && a.every(x => typeof x === 'string' && x.length < 40) ? a : fail('Bad list');

export class Room {
  constructor(mode, pub, fast = false) {
    do { this.code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); } while (rooms.has(this.code));
    Object.assign(this, { mode, pub, fast, seats: [], phase: 'lobby', deals: [], offers: [], strikes: {}, keeps: {}, seed: secret().slice(0, 8), mind: secret(), idle: false, touched: Date.now(), nextOffer: 1 });
    this.base = C.firstWorld(D); if (mode === 'mega') this.base.year = 2028; rooms.set(this.code, this);
    if (pub) { this.startAt = Date.now() + (mode === 'mega' ? 120000 : 30000) / SPEED; this.wait = setTimeout(() => this.begin(), this.startAt - Date.now()); }
  }
  get step() { return this.phase === 'live' && this.game.phase === 'ready' ? 'stars' : this.phase; }   // lobby, trade (friends), keep (mega), stars, live
  get world() { return C.withDeals(this.base, this.mode, this.deals); }
  max() { return this.pub && this.mode === 'mega' ? 5 : 10; }
  join(name) {
    if (this.phase !== 'lobby') fail('That auction has already started'); if (this.seats.length >= this.max()) fail('That room is full');
    const taken = this.seats.map(s => s.team), seat = { id: this.seats.length ? Math.max(...this.seats.map(s => s.id)) + 1 : 1, key: secret(), name: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'Player', team: C.shuffle(codes, secret()).find(c => !taken.includes(c)), host: !this.seats.length, stars: [], streams: new Set() };
    this.seats.push(seat); this.lobby(); if (this.pub && this.seats.length === this.max()) this.begin(); return seat;
  }
  view(me) {
    return { code: this.code, mode: this.mode, pub: this.pub, fast: this.fast, phase: this.step, idle: this.idle, me: me.id, stars: me.stars, ms: this.startAt ? Math.max(0, this.startAt - Date.now()) : null, deals: this.deals, offers: this.offers.filter(o => o.a === me.team || o.b === me.team),
      seats: this.seats.map(s => ({ id: s.id, name: s.name, team: s.team, host: s.host, on: s.streams.size > 0, kept: !!this.keeps[s.team], done: !!s.done, bot: !!(s.gone || s.auto) })) };
  }
  to(seat, type, data) { const text = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; seat.streams.forEach(r => { if (!r.writableEnded) r.write(text); }); }
  all(type, data) { this.seats.forEach(s => this.to(s, type, data)); }
  lobby() { this.touched = Date.now(); this.seats.forEach(s => this.to(s, 'lobby', this.view(s))); }
  humans() { return this.seats.filter(s => !s.gone && !s.auto).map(s => s.team); }
  begin() {
    clearTimeout(this.wait); if (this.phase !== 'lobby') return;
    if (this.pub) return this.keepStep(); this.phase = 'trade'; this.timed(120000, () => this.keepStep()); this.lobby();
  }
  timed(ms, f) { clearTimeout(this.wait); this.seats.forEach(s => { s.done = false; }); this.startAt = Date.now() + ms / SPEED; this.wait = setTimeout(f, ms / SPEED); }
  keepStep() {
    clearTimeout(this.wait); if (!['lobby', 'trade'].includes(this.phase)) return; this.offers = [];
    if (this.mode === 'mega') { this.phase = 'keep'; this.timed(120000, () => this.play()); this.lobby(); } else this.play();
  }
  next() { const s = this.step; if (s === 'lobby') this.begin(); else if (s === 'trade') this.keepStep(); else if (s === 'keep') this.play(); else if (s === 'stars') this.open(); else fail('The auction has started'); }
  settled() { const here = this.seats.filter(s => !s.gone && !s.away); if (['trade', 'stars'].includes(this.step) && here.length && here.every(s => s.done)) this.next(); }   // everyone here is ready: do not wait for the clock
  play() {                                                   // the list is fixed now, so people can star players before the bidding opens
    clearTimeout(this.wait); if (this.phase === 'live' || !this.seats.length) return;
    const extra = { fast: this.fast, ...this.idle ? { idle: codes.filter(c => !this.seats.some(s => s.team === c)) } : {} };
    const cfg = this.mode === 'mega' ? C.megaConfig(this.world, this.keeps, this.seed, extra) : C.miniConfig(this.world, this.seed, extra);
    this.game = new Game(cfg); this.phase = 'live'; this.timed(120000, () => this.open()); this.lobby(); this.all('game', { cfg, log: [] });
    this.drv = new Driver(this.game, { seed: this.mind, humans: this.humans(), room: true, speed: SPEED * (this.fast ? 2 : 1), lag: 600 / SPEED,
      onAction: a => { this.touched = Date.now(); this.all('a', { n: this.game.log.length, a }); }, onClock: (ms, bars = 1) => { this.clock = { ms, bars, at: Date.now() }; this.all('clock', { ms, bars }); } });
    this.drv.stars = this.stars(); this.crowd();
  }
  open() { clearTimeout(this.wait); if (this.step !== 'stars') return; this.startAt = null; this.drv.act({ t: 'start' }); this.lobby(); }
  passHost(seat) { const next = seat.host && (this.seats.find(s => s !== seat && !s.gone && s.streams.size) || this.seats.find(s => s !== seat && !s.gone && !s.away)); if (next) { seat.host = false; next.host = true; } }
  leave(seat) {                                              // left on purpose
    this.passHost(seat); clearTimeout(seat.lost); if (this.phase === 'live') { seat.gone = true; this.crowd(); } else { this.seats = this.seats.filter(s => s !== seat); this.offers = this.offers.filter(o => o.a !== seat.team && o.b !== seat.team); if (this.seats.length && !this.seats.some(s => s.host)) this.seats[0].host = true; }
    seat.streams.forEach(r => r.end()); seat.streams.clear(); if (!this.seats.some(s => !s.gone)) this.close(); else { this.lobby(); this.settled(); }
  }
  // A closed page or a lost connection is not leaving: the seat, the team and the stars stay.
  // After 20 seconds the others stop waiting for this person; after 3 minutes the computer bids for the team until they are back.
  dropped(seat) {
    const still = () => !seat.streams.size && !seat.gone && rooms.has(this.code) && this.seats.includes(seat), after = (ms, f) => { seat.lost = setTimeout(() => { if (still()) f(); }, ms / Math.min(SPEED, 20)); }; this.empty = this.seats.some(s => s.streams.size) ? 0 : Date.now(); this.lobby();
    after(20000, () => { seat.away = true; this.passHost(seat); this.crowd(); this.lobby(); this.settled(); after(160000, () => { if (this.phase !== 'lobby') { seat.auto = true; this.crowd(); } else after(420000, () => this.leave(seat)); }); });
  }
  returned(seat) { clearTimeout(seat.lost); this.empty = 0; const was = seat.gone || seat.away || seat.auto; seat.gone = seat.away = seat.auto = false; if (was) this.crowd(); }
  stars() { return new Set(this.seats.flatMap(s => s.stars)); }
  crowd() { if (!this.drv) return; this.drv.humans = this.humans(); this.drv.away = new Set(this.seats.filter(s => s.away).map(s => s.team)); }   // counts from the next step on, the running clock is left alone
  close() { clearTimeout(this.wait); this.drv?.stop(); this.seats.forEach(s => s.streams.forEach(r => r.end())); rooms.delete(this.code); }
  act(seat, b) {
    const lobby = () => this.phase === 'lobby' || fail('The auction has started'), trading = () => this.phase === 'trade' || fail('The trade window is closed'), host = () => seat.host || fail('Only the host can do that');
    switch (b.do) {
      case 'team': lobby(); if (!codes.includes(b.team)) fail('Unknown team'); if (this.seats.some(s => s.team === b.team)) fail('That team is taken'); seat.team = b.team; return this.lobby();
      case 'idle': lobby(); host(); if (b.on && this.mode !== 'mega') fail('Only in a Mega Auction'); this.idle = !!b.on; return this.lobby();
      case 'start': host(); if (b.from && b.from !== this.step) return; if (this.phase === 'lobby' && this.idle && this.seats.length < 2) fail('With empty teams sitting out, wait for one more player'); return this.next();   // computer teams take every empty place; later on this skips the rest of a step
      case 'ready': if (!['trade', 'stars'].includes(this.step)) return; seat.done = true; this.lobby(); return this.settled();
      case 'trade': {
        trading(); const d = { a: seat.team, b: String(b.deal?.b), give: ids(b.deal?.give, 3), get: ids(b.deal?.get, 3), cash: b.deal?.cash }, w = this.world, why = C.checkDeal(w, this.mode, d, this.deals); if (why) fail(why);
        const other = this.seats.find(s => s.team === d.b); if (other) { if (this.offers.filter(o => o.a === seat.team).length >= 3) fail('Wait for an answer to your other offers'); this.offers.push({ id: this.nextOffer++, ...d }); other.done = false; this.lobby(); return { ans: 'sent' }; }
        if (this.idle) fail('That team is sitting out'); const k = d.a + d.b; if ((this.strikes[k] || 0) >= C.RULES.strikes) fail('They have stopped talking');
        const r = C.judge(w, this.mode, d, this.seed); if (r.ans === 'yes') { this.deals.push(d); this.lobby(); } else this.strikes[k] = (this.strikes[k] || 0) + 1; return r;
      }
      case 'answer': { trading(); const o = this.offers.find(x => x.id === b.id && x.b === seat.team) || fail('That offer is gone'); const { id, ...d } = o; if (b.yes) { const why = C.checkDeal(this.world, this.mode, d, this.deals); if (why) { this.offers = this.offers.filter(x => x !== o); this.lobby(); fail(why); } this.deals.push(d); } this.offers = this.offers.filter(x => x !== o); return this.lobby(); }
      case 'keep': { if (this.phase !== 'keep') fail('Not now'); const why = C.checkKeep(this.world.teams[seat.team], ids(b.ids, 5)); if (why) fail(why); this.keeps[seat.team] = { ids: b.ids }; this.lobby(); if (this.humans().every(t => this.keeps[t])) this.play(); return; }
      case 'stars': seat.stars = ids(b.ids, 600); if (this.drv) this.drv.stars = this.stars(); return;
      case 'round': host(); if (this.game?.phase !== 'break') fail('Not now'); return this.drv.act(this.drv.roundAction());
      case 'play': {
        const g = this.game || fail('The auction has not started'), a = b.a || {}, l = g.lot, mine = seat.team; if (seat.gone) fail('You left this game');
        if (a.t === 'bid') { if (a.at !== g.nextBid || a.lot !== l?.id) fail('The price moved. Try again'); return this.drv.act({ t: 'bid', team: mine }); }
        if (a.t === 'pass') return this.drv.act({ t: 'pass', team: mine });
        if ((a.t === 'rtm' || a.t === 'match') && g.player?.prev === mine) return this.drv.act({ t: a.t, yes: !!a.yes });
        if (a.t === 'raise' && l?.leader === mine) return this.drv.act({ t: 'raise', amount: a.amount });
        fail('Not your call');
      }
      case 'here': return { on: seat.streams.size > 0 };
      case 'leave': return this.leave(seat);
      default: fail('Unknown request');
    }
  }
}
function api(b) {
  if (b.do === 'create' || b.do === 'quick') {
    const mode = b.mode === 'mega' ? 'mega' : 'mini';
    let r = b.do === 'quick' && [...rooms.values()].find(x => x.pub && x.mode === mode && x.phase === 'lobby' && x.seats.length < x.max());
    if (!r) { if (rooms.size >= 500) fail('All rooms are busy. Try again soon'); r = new Room(mode, b.do === 'quick', b.do === 'create' && b.fast === true); }
    const s = r.join(b.name); return { code: r.code, seat: s.id, key: s.key };
  }
  if (b.do === 'join') { const r = rooms.get(String(b.code || '').toUpperCase().trim()) || fail('No room with that code'); if (r.pub) fail('No room with that code'); const s = r.join(b.name); return { code: r.code, seat: s.id, key: s.key }; }
  if (b.do === 'stat') {                                     // one finished game, counted anonymously
    if (!codes.includes(b.team)) fail('Unknown team'); const buys = [...new Set(ids(b.buys, 25))].filter(i => listIds.has(i));
    stats.games++; stats.teams[b.team] = (stats.teams[b.team] || 0) + 1; buys.forEach(i => { stats.buys[i] = (stats.buys[i] || 0) + 1; }); saveStats(); return {};
  }
  const [r, s] = seatOf(b.code, b.seat, b.key); return r.act(s, b) || {};
}
function seatOf(code, seat, key) { const r = rooms.get(String(code)) || fail('This room has closed'), s = r.seats.find(x => x.id === +seat && x.key === key) || fail('Your seat has gone'); return [r, s]; }
// Behind a host's proxy every request comes from a private address; the proxy adds the visitor's own as the last forwarded one.
const visitor = req => { const at = String(req.socket.remoteAddress).replace('::ffff:', ''), via = String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim(); return via && /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd])/i.test(at) ? via : at; };
const hits = new Map(); setInterval(() => hits.clear(), 10000).unref();
setInterval(() => { for (const r of rooms.values()) { r.seats.forEach(s => s.streams.forEach(x => { if (!x.writableEnded) x.write('event: beat\ndata: 1\n\n'); })); if (Date.now() - r.touched > 3600000 || r.empty && Date.now() - r.empty > 900000) r.close(); } }, 8000).unref();

export const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'");
  if (url.pathname === '/api' && req.method === 'POST') {
    const ip = visitor(req), n = (hits.get(ip) || 0) + 1; hits.set(ip, n); if (n > 200) return json(429, { error: 'Slow down a little' });
    let body = '', big = false; req.setEncoding('utf8');
    req.on('data', c => { if (big) return; body += c; if (body.length > 20000) { big = true; json(413, { error: 'Too much data' }); req.destroy(); } });
    req.on('end', () => { if (big) return; try { const b = JSON.parse(body); json(200, api(b && typeof b === 'object' ? b : {})); } catch (e) { json(400, { error: e.user || !(e instanceof SyntaxError || e instanceof TypeError) ? e.message : 'Bad request' }); } });
    return;
  }
  if (url.pathname === '/api/stats') return json(200, { games: stats.games, teams: stats.teams, buys: Object.entries(stats.buys).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => [listIds.get(id), n]) });
  if (url.pathname === '/api/stream') {
    let r, s; try { [r, s] = seatOf(url.searchParams.get('code'), url.searchParams.get('seat'), url.searchParams.get('key')); } catch (e) { return json(404, { error: e.message }); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    s.streams.add(res); r.returned(s);
    r.lobby();                                               // the lobby first: it tells the page which team is yours
    const have = url.searchParams.get('have'), n = have === null ? -1 : +have;   // a phone that was away for a moment already knows the first n actions
    if (r.game) { const all = r.game.log; res.write(Number.isInteger(n) && n >= 0 && n <= all.length ? `event: more\ndata: ${JSON.stringify({ n, log: all.slice(n) })}\n\n` : `event: game\ndata: ${JSON.stringify({ cfg: r.game.cfg, log: all })}\n\n`); if (r.clock) res.write(`event: clock\ndata: ${JSON.stringify({ ms: Math.max(0, r.clock.ms - (Date.now() - r.clock.at)), total: r.clock.ms, bars: r.clock.bars })}\n\n`); }
    req.on('close', () => { s.streams.delete(res); if (!s.streams.size && rooms.has(r.code) && r.seats.includes(s) && !s.gone) r.dropped(s); });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Not allowed' });
  let file; try { file = path.join(PUB, path.normalize(decodeURIComponent(url.pathname))); } catch { return json(400, { error: 'Bad address' }); }
  if (file !== PUB && !file.startsWith(PUB + path.sep)) return json(404, { error: 'Not found' });
  if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  const lost = () => { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); };
  // Pictures, fonts and sounds stay on the phone for a day. Code is checked each time, but sent again only when it changed.
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return lost(); const ext = path.extname(file), tag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`, head = { ETag: tag, 'Cache-Control': /webp|png|svg|woff2|wav/.test(ext) ? 'public, max-age=86400, stale-while-revalidate=604800' : 'no-cache' };
    if (String(req.headers['if-none-match'] || '').split(/,\s*/).includes(tag)) { res.writeHead(304, head); return res.end(); }
    fs.readFile(file, (e, buf) => { if (e) return lost(); res.writeHead(200, { ...head, 'Content-Type': TYPES[ext] || 'application/octet-stream' }); res.end(req.method === 'HEAD' ? undefined : buf); });
  });
});
// A host's proxy keeps connections open for over a minute. Node would close them after 5 seconds, and the visitor then sees "bad gateway".
server.keepAliveTimeout = 120000; server.headersTimeout = 125000;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) server.listen(PORT, () => console.log(`ஏலம் வீடு is running at http://localhost:${PORT}`));
