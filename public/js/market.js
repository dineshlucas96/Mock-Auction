// Before the hall: the trade window, keeping five for a Mega Auction, and releases in a career.
import D from './data.js'; import * as C from './core.js';
import { CODES, T, colors, esc, facts, go, kind, on, paddle, render, sheet, shut, store, toast, view, views } from './ui.js';
import { S, freshSeed, startSolo } from './auction.js'; import { R } from './rooms.js';
const { money } = C;
export const career = () => { const c = store.get('career'); return c?.world ? c : null; };
const base = m => { const ca = career(); if (m === 'mega' && ca?.world.kind === 'mega') return ca.world; const w = C.firstWorld(D); if (m === 'mega') w.year = 2028; return w; };
const flow = m => store.get('flow.' + m), put = (m, f) => store.set('flow.' + m, f);
export function worldFor(m, me) { const f = flow(m); return C.withDeals(base(m), m, f && f.me === me ? f.deals : []); }
export function startCareer(game, me) {                      // called when a season ends
  const world = C.nextWorld(game), seed = freshSeed(); store.set('career', { me, seed, world, ids: C.autoRelease(world.teams[me], seed) }); ['season', 'game.mini', 'game.mega', 'last'].forEach(k => store.del(k)); openCareer();
}
export function openCareer() { const c = career(); if (!c) return go('home'); store.set('team', T[c.me] ? c.me : 'CSK'); if (c.world.kind === 'mega') { if (flow('mega')?.career !== c.seed) put('mega', { me: c.me, seed: c.seed, deals: [], ids: [], agreed: {}, walked: [], career: c.seed }); go('mega'); } else go('release'); }

// ---- Trades ----
let tr = { src: 'mini', b: null, give: new Set(), get: new Set(), cash: 0, no: [] };
const ctx = () => {
  if (tr.src === 'room') { const l = R.lobby; return l?.phase === 'trade' && { mode: l.mode, me: l.seats.find(s => s.id === l.me)?.team, deals: l.deals, world: C.withDeals(R.base(), l.mode, l.deals), room: true, seed: 1 }; }
  const f = flow(tr.src); return f && { mode: tr.src, me: f.me, deals: f.deals, world: worldFor(tr.src, f.me), seed: f.seed, f };
};
const clear = () => { tr.give = new Set(); tr.get = new Set(); tr.cash = 0; };
const names = (x, d, who) => { const t = Object.fromEntries(CODES.flatMap(c => x.world.teams[c].squad).map(p => [p.id, p.name])); return d[who].map(i => esc(t[i] || 'a player')).join(', ') || 'no player'; };
const words = (x, d) => `<b>${d.a}</b> gives ${names(x, d, 'give')}${d.cash > 0 ? ` and ${money(d.cash)}` : ''}. <b>${d.b}</b> gives ${names(x, d, 'get')}${d.cash < 0 ? ` and ${money(-d.cash)}` : ''}.`;
views.trade = {
  html() {
    const x = ctx(); if (!x?.me) return '<div class="card"><h2>The trade window is closed</h2><a class="btn" href="#home">Home</a></div>';
    const used = x.deals.filter(d => d.a === x.me).length, left = C.RULES.deals[x.mode] - used, me = x.world.teams[x.me];
    if (!tr.b || tr.b === x.me) tr.b = CODES.find(c => c !== x.me); const them = x.world.teams[tr.b], price = p => x.mode === 'mega' ? `asks ${money(C.ask(p))}` : money(p.fee);
    const col = (t, set, side) => `<section class="card"><h2>${side === 'give' ? 'You give' : `${tr.b} gives`}</h2><p class="small soft">${T[t.code].name}, purse ${money(t.purse)}, ${t.squad.length} players</p><ul class="list">${t.squad.slice().sort((a, b) => b.fee - a.fee).map(p => { const no = p.moved ? 'already moved' : p.name === t.captain ? 'captain' : side === 'get' && C.untouchable(t, p) ? 'not for trade' : ''; return `<li><label class="row grow"><input type="checkbox" id="tr-${p.id}" data-do="tick" data-side="${side}" data-id="${p.id}" ${set.has(p.id) ? 'checked' : ''} ${no ? 'disabled' : ''}><span>${esc(p.name)}<br><small class="soft">${kind(p)}${p.os ? ', ' + esc(p.country) : ''}${no ? ', ' + no : ''}</small></span></label><span class="num small">${price(p)}</span></li>`; }).join('')}</ul></section>`;
    const d = deal(x), why = C.checkDeal(x.world, x.mode, d, x.deals), offers = x.room ? R.lobby.offers : left > 0 && !tr.busy ? C.offersFor(x.world, x.mode, x.me, x.seed, x.deals).filter((_, i) => !tr.no.includes(i)) : [];
    return `<div class="stack"><div class="row between head"><h1>Trade window</h1>${x.room ? '' : `<button class="btn go" data-do="tradedone">${x.mode === 'mega' ? 'Back to keeping five' : 'Go to the auction'}</button>`}</div>${x.room ? `<div class="row">${R.stepBar('Done trading', 'Close the window now', 'Closes in')}</div>` : ''}<p>${left > 0 ? `${left} trade${left > 1 ? 's' : ''} left.` : 'You have used every trade.'} ${x.mode === 'mega' ? 'A traded player stays with his new team for what he asks.' : 'Fees move with the players.'}</p>
    ${x.deals.length ? `<section class="card"><h3>Done</h3>${x.deals.map(d => `<p>${words(x, d)}</p>`).join('')}${x.room ? '' : '<button class="btn sm" data-do="undo">Undo all trades</button>'}</section>` : ''}
    ${offers.length ? `<section class="card"><h3>${x.room ? 'Offers in the room' : 'Offers for you'}</h3>${offers.map((o, i) => `<div class="offer"><span class="grow">${words(x, o)}</span>${x.room ? (o.b === x.me ? `<span class="row"><button class="btn sm go" data-do="roomanswer" data-id="${o.id}" data-y="1">Accept</button><button class="btn sm" data-do="roomanswer" data-id="${o.id}">Decline</button></span>` : '<small>Waiting for an answer</small>') : `<span class="row"><button class="btn sm go" data-do="accept" data-i="${i}">Accept</button><button class="btn sm" data-do="change" data-i="${i}">Change it</button><button class="btn sm" data-do="refuse" data-i="${i}">Say no</button></span>`}</div>`).join('')}</section>` : ''}
    ${left > 0 ? `<div class="row" role="group" aria-label="Trade with">${CODES.filter(c => c !== x.me).map(c => `<button class="btn sm ${c === tr.b ? 'on' : ''}" id="with-${c}" data-do="with" data-c="${c}">${c}</button>`).join('')}</div>
    <section class="card row between"><div><b>Cash</b><div class="row"><button class="btn sm" id="cash-m" data-do="cash" data-n="-100" aria-label="Less cash">−</button><span class="num" style="min-width:150px;text-align:center">${tr.cash > 0 ? `You pay ${money(tr.cash)}` : tr.cash < 0 ? `You get ${money(-tr.cash)}` : 'No cash'}</span><button class="btn sm" id="cash-p" data-do="cash" data-n="100" aria-label="More cash">+</button></div></div><div class="row"><span class="small soft">${why ? esc(why) : 'This trade is allowed.'}</span><button class="btn go" data-do="offer" ${why ? 'disabled' : ''}>Offer this trade</button></div></section>
    <div class="grid two">${col(me, tr.give, 'give')}${col(them, tr.get, 'get')}</div>` : ''}</div>`;
  }, after() { R.tickWait(); }
};
const deal = x => ({ a: x.me, b: tr.b, give: [...tr.give], get: [...tr.get], cash: tr.cash });
function make(x, d) { const why = C.checkDeal(x.world, x.mode, d, x.deals); if (why) return toast(why); x.f.deals.push(d); x.f.ids = []; x.f.agreed = {}; put(x.mode, x.f); clear(); tr.no = []; toast('Trade done'); render(); }
export function openTrade(src) { tr = { src, b: null, give: new Set(), get: new Set(), cash: 0, no: [] }; go('trade'); }
on({
  trade: e => { const m = e.dataset.mode || 'mini'; if (m === 'mini') { const me = store.get('team', 'CSK'), f = flow('mini'); if (f?.me !== me) put('mini', { me, seed: freshSeed(), deals: [] }); } openTrade(m); },
  tradedone: () => tr.src === 'mega' ? go('mega') : document.querySelector('#main').dispatchEvent(new CustomEvent('mini', { bubbles: true })),
  tick: e => { const s = tr[e.dataset.side]; s.has(e.dataset.id) ? s.delete(e.dataset.id) : s.add(e.dataset.id); render(); },
  with: e => { tr.b = e.dataset.c; tr.get = new Set(); render(); }, cash: e => { tr.cash = C.clamp(tr.cash + +e.dataset.n, -2000, 2000); render(); },
  offer: async () => { const x = ctx(), d = deal(x); let r;
    if (x.room) r = await R.send({ do: 'trade', deal: d }); else { const k = d.b, st = x.f.strikes ||= {}; if ((st[k] || 0) >= C.RULES.strikes) return toast(`${k} have stopped talking`); r = C.judge(x.world, x.mode, d, x.seed); if (r.ans === 'yes') return make(x, d); st[k] = (st[k] || 0) + 1; put(x.mode, x.f); }
    if (r.ans === 'yes') { clear(); return toast('Trade done'); } if (r.ans === 'sent') { clear(); return toast('Offer sent'); }
    if (r.ans === 'cash') { tr.cash = r.cash; render(); return sheet(`${d.b} want more`, `<p>They will do it if ${r.cash >= 0 ? `you pay ${money(r.cash)}` : `they pay you only ${money(-r.cash)}`}. The offer has been updated.</p><button class="btn" data-do="shut">Think about it</button>`); }
    sheet(`${d.b} say no`, '<p>Not close enough. Offer more, or ask for someone else. They stop talking after three refusals.</p><button class="btn" data-do="shut">Close</button>'); },
  accept: e => { const x = ctx(), o = C.offersFor(x.world, x.mode, x.me, x.seed, x.deals).filter((_, i) => !tr.no.includes(i))[+e.dataset.i]; make(x, o); },
  change: e => { const x = ctx(), o = C.offersFor(x.world, x.mode, x.me, x.seed, x.deals).filter((_, i) => !tr.no.includes(i))[+e.dataset.i]; Object.assign(tr, { b: o.b, give: new Set(o.give), get: new Set(o.get), cash: o.cash }); render(); },
  refuse: e => { const left = [0, 1].filter(i => !tr.no.includes(i)); tr.no.push(left[+e.dataset.i]); render(); },
  undo: () => { const x = ctx(); x.f.deals = []; x.f.ids = []; x.f.agreed = {}; put(x.mode, x.f); render(); },
  roomanswer: e => R.send({ do: 'answer', id: +e.dataset.id, yes: !!e.dataset.y })
});

// ---- Keep five ----
const keepCtx = () => { if (R.lobby?.phase === 'keep') { const l = R.lobby, me = l.seats.find(s => s.id === l.me); R.keep ||= { ids: [], agreed: {}, walked: [] }; return { me: me.team, f: R.keep, world: C.withDeals(R.base(), 'mega', l.deals), room: true, sent: me.kept, host: me.host, seed: 1 }; } const f = flow('mega'); return f && { me: f.me, f, world: worldFor('mega', f.me), seed: f.seed }; };
const keepSave = x => { if (!x.room) put('mega', x.f); render(); };
views.mega = {
  html() {
    const x = keepCtx(); if (!x) return '<div class="card"><h2>No Mega Auction is waiting</h2><a class="btn" href="#home">Home</a></div>';
    const t = x.world.teams[x.me], b = C.keepBill(t, x.f.ids, x.f.agreed);
    if (x.f.day && !x.room) return retention(x);
    return `<div class="stack"><p class="soft">Mega Auction, IPL ${x.world.year}. Step 1 of 2</p><h1>Keep your five</h1><p>Everyone you do not keep goes into the auction. The IPL has not announced its next mega rules, so these prices are ours.</p>
    <section class="band" style="${colors(x.me)}">${facts([['Kept', `${b.kept.length}/5`], ['Purse for the auction', money(b.purse)], ['Right-to-match cards', b.rtm]])}<div class="row">${x.sent ? '<b>Locked in. Waiting for the others.</b>' : `<button class="btn go" data-do="lock">Lock in and continue</button><button class="btn" data-do="autokeep">Pick for me</button>${x.room ? '' : '<button class="btn" data-do="trade" data-mode="mega">Trade first</button>'}`}${x.room ? `${x.host ? '<button class="btn" data-do="roomstart">Start now</button>' : ''}<span id="wait"></span>` : ''}</div></section>
    <ul class="list card">${t.squad.slice().sort((a, b) => C.worth(b) - C.worth(a)).map(p => { const on = b.kept.find(k => k.p.id === p.id), gone = x.f.walked.includes(p.id); return `<li><span class="grow"><button class="link" data-do="player" data-id="${p.id}">${esc(p.name)}</button> ${p.capped ? '' : '<span class="tag">Uncapped</span>'}<br><small class="soft">${kind(p)}${p.os ? ', ' + esc(p.country) : ''}. Fee ${money(p.fee)}, asks ${money(x.f.agreed[p.id] ?? C.ask(p))}</small></span>${p.moved ? '<span class="tag">Traded, stays</span>' : gone ? '<span class="tag">Walked out</span>' : on ? `<b class="num">${money(on.price)}</b><button class="btn sm on" id="kp-${p.id}" data-do="keep" data-id="${p.id}">Kept</button>` : `<button class="btn sm" id="kp-${p.id}" data-do="keep" data-id="${p.id}" ${x.sent ? 'disabled' : ''}>Keep</button>`}${on && x.f.agreed[p.id] == null && C.ask(p) > on.slot ? `<button class="btn sm" data-do="talk" data-id="${p.id}">Talk money</button>` : ''}</li>`; }).join('')}</ul></div>`;
  }, after() { R.tickWait?.(); }
};
// Who every team kept, and what is left to spend.
export const retained = cfg => `<div class="grid two" style="align-items:start">${CODES.map(c => { const t = cfg.start[c]; return `<section class="card"><div class="row between"><h3>${T[c].name}</h3><b class="num">${money(t.purse)}</b></div><ul class="list">${t.squad.map(p => `<li><span class="grow">${esc(p.name)}</span><span class="num">${money(p.fee)}</span></li>`).join('') || '<li>Nobody kept. A fresh start.</li>'}</ul><small class="soft">${cfg.rtm[c] != null ? `${cfg.rtm[c]} right-to-match cards` : `${t.squad.length} players kept`}</small></section>`; }).join('')}</div>`;
function retention(x) {
  const cfg = x.cfg = C.megaConfig(x.world, { [x.me]: { ids: x.f.ids, agreed: x.f.agreed } }, x.seed), big = cfg.lots.filter(p => p.prev && p.prevFee >= 800).slice(0, 16);
  return `<div class="stack"><p class="soft">Mega Auction, IPL ${cfg.year}. Step 2 of 2</p><h1>Who stayed, who left</h1><p>${cfg.lots.length} players go under the hammer. Marquee sets open, then the list runs role by role.</p><div class="row"><button class="btn go" data-do="entermega">Enter the auction hall</button><button class="btn" data-do="backkeep">Change my five</button></div>
  <section class="card"><h2>Big names released</h2><p>${big.map(p => `<b>${esc(p.name)}</b> <span class="soft">(${p.prev})</span>`).join(', ')}</p></section>
  ${retained(cfg)}</div>`;
}
on({
  keep: e => { const x = keepCtx(), t = x.world.teams[x.me], id = e.dataset.id; if (x.f.ids.includes(id)) x.f.ids = x.f.ids.filter(i => i !== id); else { const n = [...x.f.ids, id], why = C.checkKeep(t, n, x.f.agreed); if (why) return toast(why); x.f.ids = n; } keepSave(x); },
  autokeep: () => { const x = keepCtx(), t = x.world.teams[x.me]; x.f.ids = C.autoKeep({ ...t, squad: t.squad.filter(p => !x.f.walked.includes(p.id)) }, 'pick'); keepSave(x); },
  talk: e => { const x = keepCtx(), p = x.world.teams[x.me].squad.find(q => q.id === e.dataset.id), a = C.ask(p); sheet(`Talk money with ${p.name}`, `<p>He asks for ${money(a)}. You get one offer: he may sign for a little less, name his last price, or walk out.</p><label>Your offer in crore <input type="number" id="offer" min="4" max="${a / 100}" step="0.25" value="${(a - 200) / 100}"></label> <button class="btn go" data-do="makeoffer" data-id="${p.id}">Make the offer</button>`); },
  makeoffer: e => { const x = keepCtx(), id = e.dataset.id, p = x.world.teams[x.me].squad.find(q => q.id === id), n = Math.round(+document.querySelector('#offer').value * 100); if (!(n > 0)) return toast('Type an amount'); const r = C.talk(p, Math.min(n, C.ask(p)));
    if (r.ans === 'walks') { x.f.walked.push(id); x.f.ids = x.f.ids.filter(i => i !== id); } else x.f.agreed[id] = r.price; keepSave(x); sheet(r.ans === 'signs' ? 'He signs' : r.ans === 'last' ? 'His last price' : 'He walks out', `<p>${esc(p.name)} ${r.ans === 'signs' ? `signs for ${money(r.price)}. A slot still costs its full price if that is higher.` : r.ans === 'last' ? `will not go below ${money(r.price)}. Keep him at that price or let him go.` : 'was not impressed. You can still bid for him in the auction.'}</p><button class="btn" data-do="shut">Close</button>`); },
  lock: async () => { const x = keepCtx(), why = C.checkKeep(x.world.teams[x.me], x.f.ids, x.f.agreed); if (why) return toast(why); if (x.room) return R.send({ do: 'keep', ids: x.f.ids, agreed: Object.fromEntries(x.f.ids.filter(i => x.f.agreed[i] != null).map(i => [i, x.f.agreed[i]])) }); x.f.day = true; keepSave(x); scrollTo(0, 0); },
  backkeep: () => { const x = keepCtx(); x.f.day = false; keepSave(x); },
  entermega: () => { const x = keepCtx(), cfg = C.megaConfig(x.world, { [x.me]: { ids: x.f.ids, agreed: x.f.agreed } }, x.seed); store.del('flow.mega'); if (!x.f.career) store.del('career'); else store.set('career', { ...career(), playing: true }); store.del('season'); startSolo(cfg, x.me); },
  career: () => { const c = career(); if (c) openCareer(); }
});

// ---- Release players (career, mini years) ----
views.release = {
  html() {
    const c = career(); if (!c || c.world.kind !== 'mini') return '<div class="card"><h2>No career is waiting</h2><a class="btn" href="#home">Home</a></div>';
    const t = c.world.teams[c.me], left = t.squad.filter(p => !c.ids.includes(p.id)), purse = c.world.cap - C.sum(left, p => p.fee), ok = left.length >= 12;
    return `<div class="stack"><p class="soft">Career, IPL ${c.world.year}</p><h1>Release players</h1><p>Tick the players you let go. Their fees come back to your purse, and they join the list with everyone the other teams release. Keep at least 12.</p><section class="band" style="${colors(c.me)}">${facts([['Staying', left.length], ['Purse', money(purse)], ['Cap this year', money(c.world.cap)]])}<button class="btn go" data-do="enteryear" ${ok && purse >= 0 ? '' : 'disabled'}>Start the Mini Auction</button></section>
    <ul class="list card">${t.squad.slice().sort((a, b) => b.fee - a.fee).map(p => `<li><label class="row grow"><input type="checkbox" id="rel-${p.id}" data-do="rel" data-id="${p.id}" ${c.ids.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}<br><small class="soft">${kind(p)}${p.os ? ', ' + esc(p.country) : ''}</small></span></label><b class="num">${money(p.fee)}</b></li>`).join('')}</ul></div>`;
  }
};
on({
  rel: e => { const c = store.get('career'), id = e.dataset.id; c.ids = c.ids.includes(id) ? c.ids.filter(i => i !== id) : [...c.ids, id]; store.set('career', c); render(); },
  enteryear: () => { const c = store.get('career'), w = C.releaseWorld(c.world, c.me, c.ids, c.seed); store.set('career', { ...c, playing: true }); store.del('season'); startSolo(C.miniConfig(w, c.seed), c.me); }
});
