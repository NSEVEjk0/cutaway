# Cutaway horror upgrade — shared implementation contract

Archived implementation plan for the earlier film campaign. The current
hospital chapter is defined in [Ward 13](ward13-contract.md); its build,
controls and submission steps are in [the handoff](hackathon-handoff.md).

The player is a film editor trapped in three abandoned filming locations. Recover the missing film and escape a masked pursuer, the Cutter. A gold editing mark changes the room's take, while one anchored prop survives the change. Teach this plainly, then add harder puzzles, physical shortcuts, sound, and fair pursuit.

Browser release v2 is an original puzzle-horror game, with three distinct locations. The Unreal source must be updated to the same manifest and core rules, but remains explicitly uncompiled until an engine is accessible. Do not promise an award or an APK.

## Ownership

- Rules agent: `web/data/puzzles.json`, `web/src/rules.mjs`, `tests/rules.test.mjs`; geometry and station data, physics, hunter simulation, puzzle state, hints, saved-state validation. Send the initial manifest promptly so renderer work can use real coordinates.
- Renderer agent: `web/src/world.mjs`; three locations, all materials textured, animated pursuer and held props, flashlight, efficient lighting and resource disposal. Export `FilmSet` with the API below.
- Root: HTML, CSS, controls/UI, audio, browser integration, PWA, browser/live tests, deployment, release docs.
- Native agent, assigned after research: generated native data, portable native rules/tests and Unreal runtime/source build workflow.

## Manifest

Keep `takes` with IDs A/B/C and `objects` with bridge/lamp/reel metadata. A scene overrides object positions with `objectPositions: {lamp:[x,z], reel:[x,z]}`. `scene.world` has `halfWidth`, `halfLength`, `gapHalfLength`, `bridgeHalfWidth`, `start:[x,z]`, `nearMark:[x,z]`, `farMark:[x,z]`, `markRadius`, `exitZ`. `scene.native` maps prop IDs to take indexes as before. `takeCount`, `goalTake`, `required`, and `farEditingMark` remain explicit. Scene `takeNames` can replace the global take names.

Each scene adds `location` (cinema/ward/tower), `name`, `subtitle`, `intro`, `hints`, `exitFlags:[id]`, `obstacles`, `stations`, `hidingSpots`, and `hunter`.

An obstacle is `{id,x,z,w,d,minY:0,height,kind,takes?:[0,1,2]}`; height is its top elevation, not thickness. Matching rendering and collision are mandatory. Normal obstacles can support a landed player on their tops; ceiling/duct obstacles with minY>0 require crouching if the standing capsule overlaps them. Keep all important walls/obstacles in this manifest. Decorations outside walkable space can be visual only.

A station is `{id,kind,label,position:[x,z],y?:number,minPlayerY?:number,reach?:number,takes:[...],text?,choices?,solution?,grants?:[flag],requires?:[flag]}`. Kinds are note/code/sequence/switch. `choices` is a list of `{value:number,label:string}`; code stations default to digit choices 0–9. A sequence/code opens an interface; submission goes through `solve`. Notes are stored in `state.notes` by ID and their text is shown in the journal. Readable real-world clues must support each solution.

A hiding spot is `{id,label,position:[x,z],reach?:number}`. E enters/leaves a closet. An observed entry is unsafe; the hunter remembers that hiding place and can capture the player after a clearly signaled search.

Hunter data has `spawn:[x,z]`, `route:[[x,z],...]`, `wakeFlag?:string`, `graceTime`, `patrolSpeed`, `chaseSpeed`, `visionRange`, `hearingRange`. Use deterministic, occlusion-aware navigation. No teleporting onto the player. Each map needs retreat routes and hide spots.

## State and rules API

State keeps `scene,take,kept,x,z,cuts,completed`, plus `y` (feet elevation), `vy`, `grounded`, `crouched`, `flashlight`, `stamina` (0–100), `noise` (0–1), `time`, `dead`, `hiding` (spot ID or null), `flags` (boolean map), `notes` (IDs), `hunter`, `deaths`, `difficulty` (standard/story), `jumps`, and optional internal cooldowns. Hunter has at least `x,z,mode,heading,alert` (0–1). Modes: dormant/patrol/investigate/search/chase/stunned. All returned states must be serializable and independent of a browser.

Export these functions:

```js
makeState(data, scene=0, difficulty="standard")
sceneFor(data,state)
worldFor(data,state)
objectInfo(data,state,id) // name, portable, position, reach
hasObject(data,state,id,take=state.take,kept=state.kept)
objectOnSet(data,state,id)
nearbyObjects(data,state) // prop IDs
walkable(data,state,x,z)
editingMark(data,state) // near/far/null
keep(data,state,id) // result
cut(data,state,take) // result; no airborne cuts
move(data,state,dx,dz) // legacy geometric substep helper
step(data,state,{moveX,moveZ,sprint},dt) // physics, stamina, noise, hunter, exit
jump(data,state) // result
crouch(data,state,on=undefined) // result; prevent standing in a low duct
toggleLight(data,state) // result
nearbyTarget(data,state) // {type:'prop'|'station'|'hide'|'leave',id,label} or null
interact(data,state,id) // result with kind note/code/sequence/switch/hide/leave/prop
solve(data,state,stationId,values) // result with an array of numbers; validates proximity/take
exitOpen(data,state)
exitReason(data,state)
objectiveText(data,state)
nextHint(data,state) // index into scene.hints
retry(data,state) // a safe checkpoint, solved flags/notes retained, hunter grace reset
serializeProgress(data,state,finished=false) // returns v2 JSON string
loadProgress(data,raw) // validated v2 {scene,finished,state}, or null; v1 can migrate to a fresh scene
```

Every result has `{ok,state?,reason?,message?,kind?}`. Opening a note or puzzle does not advance simulation while its interface is open. Correct puzzle solutions set flags, emit a noise that the hunter can investigate, and update the exit. Capture permits a clear checkpoint retry. Test actual puzzle paths, fail/recovery paths, crouch/stand/jump, occlusion, noise, pursuit, hiding, saved-state rejection, and all three endings.

## Level intent

1. **The Projection House / cinema.** Velvet seats, damaged posters, projector, balconies and stage pit. A legible three-part poster clue sets the projection breaker. Anchor the workshop bridge, cut to blackout, and cross. First level only permits near-side cuts, so the bridge puzzle cannot be bypassed. Power activation wakes the hunter after a generous teaching window. Exit requires a power flag and Take B.
2. **The Sunken Ward / ward.** Wet tiles, stained concrete, rusty pipes, beds and service ducts. Crouch through a real low service passage to find the valve-order clue; solve the drain system, then carry a lamp over Take A's bridge and use the far mark to enter Take C. Exit requires the drain flag and anchored lamp. Wider labyrinth and greater hunter pressure. Include a useful jumpable low obstacle/shortcut.
3. **Dead Air / broadcast tower.** Rusted gantries, cables, transmitters, fog and antenna silhouettes. Piece together a transmitter sequence from distinct take-specific clues; at least one clue needs jumping onto a reachable low platform. Keep the reel from B, return to A for its bridge, cross, and cut to C for the final relay. Exit requires aligned relay and anchored reel. Most demanding spatial puzzle and pursuit, with fair hide routes.

Exact layout coordinates and numeric solutions are the rules agent's choice; document supported solutions in the manifest and test them. Avoid puzzle gates that merely require opening a note after the player already knows its answer.

## Controls and renderer

Desktop: WASD/arrow movement, mouse/drag/left-right look, Space jump, C/Control crouch, Shift sprint, E interact, Q next take, 1/2/3 select take, F flashlight, J journal, H hint, Escape pause. Mobile/tablet: joystick, drag-to-look, and distinct accessible interact/jump/crouch/flashlight/cut/sprint buttons. Don't make a joystick automatically sprint.

`FilmSet(canvas,data)` exposes `renderer`, `camera`, `canvas`, `setState(state)`, `resize()`, `adaptQuality(rawDelta)`, and `render(state,mode,yaw,pitch,moving,dt,reducedMotion)`. The camera eye is at state.y + standing height 1.65 or crouched height .94. Yaw zero looks down -Z. Scene hash rebuilds only on scene/take/kept/flags changes, not movement or hunter updates.

Textured wood, fabric, plaster/brick, concrete, tile, rusted metal, glass/water, props, and the pursuer. Procedural maps are fine and should include bump/roughness variation where useful. Distinct silhouettes and palettes must make locations recognizable. No copied horror-game assets. Use bounded texture/material caches and dispose replaced resources. Target phone/tablet performance with limited dynamic shadows, sensible pixel ratios and instanced repetition. Hunter animation and light changes happen without rebuilding the entire map.

Browser output will be labeled as the browser game/prototype, with clear uncompiled Unreal status in build notes. It should also be installable as a PWA and playable offline after caching, without confusing it with an Android APK or compiled Unreal package.

## v0.3 interface and rule revisions

Stations retain note/code/sequence rule kinds. The `ui` field selects `power`, `valves`, or `film`. `slotLabels`, `initial`, `loads`, `capacity`, choice `art`/`detail`/`note`, `successText` and `wrongText` make operations readable. `requiredNotes` and `requiredProp` are enforced in browser and portable C++ solving. Cinema power uses [0,1,1] (house lights OFF, projector ON, exit sign ON, 6 units); cabinet uses [3,1,2] (stop inlet, drain, open latch); film uses [2,1,3] (take key, unlock, escape), requiring all three fragments and the reel. Notes share procedural SVG illustrations with the browser panels.

Sprint input stands the player up only where the standing capsule fits. Touch actions fire from non-primary pointerdown, with compatibility click suppression. Movement and look pointers are independent and reset on cancellation/capture loss/pause. The browser regression measures movement over simulation time and checks simultaneous touches rather than asserting only a button toggle.
