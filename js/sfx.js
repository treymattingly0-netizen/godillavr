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
