import * as THREE from 'three';

// The detailed outfits (js/gear.js puts them on): one function per fighter that gives a list of parts. Our own designs.
// They're being made one fighter at a time; who isn't in here yet wears what's in LOOKS in gear.js.
//
// A part: { on, geo, c (color), glow, whole, spin }
//   on     head, torso, L, R (hands), and UL, UR, FL, FR (upper arms and forearms: along +z from 0 to 1, so they stretch along)
//   whole  goes away when the chest under it is torn open, so wounds can be seen
//   spin   { id, at, tilt, speed, side }: turns around its own axis (y), faster while that side's hand (0, 1, or 2 for both) is charging

const H = Math.PI / 2, V = (...a) => new THREE.Vector3(...a);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), tube = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, d = 2) => new THREE.IcosahedronGeometry(r, d), hoop = (r, w, n = 32, m = 6) => new THREE.TorusGeometry(r, w, m, n).rotateX(H);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const sides = (f) => [...f(-1), ...f(1)];

// The outline of a gorilla's body and head from above, facing -z (BODY in js/avatar.js): panel k goes from corner k to k + 1. 9 and 0 are the front.
const EDGE = [[0, -1], [0.66, -0.9], [1, -0.34], [1, 0.34], [0.66, 0.9], [0, 1], [-0.66, 0.9], [-1, 0.34], [-1, -0.34], [-0.66, -0.9]];
const TORSO = [[-0.21, 0.108, 0.1], [-0.19, 0.122, 0.112], [-0.03, 0.172, 0.158], [0.03, 0.172, 0.158], [0.16, 0.138, 0.128], [0.195, 0.115, 0.105]];
const HEAD = [[-0.125, 0.074, 0.076], [-0.115, 0.082, 0.085], [-0.03, 0.11, 0.112], [0.045, 0.11, 0.112], [0.112, 0.086, 0.09], [0.125, 0.07, 0.074]];
// How wide and deep the body is at this height
const girth = (rings, y) => {
  let i = 0; while (i < rings.length - 2 && y > rings[i + 1][0]) i++;
  const [a, b] = [rings[i], rings[i + 1]], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
const shape = (pos) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
// Cloth around the body: panels between heights, `off` metres outside the fur. paint(row, panel) gives the color, or null for a gap.
function cloth(on, rings, heights, panels, off, paint, more = {}) {
  const by = new Map(), lift = (r) => (typeof off === 'function' ? off(r) : off);
  const at = (r, k) => { const [w, d] = girth(rings, heights[r]), e = EDGE[k % 10]; return [e[0] * (w + lift(r)), heights[r], e[1] * (d + lift(r))]; };
  for (let r = 0; r + 1 < heights.length; r++) for (const k of panels) {
    const c = paint(r, k); if (c === null) continue;
    if (!by.has(c)) by.set(c, []);
    const [a, b, d, e] = [at(r, k), at(r, k + 1), at(r + 1, k + 1), at(r + 1, k)];
    by.get(c).push(...a, ...b, ...d, ...a, ...d, ...e);
  }
  return [...by].map(([c, pos]) => ({ on, geo: shape(pos), c, ...more }));
}
// A flat strap or a trim through these points; w wide, t thick. out: which way is up from the skin
function strap(on, pts, w, t, c, out, more = {}) {
  const parts = [], m = new THREE.Matrix4(), x = V(), y = V(), z = V();
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = V(...pts[i]), b = V(...pts[i + 1]); z.subVectors(b, a); const len = z.length(); z.normalize();
    y.copy(typeof out === 'function' ? out(a) : out); x.crossVectors(y, z).normalize(); y.crossVectors(z, x);
    parts.push({ on, geo: box(w, t, len + t * 0.8).applyMatrix4(m.makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(0.5))), c: typeof c === 'function' ? c(i) : c, ...more });
  }
  return parts;
}
// A place on the front of the chest, `off` in front of the fur
const front = (x, y, off) => { const [w, d] = girth(TORSO, y); return [x, y, -d * (1 - 0.1 * Math.min(1, Math.abs(x) / (0.66 * w))) - off]; };
const part = (on, geo, c, x = 0, y = 0, z = 0, more = {}) => ({ on, geo: geo.translate(x, y, z), c, ...more });

// ---------- 1. Strongest Gorilla of Today: the keeper of two opposite pulls ----------
// A quilted night-blue coat with brass edges, a sash that goes from blue to red, a brass globe of rings on his back in
// which a blue and a red star circle, and a coil on each wrist: blue on the left, red on the right.
function strongest() {
  const NIGHT = [0x1d3350, 0x182b45, 0x223b5a], MANTLE = [0x2c5a6e, 0x26505f], BRASS = 0xcfa14e, DARK = 0x8a6328, BLUE = 0x3f9cff, RED = 0xff4a3c, VIOLET = 0xc79aff, LEATHER = 0x4a3325;
  const out = [], coat = { whole: true }, back = [1, 2, 3, 4, 5, 6, 7, 8];
  // The coat: open at the front, quilted (two rows of padding, then a seam)
  const rows = Array.from({ length: 13 }, (_, i) => -0.2 + i * 0.033);
  out.push(...cloth('torso', TORSO, rows, back, (r) => (r % 2 ? 0.02 : 0.013), (r, k) => NIGHT[(r >> 1) % 2 ? (k % 2) : 1 - (k % 2)], coat));
  // Tails, split at the back, brass along the bottom
  out.push(...cloth('torso', TORSO, [-0.34, -0.325, -0.27, -0.19], [2, 3, 4], (r) => [0.075, 0.07, 0.045, 0.014][r], (r, k) => (r === 0 ? BRASS : NIGHT[(r + k) % 3]), coat), ...cloth('torso', TORSO, [-0.34, -0.325, -0.27, -0.19], [5, 6, 7], (r) => [0.075, 0.07, 0.045, 0.014][r], (r, k) => (r === 0 ? BRASS : NIGHT[(r + k) % 3]), coat));
  // Star maps stitched into the coat, with threads between the stars; they glow
  const on = (k, u, y, off) => { const [w, d] = girth(TORSO, y), a = EDGE[k % 10], b = EDGE[(k + 1) % 10]; return [(a[0] + (b[0] - a[0]) * u) * (w + off), y, (a[1] + (b[1] - a[1]) * u) * (d + off)]; };
  const map = (stars, off, c) => [...stars.map(([k, u, y, r]) => part('torso', new THREE.OctahedronGeometry(r).scale(1, 1.35, 1), c, ...on(k, u, y, off), { glow: true, ...coat })), ...strap('torso', stars.map(([k, u, y]) => on(k, u, y, off - 0.002)), 0.0025, 0.0025, 0x8fb4e8, (a) => V(a.x, 0, a.z).normalize(), { glow: true, ...coat })];
  out.push(...map([[2, 0.1, -0.09, 0.006], [2, 0.5, -0.035, 0.009], [2, 0.8, -0.075, 0.005], [3, 0.3, -0.02, 0.008], [3, 0.7, -0.08, 0.006], [4, 0.3, -0.05, 0.01]], 0.025, 0xdcecff), ...map([[7, 0.9, -0.09, 0.006], [7, 0.55, -0.02, 0.008], [7, 0.2, -0.07, 0.006], [6, 0.7, -0.03, 0.01], [6, 0.3, -0.09, 0.005], [5, 0.7, -0.045, 0.008]], 0.025, 0xffe2dc));
  // Stones that hang in the air around him: nothing near him falls
  const drift = { id: 'c', at: [0, -0.17, 0], tilt: [0.1, 0, -0.07], speed: 0.35, side: 2 };
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * 6.2832 + (i % 3) * 0.16, r = 0.4 + (i % 3) * 0.045, y = ((i * 5) % 9 - 4) * 0.013, z = 0.013 + (i % 4) * 0.005;
    out.push({ on: 'torso', geo: new THREE.IcosahedronGeometry(z, 0).scale(1, 1.4, 0.85).rotateX(i).translate(r, y, 0).rotateY(a), c: i % 2 ? 0x55617a : 0x3f4a62, spin: drift });
    if (i % 3 === 0) out.push({ on: 'torso', geo: new THREE.OctahedronGeometry(0.008).translate(r, y + z * 2.4, 0).rotateY(a), c: [BLUE, VIOLET, RED][i / 3], glow: true, spin: drift });
  }
  // Lapels
  out.push(...sides((s) => strap('torso', [-0.2, -0.15, -0.09, -0.03, 0.03, 0.09, 0.15, 0.19].map((y) => front(s * 0.66 * girth(TORSO, y)[0], y, 0.018)), 0.016, 0.01, BRASS, V(0, 0, -1), coat)));
  // Mantle over the shoulders: two layers with a rim
  out.push(...cloth('torso', TORSO, [0.075, 0.088, 0.135, 0.19], back, (r) => [0.052, 0.05, 0.036, 0.022][r], (r, k) => (r === 0 ? BRASS : MANTLE[k % 2]), coat), ...cloth('torso', TORSO, [0.138, 0.148, 0.205], back, (r) => [0.05, 0.048, 0.018][r], (r, k) => (r === 0 ? BRASS : NIGHT[2]), coat));
  out.push(...sides((s) => [part('torso', tube(0.024, 0.024, 0.012, 14).rotateX(H), BRASS, ...front(s * 0.085, 0.165, 0.032), coat), part('torso', tube(0.014, 0.014, 0.012, 12).rotateX(H), s < 0 ? BLUE : RED, ...front(s * 0.085, 0.165, 0.039), { glow: true, ...coat })]));
  // The sash: blue at his left shoulder, red at his right hip, and stitched along both edges
  const way = Array.from({ length: 11 }, (_, i) => front(-0.09 + i * 0.0185, 0.15 - i * 0.0265, 0.03)), mix = (i) => new THREE.Color(0x2f6fd0).lerp(new THREE.Color(0xc8323a), i / 9).getHex();
  out.push(...strap('torso', way, 0.05, 0.008, mix, V(0, 0, -1), coat), ...[-1, 1].flatMap((s) => strap('torso', way.map(([x, y, z]) => [x + s * 0.02, y + s * 0.014, z - 0.005]), 0.004, 0.004, 0xe9d6a4, V(0, 0, -1), coat)));
  // Belt with a buckle that is half blue, half red
  out.push(...cloth('torso', TORSO, [-0.165, -0.155, -0.125, -0.115], [0, ...back, 9], () => 0.03, (r) => (r === 1 ? LEATHER : BRASS), coat));
  out.push(part('torso', hoop(0.034, 0.007, 20).rotateX(H), BRASS, ...front(0, -0.14, 0.04), coat), ...sides((s) => [part('torso', new THREE.SphereGeometry(0.026, 12, 10, s < 0 ? H : -H, Math.PI).scale(1, 1, 0.6), s < 0 ? BLUE : RED, ...front(0, -0.14, 0.04), { glow: true, ...coat }),
    part('torso', box(0.045, 0.045, 0.028), LEATHER, ...front(s * 0.085, -0.15, 0.04), coat), part('torso', box(0.047, 0.014, 0.031), 0x5e4330, ...front(s * 0.085, -0.134, 0.04), coat), part('torso', ball(0.005, 1), BRASS, ...front(s * 0.085, -0.142, 0.057), coat)]));
  // The globe on his back: an arm that holds it, then rings with marks like on an old star map
  const G = [0, 0.05, 0.345];
  out.push(part('torso', box(0.09, 0.12, 0.022), DARK, 0, 0.03, 0.185), part('torso', box(0.07, 0.1, 0.026), BRASS, 0, 0.03, 0.19), ...[-1, 1].map((s) => part('torso', tube(0.008, 0.011, 0.15, 8).rotateX(H - 0.1), BRASS, s * 0.022, 0.035, 0.26)), part('torso', ball(0.03, 1), 0x2a2150, ...G), part('torso', ball(0.022, 2), VIOLET, ...G, { glow: true }), part('torso', hoop(0.032, 0.004, 20), BRASS, ...G));
  const ring = (r, star, side, tilt, speed, id) => {
    const spin = { id, at: G, tilt, speed, side };
    return [{ on: 'torso', geo: hoop(r, 0.0055, 40), c: BRASS, spin }, { on: 'torso', geo: hoop(r - 0.012, 0.0025, 40, 4), c: DARK, spin }, ...Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 6.2832, big = i % 6 === 0; return { on: 'torso', geo: box(big ? 0.02 : 0.012, big ? 0.016 : 0.008, 0.004).translate(r - 0.006, 0, 0).rotateY(a), c: big ? 0xf0d28a : BRASS, spin }; }),
      { on: 'torso', geo: ball(0.02, 2).translate(r, 0, 0), c: star, glow: true, spin }, ...[1, 2, 3].map((k) => ({ on: 'torso', geo: ball(0.012 - k * 0.0025, 1).translate(r, 0, 0).rotateY(k * 0.17), c: star, glow: true, spin }))];
  };
  out.push(...ring(0.165, BLUE, 0, [0.5, 0, 0.55], 0.7, 'a'), ...ring(0.13, RED, 1, [-0.75, 0, -0.5], -0.95, 'b'));
  // Head: a brass band with two stones that touch, discs over the ears, and three fins swept back
  out.push(...cloth('head', HEAD, [0.056, 0.063, 0.082, 0.089], [0, ...back, 9], (r) => [0.006, 0.01, 0.01, 0.006][r], (r) => (r === 1 ? NIGHT[0] : BRASS)));
  out.push(part('head', hoop(0.025, 0.005, 18).rotateX(H), BRASS, 0, 0.074, -0.122), ...sides((s) => [part('head', new THREE.OctahedronGeometry(0.018).scale(0.62, 1.15, 0.6), s < 0 ? BLUE : RED, s * 0.0085, 0.074, -0.126, { glow: true }),
    part('head', tube(0.036, 0.04, 0.016, 16).rotateZ(H), NIGHT[2], s * 0.119, 0.02, 0.01), part('head', hoop(0.034, 0.005, 20).rotateZ(H), BRASS, s * 0.128, 0.02, 0.01), part('head', tube(0.014, 0.014, 0.012, 12).rotateZ(H), s < 0 ? BLUE : RED, s * 0.127, 0.02, 0.01, { glow: true }), ...Array.from({ length: 6 }, (_, i) => part('head', box(0.006, 0.012, 0.004), BRASS, s * 0.13, 0.02 + Math.cos(i * 1.047) * 0.024, 0.01 + Math.sin(i * 1.047) * 0.024)),
    ...strap('head', [[s * 0.119, 0.05, 0.012], [s * 0.115, 0.1, 0.05], [s * 0.1, 0.13, 0.12]], 0.026, 0.007, s < 0 ? 0x2f6fd0 : 0xc8323a, V(s, 0.3, 0)), ...strap('head', [[s * 0.123, 0.052, 0.004], [s * 0.12, 0.106, 0.044], [s * 0.103, 0.138, 0.122]], 0.006, 0.009, BRASS, V(s, 0.3, 0))]),
    ...strap('head', [[0, 0.09, -0.108], [0, 0.133, -0.06], [0, 0.15, 0.02], [0, 0.14, 0.1], [0, 0.125, 0.15]], 0.03, 0.01, MANTLE[0], V(0, 1, 0)), ...strap('head', [[0, 0.095, -0.113], [0, 0.141, -0.062], [0, 0.158, 0.02], [0, 0.148, 0.1], [0, 0.13, 0.155]], 0.008, 0.008, BRASS, V(0, 1, 0)));
  // Sleeves, with a wide turned-up end
  const sleeve = (on, r0, r1, r2, c) => part(on, new THREE.LatheGeometry([[r0, 0.02], [r1, 0.3], [r1, 0.6], [r2, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(H), c);
  for (const s of ['L', 'R']) {
    out.push(sleeve('U' + s, 0.078, 0.097, 0.082, NIGHT[0]), ...[0.3, 0.6].map((z) => part('U' + s, tube(0.0985, 0.0985, 0.02, 8).rotateX(H), NIGHT[2], 0, 0, z)), part('U' + s, tube(0.0885, 0.0885, 0.05, 8).rotateX(H), BRASS, 0, 0, 0.95), part('U' + s, tube(0.1, 0.1, 0.05, 8).rotateX(H), s === 'L' ? 0x2f6fd0 : 0xc8323a, 0, 0, 0.45));
    out.push(part('F' + s, new THREE.LatheGeometry([[0.08, 0], [0.098, 0.28], [0.1, 0.62], [0.096, 0.68]].map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(H), NIGHT[0]), part('F' + s, tube(0.102, 0.104, 0.05, 8).rotateX(H), BRASS, 0, 0, 0.66), ...[0.22, 0.44].map((z) => part('F' + s, tube(0.1005, 0.1005, 0.02, 8).rotateX(H), NIGHT[2], 0, 0, z)), part('F' + s, tube(0.103, 0.103, 0.03, 8).rotateX(H), s === 'L' ? 0x2f6fd0 : 0xc8323a, 0, 0, 0.58));
  }
  // The coils on his wrists: his weapons. b: which way the back of the hand faces
  for (const [on, b, c, deep] of [['L', -1, BLUE, 0x1c4a8e], ['R', 1, RED, 0x8e1f22]]) {
    const cx = -b * 0.024;
    out.push(part(on, tube(0.06, 0.071, 0.082, 12).rotateX(H), NIGHT[1], cx, 0, 0.083), ...[0.042, 0.124].map((z) => part(on, hoop(z < 0.1 ? 0.061 : 0.072, 0.006, 20).rotateX(H), BRASS, cx, 0, z)));
    out.push(...[0.062, 0.083, 0.104].map((z) => part(on, hoop(0.0645 + (z - 0.06) * 0.13, 0.0042, 24).rotateX(H), c, cx, 0, z, { glow: true })));
    // Plates over the back of the hand, a stone in a setting, rivets
    out.push(part(on, box(0.008, 0.074, 0.062), deep, b * 0.001, 0, 0.004), part(on, box(0.01, 0.056, 0.03), NIGHT[2], b * 0.004, 0, -0.018), part(on, box(0.012, 0.08, 0.006), BRASS, b * 0.002, 0, -0.036), part(on, box(0.012, 0.08, 0.006), BRASS, b * 0.002, 0, 0.034));
    out.push(part(on, tube(0.02, 0.023, 0.012, 8).rotateZ(H), BRASS, b * 0.008, 0, 0.008), part(on, new THREE.OctahedronGeometry(0.0165).scale(0.8, 1, 1), c, b * 0.015, 0, 0.008, { glow: true }), ...[-1, 1].flatMap((y) => [-0.026, 0.026].map((z) => part(on, ball(0.0045, 1), 0xf0d28a, b * 0.008, y * 0.031, z))));
    // A free ring that races around the wrist when that orb is charging
    const spin = { id: 'w', at: [cx, 0, 0.083], tilt: [H, 0, 0], speed: b * 0.8, side: b < 0 ? 0 : 1 };
    out.push({ on, geo: hoop(0.086, 0.0035, 28, 5), c: BRASS, spin }, ...[0, 1, 2].flatMap((i) => [{ on, geo: box(0.018, 0.014, 0.026).translate(0.086, 0, 0).rotateY(i * 2.0944), c: DARK, spin }, { on, geo: new THREE.OctahedronGeometry(0.0095).translate(0.095, 0, 0).rotateY(i * 2.0944), c, glow: true, spin }]));
  }
  return out;
}

export const OUTFITS = { strongest };
