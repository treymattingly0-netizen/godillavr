// Multiplayer over WebRTC (PeerJS). No game server: players connect to each other directly,
// using the free PeerJS cloud only to find each other.
//
// Each room has a host. The first player to open a room claims the room's peer id and becomes
// the host; everyone else connects to the host, and the host relays everyone's state to everyone.
// If the host leaves, the remaining players race to claim the id again and one takes over.
//
// The PeerJS server is only needed to *find* each other. Once players are connected, losing it
// must not disturb the room: we quietly reconnect to it in the background.
//
// Messages (JSON over an unordered data channel):
//   client -> host   { t:'s', u, n, c, d, q, p:2 }   my state (q counts up, so late packets are dropped)
//   host -> client   { t:'w', s:[{ k, q, d, id?, u?, n?, c? }] }   everyone else's state, once per tick.
//                    k is a short number for a player; id/uid/name/color come with it only when they
//                    change and once a second. (Clients that don't send p:2 get one 's' per player.)
//   host -> client   { t:'leave', id }, { t:'full', max };   either way: { t:'bye' }
//   either way       { t:'p', k, o:[x,y,z], v:[x,y,z], id? }   someone fired (k: 0 blue, 1 red, 2 purple,
//                    3 domain expansion, 4 slash (r: its tilt), 5 barrage, 6 shrine,
//                    7 punch (r: its stage, 1-3));
//                    the host passes it on and fills in who
//   client -> host   { t:'n', a }                    someone slapped the gorilla machine (1 add, 0 clear)
//   host -> client   { t:'g', s:[{ i, n, c, q, d }] }   all NPC gorillas (see npc.js)

import { KIT, gapOf } from './roster.js?v=261226.0233.b5f9';
import { CONFIG } from './config.js?v=261226.0233.b5f9';

const PREFIX = 'godillavr-v1-';
const SEND_HZ = 20;
const PROTOCOL = 2;
// Skip a movement update when this much is still waiting to go out (slow upload): sending
// more would only make everyone lag further and further behind.
const MAX_BACKLOG = 32 * 1024;
// Most players allowed in one room (host included). The host relays everyone's movement to
// everyone and voice is a full mesh, so upload grows fast: about 10 is comfortable on home wifi.
// (?maxplayers=N overrides it, for testing.)
export const MAX_PLAYERS = Number(new URLSearchParams(location.search).get('maxplayers')) || 10;

function peerOptions() {
  // ?peerhost=localhost&peerport=9000&peersecure=0 points at your own PeerJS server (for testing).
  const q = new URLSearchParams(location.search);
  const opts = { debug: 0 };
  if (q.get('peerhost')) {
    opts.host = q.get('peerhost');
    opts.port = Number(q.get('peerport') || 443);
    opts.secure = q.get('peersecure') !== '0';
    opts.path = q.get('peerpath') || '/';
  }
  return opts;
}

// What their fighter is doing (without what's in their hands, js/hold.js)
const lastOf = (d) => (d.length % 2 ? 0 : d.at(-1) & 2047);

// Is `d` (see packPlayer in remote.js) a believable pose? Protects everyone from broken or
// malicious clients: numbers must be finite, in the world, and limbs near the head.
export function validPose(d) {
  // 31 numbers (17 from old versions), and what's cut off someone who's hurt: two more, and 8 for each of at most 3 holes
  // An even length: one more number at the end, for the ninja (see packNinja in ninja.js) or a stand (packStand in stands.js)
  if (!Array.isArray(d) || !d.every(Number.isFinite)) return false;
  const odd = d.length - (d.length % 2 ? 0 : 1);
  if (![31, 17, 33, 41, 49, 57].includes(odd) || d.slice(31, odd).some((x) => Math.abs(x) > 2) || (odd < d.length && !(Number.isInteger(d[odd]) && d[odd] >= 0 && d[odd] < 2 ** 25))) return false;
  const near = (i) => Math.abs(d[i] - d[0]) < 10 && Math.abs(d[i + 1] - d[1]) < 10 && Math.abs(d[i + 2] - d[2]) < 10;
  if (Math.abs(d[0]) > 1000 || Math.abs(d[1]) > 1000 || Math.abs(d[2]) > 1000 || !near(7)) return false;
  // An untracked hand stays where it was last seen, so it may be far away (it isn't drawn).
  return (!(d[16] & 1) || near(10)) && (!(d[16] & 2) || near(13));
}

// Shortest time between shots of each kind, with some slack for bad timing.
const SHOT_GAP = [...['blue', 'red', 'purple', 'domain'].map((k) => CONFIG.purple[k]), ...['slash', 'barrage', 'domain'].map((k) => CONFIG.king[k])].map((c) => c.cooldown * 750);
for (const [k, m] of [[8, 'kame'], [9, 'port']]) SHOT_GAP[k] = CONFIG.saiyan[m].cooldown * 750; // (js/saiyan.js)
SHOT_GAP[10] = Infinity; // (not used any more)
SHOT_GAP[11] = CONFIG.saiyan.kame.every * 500; SHOT_GAP[12] = 0; // the beam sweeping on; who won a domain clash (only the host says that)
SHOT_GAP[13] = CONFIG.simian.snap.cooldown * 350; SHOT_GAP[14] = CONFIG.simian.sling.cooldown * 750; SHOT_GAP[15] = CONFIG.simian.fist.every * 600; // (js/simian.js; two fists)
SHOT_GAP[16] = CONFIG.ninja.orb.cooldown * 750; // (js/ninja.js)
SHOT_GAP[17] = CONFIG.stand.stop.cooldown * 750; SHOT_GAP[18] = CONFIG.stand.card.between * 500; SHOT_GAP[19] = CONFIG.stand.pickup.cooldown * 750; // (js/stands.js)
for (let k = 0; k < 3; k++) SHOT_GAP[KIT + k] = 0; // (js/arsenal.js: how often depends on the fighter, see gapOf)
SHOT_GAP[7] = CONFIG.hero.punch.between * 500; // punches also have to be paid for, see punchOk

// A punch takes 2.5, 5 or 7.5 seconds of holding a fist, and people have two: everyone saves up two
// seconds per second (and a bit), and a punch uses up what it took.
function punchOk(p, stage, now) {
  const T = CONFIG.hero.stages, cost = T[stage - 1], full = T[2] * 2;
  if (!cost) return false;
  const had = Math.min(full, (p.fist ?? full) + ((now - (p.fistAt ?? now)) / 1000) * 2.4);
  p.fistAt = now; p.fist = had;
  if (had < cost) return false;
  p.fist -= cost;
  return true;
}
// A shot: where from and which way. `from` is the shooter's pose: it has to start near them.
function validShot(m, from) {
  const vec = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
  return Number.isInteger(m.k) && m.k >= 0 && m.k < SHOT_GAP.length && (m.r === undefined || Number.isFinite(m.r)) && vec(m.o) && vec(m.v) && Math.abs(Math.hypot(...m.v) - 1) < 0.05 && m.o.every((x) => Math.abs(x) < 1000)
    && (!from || Math.hypot(m.o[0] - from[0], m.o[1] - from[1], m.o[2] - from[2]) < 6);
}

const validNpcs = (s) => Array.isArray(s) && s.length <= CONFIG.npc.max * 2 && s.every((m) => m && typeof m.i === 'string' && m.i.length < 20 && Number.isFinite(m.q) && validPose(m.d));
const validUid = (u) => typeof u === 'string' && /^[a-z0-9]{1,16}$/.test(u);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const congested = (conn) => (conn.dataChannel?.bufferedAmount ?? 0) > MAX_BACKLOG;

export class Net {
  // getState() -> { name, color, d: number[] }   (called SEND_HZ times a second)
  // onState(id, msg), onLeave(id), onStatus(text, isConnected)
  constructor({ getState, onState, onLeave, onStatus }) {
    this.getState = getState;
    this.onState = onState;
    this.onLeave = onLeave;
    this.onStatus = onStatus;
    this.room = null;
    this.peer = null;
    this.isHost = false;
    this.hostConn = null;
    this.clients = new Map(); // host only: id -> DataConnection
    this.lastHeard = new Map(); // id -> time of last message (connections can die silently)
    this._players = new Map();  // host only: id -> { k, uid, state, fresh, proto, sent } (see _relay)
    this._heads = new Map();    // client only: k -> { id, u, n, c }
    this._nextK = 1;
    this._seq = 0;
    this._tick = 0;
    this._lastTick = 0;
    this._lastInRoom = -Infinity; // when we last heard from a host that let us in
    this._lastHostMsg = 0;
    this.id = null;
    this._generation = 0;     // bumps on every (re)connect so stale callbacks are ignored
    this._timer = null;
    // Stays the same across reconnects (peer ids change), so others don't see a duplicate.
    this.uid = Math.random().toString(36).slice(2, 12);
  }

  get connected() {
    return this.isHost || !!this.hostConn?.open;
  }

  join(room) {
    this.leave();
    this.full = false;
    this._lastInRoom = -Infinity;
    this._lastTick = performance.now();
    this.room = room.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main';
    this._tryHost();
    this._timer = setInterval(() => this._send(), 1000 / SEND_HZ);
  }

  leave() {
    this._generation++;
    clearInterval(this._timer);
    this._timer = null;
    this._disconnect();
  }

  _disconnect() {
    const clients = [...this.clients.values()];
    this.clients.clear(); // first, so closing them isn't reported as players leaving
    this._players.clear();
    this.lastHeard.clear();
    this._heads.clear();
    for (const c of clients) c.close();
    this.hostConn?.close();
    this.hostConn = null;
    this.peer?.destroy();
    this.peer = null;
    this.isHost = false;
  }

  _status(text) { this.onStatus?.(text, this.connected); }

  _retry(delay) {
    const gen = ++this._generation;
    this._disconnect();
    // Restart the silence timer, or the dead-connection check in _send would keep
    // cancelling this retry every tick and the player would never reconnect.
    this._lastHostMsg = performance.now() + delay;
    setTimeout(() => { if (gen === this._generation) this._tryHost(); }, delay);
  }

  // Try to become the host by claiming the room id.
  _tryHost() {
    const gen = ++this._generation;
    this._lastHostMsg = performance.now(); // start the connection-attempt timer
    this._status(`Connecting to room "${this.room}"…`);
    const peer = new window.Peer(PREFIX + this.room, peerOptions());
    this.peer = peer;
    this.onPeer?.(peer);
    peer.on('open', (id) => {
      if (gen !== this._generation) return;
      this.isHost = true;
      this.id = id;
      this._status(`Hosting room "${this.room}"`);
    });
    peer.on('connection', (conn) => {
      if (gen !== this._generation) return;
      conn.on('open', () => {
        if (gen !== this._generation) { conn.close(); return; }
        if (this.clients.size >= MAX_PLAYERS - 1) {
          // Room is full: tell them why, then hang up (after the message has had time to go out).
          conn.send({ t: 'full', max: MAX_PLAYERS });
          setTimeout(() => conn.close(), 500);
          return;
        }
        this.clients.set(conn.peer, conn);
        this.lastHeard.set(conn.peer, performance.now());
        this._players.set(conn.peer, { k: this._nextK++, uid: null, state: null, fresh: false, proto: 1, sent: new Map() });
        this._status(`Hosting room "${this.room}"`);
      });
      conn.on('data', (msg) => {
        if (!this.clients.has(conn.peer)) return; // turned away (room full)
        if (msg && msg.t === 'bye') { this._dropClient(conn.peer); return; }
        if (msg && msg.t === 'p') {
          const p = this._players.get(conn.peer), now = performance.now();
          // No faster than the game itself allows (with some slack for bad timing).
          if (!p.state || !validShot(msg, p.state.d) || now - ((p.lastShot ??= SHOT_GAP.map(() => -1e9))[msg.k]) < SHOT_GAP[msg.k]) return;
          if (msg.k === 7 && !punchOk(p, msg.r, now)) return;
          if (msg.k === 15 && ((p.state.d[16] >> 28) & 7) < 3) return; // only with a blown-up fist
          if (msg.k === 16 && !(p.orb && now - p.orb.at < 1500 && msg.r >= 0 && msg.r / 100 < p.orb.power + 0.25)) return; // no stronger than the ball they were holding
          const st = lastOf(p.state.d);
          if (msg.k >= KIT) { const last = (p.lastKit ??= {}), s = msg.k - KIT, own = (msg.r & 127) * 3 + s; if (!Number.isInteger(msg.r) || msg.r < 0 || msg.r > 4095 || st < 1024 || (st & 31) !== ((msg.r >> 1) & 31) || now - (last[own] ?? -1e9) < gapOf(msg.r, s)) return; last[own] = now; } // (own: every fighter's moves load by themselves)
          else if (msg.k > 16 && (st < 512 || st >= 1024 || (st & 1) !== (msg.k === 17 ? 0 : 1) || (msg.k === 18 && ![0, 1, 2, 3].includes(msg.r)))) return; // only with that stand
          if (msg.k === 17 && !(now - p.windAt < 1500 && p.windAt - p.windFrom > CONFIG.stand.stop.hold * 600)) return; // nobody turns time back without the warning
          if (msg.k === 12 || (msg.k === 11 && now - p.lastShot[8] > (CONFIG.saiyan.kame.time + 1) * 1000)) return;
          p.lastShot[msg.k] = now;
          if (msg.k === 3 || msg.k === 6) msg.r = 0; // (only the host speaks for the NPCs)
          this._shoot(msg.k, msg.o, msg.v, conn.peer, msg.r);
          this.onShot?.(msg.k, msg.o, msg.v, conn.peer, msg.r);
          return;
        }
        if (msg && msg.t === 'n') {
          const p = this._players.get(conn.peer), now = performance.now();
          if (now - (p.lastNpc ?? -1e9) < 350) return;
          p.lastNpc = now;
          this.onNpc?.(msg.a === 1);
          return;
        }
        if (!msg || typeof msg !== 'object' || msg.t !== 's') return;
        this.lastHeard.set(conn.peer, performance.now());
        const p = this._players.get(conn.peer);
        if (!validPose(msg.d)) return;
        // Never trust a client-supplied id, and don't let one connection pose as many players.
        if (!p.uid) p.uid = validUid(msg.u) ? msg.u : null;
        p.proto = msg.p === 2 ? 2 : 1;
        // Unordered channel: an older update can arrive late.
        if (p.state && Number.isFinite(msg.q) && msg.q <= p.state.q) return;
        p.state = { t: 's', id: conn.peer, u: p.uid || undefined, n: text(msg.n, 16), c: text(msg.c, 7), q: Number.isFinite(msg.q) ? msg.q : undefined, d: msg.d };
        if (lastOf(msg.d) < 512 && lastOf(msg.d) & 3) p.orb = { power: (lastOf(msg.d) >> 3) / 60, at: performance.now() };
        { const l = lastOf(msg.d), on = l >= 512 && l < 1024 && !(l & 1) && !!(l & 4), now = performance.now(); if (on) { if (!p.winding) p.windFrom = now; p.windAt = now; } p.winding = on; } // Midnight Toll about to turn time back
        p.fresh = true; // relayed on the next tick
        this.onState?.(conn.peer, p.state);
      });
      const gone = () => this._dropClient(conn.peer);
      conn.on('close', gone);
      conn.on('error', gone);
    });
    peer.on('error', (err) => {
      if (gen !== this._generation) return;
      if (err.type === 'unavailable-id') {
        // Someone is already hosting this room: join them. (Also when we were hosting, lost the
        // matchmaking server for a while and someone new claimed the room.)
        this._disconnect();
        this._joinAsClient();
      } else if (this.isHost) {
        // The room itself is fine: this is about the matchmaking server (see _keepSignalling) or
        // a voice call to someone who just left. Never drop everyone because of that.
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        this._status('Can\'t reach the matchmaking server, retrying…');
        this._retry(3000);
      } else {
        this._status(`Network error (${err.type}), retrying…`);
        this._retry(2000);
      }
    });
    this._keepSignalling(peer, gen);
  }

  // Lost the matchmaking server while playing: get back on it in the background, so new
  // players can find the room and voice calls can be set up. Fires again if that fails.
  _keepSignalling(peer, gen) {
    peer.on('disconnected', () => {
      if (gen !== this._generation || !this.connected) return;
      setTimeout(() => {
        if (gen === this._generation && peer.disconnected && !peer.destroyed) peer.reconnect();
      }, 1000 + Math.random() * 1000);
    });
  }

  _joinAsClient() {
    const gen = ++this._generation;
    this._lastHostMsg = performance.now(); // each stage of connecting gets its own time limit
    const peer = new window.Peer(undefined, peerOptions());
    this.peer = peer;
    this.onPeer?.(peer);
    peer.on('open', (id) => {
      if (gen !== this._generation) return;
      this.id = id;
      if (this.hostConn) return; // only back on the matchmaking server
      this._lastHostMsg = performance.now();
      const conn = peer.connect(PREFIX + this.room, { reliable: false, serialization: 'json' });
      this.hostConn = conn;
      conn.on('open', () => {
        if (gen !== this._generation) return;
        this._lastHostMsg = performance.now();
        this._status(`In room "${this.room}"`);
      });
      conn.on('data', (msg) => {
        if (gen !== this._generation || !msg || typeof msg !== 'object') return;
        this._lastHostMsg = performance.now();
        if (msg.t === 'full') { this._roomFull(msg.max); return; }
        if (msg.t === 's' || msg.t === 'w') this._lastInRoom = this._lastHostMsg;
        if (msg.t === 'p') { if (validShot(msg)) this.onShot?.(msg.k, msg.o, msg.v, typeof msg.id === 'string' ? msg.id : null, msg.r); return; }
        if (msg.t === 'g') { if (validNpcs(msg.s)) this.onNpcs?.(msg.s); return; }
        if (msg.t === 'w') this._receiveWorld(msg);
        else if (msg.t === 's' && typeof msg.id === 'string') this._receiveState(msg);
        else if (msg.t === 'bye') { this._status('Host left, reconnecting…'); this._retry(100 + Math.random() * 900); }
        else if (msg.t === 'leave' && typeof msg.id === 'string') this.onLeave?.(msg.id);
      });
      conn.on('close', () => {
        if (gen !== this._generation) return;
        // Host left: everyone races to become the new host.
        this._status('Host left, reconnecting…');
        this._retry(300 + Math.random() * 1200);
      });
      conn.on('error', () => {
        if (gen !== this._generation || conn.open) return;
        this._status('Couldn\'t connect to the host (their network or yours may block it), retrying…');
        this._retry(1500 + Math.random() * 1500);
      });
    });
    peer.on('error', (err) => {
      if (gen !== this._generation) return;
      // Already in the room: it's about the matchmaking server, or a voice call that failed.
      if (this.connected) return;
      // While connecting, a voice call to someone who left can fail too; only the host matters.
      if (err.type === 'peer-unavailable' && !err.message.endsWith(PREFIX + this.room)) return;
      // peer-unavailable: the host vanished between our id check and connecting.
      this._status(err.type === 'peer-unavailable' ? 'Host left, reconnecting…' : `Network error (${err.type}), retrying…`);
      this._retry(500 + Math.random() * 1500);
    });
    this._keepSignalling(peer, gen);
  }

  _receiveState(msg) {
    if (msg.u !== this.uid && validPose(msg.d)) this.onState?.(msg.id, msg);
  }

  // Everyone's state in one message (see the top of this file).
  _receiveWorld(msg) {
    if (!Array.isArray(msg.s)) return;
    for (const e of msg.s) {
      if (!e || typeof e !== 'object') continue;
      if (typeof e.id === 'string') this._heads.set(e.k, { id: e.id, u: e.u, n: e.n, c: e.c });
      const head = this._heads.get(e.k);
      if (head) this._receiveState({ ...head, q: e.q, d: e.d });
    }
  }

  // The host turned us away: stop trying until the player picks a room again.
  _roomFull(max) {
    // We were in here moments ago: the host just hasn't noticed yet that our old connection
    // died (it does after 6 seconds) and is still counting us. Keep our place.
    if (performance.now() - this._lastInRoom < 15000) {
      this._status('Reconnecting…');
      this._retry(1500 + Math.random() * 500);
      return;
    }
    this._generation++;
    this.full = true;
    this._disconnect();
    this._status(`Room "${this.room}" is full (${max || MAX_PLAYERS}/${max || MAX_PLAYERS}). Try another room code.`);
  }

  // Tell the others we're leaving (called when the page closes), so we vanish right away.
  goodbye() {
    this._sayBye();
    this._generation++;
    clearInterval(this._timer);
    // Frees the room id at once so the next host can take over. (The data connections stay up
    // until the page is gone, so the goodbye still gets out.)
    this.peer?.disconnect();
  }

  _sayBye() {
    try {
      if (this.isHost) { for (const c of this.clients.values()) if (c.open) c.send({ t: 'bye' }); }
      else if (this.hostConn?.open) this.hostConn.send({ t: 'bye' });
    } catch {}
  }

  // Let someone else host, and rejoin as a normal player. Called when a host's headset is taken
  // off: it's about to fall asleep, and a sleeping host would freeze the room for everyone.
  stepDown() {
    if (!this.isHost || !this.clients.size) return;
    this._sayBye();
    this.peer.disconnect();
    const gen = ++this._generation;
    this._status('Handing the room to another player…');
    setTimeout(() => { if (gen === this._generation) this._retry(2000); }, 200); // let the goodbye out
  }

  // Host only: forget a client and tell everyone else they left.
  _dropClient(id) {
    const conn = this.clients.get(id);
    this.lastHeard.delete(id);
    this._players.delete(id);
    if (!this.clients.delete(id)) return;
    conn.close();
    this.onLeave?.(id);
    for (const c of this.clients.values()) if (c.open) c.send({ t: 'leave', id });
  }

  _send() {
    if (this.full) return;
    const now = performance.now();
    const slept = now - this._lastTick > 8000;
    this._lastTick = now;
    if (slept && this.isHost && this.clients.size) {
      // This device was asleep; the others have moved on to a new host by now. Go find them.
      this._status('Reconnecting…');
      this._retry(100);
      return;
    }
    // Dead-connection checks. The host sends 20 times a second, so silence means it's gone;
    // a connection attempt that hasn't worked after a few seconds is retried.
    if (!this.isHost && now - this._lastHostMsg > (this.connected ? 4000 : 8000)) {
      this._status(this.connected ? 'Lost the host, reconnecting…' : 'Still connecting, retrying…');
      this._retry(300 + Math.random() * 1200);
      return;
    }
    if (!this.connected) return;
    const s = this.getState();
    const msg = { t: 's', id: this.id, u: this.uid, n: s.name, c: s.color, q: ++this._seq, p: PROTOCOL, d: s.d };
    if (!this.isHost) {
      if (!congested(this.hostConn)) this.hostConn.send(msg);
      return;
    }
    for (const id of [...this.clients.keys()]) {
      if (now - (this.lastHeard.get(id) ?? now) > 6000) this._dropClient(id);
    }
    this._relay(msg);
  }

  // NPCs: ask the host for one more (1) or none (0); as the host, tell everyone where they are.
  sendNpc(a) { if (this.hostConn?.open) this.hostConn.send({ t: 'n', a }); }
  sendNpcs(s) { for (const c of this.clients.values()) if (c.open && !congested(c)) c.send({ t: 'g', s }); }

  // Tell everyone we fired. (onShot(kind, origin, dir, peerId, tilt) is called when someone else does.)
  sendShot(k, o, v, r) {
    if (this.isHost) this._shoot(k, o, v, this.id, r);
    else if (this.hostConn?.open) this.hostConn.send({ t: 'p', k, o, v, r });
  }

  _shoot(k, o, v, from, r) {
    for (const [id, c] of this.clients) if (id !== from && c.open) c.send({ t: 'p', k, o, v, r, id: from });
  }

  // Host: send every client everyone else's latest state, all in one message.
  _relay(own) {
    const all = [{ k: 0, id: this.id, state: own }];
    for (const [id, p] of this._players) if (p.fresh) { all.push({ k: p.k, id, state: p.state }); p.fresh = false; }
    const refresh = ++this._tick % SEND_HZ === 0;
    for (const [cid, conn] of this.clients) {
      if (!conn.open || congested(conn)) continue;
      const client = this._players.get(cid);
      if (client.proto < 2) { // an older version of the game (or it hasn't said anything yet)
        for (const e of all) if (e.id !== cid) conn.send(e.state);
        continue;
      }
      const list = [];
      for (const { k, id, state: st } of all) {
        if (id === cid) continue;
        const entry = { k, q: st.q, d: st.d };
        const head = `${st.u} ${st.c} ${st.n}`;
        if (refresh || client.sent.get(k) !== head) {
          client.sent.set(k, head);
          entry.id = id; entry.u = st.u; entry.n = st.n; entry.c = st.c;
        }
        list.push(entry);
      }
      conn.send({ t: 'w', s: list });
    }
  }
}
