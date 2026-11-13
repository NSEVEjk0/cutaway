"""Package verified browser output and clean, explicitly uncompiled Unreal source."""
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
import json
import shutil
import zipfile

root = Path(__file__).resolve().parent.parent
dist = root / "dist"
release = root / "release"
downloads = dist / "downloads"
release.mkdir(exist_ok=True)
downloads.mkdir(exist_ok=True)

def read(path):
    return json.loads(path.read_text())

def fingerprint(path):
    return sha256(path.read_bytes()).hexdigest()

def dump(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")

def archive(path, files):
    # Reproducible ZIP timestamps; these source files were authored on Nov 13.
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        for source, name in sorted(files, key=lambda pair: pair[1]):
            info = zipfile.ZipInfo(name, (2026, 11, 13, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            output.writestr(info, source.read_bytes())

def descriptor(path, name, kind):
    return {"file": "downloads/" + name, "kind": kind, "bytes": path.stat().st_size, "sha256": fingerprint(path)}

build = read(dist / "build.json")
browser = read(root / "reports/browser-verification.json")
rules = read(root / "reports/rules-verification.json")
native = read(root / "reports/native-verification.json")
if not all(report.get("passed") for report in (browser, rules, native)):
    raise SystemExit("Release requires passing browser, puzzle-rule, and portable-native reports.")
if browser.get("gameSha256") != build["game"]["sha256"]:
    raise SystemExit("Run browser verification against this build before packaging.")
for report in (rules, native):
    for name, expected in report["fingerprints"].items():
        if fingerprint(root / name) != expected:
            raise SystemExit("Verification is stale for " + name)

# Include only the source project, documentation, canonical data, and license.
unreal_files = []
project = root / "unreal/Cutaway"
excluded = {"Binaries", "Intermediate", "Saved", "DerivedDataCache", "Packages", ".vs", "__pycache__"}
for path in project.rglob("*"):
    if path.is_file() and not set(path.relative_to(project).parts).intersection(excluded):
        unreal_files.append((path, "Cutaway/" + path.relative_to(project).as_posix()))
for name in ("LICENSE", "NOTICE.md", "licenses/THREE-LICENSE.txt", "docs/hackathon-handoff.md"):
    unreal_files.append((root / name, "Cutaway/" + name))
native_name = "cutaway-unreal-project.zip"
native_zip = release / native_name
archive(native_zip, unreal_files)
shutil.copy2(native_zip, downloads / native_name)
build["downloads"] = [descriptor(native_zip, native_name, "uncompiled Unreal source project")]
trailer = release / "cutaway-browser-teaser.mp4"
if trailer.exists():
    shutil.copy2(trailer, downloads / trailer.name)
    build["downloads"].append(descriptor(trailer, trailer.name, "45-second browser-prototype gameplay teaser"))

verification = {
    "schema": "cutaway-public-verification-v1",
    "preparedAt": datetime.now(timezone.utc).isoformat(),
    "gameSha256": build["game"]["sha256"],
    "puzzlesSha256": build["puzzles"]["sha256"],
    "browser": {"passed": True, "scope": "Local automated keyboard playthrough and touch controls", "verifiedAt": browser["verifiedAt"], "checks": browser["checks"]},
    "puzzleRules": {"passed": True, "tests": rules["tests"], "verifiedAt": rules["verifiedAt"]},
    "portableNativeRules": {"passed": True, "comparisons": native["cases"], "verifiedAt": native["verifiedAt"], "scope": native["scope"]},
    "unreal": {"sourceAvailable": True, "editorCompiled": False, "packagedGameVerified": False, "qualifyingEntryReady": False, "pending": "An accessible Unreal installation is needed to compile, package, and test Win64 gameplay, then record its gameplay video."},
}
live_path = root / "reports/live-verification.json"
if live_path.exists():
    live = read(live_path)
    if live.get("passed") and live.get("gameSha256") == build["game"]["sha256"]:
        verification["liveBrowser"] = {"passed": True, "url": live["baseURL"], "verifiedAt": live["verifiedAt"], "checks": live["checks"]}

shutil.copy2(root / "NOTICE.md", dist / "NOTICE.md")
shutil.copy2(root / "LICENSE", dist / "LICENSE.txt")
(dist / "licenses").mkdir(exist_ok=True)
shutil.copy2(root / "licenses/THREE-LICENSE.txt", dist / "licenses/THREE-LICENSE.txt")
dump(dist / "verification.json", verification)
dump(dist / "build.json", build)

# Include the native-source download in the standalone browser preview, avoiding
# a recursive archive. Hosting configuration is not needed inside an iframe ZIP.
prototype_name = "cutaway-browser-prototype.zip"
prototype_zip = release / prototype_name
files = [(path, path.relative_to(dist).as_posix()) for path in dist.rglob("*") if path.is_file() and path.name not in (prototype_name, "vercel.json")]
archive(prototype_zip, files)
shutil.copy2(prototype_zip, downloads / prototype_name)
build["downloads"].append(descriptor(prototype_zip, prototype_name, "browser prototype; not an Unreal entry"))
dump(dist / "build.json", build)

dump(release / "release-manifest.json", {"schema": "cutaway-release-v1", "gameSha256": build["game"]["sha256"], "downloads": build["downloads"], "unrealPackageCompiled": False})
print("Packaged", len(unreal_files), "Unreal source files and", len(files), "browser files.")
print("Unreal source ZIP:", native_zip.stat().st_size, "bytes. Browser prototype ZIP:", prototype_zip.stat().st_size, "bytes.")
print("Unreal compilation and packaged gameplay remain pending engine access.")
