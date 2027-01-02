// Browsing and results: teams, the player list with stars, my squad, badges and the share card.
import D from './data.js'; import * as C from './core.js';
import { $, CODES, T, bars, colors, credits, esc, face, facts, go, kind, morph, on, paddle, render, sheet, squadList, store, tags, toast, view, views } from './ui.js';
import { idle } from './fx.js'; import { S, allPlayers, liveLine, person, save } from './auction.js'; import { career } from './market.js';
const { money } = C, year = () => S.live?.g.cfg.year || 2027;
const baseSquads = Object.fromEntries(D.teams.map(t => [t.code, t])), staticIds = Object.fromEntries([...D.list, ...D.teams.flatMap(t => t.squad)].map(p => [p.id, p]));
let tab = null;                                              // null: open on the team this person plays
views.teams = {
  leave() { tab = null; },
  html() {
    tab ||= S.live?.me || store.get('team', 'CSK'); const g = S.live?.g, t = g ? g.teams[tab] : baseSquads[tab], sh = C.shape(t.squad), spent = C.sum(t.squad, p => p.fee);
    return `<div class="stack"><h1>Teams</h1><p class="soft">${g ? 'Squads as they stand in your game.' : 'Squads and purses before the 2027 auction.'}</p><div class="rack" role="group" aria-label="Team">${CODES.map(c => paddle(c, '', 'button', `id="tm-${c}" data-do="tab" data-c="${c}" aria-pressed="${c === tab}" aria-label="${T[c].name}"`)).join('')}</div>
    <section class="band" style="${colors(tab)}"><h2>${T[tab].name}</h2>${facts([['Purse', money(t.purse)], ['Squad', `${t.squad.length}/25`], ['Overseas', `${C.overseas(t.squad)}/8`], ['Paid out', money(spent)]])}<small>Batters ${sh.BAT}, keepers ${sh.WK}, all-rounders ${sh.AR}, pace ${sh.PACE}, spin ${sh.SPIN}. Captain: ${esc(t.captain)}</small></section><section class="card">${squadList(t.squad)}</section></div>`;
  }
};
let q = { text: '', role: '', from: '', only: false };
let inList = new Set(), flush = () => {};                     // the sets on the screen, and a way to draw the rest of them at once
const listed = () => S.live ? S.live.g.cfg.lots : D.list;
function rows() {
  const L = S.live, g = L?.g, sets = g ? g.cfg.sets : D.sets, text = q.text.toLowerCase();
  const hit = listed().filter(p => (!text || p.name.toLowerCase().includes(text) || p.country.toLowerCase().includes(text)) && (!q.role || C.need(p) === q.role) && (!q.from || (q.from === 'os') === p.os) && (!q.only || L?.stars.has(p.id)) && (!q.left || g?.rest.includes(p.id)));
  inList = new Set(hit.map(p => p.set)); if (!hit.length) return [() => '<p class="card">No player matches. Try a shorter name or clear the filters.</p>'];
  const by = Map.groupBy ? Map.groupBy(hit, p => p.set) : hit.reduce((m, p) => m.set(p.set, [...(m.get(p.set) || []), p]), new Map());
  return sets.filter(s => by.has(s.code)).map(s => () => `<section class="card" data-set="${s.code}"><h3><small class="yel">Set ${sets.indexOf(s) + 1}</small> ${esc(s.label)}</h3><ul class="list">${by.get(s.code).map(playerRow).join('')}</ul></section>`);
}
const onNow = p => { const g = S.live?.g; return g?.lot?.id === p.id && ['bidding', 'rtm', 'raise', 'match'].includes(g.phase); };
const status = p => { const r = S.live?.g.results[p.id]; return onNow(p) ? 'In auction now' : r?.team ? `${r.team} ${money(r.price)}` : r?.unsold ? 'Unsold' : r?.uncalled ? 'Not called' : ''; };
export const playerRow = p => {
  const L = S.live, st = status(p);
  return `<li data-p="${p.id}" class="${onNow(p) ? 'now' : ''}"><button class="star" id="st-${p.id}" data-do="star" data-id="${p.id}" aria-pressed="${!!L?.stars.has(p.id)}" aria-label="Star ${esc(p.name)}">★</button>${face(p)}<span class="grow"><button class="link" data-do="player" data-id="${p.id}">${esc(p.name)}</button><br><small class="soft">${kind(p)}, ${esc(p.country)}${p.age ? ', ' + p.age : ''}${p.prev ? ', was ' + p.prev : ''}</small></span><span class="end"><b class="num">${money(p.base)}</b><small class="st">${st}</small></span></li>`;
};
// The auction goes on while the list is open: the gold card and the results follow it.
addEventListener('action', () => {
  const g = S.live?.g; if (!g || !['players', 'stars'].includes(view())) return;
  for (const e of document.querySelectorAll('li[data-p]')) { const p = g.byId[e.dataset.p]; if (!p) continue; const t = status(p), s = e.querySelector('.st'); if (s.textContent !== t) s.textContent = t; e.classList.toggle('now', onNow(p)); }
});
let fillId = 0;
function fill() {                                            // the first sets at once, the others while the page is idle
  const box = $('#rows'), all = rows(), id = ++fillId, few = innerWidth < 861 ? 1 : 3; box.innerHTML = all.slice(0, few).map(f => f()).join(''); let i = few;
  const more = () => { if (id !== fillId || !box.isConnected || i >= all.length) return; box.insertAdjacentHTML('beforeend', all[i++]()); idle(more); }; idle(more);
  flush = () => { if (id === fillId && i < all.length) box.insertAdjacentHTML('beforeend', all.slice(i, i = all.length).map(f => f()).join('')); }; jumpMark();
}
// A small arrow to the set that is being auctioned now. It goes away while that set is on the screen.
const setNow = () => { const g = S.live?.g; return g?.player ? g.setOf(g.player.id) : null; }, setCard = s => document.querySelector(`#rows [data-set="${s.code}"]`);
function jumpMark() {
  const e = $('#jump'); if (!e) return; const s = setNow(), r = s && setCard(s)?.getBoundingClientRect();
  e.hidden = !s || !inList.has(s.code) || !!r && r.top < innerHeight * .7 && r.bottom > 120; if (e.hidden) return;
  const text = `${r && r.bottom <= 120 ? '↑' : '↓'} Jump to set ${S.live.g.cfg.sets.indexOf(s) + 1}`; if (e.textContent !== text) e.textContent = text;
}
addEventListener('scroll', jumpMark, { passive: true }); addEventListener('action', jumpMark);
views.players = {
  html: () => `<div class="stack"><div class="row between"><h1>Players</h1><a class="u" href="#teams">All ten squads</a></div><p class="soft hint">${listed().length} on the list for IPL ${year()}. ${S.live ? `The first ${C.MAIN} are all called. After that, starred players come first, so star the ones you want.` : 'Start an auction to star players.'}</p><div class="row filters"><input type="search" id="q" placeholder="Name or country" aria-label="Search players" value="${esc(q.text)}"><select id="q-role" aria-label="Role"><option value="">All roles</option>${[['BAT', 'Batters'], ['WK', 'Wicketkeepers'], ['AR', 'All-rounders'], ['PACE', 'Fast bowlers'], ['SPIN', 'Spinners']].map(([v, t]) => `<option value="${v}" ${q.role === v ? 'selected' : ''}>${t}</option>`).join('')}</select><select id="q-from" aria-label="From"><option value="">Everywhere</option><option value="in" ${q.from === 'in' ? 'selected' : ''}>India</option><option value="os" ${q.from === 'os' ? 'selected' : ''}>Overseas</option></select><button class="btn ${q.only ? 'on' : ''}" id="q-only" data-do="onlystars" aria-pressed="${q.only}">★ My list</button>${S.live ? `<button class="btn ${q.left ? 'on' : ''}" id="q-left" data-do="onlyleft" aria-pressed="${!!q.left}">Not called yet</button>` : ''}</div><div id="rows" class="grid two" style="align-items:start"></div><button id="jump" class="btn jump" data-do="jumpset" hidden></button></div>`,
  after() { const f = () => { q.text = $('#q').value; q.role = $('#q-role').value; q.from = $('#q-from').value; fill(); }; const box = $('#rows'); if (scrollY > 60) fill(); else requestAnimationFrame(() => setTimeout(() => { if (box.isConnected) fill(); }));  $('#q').oninput = f; $('#q-role').onchange = f; $('#q-from').onchange = f; }
};
// The assistant: which roles to buy next, and who can still come up.
const ONE = { BAT: ['batter', 'batters'], WK: ['wicketkeeper', 'wicketkeepers'], AR: ['all-rounder', 'all-rounders'], PACE: ['fast bowler', 'fast bowlers'], SPIN: ['spinner', 'spinners'] };
const coach = (g, me) => {
  const a = C.advice(g, me); if (!a) return '';
  return `<section class="card coach"><h2>What to buy next</h2>${a.needs.length ? `<ul class="list">${a.needs.map(n => `<li><b class="num">${n.buy}</b><span class="grow"><b>Buy ${n.buy} more ${ONE[n.k][n.buy > 1 ? 1 : 0]}</b><br><small class="soft">You have ${n.have || 'none'}${n.have ? ` of the ${C.WANT[n.k]} you should have` : ''}. ${n.names.length ? `Still to come: ${n.names.map(p => `${esc(p.name)} (${money(p.base)})`).join(', ')}` : 'Nobody you can buy is left in this role'}</small></span></li>`).join('')}</ul>` : '<p><b>Every role is covered.</b> Use the places left for the best players you can afford.</p>'}<p class="small soft">${a.to18 ? `You need ${a.to18} more to reach the minimum of 18. ` : ''}${a.places} place${a.places > 1 ? 's' : ''} left, ${a.os > 0 ? `${a.os} for overseas players` : 'Indian players only'}. About ${money(a.each)} for each player you need.</p></section>`;
};
// Another team in one tap, without leaving the auction. The player on the block stays on top, because the auction does not wait.
let peeked = null;
const peekBody = () => { const g = S.live.g, t = g.teams[peeked], res = g.rtm[peeked]; return `${facts([['Purse', money(t.purse)], ['Squad', `${t.squad.length}/25`], ['Overseas', `${C.overseas(t.squad)}/8`], ...(res != null ? [['RTM cards', res]] : [])])}${squadList(t.squad)}`; };
function peek(c) { const g = S.live?.g; if (!g) return; peeked = c; sheet(`${T[c].name}${person(S.live, c) ? ` (${person(S.live, c)})` : ''}`, `<div class="peek"><div id="peek-live">${liveLine(S.live)}</div><div class="chips" role="group" aria-label="Team">${CODES.map(x => paddle(x, '', 'button', `data-do="peek" data-c="${x}" aria-pressed="${x === c}" aria-label="${T[x].name}"`)).join('')}</div><div id="peek-body">${peekBody()}</div></div>`); }
addEventListener('action', () => { const e = $('#peek-live'); if (!e || !$('#sheet').open || !S.live) return; morph(e, liveLine(S.live)); if (S.live.g.phase === 'sold') morph($('#peek-body'), peekBody()); });
views.squad = {
  html() {
    const L = S.live; if (!L) return '<div class="card stack"><h2>No squad yet</h2><p>Your squad appears here as soon as an auction starts.</p><a class="btn go" href="#home">Choose a team</a></div>';
    const g = L.g, t = g.teams[L.me], done = g.phase === 'done', mine = g.bought(L.me), bad = g.problems(L.me), real = g.cfg.mode === 'mini' && g.cfg.year === 2027 && D.real.buys[L.me];
    const spend = CODES.map(c => [c, C.sum(g.bought(c), p => p.fee)]).sort((a, b) => b[1] - a[1]), top = Object.entries(g.results).filter(r => r[1].team).sort((a, b) => b[1].price - a[1].price).slice(0, 8);
    return `<div class="stack"><section class="band" style="${colors(L.me)}"><h1>${done ? 'Your squad is set' : 'Your squad so far'}</h1><p>${T[L.me].name}, IPL ${g.cfg.year}</p>${facts([['Squad', `${t.squad.length}/25`], ['Bought', mine.length], ['Spent', money(C.sum(mine, p => p.fee))], ['Purse left', money(t.purse)], ['Overseas', `${C.overseas(t.squad)}/8`]])}<div class="row">${done ? `${L.kind === 'solo' || !g.cfg.idle?.length ? '<a class="btn go" href="#season">Play the season</a>' : ''}<button class="btn" data-do="share">Share my squad</button><a class="btn" href="#home">New auction</a>` : '<a class="btn go" href="#auction">Back to the auction</a>'}</div></section>
    ${coach(g, L.me)}
    ${bad.length ? `<section class="card"><h3 class="bad">${done ? 'This squad breaks a rule' : 'Still to sort out'}</h3><p>${bad.join('. ')}.</p></section>` : done ? '<p class="good"><b>This squad meets every rule.</b></p>' : ''}
    ${done ? `<section class="card"><h2>Badges</h2><div class="grid two">${g.badges(L.me).map(([a, b]) => `<div><b>${a}</b><br><small class="soft">${b}</small></div>`).join('') || '<p>None this time.</p>'}</div></section>` : ''}
    <section class="card"><h2>Full squad</h2>${squadList(t.squad)}</section><div class="grid two" style="align-items:start">
    ${done && real ? `<section class="card"><h2>What ${L.me} really did</h2><p class="small soft">At the IPL auction on 16 December 2026.</p><ul class="list">${real.map(([n, p]) => `<li><span class="grow">${esc(n)}${mine.some(x => x.name === n) ? ' <span class="tag good">You too</span>' : ''}</span><b class="num">${money(p)}</b></li>`).join('')}</ul></section>` : ''}
    <section class="card"><h2>Top buys in this game</h2><ul class="list">${top.map(([i, r]) => `<li><span class="grow">${esc(g.byId[i].name)}</span><span>${r.team}</span><b class="num">${money(r.price)}</b></li>`).join('') || '<li>Nobody sold yet.</li>'}</ul></section><section class="card"><h2>Spend by team</h2>${bars(spend.map(([c, n]) => [c, n, money(n)]), Math.max(1, spend[0][1]))}</section></div></div>`;
  }
};
on({
  credits: () => sheet('Photo credits', `<p>Photos with a licence link come from Wikimedia Commons and were cropped to fit. Players without one are shown as a 3D emoji, which is not a likeness (heads: Microsoft Fluent Emoji, MIT licence).</p><ul class="list">${Object.entries(credits).sort().map(([n, c]) => `<li><span class="grow"><b>${esc(n)}</b><br><small class="soft">${esc(c.by)}</small></span>${c.url ? `<a class="u" target="_blank" rel="noopener" href="${esc(c.url)}">${esc(c.lic)}</a>` : ''}</li>`).join('')}</ul>`),
  jumpset: () => { const s = setNow(); if (!s) return; flush(); const go = () => setCard(s)?.scrollIntoView({ block: 'start' }); go(); requestAnimationFrame(() => { go(); requestAnimationFrame(() => { go(); jumpMark(); }); }); },   // again once the cards on the way have their real height
  peek: e => peek(e.dataset.c), tab: e => { tab = e.dataset.c; render(); }, showteam: e => { tab = e.dataset.c; go('teams'); }, onlyleft: e => { q.left = e === true || !q.left; render(); }, onlystars: () => { q.only = !q.only; render(); },
  star: e => { const L = S.live; if (!L) return toast('Start an auction first, then star players'); const i = e.dataset.id; L.stars.has(i) ? L.stars.delete(i) : L.stars.add(i); e.setAttribute('aria-pressed', L.stars.has(i)); save(); L.sync?.(); dispatchEvent(new Event('starsbar')); },
  player: e => { const id = e.dataset.id, cw = career()?.world, p = allPlayers()[id] || (cw && Object.values(cw.teams).flatMap(t => t.squad).find(x => x.id === id)) || staticIds[id]; if (!p) return; const c = p.caps || [], n = v => v ?? 'None';
    sheet(p.name, `<div class="bio">${face(p, 'big', p.prev || Object.keys(baseSquads).find(c => baseSquads[c].squad.some(x => x.id === id)))}<p>${tags(p)}</p></div><table><tbody>${[['Bats', p.hand && (p.hand === 'LHB' ? 'Left-handed' : 'Right-handed')], ['Bowls', p.style], ['Age', p.age], ['Tests, ODIs, T20Is', p.caps && c.map(n).join(', ')], ['IPL matches', p.ipl], ['Previous team', p.prev && T[p.prev]?.name], ['Last fee', p.prevFee != null ? money(p.prevFee) : null], ['Base price', p.base != null ? money(p.base) : null], ['Nation', p.os ? p.country : null], ['Current fee', p.fee != null ? money(p.fee) : null], ['Game rating', `${C.rating(p)} of 100, our own formula`]].filter(r => r[1] != null && r[1] !== '').map(([a, b]) => `<tr><th scope="row">${a}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table>`); },
  share: async () => { const c = await card(), url = c.toDataURL('image/png'), text = `My ${S.live.me} squad for IPL ${year()} at ஏலம் வீடு`, u = encodeURIComponent(location.origin + location.pathname), x = encodeURIComponent(text);
    sheet('Share your squad', `<img src="${url}" alt="${esc(text)}" style="width:min(300px,100%);display:block;margin:0 auto 14px;border-radius:10px"><div class="row" style="justify-content:center"><button class="btn go" data-do="sharenow">Share</button><a class="btn" download="elam-veedu-${S.live.me}.png" href="${url}">Save image</a><button class="btn" data-do="copytext">Copy text</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${x}%20${u}">WhatsApp</a><a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${x}&url=${u}">X</a><a class="btn" target="_blank" rel="noopener" href="https://t.me/share/url?url=${u}&text=${x}">Telegram</a></div>`); },
  sharenow: async () => { const c = await card(), f = new File([await new Promise(r => c.toBlob(r))], 'elam-veedu.png', { type: 'image/png' }); if (!navigator.canShare?.({ files: [f] })) return toast('Sharing is not available here. Save the image instead'); try { await navigator.share({ files: [f], title: 'ஏலம் வீடு' }); } catch { /* closed by the person */ } },
  copytext: () => { const g = S.live.g, t = `${T[S.live.me].name}, IPL ${year()} mock auction\n` + groups(g.teams[S.live.me].squad).map(([h, ps]) => `\n${h}\n` + ps.map(p => `${p.name} ${money(p.fee)}${fresh(p) ? ' (bought)' : ''}`).join('\n')).join('\n'); navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast('Copying is blocked here')); }
});
const fresh = p => p.how === 'bought' || p.how === 'rtm';
const groups = sq => [['Wicketkeepers', 'WK'], ['Batters', 'BAT'], ['All-rounders', 'AR'], ['Bowlers', 'BOWL']].map(([h, r]) => [h, sq.filter(p => p.role === r).sort((a, b) => b.fee - a.fee)]).filter(x => x[1].length);
export async function card() {                                // the whole squad, kept players and buys, on one picture
  await Promise.all([document.fonts.load('700 40px Anek'), document.fonts.load('700 40px Anek', 'ஏலம்')]); const g = S.live.g, me = S.live.me, t = g.teams[me], c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1080; c.height = 1350;
  const put = (s, X, Y, size, w = 600, col = '#f2f5f8', al = 'left', max) => { x.font = `${w} ${size}px Anek, sans-serif`; x.fillStyle = col; x.textAlign = al; x.fillText(s, X, Y, max); }, r = (X, Y, W, H, col) => { x.fillStyle = col; x.fillRect(X, Y, W, H); };
  r(0, 0, 1080, 1350, '#070b1a'); r(0, 0, 1080, 236, T[me].color); put(T[me].name, 56, 104, 74, 700, T[me].ink, 'left', 968); put(`IPL ${g.cfg.year} ${g.cfg.mode} auction. ${t.squad.length} players, ${C.overseas(t.squad)} overseas, ${money(t.purse)} left`, 56, 176, 36, 500, T[me].ink, 'left', 968);
  const rows = groups(t.squad).flatMap(([h, ps]) => [{ h: `${h} (${ps.length})` }, ...ps.map(p => ({ p }))]), H = 60; let half = Math.ceil(rows.length / 2); if (rows[half - 1]?.h) half--;
  [rows.slice(0, half), rows.slice(half)].forEach((col, k) => { const X = k ? 560 : 56, end = X + 464; col.forEach((o, i) => { const Y = 306 + i * H; if (o.h) return put(o.h, X, Y, 30, 700, '#f5c451'); put(o.p.name + (o.p.os ? ' ✈' : ''), X, Y, 33, 500, '#f2f5f8', 'left', 330); put(money(o.p.fee), end, Y, 31, 700, fresh(o.p) ? '#f5c451' : '#a9b5c1', 'right'); r(X, Y + 17, 464, 1.5, '#26323d'); }); });
  put('Price in yellow: bought at this auction. ✈ overseas', 56, 1262, 26, 500, '#a9b5c1'); put('ஏலம் வீடு', 56, 1316, 40, 700, '#f5c451'); put('Unofficial fan-made game, not real sales', 1024, 1314, 26, 500, '#a9b5c1', 'right'); return c;
}
