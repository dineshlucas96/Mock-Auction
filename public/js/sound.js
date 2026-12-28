// The sounds: recorded wood, punch and bell hits (Kenney, CC0) and a real crowd (PDSounds, public domain) played in a small synthesised hall. Match sounds are synthesised.
import { store } from './ui.js'; import { idle } from './fx.js';
let live = null, crowd = null;
const clips = {}, FILES = ['knock-2', 'hammer-1', 'hammer-2', 'ahh', 'cheer'];
export const ready = Promise.all(FILES.map(async f => { try { const r = await fetch(`sfx/${f}.wav`); clips[f] = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await r.arrayBuffer()); } catch { /* that sound stays silent */ } }));
// play a recording: v level, rate speed and pitch, send how much hall, low cuts the top off for a darker hit
function clip(r, t, f, { v = 1, rate = 1, send = .2, pan = 0, low = 0 } = {}) {
  if (!clips[f]) return; const { ac } = r, n = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner(), s = ac.createGain(); n.buffer = clips[f]; n.playbackRate.value = rate; g.gain.value = v * .31; p.pan.value = pan; s.gain.value = send;
  if (low) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = low; n.connect(q).connect(g); } else n.connect(g); g.connect(p); p.connect(r.out); p.connect(s).connect(r.hall); n.start(t);
  if (n.buffer.duration > 2) { if (crowd) { const old = crowd; old.g.gain.setTargetAtTime(0, t, .06); old.n.stop(t + .4); } crowd = { n, g }; n.onended = () => { if (crowd?.n === n) crowd = null; }; }
}
function rig(ac) {                                            // master: gentle limiter, plus a short warm hall
  const lim = ac.createDynamicsCompressor(), out = ac.createGain(); out.gain.value = 3.2; lim.threshold.value = -12; lim.ratio.value = 8; const { attack, release } = lim; attack.value = .002; release.value = .16; out.connect(lim); const vol = ac.createGain(); vol.gain.value = .72; const soft = ac.createWaveShaper(); soft.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1; return .92 * Math.tanh(1.15 * x); }); soft.oversample = '2x';   // rounds off peaks, never clips
  lim.connect(vol).connect(soft).connect(ac.destination);
  const len = Math.floor(ac.sampleRate * 1.25), ir = ac.createBuffer(2, len, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { const k = i / len; low += ((Math.random() * 2 - 1) - low) * (.5 - .42 * k); d[i] = low * Math.pow(1 - k, 3.2); } }
  const hall = ac.createConvolver(); hall.buffer = ir; const wet = ac.createGain(); wet.gain.value = .5; hall.connect(wet).connect(out); return { ac, out, hall };
}
function voice(r, node, t, peak, attack, decay, send = .3, pan = 0) { const { ac } = r, g = ac.createGain(), p = ac.createStereoPanner(), s = ac.createGain(); p.pan.value = pan; s.gain.value = send; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0004, t + attack + decay); node.connect(g).connect(p); p.connect(r.out); p.connect(s).connect(r.hall); return t + attack + decay; }
function osc(r, t, f, peak, decay, o = {}) { const n = r.ac.createOscillator(); n.type = o.type || 'sine'; n.frequency.setValueAtTime(f * (o.bend || 1), t); if (o.bend) n.frequency.exponentialRampToValueAtTime(f, t + .03); const end = voice(r, n, t, peak, o.attack || .002, decay, o.send, o.pan); n.start(t); n.stop(end + .02); }
function noise(r, t, peak, decay, o = {}) { const { ac } = r, len = Math.floor(ac.sampleRate * (decay + (o.attack || 0) + .05)), b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; const n = ac.createBufferSource(), f = ac.createBiquadFilter(); n.buffer = b; f.type = o.type || 'bandpass'; f.Q.value = o.q || .8; f.frequency.setValueAtTime(o.from || 2000, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + (o.attack || 0) + decay); n.connect(f); voice(r, f, t, peak, o.attack || .001, decay, o.send, o.pan); n.start(t); }
// one knock of the hammer on its block: bright, hard wood
const knock = (r, t, v) => { clip(r, t, 'hammer-1', { v: 1.9 * v, rate: 1.45, send: .35 }); clip(r, t, 'hammer-2', { v: 1.5 * v, rate: 1.9, send: .3 }); };
const hammer = (r, t) => { knock(r, t, 1); knock(r, t + .21, 1.05); };
// the plain blip the game started with, straight to the speaker without any room
const blip = (r, t, f, len) => { const { ac } = r, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + len); g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); };
const PLAY = {
  bid: (r, t) => blip(r, t, 520, .12),
  mine: (r, t) => { blip(r, t, 620, .1); blip(r, t + .08, 880, .14); },
  enter: (r, t) => { osc(r, t, 505, .1, .3, { attack: .16, send: .4 }); osc(r, t, 86, .2, .28, { attack: .18, send: .2 }); noise(r, t, .06, .25, { attack: .17, from: 600, to: 1500, q: 1.1, send: .4 }); },   // a new player: a short swell
  call: (r, t) => { clip(r, t, 'knock-2', { v: 1.1, rate: 1.6, send: .3 }); clip(r, t, 'hammer-2', { v: .5, rate: 2.1, send: .3 }); },                  // going once, going twice: one tap
  gavel: (r, t) => knock(r, t, .9),
  // every sale: the hammer, then the hall claps and cheers. Louder when he is yours
  sold: (r, t, n) => { const v = n ? 1.35 : 1; hammer(r, t); clip(r, t + .32, 'cheer', { v: 1.15 * v, send: .12 }); clip(r, t + .36, 'ahh', { v: .62 * v, rate: 1.12, send: .3, pan: -.25 }); clip(r, t + .5, 'ahh', { v: .45 * v, rate: 1.27, send: .35, pan: .3 }); },
  unsold: (r, t) => { clip(r, t, 'knock-2', { v: 1.5, rate: .62, low: 420, send: .2 }); osc(r, t, 74, .34, .3, { bend: 1.5, send: .15 }); osc(r, t + .2, 58, .3, .42, { bend: 1.3, send: .15 }); clip(r, t + .2, 'knock-2', { v: 1.1, rate: .5, low: 320, send: .2 }); },   // dull and low, no crowd
  bat: (r, t) => { noise(r, t, .4, .02, { from: 2400 }); osc(r, t, 520, .3, .07, { bend: 1.3 }); osc(r, t, 1240, .14, .05); },
  cheer: (r, t) => { PLAY.bat(r, t); clip(r, t + .12, 'cheer', { v: .9, send: .1 }); },
  out: (r, t) => { noise(r, t, .3, .05, { from: 1500 }); [310, 247, 185].forEach((f, i) => osc(r, t + i * .05, f, .22, .16, { bend: 1.1 })); osc(r, t + .2, 98, .16, .6, { send: .5 }); }
};
export const SOUNDS = Object.keys(PLAY), render = (ac, k, n = 0) => PLAY[k](rig(ac), .02, n);     // render: used to check levels
const open = () => live ||= rig(new AudioContext({ latencyHint: 'interactive' }));
addEventListener('pointerdown', () => { if (store.get('sound', true)) idle(() => { try { open(); } catch { /* no audio here */ } }); }, { once: true, passive: true });   // so the first bid does not wait for it
export function sound(k, n = 0) {
  if (!store.get('sound', true)) return;
  try { open(); if (live.ac.state === 'suspended') live.ac.resume(); PLAY[k]?.(live, live.ac.currentTime + .005, n); } catch { /* no audio here */ }
}
