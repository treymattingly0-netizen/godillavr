// Picking things up (js/hold.js): parts of bodies, meat, rocks, the log; throwing, taking, tearing off; and that others see it.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, x, w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.stack.slice(0, 300)));
    p.on('console', (m) => { if (/shader|program/i.test(m.text()) && m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=hold');
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    await p.addStyleTag({ content: '#panel,#vr{display:none}' });
    await p.evaluate((x) => {
      const g = window.__game, up = g.desktop.update.bind(g.desktop);
      g.rig.position.set(x, 0, 20); g.player.lastRigPos?.copy(g.rig.position); g.player.resetHands();
      // Hands anywhere (world), and grips and triggers by hand: H[i] = { at, grip, trigger } or null
      window.H = [null, null];
      g.desktop.update = (dt) => { const r = up(dt); H.forEach((h, i) => { if (!h) return; r.hands[i].set(h.at[0] - g.rig.position.x, h.at[1] - g.rig.position.y, h.at[2] - g.rig.position.z); r.handCurls[i][1] = h.grip || 0; r.handCurls[i][0] = h.trigger || 0; }); return r; };
      window.my = (i) => g.hold.held.get(g.remotes.locals[0])?.[i]?.thing ?? null;
      window.their = (i) => { for (const [who, two] of g.hold.held) if (!who.me) return two[i]?.thing ?? null; return null; };
      window.V = (x, y, z) => g.player.headPos.clone().set(x, y, z);
      window.frames = (n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); });
    }, x);
    return p;
  };
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const A = await open('Ann', 20, 400, 260);
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben', 21.2, 240, 150);
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);

  await A.evaluate(() => { H[1] = { at: [20.2, 0.8, 19.5], grip: 1 }; });
  await A.waitForTimeout(500);
  check('a grip in empty air holds nothing', await A.evaluate(() => !my(1) && !__game.player.holds));

  // An arm
  await A.evaluate(async () => { H[1].grip = 0; await frames(4); const g = __game, { piece } = g.gore.torn.single('foreWhole', g.avatar, V(20.2, 0.8, 19.45)); window.arm = piece; piece.obj.quaternion.setFromAxisAngle(V(0, 1, 0), 1.57); H[1].grip = 1; });
  check('close your grip next to an arm and you hold it', await until(A, () => my(1)?.piece === window.arm));
  await A.evaluate(async () => { H[1].at = [20.1, 1.1, 19.3]; await new Promise((r) => setTimeout(r, 500)); });
  const near = await A.evaluate(() => { const h = __game.player.hands[1]; return Math.min(arm.a.distanceTo(h.view), arm.b.distanceTo(h.view)); });
  check('it follows your hand', near < 0.16, near.toFixed(2) + ' m');
  check('others see it in your hand', await until(B, () => { const t = their(1), who = [...__game.remotes.players.values()][0], h = who.state.hands[1].pos; return t?.kind === 'foreWhole' && Math.min(t.piece.a.distanceTo(h), t.piece.b.distanceTo(h)) < 0.2; }));
  await A.screenshot({ path: __dirname + '/out/hold-arm.png' });
  await A.evaluate(() => { const b = __game.gore.torn.bodies.find((b) => b.pieces.includes(arm)); b.ends = __game.gore.blood.now + 0.3; });
  await A.waitForTimeout(800);
  check('what you hold does not vanish', await A.evaluate(() => my(1)?.piece === arm));

  // Powers
  await A.evaluate(() => { const g = __game; g.computer.api.setPowers(true); g.computer.api.setFighter('strongest'); H[0] = { at: [19.7, 1.1, 19.3], grip: 1 }; });
  await A.waitForTimeout(900);
  const orbs = await A.evaluate(() => [!!(__game.player.orbFlags & 16), !!(__game.player.orbFlags & 32), __game.player.hands[1].curl[1]]);
  check('the hand that holds something has no powers, the other one does', orbs[0] && !orbs[1] && orbs[2] === 1, JSON.stringify(orbs));
  await A.evaluate(() => { __game.computer.api.setPowers(false); H[0] = null; });

  // Squeezing
  const wet = await A.evaluate(async () => { const g = __game, n = () => g.gore.blood.drops.next, a = n(); H[1].trigger = 1; await new Promise((r) => setTimeout(r, 700)); const c = (n() - a + 1300) % 1300; H[1].trigger = 0; return c; });
  check('the trigger squeezes blood out', wet > 15, wet + ' drops');

  // Taking it out of a hand
  await B.evaluate(async () => { const h = [...__game.remotes.players.values()][0].state.hands[1].pos; H[0] = { at: [h.x, h.y, h.z], grip: 0 }; await new Promise((r) => setTimeout(r, 400)); H[0].grip = 1; });
  check('someone else can take it from you', await until(B, () => my(0)?.kind === 'foreWhole' && !their(1)) && await until(A, () => !my(1) && their(0)?.piece === arm), await A.evaluate(() => `${my(1)?.kind} ${their(0)?.kind}`));

  // Throwing
  await B.evaluate(async () => { H[0].at = [21.2, 1.2, 19.8]; await new Promise((r) => setTimeout(r, 500)); });
  const far = await B.evaluate(async () => {
    const t = my(0), z = () => t.at.z, was = z(); let top = 0;
    for (let i = 0; i < 12; i++) { H[0].at[2] -= 0.05; if (i === 9) H[0].grip = 0; await frames(1); }
    const v = t.piece.a.clone().sub(t.piece.pa);
    await new Promise((r) => setTimeout(r, 1500));
    return { gone: was - z(), held: !!my(0) };
  });
  check('let go while swinging and it flies', !far.held && far.gone > 0.9, JSON.stringify(far));
  check('and leaves your hand for others too', await until(A, () => !their(0)));

  // A body: drag it by the arm, pull the arm off
  const body = await A.evaluate(async () => {
    const g = __game; H[0] = H[1] = null; g.rig.position.set(20, 0, 23); g.player.resetHands(); await frames(6);
    const u = g.gore.torn; u.clear(); await frames(2);
    g.avatar.root.updateMatrixWorld(true); u.hole(g.avatar, [], V(0, 0, -1), false);
    window.body = u.bodies.at(-1); body.hold = 0;
    for (const by = performance.now() + 9000, t0 = performance.now(); performance.now() < by && (performance.now() < t0 + 1500 || body.pieces.some((x) => !x.still));) await frames(1); // until it lies still
    // Reach for an arm where the hand is nearer to it than to the chest.
    const arms = body.pieces.filter((x) => /^(fore|upper)Whole$/.test(x.name)), palm = V(0, 0, 0);
    for (let k = 0; k < 24; k++) {
      const x = arms[k % 4], p = x.a.clone().lerp(x.b, [0.8, 0.5, 0.95][k % 3]);
      H[1] = { at: [p.x, p.y + 0.04, p.z], grip: 0 }; g.rig.position.set(p.x, 0, p.z + 0.6); g.player.resetHands(); await new Promise((r) => setTimeout(r, 250));
      if (/^(fore|upper)/.test(g.hold._nearest(g.hold._palm(g.player.hands[1], 1, palm), 0.15)?.kind)) break;
    }
    H[1].grip = 1; await new Promise((r) => setTimeout(r, 300));
    const chest = body.pieces.find((x) => x.name === 'chestWhole'), was = chest.a.clone(), kind = my(1)?.kind;
    for (let i = 0; i < 40; i++) { H[1].at[1] = Math.min(0.9, H[1].at[1] + 0.025); H[1].at[0] += 0.015; await frames(1); }
    await new Promise((r) => setTimeout(r, 400));
    return { kind, dragged: chest.a.distanceTo(was), joints: body.joints.length, links: body.links.length };
  });
  check('you can drag a body along by its arm, whole', /^(fore|upper)Whole$/.test(body.kind) && body.dragged > 0.15 && body.joints === 3 && body.links === 2, JSON.stringify(body));
  const off = await A.evaluate(async () => {
    const g = __game, chest = body.pieces.find((x) => x.name === 'chestWhole'), at = chest.a.clone();
    H[0] = { at: at.toArray(), grip: 0 }; await new Promise((r) => setTimeout(r, 500)); H[0].grip = 1; await new Promise((r) => setTimeout(r, 300));
    const both = [my(0)?.kind, my(1)?.kind], had = body.joints.length + body.links.length;
    for (let i = 0; i < 90 && body.joints.length + body.links.length === had; i++) { H[1].at[0] += 0.03; H[1].at[1] += 0.01; H[0].at[0] -= 0.03; await frames(1); }
    await new Promise((r) => setTimeout(r, 500));
    return { both, lost: had - body.joints.length - body.links.length, names: body.pieces.map((p) => p.name).join(), fine: body.pieces.every((p) => Number.isFinite(p.a.x + p.b.y)) };
  });
  check('pull with both hands and the arm comes off', off.lost >= 1 && /upper,|upper$|fore,|fore$/.test(off.names) && off.fine, JSON.stringify(off));
  await A.screenshot({ path: __dirname + '/out/hold-body.png' });
  check('others see that too', await until(B, () => /^(fore|upper)/.test(their(1)?.kind) && !!their(0)), await B.evaluate(() => `${their(0)?.kind} ${their(1)?.kind}`));
  await A.evaluate(() => { H[0].grip = H[1].grip = 0; });

  // Your hands let go when you die
  await A.evaluate(() => { const g = __game; g.domain.api.hurt(g.remotes.locals[0], { torn: true, heavy: true, dir: V(1, 0, 0) }); });
  check('dying drops it', await until(A, () => !my(1) && !__game.player.holds));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
