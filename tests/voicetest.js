// Nobody goes quiet when they die: voices are measured (with fake microphones that beep) while a player
// is in pieces and after they come back far away. For both: the dead are heard, and hear the others.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const until = (p, f, arg = null, ms = 30000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const open = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 320, height: 200 }, permissions: ['microphone'] })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=voices');
    await p.fill('#name', name); await p.press('#name', 'Enter');
    await p.click('#mic');
    return p;
  };
  const A = await open('Ann');
  await until(A, () => window.__game.net.isHost);
  const B = await open('Ben');
  const all = [A, B];
  for (const p of all) await until(p, () => window.__game.remotes.count === 1 && window.__game.voice.micState === 'on' && [...window.__game.voice.calls.values()].some((c) => c.level > 0.02));
  const place = (p, x, z) => p.evaluate(([x, z]) => { const g = window.__game; g.rig.position.set(x, 0, z); g.player.lastRigPos.copy(g.rig.position); g.player.velocity.set(0, 0, 0); g.player.resetHands(); }, [x, z]);
  // What really comes out of the voice chat: the loudest moment of the next 2.5 s (the microphones beep once a second)
  const loud = (p) => p.evaluate(async () => {
    const m = window.__game.voice.master, a = m.context.createAnalyser(), d = new Float32Array(a.fftSize = 32768); m.connect(a); // (looks back 0.7 s: deaths make this slow computer stutter)
    let top = 0; const end = performance.now() + 2600;
    while (performance.now() < end) { a.getFloatTimeDomainData(d); for (const v of d) top = Math.max(top, Math.abs(v)); await new Promise((r) => setTimeout(r, 40)); }
    m.disconnect(a); return top;
  });
  const both = () => Promise.all(all.map(loud));
  const die = (how) => B.evaluate((how) => { const g = window.__game; g.purple.api.hurt(g.remotes.locals.find((w) => w.me), { torn: true, atoms: how === 'atoms', dir: g.player.headPos.clone().set(0, 0, -1) }); }, how);
  const pc = (v) => v.map((x) => Math.round(x * 100) + '%').join(' / ');

  for (const how of ['pieces', 'atoms']) {
    await place(A, 18, 18); await place(B, 18, 16.5);
    await until(A, () => [...window.__game.remotes.players.values()].some((r) => r.state.headPos.distanceTo(window.__game.player.headPos) < 2.5));
    await A.waitForTimeout(500);
    if (how === 'atoms') await A.waitForTimeout(3000);
    const near = await both();
    await die(how);
    const dead = await both(), still = await B.evaluate(() => window.__game.player.torn);
    check(`cut to ${how}: still heard, and hears the others`, near.every((v) => v > 0.02) && dead.every((v, i) => v > near[i] * 0.4), `alive ${pc(near)}, dead ${pc(dead)}${still ? '' : ' (already back)'}`);
    await until(B, () => !window.__game.player.torn);
    await until(A, () => [...window.__game.remotes.players.values()].some((r) => r.state.headPos.distanceTo(window.__game.player.headPos) > 10));
    const back = await both();
    check('just as well right after coming back far away', back.every((v, i) => v > near[i] * 0.4), `alive ${pc(near)}, back ${pc(back)}`);
  }
  // From far away
  await die('pieces');
  const far = await both();
  check('the dead can also be heard from far away', far.every((v) => v > 0.2), pc(far));
  // The thumbsticks mute, and are easily pressed by accident just then
  const mic = await B.evaluate(() => { const g = window.__game, a = g.xrInput.actions, out = []; g.player.torn = true; a.toggleMute(); out.push(g.voice.micState); g.voice.setMuted(true); a.toggleMute(); out.push(g.voice.micState); g.player.torn = false; a.toggleMute(); out.push(g.voice.micState); a.toggleMute(); return out; });
  check("a thumbstick can't mute you while you're dead, only unmute", mic.join() === 'on,on,muted', mic.join());
  await until(B, () => !window.__game.player.torn);
  await B.evaluate(() => window.__game.voice.setMuted(true)); await B.waitForTimeout(800);
  await die('pieces');
  const muted = await loud(A);
  check('who chose to be muted stays muted', muted < 0.01, pc([muted]));
  await B.evaluate(() => window.__game.voice.setMuted(false));
  await until(B, () => !window.__game.player.torn);
  await place(A, 18, 18); await A.waitForTimeout(15000);
  let later = await both(); // (slow computers get there later)
  for (let i = 0; i < 8 && !later.every((v, k) => v < far[k] * 0.6); i++) { await A.waitForTimeout(3000); later = await both(); }
  check('later, far away sounds far away again', later.every((v, i) => v < far[i] * 0.6 && v > 0), `${pc(far)} -> ${pc(later)}`);
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
