# Epic AI MegaJam handoff

Theme: **DIRECTOR’S CUT**. Cutaway expresses it through a playable editing rule: one kept prop survives while the rest of the room changes to another take.

Deadline: **2026-11-16 01:59 UTC** (November 15, 8:59 PM Eastern). Source implementation and procedural game content in this repository were created on November 13 during the contest period. The event rules, entrant eligibility, team information, and submission form must be reviewed by the entrant.

## Current deliverables

- A playable three-scene browser prototype with keyboard and touch controls, procedural art and sound, hints, saved progress, pause, restart, replay, and an ending.
- An Unreal C++ source project with matching rules, runtime stage construction, and an editor asset-preparation and Windows packaging workflow.
- Rule checks and automated browser playthrough evidence. The standalone native core passed 2,112 browser/native comparisons.

**Pending:** full Unreal compilation, cooked Win64 build, packaged-game playthrough, and a qualifying gameplay video. The development server has no accessible Unreal installation or licensed source checkout. Source files, native rule tests, and browser downloads are not packaged Unreal deliverables.

## Entry description draft

Cutaway is an escape-room puzzle between movie takes. Keep one prop, change the room at a golden editing mark, and find your way out. Transfer a bridge into a flooded take, carry a lamp to a light sensor, and bring the final reel through several cuts. The game turns the Director's Cut theme into a spatial puzzle: choose what survives each edit.

Use this description after verifying the final engine build. Add the human team owner's and entrants' required contact information directly in the submission form; it is not stored in this repository.

## AI and sourced-assets disclosure draft

Codex assisted with original game code, puzzle design, procedural scene construction, interface, textures, synthesized music and effects, test automation, and build scripts. No hosted AI is used during gameplay. The Unreal game references built-in engine Cube/Cylinder meshes and font. Original materials and wood texture are procedural. There are no marketplace packs or tutorial-derived levels. The separate browser prototype uses Three.js under MIT; it is not the submitted Unreal runtime.

## Suggested 45-second engine gameplay recording

Record at 1920×1080 or higher from the actual packaged Unreal game. Start from scene 1.

| Time | Gameplay to show |
| --- | --- |
| 0–8 s | Show the workshop, bridge, and closed exit; keep the bridge. |
| 8–18 s | Cut to the flood, show the retained bridge and opened exit, and cross. |
| 18–30 s | Keep the lamp, carry it over the workshop bridge, and cut to the night take at the far mark. |
| 30–42 s | Keep the reel in B, return to A, cross, and cut to C with the reel. |
| 42–45 s | Show the final exit and ending. |

Editing clips for length is fine; each gameplay clip must come from the engine package being submitted. Keep the video between 30 and 60 seconds. A browser-prototype teaser must be labeled separately.

The entrant must submit manually; the official rules prohibit automated entry submission. This project does not create an Epic account, accept engine licenses, provision paid compute, or submit on the entrant's behalf.

Official event: <https://itch.io/jam/2026-epic-ai-megajam>
