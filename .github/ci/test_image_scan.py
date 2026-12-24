"""Exercise the scan gate with local reports, without contacting registries."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest


SCAN = Path(__file__).with_name('scan-images.sh').resolve()
STUBS = '''
skopeo() { if [[ $1 == inspect ]]; then echo sha256:abc; fi; }
curl() { cat updates.json; }
sleep() { return 1; }
timeout() { return 0; }
docker() {
    case "$*" in
        *clairctl*) cat report.json ;;
        *trivy*) return "$TRIVY_EXIT" ;;
        inspect*) echo false ;;
    esac
}
source "$1" frontend unused .
'''


class ImageScanTest(unittest.TestCase):
    def setUp(self):
        self.updates = {f'alpine-{repo}-v3.25-updater': [{}] for repo in ('main', 'community')}
        self.trivy = {'Metadata': {'OS': {'Family': 'alpine', 'Name': '3.25.1'}},
                      'Results': [{'Type': 'alpine'}, {'Type': 'node-pkg'}]}
        self.clair = {'manifest_hash': 'sha256:abc', 'vulnerabilities': {},
                      'distributions': {'1': {'did': 'alpine', 'version': '3.25'}},
                      'packages': {'2': {'name': 'musl'}}}

    def scan(self, trivy_exit=0):
        with tempfile.TemporaryDirectory() as work:
            for name, report in [('updates', self.updates), ('report', self.clair), ('frontend-trivy', self.trivy)]:
                Path(work, name + '.json').write_text(json.dumps(report), encoding='utf8')
            result = subprocess.run(['bash', '-c', f'TRIVY_EXIT={trivy_exit}\n' + STUBS, 'scan', str(SCAN)],
                                    cwd=work, capture_output=True, timeout=5)
            return result.returncode

    def test_scanned_alpine_image_passes(self):
        self.assertEqual(self.scan(), 0)

    def test_incomplete_or_wrong_feed_blocks_release(self):
        del self.updates['alpine-main-v3.25-updater']
        self.updates['alpine-main-v3.24-updater'] = [{}]
        self.updates['debian'] = [{}]
        self.assertNotEqual(self.scan(), 0)

    def test_wrong_digest_blocks_release(self):
        self.clair['manifest_hash'] = 'sha256:other'
        self.assertNotEqual(self.scan(), 0)

    def test_empty_inventory_blocks_release(self):
        self.clair['packages'] = {}
        self.assertNotEqual(self.scan(), 0)

    def test_node_scan_is_required(self):
        self.trivy['Results'].pop()
        self.assertNotEqual(self.scan(), 0)

    def test_blocking_findings_from_either_scanner_fail(self):
        self.assertNotEqual(self.scan(trivy_exit=1), 0)
        for severity in ('High', 'Critical'):
            self.clair['vulnerabilities'] = {'1': {'normalized_severity': severity}}
            self.assertNotEqual(self.scan(), 0)


if __name__ == '__main__':
    unittest.main()
