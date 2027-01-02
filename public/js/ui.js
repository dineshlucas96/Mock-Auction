// Small helpers shared by every screen: templates, storage, sheet, toast, routing.
import D from './data.js'; import PHOTOS from './photos.js'; import { hash, money, need, ROLE } from './core.js';
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const T = Object.fromEntries(D.teams.map(t => [t.code, t]));
export const CODES = D.teams.map(t => t.code);
// Settings (team, theme, name, sound, speed) stay on the device. A game lives only in this tab: it survives a refresh, not leaving.
const GAME = /^(game\.|flow\.|season$|career$|last$)/, box = k => GAME.test(k) ? sessionStorage : localStorage;
export const store = { get(k, d = null) { try { return JSON.parse(box(k).getItem('pu.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { box(k).setItem('pu.' + k, JSON.stringify(v)); } catch { /* private mode or full: the game still runs */ } }, del(k) { try { box(k).removeItem('pu.' + k); } catch { /* private mode */ } } };
export const forgetGame = () => ['game.mini', 'game.mega', 'flow.mini', 'flow.mega', 'season', 'career', 'last'].forEach(k => store.del(k));
try { Object.keys(localStorage).filter(k => k.startsWith('pu.') && GAME.test(k.slice(3))).forEach(k => localStorage.removeItem(k)); } catch { /* saves from older versions */ }
export const views = {}, acts = {};
export const on = o => Object.assign(acts, o);
let tt; export function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }
export function sheet(title, html) { const d = $('#sheet'); d.innerHTML = `<button class="btn sm x" data-do="shut">Close</button><h2 id="sheet-title">${esc(title)}</h2>${html}`; if (!d.open) d.showModal(); d.scrollTop = 0; }
export const shut = () => { if ($('#sheet').open) $('#sheet').close(); };
export const view = () => (location.hash.slice(1).split('/')[0]) || 'home';
export const go = v => { if (view() === v) render(); else location.hash = v; };
// Change only what is different. Elements stay in place, so nothing flashes, pictures do not load again and a tap is never lost.
function patch(a, b) {
  const want = [...b.childNodes];
  want.forEach((n, i) => {
    const o = a.childNodes[i]; if (!o) return a.append(n); if (o.nodeName !== n.nodeName || (o.id || '') !== (n.id || '')) return o.replaceWith(n);
    if (o.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
    for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    if (o.type === 'checkbox') o.checked = n.checked; patch(o, n);
  });
  while (a.childNodes.length > want.length) a.lastChild.remove();
}
export function morph(el, html) { const t = document.createElement('template'); t.innerHTML = html; patch(el, t.content); }
const STEADY = new Set(['lobby', 'trade', 'mega']);          // screens that are drawn again while people use them
let shown = '';
export function render() {
  const v = views[view()] ? view() : 'home', el = document.activeElement?.id, scroll = scrollY;
  if (shown && shown !== v) views[shown].leave?.();
  document.body.dataset.view = v; if (shown === v) $('#main').classList.remove('enter'); if (shown === v && STEADY.has(v)) morph($('#main'), views[v].html()); else $('#main').innerHTML = views[v].html(); views[v].after?.();
  document.querySelectorAll('#nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (shown === v) { if (el) document.getElementById(el)?.focus({ preventScroll: true }); scrollTo(0, scroll); } else scrollTo(0, 0);
  if (shown !== v) { const m = $('#main'); m.classList.remove('enter'); requestAnimationFrame(() => m.classList.add('enter')); }
  shown = v; dispatchEvent(new Event('rendered'));
}
export const paddle = (c, cls = '', tag = 'span', attr = '', sub = '') => `<${tag} class="pad ${cls}" style="--pc:${T[c].color};--pi:${T[c].ink}" ${attr}><b>${c}</b>${sub}</${tag}>`;
export const colors = c => `--t:${T[c].color};--ti:${T[c].ink};--code:'${c}'`;
export const kind = p => p.role === 'BOWL' ? (p.bowl === 'spin' ? 'Spinner' : 'Fast bowler') : ROLE[p.role];
export const tags = p => `<span class="tag">${kind(p)}</span> <span class="tag ${p.os ? 'os' : ''}">${esc(p.country)}</span> ${p.capped ? '' : '<span class="tag">Uncapped</span>'}`;
// Countries with a picture of their own: all their players share it. Others have a photo where one exists, otherwise a cheerful emoji character in the colours of their team. It is not a likeness: the head is picked from his name.
const COUNTRY = { India: 'INDIA', Australia: 'AUSTRALIA', England: 'ENGLAND', 'West Indies': 'WESTINDIES', 'South Africa': 'SOUTHAFRICA', 'New Zealand': 'NEWZEALAND', 'Sri Lanka': 'SRILANKA', Afghanistan: 'AFGHANISTAN', Bangladesh: 'BANGLADESH', Zimbabwe: 'ZIMBABWE' };  // files in emoji/
export const photo = p => !COUNTRY[p.country] && PHOTOS[p.name] && `players/${PHOTOS[p.name].f}`;
export const credits = PHOTOS;
export function face(p, cls = '', code = p.prev) {
  const src = photo(p); if (src) return `<img class="face ${cls}" src="${src}" alt="" width="360" height="440" loading="${cls ? 'eager' : 'lazy'}" decoding="${cls ? 'sync' : 'async'}">`;
  const heads = p.age && p.age < 22 ? [0, 2, 3, 5] : [0, 1, 2, 3, 4, 5], n = heads[Math.floor(hash(p.name, 'head') * heads.length)];   // no beards on teenagers
  return `<img class="face emoji ${cls}" src="emoji/${COUNTRY[p.country] || `${T[code] ? code : 'NONE'}-${n}`}.webp" alt="" width="360" height="440" loading="${cls ? 'eager' : 'lazy'}" decoding="${cls ? 'sync' : 'async'}">`;
}
export const facts = a => `<div class="facts">${a.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
export const bars = (rows, max) => rows.map(([c, v, label, attr = '']) => `<${attr ? 'button' : 'div'} class="bar" ${attr}><b>${c}</b><span><i style="--c:${T[c].color};width:${Math.max(1, v / max * 100)}%"></i></span><span class="num">${label}</span></${attr ? 'button' : 'div'}>`).join('');
export const GROUPS = [['BAT', 'Batters'], ['WK', 'Wicketkeepers'], ['PACE', 'Fast bowlers'], ['SPIN', 'Spinners'], ['AR', 'All-rounders']];
// A squad as one column for each role: only names and prices, so a whole team fits on the screen.
export const squadList = squad => `<div class="squad">${GROUPS.map(([k, label]) => [label, squad.filter(p => need(p) === k).sort((a, b) => b.fee - a.fee)]).filter(g => g[1].length).map(([label, ps]) => `<section><h3 class="role">${label} <small>${ps.length}</small></h3><ul>${ps.map(p => `<li><button class="link" data-do="player" data-id="${p.id}">${esc(p.name)}</button><b class="num">${money(p.fee)}</b></li>`).join('')}</ul></section>`).join('') || '<p class="soft">No players yet.</p>'}</div>`;
