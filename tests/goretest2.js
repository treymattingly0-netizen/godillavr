// More gore: organs fly out, blood on the fur, squeezing things to bits, pulling guts out, knocking bodies about, puddles.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [], p = await b.newPage({ viewport: { width: 420, height: 280 } });
  p.on('pageerror', (e) => errs.push(e.stack.slice(0, 300)));
  p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=gore2');
  await p.waitForFunction(() => window.__game && __game.gore.warm === 0, null, { timeout: 90000 });
  await p.addStyleTag({ content: '#panel,#vr{display:none}' });
  await p.evaluate(() => {
    const g = window.__game, up = g.desktop.update.bind(g.desktop);
    window.H = [null, null];
    g.desktop.update = (dt) => { const r = up(dt); H.forEach((h, i) => { if (!h) return; r.hands[i].set(h.at[0] - g.rig.position.x, h.at[1] - g.rig.position.y, h.at[2] - g.rig.position.z); r.handCurls[i][1] = h.grip || 0; r.handCurls[i][0] = h.trigger || 0; }); return r; };
    window.my = (i) => g.hold.held.get(g.remotes.locals[0])?.[i]?.thing ?? null;
    window.V = (x, y, z) => g.player.headPos.clone().set(x, y, z);
    window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    window.frames = (n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); });
    window.till = async (f, ms = 8000) => { const by = performance.now() + ms; while (performance.now() < by) { if (f()) return true; await frames(1); } return false; };
    window.clear = () => { g.gore.torn.clear(); for (const K of g.gore.kinds) for (const o of K.lumps) o.alive = o.held = false; };
    window.count = (k) => g.gore.kinds[k].lumps.filter((o) => o.alive).length;
    g.rig.position.set(12, 0, 20); g.player.resetHands();
    let n = 0; window.fl = 3; // a dummy across from us
    window.send = () => g.remotes.receive('dummy', { u: 'dummy', n: 'Dummy', c: '#2f6fd6', q: n++, d: [12, 0.62, 18.6, 0, 1, 0, 0, 12, 0.28, 18.6, 12.3, 0.1, 18.95, 11.7, 0.1, 18.95, fl, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0] });
    send(); setInterval(send, 200);
  });
  await p.waitForTimeout(900);

  const burst = await p.evaluate(async () => {
    const g = __game; clear(); g.gore.burst(g.player.headPos.clone().add(V(0, 0, -1.4)), true, V(0, 0, -1), g.avatar.fur.color); await frames(1);
    const small = g.gore.kinds.map((_, k) => count(k)); clear(); return small;
  });
  check('a heavy hit throws meat and bones', burst.length === 18 && burst[1] > 2 && burst[4] > 1, burst.join());

  const fur = await p.evaluate(async () => {
    const g = __game, w = [...g.remotes.players.values()][0], a = w.avatar; g.gore.seen.get(w).gory = 0; await frames(3);
    const clean = a._gory ?? 0; g.gore.burst(w.state.torsoPos.clone().add(V(0.2, 0, 0.3)), true, V(0, 0, -1), a.fur.color); await frames(3);
    const drenched = a._gory, shown = a.wounds.shells.every((s) => s.visible), whole = a._hurt; g.gore.seen.get(w).gory = 0.05; await frames(3);
    const less = a._gory; g.gore.seen.get(w).gory = 0; await frames(3); return [clean, drenched, shown, less, a._gory, a.wounds.shells.some((s) => s.visible), whole];
  });
  check('blood lands on the fur of who is near, and wears off', fur[0] < 0.2 && fur[1] > 0.4 && fur[2] && fur[3] < 0.2 && fur[4] === 0 && !fur[5], JSON.stringify(fur));

  const eye = await p.evaluate(async () => {
    const g = __game, out = []; clear(); g.player.gore.wounds = 0;
    const spot = V(g.rig.position.x + 0.25, 1, g.rig.position.z - 0.4);
    for (const k of [9, 12, 10]) { // an eye, a liver, a jaw
      H[1] = { at: spot.toArray(), grip: 0, trigger: 0 }; await sleep(250);
      g.gore.oneLump(k, spot, g.avatar.fur.color); await frames(1); H[1].grip = 1; await till(() => my(1), 8000);
      const kind = my(1)?.kind; let n = 0;
      for (; n < 7 && my(1); n++) { H[1].trigger = 1; await frames(8); if (!my(1)) { n++; break; } H[1].trigger = 0; await frames(8); }
      out.push([kind, n, !!my(1)]); H[1].grip = H[1].trigger = 0; await frames(3); clear();
    }
    return out;
  });
  check('an eye pops at once, a liver after some squeezing, a jaw never', eye[0].join() === 'lump9,1,false' && eye[1][0] === 'lump12' && eye[1][1] > 1 && !eye[1][2] && eye[2].join() === 'lump10,7,true', JSON.stringify(eye));

  await p.evaluate(async () => { clear(); fl = 3 | 1 << 8 | 3 << 11 | 8192; send(); });
  const body = await p.evaluate(async () => {
    const g = __game; await till(() => g.gore.torn.bodies.some((x) => !x.part));
    const x = g.gore.torn.bodies.find((q) => !q.part); return [!!x, x?.furs.fur.drench.value ?? 0];
  });
  check('a dead body has blood all over it', body[0] && body[1] >= 0.5, JSON.stringify(body));

  const gut = await p.evaluate(async () => {
    const g = __game; clear(); H = [null, null]; await frames(2);
    const w = [...g.remotes.players.values()][0]; w.avatar.root.visible = true;
    const x = g.gore.torn.rip(w.avatar, V(0, 0, -1), false); if (!x) return ['no body'];
    await frames(45); // settle
    // The loops that hang freest: a player doesn't reach for one that's pressed against the belly either.
    const clear_ = (v) => Math.min(...x.pieces.map((b) => v.distanceTo(b.obj.position) - b.def.ra)), n = x.ropes.length;
    const free = x.ropes.filter((q) => q.from && q.to).flatMap((q) => q.p.slice(2, -2).map((v, k) => ({ q, k: k + 2, d: clear_(v) }))).sort((a, b) => b.d - a.d);
    if (!free.length) return ['no rope'];
    const r = free[0].q, loops = free.filter((o) => o.q === r);
    const m = r.p[r.n >> 1], spot = m.clone(); g.rig.position.set(spot.x, 0, spot.z + 0.5); g.player.resetHands();
    // Clear away everything but that, then take it like a player does.
    for (const K of g.gore.kinds) for (const o of K.lumps) o.alive = false;
    let t = null;
    for (let k = 0; k < 14 && t?.kind !== 'gut'; k++) { // (arms and organs may lie closer)
      const at = r.p[loops[(k * 2) % loops.length].k]; H[1] = { at: at.toArray(), grip: 0 }; await frames(3); H[1].at = [at.x + 0.09, at.y, at.z + 0.03]; await frames(2); H[1].grip = 1; await frames(3); t = my(1);
    }
    if (t?.kind !== 'gut') return ['held ' + t?.kind];
    const q = t.rope, from = [...H[1].at], was = [q.from, q.to]; let snapped = false, last = performance.now();
    for (let i = 0; i < 260 && !snapped; i++) { const now = performance.now(), d = 3.5 * Math.min(0.1, (now - last) / 1000); last = now; if (H[1].at[0] < from[0] + 4) { H[1].at[0] += d; g.rig.position.x += d; H[1].at[1] += d * 0.25 * (H[1].at[1] < 1.3); } await frames(1); snapped = q.from !== was[0] || q.to !== was[1]; }
    const with_ = t.at.distanceTo(V(...H[1].at)), ok = q.p.every((v) => Number.isFinite(v.x + v.y + v.z)), held = my(1) === t, y = t.at.y;
    H[1].grip = 0; await frames(2); const fell = await till(() => t.at.y < Math.max(0.1, y - 0.4), 5000);
    return ['ok', n, snapped, with_ < 0.3, ok && held, fell && !my(1), +(H[1].at[0] - from[0]).toFixed(2), +with_.toFixed(2)];
  });
  check('guts can be pulled out of a body until they snap', gut[0] === 'ok' && gut[2] && gut[3] && gut[4] && gut[5], JSON.stringify(gut));

  const shove = await p.evaluate(async () => {
    const g = __game; clear(); H = [null, null]; g.rig.position.set(12, 0, 21); g.player.resetHands(); await frames(2);
    const { piece } = g.gore.torn.single('head', g.avatar, V(12, 0.3, 20.3)); await frames(20);
    for (let i = 0, was = V(0, 0, 0); i < 150; i += 5) { was.copy(piece.a); await frames(5); if (was.distanceTo(piece.a) < 0.004) break; } // (until it lies still, also on a slow computer)
    const x0 = piece.a.x, h = { at: piece.a.clone().add(V(-0.35, 0, 0)), v: V(3, 0, 0), r: 0.045 };
    for (let i = 0; i < 12; i++) { h.at.x += 0.05; g.gore.torn.shove([h], 1 / 60); await frames(1); }
    await frames(15); return [+(piece.a.x - x0).toFixed(2), Number.isFinite(piece.a.y)];
  });
  check('a swinging hand knocks a loose head away', shove[0] > 0.15 && shove[0] < 6 && shove[1], JSON.stringify(shove));

  const thrown = await p.evaluate(async () => {
    const g = __game, out = []; let last = 0, n = 0; const real = g.gore.torn.shove.bind(g.gore.torn); g.gore.torn.shove = (l, dt) => { n += l.length; real(l, dt); };
    for (const lump of [false, true]) {
      clear(); g.rig.position.set(12, 0, 21); g.player.resetHands(); const spot = V(11.6, 1.3, 20.4); H[1] = { at: spot.toArray(), grip: 0 }; await sleep(300);
      if (lump) g.gore.oneLump(15, spot, g.avatar.fur.color); else g.gore.torn.single('headWhole', g.avatar, spot);
      await frames(1); H[1].grip = 1; await till(() => my(1), 8000); const t = my(1); if (!t) return ['not held']; await sleep(300);
      const move = () => { const now = performance.now(), d = 4 * Math.min(0.1, (now - last) / 1000); last = now; H[1].at[0] += d; };
      last = performance.now(); for (let i = 0; i < 5; i++) { await frames(1); move(); }
      H[1].grip = 0; await frames(1); move(); await frames(1); // and the hand swings on
      const v = () => (lump ? t.o.vel.x : (t.piece.a.x - t.piece.pa.x) * 144); let least = v(); for (let i = 0; i < 3; i++) { move(); await frames(1); least = Math.min(least, v()); }
      out.push(+least.toFixed(1));
    }
    return [...out, n > 0];
  });
  check('a hand that swings on does not slow down what it threw', thrown[0] > 3.6 && thrown[1] > 3.6 && thrown[2], JSON.stringify(thrown));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
