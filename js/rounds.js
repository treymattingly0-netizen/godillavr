import { CONFIG } from './config.js?v=261225.0004.2148';
import { MAPS } from './maps.js?v=261225.0004.2148';

// Rounds: in the lobby everyone votes for a map (10 seconds), then for a PvP game mode (10 seconds). Free play isn't one of
// those: it has its own screen in the back, where you can vote for it the whole time. Then the round is played (10 minutes), then it's back to the lobby. This file is only the rules; what it looks like is in js/lobby.js.
//
// The room's host decides everything and tells the others twice a second (message 'r'). Everyone else sends the host
// their votes, and how often they died and by whom (message 'v'); those messages say everything every time, so it doesn't
// matter if one gets lost. Everybody knows the whole state, so when the host leaves, the next one carries on from there.

export const MODES = [
  { id: 'ffa', name: 'FREE FOR ALL', about: 'The most knockouts in 10 minutes wins', time: CONFIG.rounds.play, powers: true, spread: true },
  { id: 'last', name: 'LAST GORILLA STANDING', about: '3 lives each. The last one left wins', time: CONFIG.rounds.play, powers: true, spread: true, lives: 3 },
  { id: 'free', name: 'FREE PLAY', about: 'No score, just play', time: CONFIG.rounds.play },
];
export const FREE = { ...MODES[2], about: 'Hang out with the computer. No score' }; // (on its screen)
export const PVP = MODES.filter((m) => m.id !== 'free');
export const VOTES = { map: MAPS, mode: PVP }; // what there is to choose from in each stage
const STAGES = Object.keys(VOTES);
export const modeOf = (id) => MODES.find((m) => m.id === id) ?? MODES[0];
export const mapOf = (id) => MAPS.find((m) => m.id === id) ?? MAPS[0];
export const clockText = (s) => `${Math.floor(Math.max(0, Math.ceil(s)) / 60)}:${String(Math.max(0, Math.ceil(s)) % 60).padStart(2, '0')}`;

const C = CONFIG.rounds, READY = 1, OUT = 2, WATCH = 4;
const whole = (v, most) => Number.isInteger(v) && v >= 0 && v <= most;
const line = (v, most) => typeof v === 'string' && v.length <= most;

export class Rounds {
  // net: { isHost, connected, uid, hostConn, sendRound(msg), sendVote(msg) }; players: Map of uid -> { avatar, peerId }; myName()
  // on: { phase(what, joined), stage(), out() }: what = 'lobby' or 'play'; joined: it was like that already when we came in;
  // stage: one vote is over, the next one begins
  constructor(net, players, myName, on) {
    Object.assign(this, { net, players, myName, on });
    this.awake = false; // is this player really here (in VR, or using the keyboard or mouse)? The votes wait for the first who is.
    this.reset();
  }

  // Off to another room, or just started.
  reset() {
    this.n = 0; this.phase = 'lobby'; this.stage = 'map'; this.mode = 'free'; this.map = MAPS[0].id; this.left = C.pick; this.last = null;
    this.who = new Map(); // uid -> { name, kills, deaths, ready (wants this round to end), out, watch, free (wants free play), map, mode (their votes), up (awake), seen }
    this._fresh();
    this._at = performance.now(); this._alone = this._at; this._sendT = 0; this._q = 0; this._heard = -1; this._from = null;
  }

  get rules() { return modeOf(this.mode); }
  get me() { return this.who.get(this.net.uid); }
  // Do we decide? Only the host, or someone who can't reach anyone at all.
  get boss() { return this.net.isHost || (!this.net.connected && performance.now() - this._alone > C.alone * 1000); }
  // Where you belong: in the lobby between rounds, and once you're out of lives (or came too late to join in).
  get playing() { return this.phase === 'play' && !this.out; }
  // Your power is fixed while a round goes on (also until we've heard if there's one).
  get locked() { return this.phase === 'play' || (!this.boss && this._heard < 0); }
  get out() { const e = this.me, L = this.rules.lives; return !!e?.out || !!(L && this.mine.deaths >= L); }

  // ---------- What you do ----------
  vote(what, id) { if (this.phase !== 'lobby' || this.stage !== what) return false; this.mine[what] = id; if (what === 'mode') this.mine.free = false; this._sendT = 0; return true; }
  voteFree() { if (this.phase !== 'lobby') return false; this.mine.free = true; this.mine.mode = ''; this._sendT = 0; return true; }
  toggleReady() { if (this.phase !== 'play') return; this.mine.ready = !this.mine.ready; this._sendT = 0; }
  // killer: whose attack it was: a player from `players`, or anything else for nobody
  died(killer) {
    if (!this.playing) return;
    let uid = '';
    for (const [k, p] of this.players) if (p === killer) uid = k;
    this.mine.deaths++; this.mine.by.push(uid); this._sendT = 0;
    if (this.rules.lives && this.mine.deaths === this.rules.lives) this.on.out();
  }

  update() {
    const now = performance.now(), dt = (now - this._at) / 1000;
    this._at = now;
    if (this.net.connected) this._alone = now;
    this.left = Math.max(0, this.left - dt);
    const boss = this.boss;
    if (boss) { this._people(now); this._own(); this._decide(); }
    if ((this._sendT -= dt) > 0) return;
    this._sendT = 0.5;
    if (boss) this.net.sendRound(this._pack());
    else this.net.sendVote({ t: 'v', n: this.n, f: this.mine.free, m: this.mine.map, g: this.mine.mode, r: this.mine.ready, a: this.awake, d: this.mine.deaths, b: this.mine.by.slice(-5) });
  }

  // ---------- The host ----------
  _people(now) {
    const here = [[this.net.uid, this.myName()], ...[...this.players].map(([k, p]) => [k, p.avatar._name])];
    for (const [uid, name] of here) {
      let e = this.who.get(uid);
      if (!e) {
        const late = this.phase === 'play' && !!this.rules.lives && this.rules.time - this.left > C.late;
        this.who.set(uid, e = { kills: 0, deaths: 0, ready: false, out: late, watch: late, free: false, map: '', mode: '' });
      }
      e.name = String(name || 'Gorilla').slice(0, 16); e.seen = now;
    }
    // (someone who's gone for a moment keeps their score)
    for (const [uid, e] of this.who) if (now - (e.seen ??= now) > C.keep * 1000) this.who.delete(uid);
  }

  _own() { const m = this.mine; this._count(this.net.uid, m, m.ready, this.awake, m.deaths, m.by); }

  _count(uid, votes, ready, up, deaths, by) {
    const e = this.who.get(uid);
    if (!e) return;
    if (this.phase === 'lobby') e[this.stage] = VOTES[this.stage].some((x) => x.id === votes[this.stage]) ? votes[this.stage] : '';
    if (this.phase === 'lobby') { e.free = !!votes.free; if (e.free) e.mode = ''; }
    e.ready = ready; e.up = up;
    const news = deaths - e.deaths;
    if (this.phase !== 'play' || news <= 0 || e.out) return;
    e.deaths = deaths;
    for (const k of by.slice(-Math.min(news, 5))) if (k !== uid && this.who.has(k)) this.who.get(k).kills++;
    if (this.rules.lives && e.deaths >= this.rules.lives) e.out = true;
    this._sendT = 0;
  }

  // Someone's votes and deaths (the network layer has checked the numbers).
  receiveVote(peerId, m) {
    if (!this.boss || m.n !== this.n) return; // (about another round)
    let uid = null;
    for (const [k, p] of this.players) if (p.peerId === peerId) uid = k;
    const e = this.who.get(uid);
    if (!e) return;
    // Nobody dies faster than they can come back.
    const most = (this.rules.time - this.left) / (CONFIG.gore.dead * 0.6) + 2;
    this._count(uid, { free: m.f, map: m.m, mode: m.g }, m.r, m.a, Math.max(e.deaths, Math.min(m.d, Math.floor(most))), m.b);
  }

  _decide() {
    const all = [...this.who.values()], ready = all.filter((e) => e.ready).length;
    if (this.phase === 'lobby') {
      if (!all.some((e) => e.up)) this.left = Math.max(this.left, C.pick); // (nobody has their headset on yet)
      if (this.left > 0) return;
      if (this.stage === 'mode') return this._start();
      this.map = this._winner('map', MAPS, MAPS[0].id);
      this.stage = 'mode'; this.left = C.pick; this._sendT = 0;
      this.on.stage();
      return;
    }
    // (someone who dropped out may be back in a moment: until then nobody has won because of that)
    const L = this.rules.lives, fighters = all.filter((e) => !e.watch), alive = fighters.filter((e) => !e.out), standing = alive.some((e) => this._gone(e)) ? 2 : alive.length;
    if (this.left <= 0 || ready * 2 > all.length || (L && standing <= (fighters.length > 1 ? 1 : 0))) this._end();
  }

  // The most votes win; a tie is drawn by lot.
  _winner(what, list, otherwise) {
    const n = this.votes(what, list), most = Math.max(...n);
    if (!most) return otherwise;
    const best = list.filter((_, i) => n[i] === most);
    return best[Math.floor(Math.random() * best.length)].id;
  }

  _start() {
    // More for free play than for PvP? (A tie is drawn by lot; without votes it's PvP, or free play if you're alone.)
    const free = this.fans().length, pvp = this.votes('mode', PVP).reduce((a, b) => a + b, 0);
    this.mode = (free === pvp ? (free ? Math.random() < 0.5 : this.who.size < 2) : free > pvp) ? 'free' : this._winner('mode', PVP, 'ffa');
    this.left = this.rules.time;
    for (const e of this.who.values()) Object.assign(e, { kills: 0, deaths: 0, out: false, watch: false });
    this._turn('play');
  }

  _gone(e) { return performance.now() - e.seen > 2000; }

  _end() {
    for (const [uid, e] of this.who) if (this._gone(e)) this.who.delete(uid); // who left can't win
    const list = this.standings().map((e) => [e.name, e.kills, e.deaths, e.out ? 1 : 0]);
    this.last = { g: this.mode, w: this.winners().map((e) => e.name), s: list };
    this.left = C.pick;
    this._turn('lobby');
  }

  _turn(phase) {
    this.phase = phase; this.stage = 'map'; this.n++;
    for (const e of this.who.values()) Object.assign(e, { ready: false, free: false, map: '', mode: '', out: false });
    this._fresh();
    this._sendT = 0;
    this.on.phase(phase);
  }

  _fresh() { this.mine = { free: false, map: '', mode: '', ready: false, deaths: 0, by: [] }; }

  // ---------- For the screens ----------
  votes(what, list) { return list.map((x) => [...this.who].filter(([uid, e]) => (uid === this.net.uid ? this.mine : e)[what] === x.id).length); }
  // Who wants free play
  fans() { return [...this.who].filter(([uid, e]) => (uid === this.net.uid ? this.mine : e).free).map(([, e]) => e.name); }
  // Who wants this map or mode
  voters(what, id) { return [...this.who].filter(([uid, e]) => (uid === this.net.uid ? this.mine : e)[what] === id).map(([, e]) => e.name); }
  get readyCount() { return [...this.who].filter(([uid, e]) => (uid === this.net.uid ? this.mine : e).ready).length; }

  standings() {
    const L = this.rules.lives;
    return [...this.who.values()].filter((e) => !e.watch).sort((a, b) => (L ? a.deaths - b.deaths || b.kills - a.kills : b.kills - a.kills || a.deaths - b.deaths));
  }

  // Who's best, or everyone who is just as good; nobody if nobody did anything.
  winners() {
    const L = this.rules.lives, s = this.standings();
    if (!this.rules.spread || !s.length || (L ? s[0].out || s.length < 2 : !s[0].kills)) return [];
    return s.filter((e) => e.kills === s[0].kills && e.deaths === s[0].deaths);
  }

  // ---------- Sending it all ----------
  _pack() {
    return {
      t: 'r', q: ++this._q, n: this.n, p: this.phase === 'play' ? 1 : 0, v: STAGES.indexOf(this.stage), m: this.map, g: this.mode, l: Math.round(this.left * 10) / 10, w: this.last,
      s: [...this.who].map(([uid, e]) => [uid, e.name, e.kills, e.deaths, (e.ready ? READY : 0) | (e.out ? OUT : 0) | (e.watch ? WATCH : 0), e.free ? 1 : 0, e.map, e.mode]),
    };
  }

  // The host's word (checked by validRound).
  receive(m) {
    if (this.net.isHost) return;
    const joined = this._from !== this.net.hostConn;
    if (joined) { this._from = this.net.hostConn; this._heard = -1; } // (another host counts for itself)
    if (m.q <= this._heard) return; // came too late
    this._heard = m.q; this._q = Math.max(this._q, m.q);
    const phase = m.p === 1 ? 'play' : 'lobby', next = m.v > STAGES.indexOf(this.stage), news = m.n !== this.n || phase !== this.phase;
    const now = performance.now();
    this.stage = STAGES[m.v]; this.map = mapOf(m.m).id; this.mode = modeOf(m.g).id; this.left = m.l; this.last = m.w;
    this.who = new Map(m.s.map(([uid, name, kills, deaths, f, free, map, mode]) => [uid, { name, kills, deaths, ready: !!(f & READY), out: !!(f & OUT), watch: !!(f & WATCH), free: !!free, map, mode, seen: now }]));
    if (news) {
      this.n = m.n; this.phase = phase; this._fresh();
      this.mine.deaths = this.me?.deaths ?? 0; // (came back into a round we were in already)
      this._sendT = 0;
      this.on.phase(phase, joined);
    } else if (next) this.on.stage();
  }
}

export function validVote(m) {
  return whole(m.n, 1e6) && typeof m.f === 'boolean' && line(m.m, 16) && line(m.g, 16) && typeof m.r === 'boolean' && typeof m.a === 'boolean' && whole(m.d, 999) && Array.isArray(m.b) && m.b.length <= 5 && m.b.every((x) => line(x, 60));
}
export function validRound(m) {
  const w = m.w;
  return whole(m.q, 1e9) && whole(m.n, 1e6) && whole(m.p, 1) && whole(m.v, 1) && line(m.m, 16) && line(m.g, 16) && Number.isFinite(m.l) && m.l >= 0 && m.l < 4000
    && Array.isArray(m.s) && m.s.length <= 40 && m.s.every((e) => Array.isArray(e) && line(e[0], 60) && line(e[1], 16) && whole(e[2], 9999) && whole(e[3], 9999) && whole(e[4], 7) && whole(e[5], 1) && line(e[6], 16) && line(e[7], 16))
    && (w === null || (w && typeof w === 'object' && line(w.g, 16) && Array.isArray(w.w) && w.w.length <= 40 && w.w.every((x) => line(x, 16))
      && Array.isArray(w.s) && w.s.length <= 40 && w.s.every((e) => Array.isArray(e) && line(e[0], 16) && whole(e[1], 9999) && whole(e[2], 9999) && whole(e[3], 1))));
}
