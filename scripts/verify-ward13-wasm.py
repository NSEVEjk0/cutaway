"""Assemble release evidence only after the actual Shipping checks pass."""
import argparse
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import zipfile


TIERS = ("forward", "deferred")
INPUTS = ("desktop", "touch", "controls")
GAMEPLAY_CHECKS = (
    "complete actual engine rescue",
    "a real page reload preserves",
    "a bottle is consumed once",
    "unseen locker hiding is safe",
    "actual sound output mute",
    "exhaustion and full recovery",
    "active Orderly captures",
)
TOUCH_CHECKS = (
    "landscape saved-game menu",
    "portrait and short landscape saved menus",
    "genuine start tap",
    "second-finger Run",
    "third finger",
    "cancelled touch",
    "holding Run against the real recovery wall",
    "second-finger pause",
    "portrait resize",
)
SAVE_FAULT_CHECKS = ("malformed browser save", "oversized browser save", "denied browser storage")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    value = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            value.update(block)
    return value.hexdigest()


def contained(root, name):
    path = PurePosixPath(name)
    require(not path.is_absolute() and ".." not in path.parts, "Invalid evidence path: " + name)
    result = root / path
    require(result.resolve().is_relative_to(root.resolve()), "Evidence leaves its project: " + name)
    return result


def check_sources(root, fingerprints):
    require(isinstance(fingerprints, dict) and bool(fingerprints), "Source fingerprints are missing")
    for name, expected in fingerprints.items():
        path = contained(root, name)
        require(path.is_file() and digest(path) == expected, "Stale source: " + name)


def validate_sizes(sizes):
    # The jam's web limits apply to expanded files, including already-compressed
    # Brotli siblings. A small ZIP cannot make an oversized game eligible.
    require("index.html" in sizes, "The web entry needs index.html at the ZIP root")
    require(all(size < 200_000_000 for size in sizes.values()), "The web entry exceeds the 200 MB per-file limit")
    total = sum(sizes.values())
    require(total < 500_000_000, "The expanded web entry exceeds the 500 MB total limit")
    return {"expandedBytes": total, "largestFileBytes": max(sizes.values())}


def stage_fingerprints(stage):
    files = sorted(path for path in stage.rglob("*") if path.is_file())
    require(bool(files), "Shipping stage is empty")
    require(not any(path.is_symlink() for path in files), "Shipping stage contains a symbolic link")
    validate_sizes({path.relative_to(stage).as_posix(): path.stat().st_size for path in files})
    return {path.relative_to(stage).as_posix(): digest(path) for path in files}


def validate_case(report, tier, kind, manifest, packaged):
    case = tier + "-" + kind
    require(report.get("passed") is True and report.get("configuration") == "Shipping", case + " has not passed Shipping input QA")
    require(report.get("manifestSha256") == manifest, case + " uses another hospital manifest")
    require(report.get("requestedTier") == tier and report.get("ranTier") == tier, case + " did not run the requested renderer")
    require(report.get("touchEmulated") is (kind != "desktop"), case + " uses the wrong input type")
    require(report.get("actualEngineInput") is True and report.get("observerReadOnly") is True, case + " lacks actual input evidence")
    require(report.get("bootVerified") is True and report.get("errors") == [], case + " has missing boot evidence or browser errors")
    require(report.get("stageFingerprints") == packaged, case + " tested different packaged files")
    checks = report.get("checks", [])
    require(bool(checks) and report.get("count") == len(checks) and all(check.get("passed") is True for check in checks), case + " has incomplete or failing checks")
    names = "\n".join(check.get("name", "") for check in checks).lower()
    required = TOUCH_CHECKS if kind == "controls" else GAMEPLAY_CHECKS
    if tier == "forward" and kind == "desktop":
        required += SAVE_FAULT_CHECKS
    for name in required:
        require(name.lower() in names, case + " did not exercise " + name)
    if kind != "controls":
        wasm = {value for name, value in packaged.items() if name.endswith(".wasm")}
        require(report.get("binarySha256") in wasm, case + " uses another Wasm binary")
        measured = [check.get("engineFPS", 0) for check in checks if "engineFPS" in check]
        require(bool(measured) and min(measured) >= 30, case + " did not demonstrate responsive engine frame timing")
    return {"case": case, "passed": True, "checks": len(checks), "createdUTC": report.get("createdUTC")}


def verify_evidence(root, stage, editor):
    require(editor.get("passed") is True and editor.get("editorCompiled") is True, "Current editor build has not passed")
    sources = dict(editor.get("fingerprints", {}))
    check_sources(root, sources)
    template_name = "unreal/Cutaway/Build/Wasm/Template/index.html"
    require((root / template_name).is_file(), "The project web page template is missing")
    sources[template_name] = digest(root / template_name)
    manifest = digest(root / "web/data/ward13.json")
    require(editor.get("manifestSha256") == manifest, "Editor build uses another hospital manifest")
    packaged = stage_fingerprints(stage)
    results = []
    for tier in TIERS:
        for kind in INPUTS:
            name = "touch-controls.json" if kind == "controls" else "gameplay.json"
            path = root / "reports/ward13-wasm" / (tier + "-" + kind) / name
            require(path.is_file(), "Missing packaged input proof: " + str(path.relative_to(root)))
            report = json.loads(path.read_text())
            results.append(validate_case(report, tier, kind, manifest, packaged))
            fingerprints = report.get("fingerprints", {})
            check_sources(root, fingerprints)
            require(all(fingerprints.get(name) == value for name, value in editor["fingerprints"].items()), "Input proof uses another editor source revision")
            for name, value in fingerprints.items():
                require(name not in sources or sources[name] == value, "Conflicting source evidence: " + name)
                sources[name] = value
            sources[path.relative_to(root).as_posix()] = digest(path)
    return manifest, sources, packaged, results


def write_archive(stage, destination, expected):
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".zip.tmp")
    try:
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            for name in sorted(expected):
                archive.write(contained(stage, name), name)
        require(stage_fingerprints(stage) == expected, "Packaged files changed while archiving")
        with zipfile.ZipFile(temporary) as archive:
            require(archive.testzip() is None, "Shipping ZIP has a failed integrity check")
            require(set(archive.namelist()) == set(expected), "Shipping ZIP omits packaged files")
        temporary.replace(destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", type=Path, required=True)
    parser.add_argument("--engine", type=Path, default=Path("/opt/cutaway-engine/UE_5.9"))
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    output = root / "reports/ward13-wasm-verification.json"
    try:
        editor = json.loads((root / "reports/ward13-unreal-editor-verification.json").read_text())
        manifest, sources, packaged, cases = verify_evidence(root, args.stage, editor)
        subprocess.run(["python3", str(args.engine / "Engine/Platforms/Wasm/Build/Tools/deploy/check_stage.py"), str(args.stage)], check=True)
        path = root / "unreal/Cutaway/Tools/verify-stage-assets.py"
        spec = importlib.util.spec_from_file_location("ward13_asset_check", path)
        checker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(checker)
        assets = checker.verify(args.engine, args.stage, root / "reports/ward13-wasm-assets-verification.json")
        require(assets.get("passed") is True and len(assets.get("containers", [])) == 2, "Both texture sets must contain the original hospital assets")
        require((args.stage / "wasm-texture-sets.json").is_file(), "Combined texture-set declaration is missing")
        sources["scripts/verify-ward13-wasm.py"] = digest(Path(__file__))
        metadata = json.loads((root / "package.json").read_text())["jam"]
        entry_name = metadata["entryArchive"]
        require(re.fullmatch(r"[A-Za-z0-9_-]+_[A-Za-z0-9_-]+\.zip", entry_name),
                "The entry archive must use TeamName_GameName.zip")
        require(entry_name.startswith(metadata["teamName"] + "_"), "Entry archive uses another team name")
        sources["package.json"] = digest(root / "package.json")
        archive = root / "release" / entry_name
        write_archive(args.stage, archive, packaged)
        check_sources(root, sources)
        report = {"schema": "cutaway-ward13-wasm-release-proof-v1", "passed": True,
                  "manifestSha256": manifest, "fingerprints": sources, "stageFingerprints": packaged,
                  "stageScanPassed": True, "originalAssetsVerified": True, "assetProof": assets,
                  "configuration": "Shipping", "textureSets": ["bc", "astc"],
                  "bootVerified": True, "gameplayVerified": True, "verifiedCases": cases,
                  "archive": {"file": archive.relative_to(root).as_posix(), "sha256": digest(archive), "bytes": archive.stat().st_size},
                  "webLimits": validate_sizes({name: contained(args.stage, name).stat().st_size for name in packaged}),
                  "createdUTC": datetime.now(timezone.utc).isoformat(),
                  "scope": "Current packaged Unreal game, both renderer tiers, desktop and Chromium touch rescues, independent simultaneous touch, reload saves, optional actions, stage and actual cooked-asset scans. Physical Android Brave and ASTC rendering have not been tested."}
        temporary = output.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(report, indent=2) + "\n")
        temporary.replace(output)
        print("PASS: six current Shipping input cases, both cooked texture sets, and the complete ZIP")
    except Exception:
        output.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    main()
