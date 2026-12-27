// 确保本机有 cpolar.exe：优先复用已安装的，缺失时自动从官网下载并免管理员提取到 runtime/cpolar/
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEST_DIR = process.env.CPOLAR_DIR || path.join(HERE, 'runtime', 'cpolar');
const DEST_EXE = path.join(DEST_DIR, process.platform === 'win32' ? 'cpolar.exe' : 'cpolar');

if (fs.existsSync(DEST_EXE)) {
  console.log('cpolar 已就绪：' + DEST_EXE);
  process.exit(0);
}

// 如果系统 PATH 或常见位置已有 cpolar，直接指向它（写回软链接或提示）
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const CURL = fs.existsSync(path.join(SYS32, 'curl.exe')) ? path.join(SYS32, 'curl.exe') : 'curl';
const TAR = fs.existsSync(path.join(SYS32, 'tar.exe')) ? path.join(SYS32, 'tar.exe') : 'tar';

if (process.platform !== 'win32') {
  console.log('非 Windows 系统请先用 brew 或官方脚本安装 cpolar，或把 cpolar 二进制放到：' + DEST_EXE);
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cpolar-dl-'));
try {
  const zipUrl = 'https://www.cpolar.com/static/downloads/releases/3.3.12/cpolar-stable-windows-amd64-setup.zip';
  const zipPath = path.join(tmp, 'cpolar.zip');
  console.log('正在从 cpolar 官网下载客户端（约 7MB）…');
  execFileSync(CURL, ['-L', '--fail', '--connect-timeout', '20', '-o', zipPath, zipUrl], { stdio: 'inherit' });
  execFileSync(TAR, ['-xf', zipPath, '-C', tmp]);
  const msi = fs.readdirSync(tmp).map((n) => path.join(tmp, n)).find((p) => p.endsWith('.msi'));
  if (!msi) throw new Error('压缩包里没找到 MSI 安装包');

  const extractDir = path.join(tmp, 'extract');
  fs.mkdirSync(extractDir, { recursive: true });
  const r = spawnSync('msiexec.exe', ['/a', msi, '/qn', `TARGETDIR=${extractDir}`], { windowsHide: true, timeout: 60000 });
  if (r.status !== 0) throw new Error('msiexec 提取失败，退出码 ' + r.status);

  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { const hit = walk(p); if (hit) return hit; }
      else if (e.name.toLowerCase() === 'cpolar.exe') return p;
    }
    return null;
  };
  const found = walk(extractDir);
  if (!found) throw new Error('提取后没有找到 cpolar.exe');
  fs.mkdirSync(DEST_DIR, { recursive: true });
  fs.copyFileSync(found, DEST_EXE);
  console.log('cpolar 已下载并提取到：' + DEST_EXE);
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch { /* ignore */ }
}
