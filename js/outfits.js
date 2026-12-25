import * as THREE from 'three';

// The detailed outfits (js/gear.js puts them on): one function per fighter that gives a list of parts. Our own designs.
// They're being made one fighter at a time; who isn't in here yet wears what's in LOOKS in gear.js.
//
// A part: { on, geo, c (color), glow, whole, spin }
//   on     head, torso, L, R (hands), and UL, UR, FL, FR (upper arms and forearms: along +z from 0 to 1, so they stretch along)
//   whole  goes away when the chest under it is torn open, so wounds can be seen
//   lamp   { side, stage }: only there while that hand's fist is at least that far wound up (js/hero.js)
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
// A place on panel k (u: 0-1 along it), `off` outside the fur
const skin = (k, u, y, off, rings = TORSO) => { const [w, d] = girth(rings, y), a = EDGE[k % 10], b = EDGE[(k + 1) % 10]; return [(a[0] + (b[0] - a[0]) * u) * (w + off), y, (a[1] + (b[1] - a[1]) * u) * (d + off)]; };
// A flat plate cut out along these points, t thick; place(u, v, w) says where a point of it goes
function plate(on, pts, t, c, place = (u, v, w) => [u, v, w], more = {}) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t, bevelEnabled: false }), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...place(p.getX(i), p.getY(i), p.getZ(i) - t / 2));
  return { on, geo: shape([...(g.index ? g.toNonIndexed() : g).attributes.position.array]), c, ...more };
}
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
  const map = (stars, off, c) => [...stars.map(([k, u, y, r]) => part('torso', new THREE.OctahedronGeometry(r).scale(1, 1.35, 1), c, ...skin(k, u, y, off), { glow: true, ...coat })), ...strap('torso', stars.map(([k, u, y]) => skin(k, u, y, off - 0.002)), 0.0025, 0.0025, 0x8fb4e8, (a) => V(a.x, 0, a.z).normalize(), { glow: true, ...coat })];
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

// ---------- 2. King of Capuchins: the tyrant ----------
// Black iron, dark velvet, bone and gold: a crown of jagged blades with splinters that circle over it, a veil of iron scales,
// a tusked jaw, a fur collar, ribs of bone across his chest, broken crowns of others on his belt, a torn cape, and an
// executioner's crescent on the back of each hand.
function king() {
  const IRON = [0x23232b, 0x2e2e38, 0x191920], GOLD = 0xc9973a, PALE = 0xe6c878, VELVET = [0x3a1230, 0x2c0d25, 0x47183a], BONE = 0xe4d8bd, FUR = 0xe9e0cc, SPOT = 0x2a2026, EMBER = 0xff5a2a, GARNET = 0xb01638;
  const out = [], robe = { whole: true }, round = (r, n, y, f) => Array.from({ length: n }, (_, i) => f(i / n * 6.2832, i)).flat();
  // --- Head ---
  out.push(...cloth('head', HEAD, [0.046, 0.054, 0.08, 0.088], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], (r) => [0.009, 0.015, 0.018, 0.013][r], (r, k) => (r === 1 ? IRON[k % 2] : GOLD)));
  const spike = (h, w) => [[-w, 0], [w, 0], [w * 1.15, h * 0.42], [w * 0.4, h * 0.5], [w * 0.8, h * 0.6], [0, h], [-w * 0.55, h * 0.72], [-w * 0.9, h * 0.36]];
  out.push(...round(0, 11, 0, (a, i) => {
    const h = [0.185, 0.1, 0.15, 0.085, 0.135, 0.11, 0.12, 0.13, 0.09, 0.155, 0.1][i], w = i ? 0.02 : 0.026, set = (g) => g.rotateX(-0.16).translate(0, 0.08, -0.114).rotateY(-a);
    const p = plate('head', spike(h, w), 0.007, IRON[i % 3]), e = plate('head', spike(h * 0.62, w * 0.42), 0.0095, i % 2 ? GOLD : PALE);
    return [{ ...p, geo: set(p.geo) }, { ...e, geo: set(e.geo.translate(0, 0.006, 0)) }, { on: 'head', geo: new THREE.OctahedronGeometry(i ? 0.0075 : 0.013).scale(1, 1.4, 0.7).translate(0, 0.067, -0.133).rotateY(-a), c: i % 2 ? GARNET : EMBER, glow: true }];
  }));
  // The veil: rows of iron scales down his sides and back, with a row of gold drops
  for (let r = 0; r < 6; r++) for (let k = 2; k < 8; k++) for (let u = 0; u < 4; u++) {
    const y = 0.03 - r * 0.026, [x, , z] = skin(k, (u + 0.5 + (r % 2) * 0.35) / 4.4, y, 0.011 + r * 0.0012, HEAD);
    out.push({ on: 'head', geo: new THREE.CylinderGeometry(0.0175, 0.004, 0.036, 5).scale(1, 1, 0.26).rotateX(-0.12).rotateY(Math.atan2(x, z)).translate(x, y, z), c: IRON[(r + u + k) % 3] });
    if (r === 5) out.push({ on: 'head', geo: ball(0.0055, 1).translate(x, y - 0.022, z), c: GOLD });
  }
  // Tusks out of an iron jaw
  out.push(...cloth('head', HEAD, [-0.128, -0.112, -0.093, -0.086], [8, 9, 0, 1], (r) => [0.006, 0.013, 0.014, 0.008][r], (r) => (r === 2 ? GOLD : IRON[r])), ...sides((s) => [part('head', cone(0.0135, 0.05, 7).rotateZ(-s * 0.35), BONE, s * 0.062, -0.072, -0.098), part('head', cone(0.0095, 0.045, 7).rotateZ(s * 0.2), BONE, s * 0.0675, -0.03, -0.101),
    part('head', tube(0.0155, 0.0155, 0.01, 10).rotateZ(-s * 0.35), GOLD, s * 0.055, -0.09, -0.097), ...[0.02, 0.04].map((x) => part('head', cone(0.0055, 0.018, 5), BONE, s * x, -0.079, -0.104))]));
  // Splinters of a second crown that hang above the first
  const halo = { id: 'h', at: [0, 0.27, 0.015], tilt: [0.16, 0, 0.05], speed: 0.6, side: 2 };
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.2832, p = plate('head', spike(0.07 + (i % 3) * 0.016, 0.011), 0.006, IRON[i % 3]); out.push({ ...p, geo: p.geo.rotateX(-0.25).translate(0, -0.03, -0.125).rotateY(a), spin: halo }, { on: 'head', geo: new THREE.OctahedronGeometry(0.0075).translate(0, -0.042, -0.122).rotateY(a), c: EMBER, glow: true, spin: halo }); }

  // --- Body ---
  // Velvet robe, open at the front, with gold edges
  const rows = [-0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.19];
  out.push(...cloth('torso', TORSO, rows, [1, 2, 3, 4, 5, 6, 7, 8], 0.014, (r, k) => VELVET[(r + k) % 2], robe), ...sides((s) => strap('torso', rows.map((y) => front(s * 0.66 * girth(TORSO, y)[0], y, 0.017)), 0.018, 0.011, GOLD, V(0, 0, -1), robe)));
  // Ribs of bone that close over his chest like a hand, on a spine of gold
  for (let i = 0; i < 5; i++) out.push(...sides((s) => {
    const y = 0.105 - i * 0.05, w = 0.66 * girth(TORSO, y)[0], pts = [1.05, 0.8, 0.55, 0.3, 0.12].map((x, n) => front(s * w * x, y - [0.012, 0, 0.002, -0.006, -0.02][n], 0.016 + [0, 0.014, 0.02, 0.018, 0.008][n]));
    return [0, 1, 2, 3].flatMap((n) => strap('torso', pts.slice(n, n + 2), 0.017 - n * 0.003, 0.013 - n * 0.0018, n ? BONE : 0xc9bc9d, V(0, 0, -1), robe)).concat(part('torso', ball(0.0085, 1), GOLD, ...front(s * w * 1.02, y - 0.01, 0.03), robe));
  }));
  out.push(...Array.from({ length: 8 }, (_, i) => part('torso', hoop(0.0085, 0.0028, 10, 5).rotateX(H).rotateY(i % 2 ? 1.2 : 0), PALE, ...front(0, 0.112 - i * 0.031, 0.026), robe)));
  // Fur collar: rows of tufts, some of them dark
  for (let r = 0; r < 4; r++) out.push(...round(0, 26 - r, 0, (a0, i) => {
    const a = a0 + r * 0.12, w = 0.1 + r * 0.032, y = 0.215 - r * 0.028, x = Math.sin(a) * w * 1.12, z = Math.cos(a) * w * (Math.cos(a) < 0 ? 0.98 : 1.05);
    if (Math.cos(a) < -0.86 && r > 1) return []; // (open under his chin)
    return [{ on: 'torso', geo: cone(0.022, 0.062 + (i % 3) * 0.009, 5).rotateX(Math.PI * 0.5 + 0.55 + r * 0.12).rotateY(a + ((i * 7) % 5 - 2) * 0.07).translate(x, y, z), c: (i * 3 + r * 5) % 11 === 0 ? SPOT : (i + r) % 2 ? FUR : 0xd8ccb2, ...robe }];
  }));
  // A garnet in a claw setting holds it together
  out.push(part('torso', new THREE.OctahedronGeometry(0.021).scale(1, 1.3, 0.7), GARNET, ...front(0, 0.153, 0.05), { glow: true, ...robe }), part('torso', hoop(0.025, 0.006, 16).rotateX(H), GOLD, ...front(0, 0.153, 0.045), robe), ...round(0, 6, 0, (a) => [part('torso', cone(0.006, 0.026, 5).rotateZ(-a).translate(Math.sin(a) * 0.031, Math.cos(a) * 0.031, 0), PALE, ...front(0, 0.153, 0.048), robe)]));
  // Iron on his shoulders: three plates over each other, with thorns
  out.push(...sides((s) => [0, 1, 2].flatMap((i) => [part('torso', new THREE.SphereGeometry(0.088 - i * 0.012, 9, 4, 0, 6.2832, 0, 1.25).scale(1, 0.62, 1).rotateZ(-s * (0.95 - i * 0.28)), IRON[i], s * (0.19 - i * 0.008), 0.125 + i * 0.022, 0.012, robe), part('torso', new THREE.TorusGeometry(0.083 - i * 0.0113, 0.0045, 5, 18).rotateX(H).translate(0, 0.0165, 0).rotateZ(-s * (0.95 - i * 0.28)), GOLD, s * (0.19 - i * 0.008), 0.125 + i * 0.022, 0.012, robe)])
    .concat([-0.045, 0.012, 0.069].map((z, i) => part('torso', cone(0.013, i === 1 ? 0.1 : 0.07, 5).rotateZ(-s * 0.6), i === 1 ? PALE : IRON[1], s * 0.235, 0.215 - Math.abs(i - 1) * 0.022, z, robe)))));
  // The cape: velvet with a vine of thorns in gold, torn to strips at the end
  const drop = [-0.17, -0.12, -0.06, 0.02, 0.1, 0.17], wide = (r) => [0.13, 0.105, 0.078, 0.054, 0.036, 0.024][r], hang = (y) => { const i = Math.max(0, Math.min(4, drop.findIndex((d) => d > y) - 1)), t = i + (y - drop[i]) / (drop[i + 1] - drop[i]); return wide(i) + (wide(Math.min(5, i + 1)) - wide(i)) * (t - i); };
  out.push(...cloth('torso', TORSO, drop, [2, 3, 4, 5, 6, 7], wide, (r, k) => VELVET[(k + (r >> 1)) % 3], robe));
  for (const k of [2, 3, 4, 5, 6, 7]) for (let i = 0; i < 3; i++) {
    const a = skin(k, i / 3, -0.17, 0.13), b = skin(k, (i + 1) / 3, -0.17, 0.13), l = 0.045 + ((k * 5 + i * 7) % 6) * 0.017, c = skin(k, (i + 0.35 + ((k + i) % 3) * 0.15) / 3, -0.17, 0.15);
    out.push({ on: 'torso', geo: shape([...a, ...b, c[0], c[1] - l, c[2]]), c: VELVET[(k + i) % 3], ...robe });
  }
  const flat = (a) => V(a.x, 0, a.z).normalize();
  for (const [k, u0, m] of [[3, 0.55, 1], [6, 0.45, -1], [4, 0.75, -1], [5, 0.25, 1]]) {
    const vine = Array.from({ length: 10 }, (_, i) => { const y = 0.11 - i * 0.029; return skin(k, u0 + m * Math.sin(i * 1.15) * 0.13, y, hang(y) + 0.004); });
    out.push(...strap('torso', vine, 0.006, 0.004, GOLD, flat, robe), ...vine.slice(1, -1).flatMap((q, i) => [part('torso', cone(0.0055, 0.03, 4).rotateZ((i % 2 ? 1 : -1) * 1.15 + (Math.abs(q[2]) < 0.1 ? 0.3 : 0)), PALE, q[0] + (i % 2 ? -0.012 : 0.012), q[1] + 0.006, q[2] + 0.004, robe)]));
  }
  // Belt of iron and gold; the crowns of those who came before him hang from it
  out.push(...cloth('torso', TORSO, [-0.168, -0.158, -0.128, -0.118], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0.03, (r, k) => (r === 1 ? IRON[k % 2] : GOLD), robe), ...[[-0.066, -0.205, 0.5], [0, -0.225, -0.25], [0.07, -0.2, 0.2]].flatMap(([x, y, t], n) => {
    const [px, , pz] = front(x, -0.17, 0.05), set = (g) => g.rotateZ(t).rotateX(0.3).translate(px, y, pz), c = [PALE, 0x9aa0ac, 0xb0713c][n];
    return [part('torso', tube(0.0035, 0.0035, 0.06, 5), GOLD, px, y + 0.035, pz, robe), { on: 'torso', geo: set(new THREE.CylinderGeometry(0.024, 0.021, 0.013, 10, 1, true)), c, ...robe }, ...round(0, 6, 0, (a, i) => (i === n + 1 ? [] : [{ on: 'torso', geo: set(cone(0.0065, i % 2 ? 0.018 : 0.026, 4).translate(Math.sin(a) * 0.0225, 0.016, Math.cos(a) * 0.0225)), c, ...robe }]))];
  }));

  // --- Arms: iron over velvet ---
  for (const [n, s] of ['L', 'R'].entries()) {
    const m = n ? 1 : -1;
    out.push(part('U' + s, new THREE.LatheGeometry([[0.078, 0.02], [0.097, 0.3], [0.097, 0.6], [0.082, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(H), VELVET[0]), ...[0.3, 0.5, 0.7].flatMap((z, i) => [part('U' + s, tube(0.092 + 0.004 * i, 0.108, 0.17, 8, 1).rotateX(H), IRON[i % 2], 0, 0, z), part('U' + s, tube(0.1095, 0.1095, 0.016, 8).rotateX(H), GOLD, 0, 0, z + 0.08)]));
    out.push(part('F' + s, new THREE.LatheGeometry([[0.082, 0], [0.1, 0.28], [0.1, 0.6]].map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(H), IRON[2]), ...[0.1, 0.3, 0.5].flatMap((z, i) => [part('F' + s, tube(0.106, 0.098, 0.16, 8, 1).rotateX(H), IRON[(i + 1) % 2], 0, 0, z), part('F' + s, tube(0.1085, 0.1085, 0.016, 8).rotateX(H), GOLD, 0, 0, z + 0.08), part('F' + s, cone(0.014, 0.075, 5).rotateZ(-m * H).rotateY(-m * 0.4), i === 1 ? PALE : IRON[1], m * 0.125, 0, z)]));
  }

  // --- His weapons: a crescent on the back of each hand, sharpened to a glowing edge ---
  for (const [on, b, side] of [['L', -1, 0], ['R', 1, 1]]) {
    const cx = -b * 0.024, lay = (u, v, w) => [b * (0.012 + v), w, -u];
    out.push(part(on, tube(0.061, 0.076, 0.09, 10).rotateX(H), IRON[1], cx, 0, 0.083), ...[0.04, 0.083, 0.127].map((z, i) => part(on, hoop(0.062 + i * 0.0075, 0.006, 20).rotateX(H), i === 1 ? PALE : GOLD, cx, 0, z)));
    out.push(...round(0, 8, 0, (a, i) => [part(on, cone(0.0085, 0.034, 5).rotateX(H * 0.62).translate(0, 0.076, 0).rotateZ(a), i % 2 ? GOLD : IRON[0], cx, 0, 0.112)]));
    // The blade: a crescent with a hook at the back and notches along the inside
    const outer = [[-0.075, 0.062], [-0.04, 0.083], [0, 0.092], [0.05, 0.091], [0.1, 0.08], [0.15, 0.06], [0.195, 0.033], [0.235, -0.002]], inner = [[0.19, 0.012], [0.15, 0.027], [0.146, 0.018], [0.11, 0.032], [0.106, 0.022], [0.07, 0.03], [0.045, 0.008], [-0.03, 0.008], [-0.045, 0.036]];
    out.push(plate(on, [...outer, ...inner], 0.009, IRON[1], lay), plate(on, [...outer.slice(1, 7).map(([u, v]) => [u, v - 0.012]), ...outer.slice(1, 7).reverse().map(([u, v]) => [u * 0.97, v - 0.02])], 0.0115, GOLD, lay));
    out.push(...strap(on, outer.map(([u, v]) => lay(u, v + 0.001, 0)), 0.0045, 0.005, EMBER, V(0, 1, 0), { glow: true }), ...[-0.012, 0.022].map((u) => part(on, tube(0.0105, 0.0105, 0.016, 8), PALE, ...lay(u, 0.03, 0))), part(on, new THREE.OctahedronGeometry(0.0135).scale(1, 0.75, 1.5), GARNET, ...lay(0.005, 0.054, 0), { glow: true }));
    // What it's bolted to, and three claws of bone over the knuckles
    out.push(part(on, box(0.012, 0.078, 0.07), IRON[0], b * 0.002, 0, 0.004), ...[-0.035, 0.038].map((z) => part(on, box(0.015, 0.082, 0.007), GOLD, b * 0.003, 0, z)), part(on, box(0.024, 0.02, 0.064), IRON[2], b * 0.014, 0, 0.002), ...[-0.029, 0.029].flatMap((y) => [part(on, cone(0.0095, 0.05, 6).rotateX(-H).rotateY(-b * 0.18), BONE, b * 0.012, y, -0.06), part(on, tube(0.0105, 0.0105, 0.012, 8).rotateX(H), GOLD, b * 0.009, y, -0.038)]));
    // Teeth that run around the wrist like a saw when he's about to cut everything to pieces
    const spin = { id: 'w', at: [cx, 0, 0.066], tilt: [H, 0, 0], speed: -b * 0.7, side };
    out.push({ on, geo: hoop(0.081, 0.004, 28, 5), c: IRON[2], spin }, ...round(0, 9, 0, (a, i) => [{ on, geo: plate(on, [[0, -0.011], [0.022, 0.004], [0, 0.011]], 0.004, 0).geo.rotateX(H).translate(0.082, 0, 0).rotateY(a), c: i % 3 ? IRON[1] : GOLD, spin }]), ...round(0, 3, 0, (a) => [{ on, geo: ball(0.0055, 1).translate(0.087, 0, 0).rotateY(a + 0.35), c: EMBER, glow: true, spin }]));
  }
  return out;
}

// ---------- 3. One Hit Kill: on his way home from the gym ----------
// Nothing about him looks special: a worn green hoodie, a towel round his neck, a sweatband, tired eyes and a gym bag. Only his
// fists give him away: taped up, with a steel weight that turns around each wrist and three lamps that count the stages.
function onehit() {
  const SAGE = [0x6f8f7a, 0x67866f, 0x7a9a85], DARK = 0x47604f, CREAM = 0xe8e2d2, TAPE = [0xe4dcc8, 0xd3c9b1], TEAL = 0x2c7f86, COAL = [0x2f3338, 0x3a3f45, 0x25282c], STEEL = 0x9aa3aa, LEATHER = 0x6b4a34, LAMPS = [0xffa62e, 0xff5836, 0xd8f4ff];
  const out = [], top = { whole: true }, all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], round = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 6.2832, i)).flat();
  // --- Head: a towelling sweatband, eyelids that can't be bothered, a plaster ---
  out.push(...cloth('head', HEAD, [0.066, 0.071, 0.082, 0.087, 0.098, 0.103], all, (r) => [0.008, 0.014, 0.015, 0.015, 0.014, 0.007][r], (r) => (r === 2 ? CREAM : TEAL)));
  out.push(...sides((s) => [part('head', box(0.045, 0.024, 0.009).rotateZ(-s * 0.1).rotateY(-s * 0.15), 0x767c7b, s * 0.036, 0.0415, -0.1115), part('head', box(0.047, 0.005, 0.012).rotateZ(-s * 0.1).rotateY(-s * 0.15), 0x2c2f2f, s * 0.036, 0.0285, -0.1115)]));
  out.push(part('head', box(0.036, 0.013, 0.004).rotateZ(0.5).rotateY(0.3), 0xd9b48c, -0.05, -0.03, -0.108), part('head', box(0.013, 0.011, 0.005).rotateZ(0.5).rotateY(0.3), 0xecd2b0, -0.05, -0.03, -0.1085));
  // --- The hoodie: soft folds, ribbed at the bottom, a pocket, two strings, the hood lying on his back ---
  const rows = [-0.185, -0.14, -0.095, -0.05, -0.005, 0.04, 0.085, 0.13, 0.175, 0.2];
  out.push(...cloth('torso', TORSO, rows, all, (r) => [0.026, 0.034, 0.024, 0.031, 0.022, 0.028, 0.021, 0.026, 0.02, 0.014][r], (r, k) => SAGE[(r * 2 + k) % 3], top), ...cloth('torso', TORSO, [-0.222, -0.215, -0.19, -0.184], all, (r) => [0.012, 0.02, 0.022, 0.026][r], () => DARK, top));
  out.push(...round(30, (a) => [part('torso', box(0.003, 0.028, 0.003), 0x3b5143, Math.sin(a) * 0.137, -0.203, Math.cos(a) * 0.131, top)]));
  out.push(plate('torso', [[-0.075, -0.045], [0.075, -0.045], [0.075, 0], [0.05, 0.045], [-0.05, 0.045], [-0.075, 0]], 0.012, SAGE[2], (u, v, w) => { const q = front(u, v - 0.1, 0.04); return [q[0], q[1], q[2] + w]; }, top), ...sides((s) => strap('torso', [[0.077, -0.145], [0.077, -0.1], [0.052, -0.054]].map(([x, y]) => front(s * x, y, 0.048)), 0.004, 0.003, DARK, V(0, 0, -1), top)), ...strap('torso', [front(-0.05, -0.0555, 0.048), front(0, -0.0555, 0.048), front(0.05, -0.0555, 0.048)], 0.004, 0.003, DARK, V(0, 0, -1), top));
  out.push(...sides((s) => [part('torso', ball(0.007, 1), STEEL, ...front(s * 0.034, 0.148, 0.03), top), ...strap('torso', [front(s * 0.034, 0.146, 0.035), front(s * 0.04, 0.09, 0.037), front(s * 0.033, 0.03 - s * 0.012, 0.036)], 0.006, 0.006, CREAM, V(0, 0, -1), top), part('torso', tube(0.0045, 0.0045, 0.018, 6), COAL[0], ...front(s * 0.033, 0.022 - s * 0.012, 0.036), top)]));
  out.push(part('torso', new THREE.SphereGeometry(0.1, 12, 6, 0, 6.2832, 1.1, 1.5).scale(1.1, 0.75, 0.62).rotateX(-0.5), SAGE[1], 0, 0.155, 0.165, top), part('torso', new THREE.TorusGeometry(0.093, 0.013, 6, 20).scale(1.1, 0.62, 1).rotateX(H - 0.55), SAGE[2], 0, 0.19, 0.155, top));
  // A darned patch on his side, and his "badge": one single stroke on a bit of cloth
  out.push(...cloth('torso', TORSO, [-0.06, 0.0], [2], 0.037, () => 0x8a7a58, top), part('torso', tube(0.03, 0.03, 0.005, 18).rotateX(H), CREAM, ...front(0.078, 0.085, 0.034), top), part('torso', box(0.009, 0.036, 0.004).rotateZ(-0.16), COAL[0], ...front(0.078, 0.085, 0.038), top), ...round(9, (a) => [part('torso', box(0.007, 0.0022, 0.003).rotateZ(a), TEAL, front(0.078, 0.085, 0)[0] + Math.cos(a) * 0.027, 0.085 + Math.sin(a) * 0.027, front(0.078, 0.085, 0.0375)[2], top)]));
  // The towel round his neck, both ends hanging down in front, with stripes and a fringe
  const neck = Array.from({ length: 9 }, (_, i) => { const a = -1.9 + i * 0.475; return [Math.sin(a) * 0.137, 0.207, Math.cos(a) * 0.125]; });
  out.push(...strap('torso', neck, 0.05, 0.02, (i) => (i % 2 ? CREAM : 0xddd6c4), (a) => V(a.x, 0.09, a.z).normalize(), top), ...sides((s) => {
    const len = s < 0 ? 5 : 4, pts = Array.from({ length: len + 1 }, (_, i) => front(s * (0.1 - i * 0.004), 0.2 - i * 0.045, 0.042)), end = pts.at(-1);
    return [...strap('torso', [neck[s < 0 ? 0 : 8], pts[0]], 0.05, 0.02, CREAM, V(s * 0.3, 0.6, -0.7), top), ...strap('torso', pts, 0.054, 0.013, (i) => (i % 2 ? CREAM : 0xddd6c4), V(0, 0, -1), top), ...[0.012, 0.024].map((d) => part('torso', box(0.056, 0.006, 0.0145), TEAL, end[0], end[1] + d, end[2], top)), ...Array.from({ length: 8 }, (_, i) => part('torso', box(0.003, 0.012, 0.004), CREAM, end[0] - 0.024 + i * 0.0068, end[1] - 0.01, end[2], top))];
  }));
  // --- The gym bag on his back, with its strap across him, a bottle and a key ring ---
  const B = [0, -0.045, 0.285];
  out.push(part('torso', tube(0.08, 0.08, 0.27, 12).rotateZ(H), COAL[1], ...B), ...[-0.075, 0.075].map((x) => part('torso', tube(0.0825, 0.0825, 0.022, 12).rotateZ(H), COAL[2], B[0] + x, B[1], B[2])), ...sides((s) => [part('torso', tube(0.0815, 0.074, 0.016, 12).rotateZ(-s * H), TEAL, s * 0.14, B[1], B[2]), part('torso', hoop(0.03, 0.005, 14).rotateZ(H), COAL[2], s * 0.15, B[1], B[2])]),
    part('torso', box(0.21, 0.004, 0.008), STEEL, B[0], B[1] + 0.0805, B[2]), part('torso', box(0.012, 0.012, 0.012), STEEL, 0.07, B[1] + 0.083, B[2]), part('torso', box(0.11, 0.06, 0.02), COAL[0], 0, B[1] - 0.005, B[2] + 0.078), part('torso', box(0.112, 0.014, 0.023), TEAL, 0, B[1] + 0.02, B[2] + 0.078), part('torso', box(0.007, 0.03, 0.024).rotateZ(-0.16), CREAM, 0, B[1] - 0.012, B[2] + 0.079));
  out.push(...sides((s) => strap('torso', [[s * 0.045, B[1] + 0.06, B[2] + 0.05], [s * 0.04, B[1] + 0.12, B[2] + 0.012], [0, B[1] + 0.135, B[2]]], 0.014, 0.006, COAL[2], V(0, 0.6, 1))));
  out.push(part('torso', tube(0.021, 0.021, 0.085, 12), 0x5fb0bd, -0.175, B[1] + 0.005, B[2] - 0.01), part('torso', tube(0.012, 0.018, 0.018, 12), COAL[0], -0.175, B[1] + 0.056, B[2] - 0.01), part('torso', hoop(0.0225, 0.004, 16), COAL[2], -0.175, B[1] + 0.01, B[2] - 0.01), part('torso', hoop(0.014, 0.002, 14).rotateX(H), STEEL, 0.16, B[1] - 0.05, B[2] + 0.02), ...[-0.2, 0.25].map((t, i) => part('torso', box(0.007, 0.03, 0.003).rotateZ(t), i ? 0xc79a4a : STEEL, 0.16 + t * 0.03, B[1] - 0.077, B[2] + 0.02)));
  const sling = [[-0.12, B[1] + 0.03, 0.235], skin(6, 0.5, 0.02, 0.045), skin(7, 0.5, 0.1, 0.045), [-0.1, 0.2, -0.02], front(-0.085, 0.15, 0.066), front(-0.045, 0.09, 0.062), front(0, 0.02, 0.06), front(0.05, -0.05, 0.056), skin(1, 0.4, -0.09, 0.045), skin(2, 0.5, -0.105, 0.045), skin(3, 0.6, -0.1, 0.045), [0.12, B[1] - 0.03, 0.235]];
  out.push(...strap('torso', sling, 0.026, 0.007, COAL[0], (a) => V(a.x * 0.6, a.y > 0.17 ? 1 : 0, a.z).normalize(), top), part('torso', box(0.036, 0.024, 0.01).rotateZ(0.9), STEEL, ...front(0.012, 0.003, 0.064), top));
  // --- Arms: sleeves pushed up, patched elbows, taped forearms ---
  for (const s of ['L', 'R']) {
    out.push(part('U' + s, new THREE.LatheGeometry([[0.08, 0], [0.101, 0.22], [0.095, 0.36], [0.102, 0.52], [0.094, 0.7], [0.097, 0.86], [0.086, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 9).rotateX(H), SAGE[1]), part('U' + s, tube(0.1035, 0.1035, 0.03, 9).rotateX(H), CREAM, 0, 0, 0.5), part('U' + s, tube(0.1035, 0.1035, 0.03, 9).rotateX(H), CREAM, 0, 0, 0.56));
    out.push(part('F' + s, new THREE.LatheGeometry([[0.086, 0], [0.101, 0.14], [0.105, 0.24]].map(([r, y]) => new THREE.Vector2(r, y)), 9).rotateX(H), SAGE[0]), ...[0.24, 0.3].map((z, i) => part('F' + s, tube(0.107 - i * 0.004, 0.107 - i * 0.003, 0.06, 9).rotateX(H), i ? DARK : SAGE[2], 0, 0, z)));
    for (let i = 0; i < 8; i++) out.push(part('F' + s, tube(0.0905 - i * 0.0022, 0.0925 - i * 0.0022, 0.085, 9).rotateY(i * 0.4).rotateX(H + (i % 2 ? 0.09 : -0.07)), TAPE[i % 2], 0, 0, 0.4 + i * 0.075));
  }
  // --- His weapons: the fists ---
  for (const [on, b, side] of [['L', -1, 0], ['R', 1, 1]]) {
    const cx = -b * 0.024;
    // Tape around the wrist and the palm, with a loose end
    for (let i = 0; i < 6; i++) out.push(part(on, tube(0.057 + i * 0.0022, 0.059 + i * 0.0022, 0.019, 12).rotateX(H + (i % 2 ? 0.1 : -0.08)), TAPE[i % 2], cx, 0, 0.044 + i * 0.0165));
    out.push(...[-0.026, -0.008, 0.01, 0.028].map((z, i) => part(on, box(0.0505, 0.096, 0.0195).rotateX((i % 2 ? 0.06 : -0.05)), TAPE[(i + 1) % 2], -b * 0.0255, 0, z)), ...strap(on, [[cx, -0.062, 0.1], [cx + b * 0.006, -0.085, 0.118], [cx - b * 0.004, -0.108, 0.112], [cx + b * 0.008, -0.13, 0.128]], 0.015, 0.003, TAPE[0], V(b, 0.2, 0)));
    // A leather pad over the knuckles, stitched, worn pale where it hits
    out.push(part(on, box(0.013, 0.088, 0.036), LEATHER, b * 0.005, 0, -0.026), part(on, box(0.014, 0.07, 0.016), 0x8d6a4c, b * 0.0055, 0, -0.03), ...[-0.0415, -0.0105].flatMap((z) => Array.from({ length: 7 }, (_, i) => part(on, box(0.003, 0.007, 0.002), CREAM, b * 0.012, -0.036 + i * 0.012, z))), ...[-1, 1].map((y) => part(on, tube(0.0055, 0.0055, 0.005, 8).rotateZ(H), STEEL, b * 0.012, y * 0.037, -0.02)));
    // The counter: three lamps in a steel box, one for every stage
    out.push(part(on, box(0.016, 0.082, 0.03), COAL[0], b * 0.007, 0, 0.016), part(on, box(0.018, 0.086, 0.004), STEEL, b * 0.007, 0, 0.032), part(on, box(0.018, 0.086, 0.004), STEEL, b * 0.007, 0, 0), ...[0, 1, 2].flatMap((i) => [part(on, hoop(0.0105, 0.0025, 14, 5).rotateZ(H), STEEL, b * 0.016, (i - 1) * 0.027, 0.016), part(on, tube(0.0085, 0.0085, 0.006, 12).rotateZ(H), 0x15171a, b * 0.0145, (i - 1) * 0.027, 0.016),
      part(on, ball(0.0105, 2).scale(0.75, 1, 1), LAMPS[i], b * 0.017, (i - 1) * 0.027, 0.016, { glow: true, lamp: { side, stage: i + 1 } })]));
    // The weight: a steel ring of small gym plates that turns, faster while the fist winds up
    const spin = { id: 'w', at: [cx, 0, 0.09], tilt: [H, 0, 0], speed: b * 0.6, side };
    out.push({ on, geo: hoop(0.083, 0.0055, 28, 6), c: STEEL, spin }, { on, geo: hoop(0.076, 0.003, 28, 5), c: COAL[2], spin }, ...round(5, (a) => [{ on, geo: tube(0.0145, 0.0145, 0.02, 12).translate(0.086, 0, 0).rotateY(a), c: COAL[1], spin }, { on, geo: tube(0.0155, 0.0155, 0.006, 12).translate(0.086, 0.008, 0).rotateY(a), c: TEAL, spin }, { on, geo: tube(0.0155, 0.0155, 0.006, 12).translate(0.086, -0.008, 0).rotateY(a), c: TEAL, spin }, { on, geo: tube(0.005, 0.005, 0.0235, 8).translate(0.086, 0, 0).rotateY(a), c: STEEL, spin }]));
  }
  return out;
}

export const OUTFITS = { strongest, king, onehit };
