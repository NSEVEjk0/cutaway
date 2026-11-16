#!/usr/bin/env bash
# Package the project with an already installed, authorized Linux Unreal Engine.
set -Eeuo pipefail

cutaway_stage="argument parsing"
cutaway_logs=""
trap 'cutaway_status=$?; printf "Cutaway Linux build failed during %s (exit %s).\n" "$cutaway_stage" "$cutaway_status" >&2; if [[ -n "$cutaway_logs" ]]; then printf "Logs: %s\n" "$cutaway_logs" >&2; fi; exit "$cutaway_status"' ERR

usage() {
    cat <<'USAGE'
Usage: bash Tools/package.sh --engine-root /path/to/UE [options]

Required:
  --engine-root PATH    Existing authorized Linux installed engine root.

Options:
  --output PATH         UAT archive directory (default: project/Packages/Linux).
  --jobs N              Maximum UBT compile actions (default: 1).
  --min-free-gb N        Minimum available space before the build (default: 8).
  --setup-toolchain     Run this engine's SetupToolchain.sh if its SDK is absent.
  --help                Show these instructions.

Run as an unprivileged Linux user with writable engine/project/output folders.
No engine download, account creation, license acceptance, or gameplay recording
is performed. Shader workers are disabled; shader compilation stays enabled.
USAGE
}
fail() { printf '%s\n' "$*" >&2; exit 1; }
need_value() { [[ $# -ge 2 && -n "$2" ]] || fail "Missing value for $1."; }

cutaway_engine=""
cutaway_output=""
cutaway_jobs=1
cutaway_min_free_gb=8
cutaway_setup_toolchain=0
while (($#)); do
    case "$1" in
        --engine-root) need_value "$@"; cutaway_engine="$2"; shift 2 ;;
        --output) need_value "$@"; cutaway_output="$2"; shift 2 ;;
        --jobs) need_value "$@"; cutaway_jobs="$2"; shift 2 ;;
        --min-free-gb) need_value "$@"; cutaway_min_free_gb="$2"; shift 2 ;;
        --setup-toolchain) cutaway_setup_toolchain=1; shift ;;
        --help|-h) usage; exit 0 ;;
        *) fail "Unknown option: $1. Use --help." ;;
    esac
done
[[ -n "$cutaway_engine" ]] || { usage >&2; exit 2; }
[[ "$cutaway_jobs" =~ ^[1-9][0-9]*$ ]] || fail "--jobs must be a positive integer."
[[ "$cutaway_min_free_gb" =~ ^[1-9][0-9]*$ ]] || fail "--min-free-gb must be a positive integer."
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || fail "This workflow requires an x86_64 Linux host."

cutaway_stage="preflight"
for cutaway_command in bash python3 find readlink ldd df awk tee flock id date; do
    command -v "$cutaway_command" >/dev/null || fail "Missing prerequisite: $cutaway_command. Install it before running this workflow."
done
cutaway_tools=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
cutaway_project_root=$(cd -- "$cutaway_tools/.." && pwd -P)
cutaway_project="$cutaway_project_root/Cutaway.uproject"
[[ -d "$cutaway_engine" ]] || fail "Engine root does not exist: $cutaway_engine. Obtain an authorized Linux installed ZIP first."
cutaway_engine=$(cd -- "$cutaway_engine" && pwd -P)
cutaway_build="$cutaway_engine/Engine/Build/BatchFiles/Linux/Build.sh"
cutaway_editor="$cutaway_engine/Engine/Binaries/Linux/UnrealEditor"
cutaway_uat="$cutaway_engine/Engine/Build/BatchFiles/RunUAT.sh"
cutaway_toolchain_setup="$cutaway_engine/Engine/Build/BatchFiles/Linux/SetupToolchain.sh"
[[ -f "$cutaway_project" && -f "$cutaway_build" && -x "$cutaway_editor" && -f "$cutaway_uat" ]] || fail "Select a complete Linux installed engine with UnrealEditor, Linux Build.sh, and RunUAT.sh; this script does not compile the engine itself."
[[ $(id -u) -ne 0 ]] || fail "Run Unreal as an unprivileged Linux user. Give that user access to task-specific engine/project/output directories; do not expose credential directories."
[[ -w "$cutaway_project_root" && -w "$cutaway_engine/Engine" ]] || fail "The build user needs writable project and engine task directories."
if [[ -z "$cutaway_output" ]]; then cutaway_output="$cutaway_project_root/Packages/Linux"; fi
mkdir -p -- "$cutaway_output" "$cutaway_project_root/Saved"
cutaway_output=$(cd -- "$cutaway_output" && pwd -P)
[[ -w "$cutaway_output" ]] || fail "Archive output is not writable: $cutaway_output."

# Lock the project, rather than changing a user's global UBT configuration.
exec 9>"$cutaway_project_root/Saved/CutawayLinuxBuild.lock"
flock -n 9 || fail "Another Linux build is using this project."
cutaway_logs="$cutaway_project_root/Saved/BuildLinux/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p -- "$cutaway_logs"
run_step() {
    cutaway_stage="$1"
    local cutaway_log="$2"
    shift 2
    printf '%s\n' "$cutaway_stage"
    (cd -- "$cutaway_engine"; "$@") 2>&1 | tee "$cutaway_logs/$cutaway_log"
}

python3 - "$cutaway_project_root" "$cutaway_output" "$cutaway_engine" "$cutaway_min_free_gb" "$cutaway_jobs" <<'PY'
import os, shutil, sys
minimum = int(sys.argv[4]) * 1024**3
for path in dict.fromkeys(sys.argv[1:4]):
    free = shutil.disk_usage(path).free
    print(f"Available persistent space at {path}: {free / 1024**3:.1f} GiB")
    if free < minimum:
        raise SystemExit(f"Less than the configured {sys.argv[4]} GiB build reserve at {path}; free task-owned space or select another output filesystem.")
print(f"Maximum UBT compile actions: {sys.argv[5]} (default 1 for the 6 GB VPS)")
PY

cutaway_dotnet_root="$cutaway_engine/Engine/Binaries/ThirdParty/DotNet"
cutaway_dotnet=""
if [[ -d "$cutaway_dotnet_root" ]]; then
    cutaway_dotnet=$(find "$cutaway_dotnet_root" \( -type f -o -type l \) -path '*/linux-x64/dotnet' -print -quit)
    if [[ -z "$cutaway_dotnet" ]]; then
        cutaway_dotnet=$(find "$cutaway_dotnet_root" \( -type f -o -type l \) -path '*/Unix/dotnet' -print -quit)
    fi
fi
[[ -n "$cutaway_dotnet" && -x "$cutaway_dotnet" ]] || fail "This engine's bundled .NET runtime is missing. Use a complete installed engine rather than an arbitrary system .NET version."
run_step "Checking bundled .NET runtime" dotnet.log "$cutaway_dotnet" --info

cutaway_sdk_root="$cutaway_engine/Engine/Extras/ThirdPartyNotUE/SDKs/HostLinux/Linux_x64"
find_toolchain() {
    cutaway_clang=""
    if [[ -d "$cutaway_sdk_root" ]]; then
        cutaway_clang=$(find "$cutaway_sdk_root" \( -type f -o -type l \) -path '*/x86_64-unknown-linux-gnu/bin/clang++' -print -quit)
        if [[ -z "$cutaway_clang" ]]; then
            cutaway_clang=$(find "$cutaway_sdk_root" \( -type f -o -type l \) -name clang++ -print -quit)
        fi
    fi
}
find_toolchain
if [[ -z "$cutaway_clang" && "$cutaway_setup_toolchain" -eq 1 ]]; then
    [[ -f "$cutaway_toolchain_setup" ]] || fail "This installed engine has no SetupToolchain.sh; install its matching official native SDK."
    run_step "Installing the selected engine's official native toolchain" toolchain-setup.log bash "$cutaway_toolchain_setup"
    find_toolchain
fi
[[ -n "$cutaway_clang" && -x "$cutaway_clang" ]] || fail "Bundled Linux clang++/sysroot not found. Rerun with --setup-toolchain to use this engine's official script."
run_step "Checking bundled Linux compiler" clang.log "$cutaway_clang" --version

check_libraries() {
    local cutaway_binary="$1"
    local cutaway_name="$2"
    local cutaway_library_report
    cutaway_library_report=$(ldd "$cutaway_binary" 2>&1) || fail "Could not inspect $cutaway_name runtime libraries: $cutaway_library_report"
    printf '%s\n' "$cutaway_library_report" >"$cutaway_logs/$cutaway_name-libraries.log"
    if [[ "$cutaway_library_report" == *"not found"* ]]; then
        printf '%s\n' "$cutaway_library_report" >&2
        fail "Missing $cutaway_name runtime libraries. Install the named distribution packages and rerun."
    fi
}
check_libraries "$cutaway_editor" editor
check_libraries "$cutaway_clang" compiler

cutaway_marker="$cutaway_project_root/Saved/CutawayPrepared.json"
cutaway_report="$cutaway_project_root/Saved/CutawayLinuxBuild.json"
# An old success marker must never certify this run.
rm -f -- "$cutaway_marker" "$cutaway_report"
run_step "Compiling CutawayEditor for Linux" editor-build.log \
    bash "$cutaway_build" CutawayEditor Linux Development \
    "-Project=$cutaway_project" -WaitMutex "-MaxParallelActions=$cutaway_jobs"

cutaway_headless=(-AllowCommandletRendering -RenderOffScreen -unattended -nosplash -nosourcecontrol -stdout -FullStdOutLogOutput -noshaderworker '-ini:Engine:[DevOptions.Shaders]:bAllowAsynchronousShaderCompiling=False')
run_step "Preparing original assets in Unreal Editor (headless)" asset-preparation.log \
    "$cutaway_editor" "$cutaway_project" -run=pythonscript \
    "-script=$cutaway_tools/bootstrap.py" "${cutaway_headless[@]}"

cutaway_stage="verifying the v3 asset preparation marker"
python3 - "$cutaway_marker" <<'PY'
import json, pathlib, sys
marker = pathlib.Path(sys.argv[1])
if not marker.is_file():
    raise SystemExit("Unreal did not write CutawayPrepared.json; inspect the Python commandlet log.")
data = json.loads(marker.read_text())
kinds = ["wood", "plaster", "velvet", "tile", "concrete", "metal", "mask", "water"]
expected = {"/Game/Maps/Cutaway", "/Game/Materials/M_Cutaway"}
for kind in kinds:
    expected.add("/Game/Materials/M_Cutaway" + kind.title())
    for suffix in ("", "Normal", "Roughness"):
        expected.add("/Game/Textures/T_Cutaway" + kind.title() + suffix)
actual = data.get("verifiedAssetPaths", [])
if (data.get("schema") != "cutaway-unreal-assets-v3" or data.get("prepared") is not True
        or data.get("map") != "/Game/Maps/Cutaway" or data.get("originalMaterialKinds") != kinds
        or data.get("mapsPerMaterial") != ["albedo", "normal", "roughness"]
        or not isinstance(actual, list) or len(actual) != 34 or set(actual) != expected):
    raise SystemExit("The preparation marker does not verify the exact eight material families and 24 texture maps.")
print("Unreal preparation marker verifies all 34 required assets.")
PY

run_step "Building, cooking, and archiving Linux Shipping" linux-package.log \
    bash "$cutaway_uat" BuildCookRun "-project=$cutaway_project" \
    -noP4 -platform=Linux -clientconfig=Shipping -build -cook -stage -pak -archive \
    -unattended -utf8output "-archivedirectory=$cutaway_output" \
    "-UbtArgs=-MaxParallelActions=$cutaway_jobs" \
    '-AdditionalCookerOptions=-nullrhi -unattended -noshaderworker -CookProcessCount=1 -ini:Engine:[DevOptions.Shaders]:bAllowAsynchronousShaderCompiling=False'

cutaway_stage="checking the archived Linux executable and cooked content"
python3 - "$cutaway_output" "$cutaway_report" "$cutaway_engine" "$cutaway_jobs" "$cutaway_logs" <<'PY'
from datetime import datetime, timezone
from hashlib import sha256
import json, os, pathlib, sys
output, report, engine = map(pathlib.Path, sys.argv[1:4])
executables = [p for p in output.rglob("*") if p.is_file()
               and p.name in {"Cutaway", "Cutaway-Linux-Shipping"} and os.access(p, os.X_OK)]
content = [p for p in output.rglob("*") if p.is_file() and p.suffix in {".pak", ".utoc"} and p.stat().st_size > 0]
if not executables or not content:
    raise SystemExit("UAT returned without an executable Linux game and cooked package data in the archive output.")
def digest(path):
    result = sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()
version_path = engine / "Engine/Build/Build.version"
version = json.loads(version_path.read_text()) if version_path.is_file() else None
data = {
    "schema": "cutaway-linux-build-v1", "completedAt": datetime.now(timezone.utc).isoformat(),
    "engineVersion": version, "editorCompiled": True, "assetsPrepared": True,
    "linuxShippingArchived": True, "compileJobs": int(sys.argv[4]), "logs": sys.argv[5],
    "archiveDirectory": str(output), "executables": [{"path": str(p.relative_to(output)),
        "bytes": p.stat().st_size, "sha256": digest(p)} for p in executables],
    "cookedContentFiles": len(content), "renderedGameplayVerified": False,
    "gameplayVideoRecorded": False, "physicalDevicePerformanceVerified": False,
    "qualifyingEntryReady": False,
}
temporary = report.with_suffix(".json.tmp")
temporary.write_text(json.dumps(data, indent=2) + "\n")
temporary.replace(report)
print(f"Linux Shipping archive: {output}")
print(f"Build evidence: {report}")
PY
printf 'Build and archive completed. Rendered gameplay, performance, and the required engine video still need verification.\n'
