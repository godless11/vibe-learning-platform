#!/usr/bin/env node
// cpolar 国内节点隧道守护：连中国节点（region=cn）、关闭 HTTP 抓包加速、去掉代理环境变量直连国内节点
// 自动把最新公网 HTTPS 地址和密码写到桌面「Vibe-Learning-国内公网地址.txt」
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.VIBE_LEARNING_HOME || path.join(HERE, 'data');
const PORT = Number(process.env.VIBE_LEARNING_PORT || 4178);
const CPOLAR_DIR = process.env.CPOLAR_DIR || path.join(HERE, 'runtime', 'cpolar');
const EXE = path.join(CPOLAR_DIR, 'cpolar.exe');
const CFG_YML = path.join(CPOLAR_DIR, 'cpolar.yml');
const LOG_FILE = path.join(DATA, 'cpolar-tunnel.log');
const SUP_LOG = path.join(DATA, 'cpolar-supervisor.log');
const OUT_FILE = path.join(os.homedir(), 'Desktop', 'Vibe-Learning-国内公网地址.txt');
const PID_FILE = path.join(DATA, 'cpolar-supervisor.pid');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try { fs.appendFileSync(SUP_LOG, line); } catch { /* ignore */ }
  if (!process.argv.includes('--bg')) process.stdout.write(line);
}

function getPassword() {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, 'remote-access.json'), 'utf8')).password || ''; } catch { return ''; }
}

function hasToken() {
  try {
    const s = fs.readFileSync(CFG_YML, 'utf8');
    const m = s.match(/authtoken:\s*['"]?([A-Za-z0-9_-]{8,})['"]?/);
    return m ? m[1] : null;
  } catch { return null; }
}

function writeInfo(url, note, openNow = false) {
  const pw = getPassword();
  const lines = [
    'Vibe Learning 国内公网访问（跨电脑 / 跨 Wi-Fi 专用）',
    '================================================',
    '',
  ];
  if (url) {
    lines.push(
      '在任何电脑或手机上（任意 Wi-Fi、公司网络、手机流量，都不用开代理）打开：',
      '',
      '  ' + url,
      '',
      `访问密码：${pw}`,
      ''
    );
  } else {
    lines.push('公网地址暂未生成。状态说明：', note || '正在连接国内节点，请稍候…', '');
  }
  lines.push(
    `更新时间：${new Date().toLocaleString('zh-CN')}`,
    '',
    '使用条件与说明：',
    '1. 家里这台电脑必须保持开机、联网、不睡眠（屏幕熄灭没关系），且 Vibe Learning 服务在运行。',
    '2. 用的是 cpolar 中国节点（region=cn），国内网络直连访问，不需要开影猫等代理。',
    '3. 免费版 cpolar 隧道域名可能会定期变化或断线重连换域名；若域名变了，守护进程会自动把最新网址更新到这个文件里。',
    note && url ? '当前提示：' + note : ''
  );
  fs.writeFileSync(OUT_FILE, lines.join(String.fromCharCode(13, 10)), 'utf8');
  if (openNow) { try { execFileSync('notepad.exe', [OUT_FILE]); } catch { /* ignore */ } }
}

async function checkUrlReachable(url) {
  try {
    const r = await fetch(url + '/', { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(10000) });
    const body = await r.text();
    return r.status === 200 && body.includes('Vibe Learning');
  } catch { return false; }
}

function cleanEnv() {
  const e = { ...process.env, TEMP: path.join(DATA, 'tmp'), TMP: path.join(DATA, 'tmp'), NO_PROXY: '*', no_proxy: '*' };
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete e[k];
  fs.mkdirSync(e.TEMP, { recursive: true });
  return e;
}

async function main() {
  if (process.argv.includes('--bg')) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], { detached: true, windowsHide: true, stdio: 'ignore', env: cleanEnv() });
    child.unref();
    fs.writeFileSync(PID_FILE, String(child.pid));
    return;
  }

  const token = hasToken();
  if (!token) {
    writeInfo(null, '还没有配置 authtoken。请双击桌面「开启国内公网穿透」脚本粘贴 token。');
    log('未找到 authtoken，退出。请先运行开启国内公网穿透.cmd 粘贴 token。');
    process.exit(1);
  }
  if (!fs.existsSync(EXE)) { log('找不到 cpolar.exe：' + EXE); process.exit(1); }

  // 确保本地 Vibe Learning 服务在运行
  try { execFileSync(process.execPath, [path.join(HERE, 'serve.mjs')], { stdio: 'ignore', env: cleanEnv() }); } catch { /* 下面看 */ }

  let backoff = 10000;
  let openedOnce = false;
  let lastUrl = '';

  while (true) {
    log('启动 cpolar（中国节点 region=cn）...');
    if (fs.existsSync(LOG_FILE)) fs.rmSync(LOG_FILE, { force: true });
    const fd = fs.openSync(LOG_FILE, 'a');
    const child = spawn(EXE, [
      'http', '-config', CFG_YML, '-region', 'cn', '-inspect-addr', 'false',
      '-redirect-https', 'true', '-log', 'stdout', '-log-level', 'INFO', '127.0.0.1:' + PORT,
    ], { stdio: ['ignore', fd, fd], windowsHide: true, env: cleanEnv() });
    fs.closeSync(fd);

    const t0 = Date.now();
    let url = '';
    let ok = false;
    while (Date.now() - t0 < 45000) {
      if (child.exitCode !== null) break;
      const txt = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : '';
      // 优先 https 公网地址，排除官网自身域名
      const urls = txt.match(/https:\/\/[A-Za-z0-9.-]+\.(?:cpolar\.[a-z.]+|cpolar\.top)[^\s"']*/gi) || [];
      if (urls.length) url = urls[urls.length - 1].replace(/[),;]+$/, '');
      if (url && (txt.includes('Tunnel established') || txt.includes('started tunnel') || txt.includes('online'))) {
        ok = true; break;
      }
      await sleep(500);
    }

    if (!ok || !url) {
      const txt = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : '';
      try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
      const low = txt.toLowerCase();
      let reason = '连接国内节点超时';
      if (/authtoken|auth.*fail|invalid.*token|未.*认证|token.*invalid/.test(low)) reason = 'authtoken 无效或过期，请检查 cpolar 后台的 Token';
      else if (/实名|realname|real-name|identity|认证.*失败/.test(low)) reason = '账号还未完成实名认证，或 HTTP 隧道需实名后使用';
      else if (/429|rate.?limit/.test(low)) reason = '触发 cpolar 连接频率限制，稍后自动重试';
      log(`cpolar 启动失败：${reason}。日志尾部：${txt.slice(-300).replace(/\s+/g, ' ')}`);
      writeInfo(lastUrl || null, '连接提示：' + reason + '（会继续自动重试）');
      await sleep(backoff);
      backoff = Math.min(180000, backoff * 2);
      continue;
    }

    backoff = 10000;
    lastUrl = url;
    let pubOk = false;
    for (let i = 0; i < 10; i++) { await sleep(2000); if (await checkUrlReachable(url)) { pubOk = true; break; } }
    log(`公网地址已建立：${url}（外网访问验证${pubOk ? '通过' : '未通过'}）`);
    writeInfo(url, pubOk ? '国内公网通道已连通，可直接使用。' : '地址已分配但外部访问暂未验证通过，若打不开请稍等片刻或看日志。', !openedOnce && pubOk);
    openedOnce = true;

    // 监控子进程退出
    while (child.exitCode === null) {
      await sleep(3000);
      // 也留意免费域名变更日志（重连会产生新 URL）
      const txt = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : '';
      const urls = txt.match(/https:\/\/[A-Za-z0-9.-]+\.(?:cpolar\.[a-z.]+|cpolar\.top)[^\s"']*/gi) || [];
      const newest = urls.length ? urls[urls.length - 1].replace(/[),;]+$/, '') : '';
      if (newest && newest !== lastUrl && txt.includes(newest) && txt.slice(txt.indexOf(newest)).includes('established')) {
        lastUrl = newest;
        writeInfo(lastUrl, '检测到域名更新，已自动更新为最新地址。');
      }
    }
    log('cpolar 进程退出，10 秒后重连...');
    await sleep(10000);
  }
}

main().catch((e) => { log('守护异常：' + (e?.stack || e)); process.exit(1); });
