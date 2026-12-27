// 多模型配置与调用路由：
//  - protocol = 'cli'：走本机 claude.exe（由 serve.mjs 提供启动函数），保留联网/本地文件工具
//  - protocol = 'openai' / 'anthropic'：纯 HTTP 流式接口，适配各种云端模型 API（Key 只存服务端 models.json）
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_PROFILE = {
  id: 'local-kimi',
  name: '本机 Kimi 登录（K3 · 联网工具）',
  protocol: 'cli',
  model: 'k3',
  effort: 'high',
  builtin: true,
};

export function createModels(root, { runCliAgent, kimiAuth, findClaudeExe }) {
  const FILE = path.join(root, 'models.json');
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

  function load() {
    const raw = readJson(FILE);
    if (!raw || !Array.isArray(raw.profiles) || !raw.profiles.length) {
      return { activeMain: DEFAULT_PROFILE.id, activeFast: DEFAULT_PROFILE.id, autoFastNotes: true, maxConcurrent: 2, profiles: [{ ...DEFAULT_PROFILE }] };
    }
    const profiles = raw.profiles.map((p) => ({ ...p, id: String(p.id || '') })).filter((p) => p.id);
    if (!profiles.some((p) => p.id === DEFAULT_PROFILE.id)) profiles.unshift({ ...DEFAULT_PROFILE });
    const has = (id) => profiles.some((p) => p.id === id);
    return {
      activeMain: has(raw.activeMain) ? raw.activeMain : (has('local-kimi') ? 'local-kimi' : profiles[0].id),
      activeFast: has(raw.activeFast) ? raw.activeFast : (has(raw.activeMain) ? raw.activeMain : profiles[0].id),
      autoFastNotes: raw.autoFastNotes !== false,
      maxConcurrent: Math.max(1, Math.min(8, Number(raw.maxConcurrent) || 2)),
      profiles,
    };
  }

  function save(raw) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(raw, null, 2) + '\n');
    fs.renameSync(tmp, FILE);
  }

  const maskKey = (k) => (k ? '••••••••' + String(k).slice(-4) : '');

  function publicConfig() {
    const c = load();
    const nameOf = (id) => (c.profiles.find((p) => p.id === id) || c.profiles[0]).name;
    return {
      activeMain: c.activeMain,
      activeFast: c.activeFast,
      autoFastNotes: c.autoFastNotes,
      maxConcurrent: c.maxConcurrent,
      activeMainName: nameOf(c.activeMain),
      activeFastName: nameOf(c.activeFast),
      profiles: c.profiles.map((p) => ({
        id: p.id, name: p.name, protocol: p.protocol, baseUrl: p.baseUrl || '', model: p.model || '',
        effort: p.effort || '', maxTokens: p.maxTokens || '', temperature: p.temperature ?? '',
        builtin: !!p.builtin, hasKey: !!p.apiKey, apiKey: maskKey(p.apiKey),
        onlineModels: Array.isArray(p.onlineModels) ? p.onlineModels : [],
      })),
    };
  }

  function updateConfig(body) {
    const cur = load();
    if (Array.isArray(body?.profiles)) {
      const oldById = new Map(cur.profiles.map((p) => [p.id, p]));
      const next = [];
      const seen = new Set();
      for (const item of body.profiles.slice(0, 40)) {
        if (!item || typeof item !== 'object') continue;
        let id = String(item.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        if (!id || seen.has(id)) id = 'm' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
        seen.add(id);
        const protocol = ['cli', 'openai', 'anthropic'].includes(item.protocol) ? item.protocol : 'openai';
        const old = oldById.get(id) || oldById.get(String(item.id || ''));
        const rawKey = typeof item.apiKey === 'string' ? item.apiKey.trim() : '';
        let apiKey = old?.apiKey || '';
        if (item.clearKey === true) apiKey = '';
        else if (rawKey && !rawKey.startsWith('••••')) apiKey = rawKey;
        if (id === DEFAULT_PROFILE.id) apiKey = ''; // 内置通道用 OAuth，不在这里存 Key
        const t = item.temperature === '' || item.temperature == null ? '' : Number(item.temperature);
        next.push({
          id,
          name: String(item.name || '未命名模型').trim().slice(0, 60) || '未命名模型',
          protocol: id === DEFAULT_PROFILE.id ? 'cli' : protocol,
          baseUrl: String(item.baseUrl || '').trim().replace(/\s+/g, '').slice(0, 300),
          model: String(item.model || (protocol === 'cli' ? 'k3' : '')).trim().slice(0, 120),
          effort: ['', 'low', 'medium', 'high'].includes(item.effort) ? item.effort : '',
          maxTokens: Math.max(0, Math.min(200000, Number(item.maxTokens) || 0)) || '',
          temperature: Number.isFinite(t) ? Math.max(0, Math.min(2, t)) : '',
          onlineModels: Array.isArray(item.onlineModels) ? item.onlineModels : (Array.isArray(old?.onlineModels) ? old.onlineModels : []),
          ...(apiKey ? { apiKey } : {}),
          ...(id === DEFAULT_PROFILE.id ? { builtin: true } : {}),
        });
      }
      if (!next.length) next.push({ ...DEFAULT_PROFILE });
      const ids = new Set(next.map((p) => p.id));
      save({
        activeMain: ids.has(body.activeMain) ? body.activeMain : cur.activeMain,
        activeFast: ids.has(body.activeFast) ? body.activeFast : cur.activeFast,
        autoFastNotes: body.autoFastNotes !== false,
        maxConcurrent: Math.max(1, Math.min(8, Number(body.maxConcurrent) || cur.maxConcurrent || 2)),
        profiles: next,
      });
    } else {
      save({
        ...cur,
        activeMain: cur.profiles.some((p) => p.id === body?.activeMain) ? body.activeMain : cur.activeMain,
        activeFast: cur.profiles.some((p) => p.id === body?.activeFast) ? body.activeFast : cur.activeFast,
        autoFastNotes: body?.autoFastNotes !== undefined ? body.autoFastNotes !== false : cur.autoFastNotes,
        maxConcurrent: body?.maxConcurrent !== undefined ? Math.max(1, Math.min(8, Number(body.maxConcurrent) || 2)) : cur.maxConcurrent,
      });
    }
    return publicConfig();
  }

  function maxConcurrent() { return load().maxConcurrent; }

  // 选配置：fast 或备注卡片快速追问走 activeFast，其余主回答走 activeMain
  function pickProfile({ fast = false, isNote = false, profileId = '' } = {}) {
    const c = load();
    if (profileId) {
      const hit = c.profiles.find((x) => x.id === profileId);
      if (hit) return hit;
    }
    const useFast = fast || (c.autoFastNotes && isNote);
    const id = useFast ? c.activeFast : c.activeMain;
    return c.profiles.find((p) => p.id === id) || c.profiles[0] || { ...DEFAULT_PROFILE };
  }

  function profileForTest(bodyProfile) {
    const cur = load();
    const id = String(bodyProfile?.id || '');
    const old = cur.profiles.find((p) => p.id === id);
    const rawKey = typeof bodyProfile?.apiKey === 'string' ? bodyProfile.apiKey.trim() : '';
    const apiKey = bodyProfile.clearKey === true ? '' : (rawKey && !rawKey.startsWith('••••') ? rawKey : (old?.apiKey || ''));
    return { ...(old || {}), ...bodyProfile, id: id || old?.id || 'test', protocol: bodyProfile.protocol || old?.protocol || 'openai', baseUrl: bodyProfile.baseUrl !== undefined ? bodyProfile.baseUrl : (old?.baseUrl || ''), model: bodyProfile.model || old?.model || '', apiKey };
  }

  function openaiChatUrl(base) {
    const b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) throw new Error('请填写接口 Base URL');
    if (b.endsWith('/chat/completions')) return b;
    try { const u = new URL(b); if (u.pathname === '' || u.pathname === '/') return b + '/v1/chat/completions'; } catch { throw new Error('Base URL 不是合法网址'); }
    return b + '/chat/completions';
  }
  function anthropicMsgUrl(base) {
    const b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) throw new Error('请填写接口 Base URL');
    if (b.endsWith('/messages')) return b;
    if (b.endsWith('/v1')) return b + '/messages';
    try { const u = new URL(b); if (u.pathname === '' || u.pathname === '/') return b + '/v1/messages'; } catch { throw new Error('Base URL 不是合法网址'); }
    return b + '/v1/messages';
  }

  function httpErrorCode(status, msg) {
    if (status === 401 || status === 403 || /unauthoriz|invalid.*key|api.?key/i.test(msg)) return 'session_expired';
    if (status === 429 || /rate.?limit|quota/i.test(msg)) return 'rate_limited';
    if (status === 400 && /context|token.*length|too long|max.*length/i.test(msg)) return 'prompt_too_large';
    if (status >= 500) return 'network';
    return 'upstream_error';
  }

  async function readHttpError(r) {
    const t = await r.text().catch(() => '');
    let msg = t.slice(0, 300);
    try { const j = JSON.parse(t); msg = j.error?.message || j.message || j.error || msg; } catch { /* plain text */ }
    return { code: httpErrorCode(r.status, String(msg)), message: `HTTP ${r.status}：${String(msg).slice(0, 240)}` };
  }

  // 纯 HTTP 流式调用（带超时和取消支持）；返回完整文本
  async function callHttp(profile, prompt, { system = '', onDelta = () => {}, signal, stream = true, maxTokensOverride } = {}) {
    if (!profile.apiKey) throw Object.assign(new Error('没有填写 API Key'), { code: 'session_expired' });
    const timeoutSignal = AbortSignal.timeout(420000); // 单次最长 7 分钟
    const sig = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    let url, headers, body;
    if (profile.protocol === 'anthropic') {
      url = anthropicMsgUrl(profile.baseUrl);
      headers = { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': profile.apiKey, 'Authorization': 'Bearer ' + profile.apiKey };
      body = { model: profile.model, max_tokens: maxTokensOverride || Number(profile.maxTokens) || 32768, stream, messages: [{ role: 'user', content: prompt }] };
      if (system) body.system = system;
      if (profile.effort) body.output_config = { effort: profile.effort };
    } else {
      url = openaiChatUrl(profile.baseUrl);
      headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + profile.apiKey };
      body = { model: profile.model, stream, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }] };
      const mt = maxTokensOverride || Number(profile.maxTokens) || 0;
      if (mt) body.max_tokens = mt;
      if (profile.temperature !== '' && profile.temperature != null && Number.isFinite(Number(profile.temperature))) body.temperature = Number(profile.temperature);
      if (profile.effort && profile.effort !== 'medium') body.reasoning_effort = profile.effort;
    }

    let r;
    try { r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: sig }); }
    catch (e) {
      if (signal?.aborted) throw Object.assign(new Error('已取消'), { code: 'cancelled' });
      throw Object.assign(new Error('连不上模型接口：' + (e.message || e)), { code: 'network' });
    }
    if (!r.ok) { const e = await readHttpError(r); throw Object.assign(new Error(e.message), e); }

    const ctype = String(r.headers.get('content-type') || '');
    if (!stream || ctype.includes('application/json')) {
      const j = await r.json();
      let text = '';
      if (profile.protocol === 'anthropic' || Array.isArray(j.content)) {
        text = (Array.isArray(j.content) ? j.content : []).filter((c) => c?.type === 'text').map((c) => c.text || '').join('');
      } else text = j.choices?.[0]?.message?.content || j.output_text || '';
      if (!text) throw Object.assign(new Error('接口返回了空内容'), { code: 'upstream_error' });
      onDelta(text);
      return text;
    }

    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let text = '';
    const handleData = (payload) => {
      const s = payload.trim();
      if (!s || s === '[DONE]') return;
      let j;
      try { j = JSON.parse(s); } catch { return; }
      if (j.type === 'error' || j.error) throw Object.assign(new Error(j.error?.message || j.error || '模型流式错误'), { code: 'upstream_error' });
      if (profile.protocol === 'anthropic') {
        if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta' && typeof j.delta.text === 'string') {
          text += j.delta.text; onDelta(j.delta.text);
        }
      } else {
        const d = j.choices?.[0]?.delta?.content;
        if (typeof d === 'string' && d) { text += d; onDelta(d); }
        else if (Array.isArray(d)) for (const part of d) if (part?.type === 'text' && part.text) { text += part.text; onDelta(part.text); }
      }
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop();
        for (const line of lines) if (line.startsWith('data:')) handleData(line.slice(5));
      }
      if (buf.startsWith('data:')) handleData(buf.slice(5));
    } catch (e) {
      if (signal?.aborted || e.name === 'AbortError') throw Object.assign(new Error('已取消'), { code: 'cancelled' });
      if (e.code) throw e;
      throw Object.assign(new Error('流式连接中断：' + (e.message || e)), { code: text ? 'network' : 'network' });
    }
    if (!text) throw Object.assign(new Error('模型没有输出文字内容'), { code: 'upstream_error' });
    return text;
  }

  const SYSTEM_HTTP = '你是学习导师。用户消息里包含完整的学习材料、回答格式规则和问题，严格按其中的格式与规则回答。';

  // 统一入口：根据 profile.protocol 分发到本机 CLI 或纯 HTTP；返回 { done, kill }
  function runModel({ profile, prompt, cwd, tools, onDelta = () => {}, onStatus = () => {}, modelOverride = '' }) {
    const baseP = profile || pickProfile();
    const p = modelOverride ? { ...baseP, model: String(modelOverride).slice(0, 120) } : baseP;
    if (p.protocol === 'cli') {
      // CLI 通道尊重 profile.model / effort 覆盖（有的话）
      return runCliAgent({ prompt, cwd, tools, onDelta, onStatus, modelOverride: p.model || 'k3', effortOverride: p.effort || 'high' });
    }
    const ctl = new AbortController();
    let over = false;
    let text = '';
    let settle;
    const done = new Promise((r) => { settle = r; });
    callHttp(p, prompt, {
      system: SYSTEM_HTTP,
      signal: ctl.signal,
      onDelta: (d) => { text += d; onDelta(d); },
    }).then((t) => { if (!over) { over = true; settle({ text: t || text, model: p.model }); } })
      .catch((e) => {
        if (over) return;
        over = true;
        settle({ error: ctl.signal.aborted ? 'cancelled' : (e.code || 'upstream_error'), message: String(e.message || e).slice(0, 400), text });
      });
    return { done, kill: () => { if (!over) { over = true; settle({ error: 'cancelled', text }); ctl.abort(); } } };
  }

  async function testProfile(bodyProfile) {
    const p = profileForTest(bodyProfile);
    const t0 = Date.now();
    try {
      if (p.protocol === 'cli') {
        const exe = findClaudeExe();
        if (!exe) return { ok: false, message: '找不到本机 claude.exe' };
        await kimiAuth();
        return { ok: true, ms: Date.now() - t0, reply: '本机 claude.exe 和 Kimi 登录凭证都在，可以直接使用。' };
      }
      const reply = await callHttp(p, '只回复两个字：正常', { stream: false, maxTokensOverride: 64 });
      return { ok: true, ms: Date.now() - t0, reply: reply.slice(0, 80) };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, message: String(e.message || e).slice(0, 300) };
    }
  }

  // 拉取成功后把在线型号列表缓存到已保存的 profile 里，供首页/对话框下拉直接选用
  function cacheOnlineModels(id, models) {
    try {
      const cur = load();
      const targetId = id && cur.profiles.some((p) => p.id === id) ? id : null;
      if (!targetId) return;
      const next = {
        ...cur,
        profiles: cur.profiles.map((p) => (p.id === targetId ? { ...p, onlineModels: models } : p)),
      };
      save(next);
    } catch { /* 缓存失败不影响拉取 */ }
  }

  // 从服务商拉取可用的真实模型型号列表（OpenAI GET /models 或 Anthropic GET /v1/models）
  async function listModelsApi(bodyProfile) {
    const p = profileForTest(bodyProfile);
    const t0 = Date.now();
    try {
      if (p.protocol === 'cli') {
        // 内置本机 Kimi 登录通道：真正请求 Kimi /v1/models 拉取当前账号可用的全部型号（含 k3.2-flash）
        const auth = await kimiAuth();
        const base = String(auth.baseUrl || 'https://api.kimi.com/coding/').replace(/\/+$/, '');
        const url = (base.endsWith('/v1') ? base : base + '/v1') + '/models';
        const headers = { 'anthropic-version': '2023-06-01' };
        if (auth.apiKey) { headers['x-api-key'] = auth.apiKey; headers['Authorization'] = 'Bearer ' + auth.apiKey; }
        else if (auth.authToken) headers['Authorization'] = 'Bearer ' + auth.authToken;
        let r;
        try { r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); }
        catch (e) { return { ok: false, message: '连不上 Kimi 模型列表接口：' + (e.message || e) }; }
        if (!r.ok) { const err = await readHttpError(r); return { ok: false, message: err.message }; }
        const j = await r.json();
        const rawList = Array.isArray(j.data) ? j.data : [];
        const models = rawList.filter((m) => m && m.id).map((m) => ({ id: String(m.id), label: m.display_name ? `${m.id}（${m.display_name}）` : String(m.id) }));
        if (!models.length) return { ok: false, message: 'Kimi 接口返回了空型号列表，可以直接手动输入型号，如 k3.2-flash。' };
        cacheOnlineModels(p.id, models);
        return { ok: true, ms: Date.now() - t0, models };
      }
      if (!p.apiKey) return { ok: false, message: '拉取在线模型列表需要先填写 API Key（也可以直接手动输入型号）。' };
      let url, headers;
      if (p.protocol === 'anthropic') {
        url = anthropicMsgUrl(p.baseUrl).replace(/\/messages$/, '/models');
        headers = { 'x-api-key': p.apiKey, 'Authorization': 'Bearer ' + p.apiKey, 'anthropic-version': '2023-06-01' };
      } else {
        url = openaiChatUrl(p.baseUrl).replace(/\/chat\/completions$/, '/models');
        headers = { 'Authorization': 'Bearer ' + p.apiKey };
      }
      let r;
      try {
        r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      } catch (e) {
        return { ok: false, message: '连不上模型服务（拉取地址 ' + url + '）：' + (e.message || e) };
      }
      if (!r.ok) { const err = await readHttpError(r); return { ok: false, message: err.message }; }
      const j = await r.json();
      const rawList = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : Array.isArray(j) ? j : [];
      const seen = new Set();
      const out = [];
      for (const m of rawList) {
        const id = typeof m === 'string' ? m : String(m?.id || m?.name || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const extra = typeof m === 'object' && m ? (m.display_name || m.name || '') : '';
        out.push({ id, label: extra && extra !== id ? `${id}（${extra}）` : id });
      }
      out.sort((a, b) => a.id.localeCompare(b.id));
      cacheOnlineModels(p.id, out);
      return { ok: true, ms: Date.now() - t0, models: out };
    } catch (e) {
      return { ok: false, message: String(e.message || e).slice(0, 300) };
    }
  }

  return { publicConfig, updateConfig, maxConcurrent, pickProfile, runModel, testProfile, listModelsApi, load };
}
