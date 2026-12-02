"""没有 Node 时，用 Python 启动同一份游戏。"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        if self.path != '/local-settings':
            return super().do_GET()
        config = {}
        if (ROOT / '.env').is_file():
            for line in (ROOT / '.env').read_text(encoding='utf-8-sig').splitlines():
                if '=' in line:
                    key, value = line.split('=', 1)
                    config[key.strip()] = value.strip()
        photos = [p.name for p in (PUBLIC / 'data/user-photos').iterdir() if p.suffix.lower() in {'.png','.webp','.jpg','.jpeg'}]
        body = json.dumps({'panoKey': os.getenv('BAIDU_MAP_AK', config.get('BAIDU_MAP_AK','')), 'photos': photos}).encode()
        self.send_response(200)
        self.send_header('Content-type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__ == '__main__':
    port = 4173
    while True:
        try:
            server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
            break
        except OSError as err:
            if getattr(err, 'winerror', None) != 10048 and err.errno != 98:
                raise
            port += 1
    url = f'http://127.0.0.1:{port}/'
    print('陆家嘴认路已启动', url, flush=True)
    webbrowser.open(url)
    server.serve_forever()
