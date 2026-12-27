// 本机适配配置（Windows + Kimi Code）：可用同目录的 local-config.json 覆盖 dataDir、port、model、baseUrl、apiKey、claudeExe
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const IS_WIN = process.platform === 'win32';
const CONFIG_FILE = path.join(HERE, 'local-config.json');

export function localConfig() {
  try {
    const j = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch { return {}; }
}

const DEFAULT_DATA_HOME = path.join(HERE, 'data');

export const DATA_HOME = process.env.VIBE_LEARNING_HOME || localConfig().dataDir || DEFAULT_DATA_HOME;
export const MODEL = process.env.VIBE_LEARNING_MODEL || localConfig().model || 'k3';
export const KIMI_BASE_URL = process.env.VIBE_LEARNING_KIMI_BASE_URL || localConfig().baseUrl || 'https://api.kimi.com/coding/';
const KIMI_CRED_FILE = path.join(os.homedir(), '.kimi-code', 'credentials', 'kimi-code.json');
const OAUTH_HOST = process.env.KIMI_CODE_OAUTH_HOST || 'https://auth.kimi.com';
const OAUTH_CLIENT_ID = '17e5f671-d194-4dfb-9706-5516cb48c098';

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
}

function writeJsonAtomic(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, f);
}

function validToken(cred) {
  if (!cred || typeof cred.access_token !== 'string' || !cred.access_token) return false;
  const exp = Number(cred.expires_at || 0);
  return exp > Math.floor(Date.now() / 1000) + 60;
}

// 模型鉴权：优先 local-config.json 里的 apiKey / authToken（或环境变量），否则用本机 Kimi Code 的 OAuth 登录凭证
// OAuth 凭证过期时用 refresh_token 续期，只把结果写到数据目录缓存，不改 ~/.kimi-code 原文件
export async function kimiAuth() {
  const cfg = localConfig();
  const baseUrl = process.env.VIBE_LEARNING_KIMI_BASE_URL || cfg.baseUrl || KIMI_BASE_URL;
  const apiKey = process.env.VIBE_LEARNING_API_KEY || cfg.apiKey || '';
  if (apiKey) return { baseUrl, apiKey };
  const envToken = process.env.VIBE_LEARNING_AUTH_TOKEN || cfg.authToken;
  if (envToken) return { baseUrl, authToken: envToken };
  return { baseUrl, authToken: await kimiAccessToken() };
}

export async function kimiAccessToken() {
  const cacheFile = path.join(DATA_HOME, 'claude-config', 'kimi-token-cache.json');
  const cached = readJson(cacheFile);
  const live = readJson(KIMI_CRED_FILE);
  if (validToken(cached) && (!validToken(live) || Number(cached.expires_at) >= Number(live.expires_at))) return cached.access_token;
  if (validToken(live)) return live.access_token;

  const base = (Number(cached?.expires_at || 0) > Number(live?.expires_at || 0) ? cached : live) || live || cached;
  const refresh = base?.refresh_token;
  if (!refresh) throw new Error('找不到 Kimi Code 的登录凭证，请先登录 Kimi Code，或在 local-config.json 里填 apiKey。');
  const body = new URLSearchParams({ grant_type: 'refresh_token', client_id: OAUTH_CLIENT_ID, refresh_token: refresh });
  const r = await fetch(OAUTH_HOST.replace(/\/$/, '') + '/api/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    throw new Error('Kimi Code 登录已过期，请重新登录 Kimi Code 或在 local-config.json 里填 apiKey（HTTP ' + r.status + '）。');
  }
  const next = {
    ...base,
    ...data,
    refresh_token: data.refresh_token || refresh,
    expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
  };
  writeJsonAtomic(cacheFile, next);
  return next.access_token;
}

export function findClaudeExe() {
  const cfg = localConfig();
  const appdata = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const candidates = [
    process.env.VIBE_LEARNING_CLAUDE_EXE,
    cfg.claudeExe,
    path.join(HERE, 'runtime', 'claude', 'package', 'bin', 'claude.exe'),
    path.join(HERE, 'runtime', 'claude', 'bin', 'claude.exe'),
    path.join(appdata, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
    path.join(os.homedir(), '.local', 'bin', 'claude.exe'),
  ].filter(Boolean);
  for (const p of (process.env.PATH || '').split(path.delimiter)) {
    if (p) candidates.push(path.join(p, 'claude.exe'));
  }
  for (const p of candidates) { try { if (fs.existsSync(p)) return p; } catch { /* skip */ } }
  return null;
}

export function ensureClaudeConfigDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['.claude.json', 'settings.json']) {
    const f = path.join(dir, name);
    const cur = readJson(f) || {};
    if (!cur.hasCompletedOnboarding) writeJsonAtomic(f, { ...cur, hasCompletedOnboarding: true });
  }
  return dir;
}
