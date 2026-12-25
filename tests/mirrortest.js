// The mirror: you see yourself in it, only drawn when it's worth it, in VR for both eyes. And big gorillas: nothing comes loose.
const { chromium } = require('playwright');
const IWER = require('fs').readFileSync(require.resolve('iwer/build/iwer.js'), 'utf8');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
(async () => {
  require('fs').mkdirSync(__dirname + '/out', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async (name, xr) => {
    const p = await (await b.newContext({ viewport: { width: xr ? 640 : 360, height: xr ? 320 : 270 } })).newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (/GL_INVALID/.test(m.text()) || (/shader|program/i.test(m.text()) && m.type() === 'error')) errs.push(name + ': ' + m.text().slice(0, 250)); });
    if (xr) await p.addInitScript(IWER + ';window.__xr = new IWER.XRDevice(IWER.metaQuest3); window.__xr.installRuntime({ forceInstall: true }); window.__xr.position.set(0, 1.2, 0);');
    await p.goto('http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=mirror');
    await p.waitForFunction(() => window.__game.gore.warm === 0 && window.__game.net.connected, null, { timeout: 60000 });
    await p.addStyleTag({ content: '#panel{display:none}' });
    return p;
  };
  const until = (p, f, arg = null, ms = 25000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  const put = async (p, x, z, yaw = 0) => { await p.evaluate(([x, z, yaw]) => { const g = window.__game; g.rig.position.set(x, -0.9, z); g.rig.updateMatrixWorld(); g.player.velocity.set(0, 0, 0); g.player.lastRigPos.copy(g.rig.position); g.player.resetHands(); g.desktop.yaw = yaw; g.desktop.pitch = 0; }, [x, z, yaw]); await frames(p, 6); };
  const frames = (p, n) => p.evaluate(async (n) => { const g = window.__game, to = g.mirror.frame + n; while (g.mirror.frame < to) await new Promise((r) => setTimeout(r, 10)); }, n);
  const drew = async (p) => { const a = await p.evaluate(() => window.__game.mirror.drawn); await frames(p, 8); return (await p.evaluate(() => window.__game.mirror.drawn)) - a; };

  const A = await open('Ann'), B = await open('Ben');
  for (const p of [A, B]) await until(p, () => window.__game.remotes.count === 1);
  await put(B, 16, 12); await put(A, 6.4, -1.1);
  check('it shows what is in front of it', (await drew(A)) >= 7);
  // Right across from you is your own dark fur, not the sky or the grass
  const middle = () => A.evaluate(() => { const g = window.__game, v = [...g.mirror.views.values()][0], px = new Uint8Array(4), at = g.player.headPos.clone(); at.z = -5.2 - at.z; const d = at.applyMatrix4(v.camera.matrixWorldInverse).applyMatrix4(v.camera.projectionMatrix); g.renderer.readRenderTargetPixels(v.target, Math.round((d.x + 1) * 512), Math.round((d.y + 1) * 512), 1, 1, px); return [...px]; });
  const px = await middle();
  check('you see your own head in it', px[3] === 255 && px[0] < 170 && Math.abs(px[0] - px[2]) < 60 && px[1] < 170, px.join());
  check('but not from the inside', await A.evaluate(() => !window.__game.avatar.head.visible && window.__game.mirror.glass.visible));
  await A.screenshot({ path: __dirname + '/out/mirror.png' });
  await put(A, 6.4, -1.1, Math.PI); check('nothing is drawn when you look away', (await drew(A)) <= 1);
  await put(A, 0, 0); check('nor from where everyone starts', (await drew(A)) <= 1 && await A.evaluate(() => window.__game.mirror.u.on.value === 0));
  check('it is solid', await A.evaluate(() => { const g = window.__game; return g.world.signedDistance(g.player.headPos.clone().set(6.4, 1, -2.66)) < 0; }));

  // Every part of a big gorilla stays on: forearm at the upper arm, hand at the forearm, head above the body
  const loose = (p, me) => p.evaluate((me) => {
    const g = window.__game, a = me ? g.avatar : [...g.remotes.players.values()][0].avatar, V = g.player.headPos.constructor, k = a.root.scale.x; a.root.updateMatrixWorld(true); let worst = 0;
    for (let i = 0; i < 2; i++) { const { upper, fore } = a.arms[i], end = (m) => new V(0, 0, 1).applyMatrix4(m.matrixWorld), at = (m) => new V().setFromMatrixPosition(m.matrixWorld); worst = Math.max(worst, end(upper).distanceTo(at(fore)) / k, Math.max(0, end(fore).distanceTo(at(a.handMeshes[i])) / k - 0.06)); }
    return [k, worst, Math.abs(a.head.position.y - a.torso.position.y - 0.36)];
  }, me);
  await put(A, 16, 9, Math.PI); await B.evaluate(() => { window.__game.computer.api.setPowers(true); window.__game.computer.api.setFighter('scout'); }); await frames(B, 5);
  await B.evaluate(() => { window.__game.arsenal.mode = 60; });
  const seen = []; for (let i = 0; i < 14; i++) seen.push(...await Promise.all([loose(A, false), loose(B, true)]));
  await until(A, () => [...window.__game.remotes.players.values()][0].avatar.root.scale.x > 2.45); const big = [await loose(A, false), await loose(B, true)];
  check('growing into a giant, nothing comes loose', [...seen, ...big].every(([, w, h]) => w < 0.02 && h < 0.03) && big.every(([k]) => k > 2.45), JSON.stringify([...seen, ...big].reduce((m, x) => m.map((v, i) => Math.max(v, x[i])))));
  check('a shot can hit a giant where it is drawn', await A.evaluate(async () => { const g = window.__game, m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /js\/bite\.js/.test(n))), r = [...g.remotes.players.values()][0]; return !!m.touched(r.avatar, r.state.torsoPos.clone().add({ x: 0.3, y: 0, z: 0 }), 0.07) && !m.touched(r.avatar, r.state.torsoPos.clone().add({ x: 0, y: 2.5, z: 0 }), 0.07); }));
  // A big one that dies falls apart where it stood
  await B.evaluate(() => { window.__game.computer.api.setFighter('wheel'); }); await until(B, () => window.__game.player.size === 1.35); await until(A, () => Math.abs([...window.__game.remotes.players.values()][0].avatar.root.scale.x - 1.35) < 0.03);
  await B.evaluate(() => { const g = window.__game; g.arsenal.felt.clear(); g.arsenal.api.hurt(g.remotes.locals[0], { torn: true, cut: 'waist', dir: g.player.headPos.clone().set(0, 0, 1), by: {}, src: 'x' }); });
  const near = (p) => until(p, () => { const l = window.__game.gore.torn.bodies.at(-1); return l && l.pieces.length > 1 && l.pieces.every((q) => Math.hypot(q.obj.position.x - 16, q.obj.position.z - 12) < 5); }, null, 8000);
  const both = await Promise.all([near(A), near(B)]); check('a big one falls apart right where it stood', both.every(Boolean), both.join());
  await A.close(); await B.close();

  // VR
  const C = await open('Cat', true); await C.click('#vr'); await until(C, () => window.__game.renderer.xr.isPresenting); await C.waitForTimeout(800);
  await C.evaluate(() => { window.__xr.controllers.left.position.set(-0.3, 0.95, -0.3); window.__xr.controllers.right.position.set(0.3, 0.95, -0.3); }); await put(C, 6.4, -1);
  const live = await C.evaluate(async () => { // moving: is what each eye sees in it from this very frame, and from where that eye is?
    const g = window.__game, m = g.mirror, look = m.glass.onBeforeRender, out = { frames: new Set(), eyes: new Set(), worst: 0, stale: 0 }, V = g.player.headPos.constructor;
    m.glass.onBeforeRender = (r, s, c) => { look(r, s, c); if (!c.viewport) return; const v = m.views.get(c), e = new V().setFromMatrixPosition(c.matrixWorld); out.frames.add(m.frame); out.eyes.add(c); if (!v || v.frame !== m.frame || m.u.map.value !== v.target.texture) out.stale++; else out.worst = Math.max(out.worst, Math.hypot(v.camera.position.x - e.x, v.camera.position.y - e.y, v.camera.position.z + e.z - 2 * m.glass.position.z)); };
    for (let i = 0; i < 40; i++) { window.__xr.position.set(0.3 * Math.sin(i / 4), 1.2, 0.15 * Math.cos(i / 3)); await new Promise((r) => setTimeout(r, 30)); }
    m.glass.onBeforeRender = look; window.__xr.position.set(0, 1.2, 0); return { ...out, frames: out.frames.size, eyes: out.eyes.size };
  });
  check('in VR both eyes get a new picture every frame, also while you move', live.frames > 5 && live.eyes === 2 && !live.stale && live.worst < 1e-3, JSON.stringify(live));
  check('late frames make it use fewer dots', await until(C, () => window.__game.mirror.level > 1 && [...window.__game.mirror.views.values()].some((v) => v.target.width < 768)));
  await C.screenshot({ path: __dirname + '/out/mirror-vr.png' });
  check('no page, shader or graphics errors', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
