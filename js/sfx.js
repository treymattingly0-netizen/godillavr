// Sound: the shared AudioContext (voice chat uses it too) and the little game sounds.
let ctx = null;
let noise = null;

export const getAudio = () => ctx;

// Browsers only allow sound after a click or key press, so call this from one. It also wakes
// sound up again: browsers pause it when the headset sleeps or the page is in the background.
export function unlockAudio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  resumeAudio();
}

export function resumeAudio() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function keyClick() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1400;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.06);
}

// A hand hitting something. strength 0-1.
export function thump(strength) {
  if (!ctx) return;
  if (!noise) { // made once: this plays on every step
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  }
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + 900 * strength;
  const g = ctx.createGain(); g.gain.value = 0.15 + 0.6 * strength;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

// ---------- Orb sounds ----------
// Everything is placed in 3D (voice.js keeps the listener on your head), with a bit of echo,
// and a limiter so several at once don't crackle.
let bus = null;
let hiss = null;
function orbBus() {
  if (bus) return bus;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14; limiter.ratio.value = 10; limiter.attack.value = 0.003;
  limiter.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 1.8), room = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const echo = ctx.createConvolver(); echo.buffer = room;
  const wet = ctx.createGain(); wet.gain.value = 0.28;
  bus = ctx.createGain();
  bus.connect(limiter); bus.connect(echo).connect(wet).connect(limiter);
  hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return bus;
}

function placed(pos) {
  const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 2.5, rolloffFactor: 1, positionX: pos.x, positionY: pos.y, positionZ: pos.z });
  p.connect(orbBus());
  return p;
}

// Building blocks. Pitch slides from f0 to f1; volume swells for `attack` seconds, then dies away.
function swell(g, t, vol, attack, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function tone(out, type, f0, f1, dur, vol, attack = 0.005, delay = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  swell(g, t, vol, attack, dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function air(out, filter, f0, f1, dur, vol, attack = 0.005, q = 1, delay = 0) {
  const t = ctx.currentTime + delay, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = hiss; n.loop = true;
  f.type = filter; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  swell(g, t, vol, attack, dur);
  n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + dur + 0.05);
}

// kind: 0 blue, 1 red, 2 purple. what: 'ready' | 'fire' | 'hit'
const SOUNDS = {
  ready: [
    (o) => { tone(o, 'sine', 660, 990, 0.35, 0.16); tone(o, 'sine', 1320, 1980, 0.5, 0.07, 0.01, 0.06); },
    (o) => { tone(o, 'triangle', 440, 330, 0.3, 0.2); air(o, 'highpass', 3000, 6000, 0.2, 0.08); },
    (o) => { [110, 165, 220, 331].forEach((f, i) => tone(o, 'sawtooth', f, f * 1.01, 1.1, 0.07, 0.05, i * 0.05)); tone(o, 'sine', 880, 1760, 0.7, 0.1, 0.02, 0.15); },
  ],
  fire: [
    // Blue: air being sucked in
    (o) => { air(o, 'bandpass', 300, 2600, 0.45, 0.7, 0.35, 2); tone(o, 'sine', 520, 70, 0.8, 0.5, 0.02, 0.1); tone(o, 'triangle', 1040, 140, 0.6, 0.12, 0.02, 0.1); },
    // Red: a sharp crack and a rush
    (o) => { air(o, 'highpass', 5000, 900, 0.12, 0.8); tone(o, 'square', 320, 45, 0.3, 0.35); tone(o, 'sine', 140, 38, 0.5, 0.8); air(o, 'bandpass', 2400, 300, 0.7, 0.5, 0.01, 0.8); },
    // Purple: everything goes quiet for a blink, then the world tears open
    (o) => {
      air(o, 'bandpass', 200, 5000, 0.22, 0.5, 0.2, 3);
      tone(o, 'sine', 95, 24, 2.2, 1, 0.01, 0.2); tone(o, 'sawtooth', 180, 30, 1.2, 0.35, 0.01, 0.2);
      air(o, 'lowpass', 7000, 120, 2, 0.9, 0.01, 0.7, 0.2);
      for (let i = 0; i < 9; i++) air(o, 'highpass', 4000, 2500, 0.05, 0.3, 0.003, 1, 0.25 + Math.random() * 1.1);
    },
  ],
  hit: [
    // Blue collapsing
    (o) => { air(o, 'bandpass', 3000, 160, 0.6, 0.7, 0.03, 1.5); tone(o, 'sine', 60, 420, 0.3, 0.4, 0.2); tone(o, 'sine', 160, 32, 0.7, 0.7, 0.01, 0.28); },
    // Red exploding
    (o) => { air(o, 'lowpass', 9000, 90, 1.4, 1); tone(o, 'sine', 125, 26, 1.1, 1); tone(o, 'square', 90, 30, 0.35, 0.4); for (let i = 0; i < 5; i++) air(o, 'bandpass', 1800, 700, 0.07, 0.3, 0.003, 2, 0.12 + Math.random() * 0.6); },
    (o) => { tone(o, 'sine', 110, 22, 1.4, 1); air(o, 'lowpass', 5000, 100, 1.2, 0.9); tone(o, 'sawtooth', 240, 40, 0.5, 0.3); },
  ],
};
export function orbSound(what, kind, pos) {
  if (ctx) SOUNDS[what][kind](placed(pos));
}

// The steady sound of an orb. level(0-1, position) every frame; 0 stops it.
export class OrbHum {
  constructor(kind) { this.kind = kind; this.n = null; }

  level(v, pos) {
    if (!ctx || (v <= 0 && !this.n)) return;
    const t = ctx.currentTime;
    if (v <= 0) {
      const { gain, all } = this.n;
      gain.gain.setTargetAtTime(0, t, 0.05);
      for (const s of all) s.stop(t + 0.4);
      this.n = null;
      return;
    }
    if (!this.n) this._start(pos);
    const n = this.n, k = this.kind;
    n.gain.gain.setTargetAtTime([0.2, 0.17, 0.42][k] * v, t, 0.06);
    n.filter.frequency.setTargetAtTime([500, 700, 260][k] * (1 + 2.5 * v), t, 0.1);
    n.tones.forEach((o, i) => o.frequency.setTargetAtTime(n.hz[i] * (0.75 + 0.35 * v), t, 0.1));
    n.out.positionX.setTargetAtTime(pos.x, t, 0.02); n.out.positionY.setTargetAtTime(pos.y, t, 0.02); n.out.positionZ.setTargetAtTime(pos.z, t, 0.02);
  }

  _start(pos) {
    const k = this.kind, out = placed(pos), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    gain.gain.value = 0; filter.type = 'lowpass'; filter.Q.value = 4;
    filter.connect(gain).connect(out);
    const hz = [[174, 261.6, 349], [82, 123.5, 87], [41, 41.6, 82.4, 123]][k];
    const tones = hz.map((f) => { const o = ctx.createOscillator(); o.type = k === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.connect(filter); o.start(); return o; });
    // Blue wavers slowly, red crackles fast, purple throbs.
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.type = k === 1 ? 'square' : 'sine'; lfo.frequency.value = [5, 27, 8][k]; depth.gain.value = [160, 420, 170][k];
    lfo.connect(depth).connect(filter.frequency); lfo.start();
    const n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = hiss; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = [1500, 3200, 700][k]; nf.Q.value = [6, 1, 2][k]; ng.gain.value = [0.5, 0.25, 0.4][k];
    n.connect(nf).connect(ng).connect(gain); n.start();
    this.n = { out, gain, filter, tones, hz, all: [...tones, lfo, n] };
  }
}
