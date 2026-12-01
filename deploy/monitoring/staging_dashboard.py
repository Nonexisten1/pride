import json
from pathlib import Path
import sys


def build_dashboard(dashboard):
    dashboard.update(uid='pride-staging', title='Pride · staging')
    panels = [panel for panel in dashboard['panels'] if panel['id'] <= 4]
    panels[0]['targets'][0]['expr'] = 'up{job=~"medusa|node-exporter"}'
    dashboard['panels'] = panels
    datasource = panels[0]['datasource']
    recent_container = ' and on() (time() - staging_container_sampled_at_seconds < 30)'
    recent_probe = ' and on() (time() - staging_api_probe_timestamp_seconds < 1800)'
    disk = '{device=~"(sd|vd|xvd)[a-z]+|nvme[0-9]+n[0-9]+"}'

    def add(title, unit, queries, description=''):
        offset = len(panels) - 4
        panels.append({
            'id': len(panels) + 1,
            'title': title,
            'type': 'timeseries',
            'datasource': datasource,
            'description': description,
            'gridPos': {'x': (offset % 2) * 12, 'y': 16 + (offset // 2) * 8, 'w': 12, 'h': 8},
            'fieldConfig': {'defaults': {'unit': unit, 'min': 0}, 'overrides': []},
            'targets': [
                {'refId': chr(65 + index), 'expr': expression, 'legendFormat': legend}
                for index, (expression, legend) in enumerate(queries)
            ],
        })

    add('CPU VPS и контейнеров, ядра', 'short', [
        ('sum(rate(node_cpu_seconds_total{mode!~"idle|iowait|steal"}[$__rate_interval]))', 'VPS'),
        ('rate(staging_container_cpu_seconds_total[$__rate_interval])' + recent_container, '{{service}}'),
    ])
    add('Память VPS и контейнеров', 'bytes', [
        ('node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes', 'VPS'),
        ('staging_container_memory_bytes' + recent_container, '{{service}}'),
    ], 'Память контейнеров включает файловый кэш.')
    add('Дисковый I/O VPS и контейнеров', 'Bps', [
        (f'sum(rate(node_disk_read_bytes_total{disk}[$__rate_interval]))', 'VPS read'),
        (f'sum(rate(node_disk_written_bytes_total{disk}[$__rate_interval]))', 'VPS write'),
        ('rate(staging_container_disk_bytes_total[$__rate_interval])' + recent_container, '{{service}} {{operation}}'),
    ])
    add('Доступность API снаружи', 'short', [
        ('staging_api_probe_success' + recent_probe, 'Внешний HTTPS'),
    ], '1 — HTTP 200. 0 — ошибка. Проверка с GitHub-hosted runner каждые 15 минут. Результат старше 30 минут скрывается.')
    add('Время ответа API снаружи', 's', [
        ('staging_api_probe_duration_seconds' + recent_probe, 'Внешний HTTPS'),
    ], 'Полное время HTTPS-запроса, включая DNS, TCP и TLS. Для таймаута показано время до завершения пробы.')
    add('Коды внешней проверки API', 'short', [
        ('staging_api_probe_status_code' + recent_probe, 'HTTP'),
        ('staging_api_probe_curl_exit_code' + recent_probe, 'Код curl'),
    ], 'HTTP 0 означает отсутствие HTTP-ответа. Ненулевой код curl показывает транспортную ошибку, например DNS или таймаут.')
    add('Пул PostgreSQL в Medusa', 'short', [
        ('portal_pg_pool_connections_in_use', 'Занятые соединения'),
        ('portal_pg_pool_pending_acquires', 'Запросы в очереди'),
    ])
    add('Время получения соединения PostgreSQL, p95', 's', [
        ('histogram_quantile(0.95, sum by (le, outcome) (rate(portal_pg_pool_acquire_duration_seconds_bucket[$__rate_interval])))', '{{outcome}}'),
    ], 'Включает время в очереди и создание нового соединения. Серия появляется после обращений к пулу.')
    return dashboard


if __name__ == '__main__':
    source = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    Path(sys.argv[2]).write_text(json.dumps(build_dashboard(source), ensure_ascii=False) + '\n', encoding='utf-8')
