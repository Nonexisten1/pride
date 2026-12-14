"""Keep the last three distinct successful staging image pairs."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

PREFIX = 'ghcr.io/nonexisten1/pride-'
KEEP = 3


def valid_ref(ref, role='(?:backend|frontend)'):
    return re.fullmatch(re.escape(PREFIX) + role + r'@sha256:[0-9a-f]{64}', ref)


def pair(row):
    return [row['backend'], row['frontend']]


def validate(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= KEEP:
        raise ValueError('Expected one to three successful releases')
    for row in rows:
        if (not isinstance(row, dict) or set(row) != {'backend', 'frontend', 'commit', 'run', 'date'}
                or not all(isinstance(v, str) for v in row.values())
                or not valid_ref(row['backend'], 'backend') or not valid_ref(row['frontend'], 'frontend')
                or not re.fullmatch('[0-9a-f]{40}', row['commit']) or not row['run'].isdecimal()
                or datetime.fromisoformat(row['date']).tzinfo is None):
            raise ValueError('Invalid release history')
    if len({tuple(pair(row)) for row in rows}) != len(rows):
        raise ValueError('Duplicate release pair')


@contextmanager
def lock(directory):
    fd = os.open(directory, os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield
    finally:
        os.close(fd)


def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).splitlines()


def inventory():
    images = {}
    fmt = '{{.Repository}}@{{.Digest}} {{.ID}} {{.Tag}}'
    for line in docker('image', 'ls', '--digests', '--no-trunc', '--format', fmt):
        ref, image_id, tag = line.split()
        if valid_ref(ref) and tag == '<none>' and ref.endswith('@' + image_id):
            images[ref] = image_id
    containers = docker('ps', '-aq', '--no-trunc')
    if not containers:
        raise ValueError('No containers')
    used, running = set(), {}
    fmt = '{{.Name}} {{.Image}} {{.State.Running}} {{.Config.Image}}'
    for line in docker('container', 'inspect', '--format', fmt, *containers):
        name, image_id, active, ref = line.split()
        used.add(image_id)
        if active == 'true' and images.get(ref) == image_id:
            running[name] = ref
    backend, worker, frontend = [running.get('/pride-staging-' + role + '-1')
                                 for role in ('backend', 'worker', 'frontend')]
    if not backend or not frontend or worker != backend:
        raise ValueError('Cannot verify running staging containers')
    return images, used, [backend, frontend]


def remove(ref):
    subprocess.run(['docker', 'image', 'rm', '--no-prune', ref], check=True)


def save(path, rows):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as tmp:
        json.dump(rows, tmp, indent=2)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)


def rotate(path, record=None, apply=False, preview=None):
    with lock(path.parent):
        if preview is not None:
            if apply or record:
                raise ValueError('External history is for preview only')
            rows = preview
            validate(rows)
        elif path.exists():
            rows = json.loads(path.read_text())
            validate(rows)
        elif record:
            rows = []
        else:
            raise ValueError('Missing release history')
        if record:
            validate([record])
            rows = [record] + [r for r in rows if pair(r) != pair(record)][:KEEP-1]
        images, used, live = inventory()
        keep = {ref for row in rows for ref in pair(row)}
        if live != pair(rows[0]) or not keep.issubset(images):
            raise ValueError('History does not match local images or running services')
        if record:
            save(path, rows)
        if len(rows) < KEEP:
            print('Waiting for three successful releases; nothing removed')
            return []
        plan = sorted(ref for ref, image_id in images.items()
                      if valid_ref(ref) and ref not in keep and image_id not in used)
        print('apply' if apply else 'dry-run', 'candidates:', len(plan))
        for ref in sorted(keep):
            print('keep', ref)
        for ref in plan:
            print('candidate', ref)
        if apply:
            before = shutil.disk_usage(path.parent).free
            for ref in plan:
                remove(ref)
            print('Free space delta (bytes):', shutil.disk_usage(path.parent).free - before)
        return plan


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    parser.add_argument('--record', nargs=4, metavar=('RUN', 'COMMIT', 'BACKEND', 'FRONTEND'))
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--preview-json', type=json.loads)
    args = parser.parse_args()
    row = None
    if args.record:
        run, commit, backend, frontend = args.record
        row = dict(run=run, commit=commit, backend=backend, frontend=frontend,
                   date=datetime.now(timezone.utc).isoformat())
    rotate(args.directory / 'releases.json', row, args.apply, args.preview_json)
