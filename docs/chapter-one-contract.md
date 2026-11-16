# Cutaway — Chapter 1: The House

Historical house proposal from November 14, 2026, following the entrant's request
for a focused opening rescue chapter inspired by Kalipso's KIDNAPPED: Survival
Horror. The entrant then requested an original hospital setting, which became
[Ward 13](ward13-contract.md). Its current route and submission instructions are
in [the handoff](hackathon-handoff.md). This document preserves the earlier
proposal and reference observations.

## Reference actually inspected

- [Kalipso's official game page](https://play.google.com/store/apps/details?id=com.kalipsogames.kidnapped): its description and eight official room screenshots.
- [Normal Mode Gameplay Walkthrough Part 1, VeoGameplay](https://www.youtube.com/watch?v=9cI8Iv2Wj_8): verified the description identifies the same app; inspected 81 public storyboard frames at two-second intervals across its 160-second route.

The sampled sequence shows a house arrival, cellar wake-up, tool pickup, movement through connected domestic rooms, work at a secured captive room, carrying the captive out and an ending. This is an opening walkthrough reference, not evidence that the developer calls it “Episode 1.” Source imagery stays outside the repository and is not published or reused as game assets.

The visual reference is a worn domestic house: human-scale doors and ceilings, wallpaper above timber paneling, carpet and boards, damaged plaster with exposed brick, lamps, a cramped kitchen, utility fixtures, believable furniture and short corridors. The new chapter uses original procedural geometry, textures and audio.

## Playable route

1. Wake in a cellar after investigating Mara's disappearance. Her scratched note establishes the rescue goal. A pry bar on a nearby barrel opens the jammed cellar door.
2. Climb the stairs into a connected house. The same bar opens a seized kitchen cabinet, revealing a fuse. The attacker already patrols the house; his footsteps give time to plan.
3. Bring the fuse to the hallway panel. Its 6 A supply serves Workshop (4 A), Cell alarm (3 A) and House lights (2 A). Power the workshop and disable the alarm within the rating. House lights are optional, so both valid configurations are accepted. An illustrated circuit map explains the effect of every switch.
4. The workshop shutter opens. Find bolt cutters on the workbench. Return to the captive room and cut its chain with the alarm safely disabled.
5. Help Mara out through the rear hall and garden to the waiting vehicle. The ending requires Mara's rescue, not merely reaching an exit alone.

A pantry wardrobe, utility hiding place and a low service opening create real evasion routes. Optional bottles can distract the attacker toward their landing sound. Pickups, installed objects, cut chains and open doors visibly change the room.

## System requirements

- One carried object. Swapping or dropping tools places them in reachable space; an installed fuse cannot be duplicated. Capture and reload preserve earned progress and usable remaining tools.
- The attacker patrols from the beginning. Noise is a current sound level and propagation distance. Walls, doors, vertical separation, sight direction and line of sight affect perception. Break sight before hiding; an observed hiding entry remains dangerous.
- Stamina drains for actual running movement. Blocked input and stationary run requests do not generate footsteps or drain energy. Exhaustion stops sprinting, gives an explicit cue, and permits full recovery. A held request cannot repeatedly restart sprinting at a small threshold.
- Doors and stairs have matching visual and physical behavior. Interactions require reach and a visible route to their target. Objects cannot be used through walls.
- Reading, circuit panels, pause, backgrounding, capture and ending freeze danger. Touch movement, look and action fingers remain independent; compatibility clicks never duplicate an action or activate a newly opened panel.
- The start action enables only after assets load and the first frame renders. Startup recovery preserves saves. Reduced graphics remains available.

## Verification before publication

Complete the route with actual keyboard/mouse and emulated multitouch; test all circuit combinations, failed dependencies, collisions, exhaustion/recovery, perception, hiding, capture, saves and restart. Compare the same canonical rules in portable C++ and JavaScript. Compile and inspect the actual Unreal chapter and capture engine gameplay. Inspect the new rooms visually at desktop and phone sizes.

Physical Android Brave performance remains a separate device check. The qualifying Unreal package and required engine recording remain mandatory for the MegaJam; a browser release or standalone Linux build does not establish entry readiness.
