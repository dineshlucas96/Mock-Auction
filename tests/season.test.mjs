import test from 'node:test'; import assert from 'node:assert/strict';
import D from '../public/js/data.js'; import * as C from '../public/js/core.js'; import * as S from '../public/js/season.js'; import { Game } from '../public/js/engine.js'; import { Driver } from '../public/js/driver.js';
const g = new Game(C.miniConfig(C.firstWorld(D), 21)), d = new Driver(g, { seed: 'x' }); d.rush(() => false); d.stop();
test('fixtures give every team 14 matches, one a round', () => { const f = S.fixtures(D.teams.map(t => t.code), 1); assert.equal(f.length, 14); f.forEach(r => assert.equal(new Set(r.flat()).size, 10)); });
test('seasons run to a champion with believable cricket', () => {
  for (let k = 0; k < 3; k++) {
    const s = S.newSeason(g.teams, 'RCB', 2027, k); for (const c of Object.keys(s.squads)) assert.equal(S.sheetProblem(s, c, S.bestSheet(s, c)), null, c);
    let guard = 30; while (s.stage !== 'done' && guard--) { const p = S.myMatch(s); let m = null; if (p) { m = S.playOut(S.openMatch(s, ...p)); for (const i of m.inn) { assert.equal(i.runs, C.sum(Object.values(i.bs), b => b.r) + i.ex); assert.ok(Object.values(i.ws).every(w => w.b <= 24)); assert.ok(i.wk <= i.maxWk && i.balls <= i.max); } } S.closeRound(s, m); }
    assert.ok(s.champion); assert.equal(s.results.length, 74); const all = s.results.flatMap(r => r.sc); assert.equal(C.sum(Object.values(s.table), t => t.w), 70);
    const o = S.leaders(s, 'r')[0], p = S.leaders(s, 'w')[0], avg = C.sum(s.results, r => r.sc[0][1]) / 74; console.log('avg first innings', avg.toFixed(0), 'wickets', (C.sum(all, x => x[2]) / all.length).toFixed(1), 'orange', o.p.name, o.r, 'purple', p.p.name, p.w, 'low/high', Math.min(...s.results.map(r => r.sc[0][1])), Math.max(...s.results.map(r => r.sc[0][1])), 'super overs', s.results.filter(r => /super/.test(r.note)).length);
    assert.ok(avg > 145 && avg < 205); JSON.parse(JSON.stringify(s));
  }
});
test('a tied match goes to a super over and ends', () => { const s = S.newSeason(g.teams, 'MI', 2027, 5), m = S.openMatch(s, 'MI', 'DC'); S.startInnings(m, 'MI'); while (!S.cur(m).over) S.ball(m); const first = S.cur(m).runs; S.nextInnings(m); const i = S.cur(m); i.runs = first; i.balls = 119; i.over = false; i.live = true; i.bowler = S.bowlers(m)[0].id; i.overs.push({ r: 0, w: 0 }); i.target = first + 1; let n = 0; m.sides.DC.bat.forEach(p => { p.sk = { ...p.sk }; }); while (!m.done && n++ < 200) { if (S.cur(m).over) S.nextInnings(m); S.ball(m); } assert.ok(m.done && m.win); });
