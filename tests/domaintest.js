// Infinite Void: freezes everyone inside except the caster, and lets go afterwards. Also what
// hands do when they touch different surfaces.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=domain');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    await p.evaluate(() => { window.__game.purple.until = Date.now() + 3.6e6; });
    return p;
  };
  const until = (p, f, ms = 60000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  const place = (p, x, z, yaw = 0) => p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.resetHands(); g.desktop.yaw = yaw; g.desktop.pitch = 0; }, [x, z, yaw]);
  const keys = (p, on, ...k) => p.evaluate(([on, k]) => k.forEach((c) => window.__game.desktop.keys[on ? 'add' : 'delete'](c)), [on, k]);
  const pos = (p) => p.evaluate(() => window.__game.player.torsoPos.toArray());
  const far = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);

  // Surfaces (alone, before the others join)
  const A = await open('Ann', 480, 300);
  await until(A, () => window.__game.net.isHost);
  const on = [];
  for (const [x, z] of [[20, 20], [-6, -3], [0, -7.6]]) {
    await place(A, x, z);
    await A.evaluate(() => { window.__game.rig.position.y = 1; }); await A.waitForTimeout(900);
    await keys(A, true, 'KeyQ', 'KeyE');
    await until(A, () => window.__game.player.hands[0].touching, 8000);
    on.push(await A.evaluate(() => { const g = window.__game, m = g.avatar.handMats[0]; return [g.player.hands[0].surface, m.emissiveIntensity > 0.5]; }));
    await keys(A, false, 'KeyQ', 'KeyE');
  }
  check('each surface is recognised and lights the fingers', JSON.stringify(on) === '[["grass",true],["ice",true],["wood",true]]', JSON.stringify(on));
  await place(A, 20, 20);
  check('the light fades when you let go', await until(A, () => window.__game.avatar.handMats[0].emissiveIntensity < 0.05));

  const B = await open('Ben', 480, 300), C = await open('Cal', 240, 150);
  for (const p of [A, B, C]) await until(p, () => window.__game.remotes.count === 2);
  for (const p of [A, B, C]) await p.evaluate(() => { window.__game.gore.luck = 0; }); // (no arms lost by chance: they'd stop working)
  // Ben casts; Ann is inside, Cal outside.
  await place(B, 20, 20); await place(A, 20, 15, Math.PI); await place(C, 20, 34); await A.waitForTimeout(1200);
  for (const p of [A, B]) await p.addStyleTag({ content: '#panel,#vr{display:none}' });
  await keys(B, true, 'KeyG'); await B.waitForTimeout(1000);
  check('not without switching powers on', await B.evaluate(() => window.__game.domain.charge === 0));
  await B.evaluate(() => { window.__game.purple.enabled = true; });
  check('it charges, and others see it', await until(A, () => [...window.__game.remotes.players.values()].some((r) => r.state.orbFlags & 128)));
  await until(B, () => window.__game.domain.charge > 0.2);
  await keys(B, false, 'KeyG'); await B.waitForTimeout(500);
  check('letting go early cancels it', await B.evaluate(() => window.__game.domain.charge === 0 && !window.__game.domain.spheres.length));
  await B.evaluate(() => { const d = window.__game.domain, u = d.update.bind(d); window.__held = 0; d.update = (dt, h) => { if (h && !d.spheres.length) window.__held += dt; u(dt, h); }; });
  await keys(B, true, 'KeyG');
  const frozen = await until(A, () => window.__game.player.frozen, 80000);
  await keys(B, false, 'KeyG');
  const held = await B.evaluate(() => window.__held);
  check('five seconds of holding opens it and freezes a player inside', frozen && Math.abs(held - 5) < 0.15, held.toFixed(2) + ' s');
  const a0 = await pos(A), b0 = await pos(B);
  await keys(A, true, 'KeyW', 'Space'); await keys(B, true, 'KeyA');
  await A.evaluate(() => { window.__game.desktop.yaw += 0.3; window.__game.player.respawn(); window.__game.player.turn(1); window.__game.player.knock({ clone: () => window.__game.player.velocity.clone().set(5, 5, 0) }); });
  await Promise.all([A.waitForTimeout(1800), B.waitForFunction((b0) => window.__game.player.torsoPos.distanceTo({ x: b0[0], y: b0[1], z: b0[2] }) > 0.6, b0, { timeout: 5000 }).catch(() => {})]); // (slow computers get there later)
  const a1 = await pos(A), b1 = await pos(B);
  check('they cannot move, turn or respawn', far(a0, a1) < 0.001, far(a0, a1).toFixed(3));
  check('but can still look around', await A.evaluate(() => Math.abs(window.__game.camera.quaternion.y) > 0.9 && window.__game.camera.quaternion.angleTo(window.__game.player.headQuat) > 0.25));
  check('the caster moves freely', far(b0, b1) > 0.5 && await B.evaluate(() => !window.__game.player.frozen), far(b0, b1).toFixed(1) + ' m');
  check('a player outside is not frozen', await C.evaluate(() => !window.__game.player.frozen && window.__game.domain.spheres.length === 1));
  await keys(A, false, 'KeyW', 'Space'); await keys(B, false, 'KeyA');
  await A.screenshot({ path: __dirname + '/out/domain_frozen.png' }); await B.screenshot({ path: __dirname + '/out/domain_caster.png' });
  check('it breaks and lets go; a hit taken while frozen lands then', await until(A, () => !window.__game.player.frozen && window.__game.player.torsoPos.y > 0.8, 20000));
  check('the sphere is gone', await until(A, () => !window.__game.domain.spheres.length));
  await keys(B, true, 'KeyG'); await B.waitForTimeout(800);
  check('there is a cooldown', await B.evaluate(() => window.__game.domain.charge === 0 && window.__game.domain.cooldown > 5));
  await B.evaluate(() => { const g = window.__game; g.net.sendShot(3, g.player.torsoPos.toArray(), [0, 0, -1]); }); await C.waitForTimeout(700); // cheating
  check('the host enforces it', await C.evaluate(() => !window.__game.domain.spheres.length));
  await B.evaluate(() => { const g = window.__game; g.domain.cooldown = 0; g.purple.until = Date.now() - 1; }); await B.waitForTimeout(700);
  check('it ends with the event', await B.evaluate(() => window.__game.domain.charge === 0));
  const fingers = await A.evaluate(() => window.__game.avatar.handMeshes.map((h) => { // each finger: from, to and how long, measured on the hand itself
    const g = h.getObjectByProperty('isSkinnedMesh', true).geometry, box = (bones) => { let a = 9, b = -9, z = 9, y = 9, top = -9; for (let i = 0; i < g.attributes.position.count; i++) if (bones.includes(g.attributes.skinIndex.getX(i))) { const [px, py, pz] = [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)]; a = Math.min(a, px); b = Math.max(b, px); z = Math.min(z, pz); y = Math.min(y, py); top = Math.max(top, py); } return { a, b, z, tall: top - y }; };
    const [x, y] = [box([1, 2]), box([3, 4])].sort((m, n) => m.a - n.a);
    return [x.b - x.a - (y.b - y.a), x.z - y.z, x.tall - y.tall, y.a - x.b - 0.003];
  }));
  check('the two fingers of each hand are the same size, 3 mm apart', fingers.flat().every((v) => Math.abs(v) < 1e-4), JSON.stringify(fingers));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
