"""在 Windows 上模拟只有系统工具的电脑，实际通过游戏启动入口验收。"""
import json
import os
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[1]
system = Path(os.environ['SystemRoot']) / 'System32'
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def run():
    with socket.socket() as occupied:
        for port in range(14600, 14699, 2):
            try:
                with socket.socket() as second:
                    second.bind(('127.0.0.1', port + 1))
                occupied.bind(('127.0.0.1', port))
                break
            except OSError:
                continue
        else:
            raise RuntimeError('测试端口均被占用')
        occupied.listen(1)
        env = dict(os.environ, PATH=str(system), LUJIAZUI_PORT=str(port),
                   LUJIAZUI_NO_OPEN='1', BAIDU_MAP_AK='test-placeholder')
        cmd = subprocess.Popen([str(system / 'cmd.exe'), '/d', '/c', 'start.bat'], cwd=root,
                               env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            url = f'http://127.0.0.1:{port+1}/'
            deadline = time.monotonic() + 15
            while True:
                try:
                    with opener.open(url, timeout=2) as response:
                        assert response.read() == (root / 'public/index.html').read_bytes()
                    break
                except (ConnectionError, TimeoutError, urllib.error.URLError):
                    if cmd.poll() is not None or time.monotonic() >= deadline:
                        raise
                    time.sleep(.1)
            for name in ['index.html', 'src/ui/coordinates.js', 'data/world.json', 'vendor/three.module.js',
                         'data/city-models/artist-landmarks.glb', 'data/city-models/flightgear-source.zip',
                         'data/river-photos/bund-north.webp', 'vendor/pannellum/pannellum.js']:
                with opener.open(url + name, timeout=5) as response:
                    data = response.read()
                    assert data == (root / 'public' / name).read_bytes()
                    print(name, response.status, response.headers['Content-Type'], len(data))
            with opener.open(url + 'local-settings') as response:
                settings = json.load(response)
                assert settings['panoKey'] == 'test-placeholder' and isinstance(settings['photos'], list)
                print('local-settings', response.status)
            with opener.open(urllib.request.Request(url + 'data/world.json', method='HEAD')) as response:
                assert response.read() == b''
                assert int(response.headers['Content-Length']) == (root / 'public/data/world.json').stat().st_size
            try:
                opener.open(url + 'missing-file.json')
                raise AssertionError('缺失文件应返回 404')
            except urllib.error.HTTPError as error:
                assert error.code == 404
            print('启动入口、端口冲突回退、页面、脚本、地图、配置、HEAD 和 404 检查通过')
        finally:
            subprocess.run([str(system / 'taskkill.exe'), '/PID', str(cmd.pid), '/T', '/F'], capture_output=True)
            cmd.wait(timeout=5)
            if cmd.stdout:
                print(cmd.stdout.read().decode('gbk', 'replace')[:500])


if __name__ == '__main__':
    run()
