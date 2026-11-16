# Cutaway: Ward 13 — Unreal project

An original hospital rescue chapter for Unreal Engine 5.9 MegaJam Preview. Mara is in Observation 13. Restore the emergency supply, free her, repair the missing minute of the safety film, and accompany her through discharge to the ambulance.

The current release's build notes and fingerprinted verification reports distinguish source, editor compilation, an actual engine walkthrough, an accepted Shipping package and its recording. A source ZIP or portable C++ comparison is not a packaged game. The earlier three-location campaign is preserved in the CutawayGame files; Ward13GameMode is the current default.

## Build and prepare

Use an already authorized UE 5.9 installation and its matched compiler and SDK. Run Linux Unreal as an unprivileged desktop user. Build the CutawayEditor Linux Development target, then prepare the original assets:

~~~sh
bash /path/to/UE_5.9/Engine/Build/BatchFiles/Linux/Build.sh \
  CutawayEditor Linux Development -Project=/path/to/Cutaway/Cutaway.uproject \
  -WaitMutex -MaxParallelActions=8

/path/to/UE_5.9/Engine/Binaries/Linux/UnrealEditor \
  /path/to/Cutaway/Cutaway.uproject -run=pythonscript \
  -script=/path/to/Cutaway/Tools/bootstrap.py \
  -AllowCommandletRendering -RenderOffScreen -vulkan \
  -unattended -nosplash -nosourcecontrol
~~~

Preparation generates eight material families and 24 original surface maps, saves the game map, and verifies 34 expected assets. Materials enable instanced-mesh usage. UE 5.9 material preparation requires rendering; use -nullrhi only for operations such as cooking that do not need material recompilation. Run preparation and cooking sequentially so their temporary shader files do not conflict.

Launch and review the actual game:

~~~sh
/path/to/UE_5.9/Engine/Binaries/Linux/UnrealEditor \
  /path/to/Cutaway/Cutaway.uproject -game -fullscreen \
  -ResX=1920 -ResY=1080 -vulkan -CutawayQA
~~~

The development-only observation in Saved/Ward13QA/state.json reports actual input, player and companion positions, door and puzzle state, visible controls, and whether the held tool and companion project into the camera view. It cannot move players or solve puzzles. -CutawayTouch displays the touch overlay for review on a desktop. Inspect real screenshots and audio as well as the observations.

## Accepted web target

Epic's official Linux QFE for engine CL 60351404 supplies the Wasm toolset. Use an activated **Emscripten 6.0.10** SDK and the engine's Engine/Platforms/Wasm/Skills/web-deploy/SKILL.md. The default project cooks mobile forward and mobile deferred rendering; the experimental desktop/Lumen tier is disabled.

~~~sh
WASM_EMSDK_ROOT=/path/to/emsdk \
bash /path/to/UE_5.9/Engine/Build/BatchFiles/RunUAT.sh BuildCookRun \
  -project=/path/to/Cutaway/Cutaway.uproject -platform=Wasm \
  -clientconfig=Shipping -build -cook -stage -pak -iostore -package -archive \
  -archivedirectory=/path/to/Ward13WebShipping -map=/Game/Maps/Cutaway \
  -unattended -utf8output -noP4 \
  -AdditionalCookerOptions="-unattended -nopause -nosplash -nullrhi"

python3 /path/to/UE_5.9/Engine/Platforms/Wasm/Build/Tools/deploy/check_stage.py \
  /path/to/the/generated/Wasm/stage
~~~

The official stage scan must pass. Serve the complete stage with its required isolation headers and Brotli content types, then verify real boot and play in a WebGPU browser. BC texture stages suit desktop GPUs; ASTC requires its own cook for phones. Inspect the engine's current support matrix and its actual reports before claiming a device works.

`Build/Wasm/Template/index.html` overrides Epic's supplied page template through the platform's documented staging path. It sets `ue-orientation` to `any` so the hospital's portrait controls remain accessible. UAT fills the normal page settings and creates the matching Brotli copy; use this project template when reproducing the tested package.

From the complete repository, run `scripts/test-ward13-unreal.py --wasm-stage <stage> --tier forward` and `--tier deferred`, then repeat both with `--touch`. Run `scripts/test-ward13-wasm-controls.py` for each tier to exercise genuine simultaneous fingers, audio startup, cancellation and portrait/landscape controls. All six reports must match the same Shipping files and source revision.

After those checks and screenshot review pass, run `python3 scripts/verify-ward13-wasm.py --stage <stage> --engine <engine>`. It repeats the official stage scan and actual IoStore asset listing, checks both texture sets and the web size limits, and creates the verified archive and release report. `scripts/package-release.py` requires that evidence before including the Unreal game in the public downloads. The source-only Unreal ZIP is a buildable engine project; the harnesses above belong to the complete repository.

For the Epic web entry, put `index.html` at the ZIP root, keep the expanded game below 500 MB and each file below 200 MB, and name the upload `TeamName_GameName.zip`. Mark it as playable in the browser on itch.io. In **Embed options**, enable **SharedArrayBuffer support**, save, and confirm that it remains enabled; the engine runs on browser threads. Upload the 30–60 second engine gameplay video separately. These steps belong to the entrant.

Tools/package.ps1 supports Windows with a matching installed engine and Windows toolchain. Tools/package.sh produces a Linux development artifact. Tools/package-android.sh uses an existing engine-compatible Android SDK, NDK and Java runtime to cook ASTC and package ARM64. These scripts do not accept licenses or obtain paid resources. Windows, Android and physical-device readiness must be established by their own package tests.

## Controls and route

WASD moves, mouse looks, Shift runs, C/Control crouches, Space jumps, E interacts, F toggles the light, X drops a tool and Q throws a carried bottle. J opens retained records, H gives a hint, Escape pauses, R restarts, and M mutes. Circuit and film panels accept 1/2/3, Enter and Backspace as well as their visible buttons.

Touch uses independent movement, look and action fingers. Tap Run again to walk. Reading, panels, pause and backgrounding stop danger. Stamina fully recovers after exhaustion; release Run before requesting another sprint. Pushing against a wall creates no running footsteps or stamina drain.

1. Pick up the pry bar in recovery B1 and open the jammed door. Climb the fifteen stairs.
2. Open medical stores and pry its seized cabinet. Swap for the fuse; the bar remains on the floor.
3. Install the fuse and power sterilization while silencing the alarm. Both 4 A and 6 A safe configurations work; a 7 A overload trips the supply.
4. Take the cutters and read SILENCE. The low linen passage helps avoid the Orderly's main patrol.
5. Cut the observation chain and physically help Mara, retaining RELEASE. Crouch through the patient-transfer passage with her.
6. Read EVACUATE in film records. Splice SILENCE, RELEASE, EVACUATE. The restored announcement opens discharge.
7. Crouch back through patient transfer to Observation 13, listen before entering the corridor, and bring Mara to the ambulance. The ending requires her actual position beside the player.

The Orderly patrols immediately, investigates recent sounds, chases on sight and remembers observed hiding. Break sight before entering a locker. One carried tool, moving doors, consumed items, circuit choices, clues and rescue progress survive validated saves and checkpoint retries. The two low passages can be used by the player and Mara; the Orderly takes the longer route.

The canonical manifest is Content/Puzzles/ward13.json, generated from the browser project's web/data/ward13.json. Keep rules, geometry and interactions consistent across implementations. Use the fingerprinted reports to verify the exact revision being released.

## Event recording

The theme is DIRECTOR'S CUT. A qualifying Epic AI MegaJam entry needs an accepted packaged Unreal target and a **30–60 second recording of actual engine gameplay at 1920×1080 or higher**. Standalone Linux development output and Pixel Streaming are separate from the special Unreal web package. The entrant reviews the official rules and submits personally.
