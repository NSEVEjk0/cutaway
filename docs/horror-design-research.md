# Cutaway puzzle-horror reference study

Primary publisher/developer material reviewed on November 13, 2026. These are design references, not a ranking of lifetime sales or a prediction that Cutaway will receive a grant. No assets, maps, characters, story, or game code from these games are reused.

## What the reference games actually do

| Reference | Supported mechanics | Lesson for Cutaway |
| --- | --- | --- |
| [Alien: Isolation — publisher's Steam page](https://store.steampowered.com/app/214490/Alien_Isolation/) | A dynamic, reactive Alien uses its senses to hunt the player. The player scavenges, improvises, hacks systems, and chooses evasion or distractions. The detailed Sevastopol setting makes exploration part of survival. | A hunter is interesting when the player has understandable ways to influence it. Use visible routes, sound investigation, cover, and escape options; avoid a monster that simply knows the player's position everywhere. |
| [Amnesia: The Bunker — developer's Steam page](https://store.steampowered.com/app/1944430/Amnesia_The_Bunker/) | An ever-present monster reacts to player actions and sound. Light, scarce supplies, exploration, experimentation, and multiple solutions shape survival in a semi-open space. Its update offers custom settings and new stalker behaviors. | Connect the existing cut mechanic to danger: edits and jumping make sound, while crouching and cover reduce exposure. Make puzzle dependencies readable and let the player retreat to reconsider a solution. |
| [Outlast — developer's Steam page](https://store.steampowered.com/app/238320/Outlast/) and [Red Barrels game page](https://redbarrelsgames.com/games/outlast/) | The player is not a fighter: running and hiding are survival tools. The developer describes stealth and parkour-inspired platforming, an asylum mystery, and unpredictable enemies. | Jumping and crouching should serve authored routes and escapes, rather than being decorative buttons. A low passage or cover route should have a clear physical purpose. Give the player a concrete investigation/escape goal. |
| [Resident Evil 7 — publisher's Steam page](https://store.steampowered.com/app/418370/Resident_Evil_7_Biohazard/) | First-person exploration and tense atmosphere inside an abandoned southern farmhouse bring the player close to the setting. | Each location needs its own architecture, materials, lighting, and story clues. Changing the wall color of the same room will not provide the sense of exploring a new place. |

The facts above come from the publisher-authored descriptions on the pages, also retrieved through Steam's public app-details endpoint. The sources do not establish that any single mechanic caused a game's commercial success. Capcom's sales page and the separate Alien/Feral pages were unavailable during this lookup, so no sales totals or Android-port claims are inferred from them.

## Robustness is part of horror design

[Frictional Games' Bunker accessibility patch](https://frictionalgames.com/2024-01-amnesia-the-bunker-accessibility-patch/) explicitly added reduced camera motion, reduced weapon sway, closed captions, directional subtitle indicators, reduced enemy perception, and interaction modes that avoid input holds. Its bug fixes include a stalker spawning too early, seeking an unreachable retreat position, player geometry traps, and save-camera problems. These are useful concrete reminders: controls and navigation failures destroy suspense instead of improving difficulty.

## Decisions for this project

These are implementation choices informed by the references, not claims about how the other games' internal AI works.

1. **Explain the player role and objective immediately.** The player is trapped in a corrupted film and must recover its ending. Keep one prop, change takes at an editing mark, solve the location's mechanism, and escape before the Cutter finds them. A short first objective should demonstrate the rule before the first pursuit.
2. **Use three visibly different locations.** Give each level a material palette and a puzzle theme. The abandoned cinema teaches projection power and editing; the flooded hospital demands routing and a retained lamp; the rooftop broadcast tower combines take-specific clues and the final reel. Their coordinates live in the canonical game manifest.
3. **Make harder puzzles out of dependencies.** A visible clue describes which take and prop a station needs. Success permanently changes an observable station state. Later levels require more steps and returning through earlier spaces; they should not require guessing an unexplained number or trying arbitrary combinations.
4. **Give the hunter a fair information model.** Patrol, investigate sound, chase when sight is clear, and search a last-known position after sight is lost. Obstacles must block both movement and vision. The hunter should not walk through walls or instantly appear next to the player. A warning/grace period at arrival gives a chance to orient.
5. **Make movement meaningful.** Jump over appropriate low barriers, crouch under low passages, and move quietly behind cover. Jumping and loud actions increase the hunter's interest. Crouching reduces noise and changes player height. The large gap should still require its authored solution; jumping must not erase the main puzzle.
6. **Keep tension recoverable.** Capture restarts from a clear checkpoint and preserves earned station progress where appropriate. Pausing, reading a modal, changing scenes, finishing, or returning from a background tab must not let the hunter kill a player who cannot act.
7. **Communicate danger through more than darkness.** Distinct footsteps, a warning cue, and readable threat captions support players without headphones. Use darkness to frame the space while preserving sight of paths, clues, interactable props, and escape routes.
8. **Make touch controls deliberate.** Put the movement stick on the left, looking on the right, and large jump/crouch/interact buttons within reach. Toggle crouch to avoid requiring a third finger. Keep browser zoom/scroll from stealing gameplay gestures. Preserve controls and the camera through portrait/landscape changes on phones and tablets.
9. **Offer reduced motion and a forgiving story setting.** Camera bob, chase shake, and flashes should be reducible; captions should not depend on audio volume. Lower hunter pressure can preserve the same puzzle content. Difficulty should add meaningful pressure, not force everyone to tolerate motion or rapid multitouch.
10. **Verify the actual transitions.** Tests should exercise all three puzzle solutions, blocked bypasses, jumping/landing, crouch passages, noise response, obstacle-aware pursuit, capture/recovery, pause, restart, saved progress, and phone/tablet input. Emulated touch/layout checks should be described as emulation; real Android hardware is needed for a device performance claim.

## Scope and differentiation

The distinctive rule remains that one selected prop survives a cut while the room changes. The horror should interact with that rule: deciding where and when to edit changes both the puzzle route and the danger. Textured rooms, a monster, and a chase alone are familiar genre features. The strongest demonstration is a player deliberately choosing a prop, making a risky edit, avoiding the resulting investigation, and completing a location-specific mechanism.

This research supports a focused, complete puzzle-horror slice. It does not justify describing a small prototype as equivalent in scope, fidelity, content volume, or production budget to the reference games.
