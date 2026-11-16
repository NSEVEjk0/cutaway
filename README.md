# Cutaway: Ward 13 — The missing minute

An original first-person hospital rescue chapter. Mara is alive in Observation 13, but the hospital's emergency film has lost its final minute. Find her, restore the surviving safety actions, and leave together through emergency discharge.

![Ward 13, captured from actual Unreal gameplay](web/assets/unreal-gameplay-preview.jpg)

Play the [Unreal game](https://cutaway-lab.vercel.app/unreal/), gamebuddies' solo Epic AI MegaJam entry. The [build notes](https://cutaway-lab.vercel.app/build-notes.html) include its gameplay video and downloads; the [verification report](https://cutaway-lab.vercel.app/verification.json) records the tested build. A [lightweight browser chapter](https://cutaway-lab.vercel.app) is also available.

## One connected hospital

Start in recovery B1. A pry bar opens the jammed door and the seized medical-stores cabinet. Climb fifteen physical stairs, retrieve its fuse, and restore a safe supply: sterilization draws 4 A, the ward alarm 3 A, and lights 2 A. The panel's limit is 6 A. Power sterilization and silence the alarm; lights are optional.

Use the sterilization cutters on the observation chain and help Mara. Read the surviving records and splice **SILENCE → RELEASE → EVACUATE**. The restored emergency announcement opens discharge. Return through patient transfer to Observation 13, then enter the discharge corridor. The ending requires Mara to reach the ambulance physically beside you.

The masked Orderly patrols from the start. He hears running, loud tools and breaking glass, pursues a visible player, and remembers a hiding place he saw you enter. Walls, doors, linen lockers and two low service passages provide ways to break sight. Mara can follow through the patient-transfer opening; the Orderly must take the longer route. Installing the fuse, the first rescue and the restored announcement briefly interrupt his rounds with visible feedback. Reopening panels or repeating interactions cannot renew those reactions.

One tool can be carried. Swapping leaves the previous tool in reachable space; installed or broken items are consumed. Running drains stamina only with actual movement. Walk or wait to recover completely, and release the Run request after exhaustion. Blocked movement creates no running footsteps. Reading, panels, pause and backgrounding stop danger. Validated saves and checkpoint retries preserve earned progress.

## Controls and platforms

Desktop: WASD moves, mouse or drag looks, E interacts, Shift runs, C/Control crouches, Space jumps, F toggles the light, X drops a tool, Q throws a carried bottle, J opens records, H gives a hint, and Escape pauses. Native panels also accept 1/2/3, Enter and Backspace.

Phone and tablet: left joystick moves; another finger can look or tap Run, jump, crouch, light and interaction independently. Tap Run again to walk. Use landscape when you want more room. The lightweight browser chapter needs WebGL; reduced graphics is available if startup stalls. Blocked canvas readback has a tested fallback. Installation and offline reload work after the playable assets finish caching.

The Three.js browser chapter is separate from the Unreal package. The build notes link to the verified Unreal release, which needs WebGPU and shared-memory support. Engine input verification uses desktop Chrome on the RTX 4060. Chromium touch emulation does not establish performance on a physical Android phone or Brave. The released verification report distinguishes browser checks, Unreal compilation, actual engine gameplay, packaged target and video.

## Development and verification

Use Node.js 20+, Python 3 and Clang for portable rules checks.

```sh
npm ci
npm run build
python3 -m http.server 8097 --directory dist
```

Open `http://localhost:8097`; direct `file://` loading is unsupported.

```sh
npm test
npm run test:native
npm run test:release-proof
npm run test:hosting
npx playwright install chromium
npm run test:e2e
npm run test:startup
npm run package:release
```

The full browser harness uses actual keys, mouse and touch events to complete the rescue, fail and retry, reload saves, exhaust and recover stamina, and check independent fingers, portrait/landscape, offline reload and blocked readback. `?qa=1` exposes only a read-only snapshot. It cannot move players or solve puzzles. `npm run test:live` checks the published assets and controls.

The portable C++ verifier compares complete simulation state and native save behavior. It does not compile Unreal classes or certify engine rendering. Fingerprinted reports live in `reports/`; release packaging refuses failing or stale evidence.

The Shipping release verifier requires complete desktop and touch rescues plus simultaneous touch checks for both WebGPU renderer tiers, including optional tools, hiding, sound, saves and recovery. It checks the actual cooked assets, exact packaged files, ZIP integrity and the jam's expanded web size limits. Its fault tests check those release requirements; they do not certify Unreal gameplay.

The static hosting build uses `scripts/prepare-vercel-release.py` to fetch public,
hash-verified release artifacts and expand the exact tested Unreal game under
`/unreal/`. This keeps the deployment upload small while preserving the compiled
files. It checks every extracted file against the Shipping report; the host
also needs cross-origin isolation, correct MIME types and uncompressed byte ranges.

## Unreal project and provenance

Read [the Unreal instructions](unreal/Cutaway/README.md). The project targets UE 5.9 MegaJam Preview and includes its own hospital runtime, procedural materials, physical tools, companion and attacker, puzzle panels, audio, input and save system. The current development machine is the user's existing RTX 4060 Linux desktop. Epic's official Linux Wasm QFE enables the accepted Shipping web build; Emscripten 6.0.10 is required. Desktop BC and phone ASTC textures require separate cooks.

`web/data/ward13.json` is the canonical chapter manifest. `web/src/chapter/` contains browser rules, rendering and controls; `Ward13Rules.h` and the `Ward13*.cpp` files contain the matching native game. Generated constants and the Unreal content copy are produced by `npm run build`.

The earlier three-location film campaign remains in `web/src/game.mjs`, `world.mjs`, `rules.mjs`, `web/data/puzzles.json`, and the `CutawayGame` native files. It is retained as historical source; the current release uses Ward 13.

Geometry, surface maps, interface and synthesized audio are original procedural work authored with Codex assistance. No assets or code from Kalipso's reference game are reused. The game needs no account, API key or live AI service. See [NOTICE](NOTICE.md), [the reference study](docs/horror-design-research.md) and [chapter contract](docs/ward13-contract.md).

## Event handoff

The [development log](docs/development-log.md) records the design decisions,
procedural asset pipeline and issues found through actual playtesting.

The Epic AI MegaJam theme is **DIRECTOR'S CUT**. Ward 13 restores the emergency ending that was removed from a hospital rehearsal film. The recorded deadline is **2026-11-16 01:59 UTC**. An accepted packaged Unreal game and a 30–60 second gameplay video at 1920×1080 or higher are required. Standalone Linux and Pixel Streaming are not the special Shipping web target.

See [the handoff](docs/hackathon-handoff.md) and [official event page](https://itch.io/jam/2026-epic-ai-megajam). The entrant reviews eligibility and submits personally. No entry is submitted automatically and no prize is guaranteed.
