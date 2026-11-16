"""Build a static site from a verified release without uploading expanded game files."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import stat
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import zipfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def contained(root, name):
    path = PurePosixPath(name)
    require(bool(name) and not path.is_absolute() and '..' not in path.parts,
            'Invalid release path: ' + name)
    result = root / path
    require(result.resolve().is_relative_to(root.resolve()), 'Release path leaves its folder')
    return result


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def download(asset, destination, local_assets):
    temporary = destination.with_suffix(destination.suffix + '.part')
    destination.parent.mkdir(parents=True, exist_ok=True)
    require(0 < asset['bytes'] < 500_000_000, 'Invalid artifact size')
    url = urlsplit(asset['url'])
    require(url.scheme == 'https' and url.netloc == 'github.com'
            and url.path.startswith('/NSEVEjk0/cutaway/releases/download/')
            and not url.query and not url.fragment, 'Unexpected release download URL')
    source = (contained(local_assets, PurePosixPath(asset['file']).name).open('rb')
              if local_assets else urlopen(Request(asset['url'], headers={
                  'User-Agent': 'Cutaway-verified-release/1.0'}), timeout=60))
    try:
        count = 0
        with source, temporary.open('wb') as output:
            for block in iter(lambda: source.read(1024 * 1024), b''):
                count += len(block)
                require(count <= asset['bytes'], 'Download exceeds its verified size')
                output.write(block)
        require(count == asset['bytes'] and digest(temporary) == asset['sha256'],
                'Downloaded artifact differs from the verified release: ' + asset['file'])
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def expand_engine(archive_path, destination, expected):
    require(isinstance(expected, dict) and 'index.html' in expected, 'Missing packaged engine fingerprints')
    with zipfile.ZipFile(archive_path) as archive:
        entries = archive.infolist()
        require(len(entries) == len(expected) and {item.filename for item in entries} == set(expected),
                'Unreal ZIP differs from its verified stage file list')
        require(sum(item.file_size for item in entries) < 500_000_000
                and all(item.file_size < 200_000_000 for item in entries),
                'Unreal web package exceeds the event size limits')
        for item in entries:
            require(not item.is_dir() and stat.S_IFMT(item.external_attr >> 16) != stat.S_IFLNK,
                    'Unreal ZIP contains an unexpected directory or link')
            target = contained(destination, item.filename)
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(item) as source, target.open('wb') as output:
                shutil.copyfileobj(source, output, 1024 * 1024)
            require(digest(target) == expected[item.filename],
                    'Unreal file differs from its tested bytes: ' + item.filename)


def build(manifest_path, site, output, local_assets=None):
    manifest = json.loads(manifest_path.read_text())
    require(manifest.get('schema') == 'cutaway-hosted-release-v1', 'Unknown hosted release manifest')
    actual_files = {path.relative_to(site).as_posix() for path in site.rglob('*') if path.is_file()}
    require(actual_files == set(manifest['siteFingerprints']), 'Site input file list changed')
    require(not any(path.is_symlink() for path in site.rglob('*')), 'Site contains a symbolic link')
    require(not output.exists(), 'Use an empty output folder')
    output.mkdir(parents=True)
    for name, expected in manifest['siteFingerprints'].items():
        source = contained(site, name)
        require(digest(source) == expected, 'Site input changed: ' + name)
        destination = contained(output, name)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
    downloads = manifest['downloads']
    require(len({asset['file'] for asset in downloads}) == len(downloads), 'Duplicate release artifacts')
    for asset in downloads:
        require(PurePosixPath(asset['file']).parent == PurePosixPath('downloads'), 'Unexpected artifact path')
        print('Fetching verified artifact:', asset['file'], flush=True)
        download(asset, contained(output, asset['file']), local_assets)
    engine = manifest['unreal']
    require(any(asset['file'] == engine['archive'] for asset in downloads), 'Unreal archive is missing')
    expand_engine(contained(output, engine['archive']), output / 'unreal', engine['stageFingerprints'])
    (output / 'hosted-release.json').write_text(json.dumps({
        'schema': manifest['schema'], 'sourceCommit': manifest['sourceCommit'],
        'gameSha256': manifest['gameSha256'], 'unreal': {
            'play': 'https://cutaway-lab.vercel.app/unreal/',
            'archive': engine['archive'], 'verifiedCases': engine['verifiedCases']},
        'downloads': downloads,
    }, indent=2) + '\n')
    print('Prepared the browser chapter, verified downloads and exact Unreal Shipping stage.', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=Path('hosted-release-input.json'))
    parser.add_argument('--site', type=Path, default=Path('site'))
    parser.add_argument('--out', type=Path, default=Path('public'))
    parser.add_argument('--asset-directory', type=Path,
                        help='Verify the build locally using the same release artifacts')
    args = parser.parse_args()
    build(args.manifest, args.site, args.out, args.asset_directory)
