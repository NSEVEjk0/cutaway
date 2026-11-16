# Cutaway: Ward 13 — page and submission copy

Editable draft for the entrant to review and personalize on itch.io. Team:
**gamebuddies**. Entry: **solo**. The entrant supplies their own member details
and makes the final submission. Upload **gamebuddies_CutawayWard13.zip** and
select **Solo Driver** where the form offers that modifier.

Use <https://cutaway-lab.vercel.app/build-notes.html> as the entry's supporting
page. It leads to the actual Unreal game, gameplay recording, source and
development log, and includes controls plus an optional full rescue route.
For **Glass Box**, include the development-log link in the jam form before
the deadline. For **OpenAI Awards**, answer the optional product-use question
with the Codex contribution below. AI use alone does not add points to the
seven main judging criteria. Only list other partner tools or features if
they were actually used.

## Short description

Rescue Mara from a hospital whose emergency film is missing its ending.

## Game page

Mara is alive in Observation 13. The hospital's emergency rehearsal film has
lost its final minute, and discharge stays closed.

Begin in recovery B1. Carry one tool at a time. Pry open physical doors, repair the
emergency supply, and follow the records Mara left behind. The Orderly patrols
the connected hospital: he hears running and loud tools, follows what he sees,
and remembers a hiding place he watched you enter. Break his sight, use the low
transfer passages, and give him a different sound to investigate.

Find Mara, restore the surviving film, and reach the ambulance together. The
ending requires her to arrive beside you.

**DIRECTOR'S CUT:** the hospital's edited film has withheld a patient's escape.
You restore that missing ending through the rescue itself.

Choose **Story** for a gentler pursuit or **Survival** for more pressure.
Mounted records, the journal and contextual hints help connect the puzzles.
Reading and puzzle panels pause danger. Checkpoint retries retain earned
tools, clues and repairs.

Desktop controls: **WASD** move, **mouse** look, **E** interact, **Shift** run,
**C** crouch, **Space** jump, **F** light, **X** drop, **Q** throw a carried
bottle, **J** journal, **H** hint, **Escape** pause. Puzzle panels also accept
**1/2/3**, **Enter** and **Backspace**.

Touch controls: move with the left stick and look with another finger. The
separate action buttons work while movement is held. Tap Run again to walk;
after exhaustion, recover fully before starting another sprint.

The Unreal game needs WebGPU and shared-memory support. Engine input verification
uses desktop Chrome on the RTX 4060. A separate lightweight WebGL chapter is available
at <https://cutaway-lab.vercel.app>. The public build report identifies the
verified platforms and the remaining physical Android Brave testing boundary.

- [Unreal game and download](https://cutaway-lab.vercel.app/build-notes.html)
- [Unreal gameplay video](https://cutaway-lab.vercel.app/downloads/cutaway-ward13-unreal-gameplay.mp4)
- [630 × 500 game-page cover](https://cutaway-lab.vercel.app/assets/itch-cover.jpg)
- [Source](https://github.com/NSEVEjk0/cutaway)
- [Development log](https://github.com/NSEVEjk0/cutaway/blob/main/docs/development-log.md)
- [Verification report](https://cutaway-lab.vercel.app/verification.json)

## AI and tools disclosure

OpenAI Codex assisted with the original game code, hospital construction,
procedural surface maps, interface, synthesized music and effects, test
harnesses, debugging and build automation. The entrant directed the rescue
mission, reference, hospital setting and quality priorities. Gameplay makes no
AI calls and requires no account or API key.

The submitted game uses Unreal Engine 5.9 MegaJam Preview with Epic's Linux Wasm
QFE and Emscripten 6.0.10. Python and Node.js support generation, builds and
testing. The separate lightweight browser chapter uses Three.js. The existing
RTX 4060 ran engine builds, rendering and gameplay recording. The project does
not claim unimplemented runtime NVIDIA features or use of other partners' AI
asset tools.

Kalipso's KIDNAPPED: Survival Horror informed physical tools, stealth and
pursuit. Ward 13's hospital, story, geometry, characters, assets and puzzle route
are original; no reference-game code or assets were reused. Unreal supplies its
licensed basic meshes, font and web-page template. The project enables its
portrait interface through that template's documented setting. Full provenance
is in [NOTICE](../NOTICE.md).

For the OpenAI question, describe the Codex work above. For Glass Box, provide
the development-log link. Use the [handoff](hackathon-handoff.md) for the final
ZIP naming, SharedArrayBuffer setting and submission steps.
