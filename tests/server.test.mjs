import test from 'node:test'; import assert from 'node:assert/strict'; import os from 'node:os'; import path from 'node:path';
process.env.ROOM_SPEED = '20000'; process.env.STATS_FILE = path.join(os.tmpdir(), `paddle-stats-${process.pid}.json`);
const { server } = await import('../server.mjs'); const { Game } = await import('../public/js/engine.js');
await new Promise(r => server.listen(0, r)); const at = `http://localhost:${server.address().port}`;
const post = async b => { const r = await fetch(at + '/api', { method: 'POST', body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
async function listen(c, on) { const ac = new AbortController(), r = await fetch(`${at}/api/stream?code=${c.code}&seat=${c.seat}&key=${c.key}`, { signal: ac.signal }); (async () => { let buf = ''; const dec = new TextDecoder(); try { for await (const x of r.body) { buf += dec.decode(x, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 2); const e = /event: (\w+)\ndata: (.*)/s.exec(m); if (e) on(e[1], JSON.parse(e[2])); } } } catch { /* closed */ } })(); return () => ac.abort(); }
const phone = async c => { const p = { c }; p.done = new Promise(ok => { p.ok = ok; }); p.stop = await listen(c, (t, d) => { if (t === 'lobby') p.lobby = d; if (t === 'game') p.g = new Game(d.cfg, d.log); if (t === 'a') { p.g.apply(d.a); assert.equal(p.g.log.length, d.n); if (p.g.phase === 'done') p.ok(); } }); return p; };
const until = async f => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(f()); };
test('two phones play a mini room to the end and agree', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: '<b>Ann' }), b = await post({ do: 'join', code: a.code.toLowerCase(), name: 'Bo' }), A = await phone(a), B = await phone(b);
  await until(() => A.lobby?.seats.length === 2); await assert.rejects(post({ do: 'start', ...b }), /host/); await assert.rejects(post({ do: 'start', ...b, key: 'no' }), /seat/);
  await post({ do: 'start', ...a }); await Promise.all([A.done, B.done]); assert.deepEqual(A.g.teams, B.g.teams); await assert.rejects(post({ do: 'join', code: a.code, name: 'Late' }), /started/); A.stop(); B.stop();
});
test('online mega: matchmaking, keep step, replay on reconnect', { timeout: 20000 }, async () => {
  const a = await post({ do: 'quick', mode: 'mega', name: 'Ann' }), A = await phone(a); await until(() => A.g); await until(() => A.g.log.length > 40); const B = await phone(a); await until(() => B.g); await Promise.all([A.done, B.done]); assert.deepEqual(A.g.teams, B.g.teams); A.stop(); B.stop();
});
test('a player leaving in the middle does not stop the game', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: 'Ann' }), b = await post({ do: 'join', code: a.code, name: 'Bo' }), A = await phone(a), B = await phone(b);
  await post({ do: 'start', ...a }); await until(() => A.g?.log.length > 5); await post({ do: 'leave', ...b }); await A.done; await assert.rejects(post({ ...b, do: 'play', a: { t: 'pass' } })); assert.ok(Object.values(A.g.teams).every(t => t.purse >= 0)); A.stop(); B.stop();
});
test('the host starts online and friends games, and the role passes on', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: 'Ann' }), b = await post({ do: 'join', code: a.code, name: 'Bo' }), B = await phone(b); await until(() => B.lobby?.seats.find(s => s.host)?.name === 'Ann');
  await assert.rejects(post({ do: 'start', ...b }), /host/); await post({ do: 'leave', ...a }); await until(() => B.lobby.seats[0].host && B.lobby.seats.length === 1); await post({ do: 'start', ...b }); await B.done; B.stop();
  const m = await post({ do: 'create', mode: 'mega', name: 'Cy' }), M = await phone(m); await until(() => M.lobby?.seats[0].host); await post({ do: 'start', ...m }); await M.done; M.stop();
});
test('stars from every person in a room come up in the accelerated round', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: 'Ann' }), b = await post({ do: 'join', code: a.code, name: 'Bo' }), mine = ['L200', 'L210', 'L290'], theirs = ['L220', 'L230', 'L280'];
  await post({ do: 'stars', ...a, ids: mine }); await post({ do: 'stars', ...b, ids: theirs }); const A = await phone(a), B = await phone(b); await until(() => A.lobby?.stars.length === 3); await post({ do: 'start', ...a }); await Promise.all([A.done, B.done]);
  const main = new Game(A.g.cfg).queue, fast = A.g.log.find(x => x.t === 'round' && x.name === 'fast').ids; assert.ok([...mine, ...theirs].every(i => main.includes(i) || fast.includes(i))); assert.deepEqual(A.g.teams, B.g.teams); A.stop(); B.stop();
});
test('a lost connection keeps the seat, the team and the host waits for nobody', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: 'Ann' }), b = await post({ do: 'join', code: a.code, name: 'Bo' }), A = await phone(a), B = await phone(b); await until(() => A.lobby?.seats.length === 2 && B.lobby); const team = B.lobby.seats[1].team; await post({ do: 'stars', ...b, ids: ['L200'] });
  B.stop(); await until(() => A.lobby.seats[1] && !A.lobby.seats[1].on); assert.equal((await post({ do: 'here', ...b })).on, false); const B2 = await phone(b); await until(() => B2.lobby); assert.equal(B2.lobby.seats[1].team, team); assert.deepEqual(B2.lobby.stars, ['L200']);
  await post({ do: 'start', ...a }); await until(() => B2.g?.log.length > 3); B2.stop(); await until(() => A.g.log.length > 60); const B3 = await phone(b); await until(() => B3.g); assert.equal(B3.lobby.seats[1].team, team); assert.ok(B3.lobby.seats[1].on);
  await Promise.all([A.done, B3.done]); assert.deepEqual(A.g.teams, B3.g.teams); assert.ok((await post({ do: 'here', ...b })).on); A.stop(); B3.stop();
});
test('fast mode, then trades, then the star window, then the bidding', { timeout: 20000 }, async () => {
  const { Room } = await import('../server.mjs'), r = new Room('mini', false, true), a = r.join('Ann'), b = r.join('Bo'); r.timed = () => r.seats.forEach(s => { s.done = false; }); const no = f => assert.throws(f);
  no(() => r.act(a, { do: 'trade', deal: {} })); no(() => r.act(b, { do: 'start' })); r.act(a, { do: 'start', from: 'lobby' }); assert.equal(r.step, 'trade'); r.act(a, { do: 'start', from: 'lobby' }); assert.equal(r.step, 'trade');   // a double click skips nothing
  const w = r.world, give = w.teams[a.team].squad.find(p => p.name !== w.teams[a.team].captain && !p.os); r.act(b, { do: 'ready' }); let sent; for (const p of w.teams[b.team].squad) try { sent = r.act(a, { do: 'trade', deal: { b: b.team, give: [give.id], get: [p.id], cash: 0 } }); break; } catch { /* not for trade */ }
  assert.equal(sent.ans, 'sent'); r.act(a, { do: 'ready' }); assert.equal(r.step, 'trade');   // a new offer waits for its answer
  r.act(b, { do: 'answer', id: r.offers[0].id, yes: true }); assert.equal(r.deals.length, 1); r.act(b, { do: 'ready' }); assert.equal(r.step, 'stars'); no(() => r.act(a, { do: 'trade', deal: {} }));
  assert.equal(r.game.cfg.fast, true); assert.equal(r.drv.speed, 40000); const star = r.game.rest[5]; r.act(b, { do: 'stars', ids: [star] }); assert.ok(r.drv.stars.has(star));
  r.act(a, { do: 'ready' }); assert.equal(r.step, 'stars'); r.leave(b); assert.equal(r.step, 'live'); no(() => r.act(a, { do: 'start' })); r.close();
  const m = new Room('mega', false), c = m.join('Cy'); m.timed = () => {}; m.act(c, { do: 'start' }); m.act(c, { do: 'ready' }); assert.equal(m.step, 'keep'); m.act(c, { do: 'keep', ids: [] }); assert.equal(m.step, 'stars'); assert.equal(m.game.cfg.fast, false); m.close();
});
test('after a lost connection only the missed actions are sent', { timeout: 20000 }, async () => {
  const a = await post({ do: 'create', mode: 'mini', name: 'Ann' }), A = await phone(a); await until(() => A.lobby); await post({ do: 'start', ...a }); await A.done; const all = A.g.log, got = [], ask = async have => { got.length = 0; const stop = await listen({ ...a, key: `${a.key}&have=${have}` }, (t, d) => got.push([t, d])); await until(() => got.some(x => ['game', 'more'].includes(x[0]))); stop(); return got.find(x => ['game', 'more'].includes(x[0])); };
  const [t, d] = await ask(all.length - 3); assert.equal(t, 'more'); assert.deepEqual(d, { n: all.length - 3, log: all.slice(-3) }); assert.equal((await ask(all.length + 5))[0], 'game'); assert.equal((await ask('x'))[0], 'game'); A.stop();
});
test('unchanged files are not sent twice', async () => {
  const r = await fetch(at + '/js/core.js'), again = await fetch(at + '/js/core.js', { headers: { 'if-none-match': r.headers.get('etag') } }); assert.equal(again.status, 304); assert.equal((await again.text()).length, 0); assert.match((await fetch(at + '/players/akash-deep.webp')).headers.get('cache-control'), /max-age=86400/); assert.equal((await fetch(at + '/js')).status, 404);
});
// Small batches: hundreds of connections at one instant make the test client itself time out. Up to 500 requests, because the count resets every 10 seconds.
test('visitors behind a proxy each have their own request limit', async () => {
  const hit = ip => fetch(at + '/api', { method: 'POST', body: '{"do":"x"}', headers: { 'x-forwarded-for': '9.9.9.9, ' + ip } }).then(r => r.status); let limited = false; for (let i = 0; i < 25 && !limited; i++) limited = (await Promise.all(Array.from({ length: 20 }, () => hit('1.2.3.4')))).includes(429); assert.ok(limited); assert.equal(await hit('5.6.7.8'), 400);
});
test('files outside public stay private, stats count', async () => {
  assert.equal((await fetch(at + '/..%2fserver.mjs')).status, 404); assert.equal((await fetch(at + '/..%5cserver.mjs')).status, 404);
  await post({ do: 'stat', team: 'MI', buys: ['L1', 'L1', 'zz'] }); const s = await (await fetch(at + '/api/stats')).json(); assert.equal(s.games, 1); assert.equal(s.buys[0][1], 1);
});
test.after(() => { server.closeAllConnections(); server.close(); setTimeout(() => process.exit(), 1500).unref(); });
