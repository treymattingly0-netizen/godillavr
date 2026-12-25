// Slingshot Simian: the arm that stretches, the slingshot and the blown-up fist; what each does to
// others, and that everyone sees the same.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=simian');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 40000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 240, 150);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 400, 260);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  await B.addStyleTag({ content: '#panel,#vr{display:none}' });
  const place = async (p, x, z, pitch = 0) => {
    await p.evaluate(([x, z, pitch]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.desktop.yaw = 0; g.desktop.pitch = pitch; g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [x, z, pitch]);
    const other = p === A ? B : A;
    await until(other, ([x, z]) => [...window.__game.remotes.players.values()].some((r) => Math.hypot(r.state.headPos.x - x, r.state.headPos.z - z) < 1), [x, z]);
  };
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);

  for (const p of [A, B]) await p.evaluate(() => { window.__game.gore.luck = 0; });
  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('simian'); g.desktop.keys.add('KeyF'); g.desktop.keys.add('KeyT'); });
  await B.waitForTimeout(700);
  check('with powers off nothing happens', await B.evaluate(() => { const k = window.__game.simian; return !k.arms.length && !k.mitts.size && !k.grow[1]; }));
  await key(B, 'KeyF', false); await key(B, 'KeyT', false); await B.evaluate(() => window.__game.computer.api.setPowers(true));

  // Snap Punch
  await place(A, 18, 10); await place(B, 18, 17, -0.03); await A.waitForTimeout(600);
  await A.evaluate(() => { const g = window.__game, f = g.simian._moveArms.bind(g.simian); window.far = 0; g.simian._moveArms = (dt) => { f(dt); for (const r of g.remotes.players.values()) { const x = r.avatar.stretch?.[1]; if (x) window.far = Math.max(window.far, x.at.distanceTo(r.state.headPos)); } }; });
  await key(B, 'KeyX', true); await B.waitForTimeout(500); await key(B, 'KeyX', false);
  check('the arm hits someone seven metres away', await until(A, () => window.__game.player.gore?.wounds === 1));
  check('and knocks them back', await until(A, () => window.__game.player.torsoPos.z < 7));
  check('others see it stretch, and spring back', await until(A, () => window.far > 5 && [...window.__game.remotes.players.values()].every((r) => !r.avatar.stretch?.[1])), String(await A.evaluate(() => window.far.toFixed(1))));

  // Two more: the third one kills
  const punch = async () => { await place(A, 18, 10); await A.evaluate(() => { window.__game.player.gore.healT = 60; }); await until(B, () => window.__game.simian.cooldown.snap[1] === 0 && !window.__game.simian.arms.length); await key(B, 'KeyX', true); await B.waitForTimeout(400); await key(B, 'KeyX', false); };
  await punch();
  check('a second hit wounds more', await until(A, () => window.__game.player.gore.wounds === 2) && await A.evaluate(() => !window.__game.player.torn));
  await punch();
  check('the third kills', await until(A, () => window.__game.player.torn));
  await until(A, () => !window.__game.player.torn);

  // Slingshot
  await place(A, 24, 17); await place(B, 18, 17, -0.05); await B.waitForTimeout(1200);
  const tip = await (async () => { await key(B, 'KeyT', true); await until(B, () => window.__game.simian.arms[0]?.held >= 0.8); return B.evaluate(() => window.__game.simian.arms[0]?.tip.toArray()); })();
  check('others see the hand hold on', await until(A, () => window.__game.simian.arms.length === 1 && !window.__game.simian.arms[0].back && window.__game.simian.arms[0].reached > 2));
  const same = await A.evaluate((t) => window.__game.simian.arms[0]?.tip.distanceTo(window.__game.player.headPos.clone().fromArray(t)), tip);
  check('in the same place', same < 0.1, String(same));
  await B.screenshot({ path: __dirname + '/out/slingshot.png' });
  await B.evaluate(() => { const g = window.__game, u = g.player.update.bind(g.player); window.near = 1e9; window.goal = [1e9, 0, 1e9]; g.player.update = (...a) => { u(...a); const t = g.player.torsoPos; window.near = Math.min(window.near, Math.hypot(t.x - window.goal[0], t.z - window.goal[2])); }; });
  await B.evaluate((t) => { window.goal = t; window.near = 1e9; }, tip);
  await key(B, 'KeyT', false);
  check('letting go flings you there', await until(B, () => window.near < 1.6), JSON.stringify(tip));
  check('and the arm is yours again', await until(B, () => !window.__game.simian.arms.length) && await until(A, () => !window.__game.simian.arms.length));

  // Wrecking Fist
  const state = (p) => p.evaluate(() => (window.__game.player.orbFlags >> 28) & 7);
  await until(A, () => !window.__game.player.gore?.wounds, null, 60000);
  await place(A, 30, 5); await place(B, 18, 17, -0.1); await B.waitForTimeout(600);
  await key(B, 'KeyF', true); await until(B, () => window.__game.simian.grow[1] > 0.4); await key(B, 'KeyF', false);
  check('stopping early makes it go flat', await until(B, () => !window.__game.simian.grow[1] && !window.__game.simian.mitts.size) && !(await B.evaluate(() => !!window.__game.simian.big)));
  await key(B, 'KeyF', true);
  check('others see the fist blow up', await until(A, () => [...window.__game.simian.mitts.values()].some((m) => m.size > 0.3)));
  await until(B, () => window.__game.simian.big); await key(B, 'KeyF', false);
  const swollen = (p, me) => until(p, (me) => { const g = window.__game, a = me ? g.avatar : [...g.remotes.players.values()].find((r) => r.avatar._name === 'Ben').avatar, m = [...g.simian.mitts.values()][0], c = m?.view.hand.material.color; return m?.view.size > 0.9 && !a.handMeshes[1].visible && a.handMeshes[0].visible && a.swell?.fore > 0.3 && m.view.hand.mesh.isSkinnedMesh && c.equals(a.handMats[1].color); }, me);
  check("it's their own grey hand that swells up, for everyone", await swollen(B, true) && await swollen(A, false));
  await B.evaluate(() => { window.t0 = window.__game.simian.big.left; });
  check('it stays with the hand open, for five seconds', await B.waitForTimeout(500).then(() => state(B)) === 6 && await B.evaluate(() => window.t0 > 4.5 && window.t0 <= 5));
  // (this computer is slow, so give the rest of the test time)
  const smash = async (up) => { await B.evaluate(() => { window.__game.simian.big.left = 60; }); await key(B, 'KeyX', true); await B.waitForTimeout(1200); await up?.(); await key(B, 'KeyX', false); };
  await smash();
  check('smashing the ground makes a crater, for everyone', await until(B, () => window.__game.world.pits.length > 0) && await until(A, () => window.__game.world.pits.length > 0));
  await B.screenshot({ path: __dirname + '/out/fist.png' });
  await place(B, 12, 17, -0.1); await A.waitForTimeout(700);
  let crushed = false; // (a slow computer draws the swing in so few frames that it can miss)
  for (let n = 0; n < 5 && !crushed; n++) { // Ann steps under it once it's up: lifting it would already knock her away
    await smash(async () => { await place(A, 12.2, 15.8); await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); }); await B.waitForTimeout(700); });
    crushed = await until(A, () => window.__game.player.torn, null, 4000);
  }
  check('from above it crushes whoever is under it', crushed);
  await until(A, () => !window.__game.player.torn);
  await B.waitForTimeout(800); await place(B, 24, 17); await place(A, 24, 15.6); await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); }); await A.waitForTimeout(500);
  await B.evaluate(() => { const g = window.__game, m = g.player.headPos; g.simian._slam('me', m.clone().set(24.1, 0.9, 15.7), m.clone().set(0, 0, -1)); g.simian.api.send(15, [24.1, 0.9, 15.7], [0, 0, -1], 1); });
  check('sideways it sends them flying, hurt but alive', await until(A, () => window.__game.player.torsoPos.z < 11 && window.__game.player.gore?.wounds >= 2 && !window.__game.player.torn));
  await B.evaluate(() => { window.__game.simian.big.left = 0.2; });
  check('then it goes flat, and needs a rest', await until(B, () => !window.__game.simian.big && !window.__game.simian.mitts.size && window.__game.simian.cooldown.fist > 0) && await until(A, () => !window.__game.simian.mitts.size));
  check('and the hand is back to normal', await until(B, () => window.__game.avatar.handMeshes[1].visible && !window.__game.avatar.swell));
  await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); });
  await place(A, 24, 15.6); await A.waitForTimeout(500);
  await B.evaluate(() => window.__game.simian.api.send(15, [24.1, 0.9, 15.7], [0, 0, -1], 1)); await A.waitForTimeout(1200);
  // (Ann is the host: she only believes it from a blown-up fist)
  check('without the big fist it does nothing', await A.evaluate(() => !window.__game.player.gore?.wounds));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
