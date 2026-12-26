// Blue pulls, Red blasts, Hollow Purple tears apart whoever it hits. Everyone sees them, and they only
// work until their end date, if they have one.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const forever = [];
  const errs = [];
  const open = async (name, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=purple');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    forever.push(await p.evaluate(() => window.__game.purple.active && window.__game.purple.until === Infinity));
    await p.evaluate(() => { window.__game.purple.until = Date.now() + 3.6e6; window.__game.purple.enabled = true; });
    return p;
  };
  const until = (p, f, ms = 60000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 640, 400);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 240, 150), C = await open('Cal', 240, 150);
  for (const p of [A, B, C]) await until(p, () => window.__game.remotes.count === 2);
  for (const p of [A, B, C]) await p.evaluate(() => { window.__game.gore.luck = 0; }); // (no arms lost by chance: they'd stop working)
  const place = (p, x, z) => p.evaluate(([x, z]) => { const g = window.__game; g.rig.position.x = x; g.rig.position.z = z; g.desktop.yaw = 0; g.desktop.pitch = 0; }, [x, z]);
  const press = (p, on) => p.evaluate((on) => window.__game.desktop.keys[on ? 'add' : 'delete']('KeyF'), on);
  const spy = (p) => p.evaluate(() => { const g = window.__game; window.__knocks = 0; window.__top = -9; const k = g.player.knock.bind(g.player); g.player.knock = (v) => { window.__knocks++; k(v); window.__limp = g.player.knockT > 0.3 && v.length() < 0.5; }; const r = g.purple.receive.bind(g.purple); window.__seen = 0; g.purple.receive = (...a) => { window.__seen++; r(...a); }; setInterval(() => { window.__top = Math.max(window.__top, g.player.torsoPos.y); }, 10); });
  for (const p of [A, B, C]) await spy(p);
  // Ben fires at Ann (the host); Cal stands off to the side.
  await place(A, 20, 14); await place(B, 20, 20); await place(C, 30, 14);
  await A.evaluate(() => { window.__game.desktop.yaw = Math.PI; }); // Ann watches it come
  await A.addStyleTag({ content: '#panel,#vr{display:none}' });
  await A.waitForTimeout(1500);
  await B.evaluate(() => { window.__game.desktop.pitch = -0.5; }); // looking down, as you do when running
  await press(B, true);
  check('others see the orb charging', await until(A, () => [...window.__game.remotes.players.values()].some((r) => r.state.orbFlags & 64)));
  await until(B, () => window.__game.purple.merged === 1);
  await A.screenshot({ path: __dirname + '/out/purple_charge.png' });
  await press(B, false);
  check('it kills the player in front, with a round hole', await until(A, () => { const g = window.__game; return g.player.torn && !g.avatar.root.visible && g.gore.torn.bodies.filter((b) => !b.part).length === 1 && g.gore.torn.bodies.filter((b) => !b.part)[0].pieces.some((x) => x.name === 'chestWhole') && !(g.player.goreFlags & 6144) && g.player.gore.holes.length === 1; }));
  check('everyone else sees the same hole', await until(C, () => { const g = window.__game, a = [...g.remotes.players.values()].find((r) => r.avatar._name === 'Ann'); return !a.avatar.root.visible && g.gore.torn.bodies.some((b) => b.pieces.some((x) => x.name === 'chestWhole')) && g.avatar.root.visible; }));
  await C.evaluate(() => { const g = window.__game; g.rig.position.set(22, 0, 17.5); g.desktop.yaw = 0.7; });
  await A.waitForTimeout(500);
  await A.screenshot({ path: __dirname + '/out/gore.png' });
  check('blood and lumps are everywhere', (await Promise.all([A, C].map((p) => until(p, () => { const g = window.__game.gore; return g.blood.splats.next > 20 && g.kinds.reduce((n, k) => n + k.lumps.filter((l) => l.alive).length, 0) > 30; })))).every(Boolean));
  check('a torn player can look around but not move, charge or be hit again', await A.evaluate(() => { const g = window.__game, z = g.rig.position.z; if (!g.player.torn) g.player.tear(); /* (a slow computer gets here after they came back) */ g.player.knock(g.player.velocity.clone().set(5, 5, 5)); g.player.turn(1); g.desktop.pitch = -0.2; return g.player.velocity.length() === 0 && g.rig.position.z === z && g.purple._targets({ owner: null }).length === 0; }));
  check('then they are back in one piece at the start', await until(A, () => { const g = window.__game; return !g.player.torn && g.avatar.root.visible && g.avatar._hurt === 0 && Math.hypot(g.player.torsoPos.x, g.player.torsoPos.z) < 4; }));
  check('for everyone', await until(C, () => { const a = [...window.__game.remotes.players.values()].find((r) => r.avatar._name === 'Ann'); return a.avatar.root.visible && a.avatar._hurt === 0 && Math.hypot(a.state.torsoPos.x, a.state.torsoPos.z) < 4; }));
  check('everyone sees the shot (relayed by the host)', await C.evaluate(() => window.__seen === 1) && await A.evaluate(() => window.__seen === 1));
  check('the shooter and bystanders are not hit', await B.evaluate(() => window.__knocks === 0 && window.__seen === 0) && await C.evaluate(() => window.__knocks === 0));
  await press(B, true); await B.waitForTimeout(800);
  check('there is a cooldown', await B.evaluate(() => window.__game.purple.cooldown[2] > 0 && window.__game.purple.merged === 0));
  await B.evaluate(() => { for (let i = 0; i < 5; i++) window.__game.net.sendShot(2, [20, 0.5, 20], [0, 0, -1]); }); // cheating
  await C.waitForTimeout(700);
  check('the host blocks rapid fire', await C.evaluate(() => window.__seen <= 2), String(await C.evaluate(() => window.__seen)));
  await press(B, false);

  // Blue: dragged in. Ann stands off to the side of where it stops.
  const key = (p, k, on) => p.evaluate(([k, on]) => window.__game.desktop.keys[on ? 'add' : 'delete'](k), [k, on]);
  const pos = (p) => p.evaluate(() => { const v = window.__game.player.torsoPos; return [v.x, v.z]; });
  const shoot = async (p, k, i) => { await key(p, k, true); const ok = await p.waitForFunction((i) => window.__game.purple.charge[i] === 1, i, { timeout: 25000 }).then(() => true, () => false); await key(p, k, false); return ok; };
  await B.waitForTimeout(500); // (letting go of F above may have fired both: let those finish)
  for (const p of [A, B, C]) await until(p, () => !window.__game.purple.shots.length);
  await B.evaluate(() => { window.__game.purple.cooldown = [0, 0, 0]; });
  await place(A, 24, 10); await place(C, 60, 60); await place(B, 20, 20); await A.waitForTimeout(1500);
  const b0 = await pos(B), a0 = await pos(A);
  const fired = await shoot(B, 'KeyZ', 0);
  const blue = await A.waitForFunction(() => { const s = window.__game.purple.shots.find((s) => s.kind === 0); if (!s || !s.stopped) return false; const near = window.__game.player.torsoPos.distanceTo(s.orb.group.position) < 0.9; if (!near) s.stopped = performance.now(); return near; /* (slow frames: game time lags behind the clock, so hold the shot) */ }, null, { timeout: 15000 }).then(() => true, () => false);
  const a9 = await pos(A), stop = await A.evaluate(() => { const s = window.__game.purple.shots[0]; return s ? [s.orb.group.position.x, s.orb.group.position.z] : [20, 11]; });
  check('Blue drags a nearby player into it', fired && blue && Math.hypot(a0[0] - stop[0], a0[1] - stop[1]) > 3 && Math.hypot(a9[0] - stop[0], a9[1] - stop[1]) < 1.2, `from ${a0.map((v) => v.toFixed(1))} to ${(await pos(A)).map((v) => v.toFixed(1))} charged ${fired} caught ${blue}`);
  check('Blue ends and lets go', await until(A, () => !window.__game.purple.shots.length && window.__game.player.knockT <= 0));
  // Red: hits Ann directly, and the blast also catches Cal beside her.
  await A.evaluate(() => { window.__knocks = 0; }); await C.evaluate(() => { window.__knocks = 0; });
  for (const p of [A, B, C]) await until(p, () => !window.__game.world.pits.length); // (Purple's trench has to close first, or Ann stands in it and Red meets its edge)
  await place(A, 20, 15); await place(C, 22.5, 15); await place(B, 20, 20); await A.waitForTimeout(1500);
  const a1 = await pos(A), c1 = await pos(C);
  // Ben keeps pointing his right hand at Ann's chest, or at an arm: [which, half, how far along]
  const aim = (at) => B.evaluate((at) => { const g = window.__game; clearInterval(window.__aim); window.__aim = setInterval(() => {
    const a = [...g.remotes.players.values()].find((r) => r.avatar._name === 'Ann')?.avatar, to = a?.torso.position.clone();
    if (!a) return; // (a very slow computer can lose sight of her for a moment)
    if (at) { const m = a.arms[at[0]][at[1]]; to.set(0, 0, at[2] * m.scale.z).applyQuaternion(m.quaternion).add(m.position); }
    to.sub(g.avatar.fingertip(1, 0.03, to.clone())); g.desktop.yaw = Math.atan2(-to.x, -to.z); g.desktop.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)); }, 10); }, at);
  await aim(null);
  await shoot(B, 'KeyX', 1);
  check('Red stays as small in flight as on the finger', await B.waitForFunction(() => { const s = window.__game.purple.shots.find((s) => s.kind === 1); return s && s.orb.group.visible && s.orb.group.scale.x < 0.08; }, null, { timeout: 15000, polling: 5 }).then(() => true, () => false));
  check('Red explodes on a player and reaches everyone near', await until(A, () => window.__knocks === 1) && await until(C, () => window.__knocks === 1));
  await A.waitForTimeout(1500);
  const a2 = await pos(A), c2 = await pos(C), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  check('without knockback: they only go limp for a moment', far(a1, a2) < 0.4 && far(c1, c2) < 0.4 && (await A.evaluate(() => window.__limp)) && (await C.evaluate(() => window.__limp)), `Ann ${far(a1, a2).toFixed(2)} m, Cal ${far(c1, c2).toFixed(2)} m`);
  const hurt = (p, name) => p.evaluate((name) => { const g = window.__game, a = name ? [...g.remotes.players.values()].find((r) => r.avatar._name === name).avatar : g.avatar; return [a._hurt, a.holes.length, a.holes[0]?.r, a.holes[0]?.o.toArray().map((v) => v.toFixed(2)).join('/'), a.gone.join('/'), a._walls[0]?.visible, a._open.filter((o) => o.bite).every((o) => o.mesh.material === o.bite)]; }, name);
  const mine = await hurt(A), seen = await hurt(C, 'Ann');
  check('a direct hit by Red leaves a round hole where it hit, but they live, for everyone', /^3,1,0.09,-?0.0\d\/-?0.\d\d\/-?0.\d\d,0\/0,true,true$/.test(mine.join()) && seen.join() === mine.join() && await A.evaluate(() => !window.__game.player.torn), `${mine} / ${seen}`);
  await A.evaluate(() => { window.__game.player.gore.healT = 0; });
  check('wounds heal step by step', await until(A, () => window.__game.avatar._hurt === 2 && !window.__game.avatar.wounds.inside[1].visible) && await until(C, () => [...window.__game.remotes.players.values()].some((r) => r.avatar._hurt === 2)));
  await A.evaluate(() => { window.__game.player.gore.healT = 0; });
  check('and the hole closes', await until(A, () => !window.__game.avatar.holes.length && window.__game.avatar.gone.join() === '0,0' && window.__game.avatar._open.every((o) => o.mesh.material === o.whole)) && await until(C, () => [...window.__game.remotes.players.values()].every((r) => !r.avatar.holes.length)));
  // An arm: only that arm
  await place(A, 20, 15); await place(C, 60, 60); await A.waitForTimeout(1500);
  await B.evaluate(() => { window.__game.purple.cooldown = [0, 0, 0]; }); await aim([0, 'upper', 0.6]); await shoot(B, 'KeyX', 1);
  const arm = (p) => until(p, () => { const g = window.__game, a = [g.avatar, ...[...g.remotes.players.values()].map((r) => r.avatar)].find((a) => a.gone[0] > 0); return a && a.gone.join() === '2,0' && !a.holes.length && a.cut[0] > 0.1 && a.cut[0] < 1 && a.arms[0].upper.visible && !a.arms[0].fore.visible && !a.handMeshes[0].visible; });
  check('Red on an arm cuts only that arm, where it hit, for everyone', await arm(A) && await arm(C) && await A.evaluate(() => { const g = window.__game; return !g.player.torn && g.player.lost(0) && !g.player.lost(1); }), String(await A.evaluate(() => [window.__game.player.gore.arms, window.__game.player.gore.cut, window.__game.player.gore.holes.length].join('|'))));
  await B.evaluate(() => { clearInterval(window.__aim); window.__game.desktop.yaw = window.__game.desktop.pitch = 0; });
  // Aimed at the ground it slides on, and doesn't jump over anyone, however few frames there are
  const skim = await C.evaluate(() => { const k = window.__game.purple, V = window.__game.player.headPos.constructor, out = [];
    for (const step of [0.2, 1.4, 3, 6]) for (let start = 0; start < step; start += step / 7) { const s = { kind: 2, origin: new V(0, 0.75, 0), dir: new V(0, -Math.sin(0.5), -Math.cos(0.5)) }, to = new V(0, 0.25, -5.5); let hit = false; for (let d = start; d < 12; d += step) hit ||= k._passes(s, d, d + step, to); out.push(hit); }
    return out.every(Boolean); });
  check('Purple aimed down never skips past anyone', skim);
  // Everything goes where the hand points, not where you look
  const ways = await C.evaluate(() => { const g = window.__game, p = g.player, was = p.hands.map((h) => h.quat.clone()), V = p.headPos.constructor, out = [], x = (d) => out.push(d.x > 0.99);
    for (const h of p.hands) h.quat.setFromAxisAngle(new V(0, 1, 0), -Math.PI / 2);
    const swap = (o, f, as, run) => { const real = o[f]; o[f] = as; run(); o[f] = real; };
    const send = g.net.sendShot; g.net.sendShot = () => {}; // (the others mustn't see these)
    for (const k of [0, 1, 2]) swap(g.purple, '_launch', (kind, o, d) => x(d), () => g.purple._fire(k));
    const look = new V(0, 0, -1).applyQuaternion(p.headQuat);
    swap(g.king, '_slash', (o, d) => out.push(d.dot(look) > 0.99), () => g.king._castSlash(0, 0)); // (except the King's slash: where you look)
    x(g.saiyan._aim(p, new V())); x(p.pointing(0, new V()));
    p.hands.forEach((h, i) => h.quat.copy(was[i])); g.net.sendShot = send; return out; });
  check('everything flies where the hand points', ways.length === 6 && ways.every(Boolean), String(ways));
  // Red on someone who's already badly hurt
  await A.evaluate(() => { const g = window.__game, p = g.player, t = p.torsoPos; g.gore.hit(g.remotes.locals[0], { wounds: 3 }); g.purple._explode({ met: { who: g.remotes.locals[0], on: { part: 0 } }, dist: 0, origin: t.clone(), dir: t.clone().set(0, 0, -1), kind: 1, owner: null }, { ...g.CONFIG.purple.red }); });
  check('whoever was badly hurt already does not survive Red', await A.evaluate(() => window.__game.player.torn && !(window.__game.gore._of(window.__game.player).wounds)));
  await until(A, () => !window.__game.player.torn);
  const b1 = await pos(B);
  check('the shooter stays put', Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) < 0.5);
  // ... and on a block (the grey wall at z -10)
  await B.evaluate(() => { const g = window.__game, V = g.player.headPos.clone(); g.purple.shots.length || g.purple._launch(1, V.clone().set(-6, 1, -5), V.clone().set(0, 0, -1), 'me'); window.__at = null; const e = g.purple._explode.bind(g.purple); g.purple._explode = (s, S) => { window.__at = s.origin.z - s.dist; e(s, S); }; });
  check('Red explodes on walls', await until(B, () => window.__at !== null && window.__at > -9.6 && window.__at < -8.5), String(await B.evaluate(() => window.__at)));
  check('the powers have no end date', forever.length > 0 && forever.every(Boolean));
  // But they can be given one
  await C.evaluate(() => { const g = window.__game; g.purple.cooldown = [0, 0, 0]; g.purple.until = Date.now() - 1; g.desktop.keys.add('KeyF'); });
  await C.waitForTimeout(2500);
  check('after the end date it no longer works', await C.evaluate(() => { const g = window.__game; return g.purple.charge.join() === '0,0' && !g.player.orbFlags && g.computer.api.getInfo().purpleDays === 0; }));
  require('fs').writeFileSync(__dirname + '/out/purple_computer.png', Buffer.from((await A.evaluate(() => window.__game.computer.canvas.toDataURL())).split(',')[1], 'base64'));
  // A look at it in flight
  await A.evaluate(() => { const g = window.__game; g.rig.position.set(10, 0, 20); g.desktop.yaw = 0; g.player.velocity.set(0, 0, 0); g.purple._launch(2, g.player.headPos.clone().add({ x: 0, y: 0, z: -2 }), g.player.velocity.clone().set(0, 0, -1), 'me'); g.purple.shots.at(-1).start += 300; });
  await A.waitForTimeout(500);
  await A.screenshot({ path: __dirname + '/out/purple_shot.png' });
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
