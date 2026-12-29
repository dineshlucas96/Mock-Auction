// The star window: everyone outside the first 128. Starred players come up in the accelerated round. Opens before the bidding in a room.
import * as C from './core.js'; import { $, on, esc, render, view, views } from './ui.js';
import { S } from './auction.js'; import { R } from './rooms.js'; import { retained } from './market.js'; import { playerRow } from './squads.js';
const GROUPS = [['BAT', 'Batters'], ['WK', 'Wicketkeepers'], ['AR', 'All-rounders'], ['PACE', 'Fast bowlers'], ['SPIN', 'Spinners']];
let tab = 'pick', text = '', role = '', mine = false;
function bar() {
  const L = S.live, g = L.g, n = g.rest.filter(i => L.stars.has(i)).length, ready = g.phase === 'ready';
  return `<b class="yel">★ ${n} starred</b>${ready && L.kind === 'room' ? R.stepBar('I am ready', 'Start bidding now', 'Bidding starts in') : ready ? '<button class="btn go" data-do="begin">Start bidding</button>' : '<a class="btn go" href="#auction">Back to the auction</a>'}`;
}
function fill() {
  const L = S.live, find = text.trim().toLowerCase(), hit = L.g.rest.map(i => L.g.byId[i]).filter(p => (!find || `${p.name} ${p.country}`.toLowerCase().includes(find)) && (!mine || L.stars.has(p.id)));
  const groups = GROUPS.filter(([k]) => !role || k === role).map(([k, label]) => [label, hit.filter(p => C.need(p) === k).sort((a, b) => C.worth(b) - C.worth(a))]).filter(([, ps]) => ps.length);
  $('#star-rows').innerHTML = groups.map(([label, ps]) => `<section class="card"><h3>${label} <small class="soft">${ps.length}</small></h3><ul class="list">${ps.map(playerRow).join('')}</ul></section>`).join('') || `<p class="card">${mine ? 'You have not starred anyone here yet.' : L.g.rest.length ? 'No player matches.' : 'Everyone has been called.'}</p>`;
}
views.stars = {
  html() {
    const L = S.live; if (!L) return '<div class="card stack"><h2>No auction is running</h2><p>Star players once an auction is open.</p><a class="btn go" href="#home">Home</a></div>';
    const t = (k, label) => `<button role="tab" id="stab-${k}" data-do="startab" data-k="${k}" aria-selected="${tab === k}">${label}</button>`;
    return `<div class="stack"><h1>${tab === 'pick' ? 'Star players' : 'Retained players'}</h1><div class="row starbar" id="starbar">${bar()}</div>
    <div class="tabs" role="tablist" aria-label="Before the auction">${t('pick', `★ Star players (${L.g.rest.length})`)}${t('kept', 'Retained players')}</div>
    ${tab === 'kept' ? retained(L.g.cfg) : `<p class="soft hint">The first ${L.g.cfg.main || C.MAIN} players are all called. These are the players after them. Star the ones you want and they come up in the accelerated round.</p>
    <div class="row filters"><input type="search" id="star-q" placeholder="Name or country" aria-label="Search players" value="${esc(text)}"><select id="star-role" aria-label="Role"><option value="">All roles</option>${GROUPS.map(([v, l]) => `<option value="${v}" ${role === v ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn ${mine ? 'on' : ''}" id="star-mine" data-do="starmine" aria-pressed="${mine}">★ My list</button></div><div id="star-rows" class="grid two" style="align-items:start"></div>`}</div>`;
  },
  after() { R.tickWait(); if (!$('#star-rows')) return; fill(); $('#star-q').oninput = e => { text = e.target.value; fill(); }; $('#star-role').onchange = e => { role = e.target.value; fill(); }; }
};
// Only the bar changes when someone stars a player or gets ready, so the list and the search box stay put.
addEventListener('starsbar', () => { const e = $('#starbar'); if (view() === 'stars' && S.live && e) { e.innerHTML = bar(); R.tickWait(); } });
on({ startab: e => { tab = e.dataset.k; render(); }, starmine: () => { mine = !mine; render(); } });
