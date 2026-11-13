# Cutaway

An escape-room puzzle between movie takes. The bridge is in one version of the room; the open exit is in another. Keep one prop, cut at a golden editing mark, and find your way out.

Three scenes build on that rule: transfer a bridge, carry a lamp to a light sensor, and bring a film reel through several takes to the final projector. Rooms, textures, lighting, music, and effects are procedural. The game runs without an account or an AI API key.

## Play

The deployed browser prototype is at <https://cutaway-lab.vercel.app>.

WASD moves, mouse or dragging looks, E keeps a nearby prop, and Space changes takes. The take buttons or 1/2/3 select a take. Escape pauses; the pause screen offers a scene restart. Touch players use the joystick, drag to look, and tap the keep and cut buttons. Progress and sound preferences are saved locally.

## Unreal build status

`unreal/Cutaway` contains a C++ Unreal project, the same puzzle manifest, a procedural asset bootstrap, and a Windows packaging script. **The Unreal project has not been compiled or packaged.** The browser prototype and portable C++ test do not satisfy the engine requirement of the Epic AI MegaJam.

Read [the Unreal instructions](unreal/Cutaway/README.md) to compile, prepare the map, and package on a Windows computer with Unreal Engine and its C++ tools installed. No engine binaries or licensed marketplace assets are included here.

## Local development

Use Node.js 20 or newer and Python 3 for release archives.

```sh
npm ci
npm run build
python3 -m http.server 8097 --directory dist
```

Open `http://localhost:8097`. Opening HTML with `file://` is unsupported because the game loads a JSON manifest and an ES module.

```sh
node tests/rules.test.mjs
npm run test:native
npx playwright install chromium
npm run test:e2e
npm run package:release
```

The native verification also requires `clang++`. `npm run test:live` uses `CUTAWAY_BASE_URL`, defaulting to the deployed prototype. Browser tests use actual movement, keeping, cutting, and touch input; the `?qa=1` hook exposes a read-only snapshot. They do not teleport the player or unlock puzzles.

The release script packages clean source and a browser ZIP and publishes a report from completed tests. `dist/build.json` fingerprints the game bundle and puzzle manifest. The browser ZIP uses relative asset paths so it can be hosted in a subdirectory or an HTML game iframe.

To make a clearly labeled browser teaser, record a playthrough with `npm run test:e2e -- --record`, then run `python3 scripts/create-teaser.py` with ffmpeg installed. This creates a 45-second 1080p browser recording with an original procedural score. It is separate from the engine gameplay video required by the event.

## Structure

- `web/data/puzzles.json`: canonical puzzle definitions and world dimensions.
- `web/src/rules.mjs`: browser puzzle rules.
- `web/src/world.mjs`, `game.mjs`, `audio.mjs`: rendering, controls, interface, and sound.
- `unreal/Cutaway/Source/Cutaway/PuzzleRules.h`: portable native rules.
- `scripts/generate-native.mjs`: generates native constants from the canonical manifest during the build.
- `tests` and `reports`: rule checks and browser verification output.

## Event handoff

The 2026 Epic AI MegaJam theme is **DIRECTOR’S CUT**. The deadline is **November 16, 2026, 01:59 UTC**. A qualifying entry needs a packaged Unreal game or a UEFN private version code and a 30–60 second gameplay video at 1920×1080 or higher. The playable engine build and video must be reviewed before the entrant submits them. See [the event handoff](docs/hackathon-handoff.md) and [official event page](https://itch.io/jam/2026-epic-ai-megajam).

Original project content was authored with Codex assistance during the contest period on November 13, 2026. See [NOTICE](NOTICE.md) for asset and dependency provenance.
