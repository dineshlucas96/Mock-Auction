// Usage: node tools/fetch-photos.mjs <raw folder>, then python tools/crop_photos.py <raw folder>
// Finds freely licensed player photos through the Wikipedia and Commons APIs and saves small copies with their credits.
// A photo is used only when the article is about a cricketer of the right country and, where the age is known, the right birth year.
import fs from 'node:fs'; import os from 'node:os'; import D from '../public/js/data.js';
const RAW = (process.argv[2] || os.tmpdir() + '/player-photos') + '/'; fs.mkdirSync(RAW, { recursive: true });
const UA = { 'User-Agent': 'mock-auction-photo-script/1.0 (non-commercial fan project)' }, wait = ms => new Promise(r => setTimeout(r, ms));
async function api(host, q) { for (let i = 0; i < 4; i++) { const r = await fetch(`https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: 2, action: 'query', maxlag: 5, ...q })}`, { headers: UA }); if (r.ok) { const j = await r.json(); if (!j.error) return j.query || {}; } await wait(1500 * (i + 1)); } throw new Error('API not answering'); }
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const people = new Map(); for (const p of [...D.list, ...D.teams.flatMap(t => t.squad)]) if (!people.has(p.name)) people.set(p.name, p);
const NAT = { India: /indian/i, 'West Indies': /west indi|barbad|jamaic|trinidad|guyan|antigua|saint|grenad|dominic|windward|leeward/i, 'Sri Lanka': /sri lankan/i, 'New Zealand': /new zealand/i, England: /english|british|england/i, 'South Africa': /south african/i, Afghanistan: /afghan/i, Australia: /australian/i, USA: /american/i, Zimbabwe: /zimbabwe/i, Bangladesh: /bangladesh/i, Ireland: /irish/i };
const items = new Map(), found = new Map(), why = {};
async function look(titleOf, names) {
  for (const part of chunk(names, 50)) {
    const q = await api('en.wikipedia.org', { titles: part.map(titleOf).join('|'), redirects: 1, prop: 'pageimages|description|extracts|pageprops', ppprop: 'wikibase_item', piprop: 'name', pilicense: 'free', pilimit: 50, exintro: 1, explaintext: 1, exsentences: 1, exlimit: 20 });
    const to = {}; [...(q.normalized || []), ...(q.redirects || [])].forEach(r => { to[r.from] = r.to; }); const pages = Object.fromEntries((q.pages || []).map(p => [p.title, p]));
    for (const n of part) { let t = titleOf(n); for (let i = 0; i < 4 && to[t]; i++) t = to[t]; const g = pages[t], p = people.get(n), text = `${g?.description || ''} ${g?.extract || ''}`; if (!g || g.missing) { why[n] = 'no article'; continue; }
      const born = /\b(19[89]\d|20[01]\d)\b/.exec(text)?.[1]; if (!/cricket/i.test(text)) why[n] = 'not a cricketer'; else if (!NAT[p.country]?.test(text)) why[n] = 'country differs: ' + text.slice(0, 60); else if (p.age && born && Math.abs(2026 - p.age - born) > 1) why[n] = 'birth year differs'; else if (!g.pageimage) { why[n] = 'no free photo'; if (g.pageprops?.wikibase_item) items.set(g.pageprops.wikibase_item, n); } else { found.set(n, g.pageimage); delete why[n]; } }
    await wait(150);
  }
}
const names = [...people.keys()]; await look(n => n, names); await look(n => `${n} (cricketer)`, names.filter(n => !found.has(n) && why[n] !== 'no free photo'));
// Second source: the picture on the same person's Wikidata entry.
await Promise.all(chunk([...items.keys()], 50).map(async part => { const r = await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: 'json', action: 'wbgetentities', ids: part.join('|'), props: 'claims' })}`, { headers: UA }); if (!r.ok) return; const j = await r.json(); for (const [id, e] of Object.entries(j.entities || {})) { const f = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value; if (f) { const n = items.get(id); found.set(n, f.replace(/ /g, '_')); delete why[n]; } } }));
console.log('people', names.length, 'photos', found.size, Object.values(why).reduce((o, w) => { const k = w.split(':')[0]; o[k] = (o[k] || 0) + 1; return o; }, {}));
const info = {}; for (const part of chunk([...new Set(found.values())], 50)) { const q = await api('commons.wikimedia.org', { titles: part.map(f => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: 500, iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl' }); const back = {}; (q.normalized || []).forEach(r => { back[r.to] = r.from; }); (q.pages || []).forEach(p => { if (p.imageinfo) info[(back[p.title] || p.title).slice(5).replace(/_/g, ' ')] = p.imageinfo[0]; }); await wait(150); }
const strip = h => String(h || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90), out = {}, jobs = [...found];
const SKIP = new Set(['Dinesh Bana', 'Vicky Ostwal', 'Phil Salt', 'Anmolpreet Singh', 'Daniel Sams']);   // a flag, two people in the frame, or too far away
async function worker() { for (let j; (j = jobs.pop());) { const [n, f] = j; if (SKIP.has(n)) continue; const i = info[f.replace(/_/g, ' ')], lic = i?.extmetadata?.LicenseShortName?.value; if (!i || !/^(cc|public domain|pd|godl|attribution|ogl)/i.test(lic || '')) { why[n] = 'licence: ' + lic; continue; }
  const file = n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-') + (/png/i.test(i.mime || i.thumburl) ? '.png' : '.jpg'), web = file.replace(/\w+$/, 'webp'); if (!fs.existsSync(RAW + file)) { let r; for (let k = 0; k < 5; k++) { r = await fetch(i.thumburl || i.url, { headers: UA }); if (r.ok) break; await wait(2000 * (k + 1)); } if (!r.ok) { why[n] = 'download ' + r.status; continue; } fs.writeFileSync(RAW + file, Buffer.from(await r.arrayBuffer())); await wait(120); }
  out[n] = { f: web, by: strip(i.extmetadata.Artist?.value) || 'Unknown', lic, url: i.descriptionurl }; } }
await Promise.all([worker(), worker(), worker()]);
fs.writeFileSync('public/js/photos.js', '// Generated by tools/fetch-photos.mjs. Freely licensed photos from Wikimedia Commons, with their credits.\nexport default ' + JSON.stringify(out).replace(/\},"/g, '},\n"') + ';\n');
console.log('saved', Object.keys(out).length, [...new Set(Object.values(out).map(o => o.lic))].join(', ')); console.log(Object.entries(why).filter(w => /differs|licence|download/.test(w[1])).slice(0, 30));
