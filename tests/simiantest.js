// Slingshot Simian: the arm that stretches, the slingshot and the bouncing ball; what each does to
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
    await p.fill('#name', name); await p.press('#name', 'Enter');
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
  check('with powers off nothing happens', await B.evaluate(() => { const k = window.__game.simian; return !k.arms.length && !k.held.size && !k.grow[1]; }));
  await key(B, 'KeyF', false); await key(B, 'KeyT', false); await B.evaluate(() => window.__game.computer.api.setPowers(true));

  // Snap Punch
  await place(A, 18, 10); await place(B, 18, 17, -0.03); await A.waitForTimeout(600);
  await A.evaluate(() => { const g = window.__game, f = g.simian._moveArms.bind(g.simian); window.far = 0; g.simian._moveArms = (dt) => { f(dt); for (const r of g.remotes.players.values()) { const x = r.avatar.stretch?.[1]; if (x) window.far = Math.max(window.far, x.at.distanceTo(r.state.headPos)); } }; });
  await key(B, 'KeyX', true); await B.waitForTimeout(500); await key(B, 'KeyX', false);
  check('the arm hits someone seven metres away', await until(A, () => window.__game.player.gore?.wounds === 1));
  check('and knocks them back', await until(A, () => window.__game.player.torsoPos.z < 7));
  check('others see it stretch, and spring back', await until(A, () => window.far > 5 && [...window.__game.remotes.players.values()].every((r) => !r.avatar.stretch?.[1])), String(await A.evaluate(() => window.far.toFixed(1))));

  // Slingshot
  await place(A, 24, 17); await place(B, 18, 17, -0.14); await B.waitForTimeout(1200);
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

  // Bouncer
  await until(A, () => !window.__game.player.gore?.wounds, null, 60000);
  await place(A, 18, 11); await place(B, 18, 17, -0.1); await B.waitForTimeout(600);
  await key(B, 'KeyF', true);
  check('others see the ball grow', await until(A, () => window.__game.simian.held.size === 1));
  await until(B, () => window.__game.simian.grow[1] >= 1.5);
  for (const p of [A, B]) await p.evaluate(() => { const s = window.__game.simian, b = s._burst.bind(s); window.pop = null; s._burst = (x) => { window.pop = [...x.p.toArray(), x.bounces]; b(x); }; });
  await key(B, 'KeyF', false);
  check('it is thrown, for everyone', await until(B, () => window.__game.simian.balls.length === 1) && await until(A, () => window.__game.simian.balls.length === 1 || window.pop));
  await B.screenshot({ path: __dirname + '/out/bouncer.png' });
  check('it wounds and throws whoever it meets', await until(A, () => window.__game.player.gore?.wounds > 0));
  check('it bounces, then bursts', await until(B, () => window.pop) && await until(A, () => window.pop) && await B.evaluate(() => window.pop[3] > 3));
  const pops = [await A.evaluate(() => window.pop), await B.evaluate(() => window.pop)];
  check('in about the same place for everyone', Math.hypot(pops[0][0] - pops[1][0], pops[0][2] - pops[1][2]) < 1.5, JSON.stringify(pops.map((q) => q.map((v) => +v.toFixed(2)))));
  check('and leaves holes in the ground', await B.evaluate(() => window.__game.world.pits.length > 2) && await A.evaluate(() => window.__game.world.pits.length > 2));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
