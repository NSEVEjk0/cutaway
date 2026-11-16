#!/usr/bin/env bash
# Uses an existing authorized engine and SDK. Does not install SDKs or accept licenses.
set -Eeuo pipefail

cutaway_android_stage="arguments"
cutaway_android_logs=""
trap 'cutaway_android_status=$?; printf "Android packaging failed during %s (exit %s). Logs: %s\n" "$cutaway_android_stage" "$cutaway_android_status" "$cutaway_android_logs" >&2; exit "$cutaway_android_status"' ERR

usage() {
    cat <<'USAGE'
Usage: bash Tools/package-android.sh --engine-root PATH [options]

Uses an already installed Linux Unreal Engine and its supported Android toolchain.
Run as the desktop user with working Vulkan graphics for asset preparation.

  --sdk-root PATH          Existing Android SDK (or ANDROID_HOME).
  --ndk-root PATH          Existing compatible NDK (or NDKROOT).
  --java-home PATH         Existing engine-supported Java runtime (or JAVA_HOME).
  --output PATH            Fresh archive directory; defaults to a dated folder in Packages/Android.
  --jobs N                 Compile actions; defaults to 8.
  --configuration VALUE    Development or Shipping; defaults to Development.
  --help                   Show usage.

SDK/NDK/Java requirements come from this installed engine's Turnkey and UBT checks.
No SDK download, license acceptance, account creation or submission is performed.
An APK must still be installed and played on an Android device before acceptance.
USAGE
}

fail() { printf '%s\n' "$*" >&2; exit 1; }
value() { [[ $# -ge 2 && -n "$2" ]] || fail "Missing value for $1."; }
cutaway_android_engine=""
cutaway_android_sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
cutaway_android_ndk="${NDKROOT:-}"
cutaway_android_java="${JAVA_HOME:-}"
cutaway_android_output=""
cutaway_android_jobs=8
cutaway_android_config=Development
while (($#)); do
    case "$1" in
        --engine-root) value "$@"; cutaway_android_engine="$2"; shift 2 ;;
        --sdk-root) value "$@"; cutaway_android_sdk="$2"; shift 2 ;;
        --ndk-root) value "$@"; cutaway_android_ndk="$2"; shift 2 ;;
        --java-home) value "$@"; cutaway_android_java="$2"; shift 2 ;;
        --output) value "$@"; cutaway_android_output="$2"; shift 2 ;;
        --jobs) value "$@"; cutaway_android_jobs="$2"; shift 2 ;;
        --configuration) value "$@"; cutaway_android_config="$2"; shift 2 ;;
        --help|-h) usage; exit 0 ;;
        *) fail "Unknown argument: $1" ;;
    esac
done
[[ $EUID -ne 0 ]] || fail "Run as the unprivileged desktop user. Unreal refuses root."
[[ "$cutaway_android_jobs" =~ ^[1-9][0-9]*$ ]] || fail "--jobs must be positive."
[[ "$cutaway_android_config" == Development || "$cutaway_android_config" == Shipping ]] || fail "Use Development or Shipping."
[[ -n "$cutaway_android_engine" && -d "$cutaway_android_engine" ]] || fail "An existing engine root is required."
[[ -x "$cutaway_android_sdk/platform-tools/adb" ]] || fail "Provide an existing Android SDK with platform-tools."
[[ -f "$cutaway_android_ndk/source.properties" ]] || fail "Provide the engine-supported NDK root."
[[ -x "$cutaway_android_java/bin/java" ]] || fail "Provide the engine-supported Java runtime."
command -v python3 >/dev/null || fail "Python 3 is required for artifact verification."
command -v flock >/dev/null || fail "flock is required to avoid concurrent builds."
cutaway_android_project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cutaway_android_project="$cutaway_android_project_root/Cutaway.uproject"
cutaway_android_output="${cutaway_android_output:-$cutaway_android_project_root/Packages/Android/$cutaway_android_config-$(date -u +%Y%m%dT%H%M%SZ)}"
cutaway_android_logs="$cutaway_android_project_root/Saved/BuildAndroid"
cutaway_android_build="$cutaway_android_engine/Engine/Build/BatchFiles/Linux/Build.sh"
cutaway_android_uat="$cutaway_android_engine/Engine/Build/BatchFiles/RunUAT.sh"
cutaway_android_editor="$cutaway_android_engine/Engine/Binaries/Linux/UnrealEditor"
[[ -f "$cutaway_android_build" && -f "$cutaway_android_uat" && -x "$cutaway_android_editor" ]] || fail "The installed engine lacks Linux editor/build tools."
if [[ -d "$cutaway_android_output" ]] && [[ -n "$(ls -A -- "$cutaway_android_output")" ]]; then
    fail "Choose a fresh archive directory so an old APK cannot be mistaken for this build."
fi
mkdir -p -- "$cutaway_android_logs" "$cutaway_android_output"
exec 9>"$cutaway_android_project_root/Saved/CutawayBuild.lock"
flock -n 9 || fail "Another Cutaway build is running."

run_step() {
    cutaway_android_stage="$1"; local cutaway_android_log="$2"; shift 2
    printf '%s\n' "$cutaway_android_stage"
    if "$@" >"$cutaway_android_logs/$cutaway_android_log" 2>&1; then return; fi
    tail -n 35 "$cutaway_android_logs/$cutaway_android_log" >&2
    return 1
}

run_step "Checking this engine's Android SDK compatibility" sdk-verification.log \
    env ANDROID_HOME="$cutaway_android_sdk" ANDROID_SDK_ROOT="$cutaway_android_sdk" \
        NDKROOT="$cutaway_android_ndk" JAVA_HOME="$cutaway_android_java" \
        bash "$cutaway_android_uat" Turnkey -command=VerifySdk -platform=Android \
        "-project=$cutaway_android_project" -utf8output
run_step "Compiling the editor module" editor-build.log \
    bash "$cutaway_android_build" CutawayEditor Linux Development \
    "-Project=$cutaway_android_project" -WaitMutex "-MaxParallelActions=$cutaway_android_jobs"
rm -f -- "$cutaway_android_project_root/Saved/CutawayPrepared.json"
run_step "Preparing the current map and original materials" asset-preparation.log \
    "$cutaway_android_editor" "$cutaway_android_project" -run=pythonscript \
    "-script=$cutaway_android_project_root/Tools/bootstrap.py" \
    -AllowCommandletRendering -RenderOffScreen -vulkan -unattended -nosplash \
    -nosourcecontrol -stdout -FullStdOutLogOutput
python3 - "$cutaway_android_project_root/Saved/CutawayPrepared.json" <<'PY'
import json, pathlib, sys
marker = json.loads(pathlib.Path(sys.argv[1]).read_text())
if (marker.get('schema') != 'cutaway-unreal-assets-v3' or marker.get('prepared') is not True
        or len(set(marker.get('verifiedAssetPaths', []))) != 34):
    raise SystemExit('The asset marker does not verify all 34 required engine assets.')
PY
run_step "Building and cooking Android ASTC" android-package.log \
    env ANDROID_HOME="$cutaway_android_sdk" ANDROID_SDK_ROOT="$cutaway_android_sdk" \
        NDKROOT="$cutaway_android_ndk" JAVA_HOME="$cutaway_android_java" \
        bash "$cutaway_android_uat" BuildCookRun "-project=$cutaway_android_project" \
        -noP4 -platform=Android -cookflavor=ASTC "-clientconfig=$cutaway_android_config" \
        -build -cook -stage -pak -package -archive -unattended -utf8output \
        "-archivedirectory=$cutaway_android_output" "-UbtArgs=-MaxParallelActions=$cutaway_android_jobs"

cutaway_android_stage="verifying the archived APK"
python3 - "$cutaway_android_output" "$cutaway_android_project_root" "$cutaway_android_config" <<'PY'
from pathlib import Path
from hashlib import sha256
from datetime import datetime, timezone
import json, sys
output, project = map(Path, sys.argv[1:3])
apks = sorted(path for path in output.rglob('*.apk') if path.stat().st_size > 0)
if not apks:
    raise SystemExit('UAT returned without an archived Android APK.')
def digest(path):
    h = sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()
data = {'schema': 'cutaway-android-build-v1',
        'builtAt': datetime.now(timezone.utc).isoformat(), 'configuration': sys.argv[3],
        'puzzlesSha256': digest(project / 'Content/Puzzles/puzzles.json'),
        'androidPackageBuilt': True, 'renderedGameplayVerified': False,
        'physicalDevicePerformanceVerified': False, 'qualifyingEntryReady': False,
        'apks': [{'path': str(path.relative_to(output)), 'bytes': path.stat().st_size,
                  'sha256': digest(path)} for path in apks]}
report = project / 'Saved/CutawayAndroidBuild.json'
temporary = report.with_suffix('.json.tmp')
temporary.write_text(json.dumps(data, indent=2) + '\n'); temporary.replace(report)
print('Archived', len(apks), 'APK(s). Device playtesting and gameplay recording remain required.')
print('Report:', report)
PY
