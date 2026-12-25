// Shadow Ninja Gorilla: the Spiral Orb, the Smoke Bomb and holding on to walls; what each does to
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
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=ninja');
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
  for (const p of [A, B]) await p.evaluate(() => { const g = window.__game; g.gore.luck = 0; g.herd.chance = 0; g.computer.api.setPowers(true); });
  await B.evaluate(() => { const g = window.__game; g.computer.api.setFighter('ninja'); window.puffs = []; const s = g.ninja._smoke.bind(g.ninja); g.ninja._smoke = (at, back) => { window.puffs.push(back ? 'back' : 'away'); s(at, back); }; });
  await A.evaluate(() => { const g = window.__game; window.puffs = []; const s = g.ninja._smoke.bind(g.ninja); g.ninja._smoke = (at, back) => { window.puffs.push(back ? 'back' : 'away'); s(at, back); }; window.ben = () => [...g.remotes.players.values()].find((r) => r.avatar._name === 'Ben'); });
  await place(A, 20, 5); await place(B, 20, 14);

  // ---------- Spiral Orb ----------
  await key(B, 'KeyX', true);
  check('holding one grip forms a ball on that hand', await until(B, () => window.__game.ninja.orb?.i === 1));
  check('others see it', await until(A, () => { const v = window.__game.ninja.views.get(window.ben()); return v?.i === 1 && v.size > 0.9; }));
  // Which way the palm faces comes from the hand that is drawn, not from js/ninja.js
  const palm = (p, me) => p.evaluate((me) => { const g = window.__game, who = me ? g.remotes.locals[0] : window.ben(), v = g.ninja.views.get(who), hand = who.avatar.handMeshes[v.i].getObjectByProperty('isSkinnedMesh', true); hand.updateWorldMatrix(true, false); const at = hand.worldToLocal(v.at.clone()), r = v.view.group.scale.x; return [Math.abs(at.x) < 0.02 && Math.abs(at.z) < 0.05 && at.y < 0, -at.y - r - 0.046]; }, me);
  await B.waitForTimeout(600);
  const inPalm = [await palm(B, true), await palm(A, false)];
  await key(B, 'KeyX', false); await until(B, () => !window.__game.ninja.views.size); await key(B, 'KeyZ', true); await until(B, () => window.__game.ninja.orb?.i === 0 && window.__game.ninja.views.size && [...window.__game.ninja.views.values()][0].size === 1);
  inPalm.push(await palm(B, true)); await key(B, 'KeyZ', false); await until(B, () => !window.__game.ninja.views.size); await key(B, 'KeyX', true); await until(B, () => window.__game.ninja.orb?.i === 1 && window.__game.ninja.orb.age > 0.6);
  check('it rests in the palm, of either hand, for everyone', inPalm.every(([ok, gap]) => ok && Math.abs(gap) < 0.015), JSON.stringify(inPalm));
  await key(B, 'KeyZ', true); await B.waitForTimeout(900);
  check('only one at a time: the other grip adds nothing', await B.evaluate(() => { const n = window.__game.ninja; return n.orb?.i === 1 && n.views.size === 1 && n.left === 0; }));
  await key(B, 'KeyZ', false);
  // The other hand shaken up and down, then in circles, in the same time
  const move = (circles) => B.evaluate(async (circles) => {
    const g = window.__game, up = g.desktop.update.bind(g.desktop), o = g.ninja.orb, was = o.power; let a = 0, n = 0;
    await new Promise((done) => { g.desktop.update = (dt) => { const r = up(dt), c = r.hands[1]; a += dt * 12; const L = c.clone(); if (circles) L.add({ x: 0.2 * Math.cos(a), y: -0.08 + 0.2 * Math.sin(a), z: 0 }); else L.add({ x: -0.2, y: 0.2 * Math.sin(a), z: 0 }); n += dt; if (n > 1.4) done(); return { ...r, hands: [L, c] }; }; });
    g.desktop.update = up;
    return g.ninja.orb ? g.ninja.orb.power - was : -1;
  }, circles);
  const shaken = await move(false), circled = await move(true);
  check('the other hand going around it makes it stronger, shaking it does not', circled > 0.25 && shaken < circled * 0.3 && shaken >= 0, `${shaken.toFixed(2)} ${circled.toFixed(2)}`);
  check('others see how strong it is', await until(A, () => window.__game.ninja.views.get(window.ben())?.power > 0.2));
  await key(B, 'KeyX', false);
  check('letting go of the grip makes it fade', await until(B, () => !window.__game.ninja.orb && !window.__game.ninja.views.size) && await until(A, () => !window.__game.ninja.views.size));

  // Driven into Ann
  const drive = async (power) => {
    await A.evaluate(() => { const g = window.__game; g.gore.clean(g.player); });
    await place(A, 20, 5); await place(B, 20, 7.5, -0.1);
    await until(B, () => window.__game.ninja.cooldown.orb === 0 && !window.__game.ninja._spent);
    await key(B, 'KeyX', true); await until(B, () => window.__game.ninja.orb?.age > 0.5);
    await B.evaluate((v) => { window.__game.ninja.orb.power = v; }, power);
    await B.waitForTimeout(250); // (the host has to have heard how strong it is)
    await A.evaluate(() => { const g = window.__game; window.hits = []; window.fastest = 0; const h = g.gore.hit.bind(g.gore); window.unhook = () => { g.gore.hit = h; }; g.gore.hit = (who, hit) => { window.hits.push({ torn: !!hit.torn, wounds: hit.wounds, bite: !!hit.bite }); h(who, hit); }; });
    await B.evaluate(() => { window.__game.player.velocity.set(0, 1.5, -6); });
    const hit = await until(A, () => window.hits.length > 0, null, 15000);
    const moved = await until(A, () => window.__game.player.torn || window.__game.player.torsoPos.z < 3.5, null, 8000);
    const r = await A.evaluate(() => { window.unhook(); return window.hits; }); await key(B, 'KeyX', false);
    return { hit, moved, r, orb: await B.evaluate(() => !!window.__game.ninja.orb) };
  };
  const weak = await drive(0.2);
  check('a weak one wounds and throws them', weak.hit && weak.moved && weak.r.length === 1 && !weak.r[0].torn && weak.r[0].wounds === 1 && !weak.orb, JSON.stringify(weak));
  const mid = await drive(0.6);
  check('a stronger one wounds more', mid.hit && mid.moved && !mid.r[0].torn && mid.r[0].wounds === 2, JSON.stringify(mid));
  const full = await drive(1);
  check('a full one goes right through them', full.hit && full.r[0].torn && full.r[0].bite, JSON.stringify(full));
  await until(A, () => !window.__game.player.torn);

  // The host doesn't believe a stronger ball than the one it saw
  await B.waitForTimeout(1300);
  const lied = await A.evaluate(() => { window.got = 0; const n = window.__game.ninja, r = n.receive.bind(n); n.receive = (...a) => { window.got++; r(...a); }; return true; });
  await B.evaluate(() => { const g = window.__game, p = g.player.torsoPos; g.net.sendShot(16, p.toArray(), [0, 0, -1], 100); });
  await B.waitForTimeout(700);
  check('a burst without a ball is ignored', lied && await A.evaluate(() => window.got === 0));

  // Blocks: the pillar
  const pillar = () => B.evaluate(() => { const g = window.__game, b = window.block ??= g.world.boxes.find((b) => b.breakable && b.max.y > 5); return { there: g.world.boxes.includes(b), cuts: b.cuts?.length ?? 0 }; });
  const ram = async (power) => { await B.evaluate((v) => { const g = window.__game, b = window.block; g.ninja._burst('me', g.player.torsoPos.clone().set((b.min.x + b.max.x) / 2, 1.5, b.max.z), g.player.torsoPos.clone().set(0, 0, -1), v); }, power); return pillar(); };
  await pillar(); const drilled = await ram(0.5), gone = await ram(1);
  check('it drills into blocks, and a full one shatters them', drilled.there && drilled.cuts === 1 && !gone.there, JSON.stringify([drilled, gone]));

  // ---------- Smoke Bomb ----------
  await place(A, 20, 5); await place(B, 20, 10);
  for (const p of [A, B]) await p.evaluate(() => { window.puffs.length = 0; });
  await until(B, () => !window.__game.ninja._spent);
  await B.evaluate(() => { const k = window.__game.desktop.keys; k.add('KeyZ'); k.add('KeyX'); });
  check('both grips at once: a cloud of smoke, and no ball', await until(B, () => window.__game.ninja.left > 0 && window.puffs.join() === 'away' && !window.__game.ninja.orb));
  check('nobody can see them, name and all', await until(A, () => window.puffs.join() === 'away' && !window.ben().avatar.root.visible));
  check('a log is left where they were, for everyone', await until(B, () => window.__game.ninja.logs.length === 1) && await until(A, () => window.__game.ninja.logs[0]?.rest >= 0.6, null, 15000) && await A.evaluate(() => { const l = window.__game.ninja.logs[0], p = l.mesh.position; return Math.hypot(p.x - 20, p.z - 10) < 1.5 && Math.abs(p.y - 0.13) < 0.06 && l.hits > 0; }), await A.evaluate(() => JSON.stringify([window.__game.ninja.logs[0]?.mesh.position.toArray(), window.__game.ninja.logs[0]?.hits])));
  check('they still faintly see their own hands', await B.evaluate(() => { const g = window.__game, m = g.ninja.ghosts[1]; return !g.avatar.root.visible && m.visible && g.player.torsoPos.clone().setFromMatrixPosition(m.matrixWorld).distanceTo(g.player.hands[1].view) < 0.3; }));
  check('NPCs cannot see them either', await A.evaluate(() => { const g = window.__game, s = window.ben().state, near = (v) => { const was = s.vanished; s.vanished = v; const r = g.herd.someoneNear({ torsoPos: s.torsoPos }, 1) === s; s.vanished = was; return r; }; return s.vanished && !near(true) && near(false); }));
  await B.evaluate(() => { const k = window.__game.desktop.keys; k.delete('KeyZ'); k.delete('KeyX'); });
  const time = await B.evaluate(async () => { const n = window.__game.ninja, l = n.left; return [window.__game.CONFIG.ninja.smoke.time, l]; });
  check('it lasts five seconds, then they are back in another cloud', time[0] === 5 && time[1] <= 5 && await until(B, () => window.__game.ninja.left === 0 && window.puffs.join() === 'away,back' && window.__game.avatar.root.visible) && await until(A, () => window.puffs.join() === 'away,back' && window.ben().avatar.root.visible));

  check('the log goes up in smoke later, and coming back leaves none', await until(A, () => !window.__game.ninja.logs.length) && await until(B, () => !window.__game.ninja.logs.length));

  // ---------- Wall Cling ----------
  // Hands put in front of the slippery wall, then against it (its side at the front is at z = -9.5)
  const wall = (fighter) => B.evaluate(async (fighter) => {
    const g = window.__game, P = g.player, wait = (n) => new Promise((r) => { let k = 0; const f = () => (++k > n ? r() : requestAnimationFrame(f)); f(); });
    g.computer.api.setFighter(fighter); g.desktop.yaw = 0; g.desktop.pitch = 0;
    window.up ??= g.desktop.update.bind(g.desktop); const V = (x, y, z) => P.headPos.clone().set(x, y, z);
    window.L = [V(-0.15, 1.6, -0.2), V(0.15, 1.6, -0.2)]; g.desktop.update = (dt) => ({ ...window.up(dt), hands: window.L.map((v) => v.clone()) });
    g.rig.position.set(-6, 1.5, -8.85); P.lastRigPos.copy(g.rig.position); P.velocity.set(0, 0, 0); P.resetHands(); await wait(3);
    for (const v of window.L) v.z = -0.7;
    await wait(4); window.y0 = g.rig.position.y; await wait(40);
    return { fell: window.y0 - g.rig.position.y, stuck: P.hands.map((h) => h.stuck) };
  }, fighter);
  const other = await wall('king');
  check('other fighters slide off a wall, as ever', other.fell > 0.5 && !other.stuck[0] && !other.stuck[1], JSON.stringify(other));
  const cling = await wall('ninja');
  check('the ninja stays on it', Math.abs(cling.fell) < 0.05 && cling.stuck.every(Boolean), JSON.stringify(cling));
  const climb = await B.evaluate(async () => {
    const g = window.__game, P = g.player, wait = (n) => new Promise((r) => { let k = 0; const f = () => (++k > n ? r() : requestAnimationFrame(f)); f(); }), y = g.rig.position.y, out = {};
    for (let k = 0; k < 15; k++) { for (const v of window.L) v.y -= 0.03; await wait(1); }
    await wait(5); out.up = g.rig.position.y - y;
    window.L[0].z = -0.2; await wait(6); out.one = P.hands.map((h) => h.stuck); out.held = g.rig.position.y - y;
    window.L[1].z = -0.2; await wait(30); out.none = P.hands.map((h) => h.stuck); out.fell = g.rig.position.y - y;
    return out;
  });
  check('pulling down climbs, and one hand is enough to hang on', climb.up > 0.3 && !climb.one[0] && climb.one[1] && Math.abs(climb.held - climb.up) < 0.12, JSON.stringify(climb));
  check('pulling both off quickly lets go', !climb.none[0] && !climb.none[1] && climb.fell < climb.up - 0.3);
  await wall('ninja');
  const pushed = await B.evaluate(async () => { const g = window.__game, P = g.player, f = () => new Promise(requestAnimationFrame), z = g.rig.position.z; for (let k = 0; k < 7; k++) { for (const v of window.L) v.z -= 0.09; await f(); } for (let k = 0; k < 30; k++) await f(); return { away: g.rig.position.z - z, stuck: P.hands.some((h) => h.stuck) }; });
  check('pushing off hard jumps away from it', pushed.away > 0.7 && !pushed.stuck, JSON.stringify(pushed));
  await B.evaluate(() => { window.__game.desktop.update = window.up; });

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
