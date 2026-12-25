import * as THREE from 'three';
import { Computer } from './computer.js?v=261225.0101.b26f';
import { HALL } from './world.js?v=261225.0101.b26f';
import { Hall, Pads, BAY, WIDE } from './hall.js?v=261225.0101.b26f';
import { MAPS } from './maps.js?v=261225.0101.b26f';
import { VOTES, FREE, modeOf, mapOf, clockText } from './rounds.js?v=261225.0101.b26f';

// The lobby: a tree house, far away from the maps, where everyone waits between rounds. Big screens to
// vote on, with a button on the ground in front of each, a board that says what's going on, two computers, and on the right
// the Hall of Powers (js/hall.js). Nothing here can break and nobody can be hurt.

const Z = HALL + 100, HW = 7, HD = 6, WALL = 2.6, TOP = 8; // its middle; half its width and depth; height of the walls, and of the (unseen) ceiling
const HC = Z + 1.2, LONG = 4 * BAY + 1.2, END = HW + LONG; // the hall: its middle line, how long it is, and where it ends

function planks(base, dark, across) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    g.fillStyle = base[i % base.length]; g.fillRect(0, i * 64, 256, 64);
    g.strokeStyle = dark; g.globalAlpha = 0.25; g.lineWidth = 2;
    for (let k = 0; k < 5; k++) { const y = i * 64 + 8 + k * 11 + (i * 7 + k * 5) % 6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 5, 170, y - 5, 256, y); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = dark; g.fillRect(0, i * 64, 256, 4); g.fillRect((i * 97 + 40) % 256, i * 64, 4, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...across); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export class Lobby {
  // api: what the computers need (see Computer); board: the Board
  constructor(scene, world, api, board) {
    const before = new Set(scene.children);
    const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o }), mesh = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; scene.add(o); return o; };
    world.addBox([0, -4, Z], [HW * 2, 8, HD * 2], mat({ map: planks(['#a9774a', '#9c6c41', '#b3804f', '#a27145'], '#5d3d22', [4, 3.4]) }), { castShadow: false, surface: 'wood' });
    // Walls: what stops you is much higher and thicker than what you see (nobody is thrown through that in one frame).
    const wood = mat({ map: planks(['#b07a4c', '#a46f43', '#ba8455', '#ab7548'], '#5b3b22', [4, 1]) }), post = mat({ color: 0x6b4a2d }), rail = mat({ color: 0x83593a });
    const none = new THREE.MeshBasicMaterial(), stop = (at, size) => { world.addBox(at, size, none, { castShadow: false }).visible = false; };
    // a wall you see, from (x0, z0) to (x1, z1)
    const wall = (x0, z0, x1, z1, h) => { const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0), x = (x0 + x1) / 2, z = (z0 + z1) / 2; mesh(new THREE.BoxGeometry(w || 0.2, h, d || 0.2), wood, x, h / 2, z); mesh(new THREE.BoxGeometry(w ? w + 0.34 : 0.34, 0.14, d ? d + 0.34 : 0.34), rail, x, h + 0.07, z); };
    stop([-HW - 5, TOP / 2, Z], [10, TOP + 10, HD * 2 + 20]); wall(-HW - 0.1, Z - HD, -HW - 0.1, Z + HD, WALL);
    for (const s of [-1, 1]) {
      stop([0, TOP / 2, Z + s * (HD + 5)], [HW * 2, TOP + 10, 10]); wall(-HW, Z + s * (HD + 0.1), HW, Z + s * (HD + 0.1), WALL);
      const side = HC + s * WIDE; // what's next to the hall is solid, all the way
      stop([HW + 15, TOP / 2, side + s * 10], [30, TOP + 10, 20]); wall(HW + 0.1, side, HW + 0.1, Z + s * HD, WALL); wall(HW, side + s * 0.1, END, side + s * 0.1, 3.2);
    }
    stop([END + 5, TOP / 2, HC], [10, TOP + 10, WIDE * 2]); wall(END + 0.1, HC - WIDE, END + 0.1, HC + WIDE, 3.2);
    stop([10, TOP + 5, Z], [60, 10, 40]);
    world.addBox([HW + LONG / 2, -4, HC], [LONG, 8, WIDE * 2], mat({ map: planks(['#8a5d3a', '#7f5534', '#946440', '#875a38'], '#4a2f1a', [LONG / 3.5, 1.7]) }), { castShadow: false, surface: 'wood' });
    mesh(new THREE.PlaneGeometry(LONG - 0.6, 1.9).rotateX(-Math.PI / 2), mat({ color: 0xffd166 }), HW + LONG / 2, 0.006, HC).renderOrder = 1; mesh(new THREE.PlaneGeometry(LONG - 0.7, 1.7).rotateX(-Math.PI / 2), mat({ color: 0x5b2440 }), HW + LONG / 2, 0.012, HC);
    const many = (geo, m, list, shadow = false) => { const o = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4(); list.forEach((a, i) => o.setMatrixAt(i, M.makeScale(a[3] ?? 1, a[4] ?? 1, a[3] ?? 1).setPosition(a[0], a[1], a[2]))); o.castShadow = shadow; o.computeBoundingSphere(); scene.add(o); return o; };
    // Posts, with strings of lights between them
    const posts = []; for (const s of [-1, 1]) { for (const x of [-HW, -HW / 3, HW / 3, HW]) posts.push([x, 1.75, Z + s * HD]); posts.push([HW + 0.05, 1.75, HC + s * WIDE], [END, 1.75, HC + s * WIDE]); } posts.push([-HW, 1.75, Z]);
    many(new THREE.CylinderGeometry(0.11, 0.13, 3.5, 8), post, posts);
    const ring = [...[-HW, -HW / 3, HW / 3, HW].map((x) => [x, Z - HD]), [HW, Z], ...[HW, HW / 3, -HW / 3, -HW].map((x) => [x, Z + HD]), [-HW, Z], [-HW, Z - HD]], bulbs = [], colors = [0xffd166, 0xff8a5c, 0x7dffb0, 0x7cc4ff];
    for (let i = 0; i < ring.length - 1; i++) { if (i === 1) continue; const [a, b] = [ring[i], ring[i + 1]]; for (let k = 1; k < 8; k++) { const f = k / 8; bulbs.push([a[0] + (b[0] - a[0]) * f, 3.4 - 0.5 * Math.sin(f * Math.PI), a[1] + (b[1] - a[1]) * f]); } }
    for (const s of [-1, 1]) for (let k = 1; k < 40; k++) bulbs.push([HW + LONG * k / 40, 3.42 - 0.14 * Math.abs(Math.sin(k / 40 * Math.PI * 4)), HC + s * (WIDE - 0.02)]);
    const lights = many(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs); bulbs.forEach((_, i) => lights.setColorAt(i, new THREE.Color(colors[i % 4])));
    // Treetops all around, and things to climb on
    const trees = []; for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832, k = 1 + ((i * 37) % 10) / 14; const x = Math.sin(a) * (HW + 5 + (i % 3) * 2), z = Z + Math.cos(a) * (HD + 5 + (i % 3) * 2); if (x < HW - 1 || Math.abs(z - HC) > WIDE + 3) trees.push([x, 1.2 * k, z, k * 1.15, k]); }
    for (let i = 0; i < 12; i++) { const k = 1 + ((i * 37) % 10) / 14, s = i % 2 ? 1 : -1; trees.push(i < 10 ? [HW + 5 + i * 1.6, 1.2 * k, HC + s * (WIDE + 3 + (i % 3)), k * 1.15, k] : [END + 3.4, 1.2 * k, HC + s * 1.8, k * 1.15, k]); }
    many(new THREE.ConeGeometry(2, 6.5, 7), mat({ color: 0x3f7a3a, flatShading: true }), trees);
    many(new THREE.ConeGeometry(1.45, 4.6, 7), mat({ color: 0x55984a, flatShading: true }), trees.map(([x, y, z, w, h]) => [x, y + 2.6 * h, z, w, h]));
    const crate = mat({ map: planks(['#c79a5e', '#bb8f55'], '#7a5630', [1, 1]) });
    for (const [x, h, z, w] of [[-6.1, 0.5, 1.6, 1.6], [-6.1, 1.2, -0.1, 1.6]]) world.addBox([x, h / 2, Z + z], [w, h, w], crate);
    const rug = mesh(new THREE.CircleGeometry(2.1, 40).rotateX(-Math.PI / 2), mat({ color: 0x8c2f39 }), 0, 0.006, Z + 1.6); rug.renderOrder = 1;
    mesh(new THREE.RingGeometry(1.55, 1.75, 40).rotateX(-Math.PI / 2), mat({ color: 0xffd166 }), 0, 0.012, Z + 1.6);

    this.computers = [-4.6, 4.6].map((x) => new Computer(scene, world, [x, Z + 4.4], api, true)); // (in the back, on both sides of the screen for free play)
    this.board = mesh(new THREE.PlaneGeometry(5.6, 2.8), board.material, 0, 3.98, Z - HD + 0.22);
    mesh(new THREE.BoxGeometry(5.8, 3, 0.12), post, 0, 3.98, Z - HD + 0.14);
    { // over the way into the hall
      const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const g = c.getContext('2d');
      g.fillStyle = '#10161f'; g.fillRect(0, 0, 1024, 224); g.strokeStyle = '#ffd166'; g.lineWidth = 12; g.strokeRect(6, 6, 1012, 212); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffd166'; g.font = 'bold 104px system-ui, sans-serif'; g.fillText('HALL OF POWERS', 512, 92, 960); g.fillStyle = '#dbe6f3'; g.font = '44px system-ui, sans-serif'; g.fillText('Walk in and slap a button to pick yours', 512, 174, 940);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      mesh(new THREE.PlaneGeometry(5, 1.094), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), HW + 0.05, 3.95, HC).rotation.y = -Math.PI / 2;
      mesh(new THREE.BoxGeometry(0.1, 1.2, 5.12), post, HW + 0.12, 3.95, HC); mesh(new THREE.BoxGeometry(0.24, 0.24, WIDE * 2), post, HW + 0.1, 3.3, HC);
    }
    // The screens you vote on, and all the buttons on the ground
    this.rounds = board.rounds; this.api = api;
    // A row of normal ones, and two very big ones for when there are just two things to choose from
    const n = Math.max(3, ...Object.values(VOTES).map((l) => l.length)), step = 13.6 / n, w = Math.min(4, step - 0.35);
    this.screens = [...Array.from({ length: n }, (_, i) => new Screen(scene, i, (i - (n - 1) / 2) * step, w, w * 0.5625, post)), ...[0, 1].map((i) => new Screen(scene, i, i ? 3.35 : -3.35, 6.3, 2.27, post, true)), new Screen(scene, 0, 0, 3.9, 2.08, post, false, true)]; // the last one: free play, in the back
    this.hall = new Hall(scene, world, HW, HC);
    this.pads = new Pads(scene, [...this.screens.map((s, i) => ({ x: s.x, z: s.back ? Z + HD - 2 : Z - HD + 2, r: s.back ? 0.5 : s.big ? 0.6 : 0.42, color: s.color })), ...this.hall.places]);
    this.parts = scene.children.filter((o) => !before.has(o) && o.visible && !this.hall.fx.some((f) => f.roots.includes(o)));
    this.show(false);
  }

  // Not drawn while you're out playing.
  show(on) { for (const o of this.parts) o.visible = on; this.hall.show(on); }

  // Somewhere on the rug
  spot(out) { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * 1.7; return out.set(Math.sin(a) * r, 0.2, Z + 1.6 + Math.cos(a) * r); }

  // Is someone somehow not in the room?
  lost(p) { return p.y < -1 || p.y > TOP || !((Math.abs(p.x) <= HW && Math.abs(p.z - Z) <= HD) || (p.x > 0 && p.x <= END && Math.abs(p.z - HC) <= WIDE)); }

  // Pictures of the maps for the screens, taken once, before you're in VR
  photograph(renderer, scene) {
    const cam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 300), was = [renderer.getRenderTarget(), renderer.xr.enabled];
    renderer.xr.enabled = false;
    this.photos = MAPS.map((m) => {
      const t = new THREE.WebGLRenderTarget(768, 432, { type: THREE.HalfFloatType, samples: 4 });
      cam.position.set(...m.view[0]); cam.lookAt(...m.view[1]); renderer.setRenderTarget(t); renderer.render(scene, cam);
      return t.texture;
    });
    renderer.setRenderTarget(was[0]); renderer.xr.enabled = was[1];
  }

  // A button on the ground was slapped
  _press(i, hand) {
    const r = this.rounds, n = this.screens.length;
    if (i < n) {
      if (this.screens[i].back) { if (r.voteFree()) this.api.onPad(hand); return; }
      const x = VOTES[r.stage][this.screens[i].i];
      if (r.phase !== 'lobby' || !x || !r.vote(r.stage, x.id)) return;
      this.api.onPad(hand); return;
    }
    this.api.pickPower(this.hall.places[i - n], hand);
  }

  // The computer you're at works at full speed, the others just stay up to date.
  update(dt, player) {
    const x = player.headPos.x, r = this.rounds, n = this.screens.length, open = r.phase === 'lobby', list = VOTES[r.stage], two = open && list.length === 2, mine = this.api.getFighter();
    let at = null;
    for (const c of this.computers) if (!at || Math.abs(c.ox - x) < Math.abs(at.ox - x)) at = c;
    this.screens.forEach((s, i) => { if (s.back) { s.update(dt, r); this.pads.look(i, !open, open && r.mine.free); return; } const x = list[s.i]; s.show(s.big === two); if (s.big === two) s.update(dt, r, this.photos); this.pads.look(i, !open || !x, open && !!x && r.mine[r.stage] === x.id, s.big !== two); });
    this.hall.places.forEach((p, i) => this.pads.look(n + i, p.id !== mine && this.api.swapWait() > 0, p.id === mine));
    this.pads.update(dt, player, (i, hand) => this._press(i, hand));
    this.hall.update(dt, player.headPos, mine);
    for (const c of this.computers) { c.slow = c !== at; c.update(dt, player); }
  }
}

// ---------- The screens ----------
// One for each thing you can vote for now, and one in the back for free play.
const SCREEN_Y = 1.22, COLORS = ['#ff7d5e', '#5ec8ff', '#7dff9a', '#ffd166', '#d59bff'];

class Screen {
  // w, h: how big it is; frame: what its frame is made of; big: one of the two very big ones; back: the one for free play, on the back wall
  constructor(scene, i, x, w, h, frame, big = false, back = false) {
    this.i = i; this.x = x; this.big = big; this.back = back; this.color = back ? '#5ee0d0' : COLORS[i % 5];
    this.canvas = document.createElement('canvas'); this.canvas.height = 576; this.W = this.canvas.width = Math.round(576 * w / h);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const z = big ? 0.2 : 0.14; // (the big ones hang in front of the posts)
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })); this.mesh.position.set(x, SCREEN_Y, z);
    // The map's picture lies over the top part (this.box)
    const [bx, by, bw, bh] = this.box = [20, 20, this.W - 40, 344], k = w / this.W; // where the picture is on the screen: x, y, width, height
    this.photo = new THREE.Mesh(new THREE.PlaneGeometry(bw * k, bh * k), new THREE.MeshBasicMaterial({ toneMapped: false })); this.photo.position.set(x + (bx + bw / 2 - this.W / 2) * k, SCREEN_Y + (288 - by - bh / 2) * k, z + 0.004);
    const uv = this.photo.geometry.attributes.uv, cut = 1 - (bh / bw) * (16 / 9); for (let v = 0; v < 4; v++) uv.setY(v, cut / 2 + uv.getY(v) * (1 - cut));
    const board = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.1), frame); board.position.set(x, SCREEN_Y, z - 0.06); board.receiveShadow = true;
    this.all = new THREE.Group(); this.all.add(board, this.mesh, this.photo);
    const root = new THREE.Group(); root.add(this.all); root.position.z = Z + (back ? HD : -HD); if (back) root.rotation.y = Math.PI; scene.add(root); // (the lobby shows and hides the root, this shows and hides what's in it)
    this._key = ''; this._t = 0;
  }

  show(on) { this.all.visible = on; }

  update(dt, r, photos) {
    if ((this._t -= dt) > 0) return;
    this._t = 0.1;
    const play = r.phase === 'play', map = r.stage === 'map' && !this.back, x = play ? null : this.back ? FREE : VOTES[r.stage][this.i], who = !x ? [] : this.back ? r.fans() : r.voters(r.stage, x.id), mine = !!x && (this.back ? r.mine.free : r.mine[r.stage] === x.id);
    const key = JSON.stringify([play, r.stage, x?.id, who, mine, play && [r.mode, r.map]]);
    if (key === this._key) return;
    this._key = key;
    const shot = this.back ? null : play && this.i === 0 ? mapOf(r.map) : map && x, picture = photos?.[MAPS.indexOf(shot)];
    this.photo.visible = !!picture; if (picture && this.photo.material.map !== picture) { this.photo.material.map = picture; this.photo.material.needsUpdate = true; }
    this._draw(r, x, who, mine, play, map); this.tex.needsUpdate = true;
  }

  _draw(r, x, who, mine, play, map) {
    const g = this.canvas.getContext('2d'), text = (s, px, y, size, c, align = 'left', most = this.W - 64) => { g.font = `bold ${size}px system-ui, sans-serif`; g.fillStyle = c; g.textAlign = align; g.fillText(s, px, y, most); }, [bx, by, bw, bh] = this.box, W = this.W;
    g.textBaseline = 'middle'; g.fillStyle = mine ? '#1f3a2c' : '#10161f'; g.fillRect(0, 0, W, 576);
    if (play && !this.back) x = [mapOf(r.map), modeOf(r.mode)][this.i];
    if (!x) {
      text(play ? 'THE ROUND IS ON' : map ? 'NO MAP HERE YET' : 'NO MODE HERE YET', W / 2, 250, 72, '#6f86a0', 'center'); text(play ? 'The next vote starts when it ends' : `New ${map ? 'maps' : 'modes'} will show up on this screen`, W / 2, 330, 40, '#4f6379', 'center');
      return;
    }
    if (!map || (play && this.i)) modeArt(g, x.id, bx, by, bw, bh);
    text(x.name, 32, 408, 64, '#fff'); text(x.about, 32, 462, 34, '#9fb3c8');
    if (play) { text(this.i ? 'THE MODE NOW' : 'THE MAP NOW', 32, 532, 40, '#ffd166'); return; }
    g.fillStyle = mine ? '#7dff9a' : this.color; g.fillRect(0, 496, W, 80);
    text(who.length ? `${who.length} ${who.length === 1 ? 'VOTE' : 'VOTES'}: ${who.join(', ')}` : '▼  SLAP THE BUTTON TO VOTE  ▼', who.length ? 32 : W / 2, 538, 44, '#10161f', who.length ? 'left' : 'center');
    if (mine) { g.strokeStyle = '#7dff9a'; g.lineWidth = 16; g.strokeRect(8, 8, W - 16, 560); }
  }
}

// A picture for each mode, painted
function modeArt(g, id, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h / 2);
  const [a, b] = { ffa: ['#ff8a4c', '#6b1d2e'], last: ['#ffd24a', '#5b2a7a'], free: ['#7de0ff', '#1f6b52'] }[id] ?? ['#9fb3c8', '#1c2a3b'];
  const sky = g.createRadialGradient(0, 40, 20, 0, 0, w * 0.54); sky.addColorStop(0, a); sky.addColorStop(1, b); g.fillStyle = sky; g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = 'rgba(255,255,255,.1)'; for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(0, 40); g.arc(0, 40, w, i * 0.3927, i * 0.3927 + 0.19); g.fill(); }
  // A gorilla's head
  const head = (hx, hy, s, fur, { mad = false, gone = false } = {}) => {
    g.save(); g.translate(hx, hy); g.scale(s, s); g.globalAlpha = gone ? 0.4 : 1;
    const shape = (c, pts) => { g.fillStyle = c; g.beginPath(); pts.forEach(([px, py]) => g.lineTo(px, py)); g.closePath(); g.fill(); };
    shape('rgba(0,0,0,.3)', [[-62, 96], [62, 96], [90, 170], [-90, 170]]); shape(fur, [[-70, 96], [70, 96], [110, 180], [-110, 180]]);
    shape(fur, [[-52, -88], [52, -88], [82, -34], [82, 40], [54, 98], [-54, 98], [-82, 40], [-82, -34]]); shape('#c9b7a6', [[-46, -40], [46, -40], [62, -6], [56, 52], [34, 84], [-34, 84], [-56, 52], [-62, -6]]);
    g.fillStyle = '#17120f'; if (gone) { g.lineWidth = 9; g.strokeStyle = '#17120f'; for (const e of [-26, 26]) { g.beginPath(); g.moveTo(e - 12, -16); g.lineTo(e + 12, 8); g.moveTo(e + 12, -16); g.lineTo(e - 12, 8); g.stroke(); } }
    else for (const e of [-1, 1]) { g.beginPath(); g.arc(e * 26, -4, 11, 0, 7); g.fill(); if (mad) shape(fur, [[e * 4, -4], [e * 48, -30], [e * 48, -44], [e * 4, -22]]); }
    g.beginPath(); g.arc(-9, 26, 5, 0, 7); g.arc(9, 26, 5, 0, 7); g.fill(); g.lineWidth = 7; g.lineCap = 'round'; g.strokeStyle = '#17120f'; g.beginPath(); if (mad || gone) g.arc(0, 78, 22, 3.6, 5.8); else g.arc(0, 38, 26, 0.4, 2.74); g.stroke();
    g.restore();
  };
  if (id === 'ffa') { head(-330, 40, 1, '#3f6fb5', { mad: true }); head(330, 40, 1, '#3f8a52', { mad: true }); head(-125, 10, 1.25, '#7a3b32', { mad: true }); head(125, 10, 1.25, '#5a4a8a', { mad: true }); }
  else if (id === 'last') {
    head(-340, 90, 0.85, '#3f6fb5', { gone: true }); head(340, 90, 0.85, '#3f8a52', { gone: true }); head(0, 40, 1.35, '#8a6a2e');
    g.fillStyle = '#ffe27a'; g.strokeStyle = '#8a5a10'; g.lineWidth = 6; g.beginPath(); for (const [cx, cy] of [[-78, -70], [-92, -146], [-42, -108], [0, -164], [42, -108], [92, -146], [78, -70]]) g.lineTo(cx, cy); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ff4d5e'; for (let i = 0; i < 3; i++) { const cx = -215 + i * 62 - 60, cy = -110; g.beginPath(); g.moveTo(cx, cy + 24); g.bezierCurveTo(cx - 44, cy - 8, cx - 18, cy - 38, cx, cy - 14); g.bezierCurveTo(cx + 18, cy - 38, cx + 44, cy - 8, cx, cy + 24); g.fill(); }
  } else if (id === 'free') {
    // Gorillas around the computer
    const q = w > 1200 ? 1.35 : 1; head(-260 * q, 50, 1.2, '#7a3b32'); head(260 * q, 50, 1.2, '#b5701c'); if (q > 1) { head(-560, 70, 1.05, '#3f8a52'); head(560, 70, 1.05, '#5a4a8a'); }
    g.fillStyle = '#1d1d22'; g.beginPath(); g.roundRect(-140, -130, 280, 176, 12); g.fill(); g.fillRect(-14, 40, 28, 60); g.fillStyle = '#16324a'; g.fillRect(-126, -116, 252, 148); g.fillStyle = '#6b4a2a'; g.fillRect(-170, 92, 340, 90); g.fillStyle = '#2a2a2e'; g.fillRect(-140, 78, 280, 22);
    g.fillStyle = '#ffd166'; g.textAlign = 'center'; g.font = 'bold 42px system-ui, sans-serif'; g.fillText('GODILLA', 0, -70); g.fillStyle = '#7dff9a'; g.fillRect(-90, -34, 180, 14); g.fillStyle = '#5ec8ff'; g.fillRect(-90, -8, 130, 14);
  }
  g.restore();
}

// The big board. One picture, shown in the lobby and above the computer on the map.
export const PICK = { map: 'PICK A MAP', mode: 'PICK A PVP MODE' };
export class Board {
  constructor(rounds) {
    this.rounds = rounds;
    this.canvas = document.createElement('canvas'); this.canvas.width = 1280; this.canvas.height = 640;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this._key = ''; this._t = 0;
  }

  update(dt) {
    if ((this._t -= dt) > 0) return;
    this._t = 0.1;
    const r = this.rounds, key = JSON.stringify([r.phase, r.stage, r.mode, r.map, Math.ceil(r.left), r.last, r.fans(), r.votes(r.stage, VOTES[r.stage]), [...r.who].map(([u, e]) => [e.name, e.kills, e.deaths, e.out, u === r.net.uid ? r.mine.ready : e.ready])]);
    if (key === this._key) return;
    this._key = key; this._draw(); this.tex.needsUpdate = true;
  }

  _draw() {
    const r = this.rounds, g = this.canvas.getContext('2d'), play = r.phase === 'play';
    const text = (s, x, y, px, c = '#fff', { bold = true, align = 'left', w = 1000 } = {}) => { g.font = `${bold ? 'bold ' : ''}${px}px system-ui, sans-serif`; g.fillStyle = c; g.textAlign = align; g.fillText(s, x, y, w); };
    const box = (x, y, w, h, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); };
    g.textBaseline = 'middle';
    g.fillStyle = '#10161f'; g.fillRect(0, 0, 1280, 640); g.fillStyle = '#1c2a3b'; g.fillRect(0, 0, 1280, 120);
    text(play ? r.rules.name : PICK[r.stage], 40, 62, 60, '#ffd166', { w: 840 });
    text(clockText(r.left), 1240, 64, 88, r.left < 10 ? '#ff8a7a' : '#fff', { align: 'right' });

    // Left: what everyone wants, or what this is about
    if (!play) {
      const list = (title, all, what, y) => {
        const n = r.votes(what, all), most = Math.max(...n);
        text(title, 40, y, 28, '#9fb3c8');
        all.forEach((x, i) => { const by = y + 24 + i * 56, top = n[i] && n[i] === most; box(40, by, 590, 48, top ? '#2d6a4f' : '#1c2a3b'); text(x.name, 60, by + 26, 30, '#fff', { w: 430 }); if (n[i]) text(`${n[i]} ${n[i] === 1 ? 'vote' : 'votes'}`, 610, by + 26, 28, '#ffd166', { align: 'right' }); });
      };
      const all = VOTES[r.stage], map = r.stage === 'map', y = map ? 154 : 210, fans = r.fans().length;
      if (!map) text(`MAP: ${mapOf(r.map).name}`, 40, 154, 32, '#7dff9a', { w: 590 });
      list(map ? 'THE MAP' : 'THE PVP MODE', all, r.stage, y);
      const fy = y + 40 + 56 * all.length; box(40, fy, 590, 48, fans ? '#1d6b66' : '#17222f'); text('FREE PLAY', 60, fy + 26, 30, '#5ee0d0'); text(fans ? `${fans} ${fans === 1 ? 'vote' : 'votes'}` : 'on the screen behind you', 610, fy + 26, fans ? 28 : 24, fans ? '#ffd166' : '#9fb3c8', { align: 'right', w: 330 });
      const l = r.last;
      if (l) {
        const m = modeOf(l.g);
        text(!m.spread ? 'LAST ROUND: FREE PLAY' : l.w.length === 1 ? `LAST ROUND: ${l.w[0]} WON!` : l.w.length ? `LAST ROUND: A TIE! ${l.w.join(', ')}` : 'LAST ROUND: NOBODY WON', 40, 500, 34, '#7dff9a', { w: 590 });
        if (m.spread) text(l.s.slice(0, 3).map((e) => `${e[0]} ${e[1]}`).join('   ') + '   knockouts', 40, 544, 26, '#9fb3c8', { bold: false, w: 590 });
      }
      text('Slap the button in front of a screen to vote.   Pick your power in the hall on the right  ▶', 40, 604, 28, '#ffd166', { w: 1200 });
    } else {
      text(mapOf(r.map).name, 40, 170, 40, '#dbe6f3', { w: 590 });
      text(r.rules.about, 40, 226, 30, '#9fb3c8', { bold: false, w: 590 });
      if (r.rules.powers) text('Powers are on for everyone', 40, 276, 30, '#7dff9a', { bold: false, w: 590 });
      text('Had enough? Press ENTER on the ROUND page of the computer.', 40, 560, 24, '#9fb3c8', { bold: false, w: 590 });
      text('The round ends when most of you did.', 40, 594, 24, '#9fb3c8', { bold: false, w: 590 });
    }

    // Right: everybody
    const L = r.rules.lives, score = play && r.rules.spread;
    text('PLAYERS', 670, 154, 28, '#9fb3c8');
    if (score) text(L ? 'lives   knockouts' : 'knockouts', 1240, 154, 24, '#9fb3c8', { align: 'right' }); else text(play ? '' : 'voted', 1240, 154, 24, '#9fb3c8', { align: 'right' });
    const rows = [...r.who].map(([uid, e]) => ({ ...e, me: uid === r.net.uid, voted: ((v) => !!v[r.stage] || v.free)(uid === r.net.uid ? r.mine : e) }));
    if (score) { const order = r.standings(); rows.sort((a, b) => order.findIndex((e) => e.name === a.name && e.kills === a.kills) - order.findIndex((e) => e.name === b.name && e.kills === b.kills)); }
    rows.slice(0, 10).forEach((e, i) => {
      const y = 176 + i * 40;
      box(670, y, 570, 35, e.me ? '#2f4a6b' : '#1c2a3b');
      text(e.name, 688, y + 19, 25, e.out && play ? '#6f86a0' : '#fff', { w: 300 });
      if (!score) { if (!play) text(e.voted ? '✔ VOTED' : '…', 1222, y + 19, 23, e.voted ? '#7dff9a' : '#6f86a0', { align: 'right' }); return; }
      text(String(e.kills), 1222, y + 19, 26, '#ffd166', { align: 'right' });
      if (L) text(e.watch ? 'watching' : e.out ? 'OUT' : '●'.repeat(Math.max(0, L - e.deaths)), 1130, y + 19, 23, e.out ? '#6f86a0' : '#ff8a7a', { align: 'right' });
    });
  }
}

// Big words in front of you for a moment: a round starts, someone won ...
export class Banner {
  constructor(rig) {
    this.canvas = document.createElement('canvas'); this.canvas.width = 1024; this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.325), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 50; this.mesh.visible = false; this.mesh.frustumCulled = false;
    rig.add(this.mesh);
    this.text = ''; this._until = 0; this._to = new THREE.Vector3();
  }

  say(big, small = '', seconds = 3, color = '#ffd166') {
    this.text = big; this._from = performance.now(); this._until = this._from + seconds * 1000; this._new = !this.mesh.visible;
    const g = this.canvas.getContext('2d');
    g.clearRect(0, 0, 1024, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const [s, y, px, c] of [[big, small ? 95 : 128, 104, color], [small, 200, 50, '#fff']]) { g.font = `bold ${px}px system-ui, sans-serif`; g.strokeStyle = 'rgba(8,12,20,0.9)'; g.lineWidth = px / 5; g.strokeText(s, 512, y, 980); g.fillStyle = c; g.fillText(s, 512, y, 980); }
    this.tex.needsUpdate = true;
  }

  // input: the head, in the player's own space
  update(dt, input) {
    const now = performance.now(), m = this.mesh;
    m.visible = now < this._until;
    if (!m.visible) return;
    m.material.opacity = Math.min(1, (now - this._from) / 150, (this._until - now) / 400);
    const to = this._to.set(0, 0.16, -1.5).applyQuaternion(input.headQuat).add(input.head);
    if (this._new) { m.position.copy(to); this._new = false; } else m.position.lerp(to, 1 - Math.exp(-7 * dt)); // (follows a little behind, that's easier on the eyes)
    m.quaternion.copy(input.headQuat);
  }
}
