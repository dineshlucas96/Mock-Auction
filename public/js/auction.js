// The live auction: solo games, saving, and the auction room screen (also used by online rooms).
import * as C from './core.js'; import { Game } from './engine.js'; import { Driver } from './driver.js';
import { $, CODES, T, acts, colors, esc, face, go, kind, morph, on, paddle, photo, render, sheet, shut, store, forgetGame, toast, view, views } from './ui.js';
import { sound } from './sound.js'; import { confetti, tint } from './fx.js';
const { money } = C;
export const S = { live: null };                             // live: {kind, g, me, drv, stars:Set, send(action), clock}
export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export const allPlayers = () => S.live ? Object.fromEntries([...S.live.g.cfg.lots, ...Object.values(S.live.g.teams).flatMap(t => t.squad)].map(p => [p.id, p])) : {};
// In a room every team a person runs carries that person's name: Mumbai Indians (Ann).
export const person = (L, c) => L?.names?.[c] || '';
export const withName = (L, c, short) => `${short ? c : T[c].name}${person(L, c) ? ` (${esc(person(L, c))})` : ''}`;
let saveT, quiet = false;
export function save(now) { const L = S.live; if (L?.kind !== 'solo') return; clearTimeout(saveT); const f = () => store.set('game.' + L.slot, { cfg: L.g.cfg, log: L.g.log, mind: L.mind, me: L.me, stars: [...L.stars], auto: L.auto, counted: L.counted }); now ? f() : saveT = setTimeout(f, 500); }
export function stopLive() { if (!S.live) return; if (S.live.kind === 'solo') { S.live.drv.stop(); save(true); } else S.live.close?.(); S.live = null; }
export function startSolo(cfg, me, saved) {
  if (!saved) dispatchEvent(new Event('solo')); stopLive(); store.del('game.mini'); store.del('game.mega'); const g = new Game(cfg, saved?.log), mind = saved?.mind || String(freshSeed());
  const L = S.live = { kind: 'solo', slot: cfg.mode, g, me, mind, stars: new Set(saved?.stars || []), auto: !!saved?.auto, counted: !!saved?.counted, clock: { end: 0, ms: 0 } };
  L.drv = new Driver(g, { seed: mind, humans: L.auto ? [] : [me], onAction: a => after(L, a), onClock: (ms, bars = 1) => { L.clock = { end: Date.now() + ms, ms, bars }; if (!quiet && S.live === L && view() === 'auction') clock(); }, speed: store.get('speed', 1) });
  L.drv.stars = L.stars; L.startRound = () => L.drv.act(L.drv.roundAction()); L.send = a => L.drv.act(a); save(true); store.set('last', cfg.mode); if (saved && !['ready', 'done'].includes(g.phase)) L.drv.tick(); if (!saved) go('auction');   // after a refresh it simply runs on
}
export function resume(slot) { const s = store.get('game.' + slot); if (!s) return false; try { startSolo(s.cfg, s.me, s); return true; } catch { store.del('game.' + slot); toast('That saved game could not be opened'); return false; } }
const buzz = p => { try { if (store.get('sound', true)) navigator.vibrate?.(p); } catch { /* not on this device */ } };   // a light tap on phones that can
let lock = null; const awake = async on => { try { if (on && !lock && !document.hidden) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!on) { await lock?.release(); lock = null; } } catch { /* the screen may dim */ } };
export function after(L, a) {                                // runs after every action, in every kind of game
  if (S.live !== L) return; save(); if (quiet) return; dispatchEvent(new Event('action')); askCard(); if (a.t === 'start' && view() === 'stars') go('auction');
  if (a.t === 'bid' && a.team === L.me && L.kind === 'solo') buzz(15);
  if (a.t === 'bid') sound(a.team === L.me ? 'mine' : 'bid', L.g.lot.bids.length); if (L.g.phase === 'sold') { const by = L.g.results[L.g.lot.id].team; sound(by ? 'sold' : 'unsold', by === L.me ? 1 : 0); if (by === L.me) { buzz([30, 60, 30]); if (view() === 'auction') confetti([T[by].color, T[by].ink, '#eccb7f', '#ffffff']); } } else if (a.t === 'hammer') sound('gavel'); else if (a.t === 'rtm' || a.t === 'raise') sound('call'); if (a.t === 'next' || a.t === 'start') sound('enter');
  if (L.g.phase === 'done') finished(L); if (view() === 'auction') paint(); else liveBar();
}
export function finished(L) {
  if (L.counted) return; L.counted = true; save(true);
  if (L.g.cfg.year === 2027) fetch('api', { method: 'POST', body: JSON.stringify({ do: 'stat', team: L.me, buys: L.g.bought(L.me).map(p => p.id) }) }).catch(() => {});
  if (view() === 'auction') setTimeout(() => { if (S.live === L && view() === 'auction') go('squad'); }, 900);
}
function rush(until, auto) { const L = S.live; quiet = true; try { L.drv.rush(until, auto); } finally { quiet = false; } save(true); askCard(); if (L.g.phase === 'done') finished(L); if (view() === 'auction') paint(); }

const left = L => [...L.g.queue.slice(L.g.pos + 1), ...L.g.rest].filter(i => L.stars.has(i)).length;
const bump = 20;                                             // lakh added by one tap when raising against a right-to-match card
export function parts(L) {                                   // each part is redrawn only when it changes
  const g = L.g, p = g.player, l = g.lot, me = g.teams[L.me], solo = L.kind === 'solo', o = {}, bidding = g.phase === 'bidding';
  const res = p && g.results[p.id], done = g.phase === 'done', c = p?.caps || [];
  if (g.phase !== 'raise') L.raise = 0;
  const about = { fast: `Only players that a team has starred come up now. ${g.rest.length} have not been called yet.`, uncapped: 'Fifty uncapped players, drawn at random from those not called yet.', final: `Players who went unsold come back for a last chance. ${g.unsold.length} are on the list.` };
  o.lot = g.phase === 'break' ? `<div class="round"><p>${C.ROUNDS[g.round]} is over</p><h2 class="name">${C.ROUNDS[g.next]}</h2><p>${about[g.next]}</p>${g.next === 'fast' ? `<p><b>You have starred ${g.rest.filter(i => L.stars.has(i)).length} of them.</b> Star the ones you want. It starts by itself in ${g.cfg.fast ? 20 : 40} seconds, or start it now.</p><button class="btn" data-do="pickstars">★ Star players</button>` : ''}</div>`
    : !p ? `<p>IPL ${g.cfg.year} ${g.cfg.mode} auction. ${done ? 'The last hammer has fallen.' : `The first ${g.queue.length} players all come up. Then an accelerated round for starred players, 50 random uncapped players, and the unsold list. ${solo ? 'Nothing moves until you start.' : ''}`}</p>${g.phase === 'ready' ? '<p><button class="btn" data-do="pickstars">★ Star players</button></p>' : ''}`
    : `<div class="backdrop" data-src="${photo(p) || ''}" style="--a:${T[p.prev]?.color || '#4a5a92'};--b:${T[p.prev]?.color || '#2c3866'};--c:#1b2750"></div><div class="shot">${face(p, 'hero')}</div><div class="who"><p class="lotno">${g.round === 'main' ? esc(g.setOf(p.id).label) : C.ROUNDS[g.round]}<span>${g.pos - g.from + 1} / ${g.queue.length - g.from}</span></p><h2 class="name ${p.name.length > 17 ? 'long' : ''}">${esc(p.name)}</h2><p class="desc">${kind(p)}${p.capped ? '' : ', uncapped'}${p.os ? `<b class="nation">Overseas, ${esc(p.country)}</b>` : ''}${L.stars.has(p.id) ? '<b class="yel">★ On your list</b>' : ''}</p>
      <p class="brief">${p.prev ? `Was ${p.prev}${p.prevFee != null ? ` for ${money(p.prevFee)}` : ''}` : 'No team last season'}<br>${[p.hand && (p.hand === 'LHB' ? 'Left-hand bat' : 'Right-hand bat'), p.style ? esc(p.style.toLowerCase()) : p.bowl ? (p.bowl === 'spin' ? 'spin' : 'pace') : ''].filter(Boolean).join(', ')}</p><dl class="profile"><div><dt>Previous team</dt><dd>${p.prev ? T[p.prev].name : 'None last season'}</dd></div><div><dt>Last fee</dt><dd>${p.prevFee != null ? money(p.prevFee) : 'None'}</dd></div><div><dt>Batting</dt><dd>${p.hand ? (p.hand === 'LHB' ? 'Left-handed' : 'Right-handed') : 'Not listed'}</dd></div><div><dt>Bowling</dt><dd>${p.style ? esc(p.style) : p.bowl ? (p.bowl === 'spin' ? 'Spin' : 'Pace') : 'Does not bowl'}</dd></div></dl>
      <p class="caps">${[p.age && `Age ${p.age}`, c[0] && `${c[0]} Tests`, c[1] && `${c[1]} ODIs`, c[2] && `${c[2]} T20Is`, p.ipl != null && `${p.ipl} IPL matches`].filter(Boolean).join(', ')}</p></div>`;
  const after = (c, n) => money(g.teams[c].purse - n);          // purse left if this price is final
  const at = res?.team || l?.leader;                          // no other team's money is shown here
  o.price = !p ? '' : `${at ? `<b class="crest" style="--pc:${T[at].color};--pi:${T[at].ink}">${at}</b>` : ''}<div><span>${res?.team ? `Sold to ${withName(L, at)}${res.rtm ? ', right to match' : ''}` : res ? 'Unsold' : at ? `${g.phase === 'match' ? 'Final bid, ' : ''}${withName(L, at)}${at === L.me ? ', your bid' : ''}` : 'Base price'}</span><b class="num">${money(l.price || p.base)}</b></div>`;
  o.rtm = rtmBox(L); const sending = L.sent && L.sent.lot === l?.id && L.sent.at === g.nextBid;
  o.stamp = g.phase === 'sold' && res ? (res.team ? `<b style="--pc:${T[res.team].color};--pi:${T[res.team].ink}">SOLD<small>${res.team}</small></b>` : '<b class="no">UNSOLD</b>') : '';
  const why = bidding && g.whyNot(L.me), b = (label, act, cls = '', x = '') => `<button class="btn ${cls}" id="k-${act}${/data-n="(-?20|0)"/.exec(x)?.[1] ?? ""}${/data-y/.test(x) ? "y" : ""}" data-do="${act}" ${x}>${label}</button>`, note = t => `<p style="align-self:center;margin:0;flex:2">${t}</p>`;
  o.controls = g.phase === 'ready' ? (solo ? b('Start bidding', 'begin', 'go') : note('Everyone is choosing star players. The bidding opens soon.')) : bidding ? (L.auto ? note('The computer is bidding for you.') : `${sending ? b(`Sending ${money(g.nextBid)}…`, 'bid', 'go', 'disabled') : b(l.leader === L.me ? 'You lead' : why ? esc(why) : `<span>Bid ${money(g.nextBid)}<small><i>You will have </i>${after(L.me, g.nextBid)} left</small></span>`, 'bid', 'go', why ? 'disabled' : '')}${b(l.passed.includes(L.me) ? 'Passed' : 'Pass', 'pass', '', l.leader === L.me || l.passed.includes(L.me) ? 'disabled' : '')}`)
    : g.phase === 'rtm' ? (p.prev === L.me && !L.auto ? b(`<span>Use RTM card<small>Match ${money(l.price)}. You will have ${after(L.me, l.price)} left</small></span>`, 'answer', 'go', 'data-t="rtm" data-y="1"') + b('Let him go', 'answer', '', 'data-t="rtm"') : note(`${withName(L, p.prev)} are deciding on their RTM card.`))
    : g.phase === 'raise' ? (l.leader === L.me && !L.auto ? raiseBox(L, b) : note(`${withName(L, l.leader)} are setting their final bid.`))
    : g.phase === 'match' ? (p.prev === L.me && !L.auto ? b(`<span>Confirm ${money(l.price)}<small>You will have ${after(L.me, l.price)} left</small></span>`, 'answer', 'go', 'data-t="match" data-y="1"') + b('Let him go', 'answer', '', 'data-t="match"') : note(`${withName(L, p.prev)} are deciding at ${money(l.price)}.`))
    : g.phase === 'break' ? (solo || L.host ? b(`Start the ${C.ROUNDS[g.next].toLowerCase()}`, 'startround', 'go') : note('Starts in a moment.')) : done ? b('See my squad', 'tosquad', 'go') : note('Next player coming up.');
  const L18 = Math.max(0, 18 - me.squad.length), sh = C.shape(me.squad);
  const needs = [['Batters', 'BAT'], ['Keepers', 'WK'], ['All-rounders', 'AR'], ['Pace', 'PACE'], ['Spin', 'SPIN']];
  o.me = `<h3>${T[L.me].name}</h3><p class="purse num">${money(me.purse)}</p><p class="soft small">${me.squad.length} of 25 players, ${C.overseas(me.squad)} of 8 overseas${g.rtm[L.me] != null ? `, ${g.rtm[L.me]} right-to-match` : ''}${L18 ? `. ${L18} more to reach 18` : ''}</p><ul class="needs">${needs.map(([t, k]) => `<li><span>${t}</span><i><u style="width:${Math.min(100, sh[k] / C.GUIDE[k] * 100)}%"></u></i><b class="num">${sh[k]}</b></li>`).join('')}</ul>`;
  const akey = [g.cfg.seed, g.pos, g.order.length, g.round].join(), ask = L.akey === akey ? L.ask : (L.akey = akey, L.ask = C.advice(g, L.me)); o.me += ask?.needs.length ? `<p class="small"><b class="yel">Buy next:</b> ${ask.needs.map(n => `${n.buy} ${needs.find(x => x[1] === n.k)[0].toLowerCase().slice(0, n.buy === 1 && /s$/.test(needs.find(x => x[1] === n.k)[0]) ? -1 : undefined)}`).join(', ')}</p>` : '';
  o.tools = `${g.cfg.fast ? '<span class="tag yel" style="align-self:center">2x fast</span>' : ''}${solo ? `<button id="t-speed" data-do="speed" aria-label="Speed">${store.get('speed', 1)}x</button>${g.phase === 'break' || g.phase === 'ready' ? '' : `<button id="t-skipset" data-do="skipset">${g.round === 'main' ? 'Skip<i> set</i>' : 'Skip<i> round</i>'}</button>`}<button id="t-nextstar" data-do="nextstar"><i>Next </i>★ <small>${left(L)}</small></button>` : ''}<button id="t-more" data-do="more">More</button><button id="t-quit" data-do="quit">Leave</button>`;
  o.hist = `<h3>Bids for this player</h3>${l?.bids.length ? `<ul class="list hist">${l.bids.slice(-5).reverse().map(([c, n]) => `<li><b class="crest" style="--pc:${T[c].color};--pi:${T[c].ink}" title="${T[c].name}">${c}</b><span class="grow num">${money(n)}</span></li>`).join('')}</ul>` : '<p class="soft small">None yet.</p>'}`;
  const after1 = g.byId[g.queue[g.pos + 1]]; if (after1 && L.warm !== after1.id) { L.warm = after1.id; const im = L.warmPic = new Image(); im.src = /src="([^"]+)/.exec(face(after1))[1]; im.decode().catch(() => {}); tint(null, photo(after1)); }   // picture and colours ready before he comes up
  const coming = g.queue.slice(g.pos + 1, g.pos + 9).map(i => g.byId[i]), nx = coming[0], star = x => L.stars.has(x.id) ? ' <b class="yel" aria-label="starred">★</b>' : '';
  o.next = done ? '' : !nx ? '<h3>Up next</h3><p class="soft small">That was the last player of this round.</p>' : `<h3>Up next</h3><div class="nextup"><div><b>${esc(nx.name)}${star(nx)}</b><span>${kind(nx)}${nx.os ? `, ${esc(nx.country)}` : ''}</span><span>${nx.prev ? `Was ${nx.prev}. ` : ''}Base ${money(nx.base)}</span></div></div><ol class="list queue">${coming.slice(1, 7).map(x => `<li><span class="grow">${esc(x.name)}${star(x)}<br><small class="soft">${kind(x)}${x.os ? `, ${esc(x.country)}` : ''}</small></span><small class="num">${money(x.base)}</small></li>`).join('')}</ol><p class="soft small">${g.queue.length - g.pos - 1} more in the ${C.ROUNDS[g.round].toLowerCase()}</p>`;
  const sold = g.order.slice(-6).reverse().map(i => [g.byId[i], g.results[i]]);
  o.log = `<h3>Hammer log</h3>${sold.length ? `<ul class="list">${sold.map(([x, r]) => `<li><span class="grow small">${esc(x.name)}</span><b class="num small">${r.team ? `${withName(L, r.team, true)} ${money(r.price)}` : 'Unsold'}</b></li>`).join('')}</ul>` : '<p class="soft small">Every sale lands here.</p>'}`;
  return o;
}
function raiseBox(L, b) {
  const g = L.g, l = g.lot, p = g.player, can = n => !C.blocked(g.teams[L.me], p, n), low = l.price + bump; L.raise ||= low; const n = L.raise;
  if (!can(low)) return `<div class="raise"><p>${withName(L, p.prev)} used the RTM card on your ${money(l.price)}, and your purse cannot go higher.</p>${b('Continue', 'raise', 'go', 'data-n="0"')}</div>`;
  return `<div class="raise"><p>${withName(L, p.prev)} used the RTM card on your ${money(l.price)}. Set your final bid.</p><div class="stepper">${b('−20', 'bump', '', `data-n="-20" aria-label="20 lakh less" ${n - bump < low ? 'disabled' : ''}`)}<output class="num" aria-live="polite">${money(n)}<small>${money(g.teams[L.me].purse - n)} left</small></output>${b('+20', 'bump', '', `data-n="20" aria-label="20 lakh more" ${can(n + bump) ? '' : 'disabled'}`)}</div>${b(`Final bid ${money(n)}`, 'raise', 'go', `data-n="${n}"`)}${b(`Keep ${money(l.price)}`, 'raise', '', 'data-n="0"')}</div>`;
}
// Right to match: who holds the card for this player, then the three decisions one by one.
function rtmBox(L) {
  const g = L.g, p = g.player, l = g.lot, home = p?.prev; if (!p || g.cfg.mode !== 'mega') return '';
  const you = c => c === L.me && !L.auto, nm = c => you(c) ? 'You' : withName(L, c), s = (c, a, b) => you(c) ? a : b, cards = home ? g.rtm[home] || 0 : 0;
  const said = {}; if (g.phase !== 'bidding') for (let i = g.log.length - 1; i >= 0 && g.log[i].t !== 'hammer'; i--) said[g.log[i].t] = g.log[i];
  const open = ['rtm', 'raise', 'match'].includes(g.phase);
  if (!open && !said.rtm) {
    if (g.phase === 'sold' || !home || !cards || !g.active.includes(home)) return '';
    return `<p class="rtmline"><b class="crest" style="--pc:${T[home].color};--pi:${T[home].ink}">${home}</b><span>RTM: <b>${withName(L, home)}</b>${you(home) ? ' (you)' : ''}</span></p>`;
  }
  const b = l.leader, step = (state, text) => `<li class="${state}" ${state === 'now' ? 'aria-current="step"' : ''}>${text}</li>`, used = said.rtm?.yes, raised = said.raise?.amount, out = [];
  out.push(g.phase === 'rtm' ? step('now', `<b>${nm(home)}:</b> use the RTM card?`) : step(used ? 'yes' : 'no', `<b>${nm(home)}</b> ${used ? 'used the RTM card' : 'did not use the RTM card'}`));
  if (g.phase === 'rtm' || used) out.push(g.phase === 'raise' ? step('now', `<b>${nm(b)}:</b> set the final bid`) : said.raise ? step('yes', raised ? `<b>${nm(b)}</b> set a final bid of ${money(raised)}` : `<b>${nm(b)}</b> kept the bid at ${money(l.price)}`) : step('', `${nm(b)} ${s(b, 'set', 'set')} the final bid`));
  if (open || raised) out.push(g.phase === 'match' ? step('now', `<b>${nm(home)}:</b> confirm ${money(l.price)} or let him go?`) : said.match ? step(said.match.yes ? 'yes' : 'no', `<b>${nm(home)}</b> ${said.match.yes ? 'confirmed and bought him' : 'let him go'}`) : step('', `${nm(home)} ${s(home, 'confirm', 'confirm')} or let him go`));
  return `<div class="rtmbox"><h3>Right to match</h3><ol>${out.join('')}</ol></div>`;
}
// On every other page a small bar shows what is happening, because the auction does not wait.
export function liveBar() {
  const e = $('#livebar'), L = S.live, g = L?.g, on = L && view() !== 'auction' && !['ready', 'done'].includes(g.phase); e.hidden = !on; document.body.classList.toggle('haslive', !!on); if (!on) return;
  morph(e, liveLine(L));
}
export function liveLine(L) {
  const g = L.g, p = g.player, l = g.lot, r = p && g.results[p.id], can = g.phase === 'bidding' && !L.auto && !g.whyNot(L.me) && !(L.sent?.lot === l.id && L.sent.at === g.nextBid); if (['ready', 'done'].includes(g.phase)) return '';
  return `<a href="#auction" data-do="shut"><i></i><span><b>${p ? esc(p.name) : C.ROUNDS[g.next]}</b><small>${!p ? 'Next round' : r ? (r.team ? `Sold to ${withName(L, r.team, true)}, ${money(r.price)}` : 'Unsold') : l.leader ? `${l.leader === L.me ? 'You lead' : withName(L, l.leader, true)} ${money(l.price)}` : `Base ${money(p.base)}`}</small></span></a>${can ? `<button class="btn go sm" data-do="bid">Bid ${money(g.nextBid)}</button>` : myCall(L) ? '<button class="btn go sm" data-do="askagain">Decide</button>' : ''}`;
}
addEventListener('rendered', () => { liveBar(); askCard(); });
// A decision only I can make comes up as a card, on whatever screen I am: use the card, the final bid, or confirm.
const myCall = L => { const g = L?.g, p = g?.player; return !!g && !L.auto && (['rtm', 'match'].includes(g.phase) ? p.prev === L.me : g.phase === 'raise' && g.lot.leader === L.me); };
const decision = g => [g.cfg.seed, g.log.length, g.phase].join();
let hidden = '', askT, asked = '';
function askCard() {
  const d = $('#ask'), L = S.live, g = L?.g, key = myCall(L) ? decision(g) : ''; if (!key || key === hidden) { clearInterval(askT); asked = ''; if (d.open) d.close(); return; }
  if (g.phase !== 'raise') L.raise = 0;
  const p = g.player, l = g.lot, me = g.teams[L.me], who = withName(L, g.phase === 'raise' ? p.prev : l.leader), b = (label, act, cls = '', x = '') => `<button class="btn ${cls}" data-do="${act}" ${x}>${label}</button>`, same = C.shape(me.squad)[C.need(p)];
  const now = () => { const c = S.live?.clock, left = Math.max(0, (c?.end || 0) - Date.now()); return c?.ms ? [`${Math.ceil(left / 1000)} s`, Math.min(1, left / c.ms)] : ['', 1]; }, [secs, part] = asked === key ? now() : ['', 1];   // drawn with the time in it, so the clock does not blink when the card changes
  const say = { rtm: ['Use your RTM card?', `${who} won your old player with ${money(l.price)}. If you use the card, they may set one final bid, and then you decide.`], raise: ['Set your final bid', ''], match: ['Confirm the final bid?', `${who} raised the final bid to ${money(l.price)}. Pay it to keep him, or let him go.`] }[g.phase];
  morph(d, `<div class="askclock"><i style="transform:scaleX(${part})"></i></div><p class="askhead">Right to match <b class="num" id="ask-left">${secs}</b></p><div class="askwho">${face(p, 'ask')}<div><h2 id="ask-title">${esc(p.name)}</h2><p>${kind(p)}${p.os ? `, ${esc(p.country)}` : ''}</p><b class="num">${money(l.price)}</b></div></div><h3>${say[0]}</h3>${say[1] ? `<p>${say[1]}</p>` : ''}
    ${g.phase === 'raise' ? raiseBox(L, b) : `<p class="soft small">Cards left: ${g.rtm[L.me]}. Squad ${me.squad.length}/25, ${same} in his role. You would have ${money(me.purse - l.price)} left.</p><div class="askrow">${b(g.phase === 'rtm' ? 'Yes, use RTM' : `Yes, pay ${money(l.price)}`, 'answer', 'go', `data-t="${g.phase}" data-y="1"`)}${b('No, let him go', 'answer', '', `data-t="${g.phase}"`)}</div>`}<button class="link u" data-do="asksquad">Look at my squad first</button>`);
  if (!d.open) d.showModal(); if (asked !== key) { asked = key; buzz([60, 50, 60]); d.querySelector('.go')?.focus({ preventScroll: true }); }
  const tick = () => { const e = $('#ask-left'), [t, n] = now(); if (!e) return; if (e.textContent !== t) e.textContent = t; d.querySelector('.askclock i').style.transform = `scaleX(${n})`; }; clearInterval(askT); askT = setInterval(tick, 200); setTimeout(tick);
}
const putAway = () => { const g = S.live?.g; if (g) hidden = decision(g); askCard(); };
$('#ask').addEventListener('cancel', e => { e.preventDefault(); putAway(); });
let cache = {};
function paint() {
  const L = S.live, g = L.g, l = g.lot; if (!$('#a-lot')) return document.body.dataset.view === 'auction' ? render() : undefined;   // otherwise the page is about to open
  const o = parts(L), act = document.activeElement?.id;
  for (const k in o) if (cache[k] !== o[k]) { const e = $('#a-' + k); if (!e) continue; cache[k] = o[k]; if (k === 'lot' && e.dataset.lot !== String(l?.id)) { e.dataset.lot = l?.id; e.innerHTML = o[k]; } else if (k === 'price') { const was = e.querySelector('.num')?.textContent; morph(e, o[k]); const num = e.querySelector('.num'); if (was && num && num.textContent !== was && !matchMedia('(prefers-reduced-motion:reduce)').matches) num.animate([{ transform: 'translateY(.1em)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); } else morph(e, o[k]); if (k === 'lot') tint(e.querySelector('.backdrop')); }
  if (act && !document.activeElement?.id) document.getElementById(act)?.focus({ preventScroll: true });
  const lead = l?.leader && T[g.results[l.id]?.team || l.leader]; $('.deck').style.setProperty('--lead', lead ? lead.color : '#5d6a94'); $('#a-price').hidden = !l;
  const r = l && g.results[l.id], bid = new Set(l?.bids.map(b => b[0]));
  for (const e of document.querySelectorAll('[data-pad]')) {   // touch a team only when something about it changed
    const c = e.dataset.pad, top = r ? r.team === c : l?.leader === c, passed = !!l?.passed.includes(c), out = !g.active.includes(c) || g.teams[c].squad.length >= 25, cash = money(g.teams[c].purse), now = [top, passed, out, bid.has(c), cash, !!r, person(L, c)].join(); if (e.state === now) continue; e.state = now;
    e.classList.toggle('lead', top); e.classList.toggle('passed', passed); e.classList.toggle('out', out); e.classList.toggle('up', bid.has(c) && !passed); const who = e.querySelector('em'); if (who) { const n = person(L, c) || 'Computer'; if (who.textContent !== n) who.textContent = n; who.classList.toggle('bot', !person(L, c)); } if (e.lastChild.textContent !== cash) e.lastChild.textContent = cash; e.title = `${T[c].name}${person(L, c) && `, ${person(L, c)}`}${top ? (r ? ', bought him' : ', top bid') : passed ? ', passed' : ''}`;
  }
  clock();
}
let goingT, ticks = [];
const hush = () => { clearTimeout(goingT); ticks.forEach(clearTimeout); ticks = []; };
function clock() {                                           // the bar fills once per count: going once, going twice
  const L = S.live, i = $('#a-clock i'), text = $('#a-going'); if (L && i) { const now = [L.clock.end, L.clock.bars, L.g.phase === 'sold', L.g.phase].join(); if (i.state === now && i.getAnimations().length) return; i.state = now; } hush(); if (!L || !i) return; i.getAnimations().forEach(a => a.cancel());
  const { ms, end, bars = 1 } = L.clock, left = ms ? Math.max(0, end - Date.now()) : 0, on = left > 0 && !['sold', 'ready'].includes(L.g.phase), bar = ms / bars, gone = on ? Math.max(0, (ms - left) / bar) : 0, sale = on && L.g.phase === 'bidding' && bars === 2;
  i.style.transform = 'scaleX(0)'; if (on) i.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: bar, iterationStart: gone, iterations: Math.max(.001, bars - gone) });
  const say = n => { if (sale && n >= 1 && text.textContent !== 'Going twice') sound('call'); const t = sale ? (n < 1 ? 'Going once' : 'Going twice') : ''; if (text.textContent !== t) text.textContent = t; text.classList.toggle('last', sale && n >= 1); $('.deck').classList.toggle('hot', sale && n >= 1); }; say(gone);
  if (sale && gone < .2) ticks.push(setTimeout(() => sound('call'), (.2 - gone) * bar));   // going once
  if (sale && gone < 1) goingT = setTimeout(() => say(1), (1 - gone) * bar);
}
export const repaintClock = clock;
export const refresh = () => { if (view() === 'auction') paint(); else liveBar(); dispatchEvent(new Event('action')); };
views.auction = {
  html() {
    const L = S.live; if (!L) return `<div class="card stack"><h2>No auction is running</h2><p>Pick a team and an auction on the home screen.</p><a class="btn go" href="#home">Choose a team</a></div>`;
    cache = {};
    return `<h1 class="skip">Auction room</h1><div class="room" data-tab="${seg}" style="${colors(L.me)}"><aside class="ledger coming" aria-label="Coming players" id="a-next"></aside><section class="live"><div class="lotwrap"><div class="lot" id="a-lot" aria-live="polite"></div><div class="stamp" id="a-stamp" aria-hidden="true"></div></div><div class="deck"><div class="price" id="a-price"></div><div id="a-rtm" aria-live="polite"></div><div class="clock" id="a-clock"><i></i></div><p class="going" id="a-going"></p><div class="controls" id="a-controls"></div><div class="tools" id="a-tools"></div></div><div class="floor">${CODES.map(c => paddle(c, '', 'button', `data-pad="${c}" data-do="peek" data-c="${c}" aria-label="${T[c].name}, see the squad"`, `${L.names ? '<em></em>' : ''}<small></small>`)).join('')}<p class="soft small">Tap a team to see its squad</p></div></section>
    <div class="seg" role="tablist" aria-label="Details">${[['next', 'Up next'], ['me', 'My team'], ['hist', 'Bids'], ['log', 'Sold']].map(([k, t]) => `<button role="tab" id="seg-${k}" data-do="seg" data-k="${k}" aria-selected="${k === seg}">${t}</button>`).join('')}</div><aside class="ledger side"><section id="a-me"></section><section id="a-hist"></section><section id="a-log"></section></aside></div>`;
  },
  after() { if (S.live) { paint(); awake(true); } }, leave() { hush(); awake(false); }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && view() === 'auction' && S.live) { awake(true); paint(); } });
let seg = 'next';
on({
  seg: e => { seg = e.dataset.k; $('.room').dataset.tab = seg; document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-selected', b === e)); },
  begin: () => S.live.send({ t: 'start' }),
  bid: () => { const L = S.live, g = L.g, a = { t: 'bid', team: L.me, at: g.nextBid, lot: g.lot?.id }; if (L.kind === 'room') { L.sent = a; buzz(15); L.refresh(); } L.send(a); }, pass: () => S.live.send({ t: 'pass', team: S.live.me }),
  answer: e => { putAway(); S.live.send({ t: e.dataset.t, yes: !!e.dataset.y }); }, raise: e => { putAway(); S.live.send({ t: 'raise', amount: +e.dataset.n }); }, askagain: () => { shut(); hidden = ''; askCard(); }, asksquad: () => { putAway(); acts.peek({ dataset: { c: S.live.me } }); }, bump: e => { const L = S.live; L.raise += +e.dataset.n; if (view() === 'auction') paint(); askCard(); },
  speed: e => { const n = { 1: 2, 2: 4, 4: 1 }[store.get('speed', 1)] || 1; store.set('speed', n); S.live.drv.speed = n; S.live.drv.tick(); paint(); },
  skipset: () => { const L = S.live, g = L.g, s = g.player?.set, from = g.lot?.id, round = g.round; if (!s) return toast(g.phase === 'break' ? 'Start the round first' : 'Start the auction first'); rush(() => g.phase === 'break' || g.phase === 'bidding' && g.lot.id !== from && (L.stars.has(g.lot.id) || round === 'main' && g.player.set !== s)); },
  nextstar: () => { const L = S.live, g = L.g, from = g.lot?.id; if (!left(L)) return toast('No starred player is left. Star some on the Players screen'); rush(() => g.phase === 'bidding' && g.lot.id !== from && L.stars.has(g.lot.id)); },
  startround: () => S.live.startRound(), pickstars: () => { go('stars'); },
  more: () => { const L = S.live, solo = L.kind === 'solo', row = (d, t, s) => `<li><button class="link grow" data-do="${d}">${t}<br><small class="soft">${s}</small></button></li>`; sheet('Auction', `<ul class="list menu">${row('sound', store.get('sound', true) ? 'Turn sound off' : 'Turn sound on', 'Bids, countdown and gavel')}${solo && L.g.phase !== 'done' ? row('auto', L.auto ? 'Bid for myself again' : 'Let the computer bid for me', 'You can switch back at any time') + row('finish', 'Run to the end', 'Plays all the remaining rounds at once') : ''}</ul>`); },
  auto: () => { shut(); const L = S.live; if (L.g.phase === 'done') return; L.auto = !L.auto; L.drv.humans = L.auto ? [] : [L.me]; if (L.g.phase !== 'ready') L.drv.tick(); save(); render(); toast(L.auto ? 'The computer bids for your team' : 'You are bidding again'); },
  finish: () => { const n = left(S.live); sheet('Run to the end', `<p>The remaining rounds are played all at once, starred players included.${n ? ` <b>${n} starred player${n > 1 ? 's are' : ' is'} still to come.</b>` : ''} Who bids for ${S.live.me}?</p><div class="row">${n ? '<button class="btn go" data-do="tostar">Go to my next ★ instead</button>' : ''}<button class="btn" data-do="finishnow" data-auto="1">The computer</button><button class="btn" data-do="finishnow">Nobody, I am done</button></div>`); }, tostar: () => { shut(); acts.nextstar(); },
  finishnow: e => { shut(); rush(() => false, e.dataset.auto ? [S.live.me] : []); },
  tosquad: () => go('squad'), sound: () => { store.set('sound', !store.get('sound', true)); shut(); toast(store.get('sound') ? 'Sound on' : 'Sound off'); sound('mine'); },
  quit: () => { const L = S.live; if (L.kind === 'solo') { if (L.g.phase === 'ready') return acts.leave(); } else if (L.g.phase === 'done') return acts.leave(); sheet('Leave the room?', `<p>${L.kind === 'solo' ? 'This auction is not saved. If you leave, it is gone.' : 'The auction goes on without you and the computer bids for your team.'}</p><div class="row"><button class="btn go" data-do="leave">Leave</button><button class="btn" data-do="shut">Stay</button></div>`); },
});
document.addEventListener('keydown', e => { if (view() !== 'auction' || !S.live || e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('#sheet').open || $('#ask').open || /INPUT|SELECT/.test(e.target.tagName)) return; const k = { b: '#k-bid', p: '#k-pass' }[e.key.toLowerCase()]; if (k) $(k)?.click(); });
