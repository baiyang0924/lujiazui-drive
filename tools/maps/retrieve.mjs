import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const cache = new Map();
async function systemProxy(origin) {
  if (process.platform !== 'win32') return null;
  if (!cache.has(origin)) {
    const script = '$u=[uri]$env:LUJIAZUI_SOURCE_HOST; $p=[Net.WebRequest]::GetSystemWebProxy().GetProxy($u); if ($p -ne $u) { $p.AbsoluteUri }';
    const {stdout} = await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:8000,env:{...process.env,LUJIAZUI_SOURCE_HOST:origin}});
    cache.set(origin,stdout.trim() || null);
  }
  return cache.get(origin);
}
export async function retrieve(url) {
  const target = new URL(url);
  const proxy = await systemProxy(target.origin);
  if (proxy) {
    // 将完整请求地址经标准输入交给系统下载工具，密钥不会出现在进程命令行或错误日志中。
    return new Promise((resolve,reject)=>{
      const child = execFile('curl.exe',['--silent','--show-error','--fail','--location','--max-time','45','--proxy',proxy,'--config','-'],
        {windowsHide:true,maxBuffer:30*1024*1024,encoding:'utf8'},(error,stdout)=>{
          if (error) reject(Error('地图服务下载失败，请检查网络连接。'));
          else resolve(stdout);
        });
      child.stdin.on('error',()=>{});
      child.stdin.end('url = "'+target.href.replace(/["\\]/g,c=>'\\'+c)+'"\n');
    });
  }
  const response = await fetch(target,{signal:AbortSignal.timeout(45000),headers:{'User-Agent':'LujiazuiWalk/0.1'}});
  if (!response.ok) throw Error('地图服务响应异常，状态码 '+response.status);
  return response.text();
}
