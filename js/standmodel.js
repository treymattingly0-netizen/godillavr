import * as THREE from 'three';

// What the two stands look like: Midnight Toll, a clock spirit, and Four of a Kind, a card jester with four arms.
// (Our own designs.) What they do is in js/stands.js.
//
// A stand is one skinned mesh, so one draw call: every part belongs wholly to one bone, and brings its own color,
// metal, roughness and glow along in its corners. Its painted parts share one picture (the atlas).
// Whoever's stand it is sees a ghost of it instead while it fights: only its outline and what glows, so they can see
// what's behind it. It's drawn twice for that, first only its depth, or you'd see every hidden part through the others.

export const TOLL = 0, JEST = 1;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI, TAU = PI * 2;
export const RIM = [new THREE.Color('#9a7bff'), new THREE.Color('#ff5d7a')];
const time = { value: 0 };
export const standTime = (t) => { time.value = t % 1000; };

// ---------- Shapes ----------
let detail = 1; // fewer corners in everything round, for the version you see from far away
const N = (n, least = 5) => Math.max(least, Math.round(n * detail));
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), N(n, 7)); // [radius, height]
const plate = (pts, d = 0.014, c = 0.004, holes = []) => {
  const path = (o, p) => { p.forEach(([x, y], i) => (i ? o.lineTo(x, y) : o.moveTo(x, y))); o.closePath(); return o; };
  const s = path(new THREE.Shape(), pts); for (const h of holes) s.holes.push(path(new THREE.Path(), h));
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: detail > 0.3, bevelSize: c, bevelThickness: c, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -d / 2);
};
const box = (w, h, d, c = 0.005) => plate([[-w / 2 + c, -h / 2 + c], [w / 2 - c, -h / 2 + c], [w / 2 - c, h / 2 - c], [-w / 2 + c, h / 2 - c]], d - 2 * c, c);
const mir = (pts) => [...pts, ...pts.slice().reverse().filter(([x]) => x).map(([x, y]) => [-x, y])];
const ring = (r, w, n = 40, m = 8) => new THREE.TorusGeometry(r, w, N(m, 3), N(n, 7));
const disc = (r, d, n = 28) => new THREE.CylinderGeometry(r, r, d, N(n, 6)).rotateX(PI / 2);
const ball = (r, n = 14) => new THREE.SphereGeometry(r, N(n, 5), N(n * 0.7, 3));
const circle = (r, n) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * r, Math.sin(i / n * TAU) * r]);
const tube = (pts, r, n = 20, m = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), N(n, 3), r, N(m, 3));

// A smooth body around the Y axis. rings: [y, half width, half depth, x, z]; square: 2 is round, more is boxier. pleat: [how many, how deep]
function loft(rings, { n = 32, square = 2.3, pleat = null, smooth = 4 } = {}) {
  n = N(n, pleat ? 16 : 6); smooth = N(smooth, 1);
  const pos = [], uv = [], index = [], P = [], many = (rings.length - 1) * smooth;
  const at = (k, f) => { const i = Math.min(rings.length - 2, Math.floor(f)), t = f - i, g = (j) => rings[Math.max(0, Math.min(rings.length - 1, j))][k] ?? 0, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
  for (let j = 0; j <= many; j++) P.push([0, 1, 2, 3, 4].map((k) => at(k, j / smooth)));
  P.forEach(([y, hx, hz, cx, cz], j) => { for (let i = 0; i <= n; i++) {
    const a = i / n * TAU, s = Math.sin(a), c = -Math.cos(a), q = 1 / Math.pow(Math.pow(Math.abs(s), square) + Math.pow(Math.abs(c), square), 1 / square) * (pleat ? 1 + pleat[1] * Math.cos(a * pleat[0]) : 1);
    pos.push(cx + s * q * hx, y, cz + c * q * hz); uv.push(i / n, j / many);
    if (j < many && i < n) { const o = j * (n + 1) + i; index.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1); }
  } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  const W = g.attributes.normal; for (let j = 0; j <= many; j++) { const a = j * (n + 1), b = a + n, x = W.getX(a) + W.getX(b), y = W.getY(a) + W.getY(b), z = W.getZ(a) + W.getZ(b), l = Math.hypot(x, y, z) || 1; for (const i of [a, b]) W.setXYZ(i, x / l, y / l, z / l); }
  return g;
}
// A strip of cloth hanging down: from its middle at the top, width there and at the end, and a pointed end
function strip(len, w0, w1, point = 0.06, curl = 0.05, bend = 0) {
  const g = new THREE.PlaneGeometry(1, 1, N(8, 2), N(14, 3)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, f = 0.5 - p.getY(i), w = (w0 + (w1 - w0) * f) / 2; p.setXYZ(i, x * w, -f * len - Math.max(0, f - 0.8) * 5 * point * (1 - Math.abs(x)), curl * Math.cos(x * 2) * f + 0.012 * Math.cos(x * 7) * f + bend * f * f); }
  g.computeVertexNormals(); return g;
}
function gear(r, teeth, d = 0.012, spokes = 5) {
  const pts = []; for (let i = 0; i < teeth; i++) for (const [f, k] of [[0, 0.86], [0.28, 0.86], [0.38, 1], [0.68, 1], [0.78, 0.86]]) { const a = (i + f) / teeth * TAU; pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); }
  const holes = []; for (let i = 0; i < spokes; i++) { const a = i / spokes * TAU, b = (i + 0.72) / spokes * TAU, h = []; for (let k = 0; k <= 4; k++) { const q = a + (b - a) * k / 4; h.push([Math.cos(q) * r * 0.7, Math.sin(q) * r * 0.7]); } for (let k = 4; k >= 0; k--) { const q = a + (b - a) * k / 4; h.push([Math.cos(q) * r * 0.3, Math.sin(q) * r * 0.3]); } holes.push(h.reverse()); }
  return plate(pts, d, 0.002, holes);
}
const SUIT = {
  s: [[0, 0.055], [0.018, 0.03], [0.042, 0.006], [0.046, -0.012], [0.034, -0.026], [0.012, -0.018], [0.02, -0.05], [-0.02, -0.05], [-0.012, -0.018], [-0.034, -0.026], [-0.046, -0.012], [-0.042, 0.006], [-0.018, 0.03]],
  h: [[0, -0.05], [0.03, -0.018], [0.046, 0.01], [0.042, 0.034], [0.022, 0.043], [0, 0.024], [-0.022, 0.043], [-0.042, 0.034], [-0.046, 0.01], [-0.03, -0.018]],
  d: [[0, 0.055], [0.038, 0], [0, -0.055], [-0.038, 0]],
  c: [[0, 0.052], [0.018, 0.046], [0.024, 0.028], [0.018, 0.012], [0.038, 0.012], [0.048, -0.004], [0.04, -0.022], [0.022, -0.022], [0.01, -0.012], [0.02, -0.05], [-0.02, -0.05], [-0.01, -0.012], [-0.022, -0.022], [-0.04, -0.022], [-0.048, -0.004], [-0.038, 0.012], [-0.018, 0.012], [-0.024, 0.028], [-0.018, 0.046]],
};
export const SUITS = ['s', 'h', 'd', 'c'];

// ---------- Pictures ----------
const paper = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round'; paint(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const within = (g, [x, y, w, h], paint) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); paint(w, h); g.restore(); };
const shape = (g, pts, x, y, k, c, turn = 0) => { g.save(); g.translate(x, y); g.rotate(turn); g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a * k, -b * k) : g.moveTo(a * k, -b * k))); g.closePath(); g.fillStyle = c; g.fill(); g.restore(); };
const curl = (g, x, y, r, a, s = 1) => { g.beginPath(); for (let i = 0; i <= 26; i++) { const f = i / 26, q = a + s * f * 8.5, k = r * (1 - f * 0.86); g.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k); } g.stroke(); };
const NUM = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const engraved = (g, w, h, dark, light) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (const [c, o, lw] of [[light, 1.5, 3], [dark, 0, 3]]) { g.strokeStyle = c; g.lineWidth = lw; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) curl(g, (i + 0.5) * w / 4 + o, (j + 0.5) * h / 4 + o, w / 9, (i + j) * 1.57, (i + j) % 2 ? 1 : -1); g.strokeRect(6 + o, 6 + o, w - 12, h - 12); } };

const CELL = [
  { face: [0, 0, 512, 512], cloth: [512, 0, 512, 256], metal: [512, 256, 256, 256], mask: [768, 256, 256, 256], num: [0, 512, 1024, 86], moon: [0, 608, 256, 256], tail: [256, 608, 512, 384], white: [900, 900, 60, 60] },
  { cloth: [0, 0, 512, 512], mask: [512, 0, 512, 512], stripe: [0, 512, 256, 256], metal: [256, 512, 256, 256], tail: [512, 512, 448, 480], red: [0, 780, 240, 200], white: [960, 960, 60, 60] },
];
const ATLAS = [
  () => paper(1024, 1024, (g) => {
    const C = CELL[TOLL];
    within(g, C.face, (w) => {
      const q = g.createRadialGradient(256, 256, 20, 256, 256, 256); q.addColorStop(0, '#fff9e2'); q.addColorStop(0.75, '#fdeec2'); q.addColorStop(1, '#d9b978'); g.fillStyle = q; g.fillRect(0, 0, w, w); g.translate(256, 256);
      g.strokeStyle = '#d8c48f'; g.lineWidth = 1.5; for (let i = 0; i < 48; i++) { g.save(); g.rotate(i / 48 * TAU); g.beginPath(); g.moveTo(40, 0); g.bezierCurveTo(80, 24, 120, -24, 160, 0); g.stroke(); g.restore(); }
      g.strokeStyle = g.fillStyle = '#1a1238'; for (const [r, l] of [[246, 5], [214, 3], [162, 2]]) { g.lineWidth = l; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
      for (let i = 0; i < 60; i++) { g.save(); g.rotate(i / 60 * TAU); g.fillRect(-(i % 5 ? 1.5 : 5), -242, i % 5 ? 3 : 10, i % 5 ? 18 : 26); g.restore(); }
      g.font = 'bold 46px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; NUM.forEach((s, i) => { g.save(); g.rotate(i / 12 * TAU); g.fillText(s, 0, -188, 60); g.restore(); });
      g.fillStyle = '#2c2166'; g.beginPath(); g.arc(0, 86, 48, 0, TAU); g.fill(); g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(0, 86, 28, 0, TAU); g.fill(); g.fillStyle = '#2c2166'; g.beginPath(); g.arc(12, 80, 26, 0, TAU); g.fill(); g.strokeStyle = '#a57a22'; g.lineWidth = 5; g.beginPath(); g.arc(0, 86, 48, 0, TAU); g.stroke();
      g.fillStyle = '#5a3da8'; g.font = 'italic 21px Georgia, serif'; g.fillText('Midnight Toll', 0, -72);
    });
    within(g, C.cloth, (w, h) => { g.fillStyle = '#2c2166'; g.fillRect(0, 0, w, h); g.fillStyle = '#251b58'; for (let i = 0; i < w; i += 8) g.fillRect(i, 0, 3, h);
      g.lineWidth = 2.5; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.strokeStyle = (i + j) % 2 ? '#6d55c9' : '#c9983f'; curl(g, i * 64 + 32, j * 64 + 32, 22, i * 1.57, j % 2 ? 1 : -1); } g.fillStyle = '#e8d9ff'; for (let i = 0; i < 90; i++) { const x = i * 97 % w, y = i * 53 % h; g.fillRect(x, y, 2, 2); } });
    within(g, C.metal, (w, h) => engraved(g, w, h, 'rgba(96,58,6,.75)', 'rgba(255,255,255,.9)'));
    within(g, C.mask, (w, h) => { engraved(g, w, h, 'rgba(90,52,6,.55)', 'rgba(255,255,255,.7)'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(128, 128, 62, 118, 0, 0, TAU); g.fill(); g.fillStyle = '#3a2370'; g.fillRect(125, 0, 6, 256); g.strokeStyle = '#4a2f12'; g.lineWidth = 3; for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(128 + s * 14, 176 + i * 11); g.lineTo(128 + s * (46 - i * 5), 170 + i * 11); g.stroke(); } g.beginPath(); g.moveTo(128 + s * 10, 96); g.quadraticCurveTo(128 + s * 50, 66, 128 + s * 82, 78); g.stroke(); g.beginPath(); g.moveTo(128 + s * 18, 132); g.quadraticCurveTo(128 + s * 44, 158, 128 + s * 74, 132); g.stroke(); } });
    within(g, C.num, (w, h) => { g.fillStyle = '#2a1d5e'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe2a0'; g.font = 'bold 50px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; NUM.forEach((s, i) => { g.fillText(s, (i + 0.5) * w / 12, h / 2 + 3, 72); }); });
    within(g, C.moon, (w) => { g.fillStyle = '#1b1248'; g.fillRect(0, 0, w, w); for (let i = 0; i < 40; i++) { g.fillStyle = '#fff'; g.fillRect(i * 61 % 256, i * 89 % 256, 2, 2); } g.fillStyle = '#ffe9b0'; g.beginPath(); g.arc(128, 128, 84, 0, TAU); g.fill(); g.fillStyle = '#e7c983'; for (const [x, y, r] of [[100, 100, 16], [150, 140, 22], [112, 164, 12], [156, 90, 9]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } });
    within(g, C.tail, (w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#6a4fe0'); q.addColorStop(0.35, '#3a2a8c'); q.addColorStop(1, '#231a55'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(190,160,255,.5)'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); for (let y = 0; y <= h; y += 12) g.lineTo(i * 64 + 14 * Math.sin(y / 34 + i), y); g.stroke(); } g.fillStyle = '#fff3cf'; for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(i * 131 % w, i * 71 % h, 1 + i % 3, 0, TAU); g.fill(); } g.strokeStyle = '#d9a441'; g.lineWidth = 12; g.strokeRect(0, -20, w, h + 14); });
  }),
  () => paper(1024, 1024, (g) => {
    const C = CELL[JEST], RED = '#c41636', BLACK = '#1b1820', GOLD = '#e9b03a', IVORY = '#f7efe0';
    within(g, C.cloth, (w, h) => { // diamonds; the front is at both ends of the picture, so red is his left side
      for (let i = -1; i < 9; i++) for (let j = -1; j < 9; j++) { const x = i * 64 + (j % 2 ? 32 : 0), y = j * 64, left = x < 256; shape(g, [[0, 1], [0.5, 0], [0, -1], [-0.5, 0]], x + 32, y + 32, 64, (i + 20) % 2 ? (left ? RED : BLACK) : left ? '#8e0f28' : '#33303c'); }
      g.strokeStyle = GOLD; g.lineWidth = 2; g.setLineDash([7, 6]); for (let i = -10; i < 20; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 256, 512); g.moveTo(i * 64, 0); g.lineTo(i * 64 - 256, 512); g.stroke(); } g.setLineDash([]); });
    within(g, C.mask, (w) => {
      const q = g.createRadialGradient(256, 220, 40, 256, 256, 330); q.addColorStop(0, '#fffaf0'); q.addColorStop(0.7, '#f1e6d2'); q.addColorStop(1, '#b9a48b'); g.fillStyle = q; g.fillRect(0, 0, w, w);
      for (const s of [-1, 1]) { const x = 256 + s * 100, c = s > 0 ? RED : BLACK; g.fillStyle = s > 0 ? 'rgba(196,22,54,.16)' : 'rgba(27,24,32,.13)'; g.beginPath(); g.ellipse(x, 214, 82, 62, 0, 0, TAU); g.fill(); shape(g, SUIT.d, x, 212, 2250, c); shape(g, SUIT.d, x, 212, 1250, '#120d14');
        shape(g, SUIT[s > 0 ? 'h' : 's'], 256 + s * 158, 318, 520, c); g.strokeStyle = c; g.lineWidth = 7; g.beginPath(); g.moveTo(x - s * 58, 82); g.quadraticCurveTo(x + s * 10, 26, x + s * 74, 92); g.stroke(); for (const y of [348, 372, 392]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, 6 - (y - 348) / 14, 0, TAU); g.fill(); } }
      shape(g, SUIT.c, 256, 66, 620, GOLD); g.fillStyle = '#d42a49'; g.beginPath(); g.ellipse(256, 292, 17, 13, 0, 0, TAU); g.fill();
      g.strokeStyle = BLACK; g.lineWidth = 9; g.beginPath(); g.moveTo(112, 352); g.quadraticCurveTo(256, 470, 400, 352); g.stroke(); for (const s of [-1, 1]) curl(g, 256 + s * 150, 342, 14, s > 0 ? PI : 0, -s);
      g.strokeStyle = 'rgba(70,50,40,.55)'; g.lineWidth = 2; for (const p of [[[330, 0], [344, 36], [326, 62], [352, 96], [346, 122]], [[60, 420], [96, 396], [100, 372], [130, 356]]]) { g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); } });
    within(g, C.stripe, (w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? IVORY : RED; g.fillRect(i * 32, 0, 32, h); g.fillStyle = GOLD; g.fillRect(i * 32 - 2, 0, 4, h); } });
    within(g, C.metal, (w, h) => engraved(g, w, h, 'rgba(110,60,6,.75)', 'rgba(255,255,255,.9)'));
    within(g, C.tail, (w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#25212b' : '#a5132e'; g.fillRect(i * 56, 0, 56, h); } for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) shape(g, SUIT[SUITS[(i + j) % 4]], i * 56 + 28, j * 70 + 40, 380, i % 2 ? '#c93550' : '#f0c25a'); g.strokeStyle = GOLD; g.lineWidth = 5; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 56, 0); g.lineTo(i * 56, h); g.stroke(); } g.lineWidth = 16; g.strokeRect(0, -20, w, h + 20); });
    within(g, C.red, (w, h) => { g.fillStyle = '#c41636'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(80,0,14,.5)'; g.lineWidth = 2; for (let i = -h; i < w; i += 9) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); } });
  }),
];

// ---------- Putting one together ----------
const flip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const n of ['position', 'normal', 'uv']) { const a = g.attributes[n], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const t = a.array[(i + 1) * s + k]; a.array[(i + 1) * s + k] = a.array[(i + 2) * s + k]; a.array[(i + 2) * s + k] = t; } if (n !== 'uv') for (let i = 0; i < a.count; i++) a.array[i * 3] *= -1; } return g; };

class Kit {
  constructor(which) { this.cell = CELL[which]; this.names = []; this.parts = []; this.side = 1; this.map = null; }
  bone(name) { let i = this.names.indexOf(name); if (i < 0) i = this.names.push(name) - 1; return i; }
  // look: { c: color, m: metal, r: roughness, g: glow, on: a cell of the picture, flat: lay the picture on it from the front, sway, fade: how much it dissolves at the end }
  add(bone, geo, look, p = [0, 0, 0], r = [0, 0, 0], s = 1) {
    if (detail < 0.3) { geo.computeBoundingSphere(); if (geo.boundingSphere.radius * (Array.isArray(s) ? 1 : s) < (bone === 'fist0' ? 0.021 : 0.042)) return this.bone(bone); } // (too small to see from there)
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const pos = g.attributes.position, uv = g.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2), n = pos.count, cell = this.cell[look.on ?? 'white'], L = { m: 0, r: 0.6, g: 0, sway: 0, fade: 0, ...look };
    g.computeBoundingBox(); const b = g.boundingBox, w = V().subVectors(b.max, b.min), out = new Float32Array(n * 2), color = new THREE.Color(L.c ?? '#ffffff'), col = new Float32Array(n * 3), fin = new Float32Array(n * 4), fade = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let u = uv.getX(i), v = uv.getY(i);
      if (L.flat) { u = (pos.getX(i) - b.min.x) / w.x; v = (pos.getY(i) - b.min.y) / w.y; if (L.flat < 0) u = 1 - u; }
      if (L.times) { u = u * L.times[0] % 1.0001; v = v * L.times[1] % 1.0001; }
      if (L.part) u = (L.part[0] + 0.04 + u * 0.92) / L.part[1];
      out[i * 2] = (cell[0] + 2 + u * (cell[2] - 4)) / 1024; out[i * 2 + 1] = 1 - (cell[1] + 2 + (1 - v) * (cell[3] - 4)) / 1024;
      col.set([color.r, color.g, color.b], i * 3);
      const down = (b.max.y - pos.getY(i)) / Math.max(w.y, 1e-4);
      fin.set([L.m, L.r, L.g, L.sway * down * down], i * 4); fade[i] = L.fade * Math.max(0, down - 0.25) / 0.75;
    }
    g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(out, 2));
    g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), Array.isArray(s) ? V(...s) : V(s, s, s)));
    if (this.side < 0) g = flip(g);
    this.parts.push({ g, col, fin, fade, bone: this.bone(bone) });
  }
  build() {
    const total = this.parts.reduce((n, p) => n + p.g.attributes.position.count, 0), A = { position: 3, normal: 3, uv: 2, color: 3, fin: 4, fade: 1, skinIndex: 4, skinWeight: 4 }, arr = {}, G = new THREE.BufferGeometry();
    for (const [k, s] of Object.entries(A)) arr[k] = k === 'skinIndex' ? new Uint8Array(total * s) : new Float32Array(total * s);
    let o = 0; for (const p of this.parts) { const n = p.g.attributes.position.count; for (const k of ['position', 'normal', 'uv']) arr[k].set(p.g.attributes[k].array, o * A[k]); arr.color.set(p.col, o * 3); arr.fin.set(p.fin, o * 4); arr.fade.set(p.fade, o); for (let i = 0; i < n; i++) { arr.skinIndex[(o + i) * 4] = p.bone; arr.skinWeight[(o + i) * 4] = 1; } o += n; }
    for (const [k, s] of Object.entries(A)) G.setAttribute(k, new THREE.BufferAttribute(arr[k], s));
    G.boundingSphere = new THREE.Sphere(V(), 3);
    return G;
  }
}

// A hand, pointing along -Z with its back up. Every finger has its joints. dress(bone) adds what's on the back of it.
function hands(K, i, k, skin, joint, tip) {
  const seg = (b, len, w, p, r, look) => K.add(b, loft([[0, w * 0.42, w * 0.42], [len * 0.12, w * 0.52, w * 0.5], [len * 0.5, w * 0.47, w * 0.46], [len * 0.9, w * 0.5, w * 0.48], [len, w * 0.36, w * 0.36]], { n: 8, smooth: 1, square: 3 }).rotateX(-PI / 2), look, p, r, k);
  for (const open of [0, 1]) {
    const b = (open ? 'open' : 'fist') + i, s3 = (a) => a.map((v) => v * k);
    K.add(b, loft([[-0.05, 0.04, 0.032], [-0.03, 0.05, 0.04], [0.02, 0.06, 0.043], [0.05, 0.058, 0.04], [0.062, 0.05, 0.03]], { n: 16, smooth: 2, square: 3.4 }).rotateX(-PI / 2), skin, s3([0, 0, 0.02]), [0, 0, 0], k);
    for (let f = 0; f < 4; f++) {
      const x = (f - 1.5) * 0.029, l = [0.92, 1, 0.97, 0.82][f], w = 0.03, y = 0.016 - Math.abs(f - 1.4) * 0.003;
      K.add(b, ball(0.0165, 8), joint, s3([x, y + 0.007, -0.045]), [0, 0, 0], k);
      if (open) { const a = -(f - 1.5) * 0.13; let z = -0.045, h = y; const sx = -Math.sin(a), dir = [-0.12, -0.32, -0.6], len = [0.05, 0.038, 0.03]; let X = x; dir.forEach((d, j) => { seg(b, len[j] * l, w * (1 - j * 0.1), s3([X, h, z]), [d, a, 0], j === 2 ? tip : skin); X += sx * len[j] * l; z -= Math.cos(d) * len[j] * l; h += Math.sin(d) * len[j] * l; if (j < 2) K.add(b, ball(0.0145 - j * 0.001, 7), joint, s3([X, h, z]), [0, 0, 0], k); });
      } else { seg(b, 0.042 * l, w, s3([x, y, -0.045]), [-0.25, 0, 0], skin); K.add(b, ball(0.0155, 7), joint, s3([x, y - 0.012, -0.045 - 0.042 * l]), [0, 0, 0], k); seg(b, 0.04 * l, w * 0.97, s3([x, y - 0.012, -0.045 - 0.042 * l]), [-1.75, 0, 0], skin); seg(b, 0.032 * l, w * 0.92, s3([x, y - 0.05, -0.04 - 0.036 * l]), [-3.25, 0, 0], tip); }
    }
    if (open) { seg(b, 0.05, 0.034, s3([-0.045, -0.004, 0.02]), [-0.2, 0.95, 0], skin); seg(b, 0.04, 0.03, s3([-0.085, -0.014, -0.01]), [-0.3, 0.55, 0], tip); }
    else { seg(b, 0.052, 0.034, s3([-0.048, -0.02, 0.015]), [-0.15, 0.1, 0], skin); seg(b, 0.045, 0.031, s3([-0.052, -0.03, -0.035]), [-0.3, -1.1, 0], tip); }
  }
}

function toll(K) {
  const night = { c: '#4a3aa0', r: 0.75 }, cloth = { on: 'cloth', r: 0.8, g: 0.1 }, deep = { c: '#1b1340', r: 0.7 }, brass = { c: '#e0a53c', m: 1, r: 0.28 }, carved = { c: '#e8b049', m: 1, r: 0.32, on: 'metal' }, dark = { c: '#7a5220', m: 1, r: 0.45 }, silver = { c: '#c9c6e6', m: 1, r: 0.25 }, violet = { c: '#b79bff', g: 1.6 }, ink = { c: '#140c30', r: 0.4 };
  // Body: a coat over a brass cage with clockwork in it
  K.add('body', loft([[-0.06, 0.1, 0.085], [0.0, 0.135, 0.11], [0.08, 0.175, 0.135], [0.16, 0.19, 0.14], [0.215, 0.15, 0.115], [0.25, 0.07, 0.07]], { n: 40 }), { ...cloth, times: [3, 1] });
  for (const s of [-1, 1]) { // lapels with a brass edge
    K.add('body', plate([[0, 0.12], [0.075, 0.1], [0.11, 0.02], [0.05, -0.08], [0.0, -0.12], [0.03, 0]], 0.012, 0.004), brass, [s * 0.085, 0.09, -0.108], [0, s > 0 ? -0.35 : PI + 0.35, 0]);
    K.add('body', plate([[0.008, 0.105], [0.068, 0.088], [0.1, 0.018], [0.05, -0.064], [0.012, -0.098], [0.038, 0]], 0.016, 0.003), night, [s * 0.086, 0.09, -0.111], [0, s > 0 ? -0.35 : PI + 0.35, 0]);
  }
  K.add('body', loft([[-0.065, 0.104, 0.09], [-0.045, 0.112, 0.097]], { n: 32, smooth: 1 }), carved);
  K.add('body', loft([[-0.27, 0.074, 0.068], [-0.245, 0.082, 0.075]], { n: 32, smooth: 1 }), carved);
  for (let i = 0; i < 9; i++) { const a = (i + 0.5) / 9 * TAU, x = Math.sin(a), z = -Math.cos(a); K.add('body', tube([[x * 0.102, -0.05, z * 0.088], [x * 0.108, -0.12, z * 0.096], [x * 0.09, -0.2, z * 0.082], [x * 0.076, -0.265, z * 0.07]], 0.0065, 12, 6), brass); }
  K.add('body', new THREE.CylinderGeometry(0.012, 0.012, 0.2, 10), silver, [0, -0.155, 0.02]);
  K.add('gearA', gear(0.062, 16), brass); K.add('gearA', gear(0.026, 9, 0.024, 0), silver); K.add('gearB', gear(0.044, 12), { ...brass, c: '#c77f3a' }); K.add('gearC', gear(0.036, 10), silver); K.add('gearC', gear(0.058, 18, 0.008), dark, [0, 0, 0.018]);
  K.add('body', ball(0.03, 14), { ...violet, g: 2 }, [0, -0.155, 0.045]); // the light inside
  // The big clock
  K.add('body', lathe([[0.1, -0.012], [0.126, -0.012], [0.134, 0], [0.13, 0.014], [0.122, 0.018], [0.118, 0.028], [0.11, 0.028], [0.106, 0.012]], 48).rotateX(-PI / 2), brass, [0, 0.075, -0.142]);
  K.add('body', new THREE.CircleGeometry(0.108, 48).rotateY(PI), { on: 'face', r: 0.35, g: 0.55 }, [0, 0.075, -0.157]);
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; K.add('body', ball(0.0052, 7), i % 2 ? silver : violet, [Math.sin(a) * 0.126, 0.075 + Math.cos(a) * 0.126, -0.163]); }
  K.add('body', lathe([[0.012, 0], [0.018, 0], [0.018, 0.02], [0.022, 0.024], [0.022, 0.036], [0, 0.038]], 14), carved, [0, 0.2, -0.15]); K.add('body', ring(0.024, 0.0045, 20, 6), brass, [0, 0.252, -0.15]);
  K.add('hour', plate([[-0.004, -0.012], [-0.0045, 0.03], [-0.012, 0.04], [0, 0.062], [0.012, 0.04], [0.0045, 0.03], [0.004, -0.012]], 0.002, 0.001), ink); K.add('minute', plate([[-0.003, -0.016], [-0.0035, 0.058], [-0.008, 0.066], [0, 0.09], [0.008, 0.066], [0.0035, 0.058], [0.003, -0.016]], 0.002, 0.001), ink);
  K.add('second', plate([[-0.0014, -0.03], [-0.0012, 0.096], [0.0012, 0.096], [0.0014, -0.03]], 0.001, 0.0008), { c: '#ff5470', g: 1 }); K.add('second', disc(0.007, 0.006, 12), brass);
  // Shoulders: four plates each, with a little bell under it
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++) K.add('body', loft([[0, 0.075 - j * 0.006, 0.085 - j * 0.006], [0.012, 0.078 - j * 0.006, 0.09 - j * 0.006], [0.04, 0.062, 0.074], [0.062, 0.03, 0.04]], { n: 22, smooth: 2, square: 2.6 }), j % 2 ? { ...night, r: 0.45, m: 0.3 } : carved, [s * (0.2 + j * 0.013), 0.17 - j * 0.026, 0], [0, 0, s * (-0.5 - j * 0.16)]);
    K.add('body', plate([[-0.02, -0.02], [0.02, -0.02], [0.012, 0.05], [0.0, 0.15], [-0.012, 0.05]], 0.014, 0.005), brass, [s * 0.235, 0.205, 0.005], [0, 0, s * -0.95]); K.add('body', ball(0.012, 10), violet, [s * 0.205, 0.228, -0.04]);
    for (let j = 0; j < 5; j++) K.add('body', ball(0.006, 7), silver, [s * (0.16 + j * 0.022), 0.225 - j * 0.012 - j * j * 0.002, -0.068]);
    K.add('body', ring(0.012, 0.003, 14, 5), brass, [s * 0.262, 0.07, -0.075]); K.add('body', lathe([[0.004, 0.04], [0.014, 0.036], [0.02, 0.018], [0.03, 0], [0.026, -0.003]], 18), brass, [s * 0.262, 0.018, -0.075]); K.add('body', ball(0.008, 8), dark, [s * 0.262, 0.013, -0.075]);
  }
  // Chain and pocket watch
  for (let j = 0; j < 15; j++) { const f = j / 14, x = -0.115 + f * 0.2, y = -0.04 - Math.sin(f * PI) * 0.07; K.add('body', ring(0.0085, 0.0026, 10, 5), brass, [x, y, -0.106 - 0.012 * Math.sin(f * PI)], [j % 2 ? 0 : 1.3, 0, f * 2 - 1]); }
  K.add('body', lathe([[0, -0.008], [0.026, -0.007], [0.031, 0], [0.026, 0.007], [0.022, 0.007]], 26).rotateX(-PI / 2), brass, [0.092, -0.09, -0.112]); K.add('body', new THREE.CircleGeometry(0.023, 24).rotateY(PI), { on: 'moon', r: 0.4, g: 0.5 }, [0.092, -0.09, -0.1205]);
  // Collar and neck
  K.add('body', loft([[0.21, 0.09, 0.085], [0.25, 0.1, 0.095, 0, 0.012], [0.31, 0.125, 0.115, 0, 0.03]], { n: 32 }), { ...cloth, times: [3, 1] }); K.add('body', loft([[0.306, 0.127, 0.117, 0, 0.03], [0.316, 0.127, 0.117, 0, 0.031]], { n: 32, smooth: 1 }), brass);
  // Head: a hood, a face of brass cut down the middle, and clockwork behind the ears
  K.add('head', loft([[-0.15, 0.06, 0.06], [-0.08, 0.095, 0.095], [0.02, 0.112, 0.118], [0.09, 0.095, 0.108, 0, 0.01], [0.145, 0.05, 0.066, 0, 0.035], [0.175, 0.012, 0.018, 0, 0.07]], { n: 32 }), { ...deep, on: 'white' });
  for (const s of [-1, 1]) { K.add('head', tube([[s * 0.018, 0.148, -0.05], [s * 0.075, 0.1, -0.088], [s * 0.098, 0.01, -0.082], [s * 0.076, -0.085, -0.07], [s * 0.02, -0.138, -0.052]], 0.008, 26, 8), brass); K.add('head', gear(0.03, 11, 0.008), silver, [s * 0.113, 0.01, 0.0], [0, PI / 2, 0]); K.add('head', gear(0.018, 8, 0.008, 0), brass, [s * 0.112, 0.048, 0.022], [0, PI / 2, 0]); }
  { const g = loft([[-0.128, 0.014, 0.02], [-0.09, 0.045, 0.04], [-0.02, 0.073, 0.052], [0.05, 0.08, 0.05], [0.1, 0.056, 0.036], [0.135, 0.012, 0.014]], { n: 36, square: 2 }), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) * 0.1); K.add('head', g, { ...brass, on: 'mask', flat: -1, r: 0.34 }, [0, 0, -0.082]); }
  K.add('head', plate([[0, 0.16], [0.008, 0.09], [0.006, -0.02], [0, -0.05], [-0.006, -0.02], [-0.008, 0.09]], 0.01, 0.004), silver, [0, -0.03, -0.131], [-0.06, 0, 0], 0.85);
  for (const s of [-1, 1]) { K.add('head', plate(mirEye(), 0.004, 0.002), ink, [s * 0.038, 0.022, -0.1335], [0, s > 0 ? PI + 0.28 : 0.28 * -1, 0]); K.add('head', plate(mirEye(0.72), 0.004, 0.002), { ...violet, g: 2.4 }, [s * 0.038, 0.022, -0.137], [0, s > 0 ? PI + 0.28 : -0.28, 0]); }
  K.add('head', plate([[0, 0.026], [0.012, 0], [0, -0.026], [-0.012, 0]], 0.006, 0.004), violet, [0, 0.092, -0.138]);
  // Halo: a clock without hands, and a second ring that turns the other way
  K.add('halo', lathe([[0.268, -0.008], [0.312, -0.008], [0.318, 0], [0.312, 0.008], [0.268, 0.008], [0.262, 0], [0.268, -0.008]], 72).rotateX(PI / 2), brass); for (const r of [0.262, 0.318]) K.add('halo', ring(r, 0.005, 72, 6), silver);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, big = i % 3 === 0, x = -Math.sin(a), y = Math.cos(a); K.add('halo', box(0.056, 0.04, 0.026, 0.004), { on: 'num', part: [i, 12], flat: -1, r: 0.4, g: 0.6 }, [x * 0.29, y * 0.29, 0], [0, 0, a]); K.add('halo', plate([[-0.016, 0], [-0.006, 0.03], [0, big ? 0.13 : 0.06], [0.006, 0.03], [0.016, 0]], 0.01, 0.004), big ? violet : carved, [x * 0.318, y * 0.318, 0], [0, 0, a]); for (const o of [-0.13, 0.13]) K.add('halo', ball(0.007, 7), violet, [-Math.sin(a + o) * 0.29, Math.cos(a + o) * 0.29, -0.01]); }
  K.add('halo2', ring(0.222, 0.0035, 60, 5), violet); K.add('halo2', ring(0.205, 0.0025, 60, 5), brass); for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; K.add('halo2', box(0.0032, i % 5 ? 0.014 : 0.03, 0.004, 0.001), i % 5 ? brass : violet, [Math.sin(a) * 0.222, Math.cos(a) * 0.222, 0], [0, 0, -a]); }
  // Coat tails, the ghostly end, and a pendulum
  for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.52; K.add('body', strip(0.42 + 0.05 * (i % 2), 0.085, 0.12, 0.07, 0.02, 0.1), { on: 'tail', r: 0.8, g: 0.12, sway: 0.09, times: [1, 1] }, [Math.sin(a) * 0.105, -0.05, Math.cos(a) * 0.092], [0, a, 0]); }
  K.add('body', loft([[-0.255, 0.075, 0.07], [-0.36, 0.085, 0.08, 0.01, 0.02], [-0.5, 0.07, 0.065, 0.035, 0.06], [-0.66, 0.045, 0.04, 0.01, 0.1], [-0.84, 0.012, 0.012, -0.04, 0.09]], { n: 26, pleat: [7, 0.09], smooth: 7 }), { on: 'tail', r: 0.8, g: 0.35, sway: 0.13, fade: 0.95, times: [2, 1] });
  K.add('pendulum', new THREE.CylinderGeometry(0.004, 0.004, 0.24, 8), silver, [0, -0.12, 0]); K.add('pendulum', lathe([[0, -0.009], [0.03, -0.008], [0.038, 0], [0.03, 0.008], [0, 0.011]], 28).rotateX(-PI / 2), brass, [0, -0.25, 0]); K.add('pendulum', disc(0.02, 0.026), violet, [0, -0.25, 0]);
  for (const i of [0, 1]) arm(K, i, i ? 1 : -1, 1, { upper: { ...cloth, times: [2, 1] }, cuff: carved, fore: { ...deep, m: 0.4, r: 0.4 }, trim: brass, joint: brass, skin: { c: '#43339a', r: 0.55, m: 0.15 }, tip: { ...brass, r: 0.35 } }, (b, k) => {
    K.add(b, lathe([[0.03, 0], [0.038, 0.002], [0.04, 0.008], [0.034, 0.013], [0.031, 0.01]], 26), brass, [0, 0.04 * k, 0.015 * k], [0, 0, 0], k); K.add(b, new THREE.CircleGeometry(0.031, 26).rotateX(-PI / 2).rotateY(PI), { on: 'face', r: 0.4, g: 0.7 }, [0, 0.0495 * k, 0.015 * k], [0, 0, 0], k);
  });
}
const mirEye = (k = 1) => [[-0.03 * k, -0.002], [-0.012, 0.012 * k], [0.03 * k, 0.018 * k], [0.026 * k, -0.001], [0.002, -0.012 * k]];

// One arm: bones upper{i} and fore{i} are 0.3 long along +Z
function arm(K, i, side, k, L, dress, puff = false) {
  K.side = side; const u = 'upper' + i, f = 'fore' + i, H = 1.2 * k, along = (g) => g.rotateX(PI / 2);
  K.add(u, along(loft(puff ? [[-0.02, 0.05, 0.05], [0.03, 0.085, 0.085], [0.09, 0.09, 0.09], [0.13, 0.05, 0.05]] : [[-0.01, 0.055, 0.055], [0.04, 0.066, 0.066], [0.13, 0.058, 0.058], [0.24, 0.05, 0.05], [0.28, 0.046, 0.046]], { n: 24, pleat: puff ? [10, 0.09] : [6, 0.035] })), L.upper);
  if (puff) { K.add(u, along(loft([[0.12, 0.05, 0.05], [0.2, 0.046, 0.046], [0.285, 0.042, 0.042]], { n: 20 })), L.under); for (let j = 0; j < 3; j++) K.add(u, plate(SUIT.d, 0.006, 0.003), L.trim, [0, 0.048 - j * 0.002, 0.15 + j * 0.05], [-PI / 2, 0, 0], 0.4); }
  for (const z of puff ? [0.128, 0.278] : [0.15, 0.175, 0.272]) K.add(u, ring(puff ? 0.05 : 0.056, 0.0065, 26, 7), L.trim, [0, 0, z]);
  K.add(f, ball(0.048, 16), L.joint); for (const s of [-1, 1]) { K.add(f, disc(0.03, 0.012, 20), L.cuff, [s * 0.047, 0, 0], [0, PI / 2, 0]); K.add(f, disc(0.012, 0.022, 10), L.trim, [s * 0.047, 0, 0], [0, PI / 2, 0]); }
  K.add(f, along(loft([[0.02, 0.04, 0.04], [0.07, 0.056, 0.054], [0.16, 0.052, 0.05], [0.27, 0.038, 0.038]], { n: 24 })), L.fore);
  for (let j = 0; j < 3; j++) K.add(f, plate(mir([[0, 0.05], [0.032, 0.036], [0.036, -0.03], [0, -0.052]]), 0.008, 0.005), j % 2 ? L.trim : L.cuff, [0, 0.055 - j * 0.004, 0.085 + j * 0.062], [-PI / 2 + 0.06, 0, 0], 1 - j * 0.08); // plates on top
  K.add(f, along(lathe([[0.043, 0], [0.056, 0.004], [0.06, 0.02], [0.055, 0.036], [0.062, 0.044], [0.05, 0.05]], 28)), L.cuff, [0, 0, 0.245]);
  for (let j = 0; j < 8; j++) { const a = j / 8 * TAU; K.add(f, ball(0.0055, 6), L.trim, [Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.265]); }
  hands(K, i, H, L.skin, L.joint, L.tip); for (const b of ['fist' + i, 'open' + i]) dress(b, H);
  K.side = 1;
}

function jest(K) {
  const cloth = { on: 'cloth', r: 0.75, g: 0.08 }, red = { on: 'red', r: 0.7, g: 0.06 }, black = { c: '#242029', r: 0.6 }, ivory = { c: '#f6efe2', r: 0.5, g: 0.05 }, gold = { c: '#f0b23a', m: 1, r: 0.26 }, carved = { c: '#f0b23a', m: 1, r: 0.32, on: 'metal' }, stripe = { on: 'stripe', r: 0.7, g: 0.06 }, hot = { c: '#ff3458', g: 2.2 }, pale = { c: '#fff2e0', g: 1.5 };
  const suit = (b, s, look, p, r, k = 1) => K.add(b, plate(SUIT[s], 0.01, 0.004), look, p, r, k), bell = (b, p, k = 1) => { const g = [[0, 0.03], [0.012, 0.028], [0.026, 0.014], [0.029, 0], [0.025, -0.013], [0.012, -0.026], [0, -0.028]]; K.add(b, lathe(g, 18), gold, p, [0, 0, 0], k); K.add(b, ring(0.0288, 0.0028, 20, 5).rotateX(PI / 2), carved, p, [0, 0, 0], k); K.add(b, box(0.03, 0.005, 0.03, 0.001), black, [p[0], p[1] - 0.018 * k, p[2] - 0.012 * k], [0, 0, 0], k); K.add(b, ring(0.007, 0.002, 10, 5), gold, [p[0], p[1] + 0.034 * k, p[2]], [0, 0, 0], k); };
  K.add('body', loft([[-0.28, 0.085, 0.08], [-0.2, 0.09, 0.082], [-0.1, 0.115, 0.1], [0.02, 0.165, 0.13], [0.13, 0.182, 0.137], [0.2, 0.14, 0.11], [0.245, 0.065, 0.065]], { n: 44 }), cloth);
  // A corset front, laced, with a suit for every button
  K.add('body', plate(mir([[0, 0.13], [0.05, 0.145], [0.07, 0.08], [0.04, -0.12], [0, -0.17]]), 0.012, 0.006), gold, [0, 0.045, -0.124], [-0.15, 0, 0]); K.add('body', plate(mir([[0, 0.12], [0.044, 0.133], [0.062, 0.076], [0.034, -0.112], [0, -0.155]]), 0.018, 0.004), black, [0, 0.045, -0.127], [-0.15, 0, 0]);
  for (let j = 0; j < 6; j++) for (const s of [-1, 1]) K.add('body', tube([[s * (0.05 - j * 0.004), 0.135 - j * 0.042, -0.148 + j * 0.0072], [0, 0.118 - j * 0.042, -0.152 + j * 0.0072], [-s * (0.047 - j * 0.004), 0.1 - j * 0.042, -0.144 + j * 0.0072]], 0.0026, 6, 5), ivory);
  SUITS.forEach((s, j) => suit('body', s, s === 'h' || s === 'd' ? { c: '#ff3858', g: 0.7, r: 0.3 } : gold, [0, 0.145 - j * 0.068, -0.158 + j * 0.012], [0.17, PI, 0], 0.42 - j * 0.02));
  // Ruff: two rows of pleats
  for (const [y, r, d, look] of [[0.235, 0.15, 0.2, ivory], [0.262, 0.125, 0.22, { ...ivory, c: '#e9dcc4' }]]) { K.add('body', loft([[y + 0.012, 0.055, 0.055], [y + 0.008, r * 0.75, r * 0.72], [y - 0.012, r, r * 0.94]], { n: 144, square: 2, pleat: [18, d * 0.35], smooth: 3 }), look); K.add('body', loft([[y - 0.0135, r, r * 0.94], [y - 0.0095, r * 1.005, r * 0.945]], { n: 144, square: 2, pleat: [18, d * 0.35], smooth: 1 }), gold); }
  // Epaulettes for the upper arms, and a brooch on each
  for (const s of [-1, 1]) { K.add('body', loft([[0, 0.07, 0.08], [0.02, 0.074, 0.084], [0.05, 0.05, 0.06], [0.066, 0.012, 0.016]], { n: 26, smooth: 3 }), s > 0 ? black : red, [s * 0.178, 0.165, 0], [0, 0, s * -0.55]); K.add('body', ring(0.076, 0.007, 30, 7).rotateX(PI / 2).scale(1, 1, 1.12), carved, [s * 0.18, 0.168, 0], [0, 0, s * -0.55]); suit('body', s > 0 ? 'h' : 's', s > 0 ? hot : gold, [s * 0.215, 0.198, -0.055], [-0.7, PI, 0], 0.55); for (let j = 0; j < 7; j++) { const a = (j - 3) * 0.42; K.add('body', new THREE.ConeGeometry(0.0075, 0.045, 7), gold, [s * (0.186 + 0.062 * Math.cos(a)), 0.125 - 0.03 * Math.cos(a), 0.084 * Math.sin(a)], [PI, 0, 0]); } }
  // Belt with the four suits, and a skirt of pointed panels, each with its bell
  K.add('body', loft([[-0.245, 0.098, 0.092], [-0.235, 0.104, 0.097], [-0.2, 0.104, 0.097], [-0.19, 0.098, 0.091]], { n: 36, smooth: 1 }), black); for (const y of [-0.243, -0.193]) K.add('body', loft([[y - 0.004, 0.104, 0.097], [y + 0.004, 0.104, 0.097]], { n: 36, smooth: 1 }), gold);
  for (let j = 0; j < 8; j++) { const a = j / 8 * TAU, x = Math.sin(a) * 0.107, z = -Math.cos(a) * 0.1; K.add('body', disc(0.021, 0.008, 18), carved, [x, -0.218, z], [0, PI - a, 0]); suit('body', SUITS[j % 4], SUITS[j % 4] === 's' || SUITS[j % 4] === 'c' ? black : hot, [x * 1.05, -0.218, z * 1.05], [0, -a + PI, 0], 0.27); }
  for (let j = 0; j < 10; j++) { const a = (j + 0.5) / 10 * TAU, out = j % 2 ? 0.045 : 0.1; K.add('body', strip(0.2 + (j % 2) * 0.09, 0.07, 0.1, 0.08, 0.015, out), { ...(j % 2 ? { on: 'red' } : { on: 'tail', part: [0, 1] }), r: 0.75, g: 0.08, sway: 0.05 }, [Math.sin(a) * 0.1, -0.235, -Math.cos(a) * 0.093], [0, PI - a, 0]); }
  K.add('body', loft([[-0.25, 0.08, 0.075], [-0.36, 0.09, 0.084, -0.01, 0.02], [-0.5, 0.074, 0.07, -0.04, 0.06], [-0.66, 0.047, 0.043, -0.02, 0.1], [-0.84, 0.012, 0.012, 0.04, 0.09]], { n: 28, pleat: [8, 0.08], smooth: 7 }), { on: 'tail', r: 0.75, g: 0.3, sway: 0.13, fade: 0.95 });
  // Head: a porcelain mask with a jaw of its own
  K.add('head', loft([[-0.11, 0.055, 0.06], [-0.04, 0.095, 0.1], [0.04, 0.105, 0.108], [0.1, 0.085, 0.09]], { n: 32 }), black, [0, 0, 0.02]);
  { const cut = -0.056, half = (from, to) => { const R = [[-0.13, 0.02, 0.026], [-0.1, 0.05, 0.05], [-0.04, 0.086, 0.067], [0.03, 0.099, 0.07], [0.085, 0.086, 0.056], [0.112, 0.05, 0.036]], at = (y) => { let i = 0; while (i < R.length - 2 && R[i + 1][0] < y) i++; const f = (y - R[i][0]) / (R[i + 1][0] - R[i][0]); return [y, R[i][1] + (R[i + 1][1] - R[i][1]) * f, R[i][2] + (R[i + 1][2] - R[i][2]) * f]; }; const ys = [from, ...R.map((r) => r[0]).filter((y) => y > from + 0.004 && y < to - 0.004), to], g = loft(ys.map(at), { n: 44, square: 2.1, smooth: 4 }), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { uv.setXY(i, 0.5 - p.getX(i) / 0.206, (p.getY(i) + 0.13) / 0.242); if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) * 0.1); } return g; };
    const china = { on: 'mask', r: 0.22, g: 0.12 }; K.add('head', half(cut, 0.112), china, [0, 0, -0.07]); K.add('jaw', half(-0.13, cut), china, [0, 0.03, -0.045]); // (the jaw hangs from its own bone, at y -0.03, z -0.025)
    K.add('head', loft([[-0.07, 0.066, 0.05], [-0.03, 0.074, 0.055]], { n: 24, smooth: 1 }), { c: '#2a0410', g: 0.25 }, [0, 0, -0.06]);
    for (let j = 0; j < 9; j++) { const a = (j - 4) * 0.24, x = Math.sin(a) * 0.072, z = -Math.cos(a) * 0.052; K.add('head', new THREE.ConeGeometry(0.0085, 0.026, 6), ivory, [x, cut - 0.011, z - 0.073], [PI, 0, 0]); if (j < 8) K.add('jaw', new THREE.ConeGeometry(0.008, 0.022, 6), ivory, [Math.sin(a + 0.12) * 0.066, cut + 0.036, -Math.cos(a + 0.12) * 0.046 - 0.047]); } }
  for (const s of [-1, 1]) { K.add('head', ball(0.0125, 12), s > 0 ? hot : pale, [s * 0.041, 0.026, -0.1315]); K.add('head', tube([[s * 0.098, 0.05, -0.07], [s * 0.102, -0.01, -0.062], [s * 0.08, -0.07, -0.07]], 0.006, 14, 7), gold); }
  // Cap: a gold band and three stuffed horns, each with a bell that swings
  K.add('head', loft([[0.07, 0.108, 0.112, 0, 0.015], [0.082, 0.114, 0.118, 0, 0.015], [0.105, 0.112, 0.116, 0, 0.015], [0.115, 0.104, 0.108, 0, 0.015]], { n: 36, smooth: 2 }), carved); for (let j = 0; j < 7; j++) { const a = (j - 3) * 0.4; suit('head', SUITS[(j + 3) % 4], j % 2 ? black : hot, [Math.sin(a) * 0.119, 0.094, 0.015 - Math.cos(a) * 0.122], [0, PI - a, 0], 0.3); }
  K.add('head', loft([[0.11, 0.1, 0.104, 0, 0.015], [0.15, 0.085, 0.09, 0, 0.02], [0.175, 0.03, 0.03, 0, 0.02]], { n: 28 }), { ...red });
  [[-1, black, 'hornL'], [1, red, 'hornR'], [0, { ...stripe, times: [2, 1] }, 'hornM']].forEach(([s, look, b]) => {
    const pts = s ? [[0, -0.02, 0], [s * 0.07, 0.085, 0.01], [s * 0.17, 0.11, 0.01], [s * 0.245, 0.03, 0.0], [s * 0.255, -0.05, -0.01]] : [[0, -0.03, 0], [0, 0.1, 0.03], [0, 0.13, 0.13], [0, 0.05, 0.215], [0, -0.03, 0.225]], cv = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), g = new THREE.TubeGeometry(cv, 34, 1, 18), p = g.attributes.position;
    for (let i = 0; i <= 34; i++) { const c = cv.getPointAt(i / 34), r = (0.066 * (1 - i / 34 * 0.8)) * (1 + 0.05 * Math.sin(i * 1.5)); for (let q = 0; q <= 18; q++) { const o = i * 19 + q; p.setXYZ(o, c.x + (p.getX(o) - c.x) * r, c.y + (p.getY(o) - c.y) * r, c.z + (p.getZ(o) - c.z) * r); } }
    g.computeVertexNormals(); K.add(b, g, look); for (const f of [0.35, 0.68]) { const c = cv.getPointAt(f), t = cv.getTangentAt(f), q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), t), 'YXZ'); K.add(b, ring(0.066 * (1 - f * 0.8) + 0.003, 0.005, 24, 6), gold, c.toArray(), [q.x, q.y, q.z]); }
    const e = pts.at(-1); bell(b, [e[0], e[1] - 0.034, e[2]], 1.15);
  });
  // Four arms, a suit on every glove
  ['h', 's', 'c', 'd'].forEach((q, i) => { const side = i % 2 ? -1 : 1, isRed = q === 'h' || q === 'd'; arm(K, i, side, i < 2 ? 1 : 0.92, { upper: { ...(isRed ? stripe : { ...black }), times: [2, 1] }, under: ivory, cuff: carved, fore: isRed ? red : black, trim: gold, joint: gold, skin: ivory, tip: { c: '#fffaf0', r: 0.4, g: 0.05 } }, (b, k) => { K.add(b, plate(SUIT[q], 0.006, 0.003), isRed ? { c: '#e31b40', r: 0.3, g: 0.5 } : { c: '#17141c', r: 0.3 }, [0, 0.045 * k, 0.012 * k], [-PI / 2, 0, 0], 0.62 * k); K.add(b, loft([[0, 0.045, 0.045], [0.02, 0.075, 0.075]], { n: 60, pleat: [12, 0.08], smooth: 2 }).rotateX(PI / 2), ivory, [0, 0, 0.055 * k], [0, 0, 0], k); }, true); });
}

const KITS = [];
export function kit(which) {
  if (KITS[which]) return KITS[which];
  const make = (d) => { detail = d; const K = new Kit(which); (which ? jest : toll)(K); return K; };
  const small = make(0.16), far = small.build(), K = make(0.62), geo = K.build();
  // One fist by itself, for the punches that come too fast to see
  const F = new Kit(which); F.parts = small.parts.filter((p) => small.names[p.bone] === 'fist0').map((p) => ({ ...p, bone: 0 }));
  return KITS[which] = { geo, far, names: K.names, map: ATLAS[which](), fist: F.build(), triangles: [geo, far].map((g) => g.attributes.position.count / 3) };
}

// ---------- How it's drawn ----------
const BITS = `
attribute vec4 fin; attribute float fade; uniform float time; varying vec4 vFin; varying vec3 vAt;
`;
const BODY_VS = `#include <begin_vertex>
  vFin = vec4(fin.xyz, fade); vAt = position;
  transformed += fin.w * vec3(sin(time * 2.1 + position.y * 9.0 + position.x * 5.0), 0.25 * sin(time * 2.9 + position.x * 14.0), cos(time * 1.7 + position.y * 7.0 + position.z * 6.0));`;
const LOSE = `
  { vec3 q = vAt * 46.0 + vec3(0.0, time * 1.5, 0.0); float n = 0.5 + 0.25 * (sin(q.x + sin(q.z * 1.3)) + sin(q.y * 1.1 + sin(q.x * 0.7 + q.z)));
    if (n < vFin.w + (1.0 - here) * 1.02) discard; }`;
function material(which, map, u, ghost, depth) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide, transparent: ghost, depthWrite: !ghost || depth, colorWrite: !depth });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { time, rimC: { value: RIM[which] } });
    s.vertexShader = BITS + s.vertexShader.replace('#include <begin_vertex>', BODY_VS);
    s.fragmentShader = 'uniform float time, here, ghost, heat; uniform vec3 rimC; varying vec4 vFin; varying vec3 vAt;\n' + s.fragmentShader
      .replace('#include <alphatest_fragment>', LOSE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.x;')
      .replace('#include <emissivemap_fragment>', `
        float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        totalEmissiveRadiance += diffuseColor.rgb * vFin.z + rimC * ((0.55 + heat) * pow(edge, 3.0) + vFin.w * 0.5);`)
      // There's nothing around to mirror, so metal gets a made-up sky, horizon and ground.
      .replace('#include <opaque_fragment>', `
        { vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); float y = r.y;
          vec3 e = mix(vec3(0.05, 0.05, 0.07), vec3(0.24, 0.22, 0.2), smoothstep(-0.9, -0.05, y)); e = mix(e, vec3(0.95, 0.98, 1.0), smoothstep(-0.03, 0.12, y)); e = mix(e, vec3(0.35, 0.5, 0.75), smoothstep(0.15, 0.8, y));
          e += 1.6 * smoothstep(0.9, 0.98, dot(r, normalize(vec3(0.45, 0.8, 0.35))));
          outgoingLight += e * material.specularColor * pow(1.0 - material.roughness, 1.4) * (0.75 + 0.8 * pow(edge, 4.0)); }
        ${ghost ? `diffuseColor.a = ghost * min(0.85, 0.03 + 0.55 * pow(edge, 2.2) + 0.28 * min(1.0, vFin.z)); outgoingLight = mix(outgoingLight, rimC * 1.5, 0.6);` : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stand' + (ghost ? 1 : 0) + (depth ? 1 : 0);
  return m;
}

const X = V(), Y = V(), Z = V(), M = new THREE.Matrix4(), T = V(), D = V(), E = V(), Q = new THREE.Quaternion(), UP = V(0, 1, 0);
export class StandView {
  constructor(scene, which, mine) {
    const k = kit(which); this.kit = k; this.scene = scene; this.which = which; this.arms = which === JEST ? 4 : 2;
    this.group = new THREE.Group(); this.group.scale.setScalar(1.25);
    this.bones = {}; const list = k.names.map((n) => { const b = this.bones[n] = new THREE.Bone(); this.group.add(b); return b; });
    this.u = { here: { value: 0 }, ghost: { value: 0 }, heat: { value: 0 } };
    this.group.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(list, list.map(() => new THREE.Matrix4())), make = (m, order) => { const o = new THREE.SkinnedMesh(k.geo, m); o.bind(skeleton, new THREE.Matrix4()); o.bindMode = THREE.DetachedBindMode; o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };
    this.solid = make(material(which, k.map, this.u, false, false), 0); // (spirits have no shadow)
    // (after everything else you can see through, or that would vanish behind it)
    this.ghosts = mine ? [make(material(which, k.map, this.u, true, true), 20), make(material(which, k.map, this.u, true, false), 21)] : [];
    this.skeleton = skeleton; this.see = 1; this.t = Math.random() * 20; this.hands = Array.from({ length: this.arms }, () => V()); this.fresh = true;
    this.set('body', 0, 0, 0);
  }

  set(name, x, y, z, rx = 0, ry = 0, rz = 0) { const b = this.bones[name]; b.position.set(x, y, z); b.rotation.set(rx, ry, rz); return b; }
  // see: 1 solid, 0 a ghost (only its owner's)
  show(here, see, far = false) {
    this.u.here.value = here; this.u.ghost.value = 1; const ghost = this.ghosts.length > 0 && see < 0.5 && here > 0;
    this.solid.visible = here > 0 && !ghost; this.solid.geometry = this.kit[far ? 'far' : 'geo']; for (const g of this.ghosts) g.visible = ghost;
  }

  // Arm i from its shoulder to a hand at `to` (all in the stand's own space). way: which way the hand points; open: fingers
  reach(i, to, way, open, roll = 0) {
    const J = this.which === JEST, side = J ? (i % 2 ? -1 : 1) : i ? 1 : -1, low = J && i > 1, sh = X.set(side * (low ? 0.15 : 0.185), low ? 0.02 : J ? 0.155 : 0.15, 0), d = D.subVectors(to, sh), far = d.length() || 1e-3, L = 0.3, l = Math.max(L, far / 2 * 1.002);
    d.divideScalar(far); const h = Math.sqrt(Math.max(0, l * l - far * far / 4)), bend = E.set(side * 0.9, low ? -0.9 : -0.55, 0.45); bend.addScaledVector(d, -bend.dot(d)).normalize();
    const el = T.copy(sh).addScaledVector(d, far / 2).addScaledVector(bend, h), aim = (b, a, c) => { const B = this.bones[b]; B.position.copy(a); Z.subVectors(c, a).normalize(); Y.copy(Math.abs(Z.y) > 0.95 ? E.set(0, 0, 1) : UP); M.makeBasis(D.crossVectors(Y, Z).normalize(), Y.crossVectors(Z, D), Z); B.quaternion.setFromRotationMatrix(M); B.scale.set(1, 1, a.distanceTo(c) / L); };
    aim('upper' + i, sh, el); aim('fore' + i, el, to);
    for (const [n, on] of [['fist' + i, !open], ['open' + i, open]]) { const b = this.bones[n]; b.scale.setScalar(on ? 1 : 1e-5); b.position.copy(to); Z.copy(way).negate().normalize(); Y.copy(Math.abs(Z.y) > 0.95 ? E.set(0, 0, -Math.sign(Z.y)) : UP); M.makeBasis(D.crossVectors(Y, Z).normalize(), Y.crossVectors(Z, D), Z); b.quaternion.setFromRotationMatrix(M).multiply(Q.setFromAxisAngle(E.set(0, 0, 1), roll)); b.position.addScaledVector(Z, -0.06); }
  }

  // dt: 0 while time stands still for it. pose: 'idle', 'rush', 'cast'; k: how far into it (0-1); pitch: how its owner looks up or down
  // aim: where the punches meet, in the stand's own space
  animate(dt, pose, k, pitch, aim, clockwork = dt) {
    const t = this.t += dt, B = this.bones, rush = pose === 'rush' ? k : 0, cast = pose === 'cast' ? k : 0, breath = Math.sin(t * 1.9), J = this.which === JEST, w = this._work = (this._work ?? 0) + clockwork;
    this.set('body', 0, 0.008 * breath, 0, -0.16 * rush, 0.05 * Math.sin(t * 17) * rush, 0.03 * Math.sin(t * 1.3));
    const h = this.set('head', 0, (J ? 0.4 : 0.375) + 0.012 * breath, -0.03 - 0.06 * rush, pitch * 0.6 + 0.06 * Math.sin(t * 1.1) - 0.1 * rush, 0.12 * Math.sin(t * 0.7) * (1 - rush), (J ? 0.14 : 0.04) * Math.sin(t * 0.9) * (1 - rush));
    if (J) {
      const jaw = 0.12 + 0.05 * breath + rush * (0.35 + 0.2 * Math.sin(t * 24)) + cast * 0.5, on = (n, x, y, z, rx, rz) => { const b = B[n]; b.position.set(x, y, z).applyQuaternion(h.quaternion).add(h.position); b.quaternion.copy(h.quaternion).multiply(Q.setFromEuler(new THREE.Euler(rx, 0, rz))); };
      on('jaw', 0, -0.03, -0.025, jaw * 0.55, 0); const f = 2.3 + rush * 9, a = 0.06 + rush * 0.12;
      on('hornL', -0.035, 0.14, 0.02, 0, a * Math.sin(t * f)); on('hornR', 0.035, 0.14, 0.02, 0, a * Math.sin(t * f + 1)); on('hornM', 0, 0.14, 0.03, a * Math.sin(t * f + 2), 0);
    } else {
      const s = Math.floor(w), tick = s + Math.min(1, (w - s) * 9), stop = cast * 6;
      this.set('halo', 0, 0.375, 0.13, 0, 0, w * 0.12); this.set('halo2', 0, 0.375, 0.125, 0, 0, -w * 0.5 - stop); B.halo.scale.setScalar(1 + 0.2 * cast + 0.06 * rush); B.halo2.scale.setScalar(1 + 0.35 * cast);
      this.set('gearA', 0.02, -0.12, -0.03, 0.2, 0, tick * 0.39); this.set('gearB', -0.045, -0.185, -0.02, 0.2, 0, -tick * 0.52); this.set('gearC', 0.045, -0.2, 0.02, 0.2, 0, -tick * 0.63);
      const m = (tick / 60 + 58 / 60) * TAU; this.set('hour', 0, 0.075, -0.162, 0, 0, (tick / 720 + 11.95 / 12) * TAU); this.set('minute', 0, 0.075, -0.165, 0, 0, m); this.set('second', 0, 0.075, -0.168, 0, 0, tick / 60 * TAU + stop);
      this.set('pendulum', 0, -0.27, -0.01, 0.12, 0, 0.42 * Math.sin(w * PI));
    }
    for (let i = 0; i < this.arms; i++) {
      const side = J ? (i % 2 ? -1 : 1) : i ? 1 : -1, low = J && i > 1, to = Y0.set(side * (low ? 0.32 : J ? 0.42 : 0.3), low ? -0.17 : J ? 0.4 : -0.17, low ? -0.2 : -0.16), way = Z0.set(-side * 0.25, low || !J ? -0.35 : 0.9, -1); let open = J && !low;
      to.x += 0.012 * Math.sin(t * 1.3 + i * 2); to.y += 0.02 * Math.sin(t * 1.9 + i * 1.7);
      if (rush) { // each arm: out as fast as it can, and back
        const f = (t * (J ? 5.2 : 6.6) + i / this.arms) % 1, out = f < 0.4 ? Math.sin(f / 0.4 * PI / 2) : Math.cos((f - 0.4) / 0.6 * PI / 2), q = Math.floor(t * (J ? 5.2 : 6.6) + i / this.arms) * 2.399 + i;
        P0.set(aim.x + 0.13 * Math.cos(q), aim.y + 0.15 * Math.sin(q), aim.z); G0.set(side * 0.2, low ? -0.08 : 0.06, -0.12).lerp(P0, out); to.lerp(G0, rush); way.lerp(D.subVectors(P0, X.set(side * 0.18, 0.1, 0)), Math.min(1, rush * 2)); open = false;
      }
      if (cast) { G0.set(side * (0.2 + 0.32 * cast), low ? 0.1 : 0.3 + 0.28 * cast, -0.1 - 0.05 * Math.sin(t * 30) * cast); if (!J && i === 1) G0.set(0.1, 0.72, -0.12); to.lerp(G0, cast); way.lerp(X.set(side * 0.3, 1, -0.2), cast); open = J || i === 0; }
      const at = this.hands[i]; if (this.fresh) at.copy(to); else at.lerp(to, rush > 0.5 ? 1 : 1 - Math.exp(-14 * dt));
      this.reach(i, at, way, open);
    }
    this.fresh = false;
    this.u.heat.value = 0.7 * rush + 1.2 * cast;
    for (const o of [this.solid, ...this.ghosts]) o.matrixWorldNeedsUpdate = true;
  }

  dispose() { this.scene.remove(this.solid, ...this.ghosts, this.group); for (const o of [this.solid, ...this.ghosts]) o.material.dispose(); this.skeleton.dispose(); }
}
const Y0 = V(), Z0 = V(), P0 = V(), G0 = V();

// ---------- Cards ----------
// Every card there is (thrown, stuck in something, in a hand, in the big swirl) is one draw call.
let CARDS = null;
const cardAtlas = () => CARDS ??= paper(1024, 512, (g) => {
  const INK = { s: '#17141c', h: '#d0163a', d: '#d0163a', c: '#17141c' };
  SUITS.forEach((q, i) => within(g, [i * 200, 0, 200, 280], () => {
    const p = g.createLinearGradient(0, 0, 0, 280); p.addColorStop(0, '#fffdf5'); p.addColorStop(1, '#f1e4c8'); g.fillStyle = p; g.fillRect(0, 0, 200, 280); g.strokeStyle = '#c8942c'; g.lineWidth = 4; g.strokeRect(8, 8, 184, 264); g.strokeStyle = INK[q]; g.lineWidth = 1.5; g.strokeRect(14, 14, 172, 252);
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(200,148,44,.8)'; for (const [x, y, a] of [[100, 62, 1.57], [100, 218, -1.57], [52, 140, 0], [148, 140, 3.14]]) { curl(g, x - 14, y, 14, a, 1); curl(g, x + 14, y, 14, a + 3.14, -1); }
    shape(g, SUIT[q], 100, 140, 1250, '#c8942c'); shape(g, SUIT[q], 100, 140, 1120, INK[q]); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(88, 122, 10, 20, 0.5, 0, TAU); g.fill();
    g.font = 'bold 38px Georgia, serif'; g.textAlign = 'center'; for (const t of [0, PI]) { g.save(); g.translate(100, 140); g.rotate(t); g.fillStyle = INK[q]; g.fillText('A', -66, -88); shape(g, SUIT[q], -66, -66, 260, INK[q]); g.restore(); }
  }));
  within(g, [800, 0, 200, 280], () => { g.fillStyle = '#a8122f'; g.fillRect(0, 0, 200, 280); g.strokeStyle = '#f0c25a'; g.lineWidth = 5; g.strokeRect(9, 9, 182, 262); g.lineWidth = 2; for (let i = 0; i < 9; i++) for (let j = 0; j < 12; j++) shape(g, SUIT.d, 20 + i * 20, 19 + j * 22, 150, (i + j) % 2 ? '#d8435c' : '#6d0a1e'); g.fillStyle = '#1b1820'; g.beginPath(); g.ellipse(100, 140, 52, 66, 0, 0, TAU); g.fill(); g.stroke(); SUITS.forEach((q, i) => { const a = i * PI / 2; shape(g, SUIT[q], 100 + Math.sin(a) * 28, 140 - Math.cos(a) * 36, 420, '#f0c25a', a); }); });
});
export class Cards {
  constructor(scene, most = 260) {
    const s = new THREE.Shape(), w = 0.05, h = 0.07, r = 0.008; s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, PI / 2); s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, PI / 2, PI); s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, PI, PI * 1.5);
    const front = new THREE.ShapeGeometry(s, 4), g = front.toNonIndexed(), p = g.attributes.position, n = p.count, uv = []; for (let i = 0; i < n; i++) uv.push(0.5 + p.getX(i) / (2 * w), 0.5 + p.getY(i) / (2 * h));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.MeshStandardMaterial({ map: cardAtlas(), side: THREE.DoubleSide, roughness: 0.5, emissive: 0xffffff, emissiveMap: cardAtlas(), emissiveIntensity: 0.3 });
    m.onBeforeCompile = (q) => { q.vertexShader = 'attribute float suit; varying float vSuit;\n' + q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuit = suit;'); q.fragmentShader = 'varying float vSuit;\n' + q.fragmentShader; for (const [a, b] of [['#include <map_fragment>', 'vec2 cardUv = gl_FrontFacing ? vec2((vSuit * 200.0 + 2.0 + vMapUv.x * 196.0) / 1024.0, 1.0 - (278.0 - vMapUv.y * 276.0) / 512.0) : vec2((802.0 + vMapUv.x * 196.0) / 1024.0, 1.0 - (278.0 - vMapUv.y * 276.0) / 512.0);\ndiffuseColor *= texture2D(map, cardUv);'], ['#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;']]) q.fragmentShader = q.fragmentShader.replace(a, b); };
    m.customProgramCacheKey = () => 'cards';
    this.most = most; this.suit = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); g.setAttribute('suit', this.suit);
    this.mesh = new THREE.InstancedMesh(g, m, most); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(at, quat, size, suit) { if (this.n >= this.most) return; this.mesh.setMatrixAt(this.n, M.compose(at, quat, T.setScalar(size))); this.suit.array[this.n++] = suit; }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.suit.needsUpdate = true; } }
}

// ---------- Fists that come too fast to see ----------
export class Flurry {
  constructor(scene, which, most = 40) {
    this.most = most; const k = kit(which);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { rim: { value: RIM[which] }, map: { value: k.map } },
      vertexShader: 'attribute vec3 color; attribute float see; varying vec3 vN, vV, vC; varying float vS; varying vec2 vU; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -p.xyz; vC = color; vS = see; vU = uv; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 rim; uniform sampler2D map; varying vec3 vN, vV, vC; varying float vS; varying vec2 vU; void main() { float e = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(mix(vC * texture2D(map, vU).rgb, rim * 1.5, 0.35 + 0.5 * e), vS * (0.35 + 0.65 * e)); if (gl_FragColor.a < 0.01) discard;\n#include <colorspace_fragment>\n}' });
    const g = k.fist.clone(); this.seeing = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); g.setAttribute('see', this.seeing);
    this.mesh = new THREE.InstancedMesh(g, m, most); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.count = 0; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(at, quat, size, see, long = 1) { if (this.n >= this.most) return; this.mesh.setMatrixAt(this.n, M.compose(at, quat, T.set(size, size, size * long))); this.seeing.array[this.n++] = see; }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.seeing.needsUpdate = true; } }
}
