import * as THREE from 'three';
import { Computer, MAP_PAGE } from './computer.js?v=261224.1018.16d5';
import { HALL } from './world.js?v=261224.1018.16d5';
import { MAPS } from './maps.js?v=261224.1018.16d5';
import { MODES, modeOf, mapOf, clockText } from './rounds.js?v=261224.1018.16d5';

// The lobby: a tree house, far away from the maps, where everyone waits between rounds. Three computers to vote,
// pick a power and so on, and a big board that says what's going on. Nothing here can break and nobody can be hurt.

const Z = HALL + 100, HW = 7, HD = 6, WALL = 2.6, TOP = 8; // its middle; half its width and depth; height of the walls, and of the (unseen) ceiling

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
    for (const s of [-1, 1]) {
      stop([s * (HW + 5), TOP / 2, Z], [10, TOP + 10, HD * 2 + 20]); stop([0, TOP / 2, Z + s * (HD + 5)], [HW * 2, TOP + 10, 10]);
      mesh(new THREE.BoxGeometry(0.2, WALL, HD * 2), wood, s * (HW + 0.1), WALL / 2, Z); mesh(new THREE.BoxGeometry(HW * 2, WALL, 0.2), wood, 0, WALL / 2, Z + s * (HD + 0.1));
      mesh(new THREE.BoxGeometry(0.34, 0.14, HD * 2 + 0.5), rail, s * (HW + 0.1), WALL + 0.07, Z); mesh(new THREE.BoxGeometry(HW * 2 + 0.5, 0.14, 0.34), rail, 0, WALL + 0.07, Z + s * (HD + 0.1));
    }
    stop([0, TOP + 5, Z], [HW * 2, 10, HD * 2]);
    const many = (geo, m, list, shadow = false) => { const o = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4(); list.forEach((a, i) => o.setMatrixAt(i, M.makeScale(a[3] ?? 1, a[4] ?? 1, a[3] ?? 1).setPosition(a[0], a[1], a[2]))); o.castShadow = shadow; o.computeBoundingSphere(); scene.add(o); return o; };
    // Posts, with strings of lights between them
    const posts = []; for (const s of [-1, 1]) { for (const x of [-HW, -HW / 3, HW / 3, HW]) posts.push([x, 1.75, Z + s * HD]); posts.push([s * HW, 1.75, Z]); }
    many(new THREE.CylinderGeometry(0.11, 0.13, 3.5, 8), post, posts);
    const ring = [...[-HW, -HW / 3, HW / 3, HW].map((x) => [x, Z - HD]), [HW, Z], ...[HW, HW / 3, -HW / 3, -HW].map((x) => [x, Z + HD]), [-HW, Z], [-HW, Z - HD]], bulbs = [], colors = [0xffd166, 0xff8a5c, 0x7dffb0, 0x7cc4ff];
    for (let i = 0; i < ring.length - 1; i++) { if (i === 1) continue; const [a, b] = [ring[i], ring[i + 1]]; for (let k = 1; k < 8; k++) { const f = k / 8; bulbs.push([a[0] + (b[0] - a[0]) * f, 3.4 - 0.5 * Math.sin(f * Math.PI), a[1] + (b[1] - a[1]) * f]); } }
    const lights = many(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs); bulbs.forEach((_, i) => lights.setColorAt(i, new THREE.Color(colors[i % 4])));
    // Treetops all around, and things to climb on
    const trees = []; for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832, k = 1 + ((i * 37) % 10) / 14; trees.push([Math.sin(a) * (HW + 5 + (i % 3) * 2), 1.2 * k, Z + Math.cos(a) * (HD + 5 + (i % 3) * 2), k * 1.15, k]); }
    many(new THREE.ConeGeometry(2, 6.5, 7), mat({ color: 0x3f7a3a, flatShading: true }), trees);
    many(new THREE.ConeGeometry(1.45, 4.6, 7), mat({ color: 0x55984a, flatShading: true }), trees.map(([x, y, z, w, h]) => [x, y + 2.6 * h, z, w, h]));
    const crate = mat({ map: planks(['#c79a5e', '#bb8f55'], '#7a5630', [1, 1]) });
    for (const [x, h, z, w] of [[-5.9, 0.5, 4.9, 1.6], [-5.9, 1.2, 3.2, 1.6], [5.9, 0.8, 4.9, 1.8]]) world.addBox([x, h / 2, Z + z], [w, h, w], crate);
    const rug = mesh(new THREE.CircleGeometry(2.1, 40).rotateX(-Math.PI / 2), mat({ color: 0x8c2f39 }), 0, 0.006, Z + 1.6); rug.renderOrder = 1;
    mesh(new THREE.RingGeometry(1.55, 1.75, 40).rotateX(-Math.PI / 2), mat({ color: 0xffd166 }), 0, 0.012, Z + 1.6);

    this.computers = [0, -3.9, 3.9].map((x) => { const c = new Computer(scene, world, [x, Z - 3.6], api); c.page = MAP_PAGE; return c; });
    this.board = mesh(new THREE.PlaneGeometry(5.6, 2.8), board.material, 0, 3.6, Z - HD + 0.22);
    mesh(new THREE.BoxGeometry(5.8, 3, 0.12), post, 0, 3.6, Z - HD + 0.14);
    this.parts = scene.children.filter((o) => !before.has(o) && o.visible);
    this.show(false);
  }

  // Not drawn while you're out playing.
  show(on) { for (const o of this.parts) o.visible = on; }

  // Somewhere on the rug
  spot(out) { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * 1.7; return out.set(Math.sin(a) * r, 0.2, Z + 1.6 + Math.cos(a) * r); }

  // Is someone somehow not in the room?
  lost(p) { return Math.abs(p.x) > HW || Math.abs(p.z - Z) > HD || p.y < -1 || p.y > TOP; }

  // The computer you're at works at full speed, the others just stay up to date.
  update(dt, player) {
    const x = player.headPos.x;
    let at = null;
    for (const c of this.computers) if (!at || Math.abs(c.ox - x) < Math.abs(at.ox - x)) at = c;
    for (const c of this.computers) { c.slow = c !== at; c.update(dt, player); }
  }
}

// The big board. One picture, shown in the lobby and above the computer on the map.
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
    const r = this.rounds, key = JSON.stringify([r.phase, r.mode, r.map, Math.ceil(r.left), r.last, r.votes('map', MAPS), r.votes('mode', MODES), [...r.who].map(([u, e]) => [e.name, e.kills, e.deaths, e.out, u === r.net.uid ? r.mine.ready : e.ready])]);
    if (key === this._key) return;
    this._key = key; this._draw(); this.tex.needsUpdate = true;
  }

  _draw() {
    const r = this.rounds, g = this.canvas.getContext('2d'), play = r.phase === 'play';
    const text = (s, x, y, px, c = '#fff', { bold = true, align = 'left', w = 1000 } = {}) => { g.font = `${bold ? 'bold ' : ''}${px}px system-ui, sans-serif`; g.fillStyle = c; g.textAlign = align; g.fillText(s, x, y, w); };
    const box = (x, y, w, h, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); };
    g.textBaseline = 'middle';
    g.fillStyle = '#10161f'; g.fillRect(0, 0, 1280, 640); g.fillStyle = '#1c2a3b'; g.fillRect(0, 0, 1280, 120);
    text(play ? r.rules.name : 'NEXT ROUND', 40, 62, 60, '#ffd166', { w: 840 });
    text(clockText(r.left), 1240, 64, 88, r.left < 10 ? '#ff8a7a' : '#fff', { align: 'right' });

    // Left: what everyone wants, or what this is about
    if (!play) {
      const list = (title, all, what, y) => {
        const n = r.votes(what, all), most = Math.max(...n);
        text(title, 40, y, 28, '#9fb3c8');
        all.forEach((x, i) => { const by = y + 24 + i * 56, top = n[i] && n[i] === most; box(40, by, 590, 48, top ? '#2d6a4f' : '#1c2a3b'); text(x.name, 60, by + 26, 30, '#fff', { w: 430 }); if (n[i]) text(`${n[i]} ${n[i] === 1 ? 'vote' : 'votes'}`, 610, by + 26, 28, '#ffd166', { align: 'right' }); });
      };
      list('MAP', MAPS, 'map', 154); list('GAME MODE', MODES, 'mode', 268);
      const l = r.last;
      if (l) {
        const m = modeOf(l.g);
        text(!m.spread ? 'LAST ROUND: FREE PLAY' : l.w.length === 1 ? `LAST ROUND: ${l.w[0]} WON!` : l.w.length ? `LAST ROUND: A TIE! ${l.w.join(', ')}` : 'LAST ROUND: NOBODY WON', 40, 500, 34, '#7dff9a', { w: 590 });
        if (m.spread) text(l.s.slice(0, 3).map((e) => `${e[0]} ${e[1]}`).join('   ') + '   knockouts', 40, 544, 26, '#9fb3c8', { bold: false, w: 590 });
      }
      text('Vote, pick your power (FIGHTER page), then press ENTER at a computer', 40, 604, 28, '#ffd166', { w: 1200 });
    } else {
      text(mapOf(r.map).name, 40, 170, 40, '#dbe6f3', { w: 590 });
      text(r.rules.about, 40, 226, 30, '#9fb3c8', { bold: false, w: 590 });
      if (r.rules.powers) text('Powers are on for everyone', 40, 276, 30, '#7dff9a', { bold: false, w: 590 });
      text('Had enough? Press ENTER on the MODE page of a computer.', 40, 560, 24, '#9fb3c8', { bold: false, w: 590 });
      text('The round ends when most of you did.', 40, 594, 24, '#9fb3c8', { bold: false, w: 590 });
    }

    // Right: everybody
    const L = r.rules.lives, score = play && r.rules.spread;
    text('PLAYERS', 670, 154, 28, '#9fb3c8');
    if (score) text(L ? 'lives   knockouts' : 'knockouts', 1240, 154, 24, '#9fb3c8', { align: 'right' }); else text('ready', 1240, 154, 24, '#9fb3c8', { align: 'right' });
    const rows = [...r.who].map(([uid, e]) => ({ ...e, me: uid === r.net.uid, ready: uid === r.net.uid ? r.mine.ready : e.ready }));
    if (score) { const order = r.standings(); rows.sort((a, b) => order.findIndex((e) => e.name === a.name && e.kills === a.kills) - order.findIndex((e) => e.name === b.name && e.kills === b.kills)); }
    rows.slice(0, 10).forEach((e, i) => {
      const y = 176 + i * 40;
      box(670, y, 570, 35, e.me ? '#2f4a6b' : '#1c2a3b');
      text(e.name, 688, y + 19, 25, e.out && play ? '#6f86a0' : '#fff', { w: 300 });
      if (!score) { text(e.ready ? '✔ READY' : '…', 1222, y + 19, 23, e.ready ? '#7dff9a' : '#6f86a0', { align: 'right' }); return; }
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
