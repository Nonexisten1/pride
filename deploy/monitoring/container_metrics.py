import json
from pathlib import Path
import sys
import time


def collect(root, groups, timestamp):
    cpu_samples, memory_samples, disk_samples = [], [], []
    for service in ('backend', 'postgres'):
        if service not in groups:
            continue
        path = root / groups[service].lstrip('/')
        try:
            cpu = dict(line.split() for line in (path / 'cpu.stat').read_text().splitlines())
            memory = int((path / 'memory.current').read_text())
            io = (path / 'io.stat').read_text()
        except FileNotFoundError:
            continue
        totals = {'rbytes': 0, 'wbytes': 0}
        for device in io.splitlines():
            counters = dict(field.split('=', 1) for field in device.split()[1:])
            for key in totals:
                totals[key] += int(counters.get(key, 0))
        cpu_samples.append(f'{{service="{service}"}} {int(cpu["usage_usec"]) / 1e6:.6f}')
        memory_samples.append(f'{{service="{service}"}} {memory}')
        for operation, key in (('read', 'rbytes'), ('write', 'wbytes')):
            disk_samples.append(f'{{service="{service}",operation="{operation}"}} {totals[key]}')
    lines = []
    for metric, kind, samples in (
        ('staging_container_sampled_at_seconds', 'gauge', [f' {timestamp}']),
        ('staging_container_cpu_seconds_total', 'counter', cpu_samples),
        ('staging_container_memory_bytes', 'gauge', memory_samples),
        ('staging_container_disk_bytes_total', 'counter', disk_samples),
    ):
        if samples:
            lines.append(f'# TYPE {metric} {kind}')
            lines.extend(metric + sample for sample in samples)
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    if len(sys.argv) > 1:
        if len(sys.argv) != 3:
            raise SystemExit('Expected the backend and postgres container PIDs')
        groups = {}
        for service, pid in zip(('backend', 'postgres'), sys.argv[1:]):
            if not pid.isdecimal() or int(pid) == 0:
                raise SystemExit(f'Container {service} is not running')
            groups[service] = next(line[3:] for line in Path(f'/proc/{pid}/cgroup').read_text().splitlines()
                                   if line.startswith('0::/'))
        print(json.dumps(groups))
        sys.exit()

    stage = Path('/textfile/.containers.tmp')
    while True:
        groups = json.loads(Path('/config/containers.json').read_text())
        stage.write_text(collect(Path('/host/cgroup'), groups, int(time.time())))
        stage.chmod(0o644)
        stage.replace('/textfile/containers.prom')
        time.sleep(5)
