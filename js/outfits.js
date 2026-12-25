import * as THREE from 'three';
import { H, V, box, tube, ball, hoop, cone, sides, TORSO, HEAD, girth, shape, cloth, strap, front, skin, plate, part, ALL, BACK, HANDS, around, row, limb, elbow, band, lames, scales, blade, tilted, handle, gauntlet, pauldron, hang, belt } from './tailor.js?v=261225.1738.61d1';

// The detailed outfits (js/gear.js puts them on): one function per fighter that gives a list of parts. Our own designs.
// The first eight fighters are here, the ones from js/roster.js in js/wardrobe.js; who's in neither yet wears what's in LOOKS in gear.js.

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

// ---------- 4. Super Saiyan Gorilla: the sun courier ----------
// Someone who carries daylight across the sky: an ivory flight jacket with lightning trims, a scarf of storm blue, a copper sun
// between two folded sails on his back, a crown of rays, and a burning glass on each hand to pull the light together.
function saiyan() {
  const IVORY = [0xefe6d0, 0xe2d6bb, 0xf6efdd], COPPER = 0xc9773a, PALE = 0xf0b070, STORM = [0x24507a, 0x1c4066, 0x2f628f], SUN = 0xffd23c, SKY = 0x58d0ff, HIDE = 0x5b3724;
  const out = [], coat = { whole: true }, zig = (n, x0, y0, dx, dy, w) => Array.from({ length: n + 1 }, (_, i) => [x0 + i * dx + (i % 2 ? w : -w), y0 + i * dy]);
  // --- The jacket: padded, closed to one side, copper buttons, lightning down both flanks ---
  const rows = Array.from({ length: 12 }, (_, i) => -0.205 + i * 0.0365);
  out.push(...cloth('torso', TORSO, rows, ALL, (r) => (r % 2 ? 0.023 : 0.015), (r, k) => IVORY[((r >> 1) + k) % 3], coat));
  out.push(...strap('torso', rows.map((y) => front(0.045 + y * 0.12, y, 0.026)), 0.016, 0.009, COPPER, V(0, 0, -1), coat), ...row(5, (i) => [part('torso', tube(0.009, 0.009, 0.008, 10).rotateX(H), PALE, ...front(0.02 + i * 0.006, -0.14 + i * 0.065, 0.029), coat), part('torso', box(0.034, 0.005, 0.005), HIDE, ...front(0.034 + i * 0.006, -0.14 + i * 0.065, 0.03), coat)]));
  out.push(...sides((s) => { const k = s > 0 ? 2 : 6; return strap('torso', zig(7, 0.5, -0.17, 0, 0.044, 0.22).map(([u, y]) => skin(k, u, y, 0.027)), 0.012, 0.006, SUN, (a) => V(a.x, 0, a.z).normalize(), { glow: true, ...coat }); }));
  // Skirt of four copper-edged panels, a hide belt with pouches
  out.push(...[[1, 2], [3], [6], [7, 8]].flatMap((p) => cloth('torso', TORSO, [-0.3, -0.286, -0.24, -0.185], p, (r) => [0.062, 0.058, 0.038, 0.018][r], (r, k) => (r === 0 ? COPPER : STORM[(r + k) % 3]), coat)), ...belt(-0.165, HIDE, COPPER, 0.029, coat), ...sides((s) => [part('torso', box(0.042, 0.044, 0.026), HIDE, ...front(s * 0.082, -0.172, 0.042), coat), part('torso', box(0.044, 0.016, 0.029), 0x744a32, ...front(s * 0.082, -0.156, 0.042), coat), part('torso', ball(0.0048, 1), PALE, ...front(s * 0.082, -0.163, 0.059), coat)]),
    part('torso', tube(0.03, 0.03, 0.012, 16).rotateX(H), COPPER, ...front(0, -0.165, 0.042), coat), ...around(8, (a) => [part('torso', cone(0.007, 0.018, 4).rotateZ(-a), PALE, front(0, -0.165, 0)[0] + Math.sin(a) * 0.032, -0.165 + Math.cos(a) * 0.032, front(0, -0.165, 0.046)[2], coat)]), part('torso', ball(0.014, 2).scale(1, 1, 0.5), SUN, ...front(0, -0.165, 0.049), { glow: true, ...coat }));
  // --- Storm scarf: three rolls round the neck, two tails that blow back over his shoulder ---
  out.push(...[0, 1, 2].map((i) => part('torso', new THREE.TorusGeometry(0.118 - i * 0.009, 0.019, 6, 16).scale(1.05, 0.98, 1).rotateX(H + 0.07 * (i - 1)), STORM[i], 0, 0.178 + i * 0.021, 0.0, coat)));
  out.push(...[[0.06, 0.36, 0.05], [0.115, 0.29, 0.0]].flatMap(([x, len, lift], t) => { const n = 6, pts = Array.from({ length: n }, (_, i) => [x + Math.sin(i * 1.1 + t) * 0.014 + i * 0.009, 0.205 - i * i * 0.0065 + lift * (i / n), 0.1 + i * len / n]); return [...strap('torso', pts, 0.058, 0.008, (i) => STORM[(i + t) % 3], V(0.1, 1, 0.3)), ...strap('torso', [pts.at(-1), [pts.at(-1)[0] + 0.004, pts.at(-1)[1] - 0.012, pts.at(-1)[2] + 0.014]], 0.06, 0.009, COPPER, V(0.1, 1, 0.3))]; }));
  // --- Copper shoulders, feathered like a wing ---
  out.push(...sides((s) => pauldron(s, 3, [COPPER, PALE, COPPER], HIDE, { more: coat })));
  // --- The sun on his back: a disc with rays that turn, and two folded sails on copper ribs ---
  const G = [0, 0.02, 0.232], spin = { id: 'sun', at: G, tilt: [H, 0, 0], speed: 0.5, side: 2 };
  out.push(part('torso', box(0.12, 0.17, 0.03), HIDE, 0, 0.02, 0.178), part('torso', tube(0.074, 0.08, 0.02, 24).rotateX(H), COPPER, 0, 0.02, 0.208), part('torso', hoop(0.062, 0.006, 30).rotateX(H), PALE, 0, 0.02, 0.22), part('torso', ball(0.042, 2).scale(1, 1, 0.45), SUN, 0, 0.02, 0.222, { glow: true }));
  out.push(...around(12, (a, i) => [{ on: 'torso', geo: cone(i % 2 ? 0.01 : 0.014, i % 2 ? 0.04 : 0.062, 4).scale(1, 1, 0.45).rotateX(H).translate(0, 0, i % 2 ? 0.1 : 0.11).rotateY(a), c: i % 2 ? PALE : COPPER, spin }]), { on: 'torso', geo: hoop(0.084, 0.0045, 36), c: PALE, spin }, ...around(12, (a) => [{ on: 'torso', geo: ball(0.0045, 1).translate(0, 0, 0.0845).rotateY(a + 0.262), c: SUN, glow: true, spin }]));
  out.push(...sides((s) => row(5, (i) => {
    const a = 0.45 + i * 0.3, len = 0.36 - i * 0.034, root = [s * 0.07, 0.06, 0.2], tip = [root[0] + s * Math.sin(a) * len, root[1] + Math.cos(a) * len, 0.235 + i * 0.022], b = 0.45 + (i + 1) * 0.3, l2 = len * 0.86, next = [root[0] + s * Math.sin(b - 0.06) * l2, root[1] + Math.cos(b - 0.06) * l2, 0.25 + i * 0.022];
    const web = (k, c, z) => ({ on: 'torso', geo: new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...root, ...tip, ...next].map((v, n) => (n % 3 === 2 ? v + z : root[n % 3] + (v - root[n % 3]) * k)), 3)), c });
    return [...strap('torso', [root, tip], 0.009, 0.009, COPPER, V(0, 0, 1)), part('torso', ball(0.0085, 1), PALE, ...tip), web(0.99, i % 2 ? IVORY[0] : IVORY[1], 0), web(0.62, STORM[i % 3], 0.003), web(0.3, SUN, 0.006)];
  })));
  // --- Head: a copper band with rays swept back, a sun stone, side guards, a tuft of golden braids behind ---
  out.push(...cloth('head', HEAD, [0.054, 0.061, 0.083, 0.09], ALL, (r) => [0.006, 0.012, 0.012, 0.006][r], (r) => (r === 1 ? HIDE : COPPER)), part('head', tube(0.024, 0.027, 0.012, 16).rotateX(H), PALE, 0, 0.073, -0.121), part('head', ball(0.017, 2).scale(1, 1, 0.6), SUN, 0, 0.073, -0.128, { glow: true }));
  out.push(...row(9, (i) => { const u = (i - 4) / 4, len = 0.17 - Math.abs(u) * 0.055, g = plate('head', [[-0.013, 0], [0.013, 0], [0.017, len * 0.4], [0, len], [-0.017, len * 0.4]], 0.008, i % 2 ? PALE : COPPER), h = plate('head', [[-0.005, 0.012], [0.005, 0.012], [0.006, len * 0.4], [0, len * 0.72], [-0.006, len * 0.4]], 0.011, SUN), set = (q) => q.rotateX(-0.12 - Math.abs(u) * 0.3).translate(0, 0.075, -0.108).rotateY(-u * 1.75); return [{ ...g, geo: set(g.geo) }, { ...h, geo: set(h.geo), glow: true }]; }));
  out.push(...sides((s) => [part('head', tube(0.03, 0.034, 0.016, 14).rotateZ(H), COPPER, s * 0.119, 0.015, 0.005), part('head', tube(0.017, 0.017, 0.018, 12).rotateZ(H), SKY, s * 0.12, 0.015, 0.005, { glow: true }), ...strap('head', [[s * 0.119, -0.012, -0.005], [s * 0.108, -0.055, -0.03], [s * 0.088, -0.09, -0.058]], 0.022, 0.009, COPPER, V(s, 0, 0)), ...strap('head', [[s * 0.122, -0.012, -0.005], [s * 0.111, -0.055, -0.03], [s * 0.091, -0.088, -0.057]], 0.008, 0.011, PALE, V(s, 0, 0))]),
    ...[-0.05, 0, 0.05].flatMap((x, t) => row(6, (i) => [part('head', ball(0.017 - i * 0.0013, 1).scale(1, 1.15, 1), i % 2 ? 0xf2b838 : 0xffd766, x * (1 + i * 0.12), 0.035 - i * 0.0235, 0.118 + Math.sin(i * 0.6) * 0.022)]).concat(part('head', hoop(0.0115, 0.004, 10, 5), COPPER, x * 1.7, -0.105, 0.118))));
  // --- Arms ---
  for (const s of ['L', 'R']) {
    out.push(elbow(s, IVORY[1]), limb('U' + s, [[0.08, 0], [0.1, 0.22], [0.097, 0.42], [0.103, 0.6], [0.096, 0.8], [0.09, 1]], IVORY[0]), band('U' + s, 0.4, 0.103, 0.05, STORM[0]), band('U' + s, 0.445, 0.1045, 0.014, COPPER), band('U' + s, 0.355, 0.1045, 0.014, COPPER), ...lames('U' + s, 0.68, 0.104, 9, [0.03, 0.11, 0.008], [COPPER, PALE], 0.2));
    out.push(limb('F' + s, [[0.086, 0], [0.101, 0.12], [0.098, 0.3], [0.104, 0.42]], IVORY[1]), ...lames('F' + s, 0.3, 0.106, 9, [0.034, 0.17, 0.008], [STORM[0], STORM[2]], 0.12), limb('F' + s, [[0.104, 0.4], [0.103, 0.62], [0.09, 0.95]], HIDE), ...[0.42, 0.66, 0.92].map((z, i) => band('F' + s, z, [0.107, 0.103, 0.093][i], 0.03, COPPER)), ...around(3, (a) => ({ on: 'F' + s, geo: box(0.012, 0.01, 0.4).translate(0, 0.1, 0.66).rotateZ(a), c: PALE })));
  }
  // --- The burning glasses: a lens on the back of each hand in a claw setting, and a ring of prongs that winds up with the beam ---
  for (const [on, b, side] of HANDS) {
    const cx = -b * 0.024;
    out.push(...gauntlet(on, b, { c: HIDE, trim: COPPER, back: STORM[0], knuckles: PALE }), ...around(6, (a) => ({ on, geo: box(0.006, 0.02, 0.07).translate(0.069, 0, 0).rotateZ(a).translate(cx, 0, 0.083), c: COPPER })));
    out.push(part(on, tube(0.028, 0.031, 0.012, 18).rotateZ(H), COPPER, b * 0.011, 0, 0.006), part(on, ball(0.0225, 3).scale(0.55, 1, 1), SKY, b * 0.018, 0, 0.006, { glow: true }), part(on, ball(0.009, 1).scale(0.5, 1, 1), 0xf4fdff, b * 0.03, 0.006, 0, { glow: true }), ...around(6, (a) => part(on, box(0.018, 0.008, 0.007), PALE, b * 0.021, Math.cos(a) * 0.0255, 0.006 + Math.sin(a) * 0.0255)));
    const turn = { id: 'w', at: [cx, 0, 0.086], tilt: [H, 0, 0], speed: b * 0.9, side: 2 };
    out.push({ on, geo: hoop(0.088, 0.004, 30, 5), c: COPPER, spin: turn }, ...around(8, (a, i) => [{ on, geo: cone(0.0085, i % 2 ? 0.026 : 0.04, 4).scale(1, 1, 0.5).rotateZ(-H).translate(i % 2 ? 0.1 : 0.107, 0, 0).rotateY(a), c: i % 2 ? PALE : COPPER, spin: turn }, i % 2 ? { on, geo: ball(0.006, 1).translate(0.09, 0.006, 0).rotateY(a), c: SUN, glow: true, spin: turn } : { on, geo: box(0.012, 0.014, 0.016).translate(0.088, 0, 0).rotateY(a), c: HIDE, spin: turn }]));
  }
  return out;
}

// ---------- 5. Slingshot Simian: the harbour acrobat ----------
// Everything on him stretches: a teal and coral show suit held together by rubber bands, goggles and a rolled cap, coils of bungee
// at his hip, a huge slingshot on his back with a ball still in it, and bumper gloves with springs at the wrists.
function simian() {
  const TEAL = [0x1f8f88, 0x1a7d78, 0x27a39a], CORAL = 0xff6f59, SAND = 0xf3e3c3, INK = 0x243746, RUBBER = 0xe9a23b, WOOD = [0x8a5a34, 0x774b2a, 0x9c6a40], MINT = 0x9ffbe6, STEEL = 0xaab4ba;
  const out = [], suit = { whole: true };
  // --- Show suit: one shoulder, stripes that lean, a star, a waistband of laced rubber ---
  const rows = Array.from({ length: 10 }, (_, i) => -0.21 + i * 0.044);
  out.push(...cloth('torso', TORSO, rows, ALL, 0.013, (r, k) => ((r + k) % 5 === 0 ? SAND : TEAL[(r + k) % 3]), suit), ...strap('torso', Array.from({ length: 9 }, (_, i) => front(-0.105 + i * 0.024, 0.185 - i * 0.034, 0.021)), 0.056, 0.008, CORAL, V(0, 0, -1), suit), ...[-1, 1].flatMap((e) => strap('torso', Array.from({ length: 9 }, (_, i) => front(-0.105 + i * 0.024 + e * 0.022, 0.185 - i * 0.034 + e * 0.017, 0.0245)), 0.005, 0.006, SAND, V(0, 0, -1), suit)));
  const star = (r, q) => Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, d = i % 2 ? r * q : r; return [Math.sin(a) * d, Math.cos(a) * d]; }), at = front(0.072, 0.095, 0.022);
  out.push(plate('torso', star(0.036, 0.45), 0.01, SAND, (u, v, w) => [at[0] + u, at[1] + v, at[2] + w], suit), plate('torso', star(0.025, 0.45), 0.014, CORAL, (u, v, w) => [at[0] + u, at[1] + v, at[2] + w], suit));
  out.push(...belt(-0.155, INK, RUBBER, 0.028, suit), ...row(7, (i) => { const x = (i - 3) * 0.022; return strap('torso', [front(x - 0.009, -0.174, 0.036), front(x + 0.009, -0.136, 0.036)], 0.005, 0.005, i % 2 ? CORAL : SAND, V(0, 0, -1), suit); }), ...cloth('torso', TORSO, [-0.235, -0.215, -0.182], ALL, (r) => [0.034, 0.026, 0.018][r], (r, k) => (k % 2 ? CORAL : SAND), suit));
  // Rubber bands crossed over his back and shoulders, on steel rings
  out.push(...sides((s) => [...strap('torso', [front(s * 0.09, 0.16, 0.026), [s * 0.112, 0.21, -0.05], [s * 0.1, 0.212, 0.04], skin(s > 0 ? 3 : 5, 0.5, 0.12, 0.03), skin(4, s > 0 ? 0.9 : 0.1, 0.03, 0.03), skin(s > 0 ? 5 : 3, 0.4, -0.08, 0.03), skin(s > 0 ? 6 : 2, 0.5, -0.14, 0.032)], 0.022, 0.01, RUBBER, (a) => V(a.x, Math.max(0, a.y - 0.13) * 6, a.z).normalize(), suit), part('torso', hoop(0.017, 0.005, 14).rotateX(H), STEEL, ...front(s * 0.09, 0.152, 0.032), suit)]), part('torso', hoop(0.026, 0.006, 18).rotateX(H), STEEL, 0, 0.03, 0.195, suit));
  // Neckerchief with a knot at the side
  out.push(part('torso', new THREE.TorusGeometry(0.117, 0.017, 6, 16).rotateX(H), CORAL, 0, 0.196, 0, suit), part('torso', new THREE.TorusGeometry(0.108, 0.013, 6, 16).rotateX(H), SAND, 0, 0.212, 0, suit), part('torso', ball(0.024, 1), CORAL, 0.09, 0.19, -0.1, suit), ...[-0.35, 0.3].map((t) => part('torso', cone(0.024, 0.085, 4).scale(1, 1, 0.35).rotateZ(t), CORAL, 0.09 + t * 0.09, 0.145, -0.125, suit)));
  // Coils of bungee at his hip, with hooks
  for (const s of [1]) out.push(...[0, 1, 2, 3].map((i) => part('torso', new THREE.TorusGeometry(0.052 - (i % 2) * 0.006, 0.0085, 6, 18).rotateY(H).rotateZ(0.12 * (i - 1.5)), i % 2 ? CORAL : RUBBER, s * (0.186 + i * 0.012), -0.13, 0.03, suit)), part('torso', box(0.06, 0.02, 0.026), INK, s * 0.195, -0.085, 0.03, suit), part('torso', new THREE.TorusGeometry(0.016, 0.0045, 6, 12, 4.4), STEEL, s * 0.212, -0.195, 0.03, suit));
  // --- The slingshot on his back: carved fork, bands to a leather pocket, a painted ball in it ---
  const Y = 0.0, Z = 0.225, arm = (s) => [[0, Y - 0.02, Z], [s * 0.05, Y + 0.05, Z], [s * 0.105, Y + 0.12, Z + 0.004], [s * 0.12, Y + 0.21, Z + 0.006], [s * 0.112, Y + 0.275, Z + 0.004]];
  out.push(...strap('torso', [[0, Y - 0.23, Z], [0.004, Y - 0.14, Z], [0, Y - 0.02, Z]], 0.04, 0.036, (i) => WOOD[i], V(0, 0, 1)), ...sides((s) => [...strap('torso', arm(s), 0.034, 0.032, (i) => WOOD[i % 3], V(0, 0, 1)), ...[0.225, 0.24, 0.255].map((y) => part('torso', hoop(0.021, 0.0045, 12, 5), RUBBER, s * 0.116, Y + y, Z + 0.005)), part('torso', ball(0.021, 1), WOOD[2], s * 0.112, Y + 0.287, Z + 0.004)]), ...row(7, (i) => [part('torso', tube(0.0245, 0.0245, 0.011, 10).rotateZ(i % 2 ? 0.16 : -0.16), i % 2 ? CORAL : INK, 0.002, Y - 0.215 + i * 0.014, Z)]));
  out.push(...sides((s) => [0, 1].flatMap((n) => strap('torso', [[s * 0.116, Y + 0.232 + n * 0.018, Z + 0.02], [s * 0.074, Y + 0.17 + n * 0.012, Z + 0.075], [s * 0.034, Y + 0.115 + n * 0.008, Z + 0.105]], 0.011, 0.006, RUBBER, V(0, 0, 1)))), part('torso', box(0.074, 0.05, 0.012), 0x5b3724, 0, Y + 0.115, Z + 0.112), part('torso', ball(0.036, 2), INK, 0, Y + 0.118, Z + 0.09), part('torso', hoop(0.0365, 0.005, 18).rotateX(0.5), CORAL, 0, Y + 0.118, Z + 0.09), part('torso', box(0.05, 0.11, 0.05), INK, 0, Y + 0.0, 0.19), part('torso', hoop(0.034, 0.006, 16).rotateX(H), STEEL, 0, Y - 0.02, Z + 0.02));
  // --- Head: a rolled cap with a button, goggles pushed up, a whistle strap ---
  const dome = [0.05, 0.06, 0.085, 0.108, 0.128, 0.142];
  out.push(...cloth('head', HEAD, dome, ALL, (r) => [0.014, 0.022, 0.02, 0.008, -0.014, -0.05][r], (r, k) => (r < 2 ? (k % 2 ? CORAL : 0xe85d49) : TEAL[(k + r) % 3])), part('head', ball(0.017, 1), SAND, 0, 0.147, 0), ...row(10, (i) => { const [x, , z] = skin(i, 0, 0.072, 0.0235, HEAD); return [part('head', box(0.006, 0.02, 0.006), SAND, x, 0.072, z)]; }));
  out.push(...sides((s) => [part('head', tube(0.0325, 0.036, 0.026, 18).rotateX(H - 0.32), INK, s * 0.04, 0.094, -0.121), part('head', hoop(0.0325, 0.0055, 20).rotateX(H - 0.32), STEEL, s * 0.04, 0.0985, -0.134), part('head', ball(0.028, 2).scale(1, 1, 0.35).rotateX(-0.32), MINT, s * 0.04, 0.098, -0.1325, { glow: true }), part('head', box(0.014, 0.004, 0.004).rotateZ(0.7), 0xffffff, s * 0.04 - 0.008, 0.109, -0.143, { glow: true })]), part('head', box(0.018, 0.01, 0.012), STEEL, 0, 0.095, -0.133), ...cloth('head', HEAD, [0.079, 0.101], BACK, (r) => [0.024, 0.017][r], () => INK));
  out.push(...sides((s) => strap('head', [[s * 0.118, 0.045, -0.01], [s * 0.114, -0.03, -0.02], [s * 0.09, -0.1, -0.035], [0, -0.128, -0.05]], 0.012, 0.005, INK, V(s, -0.4, 0))));
  // --- Arms: wound with rubber bands, so they can stretch ---
  for (const s of ['L', 'R']) {
    out.push(elbow(s, INK, 0.097), limb('U' + s, [[0.085, 0], [0.1, 0.12], [0.098, 0.4], [0.102, 0.44]], TEAL[1]), band('U' + s, 0.42, 0.1045, 0.05, CORAL), band('U' + s, 0.465, 0.105, 0.016, SAND), limb('U' + s, [[0.094, 0.45], [0.096, 0.7], [0.092, 1]], INK), ...row(5, (i) => [band('U' + s, 0.55 + i * 0.085, 0.099, 0.03, i % 2 ? RUBBER : CORAL)]));
    out.push(limb('F' + s, [[0.096, 0], [0.095, 0.5], [0.084, 0.96]], INK), ...row(9, (i) => [{ on: 'F' + s, geo: tube(0.1015 - i * 0.0016, 0.1015 - i * 0.0016, 0.034, 9).rotateY(i * 0.35).rotateX(H + (i % 2 ? 0.05 : -0.05)).translate(0, 0, 0.09 + i * 0.1), c: [RUBBER, CORAL, SAND][i % 3] }]));
  }
  // --- Bumper gloves: a spring round the wrist, a rubber bumper over the knuckles, a pull ring that turns ---
  for (const [on, b, side] of HANDS) {
    const cx = -b * 0.024;
    out.push(...gauntlet(on, b, { c: INK, trim: STEEL, back: TEAL[0], knuckles: CORAL }), ...row(4, (i) => [part(on, new THREE.TorusGeometry(0.0665 + i * 0.0025, 0.0055, 6, 20).rotateY(i % 2 ? 0.14 : -0.14), i % 2 ? STEEL : RUBBER, cx, 0, 0.054 + i * 0.0185)]));
    out.push(...row(4, (i) => [part(on, ball(0.0145, 1).scale(0.85, 0.85, 1), CORAL, b * 0.015, -0.0335 + i * 0.0223, -0.034), part(on, ball(0.006, 1).scale(0.6, 1, 1), SAND, b * 0.0265, -0.0335 + i * 0.0223, -0.034)]), plate(on, star(0.021, 0.45), 0.006, SAND, (u, v, w) => [b * 0.0095 + w, v, 0.008 + u]), part(on, tube(0.0085, 0.0085, 0.01, 10).rotateZ(H), MINT, b * 0.012, 0, 0.008, { glow: true }));
    const turn = { id: 'w', at: [cx, 0, 0.088], tilt: [H, 0, 0], speed: b * 1.1, side };
    out.push({ on, geo: hoop(0.0875, 0.0045, 26, 5), c: STEEL, spin: turn }, ...around(6, (a, i) => [{ on, geo: ball(0.0115, 1).translate(0.0875, 0, 0).rotateY(a), c: i % 2 ? CORAL : RUBBER, spin: turn }, { on, geo: tube(0.004, 0.004, 0.028, 6).translate(0.0875, 0, 0).rotateY(a + 0.5), c: SAND, spin: turn }]));
  }
  return out;
}

// ---------- 6. Shadow Ninja Gorilla: the night owl ----------
// Quiet as an owl: a mask with a beak and tufted brows, a cloak of feathers in plum and moss, smoke bombs on a rope belt, three
// spare logs tied to his back for whoever thinks they caught him, and iron hand guards with climbing claws and a turning spiral.
function ninja() {
  const PLUM = [0x2f2a3f, 0x272336, 0x3a344d], MOSS = [0x4d6748, 0x40583d, 0x5c7855], BONE = 0xe6dcc2, BARK = [0x6e4f34, 0x5f432b, 0x7d5b3d], IRON = 0x4a505c, PALE = 0x8b94a3, ROPE = 0xc2a26a, GLOW = 0x6fd4ff, AMBER = 0xffb648;
  const out = [], wrap = { whole: true };
  // --- Wrapped jacket, crossed at the front, with a woven under-layer ---
  out.push(...cloth('torso', TORSO, Array.from({ length: 11 }, (_, i) => -0.21 + i * 0.04), ALL, (r) => (r % 2 ? 0.017 : 0.012), (r, k) => PLUM[(r + k) % 3], wrap));
  for (const s of [-1, 1]) out.push(...strap('torso', Array.from({ length: 8 }, (_, i) => front(s * (0.092 - i * 0.026), 0.19 - i * 0.044, s > 0 ? 0.03 : 0.022)), 0.05, 0.009, MOSS[s > 0 ? 0 : 1], V(0, 0, -1), wrap), ...strap('torso', Array.from({ length: 8 }, (_, i) => front(s * (0.092 - i * 0.026) - 0.016, 0.19 - i * 0.044 - 0.012, s > 0 ? 0.034 : 0.026)), 0.006, 0.007, BONE, V(0, 0, -1), wrap));
  // --- Rope belt with smoke bombs, a knot, and a tiny carved log ---
  out.push(...[0, 1, 2].map((i) => part('torso', new THREE.TorusGeometry(1, 0.075, 6, 40).rotateX(H).scale(0.156, 0.13, 0.144), i === 1 ? 0xa98a55 : ROPE, 0, -0.13 - i * 0.017, 0, wrap)), part('torso', ball(0.026, 1), ROPE, ...front(-0.02, -0.147, 0.042), wrap), ...[-0.25, 0.2].map((t) => part('torso', tube(0.007, 0.011, 0.075, 7).rotateZ(t), ROPE, -0.02 + t * 0.12, -0.195, front(0, -0.19, 0.05)[2], wrap)));
  out.push(...[-0.095, -0.062, 0.05, 0.085].flatMap((x, i) => { const [, y, z] = front(x, -0.18, 0.042); return [part('torso', ball(0.0195, 2), i % 2 ? 0x3a3f4a : 0x2a2e37, x, y, z, wrap), part('torso', hoop(0.0197, 0.003, 14, 5), BONE, x, y, z, wrap), part('torso', tube(0.006, 0.007, 0.009, 8), PALE, x, y + 0.021, z, wrap), part('torso', tube(0.0022, 0.0022, 0.018, 5).rotateZ(0.5), ROPE, x - 0.004, y + 0.032, z, wrap), part('torso', ball(0.0035, 1), AMBER, x - 0.0085, y + 0.041, z, { glow: true, ...wrap })]; }));
  // --- Owl feathers over the shoulders and down the back ---
  out.push(...scales('torso', TORSO, [2, 3, 4, 5, 6, 7], [0.0, 0.034, 0.068, 0.102, 0.136, 0.17], 3, [0.03, 0.072, 0.18], (r) => 0.056 - r * 0.006, (r, i) => ((r + i) % 4 === 0 ? BONE : r % 2 ? MOSS[i % 3] : PLUM[(i + r) % 3]), wrap), ...scales('torso', TORSO, [1, 8], [0.075, 0.105, 0.135, 0.165], 3, [0.026, 0.06, 0.18], (r) => 0.044 - r * 0.005, (r, i) => ((r + i) % 3 === 0 ? BONE : MOSS[(i + r) % 3]), wrap));
  out.push(...sides((s) => row(3, (r) => row(6, (i) => { const a = -1.25 + i * 0.5; return [{ on: 'torso', geo: new THREE.CylinderGeometry(0.027, 0.006, 0.075, 5).scale(1, 1, 0.2).translate(0, -0.045 - r * 0.026, 0.082 + r * 0.006).rotateX(-0.22).rotateY(s * (H + a * 0.9)).translate(s * 0.15, 0.2, 0), c: (r + i) % 3 ? MOSS[(r + i) % 3] : BONE, ...wrap }]; }))));
  out.push(part('torso', new THREE.TorusGeometry(0.119, 0.02, 6, 18).rotateX(H), PLUM[2], 0, 0.196, 0, wrap), part('torso', new THREE.TorusGeometry(0.106, 0.017, 6, 18).rotateX(H), MOSS[0], 0, 0.216, 0.002, wrap));
  // --- Three spare logs, tied up ---
  out.push(...[[-0.05, -0.1, 0], [0.05, -0.1, 1], [0, -0.018, 2]].flatMap(([x, y, i]) => [part('torso', tube(0.048, 0.05, 0.27, 9).rotateY(i).rotateZ(H), BARK[i], x * 0.2, y, 0.245 + (i === 1 ? 0.082 : i === 2 ? 0.04 : 0)), ...sides((s) => [part('torso', tube(0.044, 0.044, 0.004, 12).rotateZ(H), 0xd8b98a, x * 0.2 + s * 0.136, y, 0.245 + (i === 1 ? 0.082 : i === 2 ? 0.04 : 0)), part('torso', hoop(0.026, 0.003, 14, 4).rotateZ(H), BARK[1], x * 0.2 + s * 0.139, y, 0.245 + (i === 1 ? 0.082 : i === 2 ? 0.04 : 0)), part('torso', hoop(0.011, 0.003, 10, 4).rotateZ(H), BARK[1], x * 0.2 + s * 0.139, y, 0.245 + (i === 1 ? 0.082 : i === 2 ? 0.04 : 0))])]), ...[-0.075, 0.075].flatMap((x) => [0, 1].map((n) => part('torso', new THREE.TorusGeometry(0.098, 0.007, 5, 20).rotateY(H).scale(1, 0.98, 1.02), ROPE, x + n * 0.013, -0.066, 0.284))), part('torso', tube(0.008, 0.013, 0.05, 6).rotateZ(1.1), BARK[2], 0.05, 0.045, 0.285), part('torso', box(0.03, 0.004, 0.018).rotateZ(0.5), MOSS[2], 0.078, 0.062, 0.285));
  // --- Head: a hood, an owl's mask with a beak, tufts, round amber rims, a face cloth ---
  out.push(...cloth('head', HEAD, [-0.125, -0.07, -0.02, 0.03, 0.075, 0.115, 0.14], BACK, (r) => [0.024, 0.014, 0.012, 0.012, 0.014, 0.012, -0.03][r], (r, k) => PLUM[(r + k) % 3]), ...cloth('head', HEAD, [0.083, 0.115, 0.14], [9, 0], (r) => [0.012, 0.01, -0.03][r], (r) => PLUM[r]), ...sides((s) => strap('head', [[s * 0.076, 0.1, -0.103], [s * 0.081, 0.04, -0.111], [s * 0.079, -0.05, -0.105], [s * 0.062, -0.122, -0.082]], 0.014, 0.01, MOSS[0], V(0, 0, -1))));
  out.push(...cloth('head', HEAD, [-0.128, -0.1, -0.06, -0.034], [8, 9, 0, 1], (r) => [0.004, 0.012, 0.016, 0.013][r], (r, k) => MOSS[(r + k) % 2]), ...sides((s) => [part('head', hoop(0.0265, 0.006, 20).rotateX(H).rotateY(-s * 0.14), BONE, s * 0.0355, 0.027, -0.117), part('head', hoop(0.0215, 0.0028, 20).rotateX(H).rotateY(-s * 0.14), AMBER, s * 0.0355, 0.027, -0.12, { glow: true }),
    ...row(7, (i) => { const a = -0.5 + i * 0.42; return [part('head', cone(0.009, 0.032, 4).scale(1, 1, 0.35).translate(0, 0.034, 0).rotateZ(-s * a), i % 2 ? BONE : MOSS[2], s * 0.0355, 0.027, -0.112)]; }), ...row(4, (i) => [part('head', cone(0.015 - i * 0.002, 0.1 - i * 0.013, 4).scale(1, 1, 0.4).translate(0, 0.05 - i * 0.006, 0).rotateZ(-s * (0.3 + i * 0.3)).rotateX(0.2), [PLUM[2], MOSS[0], BONE, PLUM[0]][i], s * 0.05, 0.075, -0.094 + i * 0.004)])]),
    part('head', cone(0.017, 0.055, 5).scale(1, 1, 0.8).rotateX(Math.PI - 0.35), 0xd9a441, 0, 0.002, -0.125), part('head', cone(0.011, 0.03, 5).rotateX(Math.PI - 0.35), 0xa97a2c, 0, 0.0, -0.131), part('head', ball(0.02, 1), MOSS[1], 0, -0.03, 0.125), ...[-0.35, 0.25].flatMap((t, i) => strap('head', [[0, -0.03, 0.13], [t * 0.12, -0.075, 0.155 + i * 0.01], [t * 0.2, -0.125, 0.165 + i * 0.02], [t * 0.17, -0.17, 0.155 + i * 0.03]], 0.026, 0.005, MOSS[i], V(0, 0.2, 1))));
  // --- Arms: tight wraps, throwing spikes in a holder, bark guards ---
  for (const s of ['L', 'R']) {
    out.push(elbow(s, PLUM[1], 0.097), limb('U' + s, [[0.082, 0], [0.098, 0.16], [0.096, 1]], PLUM[0]), ...row(4, (i) => [{ on: 'U' + s, geo: tube(0.1005, 0.1005, 0.05, 9).rotateX(H + (i % 2 ? 0.06 : -0.06)).translate(0, 0, 0.48 + i * 0.12), c: i % 2 ? MOSS[1] : PLUM[2] }]), ...lames('U' + s, 0.3, 0.1035, 8, [0.036, 0.2, 0.008], [MOSS[0], BONE, MOSS[2], PLUM[2]], 0.3));
    out.push(limb('F' + s, [[0.096, 0], [0.095, 0.5], [0.083, 0.96]], PLUM[1]), ...row(4, (i) => [{ on: 'F' + s, geo: tube(0.0985 - i * 0.002, 0.0985 - i * 0.002, 0.05, 9).rotateX(H + (i % 2 ? 0.06 : -0.06)).translate(0, 0, 0.12 + i * 0.11), c: i % 2 ? MOSS[0] : BONE }]), ...around(7, (a, i) => ({ on: 'F' + s, geo: box(0.056, 0.012, 0.32).translate(0, 0.093, 0.74).rotateZ(a), c: BARK[i % 3] })), ...[0.62, 0.86].map((z) => band('F' + s, z, 0.103, 0.022, ROPE)));
  }
  // --- Hand guards: three climbing claws over the fingers, and a spiral in the palm that turns with the orb ---
  for (const [on, b, side] of HANDS) {
    const cx = -b * 0.024;
    out.push(...gauntlet(on, b, { c: PLUM[0], trim: IRON, back: IRON, knuckles: PALE }), ...row(3, (i) => { const y = (i - 1) * 0.027; return [...strap(on, [[b * 0.012, y, -0.02], [b * 0.021, y, -0.06], [b * 0.019, y, -0.1], [b * 0.006, y, -0.134]], 0.011, 0.007, PALE, V(b, 0, 0)), part(on, cone(0.0062, 0.036, 4).rotateX(-H).rotateY(-b * 0.55), BONE, -b * 0.002, y, -0.149), part(on, ball(0.0075, 1), IRON, b * 0.014, y, -0.022)]; }));
    out.push(...row(2, (i) => [part(on, new THREE.TorusGeometry(0.0675 + i * 0.004, 0.005, 5, 20), ROPE, cx, 0, 0.066 + i * 0.03)]), part(on, new THREE.OctahedronGeometry(0.0125).scale(0.6, 1, 1), GLOW, b * 0.012, 0, 0.012, { glow: true }));
    const turn = { id: 'w', at: [cx, 0, 0.09], tilt: [H, 0, 0], speed: b * 0.8, side };
    out.push({ on, geo: hoop(0.0845, 0.0035, 28, 5), c: IRON, spin: turn }, ...around(3, (a) => row(7, (i) => [{ on, geo: ball(0.0085 - i * 0.0009, 1).scale(1.4, 0.8, 1).translate(0.0845 + i * 0.0035, 0, 0).rotateY(a + i * 0.13), c: i < 3 ? 0xd9f6ff : GLOW, glow: true, spin: turn }])));
  }
  return out;
}

// ---------- 7. Midnight Toll: the bell-ringer who keeps the hours ----------
// His hat is a bell. A clock with moving hands on his chest, gears on his shoulders, a case with a pendulum and weights on his back,
// a ring of keys, and gloves that end in dials: they race when time is about to stop.
function toll() {
  const PLUM = [0x43305c, 0x39294f, 0x4f3a6b], BRASS = 0xc99a45, PALE = 0xf0d596, DARK = 0x7a5522, CREAM = 0xf1ead6, INK = 0x231d2e, TEAL = 0x2f6d72, GLOW = 0xb79bff, WOOD = [0x5a3524, 0x4a2b1d];
  const out = [], coat = { whole: true };
  const gear = (r, n, t) => [tube(r, r, t, 22), ...around(n, (a) => box(r * 0.42, t, r * 0.3).translate(r * 1.08, 0, 0).rotateY(a))];
  // --- Bell-ringer's coat: broad cuffs of brass at the edge, tails, and a waistcoat with a chain ---
  const rows = Array.from({ length: 10 }, (_, i) => -0.2 + i * 0.0435);
  out.push(...cloth('torso', TORSO, rows, BACK, (r) => 0.016 + (r % 3 === 1 ? 0.004 : 0), (r, k) => PLUM[(r + k) % 3], coat), ...cloth('torso', TORSO, rows, [9, 0], 0.011, (r, k) => (r % 2 ? TEAL : 0x285e63), coat), ...sides((s) => strap('torso', rows.map((y) => front(s * 0.6 * girth(TORSO, y)[0], y, 0.023)), 0.03, 0.011, BRASS, V(0, 0, -1), coat)), ...sides((s) => strap('torso', rows.map((y) => front(s * 0.6 * girth(TORSO, y)[0], y, 0.027)), 0.017, 0.011, PLUM[1], V(0, 0, -1), coat)));
  for (const p of [[1, 2, 3, 4], [5, 6, 7, 8]]) out.push(...cloth('torso', TORSO, [-0.37, -0.355, -0.29, -0.23, -0.19], p, (r) => [0.09, 0.086, 0.062, 0.035, 0.018][r], (r, k) => (r === 0 ? BRASS : PLUM[(r + k) % 3]), coat));
  out.push(...belt(-0.17, INK, BRASS, 0.024, coat));
  // --- The clock on his chest ---
  const C = front(0, 0.055, 0.03), face = (g, c, dz, more = {}) => part('torso', g.rotateX(H), c, C[0], C[1], C[2] - dz, { ...coat, ...more });
  out.push(face(tube(0.082, 0.086, 0.018, 32), DARK, 0), face(hoop(0.078, 0.008, 36), BRASS, 0.009), face(tube(0.072, 0.072, 0.006, 32), CREAM, 0.009), face(hoop(0.05, 0.0018, 32, 4), DARK, 0.0135), ...around(12, (a, i) => [part('torso', box(i % 3 ? 0.004 : 0.008, i % 3 ? 0.012 : 0.018, 0.004).translate(0, 0.06, 0).rotateZ(-a), i ? INK : 0xb03048, C[0], C[1], C[2] - 0.0135, coat)]), ...around(60, (a, i) => (i % 5 ? [part('torso', box(0.0018, 0.005, 0.003).translate(0, 0.067, 0).rotateZ(-a), INK, C[0], C[1], C[2] - 0.0125, coat)] : [])));
  const hand = (id, len, w, speed, c) => ({ on: 'torso', geo: box(w, 0.003, len).translate(0, 0, len * 0.36), c, whole: true, spin: { id, at: [C[0], C[1], C[2] - (id === 'm' ? 0.0195 : 0.016)], tilt: [H, 0, 0], speed, side: 2 } });
  out.push(hand('m', 0.066, 0.006, 0.5, INK), hand('h', 0.044, 0.009, 0.042, INK), face(tube(0.009, 0.009, 0.012, 12), BRASS, 0.018), part('torso', tube(0.013, 0.013, 0.018, 12), BRASS, C[0], C[1] + 0.097, C[2], coat), part('torso', hoop(0.014, 0.004, 14).rotateX(H), PALE, C[0], C[1] + 0.115, C[2], coat));
  // Watch chain and a ring of old keys
  out.push(...row(11, (i) => { const u = i / 10, x = -0.075 + u * 0.15, [, , z] = front(x, -0.07, 0.03); return [part('torso', new THREE.TorusGeometry(0.0075, 0.0025, 5, 10).rotateY(i % 2 ? H : 0), PALE, x, -0.062 - Math.sin(u * Math.PI) * 0.034, z, coat)]; }), part('torso', hoop(0.026, 0.004, 18).rotateX(H).rotateY(0.6), BRASS, 0.12, -0.215, -0.105, coat), ...row(3, (i) => { const a = (i - 1) * 0.42, k = (g, y) => part('torso', g.translate(0, y, 0).rotateZ(a).rotateY(0.6), i % 2 ? PALE : BRASS, 0.12, -0.235, -0.108, coat); return [k(tube(0.0035, 0.0035, 0.065, 6), -0.035), k(hoop(0.0105, 0.0032, 12, 5).rotateX(H), -0.002), k(box(0.016, 0.006, 0.004).translate(0.008, 0, 0), -0.058), k(box(0.012, 0.005, 0.004).translate(0.006, 0, 0), -0.046)]; }));
  // --- Gears on his shoulders ---
  out.push(...sides((s) => { const tilt = [0, 0, -s * 0.55], g = (id, at, r, n, c, sp) => gear(r, n, 0.014).map((geo) => ({ on: 'torso', geo, c, spin: { id: id + s, at, tilt, speed: sp * s, side: 2 } })); return [...pauldron(s, 1, PLUM[1], BRASS, { more: coat, r: 0.066 }), ...g('g', [s * 0.205, 0.232, 0.005], 0.05, 12, BRASS, 0.5), ...g('k', [s * 0.158, 0.258, -0.045], 0.026, 8, PALE, -0.95), part('torso', tube(0.013, 0.015, 0.03, 10).rotateZ(-s * 0.55), DARK, s * 0.208, 0.238, 0.005, coat), part('torso', ball(0.0095, 1), GLOW, s * 0.217, 0.253, 0.005, { glow: true, ...coat })]; }));
  out.push(...cloth('torso', TORSO, [0.17, 0.2, 0.235], BACK, (r) => [0.02, 0.026, 0.05][r], (r, k) => (r ? PLUM[k % 3] : BRASS), coat));
  // --- The pendulum case on his back ---
  const B = 0.255;
  out.push(part('torso', box(0.17, 0.32, 0.018), WOOD[1], 0, 0.0, B - 0.035), ...sides((s) => [part('torso', box(0.02, 0.32, 0.075), WOOD[0], s * 0.082, 0, B), part('torso', box(0.008, 0.29, 0.008), BRASS, s * 0.082, 0, B + 0.039)]), part('torso', box(0.2, 0.026, 0.09), WOOD[0], 0, 0.165, B), part('torso', box(0.2, 0.026, 0.09), WOOD[0], 0, -0.165, B), part('torso', box(0.21, 0.008, 0.096), BRASS, 0, 0.18, B), part('torso', box(0.21, 0.008, 0.096), BRASS, 0, -0.151, B), ...sides((s) => [part('torso', box(0.12, 0.018, 0.07).rotateZ(-s * 0.5), WOOD[0], s * 0.05, 0.208, B), part('torso', box(0.12, 0.006, 0.075).rotateZ(-s * 0.5), BRASS, s * 0.052, 0.22, B)]), part('torso', cone(0.012, 0.05, 6), PALE, 0, 0.26, B));
  out.push(part('torso', tube(0.0035, 0.0035, 0.19, 6).rotateZ(0.14), PALE, 0.013, 0.045, B + 0.01), part('torso', tube(0.034, 0.034, 0.01, 22).rotateX(H), BRASS, 0.028, -0.055, B + 0.012), part('torso', tube(0.022, 0.022, 0.013, 18).rotateX(H), GLOW, 0.028, -0.055, B + 0.012, { glow: true }), ...sides((s) => [part('torso', tube(0.0018, 0.0018, 0.15 + s * 0.04, 5), PALE, s * 0.052, 0.075 - s * 0.02, B), part('torso', tube(0.012, 0.012, 0.06, 10), BRASS, s * 0.052, -0.03 - s * 0.04, B), part('torso', cone(0.012, 0.014, 10).rotateX(Math.PI), PALE, s * 0.052, -0.067 - s * 0.04, B)]));
  // --- Head: the bell, a lens over one eye, a collar pin ---
  out.push(part('head', new THREE.LatheGeometry([[0.156, 0.052], [0.151, 0.06], [0.131, 0.084], [0.114, 0.115], [0.106, 0.165], [0.099, 0.205], [0.077, 0.238], [0.04, 0.255], [0.001, 0.258]].map(([r, y]) => new THREE.Vector2(r, y)), 24), BRASS), ...[[0.154, 0.056, 0.006, PALE], [0.127, 0.093, 0.004, DARK], [0.109, 0.15, 0.0045, PALE], [0.1045, 0.18, 0.003, DARK], [0.09, 0.224, 0.004, PALE]].map(([r, y, w, c]) => part('head', hoop(r, w, 34, 5), c, 0, y, 0)), part('head', hoop(0.021, 0.0065, 16).rotateX(H), DARK, 0, 0.278, 0), part('head', tube(0.017, 0.022, 0.016, 12), DARK, 0, 0.258, 0));
  out.push(...around(8, (a, i) => [part('head', new THREE.OctahedronGeometry(i % 2 ? 0.0075 : 0.0115).scale(1, 1.3, 0.6).translate(0, 0, -0.1105).rotateY(a), i % 2 ? PALE : GLOW, 0, 0.133, 0, i % 2 ? {} : { glow: true })]), part('head', tube(0.0045, 0.0045, 0.05, 6), DARK, 0, 0.035, 0.13), part('head', ball(0.017, 1), BRASS, 0, 0.006, 0.13));
  out.push(part('head', hoop(0.0285, 0.0055, 22).rotateX(H), BRASS, 0.0365, 0.024, -0.12), part('head', hoop(0.0235, 0.0025, 22).rotateX(H), GLOW, 0.0365, 0.024, -0.122, { glow: true }), ...around(12, (a) => [part('head', box(0.002, 0.006, 0.003).translate(0, 0.0275, 0).rotateZ(a), INK, 0.0365, 0.024, -0.1255)]), ...strap('head', [[0.064, 0.028, -0.117], [0.103, 0.036, -0.06], [0.119, 0.04, 0.01]], 0.007, 0.005, BRASS, V(0.6, 0, -0.6)), ...row(6, (i) => [part('head', new THREE.TorusGeometry(0.0055, 0.0018, 4, 8).rotateY(i % 2 ? H : 0), PALE, 0.066 + i * 0.0035, 0.005 - i * 0.013, -0.112 + i * 0.002)]));
  // --- Arms ---
  for (const s of ['L', 'R']) {
    out.push(elbow(s, PLUM[1]), limb('U' + s, [[0.085, 0], [0.104, 0.18], [0.099, 0.6], [0.097, 1]], PLUM[0]), band('U' + s, 0.52, 0.1035, 0.05, BRASS), band('U' + s, 0.52, 0.1045, 0.022, INK), ...around(5, (a) => part('U' + s, ball(0.008, 1).scale(1, 1, 2.6), PALE, Math.cos(a) * 0.102, Math.sin(a) * 0.102, 0.72)));
    out.push(limb('F' + s, [[0.1, 0], [0.098, 0.4], [0.103, 0.52]], PLUM[2]), limb('F' + s, [[0.107, 0.46], [0.112, 0.5], [0.108, 0.84], [0.1, 0.86]], PLUM[1]), band('F' + s, 0.5, 0.1135, 0.04, BRASS), band('F' + s, 0.83, 0.1095, 0.03, BRASS), ...around(4, (a) => part('F' + s, tube(0.0105, 0.0105, 0.01, 10).rotateZ(H).scale(1, 1, 2.8).rotateZ(a), PALE, Math.cos(a) * 0.109, Math.sin(a) * 0.109, 0.67)), limb('F' + s, [[0.095, 0.84], [0.086, 0.99]], CREAM));
  }
  // --- Gloves with a dial on each: the hand of it races while time is about to stop ---
  for (const [on, b, side] of HANDS) {
    const cx = -b * 0.024;
    out.push(...gauntlet(on, b, { c: INK, trim: BRASS, back: PLUM[1], knuckles: BRASS }), part(on, tube(0.0285, 0.031, 0.012, 24).rotateZ(H), DARK, b * 0.011, 0, 0.008), part(on, tube(0.025, 0.025, 0.014, 24).rotateZ(H), CREAM, b * 0.012, 0, 0.008), part(on, hoop(0.027, 0.004, 24, 5).rotateZ(H), BRASS, b * 0.018, 0, 0.008), ...around(12, (a, i) => [part(on, box(0.003, i % 3 ? 0.004 : 0.007, 0.002).translate(0, 0.0205, 0).rotateX(a), INK, b * 0.0185, 0, 0.008)]));
    out.push({ on, geo: box(0.0045, 0.002, 0.021).translate(0, 0, 0.0075), c: 0xb03048, spin: { id: 'd', at: [b * 0.0205, 0, 0.008], tilt: [0, 0, -b * H], speed: 1.2, side: 2 } }, part(on, ball(0.004, 1), BRASS, b * 0.022, 0, 0.008));
    const turn = { id: 'w', at: [cx, 0, 0.088], tilt: [H, 0, 0], speed: b * 0.7, side: 2 };
    out.push(...around(14, (a) => box(0.014, 0.012, 0.014).translate(0.094, 0, 0).rotateY(a)).map((geo) => ({ on, geo, c: BRASS, spin: turn })), { on, geo: hoop(0.086, 0.0055, 28, 5), c: DARK, spin: turn }, ...around(7, (a) => [{ on, geo: ball(0.0045, 1).translate(0.0915, 0, 0).rotateY(a + 0.22), c: GLOW, glow: true, spin: turn }]));
  }
  return out;
}

// ---------- 8. Four of a Kind: the card sharp ----------
// Every quarter of him belongs to one suit. A hat with four horns and four bells, a harlequin coat of lozenges, a pleated ruff, a hand
// of huge cards spread behind his back, and dealer's cuffs with cards up both sleeves.
export const SUIT = [
  (r) => { const p = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * (i / 8); p.push([r * (0.42 + 0.46 * Math.cos(a)), r * (-0.18 - 0.42 * Math.sin(a))]); } return [[0, r], ...[[0.55, 0.35], [0.88, -0.15]].map(([x, y]) => [x * r, y * r]), ...p.slice(1, 8), [r * 0.08, -r * 0.3], [r * 0.32, -r], [-r * 0.32, -r], [-r * 0.08, -r * 0.3], ...p.slice(1, 8).reverse().map(([x, y]) => [-x, y]), [-0.88 * r, -0.15 * r], [-0.55 * r, 0.35 * r]]; }, // spade
  (r) => Array.from({ length: 22 }, (_, i) => { const t = i / 22 * 6.2832; return [r * 0.96 * Math.sin(t) ** 3, r * (0.81 * Math.cos(t) - 0.31 * Math.cos(2 * t) - 0.12 * Math.cos(3 * t) - 0.06 * Math.cos(4 * t))]; }),                 // heart
  (r) => [[0, r], [r * 0.7, 0], [0, -r], [-r * 0.7, 0]],                                                                                                                                                                               // diamond
  (r) => { const c = (x, y, from) => Array.from({ length: 9 }, (_, i) => { const a = from - i / 8 * 4.4; return [x + r * 0.44 * Math.cos(a), y + r * 0.44 * Math.sin(a)]; }); return [...c(0, r * 0.5, 3.77), ...c(r * 0.5, -r * 0.18, 1.9), [r * 0.08, -r * 0.3], [r * 0.3, -r], [-r * 0.3, -r], [-r * 0.08, -r * 0.3], ...c(-r * 0.5, -r * 0.18, -0.35).map((q) => q)]; }, // club
];
function jest() {
  const RED = 0xc4283f, WINE = 0x8d1c30, INK = 0x22202c, COAL = 0x34313f, CREAM = 0xf5efdf, GOLD = 0xe0ad3e, OF = [INK, RED, RED, INK], ROSE = 0xff6f8a;
  const out = [], coat = { whole: true };
  // --- Harlequin coat: lozenges over a quartered lining ---
  const half = (k) => (k < 5 ? 1 : 0);
  out.push(...cloth('torso', TORSO, [-0.21, -0.14, -0.07, 0, 0.07, 0.14, 0.195], ALL, 0.011, (r, k) => ((r < 3) === !!half(k) ? WINE : COAL), coat));
  for (let r = 0; r < 9; r++) for (let k = 0; k < 10; k++) for (let u = 0; u < 2; u++) {
    const y = -0.18 + r * 0.043, [x, , z] = skin(k, (u + (r % 2 ? 0.75 : 0.25)) / 2, y, 0.0135), left = (r < 4) === !!half(k);
    out.push({ on: 'torso', geo: new THREE.CylinderGeometry(0.0335, 0.0335, 0.006, 4).scale(0.76, 1, 1).rotateX(H).rotateY(Math.atan2(x, z)).translate(x, y, z), c: (r + u + k * 2) % 3 === 0 ? CREAM : left ? INK : RED, ...coat }, { on: 'torso', geo: ball(0.0045, 0).translate(...skin(k, (u + (r % 2 ? 0.25 : 0.75)) / 2, y, 0.02)), c: GOLD, ...coat });
  }
  // Points along the bottom, each with a bell; a gold belt with the four suits
  out.push(...row(10, (k) => { const [x, , z] = skin(k, 0.5, -0.2, 0.034), a = Math.atan2(x, z); return [{ on: 'torso', geo: new THREE.CylinderGeometry(0.046, 0.002, 0.11, 4).scale(0.9, 1, 0.16).rotateX(-0.35).rotateY(a).translate(x * 1.12, -0.225, z * 1.12), c: k % 2 ? RED : INK, ...coat }, part('torso', ball(0.0115, 1), GOLD, x * 1.27, -0.283, z * 1.27, coat)]; }), ...belt(-0.165, INK, GOLD, 0.028, coat));
  const seal = (i, r, t, put, more = {}) => plate('torso', SUIT[i](r), t, i === 1 || i === 2 ? RED : INK, put, { ...coat, ...more });
  out.push(...row(4, (i) => { const [x, y, z] = front((i - 1.5) * 0.046, -0.165, 0.038); return [part('torso', tube(0.0185, 0.0185, 0.008, 16).rotateX(H), CREAM, x, y, z, coat), part('torso', hoop(0.0185, 0.003, 16, 5).rotateX(H), GOLD, x, y, z - 0.004, coat), seal(i, 0.0115, 0.006, (u, v, w) => [x + u, y + v, z - 0.006 + w])]; }));
  // --- The ruff: pleats in two layers ---
  for (const [y, r0, r1, n, c] of [[0.196, 0.1, 0.182, 40, CREAM], [0.222, 0.095, 0.15, 34, 0xe8dcc4]]) { const pos = [], at = (i, r) => { const a = i / n * 6.2832; return [Math.sin(a) * r, y + (i % 2 ? 0.014 : -0.012) * (r > 0.12 ? 1 : 0.25) + (r > 0.12 ? -0.004 : 0), Math.cos(a) * r * 0.95]; }; for (let i = 0; i < n; i++) { const [a, b, d, e] = [at(i, r0), at(i + 1, r0), at(i + 1, r1), at(i, r1)]; pos.push(...a, ...b, ...d, ...a, ...d, ...e); } out.push({ on: 'torso', geo: new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), c, ...coat }); }
  out.push(part('torso', new THREE.TorusGeometry(0.106, 0.013, 6, 20).rotateX(H), RED, 0, 0.21, 0, coat), part('torso', ball(0.018, 1), GOLD, 0, 0.176, -0.152, coat));
  // --- Five giant cards behind his back ---
  out.push(part('torso', box(0.1, 0.07, 0.05), INK, 0, -0.03, 0.2), part('torso', box(0.104, 0.014, 0.054), GOLD, 0, -0.002, 0.2), ...row(5, (i) => {
    const a = (i - 2) * 0.36, z = 0.235 + i * 0.006, put = (u, v, w) => { const y = v + 0.21, c = Math.cos(-a), s = Math.sin(-a); return [u * c - y * s, -0.05 + u * s + y * c, z + w]; }, k = i < 4 ? i : -1, rect = (w, h) => [[-w, -h], [w, -h], [w, h], [-w, h]], ink = k === 1 || k === 2 ? RED : INK, big = k < 0 ? [[0, 0.05], [0.014, 0.016], [0.048, 0.014], [0.022, -0.008], [0.03, -0.044], [0, -0.022], [-0.03, -0.044], [-0.022, -0.008], [-0.048, 0.014], [-0.014, 0.016]] : SUIT[k](0.044);
    return [plate('torso', rect(0.076, 0.112), 0.0044, CREAM, put), plate('torso', rect(0.069, 0.105), 0.0052, k < 0 ? GOLD : ink, put), plate('torso', rect(0.066, 0.102), 0.0058, CREAM, put), plate('torso', big, 0.0085, k < 0 ? ROSE : ink, put, k < 0 ? { glow: true } : {}), ...(k < 0 ? [] : [[-0.052, 0.082], [0.052, -0.082]].map(([x, y], n) => plate('torso', SUIT[k](0.012).map(([p, q]) => [p + x, (n ? -q : q) + y]), 0.0078, ink, put)))];
  }));
  // --- Hat: a gold band, four horns that curl over, a bell on each ---
  out.push(...cloth('head', HEAD, [0.06, 0.066, 0.086, 0.092], ALL, (r) => [0.01, 0.017, 0.017, 0.01][r], (r, k) => (r === 1 ? (k % 2 ? INK : 0x3a3646) : GOLD)), ...cloth('head', HEAD, [0.09, 0.115, 0.14], ALL, (r) => [0.013, 0.01, -0.03][r], (r, k) => (k % 5 < 2 ? RED : k % 5 < 4 ? INK : CREAM)), ...row(10, (k) => [part('head', new THREE.OctahedronGeometry(0.0085).scale(0.8, 1.2, 0.8), k % 2 ? ROSE : CREAM, ...skin(k, 0.5, 0.076, 0.019, HEAD), k % 2 ? { glow: true } : {})]));
  out.push(...row(4, (i) => {
    const a = [-1.05, 1.05, 2.35, -2.35][i], d = [Math.sin(a), -Math.cos(a)], n = 9, pts = Array.from({ length: n + 1 }, (_, j) => { const u = j / n, r = 0.045 + 0.2 * u, y = 0.1 + Math.sin(u * 2.75) * 0.125 - u * 0.03; return [d[0] * r, y, d[1] * r * 0.9]; });
    return [...pts.slice(0, -1).flatMap((p, j) => { const q = pts[j + 1], g = tube(0.046 * (1 - (j + 1) / n * 0.82), 0.046 * (1 - j / n * 0.82), Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 1.16, 8), dir = V(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)); return [part('head', g, j % 3 === 2 ? (i % 2 ? GOLD : CREAM) : j % 2 ? OF[i] : i === 1 || i === 2 ? WINE : COAL, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)]; }),
      part('head', ball(0.019, 2), GOLD, pts[n][0], pts[n][1] - 0.012, pts[n][2]), part('head', hoop(0.0192, 0.003, 14, 5), 0xa97a22, pts[n][0], pts[n][1] - 0.012, pts[n][2]), part('head', box(0.004, 0.012, 0.022), INK, pts[n][0], pts[n][1] - 0.028, pts[n][2])];
  }));
  // Painted face: a tear and a diamond
  const mark = (pts, x, y, t, c, more) => plate('head', pts, t, c, (u, v, w) => [x + u, y + v, -0.1145 + w], more);
  out.push(mark(SUIT[2](0.0175), 0.037, -0.005, 0.006, RED), mark(SUIT[2](0.0125), 0.037, 0.055, 0.006, RED), mark([[0, 0.016], [0.0075, -0.004], [0.005, -0.012], [-0.005, -0.012], [-0.0075, -0.004]], -0.037, -0.004, 0.006, 0x4a86d8));
  // --- Arms: puffed, each half in its own color ---
  for (const s of ['L', 'R']) {
    const c = s === 'L' ? [INK, COAL] : [RED, WINE];
    out.push(elbow(s, c[1]), ...around(10, (a, i) => { const g = new THREE.LatheGeometry([[0.084, 0], [0.118, 0.17], [0.122, 0.34], [0.099, 0.52]].map(([r, y]) => new THREE.Vector2(r, y)), 1, a, 0.6283).rotateX(H); return { on: 'U' + s, geo: g, c: i % 2 ? c[0] : CREAM }; }), band('U' + s, 0.53, 0.102, 0.045, GOLD), limb('U' + s, [[0.096, 0.54], [0.098, 1]], c[0]), band('U' + s, 0.77, 0.1005, 0.05, c[1]));
    out.push(limb('F' + s, [[0.099, 0], [0.097, 0.5], [0.09, 0.76]], c[0]), ...lames('F' + s, 0.3, 0.1015, 8, [0.034, 0.2, 0.006], [CREAM, c[1]], 0), band('F' + s, 0.52, 0.0995, 0.03, GOLD), ...around(16, (a, i) => ({ on: 'F' + s, geo: box(0.03, 0.006, 0.16).rotateX(-0.12).translate(0, 0.098, 0.86).rotateZ(a), c: i % 2 ? CREAM : 0xe4d8c0 })), band('F' + s, 0.77, 0.0965, 0.03, GOLD));
  }
  // --- Dealer's cuffs: four cards fanned over the back of each hand, a wheel of the suits round the wrist ---
  for (const [on, b, side] of HANDS) {
    const cx = -b * 0.024, main = b < 0 ? INK : RED;
    out.push(...gauntlet(on, b, { c: main, trim: GOLD, back: CREAM, knuckles: GOLD }), ...row(4, (i) => {
      const a = (i - 1.5) * 0.3, put = (u, v, w) => { const z = v + 0.03, c = Math.cos(a), s = Math.sin(a); return [b * (0.018 + i * 0.0032) + b * w, u * c + z * s, 0.035 - (z * c - u * s)]; }, r = (w, h) => [[-w, -h], [w, -h], [w, h], [-w, h]], ink = i === 1 || i === 2 ? RED : INK;
      return [plate(on, r(0.0165, 0.0245), 0.0018, CREAM, put), plate(on, r(0.0145, 0.0225), 0.0022, ink, put), plate(on, r(0.0135, 0.0215), 0.0026, 0xfffaf0, put), plate(on, SUIT[i](0.0095), 0.0036, i === 1 || i === 2 ? ROSE : INK, put, i === 1 || i === 2 ? { glow: true } : {})];
    }), part(on, box(0.02, 0.05, 0.014), GOLD, b * 0.015, 0, 0.036));
    const turn = { id: 'w', at: [cx, 0, 0.09], tilt: [H, 0, 0], speed: b * 0.8, side: 2 };
    out.push({ on, geo: hoop(0.088, 0.004, 28, 5), c: GOLD, spin: turn }, ...around(8, (a, i) => { const g = plate(on, SUIT[i % 4](0.0145), 0.006, i % 4 === 1 || i % 4 === 2 ? RED : INK); return [{ ...g, geo: g.geo.rotateX(H).translate(0, 0, 0).rotateX(H).rotateY(H).translate(0.0965, 0, 0).rotateY(a), spin: turn }, { on, geo: ball(0.006, 1).translate(0.089, 0, 0).rotateY(a + 0.39), c: GOLD, spin: turn }]; }));
  }
  return out;
}

export const OUTFITS = { strongest, king, onehit, saiyan, simian, ninja, toll, jest };
