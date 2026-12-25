// King of Capuchins: swinging makes a slash, hands together fill a box with them until nothing is
// left of whoever is inside, and Malevolent Shrine cuts everyone but its caster until it ends.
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=king');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const until = (p, f, arg = null, ms = 60000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 640, 400);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 240, 150), C = await open('Cal', 240, 150);
  for (const p of [A, B, C]) await until(p, () => window.__game.remotes.count === 2);
  for (const p of [A, B, C]) await p.evaluate(() => { window.__game.gore.luck = 0; }); // (no arms lost by chance: they'd stop working)
  const place = (p, x, z, yaw = 0) => p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.x = x; g.rig.position.z = z; g.desktop.yaw = yaw; g.desktop.pitch = 0; }, [x, z, yaw]);
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);
  const seesAnn = (p, f) => until(p, `(() => { const r = [...window.__game.remotes.players.values()].find((r) => r.avatar._name === 'Ann'); return (${f})(r, window.__game); })()`);
  await A.addStyleTag({ content: '#panel,#vr{display:none}' });

  // Choosing. Ben becomes the King; the event being over doesn't matter to him.
  check('everyone starts as the Strongest Gorilla of Today, powers off', await B.evaluate(() => { const i = window.__game.computer.api.getInfo(); return i.fighter === 'strongest' && !i.powersOn && !window.__game.king.on; }));
  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('king'); g.purple.until = Date.now() - 1; g.desktop.keys.add('KeyF'); });
  await B.waitForTimeout(1500);
  check('with powers off the King can do nothing', await B.evaluate(() => { const g = window.__game; return g.king.charge === 0 && g.king.cooldown.join() === '0,0,0' && !g.player.orbFlags; }));
  await key(B, 'KeyF', false); await B.waitForTimeout(500);
  await B.evaluate(() => window.__game.computer.api.setPowers(true));

  // The swing itself, played frame by frame: hands move from a to b (metres, in play space) in t seconds.
  const swing = (o) => B.evaluate((o) => {
    const g = window.__game, k = g.king, V = g.player.headPos.constructor, Q = g.player.headQuat.constructor, casts = [], cast = k._castSlash;
    k._castSlash = (i, tilt) => { k.cooldown[i] = 0.3; casts.push([i, +tilt.toFixed(2)]); };
    const real = g.player.hands, keep = k.cooldown; k.cooldown = [0, 0, 0];
    g.player.hands = [0, 1].map((i) => ({ tracked: true, touching: !!o.touching, curl: [0, o.grip === false ? 0 : i === 1 || o.both ? 1 : 0, 0], pos: new V(i, 0, 0) }));
    const input = { headQuat: new Q(), hands: [new V(-0.3, 1, -0.3), new V()] }, a = new V(...o.a), e = new V(...o.b), dt = 1 / 72;
    const step = (t) => { input.hands[1].lerpVectors(a, e, t); k.cooldown = k.cooldown.map((c) => Math.max(0, c - dt)); k._gestures(dt, input, false); };
    for (let i = 0; i < 10; i++) step(0);
    for (let t = 0; t < 1; t += dt / o.t) step(t);
    for (let i = 0; i < 40; i++) step(1);
    k._castSlash = cast; g.player.hands = real; k.cooldown = keep; k._swing.forEach((s) => { s.known = false; }); k._held = [false, false]; // (or letting go of the pretend grip makes a real slash)
    return casts;
  }, o);
  const across = { a: [0.5, 1.2, -0.4], b: [-0.3, 1.2, -0.4], t: 0.2 }, down = { a: [0.2, 1.6, -0.4], b: [0.2, 0.9, -0.4], t: 0.18 };
  const s1 = await swing(across), s2 = await swing(down);
  check('a swing with the grip held makes one slash, tilted like the swing', s1.length === 1 && s1[0][0] === 1 && Math.abs(Math.sin(s1[0][1])) < 0.1 && s2.length === 1 && Math.abs(Math.sin(s2[0][1])) > 0.95, JSON.stringify([s1, s2]));
  const none = [await swing({ ...across, grip: false }), await swing({ ...across, t: 0.9 }), await swing({ ...across, touching: true }), await swing({ a: [0.2, 1.1, -0.2], b: [0.2, 1.15, -0.8], t: 0.18 })];
  check('but not without the grip, slowly, on the ground, or by punching', none.every((n) => n.length === 0), JSON.stringify(none));

  // One second of rest, for both hands
  check('after a slash neither hand can slash for a second', await B.evaluate(async () => { const k = window.__game.king; k.cooldown = [0, 0, 0]; k._castSlash(1, 0); const c = [...k.cooldown], t = performance.now(); await new Promise((r) => { const f = () => (k.cooldown[0] === 0 && k.cooldown[1] === 0 ? r() : requestAnimationFrame(f)); f(); }); return c[0] === 1 && c[1] === 1 && performance.now() - t > 900; }));
  await B.waitForTimeout(1200); for (const p of [A, B, C]) await p.evaluate(() => { const g = window.__game; g.gore.clean(g.player); });

  // A slash hits Ann; Cal watches.
  await place(A, 20, 15, Math.PI); await place(B, 20, 20); await place(C, 26, 17, 1.2); await A.waitForTimeout(1500);
  await key(B, 'KeyZ', true); await B.waitForTimeout(500); await key(B, 'KeyZ', false);
  check('a slash wounds whoever is in front, for everyone', await until(A, () => window.__game.player.gore?.wounds === 1) && await seesAnn(C, '(r) => r.avatar._hurt === 1'));
  check('and leaves cuts in the ground or walls', await until(C, () => window.__game.king.marks.quads.next > 0));
  check('nobody else, and it throws no orbs', await C.evaluate(() => !(window.__game.player.gore?.wounds > 0)) && await B.evaluate(() => { const g = window.__game; return !(g.player.gore?.wounds > 0) && g.purple.shots.length === 0 && g.purple.charge.join() === '0,0'; }));
  await A.evaluate(() => { window.__game.player.gore.wounds = 3; window.__game.player.gore.healT = 0; window.__game.player.gore.healT = 1e6; });
  await B.waitForTimeout(1000); // (the host drops a slash that comes too soon after the last one)
  await B.evaluate(() => { const g = window.__game; g.king.cooldown = [0, 0, 0]; g.king._castSlash(0, 0.4); });
  check('someone badly wounded is cut to pieces', await until(A, () => window.__game.player.torn && window.__game.gore.torn.bodies.filter((b) => !b.part).length === 1 && window.__game.gore.atoms.clouds.length === 0));
  check('and comes back', await until(A, () => !window.__game.player.torn && window.__game.avatar.root.visible));

  // Barrage (longer for who's hit: a slow computer draws too few frames in 2.5 seconds)
  for (const p of [A, C]) await p.evaluate(() => { const C = window.__game.CONFIG; C.king.barrage.time = 6; C.gore.dead = 8; });
  await place(A, 20, 16.5, Math.PI); await place(B, 20, 20); await A.waitForTimeout(1500);
  await key(B, 'KeyF', true);
  check('others see slashes around the hands', await until(C, () => [...window.__game.remotes.players.values()].some((r) => r.state.orbFlags & 16384)));
  check('hands together fill the space in front with slashes', await until(B, () => window.__game.king.barrages.length === 1) && await until(C, () => window.__game.king.barrages.length === 1));
  await C.evaluate(() => { window.__dust = 0; const a = window.__game.gore.atoms, s = a.scatter.bind(a); a.scatter = (...x) => { window.__dust++; s(...x); }; });
  check('whoever stays inside is cut to atoms', await until(A, () => { const g = window.__game; return g.player.torn && g.gore.atoms.clouds.length === 1 && !g.avatar.root.visible; }));
  check('everyone sees the dust, and no body parts', await until(C, () => window.__dust === 1 && window.__game.gore.torn.bodies.filter((b) => !b.part).length <= 1));
  await B.waitForTimeout(600);
  check('one per grip', await until(B, () => window.__game.king.barrages.length === 0) && await B.evaluate(() => window.__game.king.charge === 0 && window.__game.king.cooldown[2] > 0));
  await key(B, 'KeyF', false);
  check('they come back whole', await until(A, () => { const g = window.__game; return !g.player.torn && g.avatar.root.visible && g.avatar._hurt === 0; }) && await seesAnn(C, '(r) => r.avatar.root.visible && r.avatar._hurt === 0'));
  await B.evaluate(() => { for (let i = 0; i < 6; i++) window.__game.net.sendShot(5, [20, 0.8, 17], [0, 0, -1]); }); // cheating
  await C.waitForTimeout(700);
  check('the host blocks rapid fire', await C.evaluate(() => window.__game.king.barrages.length <= 1));
  await until(A, () => !window.__game.king.barrages.length && !window.__game.player.torn);

  // Malevolent Shrine
  await place(A, 20, 14, Math.PI); await place(B, 20, 20); await place(C, 45, 20, Math.PI / 2); await A.waitForTimeout(1500);
  await A.evaluate(() => { window.__game.CONFIG.king.domain.kill = 0; }); // (first someone who's lucky)
  await key(B, 'KeyG', true);
  await until(B, () => window.__game.king.domainCharge > 0.1);
  check('holding both hands charges the shrine, nothing on the finger', await B.evaluate(() => window.__game.purple.voidCharge === 0 && window.__game.domain.spheres.length === 0));
  const shrine = (p) => until(p, () => window.__game.domain.spheres[0]?.kind === 6);
  check('it opens for everyone', await shrine(B) && await shrine(A) && await shrine(C));
  await key(B, 'KeyG', false);
  await A.evaluate(() => { window.__hits = 0; const g = window.__game, h = g.gore.hit.bind(g.gore); g.gore.hit = (...a) => { window.__hits++; h(...a); }; });
  check('everyone inside is cut over and over, without dying or freezing', await until(A, () => window.__hits >= 6 && !window.__game.player.torn && !window.__game.player.frozen && window.__game.player.gore.wounds === 3));
  await A.screenshot({ path: __dirname + '/out/shrine.png' });
  // No way out
  await A.evaluate(() => { const g = window.__game, s = g.domain.spheres[0]; window.keep = true; /* (it lasts until we're done here, however slow this computer is) */ g.CONFIG.gore.dead = 1; window.out = 0; const c = g.domain.contain.bind(g.domain); g.domain.contain = () => { if (window.keep) s.start = performance.now() - g.CONFIG.king.domain.grow * 1000 - 500; c(); if (!g.player.torn && g.domain.spheres[0] && !g.domain.spheres[0].ending) window.out = Math.max(window.out, g.player.torsoPos.distanceTo(s.centre)); }; });
  const frames = (p, n) => p.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); }, n);
  await A.evaluate(() => { const g = window.__game; g.player.knock(g.player.velocity.clone().set(3, 4, -40)); }); await frames(A, 12);
  const thrown = await A.evaluate(() => [window.out, window.__game.player.torsoPos.distanceTo(window.__game.domain.spheres[0].centre)]);
  check('being thrown does not get you out', thrown[0] < 10 && thrown[1] > 5, thrown.map((v) => v.toFixed(1)).join());
  await A.evaluate(() => { const g = window.__game; g.rig.position.set(-40, 0, -40); }); await frames(A, 4);
  check('nor teleporting', await A.evaluate(() => window.out < 10 && !!window.__game.remotes.locals[0].cage && !window.__game.domain.allows(window.__game.player.torsoPos.clone().set(0, 0, 0))));
  await A.evaluate(() => { const g = window.__game, V = g.player.torsoPos.clone(); g.domain.api.hurt(g.remotes.locals[0], { torn: true, dir: V.set(1, 0, 0) }); });
  check('who dies in it comes back in it', await until(A, () => !window.__game.player.torn) && (await frames(A, 4), await A.evaluate(() => window.out < 10 && window.__game.player.torsoPos.distanceTo(window.__game.domain.spheres[0].centre) < 10)));
  await A.evaluate(() => { window.keep = false; });
  check('but not its caster, or anyone outside', await B.evaluate(() => !(window.__game.player.gore?.wounds > 0)) && await C.evaluate(() => !(window.__game.player.gore?.wounds > 0)));
  check('until it ends', await until(A, () => window.__game.domain.spheres.length === 0) && await A.evaluate(async () => { const n = window.__hits; await new Promise((r) => setTimeout(r, 1000)); return window.__hits === n; }));
  check('then you are free', await A.evaluate(async () => { const g = window.__game; g.rig.position.set(40, 0, 40); await new Promise((r) => setTimeout(r, 600)); return !g.remotes.locals[0].cage && g.player.torsoPos.x > 35; }));
  check('there is a cooldown', await B.evaluate(() => window.__game.domain.cooldown > 0));
  // Half of those it catches die
  const odds = await A.evaluate(() => { const g = window.__game, D = g.CONFIG.king.domain, end = D.grow + D.time; D.kill = 0.5; let dead = 0, late = 0; for (let i = 0; i < 6000; i++) { const f = g.domain._fate(1.5, end); if (f < 1e9) { dead++; if (f < 2.5 || f > end - 0.9) late++; } } return [dead / 6000, late]; });
  check('the shrine kills one in two, some time before it closes', Math.abs(odds[0] - 0.5) < 0.04 && odds[1] === 0, odds.join());
  await A.evaluate(() => { const g = window.__game; g.CONFIG.king.domain.kill = 1; g.CONFIG.king.domain.time = 40; g.gore.clean(g.player); g.rig.position.set(20, 0, 14); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); window.deaths = 0; const t = g.player.tear.bind(g.player); g.player.tear = (...a) => { window.deaths++; t(...a); };
    g.domain._fate = (t) => t + 1; g.domain._open(g.player.torsoPos.clone().set(20, 0.5, 14), g.player.torsoPos.clone().set(0, 0, -1), [...g.remotes.players.values()].find((r) => r.avatar._name === 'Ben'), 6); });
  check('who is unlucky is cut in two', await until(A, () => window.deaths === 1 && window.__game.gore.torn.bodies.some((b) => !b.part)));
  check('but only once: they come back in it and live', await until(A, () => !window.__game.player.torn && window.__game.player.gore.wounds === 3) && await A.evaluate(async () => { await new Promise((r) => setTimeout(r, 2500)); return window.deaths === 1 && window.__game.domain.spheres.length === 1; }));
  await A.evaluate(() => { for (const s of window.__game.domain.spheres) s.start -= 60000; });
  await B.reload(); await until(B, () => window.__game?.purple);
  check('the choice is remembered', await B.evaluate(() => window.__game.purple.fighter === 'king' && window.__game.king.on));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
