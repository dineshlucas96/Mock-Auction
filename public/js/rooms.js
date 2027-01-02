// Friend rooms and online games. The server keeps the clock and the order of bids; each device replays them.
import D from './data.js'; import * as C from './core.js'; import { Game } from './engine.js';
import { $, CODES, T, colors, esc, go, on, paddle, render, sheet, shut, store, forgetGame, toast, view, views } from './ui.js';
import { S, after, finished, refresh, repaintClock, stopLive } from './auction.js';
const post = async b => { let r; try { r = await fetch('api', { method: 'POST', body: JSON.stringify(b) }); } catch { throw Object.assign(new Error('The server cannot be reached'), { net: true }); } const j = await r.json().catch(() => ({ error: 'Rooms need the game server' })); if (!r.ok) throw new Error(j.error); return j; };
export const R = { lobby: null, me: null, keep: null, base() { const w = C.firstWorld(D); if (this.lobby?.mode === 'mega') w.year = 2028; return w; }, send: b => post({ ...R.me, ...b }) };
const fresh = new Map(), names = () => Object.fromEntries((R.lobby?.seats || []).filter(s => !s.bot).map(s => [s.team, s.name]));   // who runs which team; fresh: who came in just now
let tries = 0, syncT, es, end = 0, heard = 0, trying = null;
const KEY = 'pu.room', remember = me => { sessionStorage.setItem(KEY, JSON.stringify(me)); try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode: a refresh still works */ } };
const kept = box => { try { return JSON.parse(box.getItem(KEY)); } catch { return null; } };
// Opens the stream for my seat. Called for a new room, after a refresh, and whenever the connection was lost: the seat stays mine.
function connect(me) {
  clearTimeout(trying); es?.close(); R.me = me; remember(me); let L = S.live?.kind === 'room' && S.live.code === me.code ? S.live : null, first = !L;
  const mine = es = new EventSource(`api/stream?${new URLSearchParams(L ? { ...me, have: L.g.log.length } : me)}`); heard = Date.now();   // after a lost connection only the missed actions are sent
  const on = (t, f) => mine.addEventListener(t, e => { if (es !== mine) return; heard = Date.now(); tries = 0; f(JSON.parse(e.data)); });
  on('beat', () => {});
  on('lobby', d => {
    const old = R.lobby?.code === d.code ? R.lobby : null, was = R.lobby?.phase; R.lobby = d; if (old && d.phase === 'lobby') { const had = new Set(old.seats.map(s => s.id)), now = new Set(d.seats.map(s => s.id)), came = d.seats.filter(s => !had.has(s.id)), left = old.seats.filter(s => !now.has(s.id)); came.forEach(s => fresh.set(s.id, Date.now())); if (came.length) toast(`${came.map(s => s.name).join(', ')} joined`); else if (left.length) toast(`${left.map(s => s.name).join(', ')} left`); } end = d.ms != null ? Date.now() + d.ms : 0; if (L) { L.host = d.seats.find(s => s.id === d.me)?.host; const n = names(); if (JSON.stringify(n) !== JSON.stringify(L.names)) { L.names = n; refresh(); } }
    if (['trade', 'keep'].includes(d.phase) && was !== d.phase) return toStep(); if (d.phase === 'lobby' && !was && view() !== 'lobby') return go('lobby'); dispatchEvent(new Event('starsbar')); if (['lobby', 'trade', 'mega'].includes(view())) render();
  });
  on('game', d => {
    const seat = R.lobby?.seats.find(s => s.id === R.lobby.me); if (!seat) return; if (S.live && S.live !== L) stopLive();
    const g = new Game(d.cfg, d.log), base = { kind: 'room', code: me.code, g, me: seat.team, names: names(), stars: new Set(R.lobby.stars), host: seat.host };
    if (L) Object.assign(L, base); else L = { ...base, clock: { end: 0, ms: 0 }, counted: g.phase === 'done', send: a => R.send({ do: 'play', a }).catch(x => { L.sent = null; refresh(); toast(x.message); }), refresh, sync() { clearTimeout(syncT); syncT = setTimeout(() => R.send({ do: 'stars', ids: [...this.stars] }).catch(x => toast(x.message)), 200); }, startRound: () => R.send({ do: 'round' }).catch(x => toast(x.message)), close: () => leave(true) };
    S.live = L; const stay = ['auction', 'players', 'squad', 'teams', 'season', 'stars'].includes(view()); if (first && g.phase === 'ready') go('stars'); else if (first && !stay) go('auction'); else render(); first = false;
  });
  on('more', d => { if (!L) return; if (d.n > L.g.log.length) return connect(me); d.log.slice(L.g.log.length - d.n).forEach(a => L.g.apply(a)); L.sent = null; if (L.stars.size) L.sync(); if (L.g.phase === 'done') finished(L); if (view() === 'auction') refresh(); else render(); });
  on('a', d => { if (!L || d.n <= L.g.log.length) return; if (d.n !== L.g.log.length + 1) return connect(me); L.g.apply(d.a); after(L, d.a); });
  on('clock', d => { if (L) { L.clock = { ms: d.total || d.ms, bars: d.bars, end: Date.now() + d.ms }; repaintClock(); } });
  mine.onerror = () => { if (es !== mine) return; const shut = mine.readyState === EventSource.CLOSED; mine.close(); clearTimeout(trying); trying = setTimeout(shut ? back : () => connect(me), shut ? 600 : Math.min(5000, 400 * 2 ** tries++)); };
}
// Come back to my seat. Only the server can say that the room is gone; a bad connection just means trying again.
async function back() {
  const me = R.me; if (!me) return; clearTimeout(trying);
  try { await post({ ...me, do: 'here' }); if (R.me === me) connect(me); }
  catch (x) { if (R.me !== me) return; if (x.net) { trying = setTimeout(back, 2500); return; } const done = S.live?.g.phase === 'done'; forget(); if (!done) { if (S.live?.kind === 'room') S.live = null; toast('That room has closed'); go('home'); } }
}
const check = () => { if (R.me && !document.hidden && (es?.readyState !== EventSource.OPEN || Date.now() - heard > 20000)) connect(R.me); };
addEventListener('solo', () => { if (R.me && S.live?.kind !== 'room') leave(true); });   // a solo game gives up a seat in a waiting room
document.addEventListener('visibilitychange', check); addEventListener('online', check); addEventListener('focus', check); setInterval(check, 10000);
// Free hosts stop an app that gets no requests for a while, and listening to a room is not a request. So say hello now and then.
setInterval(() => { if (R.me) post({ ...R.me, do: 'here' }).catch(() => {}); }, 240000);
function forget() { clearTimeout(trying); es?.close(); es = null; const me = R.me; R.lobby = null; R.keep = null; R.me = null; sessionStorage.removeItem(KEY); try { if (!me || kept(localStorage)?.key === me.key) localStorage.removeItem(KEY); } catch { /* private mode */ } }
function leave(tell) { if (tell && R.me) post({ ...R.me, do: 'leave' }).catch(() => {}); forget(); }
R.tickWait = () => { const e = $('#wait'); const t = end && `${e?.dataset.say || 'Starts in'} ${Math.max(0, Math.ceil((end - Date.now()) / 1000))} seconds`; if (e && t && e.textContent !== t) e.textContent = t; }; setInterval(R.tickWait, 500);
// The screen of the step the room is in.
const toStep = () => { const p = R.lobby?.phase; if (p === 'trade') return import('./market.js').then(m => { if (R.lobby?.phase === 'trade') m.openTrade('room'); }); go({ keep: 'mega', stars: 'stars', live: 'auction' }[p] || 'lobby'); };
// Ready button, the host's way past people who are slow, and the countdown.
R.stepBar = (done, skip, say) => { const l = R.lobby; if (!l) return ''; const me = l.seats.find(s => s.id === l.me), n = l.seats.filter(s => s.done).length; return `<button class="btn go" id="roomready" data-do="roomready" ${me.done ? 'disabled' : ''}>${me.done ? 'Waiting for the others' : done}</button>${me.host && l.seats.length > 1 ? `<button class="btn" id="roomskip" data-do="roomstart">${skip}</button>` : ''}<span class="soft"><span id="wait" data-say="${say}"></span>${l.seats.length > 1 ? `. ${n} of ${l.seats.length} ready` : ''}</span>`; };
const link = () => `${location.origin}${location.pathname}?room=${R.lobby.code}`;
views.lobby = {
  html() {
    const l = R.lobby; if (!l) return '<div class="card"><h2>You are not in a room</h2><a class="btn" href="#home">Home</a></div>';
    const me = l.seats.find(s => s.id === l.me), by = Object.fromEntries(l.seats.map(s => [s.team, s]));
    const max = l.pub && l.mode === 'mega' ? 5 : 10, seat = s => `<li class="seat ${s === me ? 'me' : ''} ${s.on ? '' : 'off'} ${Date.now() - (fresh.get(s.id) || 0) < 1500 ? 'in' : ''}" style="--pc:${T[s.team].color};--pi:${T[s.team].ink}"><b class="crest">${s.team}</b><span class="grow"><b>${esc(s.name)}</b><small>${T[s.team].name}</small></span><span class="marks">${s === me ? '<i>You</i>' : ''}${s.host ? '<i class="gold">Host</i>' : ''}${s.on ? '' : '<i>Away</i>'}</span></li>`;
    return `<div class="stack lobby"><section class="band roomhead" style="${colors(me.team)}"><div><p>${l.mode === 'mega' ? 'Mega' : 'Mini'} Auction, ${l.pub ? 'online' : 'friends room'}${l.fast ? ' <b class="yel">Fast mode, 2x</b>' : ''}</p>${l.pub ? '<h1>Filling the hall</h1><p class="wait"><b id="wait"></b></p>' : `<h1>Room <span class="code">${esc(l.code)}</span></h1>`}</div>${l.pub ? '' : `<div class="row"><button class="btn" data-do="copylink">Copy invite link</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Join my mock auction, room ' + l.code + ': ' + link())}">WhatsApp</a></div>`}</section>
    <section class="card"><div class="row between"><h2>In the room</h2><b class="num yel">${l.seats.length}/${max}</b></div><ul class="seats">${l.seats.map(seat).join('')}${l.seats.length < max ? '<li class="seat empty"><b class="crest">+</b><span class="grow"><b>Waiting for more</b><small>' + (l.idle ? 'Empty teams sit out' : 'The computer runs the empty teams') + '</small></span></li>' : ''}</ul></section>
    <div class="row start">${me.host ? `<button class="btn go big" id="roomstart" data-do="roomstart" ${l.idle && l.seats.length < 2 ? 'disabled' : ''}>Start the auction</button>` : `<b>${esc(l.seats.find(s => s.host)?.name || 'The host')} is the host and starts the auction.</b>`}${me.host && !l.pub && l.mode === 'mega' ? `<button class="btn ${l.idle ? 'on' : ''}" data-do="roomidle" aria-pressed="${l.idle}">Empty teams sit out</button>` : ''}<button class="btn" data-do="leave">Leave</button></div>
    <section class="card"><h2>Pick your team</h2><div class="rack">${CODES.map(c => `<div style="text-align:center">${paddle(c, by[c] && by[c] !== me ? 'out' : '', 'button', `id="rt-${c}" data-do="roomteam" data-c="${c}" aria-pressed="${by[c] === me}" aria-label="${T[c].name}" ${by[c] ? 'disabled' : ''}`)}<small>${by[c] ? esc(by[c].name) : l.idle ? 'Sits out' : 'Free'}</small></div>`).join('')}</div></section>
    <p class="soft">After the start: ${l.pub ? '' : 'the trade window, '}${l.mode === 'mega' ? 'keeping your five, ' : ''}then the star players window. Then the bidding opens.</p></div>`;
  }, after() { R.tickWait(); }
};
const nameBox = `<label>Your name<br><input type="text" id="pname" maxlength="18" autocomplete="nickname"></label>`;
const enter = async b => { const name = $('#pname').value.trim(); if (!name) return toast('Type your name first'); store.set('name', name); const r = await post({ ...b, name }); shut(); stopLive(); forgetGame(); forget(); connect(r); go('lobby'); };
const pick = (d, m, t) => `<button class="btn ${m === 'mini' ? 'go' : ''}" data-do="${d}" data-mode="${m}">${t}</button>`;
const box = (t, h) => { sheet(t, `<div class="stack">${h}</div>`); $('#pname').value = store.get('name', ''); };
on({
  friends: () => box('Play with friends', `${nameBox}<div><h3>Open a room</h3><label class="row"><input type="checkbox" id="fast"><span>Fast auction mode<br><small class="soft">The auction clock runs 2x faster for everyone</small></span></label><div class="row">${pick('mkroom', 'mini', 'Mini Auction')}${pick('mkroom', 'mega', 'Mega Auction')}</div></div><div><h3>Join a room</h3><div class="row"><input type="text" id="code" maxlength="5" placeholder="Room code" aria-label="Room code" style="text-transform:uppercase;width:150px"><button class="btn" data-do="joinroom">Join</button></div></div>`),
  online: () => box('Play online', `<p>You get a random team and can change it while the hall fills. A Mini Auction starts in 30 seconds. A Mega Auction holds five people and starts within two minutes.</p>${nameBox}<div class="row">${pick('quick', 'mini', 'Mini Auction')}${pick('quick', 'mega', 'Mega Auction')}</div>`),
  mkroom: e => enter({ do: 'create', mode: e.dataset.mode, fast: $('#fast').checked }), quick: e => enter({ do: 'quick', mode: e.dataset.mode }), joinroom: () => enter({ do: 'join', code: $('#code').value }),
  roomteam: e => R.send({ do: 'team', team: e.dataset.c }), roomstart: e => { e.disabled = true; return R.send({ do: 'start', from: R.lobby.phase }).catch(x => { e.disabled = false; throw x; }); }, roomidle: () => R.send({ do: 'idle', on: !R.lobby.idle }),
  roomready: () => R.send({ do: 'ready' }), toroom: toStep, leave: () => { shut(); if (S.live?.kind === 'room') S.live = null; else stopLive(); forgetGame(); leave(true); go('home'); },
  copylink: () => navigator.clipboard.writeText(link()).then(() => toast('Link copied'), () => sheet('Invite link', `<p>${esc(link())}</p>`))
});
export async function checkInvite() {
  const c = new URLSearchParams(location.search).get('room')?.toUpperCase(), here = kept(sessionStorage), before = kept(localStorage); if (c) history.replaceState(null, '', location.pathname + location.hash);
  if (here && (!c || here.code === c)) return connect(here);                     // a refresh
  if (before && !S.live && (!c || before.code === c)) try { const r = await post({ ...before, do: 'here' }); if (!r.on || c) return connect(before); } catch (x) { if (!x.net) localStorage.removeItem(KEY); }   // the page was closed and opened again; another open tab keeps its seat
  if (c) box('Join the room', `${nameBox}<div class="row"><input type="text" id="code" maxlength="5" aria-label="Room code" value="${esc(c.slice(0, 5))}" style="width:130px"><button class="btn go" data-do="joinroom">Join</button></div>`);
}
