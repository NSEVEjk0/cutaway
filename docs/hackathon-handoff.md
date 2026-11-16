# Cutaway: Ward 13 — Epic AI MegaJam handoff

**Mission:** rescue Mara from Observation 13, restore the emergency film's missing minute, and reach the ambulance together. The theme, **DIRECTOR'S CUT**, is a physical puzzle: the hospital's edited safety film omits its patient discharge. Restore SILENCE, RELEASE and EVACUATE to give the patient an ending.

The recorded deadline is **2026-11-16 01:59 UTC**. Review the [official event page](https://itch.io/jam/2026-epic-ai-megajam) and its current rules for eligibility and submission. The entrant submits personally; this project does not create an account, accept an engine license or submit an entry.

## The current chapter

Ward 13 is an original, connected hospital. The earlier film campaign is retained in source. Its canonical data is `web/data/ward13.json`; the build generates the matching Unreal manifest.

1. Find the pry bar beside the recovery bed. Open the jammed basement door and climb fifteen physical stairs.
2. Use that same bar on the medical-stores cabinet. Close the stores door while working and listen before crossing triage. Install its fuse in the emergency panel.
3. Sterilization draws 4 A, the ward alarm 3 A and lights 2 A. Keep within 6 A, power sterilization and silence the alarm. Lights are optional; both safe configurations work.
4. Take the bolt cutters and retain SILENCE. The low linen passage offers cover from the Orderly's corridor patrol; listen there before crossing toward Observation 13.
5. Cut Observation 13's chain and help Mara. She supplies RELEASE and follows through the low patient-transfer opening into film records.
6. Retain EVACUATE and restore SILENCE → RELEASE → EVACUATE on the splicer. Incorrect sequences do not open discharge.
7. Return through patient transfer to Observation 13, then leave through emergency discharge. Listen before entering the corridor and wait for Mara at the ambulance. The ending requires her actual position beside the player.

The Orderly patrols immediately. Recent noise draws him to a sound; sight starts pursuit. Walls and doors block sight, and observed hiding entries remain dangerous. The low passages fit the player and Mara; the Orderly takes the longer route. The first fuse installation, rescue and announcement briefly interrupt his routine, with visible feedback; repeated interactions and switch changes cannot renew those reactions.

One tool can be carried. Swapping leaves the previous tool reachable. The fuse and thrown bottle are consumed. Stamina drains with real running movement and recovers to 100%. Exhaustion requires releasing Run before another sprint; blocked movement produces no running footsteps. Reading, puzzle panels, pause and backgrounding freeze danger. Saves and retries preserve earned repairs, clues, tools and rescue progress.

## Deliverables and verification

The [public build notes](https://cutaway-lab.vercel.app/build-notes.html), `build.json` and `verification.json` identify the released edition and exact artifacts. The lightweight Three.js browser chapter and the Unreal game are separate builds. A source archive, portable C++ check or compiled editor module does not certify an accepted package.

Use `npm test`, `npm run test:native`, `npm run test:e2e` and `npm run test:startup`. The tests exercise real keyboard, mouse and simultaneous touch events, complete rescue, incorrect circuits and films, pursuit, capture/retry, saves, exhaustion, blocked movement, screen layouts, startup recovery and upgrades from cached releases. QA snapshots are read-only. Release packaging rejects stale or failing fingerprints.

For Unreal, use [the project instructions](../unreal/Cutaway/README.md). The existing RTX 4060 desktop has UE 5.9 MegaJam Preview, its matched compiler, Epic's official Linux Wasm QFE and Emscripten 6.0.10. Run compilation and asset preparation separately from cooking. Preserve the installed engine and existing caches.

Required engine evidence is recorded separately in the editor, runtime, Wasm and video reports. Confirm the current source fingerprints, successful Shipping stage scan, actual packaged-game boot and gameplay, and the video file's duration and resolution before describing the entry artifacts as ready. Physical Android Brave performance requires a device check; Chromium touch emulation alone does not establish it.

The final Wasm verifier requires six passing cases against identical packaged files: desktop rescue, touch rescue and simultaneous touch controls for both forward and deferred rendering. It also checks optional actions, real sound muting, save reload and fault recovery, full stamina recovery, frame timing, the original assets in both texture-set containers, ZIP integrity, an entry page at the ZIP root, and the 500 MB total/200 MB per-file web limits. Run it before release packaging; a boot-only or stale report cannot certify the entry.

Accepted targets recorded from the event are Windows, macOS, Android, iOS and the special UE 5.9 Shipping Web target. Standalone Linux development output and Pixel Streaming are separate deliverables. Desktop BC and mobile ASTC texture support require their own cooks and browser checks.

## Publish and submit the verified build

Ready-to-adapt game-page text, credits and the OpenAI/Glass Box details are in
[submission-copy.md](submission-copy.md).

The hosted Unreal edition lives at <https://cutaway-lab.vercel.app/unreal/> when
its verified release is published. The root URL remains the lightweight WebGL
chapter. The hosting build uses `scripts/prepare-vercel-release.py` to fetch the
public release artifacts, check their SHA-256 hashes, and expand the exact tested
Shipping files. Browser threads require the isolation headers in `web/vercel.json`.
Container range requests must remain uncompressed; whole-file requests can use
the packaged Brotli siblings.

The entry is **gamebuddies**, a **solo** Unreal Engine entry. Select **Solo Driver**
where the form offers that modifier. The entrant completes these steps personally:

1. Create or edit the itch.io game page as an HTML game and upload
   **gamebuddies_CutawayWard13.zip**, with `index.html` at the archive root.
   Use the [630 × 500 cover](https://cutaway-lab.vercel.app/assets/itch-cover.jpg)
   for the game-page image.
2. Under **Embed options**, enable **SharedArrayBuffer support**, save, and
   confirm the option remains enabled. The surrounding itch.io page must be
   isolated for Unreal's threads to work.
3. Open the resulting page in a current desktop Chrome or Edge and start the
   actual game. Attach the 30–60 second **cutaway-ward13-unreal-gameplay.mp4**
   recording and link the public source and development log.
4. Review the event's eligibility, credits and AI disclosure, then submit the
   itch.io game to the jam before its deadline. Publishing files to the project
   site or GitHub does not submit the entry. The entry form also needs the team
   name and each member's name and Epic-linked email. Include the development-log
   link when entering the Glass Box modifier and list the tools actually used.

The official rules score ambition and innovation, theme, fun, gameplay, visuals,
level design and audio at up to five points each. A tie gives fun double weight.
AI use provides context rather than adding points by itself. The supporting
page leads with the actual Unreal play link and recording, explains the theme,
and offers controls plus an optional rescue route. Include the development log
before the deadline for Glass Box and answer the OpenAI product-use question
with the disclosed Codex work. The currently linked [English rules](https://epicgames.box.com/s/a7xcgl07fqoieeb99sjtd3juhj4agc4z)
were checked on November 15; the entrant still confirms their own eligibility.

## A 55-second gameplay recording

Record the actual engine game at **1920×1080 or higher**, using clips that show the submitted chapter. Keep the final video between **30 and 60 seconds**.

| Time | Show |
| --- | --- |
| 0–8 s | Recovery room, visible pry bar and jammed door. |
| 8–15 s | Physical stairs and the same tool opening medical stores. |
| 15–24 s | Fuse installation, readable 6 A panel and the opened sterilization shutter. |
| 24–34 s | An Orderly encounter, crouched evasion, chain cutting and Mara's rescue. |
| 34–44 s | Patient transfer, retained frames and restoring the missing minute. |
| 44–55 s | Mara following through discharge and the visible ambulance ending. |

Label footage by its actual build. Browser footage supplements the entry; it is not Unreal gameplay.

## Provenance

Codex assisted with original code, story, hospital construction, interface, procedural textures, synthesized audio, tests and build scripts during the contest period. Kalipso's KIDNAPPED: Survival Horror informed physical rescue and stealth design. Its assets, code, rooms and story are not reused. No purchased packs or stock footage are included. Unreal supplies its licensed basic meshes and built-in fonts. The separate browser build uses Three.js under MIT. See [NOTICE](../NOTICE.md).

Gameplay needs no account, API key or hosted AI. Progress stays in local storage or the native save. Credentials and operator files remain outside source and downloads. No prize is guaranteed.
