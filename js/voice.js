// Proximity voice chat. Every pair of players in a room gets a direct WebRTC audio call
// (through PeerJS, like the game data). Each voice plays from that player's head with 3D audio,
// so nearby players are louder and you can hear which side they're on.
//
// You always send an audio track: your mic when it's on and unmuted, silence otherwise. That way
// players without a mic still hear everyone, and muting/unmuting never needs to reconnect.
//
// Browsers only allow sound after a click. A player who hasn't clicked yet can't answer calls,
// and PeerJS doesn't tell the caller, so unanswered calls are hung up and placed again.
const ANSWER_TIMEOUT = 5000;

// Dying never makes anyone go quiet. You come back far from your friends, where distance would all
// but mute you; so while someone is dead and for a while after, they and everyone else hear each
// other at least this loud, wherever they are.
const DEAD = { loud: 0.55, after: 12, near: 1.2, fade: 1.3 }; // after: seconds; near, fade: how distance works

const MIC_CONSTRAINTS = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };

export class Voice {
  // getAudio(): the shared AudioContext (created on first user gesture)
  // getPlayers(): Map of remote players (each has .peerId, .state.headPos, .avatar)
  constructor({ getAudio, getPlayers }) {
    this.getAudio = getAudio;
    this.getPlayers = getPlayers;
    this.peer = null;
    this.calls = new Map(); // peerId -> { call, el, source, panner, analyser, data }
    this.micStream = null;
    this.micTrack = null;
    this.muted = false;
    this.silentTrack = null;
    this.error = null;
    this.enabled = true; // voice chat on/off (off: you neither hear nor are heard)
    this.master = null;
    this._diedAt = -Infinity; // when you were last dead
  }

  get micState() {
    if (this.error) return this.error;
    if (!this.micTrack) return 'off';
    return this.muted ? 'muted' : 'on';
  }

  // The track we currently send: mic when live, otherwise silence.
  _outTrack() {
    if (this.micTrack && !this.muted && this.enabled) return this.micTrack;
    if (!this.silentTrack) {
      const ac = this.getAudio();
      if (!ac) return null;
      const dest = ac.createMediaStreamDestination();
      this.silentTrack = dest.stream.getAudioTracks()[0];
    }
    return this.silentTrack;
  }

  _outStream() {
    const t = this._outTrack();
    return t ? new MediaStream([t]) : null;
  }

  // Swap the outgoing track on every open call (no reconnect needed).
  _refreshTracks() {
    const t = this._outTrack();
    if (!t) return;
    for (const { call } of this.calls.values()) {
      for (const s of call.peerConnection?.getSenders() ?? []) {
        if (!s.track || s.track.kind === 'audio') s.replaceTrack(t).catch(() => {});
      }
    }
  }

  // Turn the mic on (asks for permission). Must be called from a click.
  enableMic() {
    if (this.micTrack) return Promise.resolve();
    return (this._enabling ??= this._startMic().finally(() => { this._enabling = null; }));
  }

  async _startMic() {
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      const track = this.micTrack = this.micStream.getAudioTracks()[0];
      // Unplugged, or permission taken away: go back to "mic off" instead of pretending it's on.
      track.onended = () => { if (this.micTrack === track) { this.micTrack = null; this._refreshTracks(); this.onMicChange?.(); } };
      this.error = null;
      this.muted = false;
      this._refreshTracks();
    } catch (e) {
      this.error = e?.name === 'NotAllowedError' ? 'blocked' : 'unavailable';
    }
  }

  setMuted(m) {
    this.muted = m;
    this._refreshTracks();
  }

  toggleMute() { if (this.micTrack) this.setMuted(!this.muted); }

  // Voice chat on/off. Turning it on also tries to start the mic (works without a prompt if
  // the mic was already allowed; otherwise use the Mic button on the page).
  async setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 1 : 0;
    this._refreshTracks();
    if (on && !this.micTrack) await this.enableMic();
  }

  // Called whenever the network layer creates a new PeerJS peer.
  attachPeer(peer) {
    this.closeAll();
    this.peer = peer;
    peer.on('call', (call) => {
      if (this.peer !== peer) { call.close(); return; }
      const stream = this._outStream();
      if (!stream) { call.close(); return; } // audio not started yet; they'll call again
      this._setupCall(call);
      call.answer(stream);
    });
  }

  _setupCall(call) {
    const prev = this.calls.get(call.peer);
    if (prev && prev.call !== call) this._close(call.peer);
    const entry = { call, el: null, source: null, panner: null, analyser: null, data: null, since: performance.now() };
    this.calls.set(call.peer, entry);
    call.on('stream', (stream) => this._play(entry, stream));
    const end = () => { if (this.calls.get(call.peer) === entry) this._close(call.peer); };
    call.on('close', end);
    call.on('error', end);
  }

  _play(entry, stream) {
    const ac = this.getAudio();
    if (!ac || entry.source) return;
    // Chrome only starts pulling WebRTC audio into Web Audio if a media element plays it too.
    const el = new Audio();
    el.muted = true;
    el.srcObject = stream;
    el.play().catch(() => {});
    entry.el = el;
    entry.source = ac.createMediaStreamSource(stream);
    entry.panner = new PannerNode(ac, {
      panningModel: 'HRTF', distanceModel: 'inverse', refDistance: DEAD.near, maxDistance: 60, rolloffFactor: DEAD.fade,
    });
    entry.analyser = ac.createAnalyser();
    entry.analyser.fftSize = 256;
    entry.data = new Uint8Array(entry.analyser.fftSize);
    entry.source.connect(entry.analyser);
    if (!this.master) {
      this.master = ac.createGain();
      this.master.gain.value = this.enabled ? 1 : 0;
      this.master.connect(ac.destination);
    }
    entry.source.connect(entry.panner).connect(this.master);
    entry.direct = ac.createGain(); entry.direct.gain.value = 0; // makes up for the distance, see DEAD
    entry.source.connect(entry.direct).connect(this.master);
  }

  _close(peerId) {
    const e = this.calls.get(peerId);
    if (!e) return;
    this.calls.delete(peerId);
    try { e.call.close(); } catch {}
    e.source?.disconnect();
    e.panner?.disconnect();
    e.direct?.disconnect();
    if (e.el) { e.el.srcObject = null; }
  }

  closeAll() { for (const id of [...this.calls.keys()]) this._close(id); }

  // Once a second: call players we aren't connected to yet, hang up on players who left.
  sync() {
    const peer = this.peer;
    if (!peer || !peer.open || !this.getAudio()) return;
    const wanted = new Set();
    for (const p of this.getPlayers().values()) if (p.peerId) wanted.add(p.peerId);
    for (const id of [...this.calls.keys()]) {
      const e = this.calls.get(id);
      const unanswered = !e.source && performance.now() - e.since > ANSWER_TIMEOUT;
      if (!wanted.has(id) || unanswered) this._close(id);
    }
    for (const id of wanted) {
      // Only one side of each pair places the call.
      if (this.calls.has(id) || !(peer.id < id)) continue;
      const stream = this._outStream();
      if (!stream) return;
      const call = peer.call(id, stream);
      if (call) this._setupCall(call);
    }
  }

  // Every frame: move each voice to its player's head, move the listener to ours,
  // and light up the name tags of whoever is talking. dead: are you in pieces?
  update(headPos, headQuat, dead = false) {
    const now = performance.now() / 1000;
    if (dead) this._diedAt = now;
    const ac = this.getAudio();
    if (!ac) return;
    const L = ac.listener, t = ac.currentTime;
    const fx = -2 * (headQuat.x * headQuat.z + headQuat.w * headQuat.y);
    const fy = -2 * (headQuat.y * headQuat.z - headQuat.w * headQuat.x);
    const fz = -(1 - 2 * (headQuat.x * headQuat.x + headQuat.y * headQuat.y));
    const ux = 2 * (headQuat.x * headQuat.y - headQuat.w * headQuat.z);
    const uy = 1 - 2 * (headQuat.x * headQuat.x + headQuat.z * headQuat.z);
    const uz = 2 * (headQuat.y * headQuat.z + headQuat.w * headQuat.x);
    if (L.positionX) {
      L.positionX.setValueAtTime(headPos.x, t); L.positionY.setValueAtTime(headPos.y, t); L.positionZ.setValueAtTime(headPos.z, t);
      L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t);
      L.upX.setValueAtTime(ux, t); L.upY.setValueAtTime(uy, t); L.upZ.setValueAtTime(uz, t);
    } else {
      L.setPosition(headPos.x, headPos.y, headPos.z);
      L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
    for (const p of this.getPlayers().values()) {
      const e = p.peerId && this.calls.get(p.peerId);
      let speaking = false;
      if (p.state.orbFlags & 8192) p.diedAt = now; // (see gore.js)
      if (e && e.panner) {
        const h = p.state.headPos;
        if (e.panner.positionX) {
          e.panner.positionX.setValueAtTime(h.x, t); e.panner.positionY.setValueAtTime(h.y, t); e.panner.positionZ.setValueAtTime(h.z, t);
        } else e.panner.setPosition(h.x, h.y, h.z);
        const close = now - Math.max(this._diedAt, p.diedAt ?? -Infinity) < DEAD.after;
        const heard = DEAD.near / (DEAD.near + DEAD.fade * Math.max(0, h.distanceTo(headPos) - DEAD.near));
        const direct = close ? Math.max(0, DEAD.loud - heard) : 0;
        if (Math.abs(direct - (e.goal ?? 0)) > 0.01 || (!direct && e.goal)) { e.goal = direct; e.direct.gain.setTargetAtTime(direct, t, close ? 0.05 : 1); }
        e.analyser.getByteTimeDomainData(e.data);
        let peak = 0;
        for (let i = 0; i < e.data.length; i++) peak = Math.max(peak, Math.abs(e.data[i] - 128));
        e.level = Math.max(peak / 128, (e.level || 0) * 0.9);
        speaking = this.enabled && e.level > 0.06;
      }
      p.avatar.setSpeaking(speaking);
    }
  }
}
