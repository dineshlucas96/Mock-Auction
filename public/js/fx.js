// Moments of motion. Everything here moves only transform and opacity, which the graphics chip does by itself.
const calm = matchMedia('(prefers-reduced-motion:reduce)');
export function confetti(colors, n = 42) {
  if (calm.matches || document.hidden) return; const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true'); const W = innerWidth, H = innerHeight, phone = W < 861, count = phone ? Math.round(n * .7) : n; let html = ''; for (let i = 0; i < count; i++) html += `<i style="background:${colors[i % colors.length]}"></i>`; box.innerHTML = html; document.body.append(box);
  [...box.children].forEach((e, i) => { const side = i % 2 ? 1 : -1, x0 = W / 2 + side * Math.min(W * .46, 420), y0 = H * .62, dx = -side * (60 + Math.random() * W * .42), up = -(H * (.32 + Math.random() * .3)), spin = (Math.random() - .5) * 1400;
    e.animate([{ transform: `translate3d(${x0}px,${y0}px,0) rotate(0)`, opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' }, { transform: `translate3d(${x0 + dx * .7}px,${y0 + up}px,0) rotate(${spin * .5}deg)`, opacity: 1, offset: .38, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: `translate3d(${x0 + dx}px,${H + 40}px,0) rotate(${spin}deg)`, opacity: .9 }], { duration: 1900 + Math.random() * 900, delay: Math.random() * 120, fill: 'both' }); });
  setTimeout(() => box.remove(), 3100);
}
// The colours behind a player come from his photo: three averages from a tiny copy, painted as gradients. No live blur.
const seen = new Map();
export function tint(el, src = el?.dataset.src) {             // without an element: work the colours out early
  if (!src) return; const set = c => c && el?.isConnected && ['a', 'b', 'c'].forEach((k, i) => el.style.setProperty('--' + k, c[i])); if (seen.has(src)) return set(seen.get(src));
  const im = new Image(); im.src = src; im.decode().then(() => { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = 3; c.height = 3; x.drawImage(im, 0, 0, 3, 3); const d = x.getImageData(0, 0, 3, 3).data, at = i => { const v = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], m = Math.max(...v, 1), k = Math.min(1.25, 190 / m); return `rgb(${v.map(n => Math.round(Math.min(255, n * k))).join(' ')})`; }; const r = [at(0), at(2), at(7)]; seen.set(src, r); set(r); }).catch(() => {});
}
export const idle = f => (window.requestIdleCallback || (g => setTimeout(() => g({ timeRemaining: () => 8 }), 30)))(f, { timeout: 600 });
