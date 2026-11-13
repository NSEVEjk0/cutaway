# Cutaway — Unreal source project

This is **source, not a packaged game**. The full Unreal C++ project and asset-preparation script have not been executed with Unreal Engine in the development environment. The portable C++ puzzle rules passed 2,112 comparisons against the browser rules; that does not verify Unreal compilation, rendering, input, cooking, or packaged gameplay.

## Requirements

- Windows 10 or 11, Unreal Engine with the C++ toolchain, Visual Studio 2022's Game development with C++ workload, and the Windows SDK supported by your engine version.
- The project association is set to the UE 5.9 MegaJam Preview. If your installed version uses a different association, use **Switch Unreal Engine version** on `Cutaway.uproject` before generating project files. No version has been compile-tested here.
- Enough disk space for the installed engine, generated intermediates, and package.

The Python Script and Editor Scripting Utilities plugins are enabled for the editor only. Runtime code does not need Python. You must obtain the engine using your own existing Epic access and review its license; the script does not download an engine or accept agreements.

## Build a Windows package

Extract the archive to a writable folder. From PowerShell, with `EnginePath` pointing to the installed engine root:

```powershell
powershell -ExecutionPolicy Bypass -File .\Tools\package.ps1 `
  -EnginePath "C:\Program Files\Epic Games\UE_5.9" `
  -OutputPath "C:\Cutaway\Packages"
```

The script compiles `CutawayEditor`, runs `bootstrap.py` with Unreal's Python commandlet, verifies its completion marker, and runs `BuildCookRun` for Win64 Shipping with prerequisites. The bootstrap creates `/Game/Maps/Cutaway`, two original materials, and a procedural wood texture. Gameplay constructs the entire stage at runtime, so the map starts empty.

The archive includes an illustrative `EnginePath`; use the actual path of your installation. Each external command is checked for a nonzero exit code. `Saved/Logs`, the compiler output, and the AutomationTool log contain failure details. The completion marker is `Saved/CutawayPrepared.json`. **A successful script invocation is still not a gameplay verification.**

If you prefer the editor, compile the generated solution, open the project, run `Tools/bootstrap.py` from the editor's Python console, open `/Game/Maps/Cutaway`, and press Play. Then use the editor's Windows Shipping packaging option.

## Controls and expected playthrough

Enter starts, resumes, advances to the next scene, or replays the ending. WASD moves, mouse looks, left/right arrows turn, and up/down arrows move. E keeps the nearest available prop, Q lets go, Space cycles takes, and 1/2/3 select them. H gives a hint, Escape pauses, R restarts the scene, and M mutes sound. Sound settings and completed-scene progress use the `CutawayProgress` save slot.

1. **The missing bridge:** keep the bridge in Take A, cut to B at the near golden mark, cross, and reach the exit. Crossing B without the kept bridge must be blocked. Scene 1 only permits cuts on the near side.
2. **Keep the light:** in A, keep the lamp on the left pedestal, cross A's native bridge, cut to C at the far mark, and reach the light-sensor exit.
3. **The final cut:** in B, keep the reel on the right pedestal; return to A; cross A's bridge carrying the reel; cut to C at the far mark; reach the final exit.

Try cutting on the bridge and letting go of its retained floor: both must be blocked. Check pause/resume, restart, hint, mute, replay, and reloading the game after a completed scene and after the ending. Inspect the packaged game on a Windows machine that does not have Unreal Editor running. Confirm it uses the custom materials and emits sound without Python or Node installed.

## Before a hackathon submission

Review the official event rules. Make a ZIP of the **packaged Windows output**, retaining its executable, content, and prerequisites; do not upload this source archive as the playable entry. Record 30–60 seconds of actual packaged-gameplay video at 1920×1080 or higher. Browser captures do not demonstrate this engine build. The entrant must review and submit the entry themselves.

UE 5.9's experimental Web platform requires a source engine build and a C++ project. This repository does not promise a Web package or use that path for its Windows packaging script.
