import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, readFile, readdir, realpath, writeFile, rename } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const directory = await realpath(root);
const projectId = createHash('sha256').update(process.platform === 'win32' ? directory.toLowerCase() : directory).digest('hex');
async function loadBrowserKey() {
  const source = await readFile(new URL('../.env', import.meta.url), 'utf8').catch(() => '');
  const keyLine = source.split(/\r?\n/).find(line => /^[ \t]*BAIDU_MAP_AK[ \t]*=/.test(line));
  return process.env.BAIDU_MAP_AK?.trim() || keyLine?.slice(keyLine.indexOf('=')+1).trim() || '';
}
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.glb':'model/gltf-binary', '.zip':'application/zip', '.txt':'text/plain; charset=utf-8' };

const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://127.0.0.1');
    if (url.pathname === '/local-instance') {
      res.writeHead(204,{'X-Lujiazui-Project':projectId,'Cache-Control':'no-store'});
      return res.end();
    }
    if (url.pathname === '/local-settings') {
      const photos = (await readdir(join(root,'data/user-photos')).catch(()=>[])).filter(n=>/\.(jpe?g|webp|png)$/i.test(n));
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      return res.end(JSON.stringify({panoKey:await loadBrowserKey(),photos}));
    }
    const name = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!name.startsWith(resolve(root) + sep) || !(await stat(name)).isFile()) throw Error();
    res.writeHead(200,{'Content-Type':(mime[extname(name)] || 'application/octet-stream'),'Cache-Control':'no-cache'});
    createReadStream(name).on('error',()=>res.destroy()).pipe(res);
  } catch { res.writeHead(404); res.end(); }
});
const basePort = Number(process.env.LUJIAZUI_PORT || 4173);
if (!Number.isInteger(basePort) || basePort < 1 || basePort > 65535) {
  throw Error('端口应为 1 至 65535 之间的整数。');
}
const addressFile = join(tmpdir(),'lujiazui-drive-'+projectId+'-'+basePort+'.port');
const previous = Number(await readFile(addressFile,'utf8').catch(()=>0));
let port = basePort;

function sameGame(candidate) {
  // 只向回环地址查询项目身份。地址记录仅提供候选端口，启动器始终核对当前服务。
  return new Promise(resolveMatch=>{
    const req = http.request({
      hostname:'127.0.0.1', port:candidate, path:'/local-instance', method:'HEAD',
      agent:false, signal:AbortSignal.timeout(1200)
    },response=>{
      const matches = response.statusCode === 204 && response.headers['x-lujiazui-project'] === projectId;
      response.destroy();
      resolveMatch(matches);
    });
    req.on('error',()=>resolveMatch(false));
    req.end();
  });
}
async function showGame(activePort, existing) {
  // 先替换记录再打开浏览器。记录丢失时，逐端口找到的已有实例也可以恢复它。
  const temporary = addressFile+'.'+process.pid+'.tmp';
  try {
    await writeFile(temporary,String(activePort));
    await rename(temporary,addressFile);
  } catch { /* 临时目录不可写时，仍支持按端口逐个查找。 */ }
  const address = 'http://127.0.0.1:' + activePort + '/';
  console.log((existing ? '陆家嘴认路已在运行  ' : '陆家嘴认路已启动  ') + address);
  if (!existing) console.log('游玩时请保留这个窗口，退出时可关闭。');
  if (process.argv.includes('--open') && process.platform === 'win32' && process.env.LUJIAZUI_NO_OPEN !== '1') {
    spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{detached:true,stdio:'ignore',windowsHide:true}).unref();
  }
}
server.on('error',async err=>{
  if (err.code === 'EADDRINUSE') {
    if (await sameGame(port)) {await showGame(port,true);return;}
    if (port < 65535) {server.listen(++port,'127.0.0.1');return;}
  }
  console.error(err.message);
  process.exitCode=1;
});
server.on('listening',()=>showGame(port,false));
if (Number.isInteger(previous) && previous>=basePort && previous<=65535 && await sameGame(previous)) {
  await showGame(previous,true);
} else {
  server.listen(port,'127.0.0.1');
}
