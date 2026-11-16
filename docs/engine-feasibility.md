# Cutaway engine build environment

The user's existing rented desktop runs Ubuntu 22.04 with an RTX 4060 (8 GB), 21 virtual CPUs and approximately 49 GiB RAM. The supplied Unreal 5.9 MegaJam Preview engine, CL 60351404, is installed with its matched native toolchain. The hospital editor module and all 34 expected procedural assets have been built there. Source fingerprints and binary hashes are recorded in reports/ward13-unreal-editor-verification.json.

Run Unreal as the unprivileged desktop account. Keep SSH details, private keys, credentials and operator scripts outside the project and its downloads. There is no reason to replace the working rental or reinstall the verified engine.

Epic's official Linux Wasm QFE adds the web toolset to this installed engine. Emscripten 6.0.10 is installed and activated. The accepted target being prepared is UE 5.9 Shipping Web, with mobile forward and mobile deferred rendering; the experimental desktop/Lumen tier remains disabled. Desktop BC and phone ASTC textures require separate cooks.

The first Wasm cook failed because shader transfer files disappeared while a separate asset-preparation job was running. This was not a full disk: the inspected server had 193 GiB available. Isolate cooking from other editor and preparation jobs. Preserve existing binaries, assets and build caches rather than rebuilding the installed engine.

The runtime allocates large virtual GPUScene buffers. They are reserved address space, not evidence of corresponding physical VRAM use. Measure actual GPU memory with nvidia-smi. The earlier apparent graphics failure also involved a locked desktop; capture the focused actual game at 1920×1080.

Compilation, asset preparation, a real input walkthrough, a packaged-target boot/playthrough and physical Android performance are separate results. The released verification.json and build.json identify which artifacts were actually verified. Use [the Unreal instructions](../unreal/Cutaway/README.md) and [event handoff](hackathon-handoff.md) for current packaging and recording requirements.
