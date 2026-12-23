// Super Saiyan Gorilla: the Kamehameha, teleporting, the punch that throws people far, and flying;
// what each does to others, and that everyone sees the same.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=saiyan');
    await p.fill('#name', name); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 40000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 400, 260);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  for (const p of [A, B]) await p.evaluate(() => { window.__game.gore.luck = 0; }); // (no arms lost by chance: they'd stop working)
  await B.addStyleTag({ content: '#panel,#vr{display:none}' });
  const place = async (p, x, z, pitch = 0) => {
    await p.evaluate(([x, z, pitch]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.desktop.yaw = 0; g.desktop.pitch = pitch; g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [x, z, pitch]);
    const other = p === A ? B : A;
    await until(other, ([x, z]) => [...window.__game.remotes.players.values()].some((r) => Math.hypot(r.state.headPos.x - x, r.state.headPos.z - z) < 1), [x, z]);
  };
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);

  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('saiyan'); g.desktop.keys.add('KeyF'); g.saiyan.toggleFlight(); });
  await B.waitForTimeout(700);
  check('with powers off nothing happens', await B.evaluate(() => { const k = window.__game.saiyan; return k.charge === 0 && !k.flying && !k.spot; }));
  await key(B, 'KeyF', false); await B.evaluate(() => window.__game.computer.api.setPowers(true));

  // Kamehameha
  await place(A, 18, 14.2); await place(B, 18, 17, -0.1); await A.waitForTimeout(600);
  await key(B, 'KeyF', true);
  check('others see the ball grow between the hands', await until(A, () => window.__game.saiyan.balls.size === 1));
  check('it becomes a beam, for everyone', await until(B, () => window.__game.saiyan.beams[0]?.len > 2) && await until(A, () => window.__game.saiyan.beams.length === 1));
  await B.screenshot({ path: __dirname + '/out/kamehameha.png' });
  check('it wounds and carries off whoever it hits', await until(A, () => window.__game.player.gore?.wounds === 3 || window.__game.player.torn) && await until(A, () => window.__game.player.torn || window.__game.player.torsoPos.z < 12));
  check('it ends by itself, and holding on does not fire again', await until(B, () => !window.__game.saiyan.beams.length) && await B.evaluate(() => window.__game.saiyan.charge === 0 && window.__game.saiyan.cooldown.kame > 0));
  await key(B, 'KeyF', false);
  const holes = (p) => p.evaluate(() => window.__game.world.pits.map((q) => [q.x, q.z, q.r].map((v) => v.toFixed(1)).join(':')).join(' '));
  await until(A, () => window.__game.world.pits.length > 0);
  const h = [await holes(A), await holes(B)];
  check('where it met the ground there is a crater, the same for everyone', h[0] && h[0] === h[1], h.join(' | '));
  // Straight at someone who can't get away: nothing is left
  await until(A, () => !window.__game.player.torn && window.__game.player.grounded); // (landed: or they'd fall out of the beam)
  await A.evaluate(() => { const g = window.__game, p = g.player, P = Object.getPrototypeOf(p); g.gore.clean(p); p.drag = () => {}; window.__at = [...p.torsoPos.toArray()]; });
  await A.evaluate(() => { const g = window.__game, t = g.player.torsoPos, V = (x, y, z) => t.clone().set(x, y, z); g.saiyan._fire(V(t.x, t.y, t.z + 4), V(0, 0, -1), null); });
  check('a second inside turns you to atoms', await until(A, () => window.__game.player.torn && window.__game.gore._of(window.__game.player).wounds === 1));
  await A.evaluate(() => { delete window.__game.player.drag; });
  await A.evaluate(() => { const g = window.__game, w = window.wall = g.world.boxes.find((x) => x.breakable && x.max.y > 2.5 && x.max.y < 5), V = (x, y, z) => g.player.headPos.clone().set(x, y, z); g.saiyan._fire(V((w.min.x + w.max.x) / 2, 1.5, w.max.z + 2), V(0, 0, -1), null); });
  check('it bores through blocks', await A.evaluate(() => window.wall.cuts?.length === 1 && window.wall.cuts[0].r > 0.3));

  // Teleport
  await place(B, 18, 17, -0.3); await B.waitForTimeout(300);
  await A.evaluate(() => { const g = window.__game, f = g.saiyan._flash.bind(g.saiyan); window.__port = null; g.saiyan._flash = (o, d, l) => { window.__port = o.clone().addScaledVector(d, l).toArray(); f(o, d, l); }; });
  const t0 = await B.evaluate(() => window.__game.player.torsoPos.toArray());
  await key(B, 'KeyT', true);
  const went = await until(B, () => window.__game.saiyan._ported);
  await until(B, () => window.__game.saiyan.cooldown.port === 0); await B.waitForTimeout(800); // (still holding: that must not take you further)
  await key(B, 'KeyT', false);
  const t1 = await B.evaluate(() => window.__game.player.torsoPos.toArray()), should = 0.9 / Math.tan(0.3); // (eyes about 0.7 m up)
  check('looking at a spot and gripping takes you there, once', went && Math.abs(t1[0] - t0[0]) < 0.3 && t0[2] - t1[2] > 1.5 && t0[2] - t1[2] < should + 1.5 && t1[1] < 0.4, `${(t0[2] - t1[2]).toFixed(1)} m ahead`);
  check('others see where you went', await until(A, () => window.__port) && await A.evaluate((t) => Math.hypot(window.__port[0] - t[0], window.__port[2] - t[2]) < 0.5, t1) && await until(A, (t) => [...window.__game.remotes.players.values()].some((r) => Math.abs(r.state.torsoPos.z - t) < 0.3), t1[2]));
  const spots = await B.evaluate(() => {
    const g = window.__game, k = g.saiyan, p = g.player, q0 = p.headQuat.clone(), h0 = p.headPos.clone(), V = (x, y, z) => h0.clone().set(x, y, z), w = g.world.boxes.find((x) => x.breakable && x.max.y > 2.5 && x.max.y < 5);
    const look = (from, to) => { p.headPos.copy(from); p.headQuat.setFromUnitVectors(V(0, 0, -1), to.clone().sub(from).normalize()); const s = k._lookSpot(); return s && s.toArray().map((v) => +v.toFixed(2)); };
    const x = w.min.x + 0.6, out = { sky: look(V(18, 1, 17), V(18, 9, 10)), wall: look(V(x, 1, w.max.z + 4), V(x, 2.6, w.max.z)), top: look(V(x, 9, w.max.z + 4), V(x, w.max.y, (w.min.z + w.max.z) / 2)), front: w.max.z, height: w.max.y };
    p.headQuat.copy(q0); p.headPos.copy(h0); return out;
  });
  check('not into the sky or a wall, but onto a block or in front of it', spots.sky === null && spots.wall && spots.wall[2] > spots.front && spots.wall[1] < 0.3 && spots.top && Math.abs(spots.top[1] - spots.height) < 0.15, JSON.stringify(spots));

  // Punch
  await until(A, () => !window.__game.player.torn);
  await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); });
  await place(A, 30, 15.8); await place(B, 30, 17); await A.waitForTimeout(900);
  const a0 = await A.evaluate(() => { const g = window.__game, P = g.player; window.__far = 0; window.__hurt = 0; window.__from = P.torsoPos.clone(); setInterval(() => { window.__hurt = Math.max(window.__hurt, P.torn ? 9 : P.gore?.wounds ?? 0); window.__far = Math.max(window.__far, Math.hypot(P.torsoPos.x - window.__from.x, P.torsoPos.z - window.__from.z)); }, 20); return P.torsoPos.toArray(); });
  await key(B, 'KeyX', true); await until(B, () => window.__game.saiyan._held[1]); await B.waitForTimeout(200); await key(B, 'KeyX', false);
  check('a punch sends someone really far', await until(A, () => window.__far > 35), `${(await A.evaluate(() => window.__far)).toFixed(0)} m, from ${a0.map((v) => v.toFixed(1))}`);
  check('hurting, but not killing them', await A.evaluate(() => window.__hurt === 1));

  // Flight
  await place(B, 18, 17, 0.4); await B.waitForTimeout(300);
  await B.evaluate(() => { window.__game.saiyan.toggleFlight(); window.__game.desktop.keys.add('KeyW'); });
  const up = await until(B, () => window.__game.player.torsoPos.y > 3 && window.__game.player.torsoPos.z < 13);
  await B.evaluate(() => { window.__game.desktop.keys.clear(); });
  await until(B, () => window.__game.player.velocity.length() < 0.4);
  const y0 = await B.evaluate(() => window.__game.player.torsoPos.y); await B.waitForTimeout(1500);
  const y1 = await B.evaluate(() => window.__game.player.torsoPos.y);
  check('flying takes you where you look, and you hang still in the air', up && Math.abs(y1 - y0) < 0.4, `${y0.toFixed(1)} m, later ${y1.toFixed(1)} m`);
  await B.evaluate(() => window.__game.saiyan.toggleFlight());
  check('and switched off you come down', await until(B, () => window.__game.player.grounded && window.__game.player.torsoPos.y < 0.4));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
