// Bat and bowl by hand on a canvas. Each ball ends in one number for quality (0 to 1), which season.js turns into cricket.
const W = 640, H = 380, LEVEL = { 1: [1500, 330], 2: [1150, 240], 3: [860, 170] };
export class Pitch {
  constructor(canvas) { this.c = canvas; canvas.width = W; canvas.height = H; this.x = canvas.getContext('2d'); this.ball = null; this.fly = null; this.swing = 0; this.mark = null; this.live = true; this.text = ''; const f = t => { if (!this.live || !canvas.isConnected) return; this.draw(t); requestAnimationFrame(f); }; requestAnimationFrame(f); }
  stop() { this.live = false; }
  // position on the strip: k 0 = far end, 1 = near crease; side -1..1
  at(k, side, up = 0) { const z = Math.pow(k, 1.7), y = 96 + z * 218, w = 34 + z * 100; return [W / 2 + side * w * .62, y - up * (18 + z * 60), 4 + z * 9]; }
  deliver(level) {                                           // a computer bowler runs in; resolves with {q}
    const [ms, win] = LEVEL[level], side = [-1, 0, 1][Math.floor(Math.random() * 3)], start = performance.now() + 550; this.fly = null; this.text = '';
    return new Promise(done => { this.ball = { side, start, ms, bounce: .55 + Math.random() * .2 }; this.hit = dir => { if (!this.ball) return; this.swing = performance.now(); const off = Math.abs(performance.now() - (start + ms)), q = Math.max(0, 1 - off / win) * (dir === side ? 1 : .55); this.end(dir, q); done({ q }); }; this.miss = setTimeout(() => { if (this.ball) { this.end(null, 0); done({ q: .3, left: true }); } }, 550 + ms + win); });
  }
  end(dir, q) { clearTimeout(this.miss); this.ball = null; this.hit = null; if (dir != null && q > .12) this.fly = { dir, q, t: performance.now() }; }
  bowlMeter(level) { this.fly = null; this.mark = { t: performance.now(), ms: LEVEL[level][0] * .8 }; }
  release(side, length) {                                    // stop the marker; quality 1 in the middle
    const m = this.mark; if (!m) return null; const q = 1 - Math.abs(this.pos(m)) ; this.mark = null; this.ball = { side, start: performance.now(), ms: 620, bounce: { full: .86, good: .68, short: .45 }[length] }; return new Promise(r => setTimeout(() => { this.ball = null; r(q); }, 640));
  }
  pos(m) { return Math.sin((performance.now() - m.t) / m.ms * Math.PI); }
  draw(now) {
    const x = this.x, css = getComputedStyle(document.documentElement), poly = (p, col) => { x.fillStyle = col; x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0], q[1])); x.fill(); };
    x.fillStyle = '#17513d'; x.fillRect(0, 0, W, 78); for (let i = 0; i < 32; i++) { x.fillStyle = i % 3 ? '#23674f' : css.getPropertyValue('--gold'); x.beginPath(); x.arc(10 + i * 20, 52 + (i * 7) % 13, 5, 0, 7); x.fill(); }
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#3c8a53' : '#347d4a'; x.fillRect(0, 70 + i * 39, W, 40); }
    poly([this.at(0, -1), this.at(0, 1), this.at(1.08, 1.3), this.at(1.08, -1.3)], '#d9bd88');
    const stumps = (k, s) => { const [X, Y] = this.at(k, 0); x.fillStyle = '#f7eed7'; for (const d of [-1, 0, 1]) x.fillRect(X + d * 7 * s - 1.5 * s, Y - 34 * s, 3 * s, 34 * s); }; stumps(.02, .45);
    x.strokeStyle = '#fff'; x.lineWidth = 3; for (const k of [.06, .93]) { const a = this.at(k, -1.2), b = this.at(k, 1.2); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
    if (this.ball) { const b = this.ball, k = (now - b.start) / b.ms; if (k < 0) { x.fillStyle = '#12241d'; x.beginPath(); x.arc(W / 2 + 16, 84 + k * 14, 6, 0, 7); x.fill(); x.fillRect(W / 2 + 11, 90 + k * 14, 10, 20); } else if (k < 1.25) { const up = k < b.bounce ? 1 - k / b.bounce : Math.sin((k - b.bounce) / (1.35 - b.bounce) * Math.PI) * .55, s = b.side * Math.min(1, k * 1.05), g = this.at(k, s), p = this.at(k, s, up); x.fillStyle = '#0003'; x.beginPath(); x.ellipse(g[0], g[1], p[2], p[2] * .4, 0, 0, 7); x.fill(); x.fillStyle = '#c42a2a'; x.beginPath(); x.arc(p[0], p[1], p[2], 0, 7); x.fill(); } }
    if (this.fly) { const f = this.fly, k = (now - f.t) / 700; if (k < 1) { x.fillStyle = '#c42a2a'; x.beginPath(); x.arc(W / 2 + f.dir * k * 330, 300 - k * 250 * (.4 + f.q * .7), 10 * (1 - k * .7), 0, 7); x.fill(); } }
    const sw = Math.min(1, (now - this.swing) / 220); x.save(); x.translate(W / 2 - 44, 292); x.fillStyle = '#12241d'; x.beginPath(); x.arc(0, -66, 13, 0, 7); x.fill(); x.fillRect(-12, -52, 24, 52); x.translate(12, -36); x.rotate(sw < 1 ? -1.9 + sw * 2.2 : -.35); x.fillStyle = '#e4c48f'; x.fillRect(-5, 0, 13, 62); x.restore(); stumps(1, 1);
    if (this.mark) { x.fillStyle = '#12241de0'; x.fillRect(120, 336, 400, 26); x.fillStyle = '#d9a441'; x.fillRect(280, 336, 80, 26); x.fillStyle = '#5cc78f'; x.fillRect(306, 336, 28, 26); x.fillStyle = '#fff'; x.fillRect(318 + this.pos(this.mark) * 196, 330, 5, 38); }
    if (this.text) { x.font = '800 54px Anek, sans-serif'; x.textAlign = 'center'; x.lineWidth = 8; x.strokeStyle = '#0e3b2c'; x.strokeText(this.text, W / 2, 170); x.fillStyle = '#fff'; x.fillText(this.text, W / 2, 170); }
  }
}
