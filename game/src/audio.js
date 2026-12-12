// audio.js — every sound is synthesised with WebAudio; no audio files.
// The context is created lazily on the first user gesture (browser policy),
// so screenshot scenes stay silent and error-free.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol = 0.15, freq = 800, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  step() { noise(0.05, 0.05, 300 + Math.random() * 200); },
  bump() { tone(90, 0.09, 'triangle', 0.12, 60); },
  fragment(n) { tone(660 + n * 90, 0.35, 'sine', 0.22); tone(990 + n * 90, 0.45, 'sine', 0.14, null, 0.07); },
  key() { tone(523, 0.18, 'triangle', 0.22); tone(784, 0.3, 'triangle', 0.22, null, 0.12); tone(1046, 0.5, 'sine', 0.18, null, 0.24); },
  ember() { noise(0.25, 0.12, 1400); tone(440, 0.3, 'sine', 0.1, 660); },
  hurt() { tone(220, 0.3, 'sawtooth', 0.18, 90); noise(0.2, 0.14, 500); },
  wraithNear() { tone(1180, 0.5, 'sine', 0.05, 940); },
  gateLocked() { tone(160, 0.15, 'square', 0.1); tone(140, 0.2, 'square', 0.1, null, 0.14); },
  gateOpen() { tone(392, 0.4, 'triangle', 0.2); tone(587, 0.5, 'triangle', 0.2, null, 0.15); tone(880, 0.8, 'sine', 0.2, null, 0.3); },
  descend() { tone(660, 0.7, 'sine', 0.18, 220); noise(0.6, 0.08, 400); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.6, 'triangle', 0.2, null, i * 0.14)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 'triangle', 0.18, null, i * 0.18)); },
  click() { tone(740, 0.07, 'triangle', 0.12); },
};
