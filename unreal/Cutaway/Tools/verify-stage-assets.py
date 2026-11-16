"""Reject stages that omit the original materials loaded by the runtime.

Unreal's IoStore reader supplies the contents of each texture-set container.
Checking the editor Content directory alone cannot establish package contents.
"""
import argparse
import ast
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import time


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def verify(engine, stage, output):
    project = Path(__file__).resolve().parents[1]
    bootstrap = project / 'Tools/bootstrap.py'
    assignments = ast.parse(bootstrap.read_text()).body
    kinds = next(ast.literal_eval(node.value) for node in assignments
                 if isinstance(node, ast.Assign)
                 and any(isinstance(target, ast.Name) and target.id == 'KINDS'
                         for target in node.targets))
    required = ['/Game/Maps/Cutaway', '/Game/Materials/M_Cutaway']
    for kind in kinds:
        required.append('/Game/Materials/M_Cutaway' + kind.title())
        required.extend('/Game/Textures/T_Cutaway' + kind.title() + suffix
                        for suffix in ['', 'Normal', 'Roughness'])
    marker = json.loads((project / 'Saved/CutawayPrepared.json').read_text())
    if (not marker.get('prepared') or not marker.get('instancedMeshMaterials')
            or marker.get('bootstrapSha256') != digest(bootstrap)
            or set(marker.get('verifiedAssetPaths', [])) != set(required)):
        raise RuntimeError('The editor asset marker does not match the current bootstrap.')
    containers = sorted(p for p in stage.rglob('*.utoc') if p.stem != 'global')
    if not containers:
        raise RuntimeError('No game IoStore container exists in this stage.')
    output.parent.mkdir(parents=True, exist_ok=True)
    checks = []
    for container in containers:
        listing = output.parent / (container.stem + '-assets.csv')
        result = subprocess.run([str(engine / 'Engine/Binaries/Linux/UnrealPak'), 'IoStore',
                                 '-List=' + str(container), '-CSV=' + str(listing),
                                 '-unattended', '-nopause', '-nosplash'],
                                capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError('Unreal could not list ' + str(container) + ': ' + result.stdout[-2000:])
        rows = list(csv.DictReader(io.StringIO(listing.read_text()), skipinitialspace=True))
        files = {row.get('Filename', '').strip().replace('\\', '/') for row in rows
                 if int(row.get('Size', '0').strip() or '0') > 0}
        packages = {row.get('PackageName', '').strip() for row in rows
                    if int(row.get('Size', '0').strip() or '0') > 0}
        missing = []
        for asset in required:
            relative = 'Cutaway/Content/' + asset.removeprefix('/Game/')
            if asset not in packages and not any(name.endswith(relative + suffix)
                                                 for name in files for suffix in ['.uasset', '.umap']):
                missing.append(asset)
        if missing:
            raise RuntimeError(container.name + ' is missing ' + str(len(missing))
                               + ' required assets: ' + ', '.join(missing))
        paired = [container.with_suffix(extension) for extension in ['.utoc', '.ucas']]
        checks.append({'container': container.relative_to(stage).as_posix(),
                       'verifiedAssets': len(required), 'listingRows': len(rows),
                       'files': {p.relative_to(stage).as_posix(): digest(p) for p in paired}})
    proof = {'schema': 'cutaway-ward13-packaged-assets-v1', 'passed': True,
             'createdUTC': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
             'bootstrapSha256': digest(bootstrap), 'requiredAssets': required,
             'containers': checks}
    output.write_text(json.dumps(proof, indent=2) + '\n')
    return proof


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--engine', type=Path, required=True)
    parser.add_argument('--stage', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    try:
        proof = verify(args.engine, args.stage, args.out)
        print('PASS:', len(proof['requiredAssets']), 'original assets in each of',
              len(proof['containers']), 'packaged texture-set containers')
    except Exception as error:
        args.out.unlink(missing_ok=True)
        raise SystemExit('FAIL: ' + str(error))
