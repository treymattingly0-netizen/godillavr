// Things that go wrong on real networks. Each of these used to break a room.
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8123/?peerhost=127.0.0.1&peerport=9000&peersecure=0';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
  const opener = (mine) => async (name, room, extra = '') => {
    const ctx = await b.newContext({ viewport: { width: 320, height: 200 }, permissions: ['microphone'] });
    mine.push(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000); // (GitHub's computers can be very slow to open a page)
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.goto(BASE + extra + '&room=' + room);
    await p.fill('#name', name, { timeout: 90000 }); await p.press('#name', 'Enter');
    return p;
  };
  const sees = (p) => p.evaluate(() => [...window.__game.remotes.players.values()].map((r) => r.avatar._name).sort().join());
  const waitFor = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
  const watch = (p) => p.evaluate(() => { window.__log = []; const n = window.__game.net, o = n.onStatus; n.onStatus = (t, c) => { window.__log.push(t); o(t, c); }; });
  const log = (p) => p.evaluate(() => window.__log);
  // [host, client], connected to each other
  const pairer = (open) => async (room, extra) => {
    const A = await open('Ann', room, extra);
    await waitFor(() => A.evaluate(() => window.__game.net.isHost));
    const B = await open('Ben', room, extra);
    await waitFor(async () => (await sees(A)) === 'Ben' && (await sees(B)) === 'Ann');
    return [A, B];
  };
  const calm = (l) => !l.some((t) => /connecting|retrying|full/i.test(t));

  const tests = [
    async ({ open, pair }) => {
      const [A, B] = await pair('blip'); await watch(A); await watch(B);
      for (const p of [A, B]) await p.evaluate(() => window.__game.net.peer.socket._socket.close());
      await sleep(5000);
      const l = [...await log(A), ...await log(B)];
      check('losing the matchmaking server does not disturb the room', calm(l) && (await sees(A)) === 'Ben' && (await sees(B)) === 'Ann', JSON.stringify(l));
      check('and both get back on it', await waitFor(async () => (await A.evaluate(() => window.__game.net.peer.open)) && (await B.evaluate(() => window.__game.net.peer.open))));
      const C = await open('Cal', 'blip');
      check('so a new player can still join', await waitFor(async () => (await sees(C)) === 'Ann,Ben'), await sees(C));
    },
    async ({ open, pair }) => {
      const [A, B] = await pair('deadcall'); await watch(A); await watch(B);
      for (const p of [A, B]) await p.evaluate(() => window.__game.net.peer.call('nobody-here', new AudioContext().createMediaStreamDestination().stream));
      await sleep(8000); // the server reports it after 5 s
      const l = [...await log(A), ...await log(B)];
      check('a voice call to someone who left does not disturb the room', calm(l), JSON.stringify(l));
    },
    async ({ open, pair }) => {
      const [A, B] = await pair('voice');
      const [a, bb] = await Promise.all([A, B].map((p) => p.evaluate(() => window.__game.net.peer.id)));
      const [caller, callee] = a < bb ? [A, B] : [B, A];
      await caller.click('#mic'); await sleep(3500); await callee.click('#mic');
      const live = (p) => p.evaluate(() => [...window.__game.voice.calls.values()].some((c) => c.source && c.call.peerConnection.connectionState === 'connected'));
      check('voice connects even when one player starts sound later', await waitFor(async () => (await live(caller)) && (await live(callee))));
      const hears = (p) => waitFor(() => p.evaluate(() => [...window.__game.voice.calls.values()].some((c) => c.level > 0.02)), 8000);
      check('both hear each other', (await hears(caller)) && (await hears(callee)));
    },
    async ({ open, pair }) => {
      const [A, B] = await pair('full', '&maxplayers=2'); await watch(B);
      // B's connection dies without the host noticing, so B's old spot still looks taken.
      await A.evaluate(() => { for (const c of window.__game.net.clients.values()) c.removeAllListeners('close'); });
      await B.evaluate(() => window.__game.net._retry(300));
      await sleep(2500);
      check('a player who drops out of a full room gets back in', await waitFor(async () => (await B.evaluate(() => window.__game.net.connected && !window.__game.net.full)) && (await sees(B)) === 'Ann' && (await sees(A)) === 'Ben'), JSON.stringify(await log(B)));
    },
    async ({ open, pair }) => {
      const [A, B] = await pair('sleep'); const t = Date.now();
      await A.evaluate(() => window.__game.net.stepDown());
      await waitFor(() => B.evaluate(() => window.__game.net.isHost));
      const ms = Date.now() - t;
      const ok = await waitFor(async () => (await A.evaluate(() => !window.__game.net.isHost && window.__game.net.connected)) && (await sees(A)) === 'Ben' && (await sees(B)) === 'Ann');
      check('a host taking the headset off hands the room over', ok, `new host after ${ms} ms`);
    },
    async ({ open, pair }) => {
      const [A, B] = await pair('junk');
      const C = await open('Cal', 'junk');
      await waitFor(async () => (await sees(C)) === 'Ann,Ben' && (await sees(A)) === 'Ben,Cal' && (await sees(B)) === 'Ann,Cal');
      await B.evaluate(() => { // stop the normal updates, then send bad ones
        const n = window.__game.net; clearInterval(n._timer);
        const good = n.getState().d, send = (o) => n.hostConn.send({ t: 's', u: n.uid, n: 'Ben', c: '#ffffff', p: 2, d: good, q: n._seq + 100, ...o });
        send({});
        const far = [...good]; far[0] = 1e30; send({ d: far, q: n._seq + 101 });
        const arm = [...good]; arm[16] |= 1; arm[10] += 50; send({ d: arm, q: n._seq + 102 });
        send({ d: 'x' }); send({ d: [1, 2] }); send({ d: good.map(() => null) });
        const old = [...good]; old[0] += 3; old[7] += 3; old[10] += 3; old[13] += 3; send({ d: old, q: 1 }); // arrives late
        for (let i = 0; i < 30; i++) send({ u: 'fake' + i, q: n._seq + 200 + i });
      });
      await sleep(1000);
      const x = (p) => p.evaluate(() => { const r = [...window.__game.remotes.players.values()].find((x) => x.avatar._name === 'Ben'); return r && r.target.headPos.x; });
      const truth = await B.evaluate(() => window.__game.player.headPos.x);
      check('broken, impossible and late movement updates are ignored', Math.abs((await x(A)) - truth) < 0.1 && Math.abs((await x(C)) - truth) < 0.1, JSON.stringify([await x(A), await x(C), truth]));
      check('one connection cannot pose as many players', (await sees(A)) === 'Ben,Cal' && (await sees(C)) === 'Ann,Ben', `${await sees(A)} | ${await sees(C)}`);
    },
    async ({ pair, open }) => {
      // A player whose browser still has the previous version: no `p`, understands only 's'.
      const [A, B] = await pair('oldver');
      await B.evaluate(() => {
        const n = window.__game.net, c = n.hostConn, send = c.send.bind(c);
        c.send = (m, ...r) => { delete m.p; delete m.q; return send(m, ...r); };
        window.__kinds = {}; c.on('data', (m) => { window.__kinds[m.t] = (window.__kinds[m.t] || 0) + 1; });
      });
      // Until the host has noticed: messages of the new kind can still be on their way.
      const quiet = await waitFor(async () => { await B.evaluate(() => { window.__kinds = {}; }); await sleep(400); return B.evaluate(() => window.__kinds.s > 0 && !window.__kinds.w); });
      await B.evaluate(() => { window.__kinds = {}; });
      const C = await open('Cal', 'oldver');
      const ok = await waitFor(async () => (await sees(B)) === 'Ann,Cal' && (await sees(C)) === 'Ann,Ben');
      const kinds = await B.evaluate(() => window.__kinds);
      check('players on the previous version still work', quiet && ok && kinds.s > 0 && !kinds.w, JSON.stringify(kinds));
    },
  ];
  // Two at a time: quicker, without starving the pages of CPU.
  const queue = tests.slice();
  await Promise.all([0, 1].map(async () => {
    for (let t; (t = queue.shift());) {
      const mine = [], open = opener(mine);
      await t({ open, pair: pairer(open) }).catch((e) => check('test crashed', false, e.message));
      for (const ctx of mine) await ctx.close();
    }
  }));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
