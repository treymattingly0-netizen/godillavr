import * as THREE from 'three';

// What the outfits in js/outfits.js and js/wardrobe.js are cut from: shapes, cloth and whole pieces that fit a gorilla's body.
//
// A part: { on, geo, c (color), glow, whole, spin }
//   on     head, torso, L, R (hands), and UL, UR, FL, FR (upper arms and forearms: along +z from 0 to 1, so they stretch along)
//   whole  goes away when the chest under it is torn open, so wounds can be seen
//   lamp   { side, stage }: only there while that hand's fist is at least that far wound up (js/hero.js)
//   spin   { id, at, tilt, speed, side }: turns around its own axis (y), faster while that side's hand (0, 1, or 2 for both) is charging
//          { id, at, tilt, notch: true }: turns a notch each time its owner gets used to someone (js/arsenal.js)
//   mode, normal   only there in their special mode, or only outside it


export const H = Math.PI / 2, V = (...a) => new THREE.Vector3(...a);
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), tube = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, d = 2) => new THREE.IcosahedronGeometry(r, d), hoop = (r, w, n = 32, m = 6) => new THREE.TorusGeometry(r, w, m, n).rotateX(H);
export const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
export const sides = (f) => [...f(-1), ...f(1)];

// The outline of a gorilla's body and head from above, facing -z (BODY in js/avatar.js): panel k goes from corner k to k + 1. 9 and 0 are the front.
export const EDGE = [[0, -1], [0.66, -0.9], [1, -0.34], [1, 0.34], [0.66, 0.9], [0, 1], [-0.66, 0.9], [-1, 0.34], [-1, -0.34], [-0.66, -0.9]];
export const TORSO = [[-0.21, 0.108, 0.1], [-0.19, 0.122, 0.112], [-0.03, 0.172, 0.158], [0.03, 0.172, 0.158], [0.16, 0.138, 0.128], [0.195, 0.115, 0.105]];
export const HEAD = [[-0.125, 0.074, 0.076], [-0.115, 0.082, 0.085], [-0.03, 0.11, 0.112], [0.045, 0.11, 0.112], [0.112, 0.086, 0.09], [0.125, 0.07, 0.074]];
// How wide and deep the body is at this height
export const girth = (rings, y) => {
  let i = 0; while (i < rings.length - 2 && y > rings[i + 1][0]) i++;
  const [a, b] = [rings[i], rings[i + 1]], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
export const shape = (pos) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
// Cloth around the body: panels between heights, `off` metres outside the fur. paint(row, panel) gives the color, or null for a gap.
export function cloth(on, rings, heights, panels, off, paint, more = {}) {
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
export function strap(on, pts, w, t, c, out, more = {}) {
  const parts = [], m = new THREE.Matrix4(), x = V(), y = V(), z = V();
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = V(...pts[i]), b = V(...pts[i + 1]); z.subVectors(b, a); const len = z.length(); z.normalize();
    y.copy(typeof out === 'function' ? out(a) : out); x.crossVectors(y, z).normalize(); y.crossVectors(z, x);
    parts.push({ on, geo: box(w, t, len + t * 0.8).applyMatrix4(m.makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(0.5))), c: typeof c === 'function' ? c(i) : c, ...more });
  }
  return parts;
}
// A place on the front of the chest, `off` in front of the fur
export const front = (x, y, off) => { const [w, d] = girth(TORSO, y); return [x, y, -d * (1 - 0.1 * Math.min(1, Math.abs(x) / (0.66 * w))) - off]; };
// A place on panel k (u: 0-1 along it), `off` outside the fur
export const skin = (k, u, y, off, rings = TORSO) => { const [w, d] = girth(rings, y), a = EDGE[k % 10], b = EDGE[(k + 1) % 10]; return [(a[0] + (b[0] - a[0]) * u) * (w + off), y, (a[1] + (b[1] - a[1]) * u) * (d + off)]; };
// A flat plate cut out along these points, t thick; place(u, v, w) says where a point of it goes
export function plate(on, pts, t, c, place = (u, v, w) => [u, v, w], more = {}) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t, bevelEnabled: false }), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...place(p.getX(i), p.getY(i), p.getZ(i) - t / 2));
  return { on, geo: shape([...(g.index ? g.toNonIndexed() : g).attributes.position.array]), c, ...more };
}
export const part = (on, geo, c, x = 0, y = 0, z = 0, more = {}) => ({ on, geo: geo.translate(x, y, z), c, ...more });

// ---------- Whole pieces ----------
export const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], BACK = [1, 2, 3, 4, 5, 6, 7, 8]; // panels: all around, open at the front
export const HANDS = [['L', -1, 0], ['R', 1, 1]];                                  // hand, which way its back faces (x), which one
export const around = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2, i)).flat();
export const row = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
// A sleeve: [radius, how far along] from the shoulder or elbow on (the fur is about 0.09 thick)
export const limb = (on, line, c, n = 9, more = {}) => part(on, new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), n).rotateX(H), c, 0, 0, 0, more);
export const band = (on, z, r, w, c, n = 9, more = {}) => part(on, tube(r, r, w, n).rotateX(H), c, 0, 0, z, more);
// A ring of small plates around an arm, like armor or feathers: size [wide, long, thick], lift: how far they stand off
export const lames = (on, z, r, n, size, c, lift = 0.25, from = 0) => around(n, (a, i) => ({ on, geo: box(size[0], size[2], size[1]).rotateX(-lift * 0.35).translate(0, r - 0.004, z).rotateZ(a + from), c: Array.isArray(c) ? c[i % c.length] : c }));
// Over the elbow, so no fur shows when the arm bends
export const elbow = (s, c, r = 0.1) => limb('F' + s, [[0.001, -0.34], [r * 0.6, -0.27], [r * 0.9, -0.14], [r, 0.02]], c);
// Rows of scales or feathers on the body; paint(row, i) gives the color
export function scales(on, rings, panels, ys, per, size, off, paint, more = {}) {
  const out = [];
  ys.forEach((y, r) => { for (const k of panels) for (let u = 0; u < per; u++) {
    const [x, , z] = skin(k, (u + 0.5 + (r % 2) * 0.35) / (per + 0.4), y, typeof off === 'function' ? off(r) : off, rings), c = paint(r, u + k * per); if (c === null) continue;
    out.push({ on, geo: new THREE.CylinderGeometry(size[0], size[0] * 0.25, size[1], 5).scale(1, 1, size[2] ?? 0.26).rotateX(-0.14).rotateY(Math.atan2(x, z)).translate(x, y, z), c, ...more });
  } });
  return out;
}
// A real blade: a ridge down the middle, ground to an edge. line: [along, up, half its width]; it points where the hand does, tipped up
export const TILT = 0.55;
export function blade(on, line, t, c, edge, more = {}) {
  const body = [], lip = [], at = (i, s, d, k) => { const [u, v, w] = line[i]; return [s * t / 2 * (k === 0 ? 1 : k === 1 ? 0 : 0.6), v + d * w * k, -u]; };
  for (let i = 0; i + 1 < line.length; i++) for (const s of [-1, 1]) for (const d of [-1, 1]) for (const [k, m, to] of [[0, 0.68, body], [0.68, 1, lip]]) {
    const [a, b, e, f] = [at(i, s, d, k), at(i, s, d, m), at(i + 1, s, d, m), at(i + 1, s, d, k)]; to.push(...a, ...b, ...e, ...a, ...e, ...f);
  }
  return [{ on, geo: shape(body).rotateX(TILT), c, ...more }, { on, geo: shape(lip).rotateX(TILT), c: edge, ...more }];
}
export const tilted = (parts) => parts.map((o) => ({ ...o, geo: o.geo.rotateX(TILT) }));
// The handle that goes with it: wound with cord, a pommel at the end
export const handle = (on, len, c, cord, metal, more = {}) => tilted([part(on, tube(0.0125, 0.0135, len, 8).rotateX(H), c, 0, 0, len / 2 - 0.06, more), ...row(Math.round(len / 0.014), (i) => part(on, tube(0.0148, 0.0148, 0.006, 8).rotateX(H + (i % 2 ? 0.22 : -0.22)), cord, 0, 0, -0.045 + i * 0.013, more)), part(on, ball(0.019, 1).scale(1, 1, 0.8), metal, 0, 0, len - 0.055, more), part(on, hoop(0.015, 0.004, 12, 5).rotateX(H), metal, 0, 0, -0.054, more)]);
// The start of every gauntlet: a cuff with two rims, a plate on the back of the hand and one over the knuckles
export function gauntlet(on, b, { c, trim, back = c, knuckles = trim, wide = 0.06, end = 0.125 }) {
  const cx = -b * 0.024, z = (0.042 + end) / 2;
  return [part(on, tube(wide, wide + 0.011, end - 0.042, 12).rotateX(H), c, cx, 0, z), part(on, hoop(wide + 0.001, 0.006, 20).rotateX(H), trim, cx, 0, 0.042), part(on, hoop(wide + 0.012, 0.006, 20).rotateX(H), trim, cx, 0, end),
    part(on, box(0.01, 0.078, 0.066), back, b * 0.002, 0, 0.006), part(on, box(0.013, 0.086, 0.018), knuckles, b * 0.003, 0, -0.034), ...row(4, (i) => part(on, box(0.008, 0.014, 0.022), knuckles, b * 0.009, -0.033 + i * 0.022, -0.034)), ...[-1, 1].flatMap((y) => [-0.012, 0.028].map((q) => part(on, ball(0.0045, 1), trim, b * 0.008, y * 0.032, q)))];
}
// Shoulder plates, one over the other, from the top of the shoulder down. s: side
export const pauldron = (s, n, c, rim, { x = 0.172, y = 0.178, w = 0.15, r = 0.068, more = {} } = {}) => row(n, (i) => {
  const cap = new THREE.CylinderGeometry(r + i * 0.007, r + 0.012 + i * 0.007, 0.05, 9, 1, true, -0.4, Math.PI + 0.8).rotateY(s > 0 ? 0 : Math.PI).scale(1, 1, w / 0.15), lip = new THREE.CylinderGeometry(r + 0.013 + i * 0.007, r + 0.014 + i * 0.007, 0.008, 9, 1, true, -0.4, Math.PI + 0.8).rotateY(s > 0 ? 0 : Math.PI).scale(1, 1, w / 0.15);
  const put = (g, dy) => g.translate(0, dy, 0).rotateZ(s * -0.35).translate(s * (x + i * 0.012), y - i * 0.036, 0);
  return [{ on: 'torso', geo: put(cap, 0), c: Array.isArray(c) ? c[i % c.length] : c, ...more }, { on: 'torso', geo: put(lip, -0.025), c: rim, ...more }];
}).concat({ on: 'torso', geo: new THREE.SphereGeometry(r, 9, 4, 0, Math.PI * 2, 0, H).scale(1, 0.62, w / 0.15).translate(0, 0.024, 0).rotateZ(s * -0.35).translate(s * x, y, 0), c: Array.isArray(c) ? c[0] : c, ...more });
// Cloth that hangs from the shoulders down the back: heights from the top, how far behind, and how wide. paint(row, column)
export function hang(ys, zs, ws, paint, more = {}, cols = 6, fold = 0.012) {
  const by = new Map(), at = (r, i) => { const u = i / cols * 2 - 1; return [u * ws[r], ys[r] + (r === ys.length - 1 ? (i % 2) * 0.012 : 0), zs[r] + (i % 2 ? fold : -fold) * Math.min(1, r) - u * u * 0.05]; };
  for (let r = 0; r + 1 < ys.length; r++) for (let i = 0; i < cols; i++) { const c = paint(r, i); if (c === null) continue; if (!by.has(c)) by.set(c, []); const [a, b, d, e] = [at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)]; by.get(c).push(...a, ...b, ...d, ...a, ...d, ...e); }
  return [...by].map(([c, pos]) => ({ on: 'torso', geo: shape(pos), c, ...more }));
}
// A belt around the middle, with loops
export const belt = (y, c, rim, off = 0.03, more = {}) => [...cloth('torso', TORSO, [y - 0.025, y - 0.017, y + 0.017, y + 0.025], ALL, off, (r) => (r === 1 ? c : rim), more)];
// Something held: the palm is on the inside of the hand
export const held = (b, parts) => parts.map((o) => ({ ...o, geo: o.geo.translate(-b * 0.05, 0, 0) }));
export const arms = (f) => ['L', 'R'].flatMap((s) => f(s, s === 'L' ? -1 : 1));
export const when = (what, parts) => parts.map((o) => ({ ...o, [what]: true })); // 'mode': only in their special mode, 'normal': only outside it
export const jacket = (c, off = 0.015, panels = ALL, more = { whole: true }) => cloth('torso', TORSO, Array.from({ length: 11 }, (_, i) => -0.208 + i * 0.0405), panels, (r) => off + (r % 2 ? 0.004 : 0), (r, k) => c[(r + k) % c.length], more);
export const skirt = (c, rim, groups, len = 0.13, flare = 0.05, more = { whole: true }) => groups.flatMap((p) => cloth('torso', TORSO, [-0.19 - len, -0.176 - len, -0.19 - len * 0.5, -0.188], p, (r) => [flare + 0.004, flare, flare * 0.55, 0.018][r], (r, k) => (r === 0 ? rim : c[(r + k) % c.length]), more));
export const collar = (c, r = 0.118, w = 0.018, y = 0.197, more = { whole: true }) => (Array.isArray(c) ? c : [c]).map((x, i) => part('torso', new THREE.TorusGeometry(r - i * 0.009, w - i * 0.002, 6, 18).rotateX(H), x, 0, y + i * 0.018, 0, more));
export const rope = (on, pts, r, c, more = {}) => strap(on, pts, r * 2, r * 1.6, c, V(0.1, 1, 0.2), more);
// The ring around a wrist that turns, faster while something charges
export const racer = (on, b, side, c, beads, r = 0.087, speed = 0.8) => { const spin = { id: 'w', at: [-b * 0.024, 0, 0.088], tilt: [H, 0, 0], speed: b * speed, side }; return [{ on, geo: hoop(r, 0.004, 28, 5), c, spin }, ...beads(spin, r)]; };
// Something long and bent, like a tail, a root or a hose: from `at` towards `turn`, bending a bit at every piece. c: one color or several
export function tail(on, at, turn, bend, n, r, step, c, more = {}, end = 0.2) {
  const out = [], p = V(...at), d = V(...turn).normalize(), up = V(0, 1, 0), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = r * (1 - i / n * (1 - end)), b = i === n - 1 && end < 1 ? a * 0.15 : r * (1 - (i + 1) / n * (1 - end));
    out.push({ on, geo: tube(b, a, step * 1.14, 7).applyQuaternion(q.setFromUnitVectors(up, d)).translate(p.x + d.x * step / 2, p.y + d.y * step / 2, p.z + d.z * step / 2), c: Array.isArray(c) ? c[i % c.length] : c, ...more });
    p.addScaledVector(d, step); d.add(V(...bend)).normalize();
  }
  return out;
}
// Where such a tail ends, and which way it goes there
export function tip(at, turn, bend, n, step) { const p = V(...at), d = V(...turn).normalize(); for (let i = 0; i < n; i++) { p.addScaledVector(d, step); if (i < n - 1) d.add(V(...bend)).normalize(); } return [p, d]; }
// Parts that were made standing up, at the end of a tail
export const onto = ([p, d], parts) => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d); return parts.map((o) => ({ ...o, geo: o.geo.applyQuaternion(q).translate(p.x, p.y, p.z) })); };
// Pushes parts somewhere else
export const move = (parts, x, y, z) => parts.map((o) => ({ ...o, geo: o.geo.translate(x, y, z) }));
