"""Package the current Ward 13 browser chapter, source and verified engine artifacts."""
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
import json
import shutil
import zipfile

ROOT = Path(__file__).resolve().parent.parent
DIST, RELEASE = ROOT / "dist", ROOT / "release"
DOWNLOADS = DIST / "downloads"


def read(path):
    return json.loads(path.read_text())


def fingerprint(path):
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def dump(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")


def check_fingerprints(report):
    for name, expected in report.get("fingerprints", {}).items():
        path = ROOT / name
        if not path.is_file() or fingerprint(path) != expected:
            raise SystemExit("Verification is stale for " + name)


def archive(path, files):
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        for source, name in sorted(files, key=lambda pair: pair[1]):
            info = zipfile.ZipInfo(name, (2026, 11, 14, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if source.stat().st_mode & 0o111 else 0o644) << 16
            output.writestr(info, source.read_bytes())


def descriptor(path, kind):
    return {"file": "downloads/" + path.name, "kind": kind,
            "bytes": path.stat().st_size, "sha256": fingerprint(path)}


def current_optional(name, manifest):
    path = ROOT / "reports" / name
    if not path.exists():
        return None
    report = read(path)
    if report.get("passed") is not True or report.get("manifestSha256") != manifest:
        return None
    if not report.get("fingerprints"):
        return None
    check_fingerprints(report)
    return report


build = read(DIST / "build.json")
if build.get("edition") != "ward13-hospital-rescue" or build.get("version") != "0.5.0":
    raise SystemExit("Build the current Ward 13 release before packaging.")
browser = read(ROOT / "reports/ward13-browser-verification.json")
rules = read(ROOT / "reports/ward13-rules-verification.json")
native = read(ROOT / "reports/ward13-native-verification.json")
startup = read(ROOT / "reports/startup-verification.json")
if not all(report.get("passed") is True for report in (browser, rules, native, startup)):
    raise SystemExit("Release requires passing current hospital browser, rules, portable C++ and startup reports.")
if browser.get("phase") != "all" or browser.get("live") is not False:
    raise SystemExit("The complete local browser route and controls must pass before packaging.")
if browser.get("gameSha256") != build["game"]["sha256"]:
    raise SystemExit("Browser verification does not match this game bundle.")
if (startup.get("gameSha256") != build["game"]["sha256"]
        or startup.get("startupSha256") != build["startup"]["sha256"]):
    raise SystemExit("Startup verification does not match this browser build.")
if not any(check.get("name", "").startswith("installed previous release upgrades")
           for check in startup.get("checks", [])):
    raise SystemExit("An installed-cache upgrade must pass before release.")
manifest = build["puzzles"]["sha256"]
if any(report.get("puzzlesSha256", report.get("fingerprints", {}).get("web/data/ward13.json")) != manifest
       for report in (browser, rules, native, startup)):
    raise SystemExit("Hospital verification does not match this manifest.")
if rules.get("rulesSha256") != fingerprint(ROOT / "web/src/chapter/rules.mjs"):
    raise SystemExit("The hospital rules report is stale.")
for report in (browser, native, startup):
    if not report.get("fingerprints"):
        raise SystemExit("Current source fingerprints are required for packaging.")
    check_fingerprints(report)
if fingerprint(DIST / build["game"]["file"]) != build["game"]["sha256"]:
    raise SystemExit("Built JavaScript differs from its manifest.")
if fingerprint(DIST / "data/ward13.json") != manifest:
    raise SystemExit("Built hospital data differs from its manifest.")

RELEASE.mkdir(exist_ok=True)
DOWNLOADS.mkdir(exist_ok=True)
editor = current_optional("ward13-unreal-editor-verification.json", manifest)
runtime = current_optional("ward13-unreal-verification.json", manifest)
wasm = current_optional("ward13-wasm-verification.json", manifest)
video = current_optional("ward13-unreal-gameplay-video.json", manifest)
if wasm:
    expected_cases = {tier + "-" + kind for tier in ("forward", "deferred")
                      for kind in ("desktop", "touch", "controls")}
    cases = wasm.get("verifiedCases", [])
    if (wasm.get("schema") != "cutaway-ward13-wasm-release-proof-v1"
            or {case.get("case") for case in cases} != expected_cases
            or len(cases) != len(expected_cases)
            or any(case.get("passed") is not True for case in cases)
            or set(wasm.get("textureSets", [])) != {"bc", "astc"}):
        raise SystemExit("Unreal release requires both renderer tiers, complete desktop/touch rescues, and simultaneous touch checks.")
engine_package = bool(wasm and wasm.get("configuration") == "Shipping"
                      and wasm.get("stageScanPassed") and wasm.get("originalAssetsVerified") and wasm.get("bootVerified")
                      and wasm.get("gameplayVerified"))
build["unrealPackageCompiled"] = engine_package

# Include current source and historical campaign; exclude generated engine files.
project = ROOT / "unreal/Cutaway"
excluded = {"Binaries", "Intermediate", "Saved", "DerivedDataCache", "Packages", ".vs", "__pycache__"}
source_files = [(p, "Cutaway/" + p.relative_to(project).as_posix())
                for p in project.rglob("*") if p.is_file()
                and not set(p.relative_to(project).parts).intersection(excluded)]
for name in ("LICENSE", "NOTICE.md", "docs/hackathon-handoff.md", "docs/submission-copy.md", "docs/development-log.md", "docs/ward13-contract.md",
             "docs/horror-design-research.md", "docs/story-and-puzzle-plan.md"):
    source_files.append((ROOT / name, "Cutaway/" + name))
if video and video.get("poster"):
    source_files.append((ROOT / "web/assets/unreal-gameplay-preview.jpg",
                         "Cutaway/web/assets/unreal-gameplay-preview.jpg"))
source_zip = RELEASE / "cutaway-unreal-project.zip"
archive(source_zip, source_files)
shutil.copy2(source_zip, DOWNLOADS / source_zip.name)
downloads = [descriptor(source_zip, "Unreal C++ source project; open and build with the specified engine")]

engine_link, video_html = "", ""
if engine_package:
    package = ROOT / wasm["archive"]["file"]
    if not package.is_file() or fingerprint(package) != wasm["archive"]["sha256"]:
        raise SystemExit("Verified Unreal web archive is missing or changed.")
    shutil.copy2(package, DOWNLOADS / package.name)
    downloads.append(descriptor(package, "packaged Unreal Engine 5.9 Shipping web game"))
    engine_link = ('<p><a class="download" href="https://cutaway-lab.vercel.app/unreal/">Play the Unreal game</a>'
                   '<a class="download" href="./downloads/' + package.name
                   + '">Download the Unreal web game</a></p>')
if video:
    movie = ROOT / video["video"]["file"]
    info = video["video"]
    if (not movie.is_file() or fingerprint(movie) != info["sha256"]
            or info.get("width", 0) < 1920 or info.get("height", 0) < 1080
            or not 30 <= info.get("durationSeconds", 0) <= 60
            or video.get("actualEngineGameplay") is not True):
        raise SystemExit("Engine gameplay video does not satisfy its verified recording report.")
    shutil.copy2(movie, DOWNLOADS / movie.name)
    downloads.append(descriptor(movie, "actual Unreal hospital gameplay, 30–60 seconds at 1080p or above"))
    poster_attribute = ""
    if video.get("poster"):
        poster = ROOT / "web/assets/unreal-gameplay-preview.jpg"
        prepared_poster = DIST / "assets/unreal-gameplay-preview.jpg"
        if (video["poster"].get("file") != "web/assets/unreal-gameplay-preview.jpg"
                or not poster.is_file() or fingerprint(poster) != video["poster"]["sha256"]
                or not prepared_poster.is_file() or fingerprint(prepared_poster) != fingerprint(poster)):
            raise SystemExit("Build the verified gameplay preview before packaging.")
        poster_attribute = ' poster="./assets/unreal-gameplay-preview.jpg"'
    video_html = ('<h2 id="gameplay">The rescue, in gameplay</h2><p>Recorded from the actual Unreal game, with its captured sound.</p>'
                  '<video controls preload="metadata" playsinline' + poster_attribute + ' src="./downloads/' + movie.name
                  + '" aria-label="Cutaway Ward 13 Unreal gameplay"></video>')

unreal_status = {"sourceAvailable": True, "editorCompiled": bool(editor),
                 "renderedGameplayVerified": bool(runtime), "packagedGameVerified": engine_package,
                 "acceptedTarget": "UE 5.9 Shipping Web" if engine_package else None,
                 "gameplayVideoVerified": bool(video),
                 "qualifyingEntryArtifactsReady": bool(engine_package and video),
                 "physicalAndroidBraveVerified": False}
if engine_package:
    unreal_status["playURL"] = "https://cutaway-lab.vercel.app/unreal/"
    unreal_status["shippingChecks"] = wasm["verifiedCases"]
    unreal_status["webLimits"] = wasm["webLimits"]
    unreal_status["archiveSha256"] = wasm["archive"]["sha256"]
verification = {"schema": "cutaway-public-verification-v3", "edition": build["edition"],
                "preparedAt": datetime.now(timezone.utc).isoformat(),
                "gameSha256": build["game"]["sha256"], "puzzlesSha256": manifest,
                "browser": {"passed": True, "verifiedAt": browser["createdUTC"],
                            "hardwareRequested": browser["hardwareRequested"],
                            "testedQuality": browser.get("testedQuality", "standard"),
                            "checks": browser["checks"],
                            "scope": "Full rescue, failure and recovery, saves, exhaustion, real mouse/keyboard and Chromium-emulated multitouch, portrait/landscape, offline startup and blocked canvas readback. Physical Android Brave performance has not been measured."},
                "puzzleRules": {"passed": True, "tests": rules["count"], "verifiedAt": rules["createdUTC"]},
                "startup": {"passed": True, "verifiedAt": startup["verifiedAt"],
                            "checks": startup["checks"], "scope": startup["scope"]},
                "portableNativeRules": {"passed": True, "comparisons": native["cases"],
                                        "saveChecks": native["saveChecks"],
                                        "verifiedAt": native["createdUTC"], "scope": native["scope"]},
                "unreal": unreal_status}
if engine_package:
    status_text = "The Unreal Shipping web game is packaged and verified. Its download is separate from this lightweight browser chapter."
elif runtime:
    status_text = "The hospital has been compiled and played through in Unreal. Accepted-target packaging is still being verified."
elif editor:
    status_text = "The hospital editor module and its materials have been built in Unreal. Engine gameplay and accepted-target packaging are still being verified."
else:
    status_text = "The source download contains the hospital Unreal project. A verified packaged Unreal game is not included in this browser release."
notes = (ROOT / "web/build-notes.html").read_text()
notes = notes.replace("<!-- ENGINE_STATUS -->", status_text).replace("<!-- ENGINE_DOWNLOAD -->", engine_link)
notes = notes.replace("<!-- ENGINE_VIDEO -->", video_html)
(DIST / "build-notes.html").write_text(notes)
for name, target in (("NOTICE.md", "NOTICE.md"), ("LICENSE", "LICENSE.txt"),
                     ("licenses/THREE-LICENSE.txt", "licenses/THREE-LICENSE.txt")):
    (DIST / target).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / name, DIST / target)
dump(DIST / "verification.json", verification)
build["downloads"] = downloads
dump(DIST / "build.json", build)

# The prototype ZIP does not contain itself or engine/video binaries.
prototype = RELEASE / "cutaway-browser-prototype.zip"
excluded_downloads = {item["file"] for item in downloads[1:]}
files = [(p, p.relative_to(DIST).as_posix()) for p in DIST.rglob("*") if p.is_file()
         and p.name not in (prototype.name, "vercel.json")
         and p.relative_to(DIST).as_posix() not in excluded_downloads]
archive(prototype, files)
shutil.copy2(prototype, DOWNLOADS / prototype.name)
build["downloads"].append(descriptor(prototype, "Three.js browser chapter; separate from the Unreal package"))
dump(DIST / "build.json", build)
dump(RELEASE / "release-manifest.json", {"schema": "cutaway-release-v2", "version": build["version"],
                                        "edition": build["edition"], "gameSha256": build["game"]["sha256"],
                                        "puzzlesSha256": manifest, "downloads": build["downloads"],
                                        "unreal": unreal_status})
print("Packaged", len(source_files), "current Unreal source files and", len(files), "browser files.")
print("Browser and source downloads are ready. Unreal packaged game verified:", engine_package)
