import * as THREE from 'three';
import { CONFIG } from './config.js?v=261225.1738.61d1';
import { regrowSound } from './sfx.js?v=261225.1738.61d1';
import { AIR, SPARK } from './fistfx.js?v=261225.1738.61d1';

// Regrow: every fighter can heal. Click the left stick in and hold it: golden light, steam, and what's missing
// grows back before your eyes: first bone, then muscle, then fur (drawn in js/avatar.js, timed in js/gore.js).
// Round holes first, then arms, then the wounds. It uses up energy, which comes back by itself.
//
// You heal yourself on your own device; a flag in your pose (MENDING) shows everyone else.

export const MENDING = 1 << 31; // (makes the flags a negative number; the bits are fine)
const G = CONFIG.regrow, R = Math.random;

export class Regrow {
  // powers: the HollowPurple, which knows if powers are on; api: { pulse(hand, strength, ms) }
  constructor(player, remotes, powers, puffs, api) {
    Object.assign(this, { player, remotes, powers, puffs, api });
    this.energy = 1;          // 0-1
    this.tired = false;       // ran out: let go first
    this.glow = new Map();    // gorilla -> 0-1
    this._t = 0; this._pulseT = 0; this._emit = 0;
    this._gold = new THREE.Color(0xffc452);
  }

  // Call before gore.update. held: is the stick held in?
  update(dt, held) {
    const p = this.player, g = p.gore, hurt = !!g && !p.torn && (g.wounds > 0 || g.holes.length > 0 || g.arms[0] + g.arms[1] > 0);
    if (!held) this.tired = false;
    p.mending = held && hurt && this.powers.enabled && !p.helpless && !this.tired;
    if (p.mending) {
      this.energy -= dt / G.time;
      if (this.energy <= 0) { this.energy = 0; this.tired = true; for (let i = 0; i < 2; i++) this.api.pulse(i, 1, 300); }
      g.healT = CONFIG.gore.heal;
      const hole = g.holes.at(-1);
      if (hole) { // holes first, then the arms
        this._t = 0;
        if ((hole.k -= dt / G.arm) <= 0) { g.holes.pop(); regrowSound('snap', p.torsoPos); }
      } else if (g.arms[0] + g.arms[1] > 0) this._t = 0;
      else if ((this._t += dt) >= G.wound) { this._t = 0; g.wounds--; regrowSound('wound', p.torsoPos); if (!g.wounds) for (let i = 0; i < 2; i++) this.api.pulse(i, 0.8, 200); }
      if ((this._pulseT -= dt) <= 0) { this._pulseT = 0.12; for (let i = 0; i < 2; i++) this.api.pulse(i, 0.25, 50); }
    } else { this._t = 0; this.energy = Math.min(1, this.energy + dt / G.rest); }
    this._draw(dt);
  }

  _draw(dt) {
    for (const who of [this.remotes.locals[0], ...this.remotes.players.values()]) {
      const s = who.state, on = who.me ? s.mending : (s.orbFlags || 0) < 0 && !(s.orbFlags & 8192), was = this.glow.get(who) ?? 0;
      if (!on && !was) continue;
      if (on && !was) regrowSound('start', s.torsoPos);
      const k = Math.max(0, Math.min(1, was + dt * (on ? 3 : -2.5)));
      if (k) this.glow.set(who, k); else this.glow.delete(who);
      for (const m of who.avatar.furs()) m.emissive.copy(this._gold).multiplyScalar(k * (0.07 + 0.04 * Math.sin(performance.now() / 110)));
      if (!on) continue;
      who.hum = (who.hum ?? 0) - dt;
      if (who.hum <= 0) { who.hum = 0.55; regrowSound('hum', s.torsoPos); }
      const t = s.torsoPos;
      for (let n = dt * 34 + R(); n >= 1; n--) {
        const a = R() * 6.283, d = 0.16 + R() * 0.14, x = t.x + Math.cos(a) * d, y = t.y - 0.2 + R() * 0.45, z = t.z + Math.sin(a) * d;
        if (R() < 0.6) this.puffs.add(AIR, x, y, z, (R() - 0.5) * 0.3, 0.9 + R(), (R() - 0.5) * 0.3, 0.18, 0.6, 0.5); else this.puffs.add(SPARK, x, y, z, (R() - 0.5) * 0.8, 1.6 + R() * 1.4, (R() - 0.5) * 0.8, 0.006, 0.45, 1);
      }
    }
    for (const who of this.glow.keys()) if (!who.me && !this.remotes.has(who)) this.glow.delete(who);
  }
}
