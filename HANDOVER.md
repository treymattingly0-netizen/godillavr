# Godilla VR: handover

This file is for the next AI chat that picks up the project. Read it fully before changing anything.

## Your job in this new chat

The owner wants you to **improve the whole project and its workflow, and fix every problem you can find**. Work in this order:

1. Get set up and run the tests (see "How to test"). Every test passes as of the last commit. If something fails, find out why before changing anything.
2. Read every file in `js/` (about 2,200 lines in total, so it is quick).
3. Fix real bugs first. Then improve reliability, performance on Quest, and the workflow.
4. After each change, run the tests and `tools/stamp.py`, then commit and push. The live site updates from `main` within about a minute.
5. Keep these working: the movement, the in-world computer, voice chat, and multiplayer.
6. Don't redesign the gorilla look or the movement feel unless you're asked. The owner signed off on both (see "Decisions").

## Where everything is

| What | Where |
|---|---|
| GitHub repository (source of truth) | `treymattingly0-netizen/godillavr`, branch `main` |
| Live game (GitHub Pages, deploys from `main` root) | https://treymattingly0-netizen.github.io/godillavr/ |
| Project folder in the old cloud session | `/home/user/gorilla-vr`. A new session clones the repo fresh, usually into `/home/user/godillavr`. |
| Game code | `js/` |
| Libraries (vendored, no build step) | `lib/three.module.js` (three.js r170), `lib/peerjs.min.js` (PeerJS 1.5.4) |
| Tests | `tests/` (run `bash tests/run-all.sh`) |
| Version stamping script | `tools/stamp.py` |

There's no build step and no bundler. `index.html` loads `js/main.js` as an ES module through an importmap.

## What the game is

- It's a WebXR VR game for the **Meta Quest Browser** with Gorilla Tag-style arm locomotion. You have no legs and move by pushing the ground and walls with your hands. A round torso is the part that rests on the ground.
- The game also runs in a desktop browser for testing. `js/desktop.js` provides mouse and keyboard controls for the hands.
- **The world:** a green grid baseplate with grippy brown blocks and slippery grey "ice" blocks. Only the grey surfaces are slippery.
- **The avatar:** an original low-poly "Godilla" gorilla with fur and belly textures. It has a skinned hand per side, each with three jointed fingers (index, middle, thumb), and two-bone IK arms with elbows.
- **Finger controls:**
  - Index follows the trigger.
  - Middle follows the grip.
  - Thumb follows touching the A, B, X or Y buttons or the thumbstick.
- **Multiplayer:** rooms by code, joined with `?room=` links or the in-world computer. Up to **10 players per room**. Name tags, color, and voice chat.
- **The in-world computer:** a big screen with a keyboard you press with your hands. It has these pages:
  - Room: type a code and press Enter.
  - Color: OPT 1, 2 and 3 pick the R, G or B channel.
  - Name.
  - Settings: voice on/off, and turn mode (snap, smooth or off).
  - The status bar shows the room, connection status, players (n/10) and the build version.
- **Controller buttons** (handled in `pollGamepads` in `main.js`):
  - Thumbstick turns, following the chosen turn mode.
  - Button 3 mutes.
  - Button 4 toggles debug.
  - Button 5 respawns.

## Files

| File | Role |
|---|---|
| `js/config.js` | All movement and body tuning constants. `version` is written by `stamp.py`. |
| `js/player.js` | Port of the open-source GorillaLocomotion (hand collision, sticking, launch velocity, torso ground contact, ice). The owner called this movement "perfect", so be careful with it. |
| `js/world.js` | Baseplate and blocks, plus the collision geometry. |
| `js/avatar.js` | The gorilla body, the skinned hands with finger bones, and the IK arms. Meshes are merged per material to keep draw calls low. |
| `js/remote.js` | `packPlayer()` packs your pose into a 31-number array. `RemotePlayer` and `RemotePlayers` interpolate the other players, keyed by a stable uid, and time out after 5s. |
| `js/net.js` | PeerJS networking, including the host, host migration, heartbeats and the room cap. See below. |
| `js/voice.js` | Voice chat: a full mesh of PeerJS media calls with positional audio. |
| `js/computer.js` | The in-world computer: a canvas texture screen and a physical keyboard. |
| `js/desktop.js` | Desktop (non-VR) controls. |
| `js/main.js` | Wires everything together: renderer, XR session, input polling, UI panel and the game loop. Exposes `window.__game` for tests and debugging. |
| `index.html` | Page, instructions panel, importmap. |

### How networking works (`js/net.js`)

- There's no game server. The free public PeerJS cloud (`0.peerjs.com`) is used only so players can find each other. Gameplay data flows over WebRTC.
- The room's peer id is `godillavr-v1-<room>`. The first player to claim it becomes the **host**. Everyone else connects to the host, and the host relays all state (a star topology).
- **Host migration:** if the host leaves, the clients race to reclaim the id, retrying with random delays.
- **Heartbeats:**
  - A client retries after 4s of silence from the host, or 8s while still connecting.
  - The host drops a client after 6s of silence.
  - A `bye` message is sent on `pagehide`.
- **State packets:** sent 20 times a second as JSON `{t:'s', id, u, n, c, d}`, about 260 bytes each. The host overwrites `id` with the real peer id.
  - `d` has 31 numbers: 0–16 are head position and rotation, torso, hand positions and flags; 17–24 are hand rotations; 25–30 are finger curls.
  - Older 17-number packets are still accepted.
- **Room cap:** `MAX_PLAYERS = 10` (the `?maxplayers=N` URL parameter overrides it, for testing). When the room is full, the host sends `{t:'full'}` and hangs up, and that client stops retrying.
- **Rough host upload:** about (N−1)² × 50 kbps. That's about 4 Mbps at 10 players. Voice adds N−1 Opus streams per player.
- **Testing URL parameters:** `?peerhost=127.0.0.1&peerport=9000&peersecure=0&room=X` points the game at the local PeerJS server.

## How to test

You need Node and Python 3. Playwright with Chromium must be installed. Claude cloud containers already have it, so don't reinstall it there.

```bash
bash tests/run-all.sh
```

This runs `npm install` in `tests/` the first time. It starts a static server on 127.0.0.1:8123 and a local PeerJS server on 127.0.0.1:9000, then runs:

| Test | Checks | Result at handover |
|---|---|---|
| `mpfull.js` | Multiplayer: 3 players, room isolation, movement sync, host migration, 6 players in one room | 17/17 |
| `comptest.js` | The in-world computer, driven by pressing keys with the hands | 15/15 |
| `vrsmoke.js` | Enters VR using **IWER** (Meta's WebXR emulator), checks hand tracking and finger curls | 5/5 |
| `captest.js` | Room cap: a 4th player is turned away with `maxplayers=3`, then gets in after someone leaves | 7/7 |

Screenshots go to `tests/out/`, which is git-ignored.

Test notes:
- IWER needs `installRuntime({ forceInstall: true })` because headless Chromium already has `navigator.xr`.
- Launch Chromium with `--use-gl=swiftshader --enable-unsafe-swiftshader`. Frame rate is low, so tests wait for state instead of fixed frame counts.

## Workflow rules

1. **Before every commit, run `python3 tools/stamp.py`.** It writes the same `?v=<yymmdd.HHMM>` onto every relative import and into `CONFIG.version`. Without it, the Quest browser keeps serving old cached modules, and the computer screen shows a stale version number. The version on the screen is how the owner checks they have the latest build.
2. Run `bash tests/run-all.sh` and see everything pass before you push.
3. Commit straight to `main` and push. This is what the owner has wanted so far. GitHub Pages redeploys automatically.
4. The owner tests on a Meta Quest headset with friends. They aren't a programmer. Explain things in plain words and tell them the live link when a change is up.

## Decisions the owner made (don't undo without asking)

- **Movement:** keep the GorillaLocomotion port as it is ("the movement is perfect"). Hands have basic collision and don't stick or grab walls. Only the grey surfaces are slippery.
- **Body:** the player model is small and sits pushed back, so you can see the ground below you.
- **Avatar:** the original "Godilla" low-poly gorilla, with no spikes. Hands are rounded with slightly pointy fingers, and arms have elbows. Don't copy Gorilla Tag's actual art or assets.
- **Removed features:** the ender pearl and the portal gun were added and later removed at the owner's request. Don't bring them back.
- **Room cap:** 10 players.

## Known weaknesses and ideas: start here

These are not verified bugs, except where noted. They're the places most likely to have problems.

1. **Connections across strict NATs and mobile data.** No TURN server is configured in `peerOptions()`, so PeerJS uses its default ICE config. Players on some networks may fail to connect or to hear voice. Check what PeerJS 1.5.4's defaults actually are, and consider adding a TURN server.
2. **Reliance on the public PeerJS server.** It is a single point of failure, with no fallback and no health message beyond "Can't reach the matchmaking server".
3. **Never profiled on a real Quest.** All testing used software rendering. Check draw calls, shadow use, pixel ratio and foveation, and the per-frame allocations in `main.js`, `avatar.js` and `remote.js`. Target a steady 72/90 Hz.
4. **No trust model.** Clients can send any pose or name. Names are limited to 16 characters and drawn on canvases, not as HTML. Consider validating the numbers in `d` (finite, sane ranges) on both host and receivers.
5. **Bandwidth.** State is JSON at 20 Hz. Binary packing or quantization would cut host upload a lot.
6. **The room-full race.** The cap is checked when a connection opens, so two people joining at the same instant can't exceed it. During host migration, though, the new host gets reconnecting clients in any order. Verify this.
7. **Voice.** There's no per-player volume or mute and no push-to-talk. Check echo cancellation and the mic permission flow on Quest.
8. **Workflow.**
   - There's no CI. A GitHub Actions workflow running `tests/run-all.sh` on each push would catch regressions. It would need Playwright installed in CI.
   - `stamp.py` is manual and easy to forget. Consider a pre-commit hook or a CI check that fails when the version is stale.
9. **Code health.** `main.js` (370 lines) mixes UI, input and the game loop, so splitting input polling into its own module would help. Also look for dead code left over from the removed pearl and portal features.
10. **Game content.** It's still only a baseplate. A tag game mode is the obvious next feature, but ask the owner first.

## Hard rules

- Keep the owner's personal details (email and so on) out of commits, code and any request to outside services.
- Don't recreate Gorilla Tag's actual art, maps or branding. Similar mechanics are fine.
