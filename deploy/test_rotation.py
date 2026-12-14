import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import rotate_images as rotation


def release(i):
    return dict(run=str(i), commit=f'{i:040x}', date='2026-12-12T00:00:00+00:00',
                backend=f'ghcr.io/nonexisten1/pride-backend@sha256:{i:064x}',
                frontend=f'ghcr.io/nonexisten1/pride-frontend@sha256:{100+i:064x}')


def refs(row):
    return [row['backend'], row['frontend']]


class RotationTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'releases.json'
        self.rows = [release(i) for i in (4, 3, 2)]
        self.path.write_text(json.dumps(self.rows))
        self.inventory = {ref: ref.split('@')[1] for i in range(1, 6) for ref in refs(release(i))}
        self.inventory['postgres@sha256:' + 'f'*64] = 'other'
        self.active = set()
        self.live = refs(release(4))
        self.inspect = patch.object(rotation, 'inventory', return_value=(self.inventory, self.active, self.live))
        self.inspect.start()
        self.addCleanup(self.inspect.stop)
        self.remove = patch.object(rotation, 'remove').start()
        self.addCleanup(patch.stopall)

    def test_preview_keeps_history_unchanged(self):
        original = self.path.read_bytes()
        plan = rotation.rotate(self.path)
        self.assertCountEqual(plan, refs(release(1)) + refs(release(5)))
        self.remove.assert_not_called()
        self.assertEqual(original, self.path.read_bytes())

    def test_apply_protects_stopped_containers_and_unrelated_images(self):
        self.active.add(self.inventory[release(1)['backend']])
        rotation.rotate(self.path, apply=True)
        self.assertCountEqual([c.args[0] for c in self.remove.call_args_list],
                              [release(1)['frontend'], *refs(release(5))])

    def test_distinct_pairs_survive_retries_and_rollback(self):
        self.live[:] = refs(release(3))
        for _ in range(2):
            rotation.rotate(self.path, record=release(3))
        self.assertEqual(json.loads(self.path.read_text()), [release(i) for i in (3, 4, 2)])

    def test_fresh_install_waits_for_three_pairs(self):
        self.path.unlink()
        rotation.rotate(self.path, record=release(4), apply=True)
        self.assertEqual(json.loads(self.path.read_text()), [release(4)])
        self.remove.assert_not_called()

    def test_invalid_or_incomplete_state_never_deletes(self):
        for bad in ['{', '{}', '[]', '[{}]', json.dumps([release(4)] * 3),
                    json.dumps([dict(release(4), frontend='other'), *self.rows[1:]])]:
            self.path.write_text(bad)
            with self.assertRaises(ValueError):
                rotation.rotate(self.path, apply=True)
            self.assertEqual(self.path.read_text(), bad)
        self.remove.assert_not_called()

    def test_missing_rollback_or_unexpected_current_pair_stops_rotation(self):
        del self.inventory[release(2)['frontend']]
        with self.assertRaises(ValueError):
            rotation.rotate(self.path, apply=True)
        self.live[:] = refs(release(1))
        with self.assertRaises(ValueError):
            rotation.rotate(self.path, record=release(5), apply=True)
        self.remove.assert_not_called()
        self.assertEqual(json.loads(self.path.read_text()), self.rows)

    def test_busy_deploy_lock_blocks_apply(self):
        with rotation.lock(self.path.parent):
            with self.assertRaises(BlockingIOError):
                rotation.rotate(self.path, apply=True)
        self.remove.assert_not_called()

    def test_external_history_cannot_enable_deletion_or_overwrite(self):
        self.path.unlink()
        rotation.rotate(self.path, preview=self.rows)
        with self.assertRaises(ValueError):
            rotation.rotate(self.path, preview=self.rows, apply=True)
        self.assertFalse(self.path.exists())
        self.remove.assert_not_called()

    def test_fourth_release_only_replaces_oldest_after_live_verification(self):
        self.live[:] = refs(release(5))
        rotation.rotate(self.path, record=release(5))
        self.assertEqual(json.loads(self.path.read_text()), [release(i) for i in (5, 4, 3)])
        self.remove.assert_not_called()


class DockerTest(unittest.TestCase):
    @patch.object(rotation.subprocess, 'run')
    def test_removal_uses_digest_without_force_or_parent_pruning(self, run):
        ref = release(1)['backend']
        rotation.remove(ref)
        run.assert_called_once_with(['docker', 'image', 'rm', '--no-prune', ref], check=True)

    @patch.object(rotation, 'docker')
    def test_inspects_stopped_containers_and_skips_tagged_images(self, docker):
        back, front = refs(release(4))
        b, f = [ref.split('@')[1] for ref in (back, front)]
        docker.side_effect = [
            [f'{back} {b} <none>', f'{front} {f} <none>', f"{release(1)['backend']} sha256:{1:064x} pinned"],
            ['one', 'two', 'three', 'four'],
            [f'/pride-staging-backend-1 {b} true {back}', f'/pride-staging-worker-1 {b} true {back}',
             f'/pride-staging-frontend-1 {f} true {front}', '/other stopped-id false old'],
        ]
        images, used, live = rotation.inventory()
        self.assertEqual(set(images), {back, front})
        self.assertEqual(live, [back, front])
        self.assertIn('stopped-id', used)
        self.assertIn('-aq', docker.call_args_list[1].args)


if __name__ == '__main__':
    unittest.main()
