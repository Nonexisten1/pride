import os
import re
import subprocess
import sys
import time


def render(exit_code, output, timestamp):
    match = re.fullmatch(r'(\d{3}) (\d+(?:\.\d+)?)', output.strip())
    status = int(match[1]) if match else 0
    duration = match[2] if match else 'NaN'
    return ''.join(f'# TYPE {metric} gauge\n{metric} {value}\n' for metric, value in {
        'staging_api_probe_success': int(exit_code == 0 and status == 200),
        'staging_api_probe_status_code': status,
        'staging_api_probe_curl_exit_code': exit_code,
        'staging_api_probe_duration_seconds': duration,
        'staging_api_probe_timestamp_seconds': timestamp,
    }.items())


if __name__ == '__main__':
    result = subprocess.run([
        'curl', '--silent', '--show-error', '--proto', '=https', '--connect-timeout', '5', '--max-time', '10',
        '--output', os.devnull, '--write-out', '%{http_code} %{time_total}', '--', sys.argv[1],
    ], stdout=subprocess.PIPE, text=True, check=False)
    print(render(result.returncode, result.stdout, int(time.time())), end='')
