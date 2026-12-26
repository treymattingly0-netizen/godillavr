// Sound: the shared AudioContext (voice chat uses it too) and the little game sounds.

let ctx = null;

export const getAudio = () => ctx;

// Browsers only allow sound after a click or key press, so call this from one. It also wakes
// sound up again: browsers pause it when the headset sleeps or the page is in the background.
export function unlockAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    orbBus(); // made here, so the first step you take doesn't stutter
  }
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

// A hand hitting something. surface: see SURFACES in world.js. strength 0-1.
// The pitch differs a little every time, so running doesn't sound like a machine.
const TOUCH = {
  // Soft pat and a rustle of blades
  grass: (o, s, p) => { air(o, 'lowpass', 420 * p, 160, 0.09, 0.9 * s); air(o, 'bandpass', 3200 * p, 5200 * p, 0.13, 0.3 * s, 0.02, 0.8); air(o, 'bandpass', 4300 * p, 2600, 0.09, 0.14 * s, 0.01, 1.5, 0.05); },
  // Hollow knock
  wood: (o, s, p) => { tone(o, 'sine', 215 * p, 185 * p, 0.16, 0.9 * s, 0.002); tone(o, 'triangle', 540 * p, 500 * p, 0.07, 0.4 * s, 0.002); air(o, 'bandpass', 1300, 700, 0.03, 0.7 * s, 0.002, 1.5); },
  // Glassy tick with a scrape
  ice: (o, s, p) => { tone(o, 'sine', 1850 * p, 1820 * p, 0.28, 0.22 * s, 0.002); tone(o, 'sine', 3130 * p, 3100 * p, 0.18, 0.14 * s, 0.002); tone(o, 'sine', 4720 * p, 4700 * p, 0.1, 0.09 * s, 0.002); tone(o, 'sine', 190, 120, 0.05, 0.6 * s, 0.002); air(o, 'highpass', 5500, 7500, 0.14, 0.12 * s, 0.03); },
  // Clank
  metal: (o, s, p) => { [320, 873, 1467, 2210].forEach((f, i) => tone(o, 'sine', f * p, f * p, 0.3 - i * 0.05, (0.4 / (i + 1)) * s, 0.002)); air(o, 'bandpass', 2500, 1500, 0.03, 0.5 * s, 0.002); },
};
// pos: only for someone else's hands.
export function touchSound(surface, strength, pos = null) {
  if (ctx) TOUCH[surface](pos ? placed(pos) : dry, 0.2 + 0.8 * strength, 0.92 + Math.random() * 0.16);
}

// ---------- Orb sounds ----------
// Everything is placed in 3D (voice.js keeps the listener on your head), with a bit of echo,
// and a limiter so several at once don't crackle.
let bus = null; // with echo
let dry = null; // without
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
  dry = limiter;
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

// kind: 0 blue, 1 red, 2 purple, 3 infinite void. what: 'ready' | 'fire' | 'hit'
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
    // The void opens: a rush inwards, a huge bell, then a long empty shimmer
    (o) => {
      air(o, 'bandpass', 150, 3500, 0.7, 0.9, 0.6, 2);
      tone(o, 'sine', 70, 28, 3.5, 1, 0.02, 0.65);
      [98, 147.6, 233, 311, 466].forEach((f, i) => tone(o, 'sine', f, f * 0.995, 5 - i * 0.5, 0.4 / (i + 1), 0.01, 0.68));
      [55, 55.7, 82.6].forEach((f) => tone(o, 'triangle', f, f, 8, 0.3, 2, 0.7));
      for (let i = 0; i < 16; i++) { const f = 1400 + Math.random() * 2600; tone(o, 'sine', f, f * 1.02, 1.4, 0.05, 0.3, 1 + Math.random() * 6); }
    },
  ],
  hit: [
    // Blue collapsing
    (o) => { air(o, 'bandpass', 3000, 160, 0.6, 0.7, 0.03, 1.5); tone(o, 'sine', 60, 420, 0.3, 0.4, 0.2); tone(o, 'sine', 160, 32, 0.7, 0.7, 0.01, 0.28); },
    // Red exploding
    (o) => { air(o, 'lowpass', 9000, 90, 1.4, 1); tone(o, 'sine', 125, 26, 1.1, 1); tone(o, 'square', 90, 30, 0.35, 0.4); for (let i = 0; i < 5; i++) air(o, 'bandpass', 1800, 700, 0.07, 0.3, 0.003, 2, 0.12 + Math.random() * 0.6); },
    (o) => { tone(o, 'sine', 110, 22, 1.4, 1); air(o, 'lowpass', 5000, 100, 1.2, 0.9); tone(o, 'sawtooth', 240, 40, 0.5, 0.3); },
    // The void breaks like glass
    (o) => { air(o, 'highpass', 6000, 2500, 0.5, 0.5); tone(o, 'sine', 90, 30, 0.8, 0.8); for (let i = 0; i < 22; i++) { const f = 2000 + Math.random() * 5000; tone(o, 'sine', f, f * 0.98, 0.15 + Math.random() * 0.3, 0.12, 0.002, Math.random() * 0.7); } },
  ],
};
export function orbSound(what, kind, pos) {
  if (ctx) SOUNDS[what][kind](placed(pos));
}

// Wet sounds (js/gore.js). what: 'hit' | 'burst' | 'rip' | 'limb' | 'slap' | 'thud'
const GORE = {
  hit: (o) => { squelch(o, 5, 0.6); tone(o, 'sine', 130, 45, 0.18, 0.9); air(o, 'lowpass', 2200, 200, 0.22, 0.9); },
  burst: (o) => {
    tone(o, 'sine', 105, 30, 0.35, 1); air(o, 'lowpass', 3500, 150, 0.45, 1); squelch(o, 14, 0.8);
    for (let i = 0; i < 5; i++) { const t = 0.02 + Math.random() * 0.16; air(o, 'bandpass', 2600, 1100, 0.025, 0.9, 0.001, 3, t); tone(o, 'square', 420, 160, 0.03, 0.25, 0.001, t); } // bones
  },
  // An arm or a head coming off: a chop, a crack, a wet tear
  limb: (o) => {
    air(o, 'highpass', 4500, 1500, 0.05, 0.9, 0.001); tone(o, 'sine', 150, 40, 0.25, 1);
    for (let i = 0; i < 4; i++) { const t = 0.01 + i * 0.03; air(o, 'bandpass', 2900 - i * 300, 1000, 0.03, 1, 0.001, 3, t); tone(o, 'square', 480 - i * 60, 150, 0.035, 0.35, 0.001, t); }
    squelch(o, 12, 0.8);
  },
  // Torn apart: cloth-like tearing, a row of cracking bones, a deep thump and a long wet spill
  rip: (o) => {
    tone(o, 'sine', 90, 24, 0.7, 1); air(o, 'lowpass', 5000, 120, 0.7, 1);
    for (let i = 0; i < 26; i++) air(o, 'bandpass', 900 + Math.random() * 2600, 700, 0.03 + Math.random() * 0.04, 0.5, 0.002, 1.6, i * 0.017 + Math.random() * 0.012);
    for (let i = 0; i < 11; i++) { const t = 0.03 + Math.random() * 0.4; air(o, 'bandpass', 2800, 1000, 0.025, 1, 0.001, 3, t); tone(o, 'square', 460 - i * 18, 140, 0.035, 0.28, 0.001, t); }
    squelch(o, 26, 0.75);
    for (let i = 0; i < 12; i++) air(o, 'bandpass', 700 + Math.random() * 1500, 500, 0.05, 0.25, 0.004, 5, 0.6 + Math.random() * 1.3); // pattering down
  },
  // One of many quick cuts
  cut: (o) => { air(o, 'highpass', 7000, 3000, 0.05, 0.35, 0.002); squelch(o, 2, 0.45); air(o, 'lowpass', 1800, 300, 0.07, 0.5, 0.002); },
  // Cut to dust: a flurry too fast to count, then a long hiss drifting away
  atoms: (o) => {
    for (let i = 0; i < 22; i++) air(o, 'bandpass', 5200 - i * 90, 2400, 0.03, 0.45, 0.002, 2, i * 0.012);
    tone(o, 'sine', 80, 26, 0.6, 0.9); squelch(o, 9, 0.6);
    air(o, 'highpass', 2500, 7500, 2.2, 0.35, 0.25, 0.7, 0.15); air(o, 'bandpass', 900, 300, 1.4, 0.35, 0.05, 1, 0.1);
  },
  thud: (o) => { tone(o, 'sine', 95, 38, 0.2, 0.9, 0.003); squelch(o, 4, 0.6); air(o, 'lowpass', 1100, 160, 0.16, 0.8, 0.002); },
  // Closing your hand around it, and wringing it out (js/hold.js)
  grab: (o) => { squelch(o, 4, 0.5); air(o, 'lowpass', 900, 300, 0.09, 0.4, 0.004); },
  squeeze: (o) => { squelch(o, 11, 0.65); air(o, 'bandpass', 500, 1500, 0.35, 0.35, 0.05, 4); tone(o, 'sine', 120, 60, 0.12, 0.35, 0.01); },
  // Squeezed until it bursts; sinew that snaps; a heart that still pumps; a hand in a puddle
  pop: (o) => { tone(o, 'sine', 700, 130, 0.07, 0.7, 0.001); air(o, 'bandpass', 2200, 500, 0.06, 0.9, 0.001, 2); squelch(o, 10, 0.7); },
  snap: (o) => { tone(o, 'triangle', 340, 90, 0.09, 0.6, 0.001); air(o, 'bandpass', 3100, 900, 0.04, 0.8, 0.001, 3); squelch(o, 4, 0.5); },
  pump: (o) => { air(o, 'bandpass', 700, 1700, 0.16, 0.35, 0.03, 2.5); squelch(o, 3, 0.35); tone(o, 'sine', 75, 50, 0.12, 0.4, 0.01); },
  puddle: (o) => { squelch(o, 3, 0.45); air(o, 'bandpass', 1500 + Math.random() * 700, 600, 0.1, 0.45, 0.004, 1.5); },
  slap: (o) => { squelch(o, 2, 0.4); air(o, 'lowpass', 1400, 250, 0.08, 0.6, 0.002); },
};
// Bubbling: short resonant sweeps at random moments.
function squelch(o, n, vol) {
  for (let i = 0; i < n; i++) { const f = 250 + Math.random() * 700; air(o, 'bandpass', f, f * (0.5 + Math.random() * 1.6), 0.05 + Math.random() * 0.12, vol, 0.012, 7, Math.random() * n * 0.035); }
}
export function goreSound(what, pos) {
  if (ctx) GORE[what](placed(pos));
}

// The King of Capuchins (js/king.js, js/domain.js)
const blade = (o, f, vol, t = 0) => { air(o, 'highpass', f, f * 0.35, 0.09, vol, 0.004, 1, t); tone(o, 'sine', f * 0.62, f * 0.55, 0.16, vol * 0.18, 0.002, t); };
const SLASH = {
  swing: (o) => { const p = 0.9 + Math.random() * 0.25; air(o, 'bandpass', 900 * p, 5200 * p, 0.12, 0.7, 0.05, 1.2); blade(o, 6400 * p, 0.6, 0.03); air(o, 'bandpass', 2600 * p, 500, 0.3, 0.35, 0.02, 1, 0.08); },
  hit: (o) => { blade(o, 7500, 0.8); air(o, 'bandpass', 2400, 700, 0.06, 0.9, 0.002, 1.5); squelch(o, 3, 0.5); },
  // Two cuts across each other, and a crown breaking
  cross: (o) => { blade(o, 7800, 0.9); blade(o, 5600, 0.9, 0.05); tone(o, 'sine', 120, 38, 0.45, 0.9, 0.003, 0.04); [1560, 2090, 2790, 3720].forEach((f, i) => tone(o, 'triangle', f, f * 0.97, 0.5 - i * 0.07, 0.14, 0.002, 0.05 + i * 0.03)); },
  wall: (o) => { blade(o, 5200, 0.7); [1240, 1910, 2870].forEach((f, i) => tone(o, 'sine', f, f * 0.99, 0.35 - i * 0.08, 0.13, 0.002)); air(o, 'lowpass', 900, 120, 0.3, 0.7, 0.002); },
  // A block sliced through; a heavy piece landing; a tunnel ripped out of a block
  slice: (o) => { blade(o, 6200, 0.9); air(o, 'bandpass', 3200, 700, 0.28, 0.9, 0.004, 1.2); tone(o, 'sine', 160, 55, 0.25, 0.7, 0.003); air(o, 'lowpass', 800, 150, 0.5, 0.6, 0.05, 1, 0.1); },
  crash: (o) => { tone(o, 'sine', 95, 34, 0.4, 1, 0.002); air(o, 'lowpass', 1100, 110, 0.35, 1, 0.002); for (let i = 0; i < 5; i++) air(o, 'bandpass', 900 + Math.random() * 900, 400, 0.05, 0.35, 0.002, 2, 0.03 + Math.random() * 0.3); },
  drill: (o) => { tone(o, 'sawtooth', 210, 38, 0.7, 0.4, 0.01); tone(o, 'sine', 80, 26, 0.9, 0.9, 0.005); air(o, 'bandpass', 2600, 240, 0.8, 0.9, 0.01, 1.5); },
  barrage: (o) => { tone(o, 'sawtooth', 70, 48, 2.7, 0.3, 0.1); for (let t = 0; t < 2.5; t += 0.05 + Math.random() * 0.035) blade(o, 4200 + Math.random() * 4200, 0.2 + Math.random() * 0.3, t); },
  // Rises with a roar, tolls a bell, then cuts and cuts
  shrine: (o) => {
    tone(o, 'sawtooth', 38, 74, 1.6, 0.55, 0.7); tone(o, 'sawtooth', 57, 101, 1.7, 0.35, 0.8); air(o, 'lowpass', 160, 1100, 1.7, 1, 1, 2);
    tone(o, 'sawtooth', 96, 44, 2.6, 0.5, 0.15, 1.3); tone(o, 'square', 71, 33, 2.4, 0.22, 0.2, 1.3); air(o, 'bandpass', 700, 240, 2.4, 1, 0.2, 1.4, 1.3); // the roar
    [87, 131.5, 208, 277, 415].forEach((f, i) => tone(o, 'sine', f, f * 0.995, 5.5 - i * 0.6, 0.4 / (i + 1), 0.01, 1.4));
    [49, 49.6, 73].forEach((f) => tone(o, 'triangle', f, f, 10, 0.28, 2, 1.4));
    for (let t = 1.5; t < 11.2; t += 0.1 + Math.random() * 0.1) blade(o, 3600 + Math.random() * 4600, 0.14 + Math.random() * 0.24, t);
  },
  end: (o) => { tone(o, 'sine', 80, 24, 1.3, 1); air(o, 'lowpass', 1500, 80, 1.3, 0.9); blade(o, 8000, 0.8); },
};
export function slashSound(what, pos) {
  if (ctx) SLASH[what](placed(pos));
}

// One Hit Kill (js/hero.js)
const FIST = {
  ready1: (o) => { air(o, 'lowpass', 300, 2200, 0.5, 0.8, 0.12); air(o, 'bandpass', 900, 400, 0.9, 0.5, 0.2, 0.8, 0.1); for (let i = 0; i < 7; i++) air(o, 'highpass', 3000, 2000, 0.03, 0.3, 0.002, 1, 0.15 + Math.random() * 0.7); }, // it catches fire
  ready2: (o) => { tone(o, 'sine', 60, 120, 0.9, 0.8, 0.3); tone(o, 'sawtooth', 120, 240, 0.8, 0.12, 0.3); air(o, 'highpass', 5000, 1500, 0.5, 0.3, 0.02, 1, 0.3); },
  ready3: (o) => { air(o, 'bandpass', 250, 1500, 1.6, 0.9, 0.7, 2.5); air(o, 'bandpass', 500, 2600, 1.9, 0.5, 0.8, 4, 0.1); tone(o, 'sine', 42, 84, 1.4, 1, 0.5); },
  // Something bounces off someone who doesn't mind: a dull thud, and a small ping
  shrug: (o) => { tone(o, 'sine', 140, 60, 0.18, 0.9, 0.002); air(o, 'lowpass', 1400, 200, 0.14, 0.8, 0.002); tone(o, 'triangle', 1320, 1290, 0.35, 0.16, 0.002, 0.03); },
  punch1: (o) => { tone(o, 'sine', 170, 42, 0.35, 1, 0.002); air(o, 'lowpass', 3500, 200, 0.6, 1, 0.004); air(o, 'bandpass', 1200, 350, 0.9, 0.5, 0.05, 0.8, 0.05); },
  punch2: (o) => {
    air(o, 'highpass', 6000, 900, 0.12, 1, 0.002); tone(o, 'sine', 130, 26, 1.2, 1, 0.003); air(o, 'lowpass', 6000, 110, 1.4, 1, 0.004);
    for (let i = 0; i < 16; i++) { const t = 0.08 + i * 0.035 + Math.random() * 0.03; air(o, 'lowpass', 900 + Math.random() * 900, 180, 0.12, 0.7, 0.002, 2, t); } // the ground tearing open, further and further away
  },
  // A blink of silence, then everything breaks, and it rains stones
  punch3: (o) => {
    air(o, 'bandpass', 300, 6000, 0.09, 0.6, 0.08, 3);
    tone(o, 'sine', 110, 18, 3, 1, 0.003, 0.08); tone(o, 'square', 60, 20, 0.9, 0.5, 0.003, 0.08); tone(o, 'sine', 48, 24, 4, 0.9, 0.05, 0.1);
    air(o, 'lowpass', 12000, 70, 3.2, 1, 0.003, 0.7, 0.08); air(o, 'highpass', 4000, 1500, 0.3, 0.9, 0.002, 1, 0.08);
    for (let i = 0; i < 34; i++) air(o, 'lowpass', 500 + Math.random() * 1600, 150, 0.1 + Math.random() * 0.1, 0.25 + Math.random() * 0.5, 0.002, 2, 0.15 + Math.random() ** 0.8 * 2.6);
  },
};
export function fistSound(what, pos) {
  if (ctx) FIST[what](placed(pos));
}

// Super Saiyan Gorilla (js/saiyan.js)
const KI_SOUND = {
  charge: (o) => { tone(o, 'sine', 70, 280, 1.7, 0.6, 0.8); tone(o, 'sawtooth', 140, 620, 1.6, 0.13, 1); air(o, 'bandpass', 500, 4200, 1.6, 0.5, 1.1, 3); for (let i = 0; i < 12; i++) tone(o, 'sine', 900 + i * 120, 1500 + i * 160, 0.12, 0.07, 0.02, 0.2 + i * 0.11); },
  beam: (o) => { air(o, 'highpass', 5000, 900, 0.16, 1, 0.002); tone(o, 'sine', 120, 36, 2.8, 1, 0.01); tone(o, 'sawtooth', 190, 82, 2.7, 0.35, 0.02); tone(o, 'sawtooth', 286, 121, 2.6, 0.16, 0.02); air(o, 'lowpass', 6500, 700, 2.8, 1, 0.02, 1); air(o, 'bandpass', 1700, 900, 2.6, 0.5, 0.1, 2); },
  hit: (o) => { tone(o, 'sine', 130, 28, 0.9, 1, 0.002); air(o, 'lowpass', 5500, 120, 0.9, 1, 0.003); air(o, 'highpass', 4000, 1500, 0.09, 0.8, 0.002); },
  // Teleporting right into someone's face
  dawn: (o) => { tone(o, 'sine', 180, 48, 0.4, 0.8, 0.003); air(o, 'lowpass', 5000, 300, 0.4, 0.7, 0.004); for (let i = 0; i < 4; i++) tone(o, 'triangle', 660 * [1, 1.25, 1.5, 2][i], 660 * [1, 1.25, 1.5, 2][i], 0.5, 0.12, 0.004, 0.03 * i); },
  port: (o) => { tone(o, 'square', 1500, 2600, 0.05, 0.12, 0.002); tone(o, 'sine', 2400, 900, 0.16, 0.35, 0.003, 0.03); air(o, 'bandpass', 5200, 1100, 0.18, 0.6, 0.003, 2); },
  fly: (o) => { air(o, 'bandpass', 250, 2200, 0.7, 0.8, 0.12, 1); tone(o, 'sine', 90, 260, 0.6, 0.6, 0.05); },
  land: (o) => { air(o, 'bandpass', 1500, 200, 0.45, 0.6, 0.02, 1); tone(o, 'sine', 220, 80, 0.35, 0.4, 0.02); },
};
export function kiSound(what, pos) {
  if (ctx) KI_SOUND[what](placed(pos));
}

// Shadow Ninja Gorilla (js/ninja.js). k: how strong the ball is
const NINJA = {
  form: (o) => { air(o, 'bandpass', 700, 3400, 0.4, 0.7, 0.15, 2); tone(o, 'triangle', 220, 660, 0.35, 0.3, 0.05); },
  whirl: (o, k) => { air(o, 'bandpass', 900 + 900 * k, 2200 + 2600 * k, 0.2, 0.35 + 0.35 * k, 0.07, 3); },
  full: (o) => { tone(o, 'triangle', 440, 1320, 0.5, 0.45, 0.02); tone(o, 'sine', 660, 1980, 0.45, 0.25, 0.05, 0.05); air(o, 'highpass', 2500, 7000, 0.5, 0.4, 0.1); },
  hit: (o, k) => { tone(o, 'sine', 170, 45, 0.4 + 0.3 * k, 0.9, 0.003); air(o, 'bandpass', 3200, 500, 0.35 + 0.3 * k, 0.9, 0.004, 1.2); for (let i = 0; i < 5; i++) air(o, 'bandpass', 1500 + i * 200, 2600, 0.08, 0.3, 0.02, 4, i * 0.06); },
  blast: (o) => { for (let i = 0; i < 8; i++) air(o, 'bandpass', 1200 + i * 260, 3800, 0.09, 0.5, 0.02, 3, i * 0.045); tone(o, 'sawtooth', 300, 40, 0.8, 0.35, 0.01, 0.1); tone(o, 'sine', 140, 26, 1.1, 1, 0.003, 0.12); air(o, 'lowpass', 6000, 150, 1.1, 1, 0.004, 1, 0.12); },
  smoke: (o) => { tone(o, 'square', 900, 200, 0.05, 0.25, 0.001); air(o, 'lowpass', 5200, 260, 0.75, 1, 0.004); tone(o, 'sine', 150, 50, 0.22, 0.8, 0.002); air(o, 'bandpass', 1800, 600, 1.1, 0.25, 0.1, 1, 0.1); },
  back: (o) => { air(o, 'lowpass', 3800, 300, 0.6, 0.9, 0.006); tone(o, 'sine', 90, 170, 0.18, 0.6, 0.004); },
  log: (o) => { tone(o, 'sine', 210, 95, 0.13, 0.9, 0.001); tone(o, 'triangle', 480, 260, 0.07, 0.45, 0.001); air(o, 'bandpass', 900, 350, 0.08, 0.6, 0.001, 2); },
  puff: (o) => { air(o, 'lowpass', 2600, 300, 0.35, 0.45, 0.01); },
  cling: (o) => { air(o, 'bandpass', 1900, 700, 0.09, 0.5, 0.003, 3); tone(o, 'sine', 520, 780, 0.12, 0.15, 0.01); },
};
export function ninjaSound(what, pos, k = 0) {
  if (ctx) NINJA[what](placed(pos), k);
}

// Slingshot Simian (js/simian.js): rubber stretching, twanging and bouncing
const twang = (o, f, len, vol, delay = 0) => { for (let i = 0; i < 5; i++) tone(o, 'triangle', f * (i % 2 ? 0.84 : 1.16) * (1 - i * 0.05), f * (i % 2 ? 1.16 : 0.84) * (1 - i * 0.05), len / 5, vol * (1 - i * 0.17), 0.004, delay + i * len / 5); };
const RUBBER = {
  ricochet: (o) => { tone(o, 'sine', 320, 1250, 0.13, 0.6, 0.002); tone(o, 'triangle', 1250, 520, 0.2, 0.3, 0.004, 0.08); air(o, 'bandpass', 1800, 4200, 0.12, 0.5, 0.004, 2); },
  snap: (o) => { tone(o, 'triangle', 190, 760, 0.16, 0.5, 0.004); air(o, 'bandpass', 700, 3200, 0.16, 0.7, 0.01, 1.2); twang(o, 210, 0.35, 0.45, 0.24); },
  reach: (o) => { tone(o, 'triangle', 130, 620, 0.32, 0.5, 0.01); air(o, 'bandpass', 500, 2400, 0.3, 0.5, 0.03, 1.5); },
  grab: (o) => { tone(o, 'sine', 240, 90, 0.12, 0.9, 0.002); air(o, 'lowpass', 2600, 300, 0.12, 0.8, 0.002); for (let i = 0; i < 6; i++) air(o, 'bandpass', 500 + i * 130, 620 + i * 150, 0.05, 0.35, 0.01, 9, 0.12 + i * 0.09); },
  back: (o) => { air(o, 'bandpass', 2600, 600, 0.22, 0.5, 0.01, 1.5); },
  miss: (o) => { tone(o, 'triangle', 260, 150, 0.14, 0.3, 0.005); },
  fling: (o) => { twang(o, 120, 0.6, 0.8); air(o, 'bandpass', 300, 2600, 0.8, 0.9, 0.08, 1); tone(o, 'sine', 80, 230, 0.4, 0.8, 0.01); },
  thud: (o) => { tone(o, 'sine', 160, 60, 0.16, 0.8, 0.002); air(o, 'lowpass', 1800, 200, 0.16, 0.7, 0.002); },
  hit: (o) => { tone(o, 'sine', 210, 45, 0.3, 1, 0.002); air(o, 'lowpass', 4500, 250, 0.22, 1, 0.002); twang(o, 280, 0.28, 0.35, 0.04); },
  // one breath, n: 0, 1, 2
  grow: (o, n = 0) => { air(o, 'bandpass', 500 + n * 160, 1500 + n * 260, 0.3, 0.6, 0.06, 2.2); tone(o, 'triangle', 80 + n * 35, 170 + n * 60, 0.26, 0.45, 0.05, 0.12); tone(o, 'sawtooth', 300 + n * 90, 420 + n * 130, 0.12, 0.1, 0.03, 0.26); },
  ready: (o) => { tone(o, 'triangle', 330, 660, 0.12, 0.5, 0.004); tone(o, 'triangle', 495, 990, 0.16, 0.45, 0.004, 0.1); },
  crush: (o) => { tone(o, 'sine', 190, 34, 0.6, 1, 0.002); air(o, 'lowpass', 5000, 160, 0.5, 1, 0.002); twang(o, 130, 0.5, 0.6, 0.05); },
  slam: (o) => { tone(o, 'sine', 120, 26, 1.1, 1, 0.002); air(o, 'lowpass', 6500, 100, 1, 1, 0.003); twang(o, 90, 0.6, 0.6, 0.06); for (let i = 0; i < 8; i++) air(o, 'lowpass', 900, 180, 0.1, 0.5, 0.002, 2, 0.15 + Math.random() * 0.7); },
  deflate: (o) => { air(o, 'bandpass', 1900, 700, 0.6, 0.7, 0.01, 2); for (let i = 0; i < 11; i++) tone(o, 'sawtooth', 210 - i * 12, 160 - i * 10, 0.06, 0.16, 0.005, i * 0.055); },
};
export function rubberSound(what, pos, n) {
  if (ctx) RUBBER[what](placed(pos), n);
}

// Healing yourself (js/regrow.js)
const REGROW = {
  start: (o) => { air(o, 'bandpass', 600, 3200, 0.7, 0.6, 0.2, 1.5); [220, 330, 440].forEach((f, i) => tone(o, 'sine', f, f * 1.5, 0.9, 0.22, 0.15, i * 0.07)); },
  hum: (o) => { tone(o, 'sine', 196, 208, 0.65, 0.16, 0.2); tone(o, 'triangle', 294, 311, 0.65, 0.07, 0.2); air(o, 'highpass', 5000, 6500, 0.6, 0.12, 0.2); for (let i = 0; i < 4; i++) air(o, 'bandpass', 700 + Math.random() * 900, 400, 0.05, 0.35, 0.004, 5, Math.random() * 0.5); },
  wound: (o) => { tone(o, 'sine', 392, 587, 0.35, 0.3, 0.02); air(o, 'bandpass', 900, 500, 0.15, 0.5, 0.01, 3); },
  snap: (o) => { air(o, 'bandpass', 2400, 900, 0.06, 0.9, 0.001, 2); tone(o, 'triangle', 330, 660, 0.3, 0.35, 0.01, 0.04); air(o, 'lowpass', 900, 250, 0.25, 0.7, 0.01, 1, 0.03); },
};
export function regrowSound(what, pos) {
  if (ctx) REGROW[what](placed(pos));
}

// Two domains fighting (js/clash.js)
const CLASH = {
  start: (o) => { tone(o, 'sine', 62, 30, 3, 1, 0.01); [131, 196, 277, 415].forEach((f, i) => tone(o, 'sawtooth', f, f * 0.98, 2.4, 0.12, 0.01, i * 0.02)); air(o, 'lowpass', 8000, 150, 1.6, 1, 0.005); air(o, 'highpass', 4500, 1200, 0.2, 1, 0.002); },
  grind: (o) => { tone(o, 'sawtooth', 48 + Math.random() * 14, 40, 0.5, 0.35, 0.05); air(o, 'bandpass', 500 + Math.random() * 1500, 300, 0.45, 0.6, 0.05, 1.5); for (let i = 0; i < 4; i++) air(o, 'highpass', 5000, 3000, 0.04, 0.4, 0.002, 1, Math.random() * 0.4); },
  win: (o) => { air(o, 'highpass', 7000, 2000, 0.7, 0.9); tone(o, 'sine', 140, 24, 2.2, 1, 0.003); air(o, 'lowpass', 9000, 90, 2, 1, 0.005); for (let i = 0; i < 26; i++) { const f = 1800 + Math.random() * 5000; tone(o, 'sine', f, f * 0.97, 0.3, 0.12, 0.002, Math.random() * 0.9); } },
};
CLASH.tie = (o) => { CLASH.win(o); tone(o, 'sine', 90, 20, 2.6, 1, 0.003, 0.15); };
export function clashSound(what, pos) {
  if (ctx) CLASH[what](placed(pos));
}

// NPC voices: 'hoot' (hello) or 'scream' (hurt). Every call sounds a little different.
export function apeSound(what, pos) {
  if (!ctx) return;
  const o = placed(pos), p = 0.85 + Math.random() * 0.35;
  if (what === 'hoot') for (let i = 0; i < 3; i++) { const f = (190 + i * 28) * p; tone(o, 'triangle', f * 0.8, f * 1.25, 0.17, 0.4, 0.05, i * 0.2); air(o, 'bandpass', 420 * p, 640 * p, 0.17, 0.35, 0.05, 4, i * 0.2); } else {
    tone(o, 'sawtooth', 520 * p, 880 * p, 0.2, 0.2, 0.03); tone(o, 'sawtooth', 880 * p, 330 * p, 0.45, 0.22, 0.02, 0.17);
    air(o, 'bandpass', 1500 * p, 900 * p, 0.6, 0.6, 0.04, 3);
  }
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
    n.gain.gain.setTargetAtTime([0.2, 0.17, 0.42, 0.5, 0.26][k] * v, t, 0.06);
    n.filter.frequency.setTargetAtTime([500, 700, 260, 180, 800][k] * (1 + 2.5 * v), t, 0.1);
    n.tones.forEach((o, i) => o.frequency.setTargetAtTime(n.hz[i] * (0.75 + 0.35 * v), t, 0.1));
    n.out.positionX.setTargetAtTime(pos.x, t, 0.02); n.out.positionY.setTargetAtTime(pos.y, t, 0.02); n.out.positionZ.setTargetAtTime(pos.z, t, 0.02);
  }

  _start(pos) {
    const k = this.kind, out = placed(pos), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    gain.gain.value = 0; filter.type = 'lowpass'; filter.Q.value = 4;
    filter.connect(gain).connect(out);
    const hz = [[174, 261.6, 349], [82, 123.5, 87], [41, 41.6, 82.4, 123], [36.7, 55, 55.6, 77.8], [147, 220.5, 296]][k];
    const tones = hz.map((f) => { const o = ctx.createOscillator(); o.type = k % 4 === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.connect(filter); o.start(); return o; });
    // Blue wavers slowly, red crackles fast, purple throbs.
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.type = k === 1 ? 'square' : 'sine'; lfo.frequency.value = [5, 27, 8, 3, 15][k]; depth.gain.value = [160, 420, 170, 110, 380][k];
    lfo.connect(depth).connect(filter.frequency); lfo.start();
    const n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = hiss; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = [1500, 3200, 700, 2400, 2600][k]; nf.Q.value = [6, 1, 2, 9, 1.5][k]; ng.gain.value = [0.5, 0.25, 0.4, 0.6, 1.1][k];
    n.connect(nf).connect(ng).connect(gain); n.start();
    this.n = { out, gain, filter, tones, hz, all: [...tones, lfo, n] };
  }
}

// Midnight Toll and Four of a Kind (js/stands.js). w: 0 the clock, 1 the jester
const bell = (o, f, len, vol, delay = 0) => { [[1, 1], [2, 0.6], [2.76, 0.45], [3.01, 0.25], [5.4, 0.2], [0.5, 0.7]].forEach(([k, v], i) => tone(o, 'sine', f * k, f * k * 0.997, len / (1 + i * 0.35), vol * v, 0.003, delay)); };
const STAND = {
  summon: (o, w) => { air(o, 'bandpass', 500, 2600, 0.5, 0.45, 0.2, 1.5); if (w) for (let i = 0; i < 5; i++) tone(o, 'triangle', [880, 1108, 1318, 1108, 1760][i], [880, 1108, 1318, 1108, 1760][i], 0.18, 0.13, 0.004, i * 0.07); else bell(o, 392, 1.4, 0.16, 0.1); },
  cry: (o, w) => { air(o, 'bandpass', 700, 3400, 0.3, 0.8, 0.04, 1.2); for (let i = 0; i < 4; i++) tone(o, 'sawtooth', (w ? 330 : 165) * (1 + i * 0.06), (w ? 300 : 150) * (1 + i * 0.06), 0.11, 0.2, 0.01, i * 0.07); },
  hit: (o, w) => { const p = 0.85 + Math.random() * 0.4; tone(o, 'sine', 190 * p, 60, 0.11, 0.85, 0.002); air(o, 'lowpass', 3600 * p, 350, 0.08, 0.7, 0.001); if (Math.random() < 0.3) tone(o, 'triangle', (w ? 1900 : 1250) * p, (w ? 1700 : 1200) * p, 0.07, 0.12, 0.002); },
  swish: (o) => { air(o, 'bandpass', 900 + Math.random() * 700, 2600, 0.09, 0.32, 0.02, 1.4); },
  blow: (o, w) => { tone(o, 'sine', 170, 30, 0.8, 1, 0.002); air(o, 'lowpass', 6500, 160, 0.6, 1, 0.002); if (w) for (let i = 0; i < 6; i++) tone(o, 'triangle', 1400 + i * 260, 900, 0.12, 0.1, 0.002, i * 0.03); else bell(o, 233, 1.8, 0.35); },
  wind: (o, w) => { if (w) for (let i = 0; i < 26; i++) air(o, 'bandpass', 1800 + i * 60, 3200, 0.03, 0.4, 0.002, 2, i * 0.036); else for (let i = 0; i < 7; i++) tone(o, 'square', i % 2 ? 1500 : 2000, i % 2 ? 1400 : 1900, 0.03, 0.18, 0.001, 1 - Math.pow(1 - i / 7, 2)); tone(o, 'sine', 80, 260, 1, 0.4, 0.5); },
  // The clock before time turns back: w 0-1, how close it is
  warn: (o, w) => { tone(o, 'square', 900 + 900 * w, 800 + 800 * w, 0.045, 0.3 + 0.2 * w, 0.001); tone(o, 'sine', 210 + 120 * w, 160, 0.13, 0.6, 0.002); bell(o, 130 + 65 * w, 0.8, 0.22 + 0.2 * w); },
  broken: (o) => { for (let i = 0; i < 6; i++) tone(o, 'triangle', 1500 - i * 190, 900 - i * 120, 0.09, 0.3, 0.002, i * 0.05); tone(o, 'sawtooth', 300, 50, 0.5, 0.3, 0.004); },
  // One huge bell, and then everything is played backwards: swelling whooshes that are cut off, a tape running back, ticks faster and slower again
  rewind: (o) => {
    bell(o, 98, 3, 0.6); air(o, 'lowpass', 9000, 90, 0.6, 0.8, 0.004);
    for (let i = 0; i < 4; i++) air(o, 'bandpass', 300 + i * 120, 5200, 0.42, 0.7, 0.4, 1.3, 0.08 + i * 0.42);
    tone(o, 'sawtooth', 240, 900, 0.85, 0.16, 0.5, 0.05); tone(o, 'sawtooth', 900, 130, 0.9, 0.16, 0.1, 0.9);
    for (let i = 0; i < 26; i++) { const u = i / 26; tone(o, 'square', 1100 + 1500 * Math.sin(u * 3.14), 2400, 0.02, 0.13, 0.012, 1.75 * (0.5 - Math.cos(u * 3.1416) / 2) * 0.96); }
  },
  tick: (o) => { tone(o, 'square', 1500, 1300, 0.035, 0.3, 0.001); tone(o, 'sine', 300, 240, 0.1, 0.4, 0.002); },
  go: (o) => { air(o, 'bandpass', 250, 7000, 0.45, 0.9, 0.35, 1); bell(o, 196, 2, 0.4, 0.4); air(o, 'highpass', 3000, 9000, 0.3, 0.4, 0.01, 1, 0.42); },
  throw: (o) => { air(o, 'bandpass', 2600, 6000, 0.16, 0.6, 0.01, 2); for (let i = 0; i < 4; i++) air(o, 'highpass', 5000, 4000, 0.02, 0.2, 0.002, 1, 0.03 + i * 0.03); },
  shuffle: (o) => { for (let i = 0; i < 16; i++) air(o, 'bandpass', 2400 + (i % 4) * 300, 1700, 0.025, 0.4, 0.002, 2, i * 0.022); tone(o, 'triangle', 880, 1320, 0.16, 0.12, 0.01, 0.36); },
  stick: (o) => { tone(o, 'triangle', 620, 380, 0.08, 0.5, 0.001); air(o, 'bandpass', 3000, 1200, 0.05, 0.6, 0.001, 2); for (let i = 0; i < 4; i++) tone(o, 'sine', 260, 240, 0.03, 0.2 - i * 0.04, 0.002, 0.03 + i * 0.03); },
  cut: (o) => { air(o, 'highpass', 6500, 2200, 0.12, 0.8, 0.002); tone(o, 'sawtooth', 1200, 300, 0.1, 0.2, 0.002); tone(o, 'sine', 160, 70, 0.14, 0.6, 0.002); },
  heart: (o) => { STAND.cut(o); for (const d of [0, 0.16]) tone(o, 'sine', 78, 48, 0.13, 0.9, 0.004, d); },
  heal: (o) => { [523, 659, 784].forEach((f, i) => tone(o, 'sine', f, f, 0.4, 0.2, 0.01, i * 0.07)); },
  club: (o) => { tone(o, 'sine', 240, 70, 0.3, 1, 0.002); tone(o, 'triangle', 620, 420, 0.2, 0.4, 0.002); tone(o, 'triangle', 930, 700, 0.35, 0.2, 0.002, 0.04); },
  burst: (o) => { tone(o, 'sine', 150, 32, 0.6, 1, 0.002); air(o, 'lowpass', 7000, 200, 0.5, 1, 0.002); for (let i = 0; i < 9; i++) { const f = 2200 + Math.random() * 3200; tone(o, 'sine', f, f, 0.2, 0.09, 0.002, Math.random() * 0.2); } },
  bell: (o) => { bell(o, 131, 2.4, 0.6); bell(o, 196, 1.6, 0.25, 0.01); tone(o, 'sine', 90, 40, 0.4, 0.7, 0.003); },
  high: (o) => { bell(o, 1175, 0.6, 0.2); bell(o, 1568, 0.7, 0.16, 0.06); },
  four: (o) => { [523, 659, 784, 1047].forEach((f, i) => bell(o, f, 0.9, 0.16, i * 0.09)); tone(o, 'sine', 110, 26, 1.2, 1, 0.003, 0.3); for (let i = 0; i < 7; i++) tone(o, 'sawtooth', 520 - i * 26, 420 - i * 26, 0.08, 0.14, 0.01, 0.5 + i * 0.12); },
  pickup: (o) => { for (let i = 0; i < 52; i++) air(o, 'bandpass', 2000 + (i % 7) * 350, 3600, 0.035, 0.3, 0.004, 2, i * 0.032); air(o, 'bandpass', 400, 1900, 1.7, 0.7, 0.4, 1); },
};
export function standSound(what, pos, w = 0) {
  if (ctx) STAND[what](placed(pos), w);
}

// The fighters in js/roster.js
const hum = () => 0.9 + Math.random() * 0.2;
const KITS = {
  cut: (o) => { const p = hum(); air(o, 'bandpass', 1500 * p, 6500 * p, 0.2, 0.8, 0.03, 1.6); tone(o, 'triangle', 2600 * p, 1700 * p, 0.16, 0.14, 0.002); },
  water: (o) => { KITS.cut(o); air(o, 'bandpass', 500, 1500, 0.5, 0.6, 0.08, 1.2); for (let i = 0; i < 5; i++) tone(o, 'sine', 500 + i * 170, 900 + i * 190, 0.07, 0.1, 0.004, 0.08 + i * 0.05); },
  punch: (o) => { const p = hum(); air(o, 'lowpass', 2600 * p, 200, 0.2, 0.9, 0.01); tone(o, 'sine', 170 * p, 48, 0.24, 0.9, 0.003); },
  slap: (o) => { air(o, 'highpass', 2500, 1200, 0.06, 0.9, 0.001); tone(o, 'triangle', 700 * hum(), 300, 0.07, 0.4, 0.001); },
  hit: (o) => { const p = hum(); tone(o, 'sine', 150 * p, 45, 0.2, 1, 0.002); air(o, 'lowpass', 3000 * p, 260, 0.14, 0.9, 0.001); },
  whip: (o) => { air(o, 'bandpass', 600, 3800, 0.2, 0.7, 0.1, 2); air(o, 'highpass', 5000, 2500, 0.05, 1, 0.001, 1, 0.17); },
  shot: (o) => { tone(o, 'sawtooth', 900, 160, 0.2, 0.3, 0.002); air(o, 'bandpass', 3000, 700, 0.18, 0.6, 0.003); },
  gun: (o) => { for (const d of [0, 0.07]) { air(o, 'lowpass', 7000, 300, 0.13, 1, 0.001, 1, d); tone(o, 'square', 210, 60, 0.09, 0.4, 0.001, d); } },
  rocket: (o) => { for (let i = 0; i < 5; i++) { air(o, 'bandpass', 700, 2400, 0.5, 0.45, 0.02, 1, i * 0.06); tone(o, 'sawtooth', 130, 70, 0.3, 0.2, 0.01, i * 0.06); } },
  ki: (o) => { for (let i = 0; i < 3; i++) { tone(o, 'triangle', 1300, 420, 0.16, 0.3, 0.002, i * 0.06); air(o, 'bandpass', 2600, 900, 0.12, 0.4, 0.002, 1.5, i * 0.06); } },
  psy: (o) => { tone(o, 'sine', 210, 640, 0.3, 0.45, 0.05); tone(o, 'sine', 217, 655, 0.3, 0.45, 0.05); air(o, 'lowpass', 900, 200, 0.4, 0.8, 0.02); },
  ice: (o) => { for (let i = 0; i < 6; i++) { const f = 2100 + Math.random() * 2600; tone(o, 'sine', f, f * 0.97, 0.25, 0.12, 0.002, i * 0.025); } air(o, 'highpass', 6000, 3000, 0.25, 0.5, 0.004); },
  glass: (o) => { for (let i = 0; i < 9; i++) { const f = 2600 + Math.random() * 3800; tone(o, 'triangle', f, f, 0.1, 0.1, 0.001, i * 0.022); } air(o, 'highpass', 5000, 8000, 0.2, 0.4, 0.01); },
  salt: (o) => { for (let i = 0; i < 12; i++) air(o, 'highpass', 6000 + Math.random() * 3000, 5000, 0.03, 0.35, 0.001, 1, Math.random() * 0.2); },
  fire: (o) => { air(o, 'lowpass', 500, 2600, 0.8, 1, 0.12); air(o, 'bandpass', 900, 300, 0.9, 0.7, 0.05); tone(o, 'sine', 90, 45, 0.6, 0.7, 0.02); },
  spark: (o) => { for (let i = 0; i < 14; i++) { const d = Math.random() * 0.5; air(o, 'highpass', 5000 + Math.random() * 4000, 3000, 0.025, 0.7, 0.001, 1, d); tone(o, 'square', 1500 + Math.random() * 2500, 600, 0.02, 0.1, 0.001, d); } },
  wind: (o) => { air(o, 'bandpass', 400, 1900, 0.9, 0.9, 0.25, 1.6); air(o, 'bandpass', 900, 2800, 0.6, 0.5, 0.15, 2.5, 0.1); },
  beam: (o) => { tone(o, 'sawtooth', 70, 220, 1.1, 0.5, 0.03); tone(o, 'sawtooth', 71, 331, 1.1, 0.35, 0.03); air(o, 'lowpass', 800, 7000, 1.2, 1, 0.05); tone(o, 'sine', 120, 34, 1.2, 1, 0.01); },
  boom: (o) => { tone(o, 'sine', 140, 26, 0.9, 1, 0.002); air(o, 'lowpass', 6000, 120, 0.8, 1, 0.002); tone(o, 'triangle', 60, 30, 1.1, 0.6, 0.01); },
  spikes: (o) => { for (let i = 0; i < 5; i++) air(o, 'bandpass', 900 + i * 400, 3200, 0.08, 0.7, 0.003, 2, i * 0.03); tone(o, 'sine', 120, 40, 0.4, 0.9, 0.003); },
  dash: (o) => { air(o, 'bandpass', 900, 4800, 0.35, 1, 0.04, 1); tone(o, 'sine', 300, 70, 0.3, 0.5, 0.004); },
  hook: (o) => { tone(o, 'square', 500, 300, 0.05, 0.3, 0.001); air(o, 'bandpass', 3000, 5200, 0.4, 0.4, 0.05, 4); tone(o, 'triangle', 1900, 1800, 0.12, 0.2, 0.001, 0.2); },
  roar: (o) => { for (const f of [62, 83, 97]) tone(o, 'sawtooth', f * 1.7, f * 0.8, 1.2, 0.45, 0.08); air(o, 'bandpass', 500, 260, 1.2, 1, 0.08, 1.4); },
  trick: (o) => { tone(o, 'triangle', 720, 1440, 0.12, 0.3, 0.003); tone(o, 'sine', 1440, 2160, 0.22, 0.2, 0.004, 0.06); },
  titan: (o) => { tone(o, 'sine', 95, 22, 1.7, 1, 0.003); air(o, 'highpass', 7000, 2000, 0.2, 1, 0.001); air(o, 'lowpass', 5000, 90, 1.7, 1, 0.003); KITS.roar(o); },
  dark: (o) => { for (const f of [55, 58, 82]) tone(o, 'sawtooth', f * 2, f, 1, 0.35, 0.1); air(o, 'lowpass', 700, 150, 0.9, 0.9, 0.05); },
  power: (o) => { tone(o, 'sawtooth', 110, 880, 0.5, 0.35, 0.05); air(o, 'bandpass', 800, 6000, 0.5, 0.7, 0.2, 2); [660, 990, 1320].forEach((f, i) => tone(o, 'sine', f, f, 0.4, 0.12, 0.01, 0.3 + i * 0.05)); },
  charge: (o) => { tone(o, 'triangle', 130, 520, 1, 0.35, 0.3); air(o, 'bandpass', 500, 2600, 1, 0.4, 0.5, 3); },
  down: (o) => { tone(o, 'sawtooth', 440, 60, 0.6, 0.3, 0.01); air(o, 'lowpass', 2500, 200, 0.7, 0.6, 0.02); },
  guard: (o) => { [740, 988].forEach((f, i) => tone(o, 'sine', f, f, 0.5, 0.25, 0.005, i * 0.06)); },
  clank: (o) => { const p = hum(); [410, 1130, 1870, 2900].forEach((f, i) => tone(o, 'sine', f * p, f * p, 0.35 - i * 0.05, 0.45 / (i + 1), 0.001)); air(o, 'highpass', 4000, 2500, 0.05, 0.7, 0.001); },
  wheel: (o) => { for (let i = 0; i < 4; i++) tone(o, 'triangle', 330, 300, 0.06, 0.4, 0.001, i * 0.07); bell(o, 262, 1.3, 0.3, 0.28); },
  heal: (o) => { [523, 659, 784].forEach((f, i) => tone(o, 'sine', f, f, 0.35, 0.2, 0.01, i * 0.06)); },
  cheer: (o) => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(o, 'square', f, f, 0.12, 0.12, 0.004, i * 0.09)); },
};
export function kitSound(what, pos) { if (ctx) KITS[what](placed(pos)); }
