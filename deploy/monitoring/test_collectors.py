import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from container_metrics import collect
from external_probe import render
from staging_dashboard import build_dashboard


class CollectorsTest(unittest.TestCase):
    def test_reads_cgroup_v2_metrics_by_service(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'service.scope'
            path.mkdir()
            (path / 'cpu.stat').write_text('usage_usec 1250000\nuser_usec 1\n')
            (path / 'memory.current').write_text('12345\n')
            (path / 'io.stat').write_text('8:0 rbytes=100 wbytes=200\n8:16 rbytes=3 wbytes=5\n')
            metrics = collect(Path(tmp), {'backend': '/service.scope', 'postgres': '/gone'}, 42)
            self.assertIn('staging_container_cpu_seconds_total{service="backend"} 1.25', metrics)
            self.assertIn('staging_container_memory_bytes{service="backend"} 12345', metrics)
            self.assertIn('staging_container_disk_bytes_total{service="backend",operation="read"} 103', metrics)
            self.assertIn('staging_container_disk_bytes_total{service="backend",operation="write"} 205', metrics)
            self.assertIn('staging_container_sampled_at_seconds 42', metrics)
            self.assertNotIn('service="postgres"', metrics)

    def test_external_probe_distinguishes_http_and_transport_failures(self):
        self.assertIn('staging_api_probe_success 1', render(0, '200 0.125', 42))
        self.assertIn('staging_api_probe_success 0', render(0, '503 0.125', 42))
        metrics = render(28, '000 10.001', 42)
        self.assertIn('staging_api_probe_status_code 0', metrics)
        self.assertIn('staging_api_probe_curl_exit_code 28', metrics)
        self.assertIn('staging_api_probe_duration_seconds 10.001', metrics)
        self.assertIn('staging_api_probe_timestamp_seconds 42', metrics)

    def test_staging_dashboard_preserves_the_api_panels_and_shows_all_groups(self):
        path = Path(__file__).resolve().parents[2] / 'backend/monitoring/grafana/dashboards/local.json'
        dashboard = build_dashboard(json.loads(path.read_text(encoding='utf-8')))
        self.assertEqual(dashboard['uid'], 'pride-staging')
        self.assertEqual([panel['id'] for panel in dashboard['panels'][:4]], [1, 2, 3, 4])
        self.assertEqual(len({panel['id'] for panel in dashboard['panels']}), len(dashboard['panels']))
        queries = ' '.join(target['expr'] for panel in dashboard['panels'] for target in panel.get('targets', []))
        for metric in ('node_cpu_seconds_total', 'node_memory_MemTotal_bytes', 'node_disk_read_bytes_total',
                       'staging_container_cpu_seconds_total', 'staging_container_memory_bytes',
                       'staging_container_disk_bytes_total', 'staging_api_probe_success',
                       'staging_api_probe_duration_seconds', 'staging_api_probe_curl_exit_code',
                       'portal_pg_pool_connections_in_use', 'portal_pg_pool_pending_acquires',
                       'portal_pg_pool_acquire_duration_seconds_bucket'):
            self.assertIn(metric, queries)


if __name__ == '__main__':
    unittest.main()
