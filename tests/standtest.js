// Midnight Toll and Four of a Kind: the stand, its rush, stopped time, the cards and 52 Pickup; that whoever's stand it is
// can see through it while it fights, and that everyone sees and feels the same. (cardtest.js runs the second half.)
const CARDS = process.argv[2] === 'cards';
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=stand' + (CARDS ? '2' : ''));
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 360, 240);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1 && window.__game.gore.warm === 0);
  for (const p of [A, B]) await p.evaluate(() => {
    const g = window.__game; g.gore.luck = 0; g.herd.chance = 0; g.computer.api.setPowers(true); g.computer.api.setFighter('king');
    window.other = () => [...g.remotes.players.values()][0]; window.hits = [];
    const h = g.gore.hit.bind(g.gore); g.gore.hit = (who, hit) => { window.hits.push({ me: !!who.me, torn: !!hit.torn, wounds: hit.wounds, arm: !!hit.arm, halted: !!who.state.halted }); h(who, hit); };
  });
  const place = async (p, x, z) => {
    await p.evaluate(([x, z]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.desktop.yaw = 0; g.desktop.pitch = 0; g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [x, z]);
    await until(p === A ? B : A, ([x, z]) => { const s = window.other().state.headPos; return Math.hypot(s.x - x, s.z - z) < 1; }, [x, z]);
  };
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);
  const fresh = async () => { await until(A, () => !window.__game.player.torn); await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); g.remotes.locals[0].suits?.clear(); g.player.velocity.set(0, 0, 0); }); await place(A, 20, 5); await place(B, 20, 6.8); await A.waitForTimeout(500); await A.evaluate(() => { window.hits.length = 0; }); };
  const rested = () => until(B, () => { const s = window.__game.stands; return !(s.tired > 0) && !s.rush && !s._spent && [...s.views.values()][0]?.breath > 3; });

  if (!CARDS) {
  // ---------- Midnight Toll ----------
  await B.evaluate(() => window.__game.computer.api.setFighter('toll'));
  check('choosing it brings out the stand, solid, for you and for others', await until(B, () => { const g = window.__game, v = g.stands.views.get(g.remotes.locals[0]); return v?.here === 1 && v.stand.which === 0 && v.stand.solid.visible; }) && await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v?.here === 1 && v.stand.which === 0 && v.stand.solid.visible; }));
  await fresh();
  await key(B, 'KeyX', true);
  const ghost = await until(B, () => { const g = window.__game, v = g.stands.views.get(g.remotes.locals[0]); return v.rushing && v.rush > 0.95 && !v.stand.solid.visible && v.stand.ghosts.every((m) => m.visible); });
  const solid = await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v.rushing && v.stand.solid.visible && !v.stand.ghosts.length; });
  check('while it fights, you see a ghost of it and others the real thing', ghost && solid, `${ghost} ${solid}`);
  // The same picture with and without it, around whoever is being hit, and with it as solid as others see it
  const through = () => B.evaluate(() => {
    const g = window.__game, r = g.renderer, v = g.stands.views.get(g.remotes.locals[0]).stand, f = g.stands.flurry.map((x) => x.mesh), gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const shoot = () => { r.render(g.rig.parent, g.camera); const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const see = (gh, so) => { v.ghosts.forEach((m) => { m.visible = gh; }); v.solid.visible = so; f.forEach((m, i) => { m.visible = gh && was[i]; }); return shoot(); };
    const was = f.map((m) => m.visible), none = see(false, false), ghost = see(true, false), real = see(false, true); see(true, false);
    const p = window.other().state.torsoPos.clone().project(g.camera), cx = (p.x + 1) / 2 * w, cy = (p.y + 1) / 2 * h;
    const diff = (a, near) => { let s = 0, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (near && Math.hypot(x - cx, y - cy) > h * 0.22) continue; const o = (y * w + x) * 4; s += Math.abs(a[o] - none[o]) + Math.abs(a[o + 1] - none[o + 1]) + Math.abs(a[o + 2] - none[o + 2]); n += 765; } return s / n; };
    return { target: diff(ghost, true), all: diff(ghost), solid: diff(real) };
  });
  const seen = await through();
  check('you can see whoever it hits, and the rest, right through it', seen.target < 0.08 && seen.all < 0.08 && seen.all < seen.solid * 0.5 && seen.solid > 0.02, JSON.stringify(seen));
  check('the rush wounds them bit by bit, and enough of it kills', await until(A, () => window.hits.some((h) => h.torn)) && await A.evaluate(() => window.hits[0].wounds === 1 && !window.hits[0].torn && window.hits.length >= 3), JSON.stringify(await A.evaluate(() => window.hits)));
  check('holding on doesn\'t make it last forever', await until(B, () => window.__game.stands.rush === 0 && window.__game.stands._spent));
  await key(B, 'KeyX', false);
  await fresh(); await rested();
  await key(B, 'KeyX', true); await until(A, () => window.hits.length === 1); await key(B, 'KeyX', false);
  check('a shorter one ends with a punch that sends them flying', await until(A, () => window.__game.player.torsoPos.z < 0 && !window.__game.player.torn));

  await until(A, () => !window.__game.stands.echoes.length, null, 8000); await A.waitForTimeout(500); // (Late Bell: that last punch comes back once)
  await fresh(); await rested();
  const z = await A.evaluate(() => { const g = window.__game; g.herd.add(); const n = g.herd.list.at(-1); n.rig.position.set(24, -0.9, 4); n.brain._think = () => {}; return g.player.torsoPos.z; });
  // A wound breaks it off
  await key(B, 'KeyT', true);
  const seenIt = await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v.windT > 1 && v.warn.clock.visible && v.warn.dial.visible && !window.__game.player.halted; });
  const far = await A.evaluate(() => { const g = window.__game, c = window.__game.stands.views.get(window.other()).warn.clock, eye = g.player.headPos; g.desktop.yaw = 0; const d = c.position.clone().sub(eye).normalize(); return d.angleTo(d.clone().set(0, 0, -1).applyQuaternion(g.player.headQuat)); });
  check('everyone gets a warning first, also when they look the other way', seenIt && far < 0.65, `${seenIt} ${far}`);
  await B.evaluate(() => { const g = window.__game; g.stands.api.hurt(g.remotes.locals[0], { wounds: 1, limb: 0, dir: g.player.headPos.clone().set(0, 0, 1) }); });
  await until(A, () => { const v = window.__game.stands.views.get(window.other()); return !v.windT && !v.broke && !v.warn.clock.visible; });
  check('a wound breaks it off', await A.evaluate(() => { const v = window.__game.stands.views.get(window.other()); return !v.windT && !v.broke && !v.warn.clock.visible && !window.__game.player.halted && !window.__game.stands.stops.length; }) && await B.evaluate(() => { const s = window.__game.stands; return !s.stops.length && s.cooldown[0] > 3 && s.cooldown[0] <= 10; }));
  await key(B, 'KeyT', false);
  await B.evaluate(() => { const g = window.__game; g.gore.clean(g.player); g.stands.cooldown[0] = 0; }); await A.waitForTimeout(1600);
  await B.evaluate(() => { const g = window.__game; g.net.sendShot(17, g.player.torsoPos.toArray(), [0, 1, 0]); }); await A.waitForTimeout(600);
  check('nobody can turn time back without the warning', await A.evaluate(() => !window.__game.stands.stops.length && !window.__game.player.halted));
  // Five seconds that end badly for everyone. A slow computer gets more time to do that in: it goes back to a moment we choose (`past` starts there).
  // The warning stays as it is. That it's exactly five seconds is checked further on.
  await Promise.all([A, B].map((p) => p.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /js\/config\.js/.test(n))); m.CONFIG.stand.stop.back = 90; m.CONFIG.gore.dead = 95; m.CONFIG.npc.gone = 95; })));
  await fresh(); await A.evaluate(() => { const g = window.__game; g.gore.torn.clear(); }); await A.waitForTimeout(3500);
  const start = await A.evaluate(() => { const g = window.__game, n = g.herd.list.at(-1); g.gore.clean(n.player); window.npc = n; return { me: g.player.torsoPos.toArray(), npc: n.player.torsoPos.toArray(), torn: g.gore.torn.bodies.length }; }), from = await B.evaluate(() => window.__game.player.torsoPos.toArray());
  for (const p of [A, B]) await p.evaluate(async () => { const w = window.__game.stands.rewind; w.past.clear(); while (!w.past.size) await new Promise((r) => requestAnimationFrame(r)); });
  // Watch from before it starts: does everything stand still while time runs back, for whoever did it too?
  for (const p of [A, B]) await p.evaluate(async () => {
    const g = window.__game, m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /js\/clock\.js/.test(n))), W = window.watch = { frames: 0, moved: 0, bodies: 0, most: 0, done: false, died: false }; let a = null;
    const look = () => {
      const o = window.other(); W.died ||= !!(o.state.orbFlags & 8192) && !o.avatar.root.visible; W.most = Math.max(W.most, g.gore.torn.bodies.length);
      if (g.player.halted) { W.frames++; a ??= m.clock(); W.moved = Math.max(W.moved, m.clock() - a); W.bodies = Math.max(W.bodies, g.gore.torn.bodies.length); } else if (W.frames) { W.done = true; return; }
      requestAnimationFrame(look);
    };
    look();
  });
  const t0 = Date.now(); await key(B, 'KeyT', true);
  const bad = await A.evaluate(async () => {
    const g = window.__game, V = (x, y, z) => g.player.torsoPos.clone().set(x, y, z), me = g.remotes.locals[0], n = window.npc;
    g.player.shift(V(3, 0, 0)); g.domain.api.hurt(me, { wounds: 2, limb: 1, dir: V(0, 0, 1) }); g.domain.api.hurt(n, { torn: true, heavy: true, dir: V(1, 0, 0) });
    await new Promise((r) => setTimeout(r, 500)); g.domain.api.hurt(me, { torn: true, dir: V(0, 0, 1) }); await new Promise((r) => requestAnimationFrame(r));
    return { torn: g.player.torn, bodies: g.gore.torn.bodies.length, npc: n.player.torn, at: g.player.torsoPos.toArray(), early: !g.player.halted && !window.watch.frames };
  });
  await B.evaluate(() => { const g = window.__game; g.player.shift(g.player.torsoPos.clone().set(2, 0, 1)); });
  for (const p of [A, B]) await until(p, () => window.watch.done, null, 40000);
  const [ha, hb] = await Promise.all([A, B].map((p) => p.evaluate(() => window.watch))), died = hb.died, wait = Date.now() - t0; await key(B, 'KeyT', false);
  check('time turns back for everyone, whoever did it too, and attacks and effects stand still', wait > 2300 && ha.frames > 1 && hb.frames > 1 && ha.moved === 0 && hb.moved === 0, JSON.stringify([wait, ha, hb]));
  const end = await A.evaluate(() => { const g = window.__game, d = (p) => p.torsoPos.toArray(); return { me: d(g.player), npc: d(window.npc.player), torn: g.player.torn, npcTorn: window.npc.player.torn, wounds: g.player.gore.wounds, arms: g.player.gore.arms.join(), halted: g.player.halted || g.player.frozen, bodies: g.gore.torn.bodies.length, listed: g.herd.list.includes(window.npc) }; });
  const off = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  check('everyone is back where they were', off(end.me, start.me) < 0.4 && off(await B.evaluate(() => window.__game.player.torsoPos.toArray()), from) < 0.4 && off(end.npc, start.npc) < 0.5, JSON.stringify([start, end]));
  check('the dead live again, whole, also NPCs, and their remains are gone', died && bad.early && bad.torn && bad.npc && bad.bodies >= 2 && !end.torn && !end.npcTorn && end.listed && end.wounds === 0 && end.arms === '0,0' && end.bodies === 0, JSON.stringify([bad, end]));
  check('others see them alive again', await until(B, () => !(window.other().state.orbFlags & 8192) && window.other().avatar.root.visible && !window.__game.gore.torn.bodies.length));
  check('and time runs on', !end.halted && await B.evaluate(() => { const g = window.__game; return !g.player.halted && !g.player.frozen && !g.stands.stops.length; }));
  check('it takes a while before it can be done again', await B.evaluate(() => { const c = window.__game.stands.cooldown[0]; return c > 15 && c < 35; }));
  // What it leaves alone, and what else it takes back
  const rules = await A.evaluate(async () => {
    const g = window.__game, w = g.stands.rewind, me = g.remotes.locals[0], p = g.player, out = {}, frames = async (n) => { while (n--) await new Promise((r) => requestAnimationFrame(r)); };
    p.gore.wounds = 2; p.gore.healT = 60; await new Promise((r) => setTimeout(r, 900)); p.gore.wounds = 0; await frames(3);
    w.begin(); w.to(90); out.healed = p.gore.wounds; w.finish(); await new Promise((r) => setTimeout(r, 500));
    const C = g.CONFIG.stand.stop, log = [], t0 = performance.now(), x0 = p.torsoPos.clone(); C.back = 5; w.past.clear(); // walking for seven seconds
    for (let t = 0; t < 7000; t = performance.now() - t0) { p.shift(x0.clone().set(x0.x + t / 1000 - p.torsoPos.x, 0, 0)); g.stands.rewind.record(); log.push([performance.now(), p.torsoPos.x]); await frames(1); }
    w.begin(); const then = w.now - 5000, k = log.findIndex((l) => l[0] >= then), a = log[Math.max(0, k - 1)][1], b = log[k][1]; w.to(5); out.five = [a - 0.1, p.torsoPos.x, b + 0.1, log.at(-1)[1]].map((v) => +v.toFixed(2)); w.finish(); p.shift(x0.clone().sub(p.torsoPos));
    await new Promise((r) => setTimeout(r, 300)); C.back = 90;
    const at = p.torsoPos.clone(); p.shift(at.clone().set(2, 0, 0)); await frames(2); me.cage = {}; w.begin(); w.to(90); out.caged = p.torsoPos.distanceTo(at); w.finish(); me.cage = null; p.shift(at.clone().set(-2, 0, 0));
    return out;
  });
  check('it is five seconds', rules.five[1] >= rules.five[0] && rules.five[1] <= rules.five[2] && rules.five[3] - rules.five[1] > 3, JSON.stringify(rules.five));
  const undone = await A.evaluate(async () => {
    const g = window.__game, R = g.hero.ruin, V = (x, y, z) => g.player.torsoPos.clone().set(x, y, z);
    R.dig([{ x: 30, z: 10, r: 1, depth: 0.5 }]); g.purple._launch(0, V(20, 1.2, -6), V(0, 0, -1), 'me'); g.king._slash(V(24, 1.2, -6), V(0, 0, -1), 0, 'me');
    const had = [R.pits.length, g.purple.shots.length, g.king.waves.length]; g.stands._stop('me', g.player.torsoPos.clone());
    const by = performance.now() + 20000; while (g.stands.stops.length && performance.now() < by) await new Promise((r) => requestAnimationFrame(r));
    const now = [g.purple.shots.length, g.king.waves.length], t = performance.now(); while (R.pits.length && performance.now() - t < 9000) await new Promise((r) => requestAnimationFrame(r));
    return [had, now, R.pits.length];
  });
  check('attacks in flight are gone, and fresh holes close', undone[0].join() === '1,1,1' && undone[1].join() === '0,0' && undone[2] === 0, JSON.stringify(undone));
  check('healed wounds do not come back, and nobody leaves a domain by it', rules.healed === 0 && rules.caged > 1.5, JSON.stringify(rules));
  await A.evaluate(() => { const g = window.__game; g.stands.clear(); g.computer.api.setFighter('king'); });
  } else {
  // ---------- Four of a Kind ----------
  await A.evaluate(() => { window.got = 0; const s = window.__game.stands, r = s.receive.bind(s); s.receive = (...a) => { window.got++; r(...a); }; });
  await B.evaluate(() => { const g = window.__game; g.stands.clear(); g.computer.api.setFighter('jest'); });
  check('the other stand has four arms', await until(A, () => { const v = window.__game.stands.views.get(window.other()); return v?.here === 1 && v.stand.which === 1 && v.stand.arms === 4; }));
  const before = await A.evaluate(() => window.got);
  await B.evaluate(() => { const g = window.__game, p = g.player.torsoPos.toArray(); g.net.sendShot(17, p, [0, 1, 0]); g.net.sendShot(18, p, [0, 0, -1], 7); }); await A.waitForTimeout(700);
  check('stopping time without that stand is ignored, and so is a card that does not exist', await A.evaluate((n) => window.got === n && !window.__game.stands.stops.length, before));
  // One card of a suit from here; aimed at the chest
  const card = async (suit) => {
    await until(B, () => window.__game.stands.wait === 0 && window.__game.player.hands[1].curl[0] < 0.3);
    await A.evaluate(() => { window.hits.length = 0; window.stun = 0; window.vz = 0; const g = window.__game; clearInterval(window.look); window.look = setInterval(() => { window.stun = Math.max(window.stun, g.player.knockT ?? 0); window.vz = Math.min(window.vz, g.player.velocity.z); }, 5); });
    await B.evaluate((suit) => { const g = window.__game; g.stands.deal = [suit]; const p = g.player; p.pointing = (i, out) => out.copy(window.other().state.torsoPos).sub(p.hands[i].view ?? p.hands[i].pos).normalize(); }, suit);
    await key(B, 'KeyF', true); const hit = await until(A, () => window.hits.length > 0, null, 9000); await key(B, 'KeyF', false); await A.waitForTimeout(250);
    return { hit, ...await A.evaluate(() => ({ hits: window.hits.slice(), stun: window.stun, vz: window.vz, torn: window.__game.player.torn })) };
  };
  await fresh(); const spade = await card(0);
  check('a spade cuts deep', spade.hit && !spade.torn && (spade.hits[0].wounds === 2 || spade.hits[0].arm), JSON.stringify(spade));
  await fresh(); await B.evaluate(() => { window.__game.player.gore.wounds = 2; }); const heart = await card(1);
  check('a heart cuts, and heals whoever threw it', heart.hit && heart.hits[0].wounds === 1 && await B.evaluate(() => window.__game.player.gore.wounds < 2), JSON.stringify([heart, await B.evaluate(() => window.__game.player.gore.wounds)]));
  await fresh(); const diamond = await card(2);
  check('a diamond explodes and throws them back', diamond.hit && !diamond.torn && diamond.vz < -4, JSON.stringify(diamond));
  await fresh(); const club = await card(3);
  check('a club makes them lose their grip for a while', club.hit && club.stun > 0.9 && !club.torn, JSON.stringify(club));
  await fresh(); const four = [];
  for (const s of [3, 1, 0, 2]) { await place(A, 20, 5); four.push(await card(s)); }
  check('all four suits on one gorilla: dead', four.slice(0, 3).every((c) => c.hit && !c.torn) && four[3].torn, JSON.stringify(four.map((c) => c.torn)));
  check('an empty hand gets four new ones', await until(B, () => window.__game.stands.deal.length === 4 && new Set(window.__game.stands.deal).size === 4) && await until(A, () => window.__game.stands.views.get(window.other()).n.cards === 4));
  await B.evaluate(() => { delete window.__game.player.pointing; });
  await fresh(); await key(B, 'KeyT', true);
  check('52 Pickup: the whole deck flies out around you', await until(B, () => window.__game.stands.pickups.length === 1 && window.__game.stands.deck.mesh.count >= 52)); await key(B, 'KeyT', false);
  check('it cuts whoever it passes', await until(A, () => window.hits.length > 0 && !window.__game.stands.pickups.length), JSON.stringify(await A.evaluate(() => window.hits)));

  }
  // Nothing of it is left behind
  await B.evaluate(() => window.__game.computer.api.setFighter('king'));
  check('another fighter: the stand is gone', await until(B, () => !window.__game.stands.views.size) && await until(A, () => !window.__game.stands.views.size));
  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('toll'); g.computer.api.setPowers(false); }); await B.waitForTimeout(500);
  check('powers off: no stand', await B.evaluate(() => !window.__game.stands.views.size && !window.__game.stands.on));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
