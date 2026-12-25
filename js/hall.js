import * as THREE from 'three';
import { CONFIG } from './config.js?v=261225.0004.2148';
import { Avatar, balloonHand } from './avatar.js?v=261225.0004.2148';
import { FIGHTERS } from './computer.js?v=261225.0004.2148';
import { Orb, BLUE, RED, PURPLE, KI } from './orbfx.js?v=261225.0004.2148';
import { SlashWave } from './slashfx.js?v=261225.0004.2148';
import { SpiralView } from './ninja.js?v=261225.0004.2148';
import { logMesh } from './log.js?v=261225.0004.2148';
import { StandView, Cards, TOLL, JEST } from './standmodel.js?v=261225.0004.2148';
import { FIRE, SPARK } from './fistfx.js?v=261225.0004.2148';

// The Hall of Powers, off the lobby (js/lobby.js): a statue of every fighter with their power around them, a sign that
// says what they can do, and a button on the ground to pick them.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = Math.random;
const quat = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
export const BAY = 3.7, WIDE = 3.1; // length of each fighter's place; half the width of the hall
const SIZE = 1.45, FOOT = 0.32;    // how much bigger than real the statues are; height of what they sit on

// ---------- Buttons on the ground ----------
// You press one by slapping it. All of them together are two draw calls.
export class Pads {
  // list: [{ x, z, r, color }]
  constructor(scene, list) {
    this.list = list.map((p) => ({ ...p, color: new THREE.Color(p.color), inside: [true, true], down: 0, lit: false, off: false, gone: false }));
    const base = new THREE.CylinderGeometry(1.16, 1.24, 0.035, 36).translate(0, 0.0175, 0), dome = new THREE.CylinderGeometry(0.9, 1, 0.1, 36).translate(0, 0.05, 0);
    this.base = new THREE.InstancedMesh(base, new THREE.MeshStandardMaterial({ color: 0x23272f, roughness: 0.5 }), list.length);
    this.dome = new THREE.InstancedMesh(dome, new THREE.MeshStandardMaterial({ roughness: 0.4 }), list.length);
    this._m = new THREE.Matrix4(); this._c = new THREE.Color();
    this.list.forEach((p, i) => { this._put(p, i); });
    this.base.receiveShadow = this.dome.receiveShadow = true;
    this.base.computeBoundingSphere(); this.dome.computeBoundingSphere();
    scene.add(this.base, this.dome);
  }

  _put(p, i) {
    const r = p.gone ? 1e-4 : p.r, y = p.gone ? -1 : 0;
    this.base.setMatrixAt(i, this._m.makeScale(r, 1, r).setPosition(p.x, y, p.z)); this.base.instanceMatrix.needsUpdate = true;
    this.dome.setMatrixAt(i, this._m.makeScale(r, 1 - 0.7 * p.down, r).setPosition(p.x, y + 0.02, p.z)); this.dome.instanceMatrix.needsUpdate = true;
    const c = this._c.copy(p.color); if (p.off) c.setHex(0x3a3f47); else if (p.lit) c.multiplyScalar(2.2).addScalar(0.12);
    this.dome.setColorAt(i, c); this.dome.instanceColor.needsUpdate = true;
  }

  // off: it does nothing now; lit: this is the one you picked; gone: it isn't there now
  look(i, off, lit, gone = false) { const p = this.list[i]; if (p.off !== off || p.lit !== lit || p.gone !== gone) { p.off = off; p.lit = lit; p.gone = gone; this._put(p, i); } }

  // onPress(i, hand)
  update(dt, player, onPress) {
    this.list.forEach((p, i) => {
      let on = false;
      player.hands.forEach((h, k) => {
        const at = h.pos, inside = !p.gone && h.tracked && !player.helpless && at.y < CONFIG.handRadius + 0.075 && (at.x - p.x) ** 2 + (at.z - p.z) ** 2 < p.r * p.r;
        if (inside && !p.inside[k]) onPress(i, k);
        p.inside[k] = inside; on ||= inside;
      });
      const to = on ? 1 : 0;
      if (p.down !== to) { p.down += Math.sign(to - p.down) * Math.min(Math.abs(to - p.down), dt * 12); this._put(p, i); }
    });
  }
}

// ---------- Statues ----------
// How each one sits: hands as [where, how it's turned, [index, middle, thumb] bent 0-1], seen facing -z with the ground at y 0.
const DOWN = (s) => [V(s * 0.3, 0.06, -0.16), quat(0, 0, s * Math.PI / 2), [0.1, 0.1, 0]], FIST = [1, 1, 1], OPEN = [0.05, 0.05, 0];
const POSES = {
  strongest: { fur: 0xdfe3ee, hands: [[V(-0.36, 0.5, -0.3), quat(0.9, 0.25, 0), [0, 0.9, 0.5]], [V(0.36, 0.5, -0.3), quat(0.9, -0.25, 0), [0, 0.9, 0.5]]] },
  king: { fur: 0x7a3b32, hands: [[V(-0.24, 0.3, -0.36), quat(0.5, 0.2, 0), OPEN], [V(0.46, 0.66, -0.2), quat(0.8, -0.5, 0.3), OPEN]] },
  onehit: { fur: 0x8a6a2e, hands: [[V(-0.32, 0.22, -0.2), quat(0, 0.1, 0), FIST], [V(0.24, 0.5, -0.46), quat(0.15, 0, 0), FIST]], red: 1 },
  saiyan: { fur: 0xb5701c, hands: [[V(-0.1, 0.36, -0.36), quat(0.9, -0.5, 0), OPEN], [V(0.1, 0.36, -0.36), quat(0.9, 0.5, 0), OPEN]] },
  simian: { fur: 0x2f6b62, hands: [DOWN(-1), [V(0.36, 0.5, -0.52), quat(0.35, -0.25, 0), FIST]], balloon: 1 },
  ninja: { fur: 0x2b2f45, hands: [[V(-0.06, 0.63, -0.36), quat(0, -0.9, -Math.PI / 2), OPEN], [V(0.22, 0.36, -0.38), quat(0, 0.3, -Math.PI / 2), OPEN]] },
  toll: { fur: 0x4b3f78, hands: [DOWN(-1), DOWN(1)] },
  jest: { fur: 0x7c2743, hands: [DOWN(-1), [V(0.32, 0.5, -0.32), quat(0.9, -0.3, 0), [0.45, 0.45, 0.2]]] },
};

// Every statue is baked, so the eight of them are one draw call for the fur, one for the hands and so on.
class Statues {
  constructor() { this.parts = new Map(); this.nowhere = new THREE.Scene(); }

  add(id, place) {
    const pose = POSES[id], a = new Avatar(this.nowhere, { furColor: pose.fur }), c = V();
    const hands = pose.hands.map(([pos, q, curl]) => ({ tracked: true, pos, view: pos, quat: q, curl, touching: false }));
    a.update({ headPos: V(0, 0.575, -0.02), headQuat: quat(0.06), headYaw: 0, torsoPos: V(0, 0.21, 0), hands, orbFlags: 0 }, true, 10);
    if (pose.balloon !== undefined) {
      const i = pose.balloon, h = a.handMeshes[i], b = balloonHand(i ? 1 : -1), g = b.mesh.geometry = b.mesh.geometry.clone();
      g.setAttribute('position', g.attributes.bag); // (blown up all the way)
      b.group.position.copy(h.position); b.group.quaternion.copy(h.quaternion); b.group.scale.setScalar(2.6); b.group.name = 'hand';
      h.visible = false; a.root.add(b.group);
    }
    a.root.updateMatrixWorld(true);
    a.root.traverseVisible((o) => {
      if (!o.isMesh) return;
      const hand = a.handMeshes.findIndex((h) => { for (let q = o; q; q = q.parent) if (q === h) return true; return false; }), blown = o.isSkinnedMesh && hand < 0;
      const kind = o.isSkinnedMesh ? 'hand' : o.material === a.fur ? 'fur' : o.material.map === a.torso.children[1].material.map ? 'chest' : 'face';
      if (!this.parts.has(kind)) this.parts.set(kind, { mat: o.material, pos: [], uv: [], col: [] });
      const to = this.parts.get(kind), n = o.geometry.index?.count ?? o.geometry.attributes.position.count, uv = o.geometry.attributes.uv;
      if (kind === 'fur') c2.setHex(pose.fur); else if (kind !== 'hand') c2.setRGB(1, 1, 1); else if (blown) c2.setHex(0xa39a94); else if (pose.red === hand) c2.setRGB(2.6, 0.3, 0.05); else c2.setHex(0x55504d);
      for (let k = 0; k < n; k++) {
        const v = o.geometry.index ? o.geometry.index.getX(k) : k;
        o.getVertexPosition(v, c).applyMatrix4(o.matrixWorld).applyMatrix4(place);
        to.pos.push(c.x, c.y, c.z); to.uv.push(uv ? uv.getX(v) : 0, uv ? uv.getY(v) : 0); to.col.push(c2.r, c2.g, c2.b);
      }
    });
  }

  build() {
    return [...this.parts].map(([kind, { mat, pos, uv, col }]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: kind === 'hand' ? null : mat.map, alphaTest: mat.alphaTest, roughness: 0.85, flatShading: true, vertexColors: true }));
    });
  }
}
const c2 = new THREE.Color();

// ---------- What floats around them ----------
// Each: (scene, at) => draw(t, puffs); at(x, y, z) = that point of the statue's own space, in the world. Everything it adds to the scene is hidden when you're far away.
const SHOW = {
  strongest: (scene, at) => { const o = [BLUE, RED, PURPLE].map((k) => new Orb(scene, k)); return (t) => { o[0].show(at(-0.42, 0.72 + 0.01 * Math.sin(t * 2), -0.42), 0.085); o[1].show(at(0.42, 0.72 + 0.01 * Math.sin(t * 2 + 2), -0.42), 0.055); o[2].show(at(0, 0.98 + 0.02 * Math.sin(t * 1.4), -0.25), 0.15); }; },
  king: (scene, at) => {
    const dir = (x, y, z) => at(x, y, z).sub(at(0, 0, 0)).normalize(), w = [new SlashWave(scene, dir(0.8, 0.6, 0), dir(0, 0, -1)), new SlashWave(scene, dir(-0.75, 0.66, 0), dir(0, 0, -1))];
    return (t) => w.forEach((s, i) => { const k = (t * 0.55 + i * 0.5) % 1; s.show(at(0.05, 0.5, -0.5 - k * 0.35), 0.62, Math.sin(k * Math.PI)); });
  },
  onehit: (scene, at) => (t, puffs) => { const p = at(0.24, 0.52, -0.5); if (puffs && R() < 0.8) puffs.add(FIRE, p.x + (R() - 0.5) * 0.12, p.y + (R() - 0.5) * 0.1, p.z + (R() - 0.5) * 0.12, (R() - 0.5) * 0.3, 0.5 + R() * 0.8, (R() - 0.5) * 0.3, 0.12 + R() * 0.08, 0.35 + R() * 0.25); },
  saiyan: (scene, at) => { const o = new Orb(scene, KI); return (t, puffs) => { const p = at(0, 0.42, -0.6); o.show(p, 0.13); if (puffs && R() < 0.4) puffs.add(SPARK, p.x, p.y, p.z, (R() - 0.5) * 1.6, R() * 1.6, (R() - 0.5) * 1.6, 0.03, 0.4); }; },
  simian: () => () => {},
  ninja: (scene, at, yaw) => {
    const s = new SpiralView(scene), log = logMesh(); log.position.copy(at(-0.62, -0.02, 0.05)); log.rotation.set(0, 0.5, 0); log.scale.setScalar(0.8); scene.add(log);
    return () => s.show(at(0.22, 0.5, -0.42), 0.12, 1);
  },
  toll: (scene, at, yaw) => stand(scene, at(0.1, 1.08, 0.22), yaw, TOLL),
  jest: (scene, at, yaw) => {
    const s = stand(scene, at(0.12, 1.08, 0.22), yaw, JEST), cards = new Cards(scene, 4), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), Z = V(0, 0, 1);
    return (t, puffs, dt) => {
      s(t, puffs, dt); cards.begin();
      for (let i = 0; i < 4; i++) { const a = (1.5 - i) * 0.34; q.setFromAxisAngle(UP, yaw + Math.PI).multiply(roll.setFromAxisAngle(Z, a)); cards.put(at(0.32 + Math.sin(a) * 0.15, 0.56 + Math.cos(a) * 0.15, -0.46 - i * 0.006), q, 1.35, i); }
      cards.end();
    };
  },
};
const UP = V(0, 1, 0), AIM = V(0, 0, -1);
function stand(scene, at, yaw, which) {
  const v = new StandView(scene, which, false);
  v.group.position.copy(at); v.group.rotation.y = yaw; v.group.scale.setScalar(1.3);
  return (t, puffs, dt = 0) => { v.show(1, 1); v.animate(dt, 'idle', 0, 0, AIM); v.group.position.y = at.y + 0.03 * Math.sin(t * 1.5); v.group.updateMatrixWorld(true); };
}

// ---------- The hall ----------
export class Hall {
  // x0: where it starts; z: its middle line. It runs along +x.
  constructor(scene, world, x0, z) {
    this.scene = scene; this.fx = []; this.t = 0;
    const all = FIGHTERS.length, W = 1024, H = 640, page = document.createElement('canvas'); page.width = W * 2; page.height = H * Math.ceil(all / 2);
    const g = page.getContext('2d'), signs = [], statues = new Statues(), stone = new THREE.MeshStandardMaterial({ color: 0x55585f, roughness: 0.7 }), rim = new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: 0.35, metalness: 0.3 });
    const feet = [];
    this.places = FIGHTERS.map(([id, name, color, moves], i) => {
      const s = i % 2 ? 1 : -1, x = x0 + 0.6 + BAY * (Math.floor(i / 2) + 0.5), yaw = s < 0 ? Math.PI : 0; // which wall; which way it looks
      this._sign(g, (i % 2) * W, Math.floor(i / 2) * H, W, H, name, color, moves);
      const m = new THREE.PlaneGeometry(3.4, 3.4 * H / W), uv = m.attributes.uv, rows = Math.ceil(all / 2);
      for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + (i % 2)) / 2, 1 - (Math.floor(i / 2) + 1 - uv.getY(k)) / rows);
      m.rotateY(yaw + Math.PI); m.translate(x, 1.62, z + s * (WIDE - 0.05)); signs.push(m);
      const px = x + s * 1.12, pz = z + s * (WIDE - 0.72); // the statue stands at the sign's left side
      feet.push([px, pz]); world.addBox([px, FOOT / 2, pz], [1.0, FOOT, 0.9], new THREE.MeshBasicMaterial(), { castShadow: false }).visible = false;
      const place = new THREE.Matrix4().compose(V(px, FOOT, pz), quat(0, yaw), V(SIZE, SIZE, SIZE)), at = (a, b, c) => V(a, b, c).applyMatrix4(place);
      statues.add(id, place);
      const before = new Set(scene.children), draw = SHOW[id](scene, at, yaw), roots = scene.children.filter((o) => !before.has(o));
      this.fx.push({ draw, roots, x: px, z: pz });
      return { id, name, color, x: x - s * 0.55, z: z + s * (WIDE - 1.55), r: 0.36, tag: [x - s * 0.62, 2.86, z + s * (WIDE - 0.04)], yaw };
    });
    const tex = new THREE.CanvasTexture(page); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const flat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), put = (o) => { scene.add(o); return o; };
    this.parts = signs.map((m) => put(new THREE.Mesh(m, flat)));
    for (const m of statues.build()) this.parts.push(put(m));
    for (const [r0, r1, h, y, mat] of [[0.54, 0.6, FOOT - 0.04, 0, stone], [0.57, 0.57, 0.045, FOOT - 0.045, rim]]) {
      const o = new THREE.InstancedMesh(new THREE.CylinderGeometry(r0, r1, h, 32).translate(0, h / 2, 0), mat, all);
      feet.forEach(([x, z], i) => o.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, z))); o.receiveShadow = true; o.computeBoundingSphere(); this.parts.push(put(o));
    }
    // Hangs over the power you have now
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const t = c.getContext('2d');
    t.fillStyle = '#ffd166'; t.beginPath(); t.roundRect(0, 0, 512, 96, 30); t.fill(); t.fillStyle = '#10161f'; t.font = 'bold 56px system-ui, sans-serif'; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillText('★ YOUR POWER ★', 256, 52, 480);
    const tt = new THREE.CanvasTexture(c); tt.colorSpace = THREE.SRGBColorSpace;
    this.tag = put(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.3), new THREE.MeshBasicMaterial({ map: tt, transparent: true, toneMapped: false }))); this.parts.push(this.tag);
    this.show(false);
  }

  _sign(g, x, y, w, h, name, color, moves) {
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.fillStyle = '#10141d'; g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(200, h * 0.55, 20, 200, h * 0.55, 430); glow.addColorStop(0, color); glow.addColorStop(0.35, color + '88'); glow.addColorStop(1, color + '00'); g.globalAlpha = 0.75; g.fillStyle = glow; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
    g.strokeStyle = color; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
    // Words, broken into lines of at most `most` pixels
    const lines = (s, most) => { const out = ['']; for (const word of s.split(/\s+/)) { const next = `${out.at(-1)} ${word}`.trim(); if (g.measureText(next).width > most && out.at(-1)) out.push(word); else out[out.length - 1] = next; } return out; };
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    let at = 84; const left = 425, most = w - left - 36;
    g.font = 'bold 54px system-ui, sans-serif'; g.fillStyle = color; for (const s of lines(name, most)) { g.fillText(s, left, at); at += 58; }
    at += 12;
    for (const m of moves) {
      g.font = '31px system-ui, sans-serif'; g.fillStyle = '#eef3fa';
      for (const s of lines(m, most)) { g.fillText(s, left, at, most); at += 37; }
      at += 14;
    }
    g.restore();
  }

  show(on) { for (const o of this.parts) o.visible = on; if (!on) for (const f of this.fx) { f.on = false; for (const o of f.roots) o.visible = false; } }

  // mine: the id of your fighter
  update(dt, head, mine) {
    this.t += dt;
    if (mine !== this._mine) { this._mine = mine; const p = this.places.find((q) => q.id === mine); this.tag.position.set(...p.tag); this.tag.rotation.y = p.yaw + Math.PI; }
    for (const f of this.fx) {
      const on = Math.hypot(head.x - f.x, head.z - f.z) < 8.5;
      if (on) f.draw(this.t, this.puffs, dt);
      if (on !== f.on) { f.on = on; for (const o of f.roots) o.visible = on; }
    }
  }
}
