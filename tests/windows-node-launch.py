"""从 Windows 的 start.bat 验证 Node 启动器复用正确的游戏进程。"""
import os
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root = Path(__file__).resolve().parents[1]
system = Path(os.environ['SystemRoot']) / 'System32'
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class OtherApp(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.send_response(204)
        self.send_header('X-Lujiazui-Project', 'another-project')
        self.end_headers()

    def log_message(self, *args):
        pass


def run():
    assert shutil.which('node'), '需要安装 Node.js 才能验证主启动路径'
    for port in range(14700, 14799, 2):
        try:
            with socket.socket() as free:
                free.bind(('127.0.0.1', port + 1))
            other = ThreadingHTTPServer(('127.0.0.1', port), OtherApp)
            break
        except OSError:
            continue
    else:
        raise RuntimeError('测试端口均被占用')
    threading.Thread(target=other.serve_forever, daemon=True).start()
    processes = []
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, TEMP=tmp, TMP=tmp, LUJIAZUI_PORT=str(port), LUJIAZUI_NO_OPEN='1')
        def launch():
            child = subprocess.Popen([str(system / 'cmd.exe'), '/d', '/c', 'start.bat'], cwd=root,
                                     env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     creationflags=subprocess.CREATE_NO_WINDOW)
            processes.append(child)
            return child

        try:
            first = launch()
            url = f'http://127.0.0.1:{port+1}/'
            deadline = time.monotonic() + 12
            while True:
                try:
                    with opener.open(url + 'local-instance', timeout=1) as r:
                        assert r.status == 204 and len(r.headers['X-Lujiazui-Project']) == 64
                    break
                except (ConnectionError, TimeoutError, urllib.error.URLError):
                    if first.poll() is not None or time.monotonic() >= deadline:
                        raise
                    time.sleep(.08)
            with opener.open(url) as r:
                assert r.read() == (root / 'public/index.html').read_bytes()
            assert first.poll() is None
            # 模拟地址记录缺失，双击后应跳过其他程序，并认出下一个端口上的游戏。
            records = list(Path(tmp).glob('lujiazui-drive-*.port'))
            assert len(records) == 1
            records[0].unlink()
            again = launch()
            output = again.communicate(timeout=10)[0]
            assert again.returncode == 0 and url.encode() in output, output
            # 地址记录已自动修复。原先占用首选端口的程序退出后，仍能找到游戏。
            assert records[0].read_text(encoding='ascii') == str(port+1)
            other.shutdown()
            other.server_close()
            third = launch()
            output = third.communicate(timeout=10)[0]
            assert third.returncode == 0 and url.encode() in output, output
            assert first.poll() is None
            with opener.open(url+'data/world.json') as r:
                assert r.read() == (root/'public/data/world.json').read_bytes()
            print('start.bat 主路径、项目身份核对、端口冲突回退、端口记录丢失后的复用及原端口释放后的复用通过。')
        finally:
            other.shutdown()
            other.server_close()
            for child in reversed(processes):
                if child.poll() is None:
                    subprocess.run([str(system/'taskkill.exe'), '/PID', str(child.pid), '/T', '/F'],
                                   capture_output=True)
                    child.wait(timeout=5)


if __name__ == '__main__':
    run()
