# Cutaway: The Last Take — mission and puzzle plan

Historical plan for the earlier three-location film campaign. The entrant
changed the scope on November 14 to the original hospital rescue in
[Ward 13](ward13-contract.md), which is the released chapter. This document
preserves the earlier design decisions alongside their source implementation.

This is the story direction the user approved on November 14, including the later constraints: clever connections, visible clues, moderate difficulty, and a complete first playthrough targeted at 15–20 minutes. That duration is a design target; it requires playtesting.

## The mission

Bring your sister Mara out of the film by restoring the escape scene that was cut out.

You are a film editor. Mara disappeared on the last night of a troubled production. A recovered reel shows her moving after the moment she supposedly vanished. When you play it, you enter its unfinished scenes. The film decides which version of a room is real; the masked Cutter enforces the old edit.

The central rule is visible and consistent: at a gold splice mark, one kept object survives a change of take. Repairs written into the film and clues already understood stay with you. Other physical props return to their authored takes. The final rescue asks the player to apply this same rule to Mara.

## Story sequence

1. **The Projection House — find her route.** A brief opening names Mara and gives the immediate objective. Restore projection power and the exit circuit. Preserve the stage bridge when switching into Blackout. A production note shows that the last shot was shortened; Mara's handwritten correction hints that the missing seconds mattered. The Cutter becomes active after the player has had time to learn the rule.
2. **The Sunken Ward — recover what she carried.** The ward is the next scene in Mara's escape. A burst effects pipe flooded the emergency lantern cabinet. Follow its plumbing diagram, stop the inlet, drain it, then release the latch. Keep the lantern, cross while A's bridge still exists, and switch at the far splice mark. Its battery feeds the dark ward's exit connector. A short edit approval reveals the player's own signature on the decision to cut before Mara got out.
3. **Dead Air — restore the missing seconds.** Bring the ward's lantern to the tower. Its battery also powers the inspection lightbox on A's raised service platform. Collect the underexposed key fragment, find the door fragment and master reel in B, return through A, then find the last fragment across the gap in C. Restore the three shots in a causal order: key, unlocked door, escape. Clues show the relevant changes in the actor's hands and the door; the player does not guess a number.
4. **The last cut — keep a person.** Loading the restored reel leaves it in the projector and releases Mara into C. The physical reel has served its purpose. Mara's line and the splice label explain the remaining problem: she will disappear in the old take unless the player keeps her. Select Mara, make the final cut to A, and reach the exit together. The ending is the reward for using the mechanic, with a short closing image and “Don't cut yet.”

The guilt reveal has one practical consequence: the player now repairs the exact missing action their earlier edit removed. It does not introduce a separate mythology, additional campaign, or mandatory exposition chain.

## Puzzle connections and clues

| Puzzle | What the player can observe | Inference and action | Connection |
| --- | --- | --- | --- |
| Cinema power | Supply capacity, each circuit's load, a projection/exit wiring diagram | Turn off the house lights; feed the projector and door release | The film must play and its next route must open. |
| Retained bridge | A has a bridge; Blackout has an exit and a gap | Keep A's bridge before cutting to B | First safe demonstration that an edit can preserve something useful. |
| Flooded cabinet | Incoming water, an outlet and an underwater latch; nearby diagram | Stop the source, drain, then unlatch | The lantern is retrieved safely and becomes an actual tool. |
| Ward crossing | A has a bridge; C's exit has a battery connector | Keep the lantern, cross A, then cut to C from the far side | Planning matters because the player cannot keep both lantern and bridge. |
| Inspection lightbox | Matching lantern/lightbox connector; unreadable negative on a reachable platform | Use the recovered lantern to inspect the first fragment | An object changes jobs across locations. Jumping has an authored purpose. |
| Missing ending | Key on a hook, then key in a door, then an open doorway; master reel in B | Collect and order the shots, then load the reel | Film continuity is a visible causal puzzle, with meaningful travel between takes. |
| Rescue | Mara appears only in restored C; the projector has retained the reel; A's exit is the route home | Keep Mara through the last cut | The final action reuses the taught one-object rule and completes the personal mission. |

Give each required clue a recognizable object, readable lighting and a short label. Collected instructions remain accessible in the journal. A contextual objective points to the current task, not a solved combination. A hint gives increasingly direct help when the player asks. Each clue should fit in a brief reading pause, normally under 60 words.

Production humor is small and useful: a bridge label says “NOT LOAD-BEARING IN TAKE B”; a crew correction says “Keep it. The paperwork won't survive the cut.” The lantern label's “SCENE USE ONLY” has Mara's addition, “Tell the flood.” These annotations teach the mechanic or establish her character.

## Pacing and presentation

The first power puzzle should be solvable in roughly two minutes. The cinema teaches one thing at a time, the ward combines two dependencies, and the tower combines the learned rules. Allow observation between encounters; pause danger during reading, puzzles and menus. Wrong answers give an explanation and a recoverable state. Capture preserves earned puzzle work. Story mode offers the same puzzles with more thinking time; Survival increases pursuit pressure.

Use a coherent film-set style: warm projection beams and velvet in the cinema, cold tile and wet reflections in the ward, wind, steel gantries and a distant dawn at the tower. Interactable silhouettes, doorway shapes and safe footing must remain readable in every take. The kept item has a consistent accent. Mara's warm silhouette must be clearly different from the Cutter's dark, masked shape. Test the actual renderer before describing visual quality as verified.

## Research that supports these decisions

Reviewed primary publisher/developer descriptions and design articles on November 14:

- [Frictional's five SOMA design pillars](https://frictionalgames.com/2013-12-the-five-foundational-design-pillars-of-soma/) explicitly connect puzzles and hostile encounters to story, require environmental details to make sense, and seek themes that emerge through player action. This supports making the final rescue an application of the cut rule.
- [Outer Wilds, publisher description](https://store.steampowered.com/app/753640/Outer_Wilds/) describes a changing world and exploration that uncovers a connected mystery. For this short game, use learned information and observable take changes to motivate revisiting a location.
- [Return of the Obra Dinn, developer description](https://store.steampowered.com/app/653530/Return_of_the_Obra_Dinn/) frames the game as exploration and logical deduction. The film puzzle therefore uses evidence in images rather than arbitrary codes.
- [INSIDE, developer description](https://store.steampowered.com/app/304430/INSIDE/) connects narrative, action, puzzles, restrained art and sound. The application here is clear silhouettes and environmental storytelling, not copied characters or scenes.
- [Portal's developer commentary transcript](https://theportalwiki.com/wiki/Portal_developer_commentary), hosted by the community Portal Wiki, records Valve's explanations of teaching a rule before combining it, visibly demonstrating a tool, correcting mistaken player assumptions, and making the final challenge use trained abilities. Treat this as a community-hosted transcript, not a new Valve publication.
- [SOMA's audio director on sound](https://frictionalgames.com/2015-09-soma-behind-the-sound/) explains location-specific soundscapes and audio grounded in the objects that emit it. Use projector rhythm, pipe/drain sounds and tower wind as both identity and functional feedback.
- [SOMA Safe Mode](https://frictionalgames.com/2017-11-what-is-somas-safe-mode/) and [The Bunker's accessibility patch](https://frictionalgames.com/2024-01-amnesia-the-bunker-accessibility-patch/) support preserving puzzle/story access with adjustable pressure, readable cues and reliable controls.

The earlier [horror reference study](horror-design-research.md) covers Alien: Isolation, Amnesia: The Bunker, Outlast and Resident Evil 7. The techniques above are design interpretations. No plots, characters, assets, maps or code from those games are reused.

## Required walkthrough evidence

Verify complete success and recovery routes in browser rules, portable C++, the actual Unreal runtime and its packaged target:

- Overload rejection, successful power restoration, bridge retention, unsafe cuts and release protection.
- The real crouch passage, safe/unsafe cabinet actions, undo/reset, lamp availability, ward crossing and its exit connector.
- Lantern/lightbox gating, jump/platform reach, all fragments, reel pickup, transport and the required film order.
- Reel loading, Mara becoming available only after restoration, keeping Mara, the final A cut, and refusing to finish without her.
- Capture and reload before and after restoration, preserved earned work, full restart, finished save and replay.
- Every keyboard, mouse and touch control; simultaneous joystick/action/look input; cancellation, pause, portrait/landscape layout, journal, hints, audio and visual settings.
- Visible geometry agrees with collision; the hunter respects cover and noise; clues and paths remain readable; the ending is rendered and audible with captions.

The qualifying deliverable remains a real packaged Unreal game for an accepted target and a 30–60 second engine gameplay recording at 1920×1080 or higher. Editor compilation, browser tests and portable C++ results certify different parts of the work.
