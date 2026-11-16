# Cutaway: Ward 13 — development log

This technical log was prepared with Codex from the project source and recorded
build work during November 13–15, 2026. The entrant directed the scope, reference,
hospital setting and quality requirements. The released [build record](https://cutaway-lab.vercel.app/build-notes.html)
and [verification report](https://cutaway-lab.vercel.app/verification.json) identify
the files and checks included in the current release.

![The original hospital in actual Unreal gameplay](../web/assets/unreal-gameplay-preview.jpg)

The image is a frame from the recorded Unreal walkthrough. The gameplay video
and release record link the rescue, the compiled build and its verification.

## A patient needs an ending

The theme is **DIRECTOR'S CUT**. Mara found an emergency rehearsal film with its
last minute removed. The hospital keeps repeating the part before discharge.
The player restores the surviving actions—SILENCE, RELEASE, EVACUATE—and gives
Mara the escape that the edited film withheld. Opening the exit is not enough:
she must reach the ambulance beside the player.

The original prototype used three film locations and a mechanic for retaining
objects between takes. Playtesting showed that its puzzles were too abstract.
The entrant requested a focused opening rescue chapter, then an original
hospital setting. The old campaign remains in source; Ward 13 is the published
chapter.

## Decisions during the jam

| Date (UTC) | Decision | Why it changed the game |
| --- | --- | --- |
| November 13 | Build an original film-puzzle prototype and Unreal source. | Establish the missing-ending theme and a playable route. |
| November 14 | Replace abstract puzzle steps with physical tools, then focus the chapter on an original hospital. | Make each object useful and each clue lead to an observable change. |
| November 14–15 | Keep an immediate pursuer, readable clues, two difficulty choices and checkpoint retries. | Preserve tension while helping a first-time player finish the rescue. |
| November 15 | Diagnose faults through actual browser and Unreal input, then rebuild the Shipping package. | Check the version players receive, including saves, menus, sound and touch. |

The project history begins inside the contest period. No pre-jam game levels,
art or gameplay are claimed as original jam work. Engine primitives and fonts,
the separate browser libraries and the design reference are disclosed below.

Kalipso's *KIDNAPPED: Survival Horror* informed physical tools, stealth and
pursuit. Ward 13's hospital, story, geometry, characters, assets and puzzle route
are original. No reference-game code or assets were used.

## Make every object earn its place

One pry bar opens the recovery door and the seized stores cabinet. Its fuse
powers a 6 A emergency circuit. Sterilization needs 4 A, the alarm draws 3 A,
and optional lighting uses 2 A. Both safe solutions are accepted: silence the
alarm and power sterilization, with or without the lights. Overloading the
panel has a visible consequence and can be corrected.

The tool room supplies bolt cutters and the SILENCE frame. Cutting the chain
lets the player physically reach Mara, who supplies RELEASE. The low transfer
opening leads to the final frame and splicer. The restored film reopens
discharge. Mounted records, a retained journal, objective guidance and
contextual hints connect the steps.

The three film actions are also the player's route: silence the alarm, release
the patient, then evacuate together. That makes the theme something the player
does. The low transfer passage becomes useful twice: first to reach records,
then to listen from cover before returning to discharge. Optional lighting
gives the circuit puzzle a second safe answer without blocking progression.

The Orderly patrols immediately. Sound draws him to a location; sight starts
pursuit. Walls, closing doors, lockers and two low passages give the player
ways to escape. He remembers a hiding place he saw the player enter. Mara
follows a walkable route and can use the low passages; the Orderly takes the
longer route around them.

## Two implementations, one hospital

[ward13.json](../web/data/ward13.json) defines the hospital's rooms, walls,
furniture, fifteen stairs, tools, doors, clues and patrol. The build generates
matching Unreal constants. Portable C++ comparisons check the native and
browser simulations against the same inputs, including ownership, saves,
collision, circuits, pursuit and the companion.

The implementation is available to inspect:

- [Hospital manifest](../web/data/ward13.json): the connected rooms, tools, clues,
  cover and patrol route.
- [Unreal rules](../unreal/Cutaway/Source/Cutaway/Ward13Rules.h): circuit loads,
  tool ownership, hearing, pursuit, stamina, companion movement and the ending.
- [Unreal stage](../unreal/Cutaway/Source/Cutaway/Ward13Stage.cpp): the physical
  hospital, original characters and props.
- [Unreal game runtime](../unreal/Cutaway/Source/Cutaway/Ward13Game.cpp): the
  player, validated saves, synthesized audio and game transitions.
- [Procedural asset bootstrap](../unreal/Cutaway/Tools/bootstrap.py): material
  families and generated surface maps.
- [Actual-input walkthrough](../scripts/test-ward13-unreal.py) and
  [Shipping verifier](../scripts/verify-ward13-wasm.py): recorded observations,
  renderer cases, packaged-file identity and the release requirements.

The lightweight Three.js chapter makes quick browser testing possible. The
entry game is built separately in Unreal Engine 5.9 MegaJam Preview, using
Epic's Linux Wasm QFE and Emscripten 6.0.10 on the entrant's RTX 4060 desktop.
Editor compilation, rendered gameplay, Shipping packaging and a browser
prototype are recorded as separate results.

The graphics use procedural hospital geometry and textures, original tools and
characters, and synthesized audio. Unreal's licensed basic meshes and built-in
font provide the underlying primitives. [NOTICE](../NOTICE.md) records the
provenance and the separate browser dependencies.

## What testing exposed

- **Stamina and blocked movement.** Held Run could repeatedly restart before
  full recovery in the earlier prototype. Exhaustion now requires full recovery
  and release of Run. Running into a wall produces no running footsteps or
  stamina drain.
  A later simultaneous-touch run found that a straight stick push left a tiny
  sideways value: the player slid slowly along a wall while the interface still
  counted running. A small, continuously scaled dead zone now centers both
  browser and Unreal sticks. The shared rules drain running stamina only when
  actual travel exceeds walking speed. A regression exercises the measured wall
  slide for three seconds, requires full recovery and checks that running noise
  stops; the C++ comparison runs the same inputs.
- **Touch gestures.** One delayed compatibility click could drop a tool after
  Continue. Each touch gesture is consumed once, and movement, looking and
  actions track separate fingers. Tests hold the joystick while using Run,
  jump, crouch, flashlight and pause.
  An actual 844×390 touch check also found the saved game's New Chapter button
  below the viewport. Short landscape menus now place the three entry actions
  on one row, keep the story text above them, and bound every control to the
  visible area. Compact puzzle switches sit below their supply/film readout.
  The Shipping touch checks exercise saved menus in portrait, landscape and a
  568×320 viewport, including a real New Chapter tap.
  A later touch diagnostic measured a 100-pixel swipe as 0.348 radians in the
  first copied observation and 0.400 radians when complete. Its return swipe
  restored the starting view. The walkthrough now requires an observation
  newer than the completed gesture before measuring sensitivity, and waits
  for the pause screen before tapping Restart. The camera bounds and required
  return displacement remain unchanged.
  The first new view must also render before the warm return is timed; its
  half-second response requirement is retained.
  A real portrait Hint tap exposed the platform's default rotation curtain
  covering the otherwise reachable interface. The project's documented Wasm
  page override sets `ue-orientation` to `any`. Its touch check now requires
  the actual canvas at each button's screen position and exercises hints,
  records and saved menus after resizing; no test-only orientation override
  is used.
- **Fair puzzle transitions.** A pursuer could arrive during a paused panel and
  capture the player immediately when it closed. The first fuse installation,
  rescue and restored announcement cause finite listening reactions. Reopening
  panels cannot renew them.
- **Missing cooked materials.** An early Shipping package loaded but omitted
  original hospital surfaces. Explicit cook settings and actual IoStore
  listings now check the map, materials and textures in both BC and ASTC sets.
- **Web saves.** The preview's persistent file mount differed from the game's
  save path. The game uses a bounded, validated browser checkpoint and reports
  denied storage while retaining usable checkpoints in the running session.
  A later Shipping reload exposed an early save replacing the valid checkpoint
  before the new pawn loaded it. Storage-call traces showed the original
  repairs and settings at page startup, followed by a write of initial rules
  before the loader's read. The chapter's `Restart` input handler accidentally
  overrode Unreal's pawn-possession callback. It is now named `RestartChapter`,
  preserving the engine's normal initialization, and a pawn enables saving only
  after its initial restore finishes. Startup tests require the title screen
  to wait for the player's Enter/Continue gesture. The packaged reload test
  checks the earned repairs, tools,
  circuit choices, collected clues and settings after an actual page reload.
- **Mouse capture and menus.** A direct browser mouse-lock release was mistaken
  for the player's Escape key by Unreal's input bridge. This could immediately
  close a puzzle or retry a capture without another input. Input-mode changes
  now let Unreal release its own capture, so the bridge can distinguish a game
  menu from the browser consuming Escape. A separate read-only event recorder
  established the cause; the full Shipping playthrough checks these transitions.
- **Switching away from the web game.** A touch run exposed the chapter
  continuing after a browser focus change. The diagnostic first showed that
  Playwright was forcing the page to appear focused; after removing that
  override, a trusted blur event still did not reach Unreal's application
  deactivation handler. The web input bridge now queues blur, hidden-page and
  page-hide events for the game thread's existing pause, input-reset and save
  path. The Shipping check removes the focus override, switches to another
  real tab, requires frozen danger, then returns and uses a genuine resume tap.
- **Physical readability.** The circuit panel and bedside monitor were turned
  toward the player's approach and the bed in both renderers. Native font
  sizing was checked against actual game captures.
- **Waiting for an input result.** A Shipping tool check read an earlier copied
  observation immediately after collecting the cutters. The recorded state
  showed the cutters in hand, removed from their original position, with the
  pickup message visible. Tool checks now wait for the resulting ownership
  state before checking consumption and reachable dropped items. They still
  send one real interaction and fail if its expected result never arrives.
  A deferred-renderer circuit check exposed the same observation delay: its
  screenshot showed the overload after the assertion had read an earlier
  panel state. Circuit checks now await each applied load response before
  verifying overload reset or either safe configuration. The input and puzzle
  rules are unchanged; a missing response still fails the check.
- **Finishing the physical rescue.** A touch walkthrough stopped just short of
  the ambulance threshold while Mara was following. The route now walks clearly
  beyond that threshold through real input, preserving the existing completion
  conditions. Desktop and touch rescues both passed afterward.
  The ending removes its movement controls, so a queued Run-release cleanup can
  arrive after those buttons disappear. The walkthrough first requires actual
  completion, a living player and zero movement and sprint inputs before
  accepting that cleanup. It then waits for the next rendered camera view and
  verifies Mara is visible beside the player. No observation moves either
  character or completes the rescue.
- **Audio transitions.** Measuring output exposed a procedural ambience stream
  that could stop across title and mute transitions. The component now has an
  explicit lifetime and restart path. The audio checks record audible, muted,
  title-return and repeated-unmute output.
  A later full walkthrough also exposed finite procedural effects retaining
  silent mixer voices after their samples ended. Each footstep and interaction
  tone now has an explicit audio stop time. The full-route check requires those
  voices to finish before measuring ambience, so muting cannot conceal a leak.

## Verification and remaining boundaries

The gameplay harnesses use real keyboard, mouse and touch events. Their QA
interfaces only copy observations; they cannot teleport players, grant tools or
solve puzzles. Tests exercise the complete rescue, wrong puzzle choices,
capture/retry, hidden and observed hiding behavior, dropped tools, distractions,
saves, full stamina recovery, settings and startup recovery. A distraction run
also has to wait in cover for the patrol before crossing exposed triage.

The Shipping release check requires matching packaged files for desktop rescue,
touch rescue and simultaneous touch controls in both forward and deferred
rendering. It checks original cooked assets, browser errors, measured frame
timing, archive integrity and the event's web size limits. Older or incomplete
reports cannot certify a changed package. See the current public verification
report for the completed results rather than inferring a pass from this log.

A separate complete rescue checks default Survival difficulty, including wrong
circuit and film choices, a real reload, Mara following and the ambulance ending.
Its route uses sprint to reach the transfer opening before crouching. An earlier
run was correctly caught while creeping across the exposed records floor toward
cover. The route correction changes real input rather than the pursuer's rules.
Later runs were caught while rushing back through triage with the fuse and
crossing the observation corridor during the patrol. The Survival walkthrough
now closes the actual stores door while working, watches the patrol from cover,
and uses the low linen opening to time its crossing toward Mara.
The judge page links the actual-gameplay recording, the playable Unreal edition,
the source and this log in one place.

On November 16, before the deadline, the final presentation was assembled from
fresh native gameplay. Reviewing the first recording showed that its escape
approach did not clearly frame the ambulance. An additional real-input rescue
of the identical binary held a view of its illuminated rear before the existing
ending conditions completed. The short edit follows the physical tools, stairs,
circuits, low passages, rescue and film restoration in order, at normal speed.
Its audio is the captured game sound with volume mastering. The game-page cover
places original typography over an actual rendered frame; its font provenance
is disclosed in NOTICE. The final startup check also passed all fourteen cases,
including preserving progress through an installed-cache upgrade and reopening
the new release offline.

Chromium touch emulation on the RTX 4060 does not establish performance on a
physical Android device or Brave. Shipping an ASTC texture set does not by itself
establish that it has rendered correctly on a phone. Those distinctions remain
explicit in the release record.

Codex assisted with code, procedural art and sound, testing, debugging and build
automation. The game makes no AI calls during play and requires no account or
API key. The entrant reviews the final artifacts and submits the entry.
