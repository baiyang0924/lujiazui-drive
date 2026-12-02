import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, readFile, readdir } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const env = await readFile(new URL('../.env', import.meta.url), 'utf8').catch(() => '');
const panoKey = process.env.BAIDU_MAP_AK || /^BAIDU_MAP_AK\s*=\s*(\S+)/m.exec(env)?.[1] || '';
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml' };

const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://127.0.0.1');
    if (url.pathname === '/local-settings') {
      const photos = (await readdir(join(root,'data/user-photos')).catch(()=>[])).filter(n=>/\.(jpe?g|webp|png)$/i.test(n));
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      return res.end(JSON.stringify({panoKey,photos}));
    }
    const name = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!name.startsWith(resolve(root) + sep) || !(await stat(name)).isFile()) throw Error();
    res.writeHead(200,{'Content-Type':(mime[extname(name)] || 'application/octet-stream'),'Cache-Control':'no-cache'});
    createReadStream(name).on('error',()=>res.destroy()).pipe(res);
  } catch { res.writeHead(404); res.end(); }
});
let port = Number(process.env.LUJIAZUI_PORT || 4173);
server.on('error',err=>{
  if (err.code === 'EADDRINUSE' && port < 65535) server.listen(++port,'127.0.0.1');
  else { console.error(err.message); process.exit(1); }
});
server.on('listening',()=>{
  const address = 'http://127.0.0.1:' + port + '/';
  console.log('陆家嘴认路已启动  ' + address + '\n游玩时请保留这个窗口，退出时可关闭。');
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{detached:true,stdio:'ignore'}).unref();
});
server.listen(port,'127.0.0.1');
