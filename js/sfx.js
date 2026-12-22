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

// The deep hum of a purple orb building up. level 0 = off. Call every frame.
let humNode = null;
export function hum(level) {
  if (!ctx) return;
  if (level <= 0) {
    if (humNode) {
      const { g, os } = humNode;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      for (const o of os) o.stop(ctx.currentTime + 0.3);
      humNode = null;
    }
    return;
  }
  if (!humNode) {
    const g = ctx.createGain(); g.gain.value = 0;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const os = [55, 55.8, 110.5].map((hz) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); return o; });
    f.connect(g).connect(ctx.destination);
    humNode = { g, os };
  }
  humNode.g.gain.setTargetAtTime(0.14 * level, ctx.currentTime, 0.05);
  humNode.os.forEach((o, i) => o.frequency.setTargetAtTime([55, 55.8, 110.5][i] * (1 + 0.6 * level), ctx.currentTime, 0.1));
}

// Firing it, or being hit by it. level 0-1: quieter from far away.
export function boom(level) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.7 * level, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.95);
  thump(level);
}
