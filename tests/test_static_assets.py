import importlib.util
import tempfile
import unittest
from pathlib import Path

root = Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location(
    'static_assets', root / 'scripts/studio_models/static_assets.py'
)
assets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assets)


class StudioAssetsTest(unittest.TestCase):
    def test_all_browser_modules_and_styles_are_served_at_their_relative_path(self):
        public = root / 'public'
        for path in public.rglob('*'):
            if path.suffix in {'.js', '.css', '.svg'}:
                with self.subTest(path=path):
                    self.assertEqual(
                        assets.studio_asset_path(public, str(path.relative_to(public))), path.resolve()
                    )

    def test_asset_lookup_stays_inside_the_installed_public_tree(self):
        with tempfile.TemporaryDirectory() as temp:
            parent = Path(temp)
            public = parent / 'Studio'
            public.mkdir()
            outside = parent / 'other.js'
            outside.write_text('external')
            (public / 'link.js').symlink_to(outside)
            for name in ('../other.js', str(outside), 'link.js', 'missing.js', '.env', 'private/test.js'):
                with self.subTest(name=name):
                    self.assertIsNone(assets.studio_asset_path(public, name))
