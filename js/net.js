// Multiplayer over WebRTC (PeerJS). No game server: players connect to each other directly,
// using the free PeerJS cloud only to find each other.
//
// Each room has a host. The first player to open a room claims the room's peer id and becomes
// the host; everyone else connects to the host, and the host relays everyone's state to everyone.
// If the host leaves, the remaining players race to claim the id again and one takes over.

const PREFIX = 'godillavr-v1-';
const SEND_HZ = 20;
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
    this._lastHostMsg = 0;
    this.id = null;
    this._generation = 0;     // bumps on every (re)connect so stale callbacks are ignored
    this._timer = null;
    // Stays the same across reconnects (peer ids change), so others don't see a duplicate.
    this.uid = Math.random().toString(36).slice(2, 12);
  }

  get connected() {
    return this.isHost ? !!this.peer?.open : !!this.hostConn?.open;
  }

  join(room) {
    this.leave();
    this.full = false;
    this.room = room.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main';
    this._tryHost();
    this._timer = setInterval(() => this._send(), 1000 / SEND_HZ);
  }

  leave() {
    this._generation++;
    clearInterval(this._timer);
    this._timer = null;
    for (const c of this.clients.values()) c.close();
    this.clients.clear();
    this.hostConn?.close();
    this.hostConn = null;
    this.peer?.destroy();
    this.peer = null;
    this.isHost = false;
  }

  _status(text) { this.onStatus?.(text, this.connected); }

  _retry(delay) {
    const gen = ++this._generation;
    this.hostConn?.close();
    this.hostConn = null;
    this.peer?.destroy();
    this.peer = null;
    this.isHost = false;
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
        if (this.clients.size >= MAX_PLAYERS - 1) {
          // Room is full: tell them why, then hang up (after the message has had time to go out).
          conn.send({ t: 'full', max: MAX_PLAYERS });
          setTimeout(() => conn.close(), 500);
          return;
        }
        this.clients.set(conn.peer, conn);
        this.lastHeard.set(conn.peer, performance.now());
        this._status(`Hosting room "${this.room}"`);
      });
      conn.on('data', (msg) => {
        if (!this.clients.has(conn.peer)) return; // turned away (room full)
        if (msg && msg.t === 'bye') { this._dropClient(conn.peer); return; }
        if (!msg || typeof msg !== 'object' || msg.t !== 's') return;
        this.lastHeard.set(conn.peer, performance.now());
        msg.id = conn.peer; // never trust a client-supplied id
        this.onState?.(conn.peer, msg);
        for (const [cid, c] of this.clients) if (cid !== conn.peer && c.open) c.send(msg);
      });
      const gone = () => this._dropClient(conn.peer);
      conn.on('close', gone);
      conn.on('error', gone);
    });
    peer.on('error', (err) => {
      if (gen !== this._generation) return;
      if (err.type === 'unavailable-id') {
        // Someone is already hosting this room: join them.
        peer.destroy();
        this._joinAsClient();
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        this._status('Can\'t reach the matchmaking server, retrying…');
        this._retry(3000);
      } else {
        this._status(`Network error (${err.type}), retrying…`);
        this._retry(2000);
      }
    });
    peer.on('disconnected', () => { if (gen === this._generation && !peer.destroyed) peer.reconnect(); });
  }

  _joinAsClient() {
    const gen = ++this._generation;
    const peer = new window.Peer(undefined, peerOptions());
    this.peer = peer;
    this.onPeer?.(peer);
    peer.on('open', (id) => {
      if (gen !== this._generation) return;
      this.id = id;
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
        if (msg.t === 's' && typeof msg.id === 'string') this.onState?.(msg.id, msg);
        else if (msg.t === 'bye') { this._status('Host left, reconnecting…'); this._retry(100 + Math.random() * 900); }
        else if (msg.t === 'leave' && typeof msg.id === 'string') this.onLeave?.(msg.id);
      });
      conn.on('close', () => {
        if (gen !== this._generation) return;
        // Host left: everyone races to become the new host.
        this._status('Host left, reconnecting…');
        this._retry(300 + Math.random() * 1200);
      });
    });
    peer.on('error', (err) => {
      if (gen !== this._generation) return;
      // peer-unavailable: the host vanished between our id check and connecting.
      this._status(err.type === 'peer-unavailable' ? 'Host left, reconnecting…' : `Network error (${err.type}), retrying…`);
      this._retry(500 + Math.random() * 1500);
    });
  }

  // The host turned us away: stop trying until the player picks a room again.
  _roomFull(max) {
    this._generation++;
    this.full = true;
    this.hostConn?.close();
    this.hostConn = null;
    this.peer?.destroy();
    this.peer = null;
    this._status(`Room "${this.room}" is full (${max || MAX_PLAYERS}/${max || MAX_PLAYERS}). Try another room code.`);
  }

  // Tell the others we're leaving (called when the page closes), so we vanish right away.
  goodbye() {
    try {
      if (this.isHost) { for (const c of this.clients.values()) if (c.open) c.send({ t: 'bye' }); }
      else if (this.hostConn?.open) this.hostConn.send({ t: 'bye' });
    } catch {}
  }

  // Host only: forget a client and tell everyone else they left.
  _dropClient(id) {
    const conn = this.clients.get(id);
    this.lastHeard.delete(id);
    if (!this.clients.delete(id)) return;
    conn.close();
    this.onLeave?.(id);
    for (const c of this.clients.values()) if (c.open) c.send({ t: 'leave', id });
  }

  _send() {
    if (this.full) return;
    const now = performance.now();
    // Dead-connection checks. The host sends 20 times a second, so silence means it's gone;
    // a connection attempt that hasn't worked after a few seconds is retried.
    if (!this.isHost && now - this._lastHostMsg > (this.connected ? 4000 : 8000)) {
      this._status(this.connected ? 'Lost the host, reconnecting…' : 'Still connecting, retrying…');
      this._retry(300 + Math.random() * 1200);
      return;
    }
    if (!this.connected) return;
    if (this.isHost) {
      for (const [id, conn] of this.clients) {
        if (now - (this.lastHeard.get(id) ?? now) > 6000) this._dropClient(id);
      }
    }
    const s = this.getState();
    const msg = { t: 's', id: this.id, u: this.uid, n: s.name, c: s.color, d: s.d };
    if (this.isHost) { for (const c of this.clients.values()) if (c.open) c.send(msg); }
    else this.hostConn.send(msg);
  }

  get playerCount() {
    return this.isHost ? this.clients.size + 1 : null;
  }
}
