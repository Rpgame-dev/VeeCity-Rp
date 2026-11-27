// أصوات بسيطة متولدة بالكود (من غير ملفات صوت)
let ctx = null;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
let enabled = true;
export function setSound(on) { enabled = on; }

export function shot(volume = 0.35, heavy = false) {
  const c = ac(); if (!c || !enabled) return;
  const len = heavy ? 0.12 : 0.18;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = heavy ? 2400 : 1600;
  const g = c.createGain(); g.gain.value = volume;
  src.connect(f); f.connect(g); g.connect(c.destination); src.start();
}

function tone(freq, dur, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
  const c = ac(); if (!c || !enabled) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  const g = c.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
export function cash() { tone(880, 0.12, 'triangle', 0.15); tone(1320, 0.2, 'triangle', 0.12, 0, 0.08); }
export function click() { tone(600, 0.05, 'square', 0.04); }
export function error() { tone(220, 0.2, 'sawtooth', 0.08); }
export function siren() { for (let i = 0; i < 3; i++) { tone(700, 0.35, 'sawtooth', 0.07, 400, i * 0.7); tone(1100, 0.35, 'sawtooth', 0.07, -400, i * 0.7 + 0.35); } }
export function levelUp() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, 0, i * 0.1)); }
export function hurt() { tone(160, 0.18, 'square', 0.1, -60); }
export function unlock() { tone(500, 0.08, 'square', 0.08); tone(900, 0.15, 'square', 0.08, 0, 0.1); }
export function eat() { for (let i = 0; i < 3; i++) tone(300 + Math.random() * 200, 0.06, 'triangle', 0.08, 0, i * 0.15); }
