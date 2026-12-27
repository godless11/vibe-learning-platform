#!/usr/bin/env node
// 远程访问守护进程：确保本机服务开着，启动 cloudflared 快速隧道并自动重连，把公网地址和密码写到桌面文本文件
// 用法：node scripts/remote-tunnel.mjs          （前台常驻，看日志）
//       node scripts/remote-tunnel.mjs --bg      （后台守护模式运行）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.VIBE_LEARNING_HOME || path.join(HERE, 'data');
const PORT = Number(process.env.VIBE_LEARNING_PORT || 4178);
const CFG_FILE = path.join(DATA, 'remote-access.json');
const TUNNEL_LOG = path.join(DATA, 'tunnel-cloudflared.log');
const SUP_LOG = path.join(DATA, 'tunnel-supervisor.log');
const PID_FILE = path.join(DATA, 'tunnel.pid');
const OUT_FILE = path.join(os.homedir(), 'Desktop', 'Vibe-Learning-云端地址.txt');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try { fs.appendFileSync(SUP_LOG, line); } catch { /* ignore */ }
  if (!process.argv.includes('--bg')) process.stdout.write(line);
}

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

function ensurePassword() {
  const cur = readJson(CFG_FILE);
  if (cur?.password && typeof cur.password === 'string') return cur.password;
  const password = crypto.randomBytes(9).toString('base64url');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(CFG_FILE, JSON.stringify({ password }, null, 2));
  return password;
}

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_EXE,
    path.join(HERE, 'runtime', 'cloudflared', 'cloudflared.exe'),
    
  ].filter(Boolean);
  for (const p of candidates) { try { if (fs.existsSync(p)) return p; } catch { /* ignore */ } }
  return null;
}

function localLanIp() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const n of (list || [])) {
      if (n && n.family === 'IPv4' && !n.internal) return n.address;
    }
  }
  return '127.0.0.1';
}

function writeInfo(url, password, note) {
  const lines = [
    'Vibe Learning 访问方式与密码（国内直连优先）',
    '================================',
    '',
    '【最快 · 本机直连】在这台电脑上学习请用这个（毫秒级打开，不走外网）：',
    '  http://127.0.0.1:4178/',
    '',
    '【很快 · 家里局域网直连】手机或其他电脑连着同一个家里的 Wi-Fi 时用这个（纯内网秒开，不用代理）：',
    `  http://${localLanIp()}:${PORT}/`,
    '',
    `统一访问密码：${password}`,
    '',
    `更新时间：${new Date().toLocaleString('zh-CN')}`,
  ];
  if (url) {
    lines.push(
      '',
      '【海外公网备用】只有在外地、非同一 Wi-Fi 时才用这个（走 Cloudflare 海外节点，国内不挂代理会比较慢）：',
      '  ' + url,
      '  备用地址若断线重连可能会换域名，这里会自动更新。'
    );
  }
  lines.push(
    '',
    '其他说明：',
    '1. 本机直连和局域网直连都不依赖上面的海外隧道，隧道断了也能正常用。',
    '2. 局域网直连需要这台电脑开着服务；若第一次打不开，看 Windows 弹出的防火墙提示，勾选「专用网络」并允许访问。',
    '3. 想改访问密码：改 ' + CFG_FILE + ' 里的 password 即可。',
    note ? note : ''
  );
  fs.writeFileSync(OUT_FILE, lines.join(String.fromCharCode(13, 10)), 'utf8');
}

async function checkPublic(url) {
  try {
    const r = await fetch(url + '/', { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(8000) });
    const body = await r.text();
    return r.status === 200 && body.includes('Vibe Learning') && body.includes('访问密码');
  } catch { return false; }
}

async function main() {
  if (process.argv.includes('--bg')) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
      detached: true, windowsHide: true, stdio: 'ignore',
      env: { ...process.env, VIBE_LEARNING_HOME: DATA, VIBE_LEARNING_PORT: String(PORT) },
    });
    child.unref();
    fs.writeFileSync(PID_FILE, String(child.pid));
    return;
  }

  const password = ensurePassword();
  // 先确保本地服务在跑
  try { execFileSync(process.execPath, [path.join(HERE, 'serve.mjs')], { stdio: 'ignore' }); } catch { log('启动本地服务返回非零'); }

  const cf = findCloudflared();
  if (!cf) { log('找不到 cloudflared.exe'); process.exit(1); }

  let attempt = 0;
  let backoffMs = 15000;
  while (true) {
    attempt++;
    log(`启动隧道（第 ${attempt} 轮）...`);
    if (fs.existsSync(TUNNEL_LOG)) fs.rmSync(TUNNEL_LOG, { force: true });
    const outFd = fs.openSync(TUNNEL_LOG, 'a');
    const cfProc = spawn(cf, ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--protocol', 'quic', '--no-autoupdate'], {
      stdio: ['ignore', outFd, outFd], windowsHide: true,
      env: (() => { const e = { ...process.env, TEMP: path.join(DATA, 'tmp'), TMP: path.join(DATA, 'tmp') }; for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete e[k]; e.NO_PROXY = '*'; e.no_proxy = '*'; return e; })(),
    });
    fs.closeSync(outFd);

    let url = '';
    let connected = false;
    const started = Date.now();
    while (Date.now() - started < 35000) {
      if (cfProc.exitCode !== null) break;
      const logTxt = fs.existsSync(TUNNEL_LOG) ? fs.readFileSync(TUNNEL_LOG, 'utf8') : '';
      if (!url) url = (logTxt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/) || [])[0] || '';
      if (url && logTxt.includes('Registered tunnel connection')) { connected = true; break; }
      await sleep(500);
    }

    if (!connected) {
      backoffMs = Math.min(300000, Math.round(backoffMs * 1.8));
      log(`隧道注册未成功（可能触发 429 限流或线路波动），等待 ${Math.round(backoffMs / 1000)} 秒后重试...`);
      try { spawn('taskkill', ['/PID', String(cfProc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
      await sleep(backoffMs);
      continue;
    }

    // 等公网域名生效并验证密码页可访问
    let publicOk = false;
    for (let i = 0; i < 15; i++) {
      await sleep(2000);
      if (await checkPublic(url)) { publicOk = true; break; }
    }
    backoffMs = 15000; // 连接成功后恢复初始重试间隔
    log(`公网地址：${url}（外网验证${publicOk ? '通过' : '暂未通过，继续监控'}）`);
    writeInfo(url, password, publicOk ? '当前状态：公网密码页已验证可访问。' : '');

    // 常驻监控子进程：掉了就重连并更新桌面地址文件
    while (cfProc.exitCode === null) await sleep(5000);
    const exitCode = cfProc.exitCode;
    log(`隧道进程退出（${exitCode}），${Math.round(backoffMs / 1000)} 秒后重新连接...`);
    writeInfo(url, password, '当前状态：隧道刚刚断开，正在自动重连；重连成功后这里会更新成最新地址。');
    await sleep(backoffMs);
  }
}

main().catch((e) => { log('守护进程异常：' + (e?.stack || e)); process.exit(1); });
