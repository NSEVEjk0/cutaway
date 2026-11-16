"""Check that hosting publishes only the exact verified site and packaged game."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('hosting', ROOT / 'scripts/prepare-vercel-release.py')
hosting = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hosting)


class HostedReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.site = self.root / 'site'
        self.site.mkdir()
        (self.site / 'index.html').write_bytes(b'Lightweight chapter')
        self.assets = self.root / 'assets'
        self.assets.mkdir()
        self.archive = self.assets / 'game.zip'
        self.game = {'index.html': b'Unreal entry', 'Game.wasm': b'compiled game bytes'}
        self.write_archive(self.game)
        self.manifest = {
            'schema': 'cutaway-hosted-release-v1', 'sourceCommit': 'a' * 40,
            'gameSha256': 'b' * 64,
            'siteFingerprints': {'index.html': hosting.digest(self.site / 'index.html')},
            'downloads': [{'file': 'downloads/game.zip', 'bytes': self.archive.stat().st_size,
                           'sha256': hosting.digest(self.archive),
                           'url': 'https://github.com/NSEVEjk0/cutaway/releases/download/test/game.zip'}],
            'unreal': {'archive': 'downloads/game.zip', 'verifiedCases': [],
                       'stageFingerprints': {name: hashlib.sha256(data).hexdigest()
                                             for name, data in self.game.items()}},
        }

    def write_archive(self, files):
        with zipfile.ZipFile(self.archive, 'w') as archive:
            for name, data in files.items():
                archive.writestr(name, data)

    def accept_archive_hash(self):
        self.manifest['downloads'][0].update(bytes=self.archive.stat().st_size,
                                             sha256=hosting.digest(self.archive))

    def build(self):
        path = self.root / 'input.json'
        path.write_text(json.dumps(self.manifest))
        with contextlib.redirect_stdout(io.StringIO()):
            hosting.build(path, self.site, self.root / 'public', self.assets)

    def test_preserves_both_games_and_the_download_bytes(self):
        self.build()
        output = self.root / 'public'
        self.assertEqual((output / 'index.html').read_bytes(), b'Lightweight chapter')
        for name, data in self.game.items():
            self.assertEqual((output / 'unreal' / name).read_bytes(), data)
        self.assertEqual((output / 'downloads/game.zip').read_bytes(), self.archive.read_bytes())

    def test_rejects_changed_site_input(self):
        (self.site / 'index.html').write_bytes(b'Unexpected site revision')
        with self.assertRaisesRegex(ValueError, 'Site input changed'):
            self.build()

    def test_rejects_changed_download_even_if_it_is_a_valid_zip(self):
        self.write_archive({**self.game, 'unexpected.txt': b'extra data'})
        with self.assertRaises(ValueError):
            self.build()

    def test_archive_hash_does_not_replace_per_file_shipping_proof(self):
        self.write_archive({**self.game, 'Game.wasm': b'another compiled game'})
        self.accept_archive_hash()
        with self.assertRaisesRegex(ValueError, 'differs from its tested bytes'):
            self.build()

    def test_rejects_unlisted_files_in_an_otherwise_valid_archive(self):
        self.write_archive({**self.game, 'extra.txt': b'unverified file'})
        self.accept_archive_hash()
        with self.assertRaisesRegex(ValueError, 'verified stage file list'):
            self.build()

    def test_archive_paths_cannot_leave_the_unreal_folder(self):
        self.game['../outside.txt'] = b'outside the game'
        self.write_archive(self.game)
        self.accept_archive_hash()
        self.manifest['unreal']['stageFingerprints']['../outside.txt'] = hashlib.sha256(b'outside the game').hexdigest()
        with self.assertRaisesRegex(ValueError, 'Invalid release path'):
            self.build()
        self.assertFalse((self.root / 'public/outside.txt').exists())


if __name__ == '__main__':
    unittest.main()
