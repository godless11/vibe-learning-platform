// 导出学习项目为 Markdown（纯 JS）、PDF（本机 Chrome DevTools 协议）、高清长图 PNG
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { blockPlain } from './db.mjs';

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function blockMarkdown(b) {
  if (!b || typeof b !== 'object') return '';
  if (b.t === 'text') return str(b.md);
  if (b.t === 'fold') return `**${str(b.title)}**\n\n${str(b.md)}`;
  if (b.t === 'img') return arr(b.items).map((it) => `> 截图：${str(it?.caption) || '（见原项目 media 目录）'}`).join('\n');
  if (b.t !== 'view') return '';
  const title = b.title ? `**图：${b.title}**\n\n` : '';
  if (b.kind === 'draw' && str(b.svg)) return `${title}<div align="center">\n\n${b.svg}\n\n</div>`;
  if (b.kind === 'steps') {
    const steps = arr(b.steps).map((s, i) => `${i + 1}. ${str(s?.say || s?.md || s)}`).join('\n');
    return `${title}${b.svg ? b.svg + '\n\n' : ''}${steps}`;
  }
  return `${title}${blockPlain(b)}`;
}

export function topicToMarkdown(dir) {
  const topic = readJson(path.join(dir, 'topic.json')) || {};
  const qaDir = path.join(dir, 'data', 'qa');
  let qas = [];
  try {
    qas = fs.readdirSync(qaDir).filter((n) => n.endsWith('.json'))
      .map((n) => readJson(path.join(qaDir, n))).filter((q) => q && str(q.q))
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  } catch { /* none */ }

  const lines = [`# ${topic.title || topic.slug}`, ''];
  if (topic.scope) lines.push(`> ${topic.scope}`, '');
  lines.push(`导出时间：${new Date().toLocaleString('zh-CN')}`, '', '---', '');
  qas.forEach((qa, i) => {
    const tag = qa.retell ? '【复述】' : qa.thread ? '【追问】' : qa.lesson ? '【课程笔记】' : `## 问答 ${i + 1}`;
    const heading = tag.startsWith('##') ? `${tag}：` : `${tag} `;
    lines.push(heading + qa.q.replace(/\n+/g, ' '), '');
    for (const b of arr(qa.blocks)) {
      const md = blockMarkdown(b);
      if (md) lines.push(md, '');
    }
    lines.push('');
  });
  return lines.join('\n').replace(/\n{4,}/g, '\n\n\n');
}

function findChrome() {
  return process.env.CHROME || [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || '';
}

// 用 Chrome CDP 打开本机页面并截高清长图或导出 PDF
export async function exportViaChrome({ root, appPort, slug, format = 'pdf' }) {
  const chrome = findChrome();
  if (!chrome) throw new Error('这台电脑没有找到 Chrome 或 Edge 浏览器，无法生成 PDF/长图。请先用 Markdown 导出。');
  const tmpRoot = path.join(root, 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const prof = fs.mkdtempSync(path.join(tmpRoot, 'vl-export-'));

  const p = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + prof, '--window-size=1440,1000', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TEMP: tmpRoot, TMP: tmpRoot } });

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error('启动无头浏览器超时')), 15000);
    p.stderr.on('data', (b) => {
      err += b.toString();
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    p.on('exit', () => { clearTimeout(timer); reject(new Error('浏览器启动失败')); });
  });

  let ws;
  try {
    const port = new URL(wsBrowserUrl).port;
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page') || targets[0];
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });

    let id = 0;
    const pend = new Map();
    ws.addEventListener('message', (ev) => {
      let o;
      try { o = JSON.parse(ev.data); } catch { return; }
      if (o.id && pend.has(o.id)) { const fn = pend.get(o.id); pend.delete(o.id); fn(o); }
    });
    const send = (method, params = {}) => new Promise((resolve) => {
      const i = ++id;
      pend.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 1000, deviceScaleFactor: 1, mobile: false });
    const url = `http://127.0.0.1:${appPort}/${encodeURIComponent(slug)}/?export=1`;
    await send('Page.navigate', { url });

    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < 22000) {
      await sleep(500);
      const r = await send('Runtime.evaluate', { expression: '!!(window.__VL_EXPORT_READY)', returnByValue: true });
      if (r.result?.result?.value) { ready = true; break; }
    }
    await sleep(ready ? 1500 : 800);

    if (format === 'png') {
      const hRes = await send('Runtime.evaluate', { expression: 'Math.min(16000, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, 900))', returnByValue: true });
      const h = Number(hRes.result?.result?.value) || 2000;
      const scale = h * 1.5 > 15000 ? 1 : 1.5;
      const shot = await send('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: 1360, height: h, scale },
      });
      return Buffer.from(shot.result.data, 'base64');
    }
    const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: false, format: 'A4', marginTop: 0.45, marginBottom: 0.45, marginLeft: 0.4, marginRight: 0.4 });
    return Buffer.from(pdf.result.data, 'base64');
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    try { if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else p.kill('SIGKILL'); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 600));
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 4, retryDelay: 400 }); } catch { /* ignore */ }
  }
}
