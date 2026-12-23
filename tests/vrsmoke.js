const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const S = __dirname + '/';
require('fs').mkdirSync(S + 'out', { recursive: true });
const IWER = fs.readFileSync(require.resolve('iwer/build/iwer.js'), 'utf8');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 800, height: 400 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/peerjs|WebSocket|ERR_|net::/.test(t)) errs.push(t); });
  await p.addInitScript(IWER + `;window.__xr = new IWER.XRDevice(IWER.metaQuest3); window.__xr.installRuntime({ forceInstall: true }); window.__xr.position.set(0, 1.2, 0);`);
  await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=vs' + Date.now() % 1000);
  await p.addStyleTag({ content: '#panel{display:none}' });
  await p.waitForTimeout(2500);
  check('no portal gun in the game', await p.evaluate(() => !('portalGun' in __game)));
  await p.click('#vr');
  await p.waitForFunction(() => document.querySelector('#vr').textContent === 'Exit VR', null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1500);
  check('enters VR', await p.evaluate(() => document.querySelector('#vr').textContent === 'Exit VR'));
  const t = await p.evaluate(() => __game.player.hands.map(h => h.tracked));
  check('both hands tracked', t[0] && t[1]);
  await p.evaluate(() => { __xr.controllers.right.updateButtonValue('trigger', 1); __xr.controllers.left.updateButtonValue('squeeze', 1); });
  await p.waitForTimeout(500);
  const c = await p.evaluate(() => __game.player.hands.map(h => h.curl.slice()));
  check('trigger curls the index finger, grip the middle', c[1][0] > 0.9 && c[0][1] > 0.9, JSON.stringify(c));
  // The drawn hand points where the controller points, and is where the controller is.
  await p.evaluate(() => { const c = __xr.controllers; c.left.position.set(-0.25, 1.1, -0.3); c.right.position.set(0.25, 1.1, -0.3); c.right.quaternion.set(0.2, -0.15, 0.1, 0.96).normalize?.(); });
  await p.waitForTimeout(900);
  const fit = await p.evaluate(() => [0, 1].map((i) => {
    const V = __game.player.headPos.constructor, h = __game.player.hands[i], aim = __game.xrInput._aims[i], grip = __game.xrInput._grips[i];
    const f = new V(0, 0, -1).applyQuaternion(h.quat), a = new V(0, 0, -1).applyQuaternion(aim.quaternion).applyQuaternion(__game.rig.quaternion);
    return [f.angleTo(a) * 57.3, h.view.distanceTo(grip.getWorldPosition(new V())), h.touching];
  }));
  check('hands point where the controllers point, right where they are', fit.every(([deg, m]) => deg < 1 && m < 0.04), JSON.stringify(fit));
  await p.evaluate(() => { __xr.controllers.right.quaternion.set(0, 0, 0, 1); });
  const until = (f) => p.waitForFunction(f, null, { timeout: 20000 }).then(() => true, () => false);
  // Buttons and stick
  const yaw = () => p.evaluate(() => 2 * Math.atan2(__game.rig.quaternion.y, __game.rig.quaternion.w));
  const right = (fn, ...a) => p.evaluate(([f, a]) => __xr.controllers.right[f](...a), [fn, a]);
  const y0 = await yaw();
  await right('updateAxes', 'thumbstick', 1, 0); await p.waitForTimeout(700);
  const y1 = await yaw();
  await right('updateAxes', 'thumbstick', 0, 0); await p.waitForTimeout(300);
  check('right stick snap-turns once', Math.abs(y0 - y1 - Math.PI / 4) < 0.01, `${y0} -> ${y1}`);
  await p.evaluate(() => { __game.rig.position.x += 20; });
  await right('updateButtonValue', 'b-button', 1); await p.waitForTimeout(3000);
  const early = await p.evaluate(() => Math.abs(__game.rig.position.x) < 6);
  const back = await until(() => Math.abs(__game.rig.position.x) < 6); await right('updateButtonValue', 'b-button', 0);
  check('B respawns, but only when held for five seconds', !early && back);
  await p.evaluate(() => { __xr.controllers.left.position.set(-0.2, 0.9, -0.35); __xr.controllers.right.position.set(0.2, 0.9, -0.35); });
  await p.waitForTimeout(600);
  await p.screenshot({ path: S + 'out/vr_smoke.png' });
  // The powers with real controllers: grip charges, trigger fires.
  const hands = (x, z) => p.evaluate(([x, z]) => { __xr.controllers.left.position.set(-x, 1.1, z); __xr.controllers.right.position.set(x, 1.1, z); }, [x, z]);
  const set = async (what, l, r) => { await p.evaluate(([w, l, r]) => { __xr.controllers.left.updateButtonValue(w, l); __xr.controllers.right.updateButtonValue(w, r); }, [what, l, r]); await p.waitForTimeout(400); };
  const fired = () => p.evaluate(() => __game.purple.cooldown.map((c) => c > 0).join());
  await p.evaluate(() => { __game.purple.until = Date.now() + 1e6; });
  await set('trigger', 0, 0); await hands(0.3, -0.25);
  await set('squeeze', 1, 1); await p.waitForTimeout(1500);
  check('powers are off until switched on', await p.evaluate(() => !__game.purple.enabled && __game.purple.charge.join() === '0,0'));
  await p.evaluate(() => { __game.purple.enabled = true; });
  const full = () => until(() => __game.purple.charge.every((c) => c === 1));
  check('grips charge both orbs', await full());
  await hands(0.3, -0.6); await p.waitForTimeout(400);
  check('nothing fires without a trigger', await fired() === 'false,false,false');
  await set('trigger', 0, 1);
  check('the right trigger fires only Red', await fired() === 'false,true,false', await fired());
  await set('trigger', 1, 0);
  check('the left trigger fires only Blue', await fired() === 'true,true,false', await fired());
  await set('trigger', 0, 0);
  await p.evaluate(() => { __game.purple.cooldown = [0, 0, 0]; }); await full();
  await hands(0.08, -0.4);
  check('hands together merge them', await until(() => __game.purple.merged === 1));
  await hands(0.45, -0.3); await set('squeeze', 0, 1);
  check('Purple sticks to the right index finger, with the left hand free', await p.evaluate(() => {
    const g = __game, V = g.player.headPos.constructor, orb = g.purple.orbs.get('me').orbs[2].group;
    return g.purple.merged === 1 && orb.visible && orb.position.distanceTo(g.avatar.fingertip(1, 0, new V())) < 0.16;
  }));
  await set('trigger', 1, 0);
  check('the left trigger does not fire Purple', await fired() === 'false,false,false' && await p.evaluate(() => __game.purple.merged === 1));
  await set('trigger', 0, 1);
  check('the right trigger alone fires Purple', await p.evaluate(() => __game.purple.cooldown[2] > 0 && __game.purple.shots.some((s) => s.kind === 2)));

  // Domain expansion: A + grip on the right hand
  await set('trigger', 0, 0); await set('squeeze', 0, 0);
  const a = (v) => p.evaluate((v) => __xr.controllers.right.updateButtonValue('a-button', v), v);
  await p.evaluate(() => { __game.purple.cooldown = [0, 0, 0]; });
  await a(1); await p.waitForTimeout(500);
  check('A alone does not start the domain, and curls the thumb in', await until(() => {
    const g = __game, [base, , , , yaw] = g.avatar.handMeshes[1].userData.joints[2];
    return g.domain.charge === 0 && g.player.hands[1].curl[2] === 1 && Math.sign(yaw) !== Math.sign(base.rotation.y);
  }));
  await a(0); await p.waitForTimeout(400);
  await set('squeeze', 0, 1); await a(1);
  const began = await until(() => __game.domain.charge > 0.05);
  await p.evaluate(() => { __game.domain.charge = Math.max(__game.domain.charge, 0.9); }); // (domaintest times the full five seconds)
  const open = began && await until(() => __game.domain.spheres.length === 1 && __game.domain.spheres[0].radius > 8.9);
  check('A + grip held opens the domain, without charging Red', open && await p.evaluate(() => __game.purple.charge[1] === 0 && !__game.player.frozen));
  await p.waitForTimeout(700); await p.screenshot({ path: S + 'out/vr_domain.png' });
  await a(0); await set('squeeze', 0, 0);

  // King of Capuchins: swing a hand with its grip held; and his domain needs both hands.
  await p.evaluate(() => { const g = __game; g.computer.api.setFighter('king'); for (const s of g.domain.spheres) s.start -= 60000; g.domain.cooldown = 0; });
  await until(() => __game.domain.spheres.length === 0);
  await hands(0.35, -0.35); await set('squeeze', 0, 1);
  await p.evaluate(() => { window.__casts = []; const k = __game.king, c = k._castSlash.bind(k); k._castSlash = (i, t) => { window.__casts.push([i, t]); c(i, t); }; });
  await p.evaluate(() => new Promise((done) => { const c = __xr.controllers.right, t0 = performance.now(); const go = () => { const t = Math.min(1, (performance.now() - t0) / 250); c.position.set(0.45 - 0.8 * t, 1.3 - 0.2 * t, -0.4); t < 1 ? setTimeout(go, 8) : done(); }; go(); }));
  const cast = await until(() => window.__casts.length > 0);
  check('swinging a hand with its grip held sends a slash', cast && await p.evaluate(() => window.__casts.length === 1 && window.__casts[0][0] === 1), JSON.stringify(await p.evaluate(() => window.__casts)));
  await hands(0.35, -0.35); await a(1); await p.waitForTimeout(900);
  const one = await p.evaluate(() => __game.domain.charge);
  await set('squeeze', 1, 1); await p.evaluate(() => __xr.controllers.left.updateButtonValue('x-button', 1));
  const two = await until(() => __game.king.domainCharge > 0.05);
  await p.evaluate(() => { __game.domain.charge = Math.max(__game.domain.charge, 0.9); });
  check('Malevolent Shrine needs grip + X and grip + A', one === 0 && two && await until(() => __game.domain.spheres[0]?.kind === 6 && __game.domain.spheres[0].radius > 9.9), `${one} ${two}`);
  await p.waitForTimeout(700); await p.screenshot({ path: S + 'out/vr_shrine.png' });
  await a(0); await p.evaluate(() => __xr.controllers.left.updateButtonValue('x-button', 0)); await set('squeeze', 0, 0);
  // One Hit Kill: grip + trigger is a fist; hold it, then punch forward.
  await p.evaluate(() => { const g = __game; g.computer.api.setFighter('onehit'); for (const s of g.domain.spheres) s.start -= 60000; });
  await until(() => __game.domain.spheres.length === 0);
  await hands(0.3, -0.15); await set('squeeze', 0, 1); await p.waitForTimeout(500);
  const half = await p.evaluate(() => __game.hero.time[1]);
  await set('trigger', 0, 1);
  const fist = await until(() => __game.hero.time[1] > 0.2);
  await p.evaluate(() => { __game.hero.time[1] = 15; window.__punch = null; const h = __game.hero, l = h._land.bind(h); h._land = (s, o, d, w) => { window.__punch = [s, d.dot(d.clone().set(0, 0, -1).applyQuaternion(__game.player.headQuat))]; l(s, o, d, w); }; });
  await until(() => __game.hero.stage[1] === 3); await p.waitForTimeout(500);
  await p.evaluate(() => new Promise((done) => { const c = __xr.controllers.right, t0 = performance.now(); const go = () => { const t = Math.min(1, (performance.now() - t0) / 160); c.position.set(0.3 - 0.1 * t, 1.1 + 0.1 * t, -0.15 - 0.65 * t); t < 1 ? setTimeout(go, 8) : done(); }; go(); }));
  const punched = await until(() => window.__punch);
  check('grip + trigger charges a fist, and punching lets it go', half === 0 && fist && punched && await p.evaluate(() => window.__punch[0] === 3 && window.__punch[1] > 0.8), JSON.stringify(await p.evaluate(() => window.__punch)));
  await p.waitForTimeout(500); await p.screenshot({ path: S + 'out/vr_punch.png' });
  await set('trigger', 0, 0); await set('squeeze', 0, 0);
  // Super Saiyan Gorilla: hands together + grips and triggers, a hand at the head + grip, and A twice
  await p.evaluate(() => { const g = __game; g.computer.api.setFighter('saiyan'); g.rig.position.set(15, 0, 15); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); });
  // None of these is enough: triggers only, grips only, one hand without its trigger, A and X, or hands apart
  const grows = async () => { await p.waitForTimeout(600); return p.evaluate(() => __game.saiyan.charge > 0 || __game.saiyan.beams.length > 0); }, less = [];
  await hands(0.09, -0.35); await p.waitForTimeout(500); await set('trigger', 1, 1); less.push(await grows());
  await set('trigger', 0, 0); await set('squeeze', 1, 1); less.push(await grows());
  await set('trigger', 1, 0); less.push(await grows()); await set('trigger', 0, 0); await set('squeeze', 0, 0);
  const ax = (v) => p.evaluate((v) => { __xr.controllers.left.updateButtonValue('x-button', v); __xr.controllers.right.updateButtonValue('a-button', v); }, v);
  await ax(1); less.push(await grows()); await ax(0);
  await hands(0.4, -0.35); await p.waitForTimeout(500); await set('squeeze', 1, 1); await set('trigger', 1, 1); less.push(await grows());
  await hands(0.09, -0.35);
  const brim = await until(() => __game.saiyan.charge === 1), waits = await p.waitForTimeout(500).then(() => p.evaluate(() => __game.saiyan.charge === 1 && !__game.saiyan.beams.length));
  await set('trigger', 0, 0); const half2 = await p.evaluate(() => __game.saiyan.charge === 1 && !__game.saiyan.beams.length);
  await p.evaluate(() => { for (const c of [__xr.controllers.left, __xr.controllers.right]) c.updateButtonValue('squeeze', 0); });
  check('squeezing both hands together charges a Kamehameha, opening both fires it, less does not', brim && waits && half2 && await until(() => __game.saiyan.beams.length === 1 && __game.saiyan.beams[0].len > 3) && !less.some(Boolean), String(less));
  await p.waitForTimeout(300); await p.screenshot({ path: S + 'out/vr_kame.png' });
  await hands(0.4, -0.35);
  check('moving your hands apart ends it', await p.waitForFunction(() => __game.saiyan.beams.every((b) => b.over && b.time < 4), null, { timeout: 20000 }).then(() => true, () => false));
  await until(() => !__game.saiyan.beams.length);
  const head = await p.evaluate(() => { const h = __xr.position, c = __xr.controllers.right; __xr.quaternion.set(-0.1, 0, 0, 0.995); c.position.set(h.x + 0.15, h.y, h.z + 0.02); return __game.player.torsoPos.toArray(); });
  const marked = await until(() => __game.saiyan.spot && __game.saiyan.mark.group.visible);
  const goal = marked && await p.evaluate(() => __game.saiyan.spot.toArray());
  await set('squeeze', 0, 1);
  const moved = await until(() => __game.saiyan._ported);
  await until(() => __game.saiyan.cooldown.port === 0); await p.waitForTimeout(800); // (still holding)
  const now = await p.evaluate(() => __game.player.torsoPos.toArray());
  check('a hand at your head marks the spot you look at, and gripping takes you there', marked && moved && Math.hypot(now[0] - goal[0], now[2] - goal[2]) < 1 && Math.hypot(now[0] - head[0], now[2] - head[2]) > 1, JSON.stringify([head, goal, now].map((v) => v && v.map((x) => +x.toFixed(1)))));
  await p.evaluate(() => __xr.quaternion.set(0, 0, 0, 1));
  await set('squeeze', 0, 0); await hands(0.3, -0.3); await p.waitForTimeout(400);
  await a(1); await p.waitForTimeout(80); await a(0); await p.waitForTimeout(700);
  const single = await p.evaluate(() => __game.saiyan.flying);
  // (both presses from inside the page, or this slow computer makes them too far apart)
  await p.evaluate(async () => { const c = __xr.controllers.right, w = (ms) => new Promise((r) => setTimeout(r, ms)), seen = async (v) => { const t = performance.now(); while (!!__game.xrInput._held[1][4] !== v && performance.now() - t < 3000) await w(4); }; for (let i = 0; i < 2; i++) { c.updateButtonValue('a-button', 1); await seen(true); c.updateButtonValue('a-button', 0); await seen(false); } });
  check('A twice makes you fly, once does not', !single && await until(() => __game.saiyan.flying && !__game.player.grounded && __game.player.torsoPos.y > 0.5));

  // The left stick: a quick click mutes, holding it heals
  const stick = (v) => p.evaluate((v) => __xr.controllers.left.updateButtonValue('thumbstick', v), v);
  await p.evaluate(() => { const g = __game, a = g.xrInput.actions; g.gore.luck = 0; window.mutes = 0; a.toggleMute = () => { window.mutes++; }; g.gore.hit(g.remotes.locals[0], { wounds: 1 }); });
  // (from inside the page: this computer is too slow for a quick click from here)
  await p.evaluate(async () => { const c = __xr.controllers.left, seen = async (v) => { while (!!__game.xrInput._held[0][3] !== v) await new Promise((r) => setTimeout(r, 4)); }, now = performance.now.bind(performance); const t = now(); performance.now = () => t; c.updateButtonValue('thumbstick', 1); await seen(true); c.updateButtonValue('thumbstick', 0); await seen(false); performance.now = now; });
  const quick = await p.evaluate(() => window.mutes === 1 && __game.player.gore.wounds === 1);
  await stick(1);
  const healed = await until(() => __game.player.gore.wounds === 0);
  await stick(0); await p.waitForTimeout(400);
  check('a quick click of the left stick mutes, holding it heals', quick && healed && await p.evaluate(() => window.mutes === 1));

  // Slingshot Simian: X grabs and flings, a fist at the mouth blows up
  await p.evaluate(() => { const g = __game; g.saiyan.toggleFlight(); g.computer.api.setFighter('simian'); g.rig.position.set(15, 0, 15); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); __xr.controllers.left.quaternion.set(-0.04, 0, 0, 0.9992); /* (it goes where the hand points) */ });
  await p.waitForTimeout(500);
  const from = await p.evaluate(() => __game.player.torsoPos.toArray());
  const x = (v) => p.evaluate((v) => __xr.controllers.left.updateButtonValue('x-button', v), v);
  await x(1);
  const grabbed = await until(() => __game.simian.arms[0]?.i === 0 && __game.simian.arms[0].held > 0.8);
  await x(0);
  check('X sends the left hand out, and letting go flings you after it', grabbed && await p.waitForFunction((o) => Math.hypot(__game.player.torsoPos.x - o[0], __game.player.torsoPos.z - o[2]) > 3, from, { timeout: 20000 }).then(() => true, () => false));
  await p.evaluate(() => { __xr.quaternion.set(0, 0, 0, 1); const h = __xr.position; __xr.controllers.right.position.set(h.x, h.y - 0.05, h.z - 0.15); });
  await until(() => !__game.simian.arms.length);
  await set('trigger', 0, 1); await set('squeeze', 0, 1);
  const grown = await until(() => __game.simian.big?.i === 1);
  await set('trigger', 0, 0); await set('squeeze', 0, 0);
  // (swung from inside the page: this computer is too slow to move a hand smoothly from here)
  await p.evaluate(async () => { const g = __game.simian, c = __xr.controllers.right.position, h = __xr.position, s = g._slam.bind(g), f = () => new Promise((r) => requestAnimationFrame(r)); window.slams = 0; g._slam = (...a) => { window.slams++; s(...a); }; if (g.big) g.big.left = 60; c.set(h.x + 0.2, h.y + 0.3, h.z - 0.15); for (let i = 0; i < 12; i++) await f(); for (let i = 1; i <= 8; i++) { await f(); c.set(h.x + 0.2, h.y + 0.3 - i * 0.12, h.z - 0.15 - i * 0.04); } });
  check('a fist at your mouth blows up, stays with your hand open, and smashes the ground', grown && await until(() => __game.simian.big && window.slams > 0));
  await p.evaluate(() => { if (__game.simian.big) __game.simian.big.left = 0; });
  await set('trigger', 0, 0); await set('squeeze', 0, 0);

  // Shadow Ninja Gorilla: one grip and a hand circling around it, both grips
  await p.evaluate(() => { const g = __game; g.computer.api.setFighter('ninja'); const h = __xr.position; __xr.controllers.right.position.set(h.x + 0.15, h.y - 0.3, h.z - 0.35); __xr.controllers.left.position.set(h.x - 0.15, h.y - 0.3, h.z - 0.35); });
  await p.waitForTimeout(400); await set('squeeze', 0, 1);
  const formed = await until(() => __game.ninja.orb?.i === 1);
  await p.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(r)), c = __xr.controllers.left.position, o = c.clone(), t = performance.now(); let a = 0; while (__game.ninja.orb && __game.ninja.orb.power < 1 && performance.now() - t < 40000) { a += 0.45; c.set(o.x + 0.3 + 0.18 * Math.cos(a), o.y - 0.1 + 0.18 * Math.sin(a), o.z); await f(); } window.fed = __game.ninja.orb?.power; c.copy(o); });
  check('one grip forms a ball, and circling the other controller around it fills it', formed && await p.evaluate(() => window.fed === 1), String(await p.evaluate(() => window.fed)));
  await set('squeeze', 0, 0); await until(() => !__game.ninja.orb && __game.player.hands[1].curl[1] < 0.3);
  await p.evaluate(() => { for (const c of Object.values(__xr.controllers)) c.updateButtonValue('squeeze', 1); });
  check('both grips at once make you vanish', await until(() => __game.player.vanished && !__game.ninja.orb && !__game.avatar.root.visible));
  await p.evaluate(() => { for (const c of Object.values(__xr.controllers)) c.updateButtonValue('squeeze', 0); });

  await p.evaluate(() => document.querySelector('#vr').click()); // (the emulator's canvas covers it)
  await p.waitForFunction(() => document.querySelector('#vr').textContent === 'Enter VR', null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(500);
  const cam = await p.evaluate(() => { const c = __game.camera, m = c.projectionMatrix.elements; return [c.fov, m[8], m[5] / m[0]]; });
  check('leaving VR restores the normal view', cam[0] === 75 && cam[1] === 0 && Math.abs(cam[2] - 2) < 0.01, JSON.stringify(cam));
  await p.evaluate(() => { navigator.xr.requestSession = () => Promise.reject(new Error('nope')); });
  await p.evaluate(() => document.querySelector('#vr').click()); // (the emulator's canvas covers it) await p.waitForTimeout(300);
  check('a failed VR start says so and can be retried', await p.evaluate(() => /try again/.test(document.querySelector('#vr').textContent) && !document.querySelector('#vr').disabled));
  check('no errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
