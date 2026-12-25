// One Hit Kill: a fist gets stronger at 2.5, 5 and 7.5 seconds; what each punch does to gorillas, the
// ground and blocks; real holes that close again; and that nobody can punch faster than that.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=hero');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 60000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 480, 300);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 240, 150);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  for (const p of [A, B]) await p.evaluate(() => { window.__game.gore.luck = 0; }); // (no arms lost by chance: they'd stop working)
  const place = (p, x, z, yaw = 0) => p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.x = x; g.rig.position.z = z; g.desktop.yaw = yaw; g.desktop.pitch = 0; g.player.velocity.set(0, 0, 0); }, [x, z, yaw]);
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);
  await A.addStyleTag({ content: '#panel,#vr{display:none}' });

  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('onehit'); g.desktop.keys.add('KeyZ'); });
  await B.waitForTimeout(800);
  check('with powers off a fist is just a fist', await B.evaluate(() => { const g = window.__game; return g.hero.time.join() === '0,0' && !g.king.on && !g.purple.on; }));
  await key(B, 'KeyZ', false); await B.evaluate(() => window.__game.computer.api.setPowers(true));

  // The stages, and the punch itself, played frame by frame: the right fist moves from a to b in t seconds.
  const punch = (o) => B.evaluate((o) => {
    const g = window.__game, k = g.hero, V = g.player.headPos.constructor, Q = g.player.headQuat.constructor, out = [], real = g.player.hands, was = k._punch;
    k._punch = (i, d) => { out.push([i, k.stage[i], ...d.toArray().map((x) => +x.toFixed(1))]); k.time[i] = 0; k.stage[i] = 0; k.cooldown = 0.3; };
    g.player.hands = [0, 1].map((i) => ({ tracked: true, touching: false, curl: [i === 1 && !o.open ? 1 : 0, i, 0], pos: new V(), view: new V() }));
    const input = { head: new V(0, 1.6, 0), headQuat: new Q(), hands: [new V(-0.3, 1, -0.3), new V()] }, a = new V(...o.a), e = new V(...o.b), dt = 1 / 72;
    const step = (t) => { g.player.hands[1].touching = !!o.touching; input.hands[1].lerpVectors(a, e, t); k.cooldown = Math.max(0, k.cooldown - dt); k._charge(dt, input, false); };
    k.time = [0, o.held ?? 3]; k.cooldown = 0;
    for (let i = 0; i < 10; i++) step(0);
    for (let t = 0; t < 1; t += dt / o.t) step(o.repeat ? Math.round(t * 6) / 6 : t);
    for (let i = 0; i < 40; i++) step(1);
    k._punch = was; g.player.hands = real; k.time = [0, 0]; k.stage = [0, 0]; k.cooldown = 0; k.swing.hands.forEach((s) => { s.known = false; });
    return out;
  }, o);
  const jab = { a: [0.2, 1.3, -0.15], b: [0.15, 1.45, -0.7], t: 0.13 };
  const s = []; for (const held of [2, 3, 5.5, 8]) s.push(...await punch({ ...jab, held }));
  check('2.5, 5 and 7.5 seconds make three stages, less makes none', s.map((x) => x[1]).join() === '1,2,3' && s.every((x) => x[0] === 1 && x[4] < -0.8), JSON.stringify(s));
  const down = await punch({ a: [0.2, 1.4, -0.4], b: [0.2, 0.7, -0.4], t: 0.14 });
  check('you can punch the ground too', down.length === 1 && down[0][3] < -0.7, JSON.stringify(down));
  const none = [await punch({ ...jab, open: true }), await punch({ ...jab, t: 0.6 }), await punch({ ...jab, touching: true }), await punch({ a: jab.b, b: jab.a, t: 0.13 })];
  check('but not with an open hand, slowly, while running on your hands, or pulling back', none.every((n) => !n.length), JSON.stringify(none));

  // Stage 1. Ben punches Ann, for real.
  const fists = (t) => B.evaluate((t) => { const h = window.__game.hero; clearInterval(window.__pin); window.__pin = setInterval(() => { if (h.time[0] > 0) h.time[0] = t; }, 5); h.time = [t, 0]; }, t);
  const hit = async (t, stage) => { await key(B, 'KeyZ', true); await until(B, () => window.__game.hero.time[0] > 0); await fists(t); const seen = await until(A, (stage) => [...window.__game.remotes.players.values()].some((r) => ((r.state.orbFlags >> 15) & 3) === stage), stage); await key(B, 'KeyZ', false); await until(B, () => window.__game.hero.time[0] === 0); await B.evaluate(() => clearInterval(window.__pin)); return seen; };
  await A.evaluate(() => { const g = window.__game, k = g.player.knock.bind(g.player); window.__v = null; g.player.knock = (v) => { window.__v = Math.hypot(v.x, v.z); k(v); }; });
  await place(A, 20, 18.7, Math.PI); await place(B, 20, 20); await A.waitForTimeout(1200);
  const seen1 = await hit(2.6, 1);
  check('others see the fist on fire', seen1);
  check('stage 1 wounds twice and throws them', await until(A, () => window.__v !== null && window.__game.player.gore.wounds === 2 && !window.__game.player.torn));
  const v1 = await A.evaluate(() => window.__v), clean = await A.evaluate(() => window.__game.world.pits.length === 0);
  await A.waitForTimeout(1500);

  // Stage 2, from further away
  await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); window.__v = null; });
  await place(A, 20, 14.5, Math.PI); await place(B, 20, 20); await A.waitForTimeout(1200);
  await hit(5.1, 2);
  check('stage 2 hurts and throws harder, from further away', await until(A, () => window.__v !== null && window.__game.player.gore.wounds === 3 && !window.__game.player.torn) && await A.evaluate(() => window.__v) > v1, `${v1.toFixed(1)} -> ${(await A.evaluate(() => window.__v ?? 0)).toFixed(1)} m/s`);
  const cone = (p) => p.evaluate(() => window.__game.world.pits.map((q) => [q.r, q.x, q.z].map((x) => +x.toFixed(1)).join(':')).join(' '));
  const c = [await cone(A), await cone(B)], r = c[0].split(' ').map((q) => +q.split(':')[0]);
  check('and splits the ground in a widening cone, the same for everyone', clean && r.length >= 5 && r.every((x, i) => !i || x > r[i - 1]) && c[0] === c[1], c[0]);
  await A.waitForTimeout(600);
  const heal = (p) => p.evaluate(() => { const g = window.__game, u = g.hero.ruin; for (const q of u.pits) q.born -= 25000; for (const q of u.broken) q.at -= 25000; });
  await Promise.all([heal(A), heal(B)]);
  check('the ground closes again', await until(A, () => window.__game.world.pits.length === 0 && window.__game.hero.ruin.ground.geometry === window.__game.hero.ruin.whole) && await until(B, () => window.__game.world.pits.length === 0));

  // Stage 3, next to the pillar at (9, -3)
  await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); });
  await place(A, 11, 1.8, Math.PI); await place(B, 11, 3.5); await A.waitForTimeout(1200);
  await hit(7.6, 3);
  check('stage 3 kills in one punch', await until(A, () => window.__game.player.torn) && await until(B, () => window.__game.gore.torn.bodies.filter((b) => !b.part).length === 1));
  const crater = await B.evaluate(() => { const w = window.__game.world, V = window.__game.player.headPos.constructor, n = new V(), q = w.pits[0]; return { r: q.r, floor: w.signedDistance(new V(q.x, 0, q.z), n), up: n.y, pillar: w.boxes.some((x) => x.max.y > 5 && x.breakable), away: w.boxes.length }; });
  check('it leaves a real, deep crater', crater.r > 3 && crater.floor > 1 && crater.up > 0.9, JSON.stringify(crater));
  await B.screenshot({ path: __dirname + '/out/crater.png' });
  check('blocks near it shatter, for everyone', !crater.pillar && await until(A, () => !window.__game.world.boxes.some((x) => x.max.y > 5 && x.breakable)));
  await B.evaluate(() => { const g = window.__game, q = g.world.pits[0]; g.rig.position.set(q.x, 0, q.z); g.player.velocity.set(0, 0, 0); });
  check('you can stand in it', await until(B, () => window.__game.player.grounded && window.__game.player.torsoPos.y < -0.6));
  await B.evaluate(() => { const g = window.__game, w = g.world.boxes; window.__low = 9; for (const q of g.hero.ruin.pits) q.born -= 23000; for (const q of g.hero.ruin.broken) q.at -= 23000; });
  check('it closes, lifting you gently, and the blocks grow back', await until(B, () => { const g = window.__game; return !g.world.pits.length && g.player.torsoPos.y > 0.12 && g.player.torsoPos.y < 0.5 && g.world.boxes.some((x) => x.max.y > 5 && x.breakable && x.mesh.visible && x.mesh.scale.y === 1); }), String(await B.evaluate(() => window.__game.player.torsoPos.y)));
  check('Ann comes back whole, Ben was never hurt', await until(A, () => !window.__game.player.torn && window.__game.avatar.root.visible) && await B.evaluate(() => !(window.__game.player.gore?.wounds > 0)));
  check('the computer and the gorilla machine stay on solid ground', await A.evaluate(() => { const g = window.__game, u = g.hero.ruin, made = u.dig([{ x: 1, z: -1.5, r: 4.2, depth: 1.2 }, { x: 3.4, z: -2.6, r: 2, depth: 1 }]), ok = made.every((q) => g.world.boxes.every((b) => b === g.world.ground || b.breakable || Math.hypot(Math.max(b.min.x - q.x, 0, q.x - b.max.x), Math.max(b.min.z - q.z, 0, q.z - b.max.z)) > q.r)); for (const q of u.pits) q.born -= 60000; return ok; }));

  // Cheating: a full punch takes 7.5 seconds, with two hands
  await A.evaluate(() => { window.__got = 0; const h = window.__game.hero; h.receive = () => { window.__got++; }; });
  for (let i = 0; i < 6; i++) { await B.evaluate(() => { const g = window.__game, h = g.player.headPos; g.net.sendShot(7, h.toArray(), [0, 0, -1], 3); }); await B.waitForTimeout(350); }
  await A.waitForTimeout(600);
  const got = await A.evaluate(() => window.__got);
  check('the host blocks punches that were never charged', got <= 2, String(got));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
