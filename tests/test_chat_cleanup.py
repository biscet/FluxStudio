import importlib.util
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'chat_cleanup', Path(__file__).parents[1] / 'scripts/studio_models/chat_cleanup.py'
)
cleanup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cleanup)
A = '11111111-1111-4111-8111-111111111111'
B = '22222222-2222-4222-8222-222222222222'


class Queue:
    def __init__(self):
        self.mutex = threading.RLock()
        self.history = {}
        self.remaining = 0

    def get_tasks_remaining(self):
        return self.remaining

    def get_history(self):
        return dict(self.history)

    def delete_history_item(self, key):
        del self.history[key]


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.output = self.root / 'output'
        self.queue = Queue()

    def image(self, filename='FLUX_00001_.png', subfolder='Studio'):
        path = self.output / subfolder / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'test-image')
        return {'filename': filename, 'subfolder': subfolder, 'type': 'output'}

    def path(self, image):
        return self.output / image['subfolder'] / image['filename']

    def record(self, key, identifier, images):
        self.queue.history[key] = {
            'prompt': [0, key, {}, {'studio': {'chat_id': identifier}}],
            'outputs': {'13': {'images': images}},
        }

    def delete(self, images=None, prompt_ids=None):
        return cleanup.delete_outputs(
            self.output, self.root, self.queue, A, {'images': images or [], 'prompt_ids': prompt_ids or []}
        )

    def test_series_history_and_missing_files_are_idempotent(self):
        images = [self.image(f'FLUX_{i:05}_.png') for i in range(1, 5)]
        kept = self.image('Juggernaut_00001_.png')
        self.record('a', A, images)
        self.record('b', B, [kept])
        self.path(images[0]).unlink()
        self.assertEqual(self.delete(images[:1], ['a'])['images_deleted'], 3)
        self.assertTrue(self.path(kept).exists())
        self.assertEqual(list(self.queue.history), ['b'])
        self.assertEqual(self.delete(images, ['a'])['images_deleted'], 0)
        with self.assertRaises(cleanup.CleanupError) as error:
            cleanup.check_submission({'extra_data': {'studio': {'chat_id': A}}}, self.root)
        self.assertEqual(error.exception.status, 409)

    def test_restart_cleanup_uses_chat_directory_and_legacy_descriptors(self):
        legacy = self.image()
        new = self.image('JuggernautV4_00001_.png', f'Studio/chats/{A}')
        other = self.image('FLUX_00001_.png', f'Studio/chats/{B}')
        source = self.root / 'input' / 'original.png'
        source.parent.mkdir()
        source.write_bytes(b'keep')
        self.assertEqual(self.delete([legacy])['images_deleted'], 2)
        self.assertFalse(self.path(new).exists())
        self.assertTrue(self.path(other).exists())
        self.assertTrue(source.exists())

    def test_busy_queue_deletes_nothing(self):
        image = self.image()
        self.queue.remaining = 1
        with self.assertRaises(cleanup.CleanupError) as error:
            self.delete([image])
        self.assertEqual(error.exception.status, 409)
        self.assertTrue(self.path(image).exists())
        self.assertFalse(cleanup.tombstone(self.root, A).exists())

    def test_windows_history_paths_are_normalized(self):
        image = self.image(subfolder=f'Studio/chats/{A}')
        windows = {**image, 'subfolder': image['subfolder'].replace('/', '\\')}
        self.record('a', A, [windows])
        self.assertEqual(self.delete([image])['images_deleted'], 1)
        self.assertFalse(self.path(image).exists())

    def test_foreign_prompt_or_output_is_rejected_before_deletion(self):
        own = self.image()
        other = self.image('FLUX_00002_.png')
        self.record('other', B, [other])
        for images, ids in [([own], ['other']), ([own, other], [])]:
            with self.assertRaises(cleanup.CleanupError):
                self.delete(images, ids)
            self.assertTrue(self.path(own).exists())
            self.assertTrue(self.path(other).exists())

    def test_invalid_paths_inputs_and_other_chat_directories_delete_nothing(self):
        own = self.image()
        for change in [
            {'type': 'input'},
            {'filename': '../secret.png'},
            {'filename': 'C:\\secret.png'},
            {'filename': 'FLUX_1_.png:secret'},
            {'filename': 'notes.txt'},
            {'subfolder': '../input'},
            {'subfolder': '/tmp'},
            {'subfolder': 'Studio/../input'},
            {'subfolder': f'Studio/chats/{B}'},
            {'subfolder': 'Studio\\..\\input'},
        ]:
            with self.subTest(change=change), self.assertRaises(cleanup.CleanupError):
                self.delete([own, {**own, **change}])
            self.assertTrue(self.path(own).exists())

    def test_symlinks_are_rejected(self):
        image = self.image()
        victim = self.root / 'victim.png'
        victim.write_bytes(b'keep')
        self.path(image).unlink()
        self.path(image).symlink_to(victim)
        with self.assertRaises(cleanup.CleanupError):
            self.delete([image])
        self.assertTrue(victim.exists())

    def test_directory_symlink_is_rejected(self):
        outside = self.root / 'outside'
        outside.mkdir()
        (outside / 'FLUX_00001_.png').write_bytes(b'keep')
        self.output.mkdir()
        (self.output / 'Studio').symlink_to(outside, target_is_directory=True)
        with self.assertRaises(cleanup.CleanupError):
            self.delete([{'filename': 'FLUX_00001_.png', 'subfolder': 'Studio', 'type': 'output'}])
        self.assertTrue((outside / 'FLUX_00001_.png').exists())

    def test_permission_failure_keeps_history_and_retry_completes(self):
        image = self.image()
        self.record('a', A, [image])
        with (
            patch.object(Path, 'unlink', side_effect=PermissionError('locked')),
            self.assertRaises(PermissionError),
        ):
            self.delete([image])
        self.assertIn('a', self.queue.history)
        self.assertEqual(self.delete([image])['images_deleted'], 1)

    def test_all_studio_models_gain_stable_chat_output_paths(self):
        for model in ('FLUX', 'Juggernaut', 'JuggernautV4'):
            data = {
                'extra_data': {'studio': {'chat_id': A}},
                'prompt': {
                    '13': {'class_type': 'SaveImage', 'inputs': {'filename_prefix': f'Studio/{model}'}}
                },
            }
            cleanup.scope_outputs(data)
            self.assertEqual(data['prompt']['13']['inputs']['filename_prefix'], f'Studio/chats/{A}/{model}')
            cleanup.scope_outputs(data)
            self.assertEqual(data['prompt']['13']['inputs']['filename_prefix'], f'Studio/chats/{A}/{model}')
        untouched = {
            'prompt': {'13': {'class_type': 'SaveImage', 'inputs': {'filename_prefix': 'Studio/FLUX'}}}
        }
        self.assertEqual(
            cleanup.scope_outputs(untouched)['prompt']['13']['inputs']['filename_prefix'], 'Studio/FLUX'
        )

    def test_malformed_identifiers_and_payloads_are_rejected(self):
        for identifier in ('../outside', None, '', 42, A.upper().replace('1', 'A')):
            with self.assertRaises(cleanup.CleanupError):
                cleanup.delete_outputs(self.output, self.root, self.queue, identifier, {})
        for payload in ([], None, {'images': {}}, {'prompt_ids': [42]}):
            with self.assertRaises(cleanup.CleanupError):
                cleanup.delete_outputs(self.output, self.root, self.queue, A, payload)


if __name__ == '__main__':
    unittest.main()
