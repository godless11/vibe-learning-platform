#!/usr/bin/env node
// Windows 一键安装 / 配置脚本：补齐 claude.exe、写 local-config.json、建桌面快捷方式、注册 skill、启动服务
// 用法：node scripts/windows-setup.mjs [--yes] [--api-key KEY] [--port 4178] [--no-open] [--no-skill-link]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const CURL = fs.existsSync(path.join(SYS32, 'curl.exe')) ? path.join(SYS32, 'curl.exe') : 'curl.exe';
const TAR = fs.existsSync(path.join(SYS32, 'tar.exe')) ? path.join(SYS32, 'tar.exe') : 'tar.exe';
const RUNTIME = path.join(HERE, 'runtime');
const CONFIG_FILE = path.join(HERE, 'local-config.json');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function writeJson(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, f);
}
function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { encoding: 'utf8', windowsHide: true, ...opts });
  if (r.error || r.status !== 0) {
    throw new Error(`${cmd} 执行失败：${r.error?.message || (r.stderr || r.stdout || '').slice(-400)}`);
  }
  return r.stdout || '';
}


// 安装词库解析所需 npm 依赖（仅 package-lock 更新或 node_modules 缺失时执行）。
function ensureNodeDeps() {
  const lock = path.join(HERE, 'package-lock.json');
  if (!fs.existsSync(lock)) return;
  const stamp = path.join(HERE, 'node_modules', '.package-lock.json');
  const need = !fs.existsSync(stamp) || fs.statSync(lock).mtimeMs > fs.statSync(stamp).mtimeMs;
  if (!need) return;
  console.log('正在安装本地文档解析依赖（PDF / Word / Excel 解析组件）...');
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const hasLocalNpm = fs.existsSync(npmCli);
  const cmd = hasLocalNpm ? process.execPath : 'npm';
  const npmArgs = [...(hasLocalNpm ? [npmCli] : []), 'ci', '--omit=dev', '--no-audit', '--no-fund'];
  const r = spawnSync(cmd, npmArgs, { cwd: HERE, stdio: 'inherit', shell: !hasLocalNpm, windowsHide: false });
  if (r.error || r.status !== 0) throw new Error('npm ci 安装解析依赖失败，请检查网络后在项目目录手动运行 npm ci。');
}

async function ensureClaude() {
  const { findClaudeExe } = await import(pathToFileURL(path.join(HERE, 'local-config.mjs')).href);
  const found = findClaudeExe();
  if (found) {
    const v = spawnSync(found, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    if (v.status === 0) { console.log('已找到 Claude Code 程序：', found, String(v.stdout).trim()); return found; }
  }

  const dest = path.join(RUNTIME, 'claude', 'package', 'bin', 'claude.exe');
  if (fs.existsSync(dest)) return dest;
  console.log('本机没有可用的 claude.exe，正在下载 Claude Code 独立程序（约 60MB 压缩包）...');
  fs.mkdirSync(path.join(RUNTIME, 'claude-tmp'), { recursive: true });
  const mirrors = [
    'https://registry.npmmirror.com/@anthropic-ai/claude-code/latest',
    'https://registry.npmjs.org/@anthropic-ai/claude-code/latest',
  ];
  let meta = null;
  for (const m of mirrors) {
    try { meta = JSON.parse(run(CURL, ['-sL', '--fail', '--connect-timeout', '15', m])); if (meta?.dist?.tarball) break; } catch { meta = null; }
  }
  if (!meta?.dist?.tarball) throw new Error('获取 Claude Code 下载地址失败，请检查网络或代理。');

  const tgz = path.join(RUNTIME, 'claude.tgz');
  try {
    run(CURL, ['-L', '--fail', '--retry', '2', '-o', tgz, meta.dist.tarball], { stdio: 'inherit' });
  } catch {
    const fallback = meta.dist.tarball.includes('npmmirror')
      ? meta.dist.tarball.replace('registry.npmmirror.com', 'registry.npmjs.org')
      : meta.dist.tarball.replace('registry.npmjs.org', 'registry.npmmirror.com');
    if (fallback === meta.dist.tarball) throw new Error('下载 Claude Code 压缩包失败。');
    run(CURL, ['-L', '--fail', '--retry', '2', '-o', tgz, fallback], { stdio: 'inherit' });
  }
  run(TAR, ['-xf', tgz, '-C', path.join(RUNTIME, 'claude-tmp')]);
  fs.rmSync(path.join(RUNTIME, 'claude'), { recursive: true, force: true });
  fs.renameSync(path.join(RUNTIME, 'claude-tmp', 'package'), path.join(RUNTIME, 'claude'));
  fs.rmSync(path.join(RUNTIME, 'claude-tmp'), { recursive: true, force: true });
  fs.rmSync(tgz, { force: true });
  if (!fs.existsSync(dest)) throw new Error('解压后没有找到 claude.exe。');
  return dest;
}

async function pickPort(preferred) {
  for (let p = preferred; p < preferred + 20; p++) {
    try {
      const r = await fetch(`http://127.0.0.1:${p}/__vl`, { signal: AbortSignal.timeout(600) });
      const j = await r.json();
      if (j?.app === 'vibe-learning') return p; // 已开着 Vibe Learning，serve.mjs 会自己复用或按代码版本重启
      continue; // 被别的程序占用，试下一个端口
    } catch {
      return p; // 没人监听，可用
    }
  }
  return preferred;
}

async function main() {
  if (process.platform !== 'win32') throw new Error('这个脚本只在 Windows 上运行。');
  ensureNodeDeps();
  const cfg = readJson(CONFIG_FILE) || {};

  const claudeExe = await ensureClaude();
  cfg.claudeExe = cfg.claudeExe || claudeExe;
  cfg.dataDir = cfg.dataDir || path.join(HERE, 'data');
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  fs.mkdirSync(path.join(cfg.dataDir, 'tmp'), { recursive: true });
  cfg.model = cfg.model || opt('--model') || 'k3';
  cfg.baseUrl = cfg.baseUrl || 'https://api.kimi.com/coding/';
  cfg.port = Number(opt('--port') || cfg.port || 4178);
  cfg.port = await pickPort(cfg.port);

  let apiKey = opt('--api-key') ?? cfg.apiKey ?? '';
  if (opt('--api-key') === undefined && !cfg.apiKey && !flag('--yes') && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log('\n模型额度二选一：');
    console.log('  方式 A（直接回车）：这台电脑装了并登录了 Kimi Code，自动共用它的额度（推荐，省心）。');
    console.log('  方式 B（粘贴 Key）：在 Kimi Code 控制台创建 API Key 粘贴进来，不依赖 Kimi Code 是否打开。');
    const input = await rl.question('请粘贴 API Key 或直接回车：');
    rl.close();
    apiKey = input.trim().replace(/^["']|["']$/g, '');
  }
  if (apiKey) cfg.apiKey = apiKey;
  writeJson(CONFIG_FILE, cfg);

  // 启动器（写死本目录路径，双击即可用）
  const nodeExe = process.execPath;
  const launcher = path.join(HERE, 'start-vibe-learning.cmd');
  fs.writeFileSync(launcher, [
    '@echo off',
    'setlocal',
    `set "NODE_EXE=${nodeExe}"`,
    'if not exist "%NODE_EXE%" set "NODE_EXE=node"',
    `"%NODE_EXE%" "${path.join(HERE, 'serve.mjs')}" %*`,
    '',
  ].join('\r\n'));

  // 桌面快捷方式
  if (!flag('--no-shortcut')) try {
    const lnk = path.join(os.homedir(), 'Desktop', 'Vibe Learning.lnk');
    const q = (s) => s.replace(/'/g, "''");
    const ps = `$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('${q(lnk)}'); $s.TargetPath = '${q(nodeExe)}'; $s.Arguments = '"${q(path.join(HERE, 'serve.mjs'))}"'; $s.WorkingDirectory = '${q(HERE)}'; $s.WindowStyle = 7; $s.Save()`;
    execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore', windowsHide: true });
    console.log('桌面快捷方式已建好：', lnk);
  } catch {
    console.log('桌面快捷方式没建上（不影响使用），以后双击 start-vibe-learning.cmd 也能打开。');
  }

  // 注册到本机 Kimi Code 的 skills 目录（装没装 Kimi Code 都可以先建好联接）
  if (!flag('--no-skill-link')) {
    try {
      const skillsDir = path.join(os.homedir(), '.kimi-code', 'skills');
      const link = path.join(skillsDir, 'vibe-learning');
      fs.mkdirSync(skillsDir, { recursive: true });
      if (!fs.existsSync(link)) fs.symlinkSync(HERE, link, 'junction');
      console.log('已挂载到 Kimi Code skills：', link);
    } catch (e) {
      console.log('挂载 Kimi Code skill 跳过（不影响网页使用）：', e.message);
    }
  }

  // 启动服务并打开浏览器
  if (!flag('--no-open')) {
    run(nodeExe, [path.join(HERE, 'serve.mjs')], { cwd: HERE, env: { ...process.env, VIBE_LEARNING_HOME: cfg.dataDir, TEMP: path.join(cfg.dataDir, 'tmp'), TMP: path.join(cfg.dataDir, 'tmp') }, stdio: 'ignore' });
    let up = false;
    for (let i = 0; i < 40 && !up; i++) {
      await sleep(250);
      try { up = (await (await fetch(`http://127.0.0.1:${cfg.port}/__vl`, { signal: AbortSignal.timeout(500) })).json()).app === 'vibe-learning'; } catch { /* 等待 */ }
    }
    if (!up) console.log('服务没在预期时间内起来，可看日志：', path.join(cfg.dataDir, 'server.log'));
  }

  console.log(`
✓ 安装完成！${flag('--no-open') ? '' : '浏览器里应该已经打开了学习首页。'}

地址：http://127.0.0.1:${cfg.port}/
数据目录：${cfg.dataDir}
模型：${cfg.model}（${cfg.apiKey ? '使用 API Key' : '使用本机 Kimi Code 登录额度'}）

以后怎么打开：双击桌面「Vibe Learning」快捷方式，或双击本目录的 start-vibe-learning.cmd。
`);
}

main().catch((e) => { console.error('\n安装失败：' + (e?.message || e)); process.exit(1); });
