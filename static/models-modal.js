// 共享模型配置窗口：在首页和学习页都能打开（window.VLModelsModal.open()）
// API Key 只发给本机服务保存在服务端 models.json，页面只拿掩码；支持在线拉取真实模型列表、完整显示型号版本
(() => {
  if (window.VLModelsModal) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const PRESETS = [
    { key: 'local-cli', label: '本机 Kimi Code 登录（免 Key · 支持联网工具）', protocol: 'cli', baseUrl: '', model: 'k3', effort: 'high', models: ['k3', 'kimi-for-coding'] },
    { key: 'kimi-coding', label: 'Kimi Code 编程接口（填控制台 API Key）', protocol: 'anthropic', baseUrl: 'https://api.kimi.com/coding/', model: 'k3', effort: 'high', models: ['k3', 'kimi-for-coding'] },
    { key: 'moonshot', label: 'Kimi 开放平台（Moonshot）', protocol: 'openai', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k', 'kimi-k2-0905-preview'] },
    { key: 'openai', label: 'OpenAI 兼容', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1'] },
    { key: 'deepseek', label: 'DeepSeek', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'] },
    { key: 'qwen', label: '通义千问（阿里云百炼）', protocol: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', models: ['qwen-plus', 'qwen-max', 'qwen-turbo'] },
    { key: 'zhipu', label: '智谱 GLM', protocol: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus', models: ['glm-4-plus', 'glm-4.5'] },
    { key: 'anthropic', label: 'Anthropic Claude API', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', models: ['claude-sonnet-4-5', 'claude-opus-4-5'] },
    { key: 'openrouter', label: 'OpenRouter 聚合接口', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '' },
    { key: 'custom-openai', label: '自定义 OpenAI 兼容接口', protocol: 'openai', baseUrl: '', model: '' },
    { key: 'custom-anthropic', label: '自定义 Anthropic 兼容接口', protocol: 'anthropic', baseUrl: '', model: '' },
  ];

  let rootEl = null;
  let cfg = null;
  let editing = null;
  let onlineModels = null; // 本次拉取到的在线型号 [{id,label}]

  function ensureDom() {
    if (rootEl) return rootEl;
    rootEl = document.createElement('div');
    rootEl.className = 'mm-overlay';
    rootEl.hidden = true;
    rootEl.innerHTML = '<div class="mm-dialog" role="dialog" aria-modal="true" aria-label="模型 API 设置">' +
      '<div class="mm-head"><div><h2>模型 API 设置</h2><p>主讲解画图用精绘模型，追问和开题可用快速模型提速。Key 只保存在服务器本机。</p></div>' +
      '<button type="button" class="mm-close" aria-label="关闭">✕</button></div>' +
      '<div class="mm-body" id="mm-body"></div>' +
      '<div class="mm-foot"><span class="mm-foot-hint" id="mm-hint"></span><button type="button" class="mm-btn mm-primary" id="mm-save-all">保存全部设置</button></div></div>';
    document.body.appendChild(rootEl);
    rootEl.querySelector('.mm-close').addEventListener('click', close);
    rootEl.addEventListener('click', (e) => { if (e.target === rootEl) close(); });
    rootEl.querySelector('#mm-save-all').addEventListener('click', saveAll);
    return rootEl;
  }

  function close() { if (rootEl) rootEl.hidden = true; }

  async function open() {
    ensureDom();
    rootEl.hidden = false;
    editing = null;
    onlineModels = null;
    rootEl.querySelector('#mm-hint').textContent = '正在读取配置…';
    try {
      const r = await fetch('/api/models', { cache: 'no-store' });
      cfg = await r.json();
      render();
      rootEl.querySelector('#mm-hint').textContent = '';
    } catch {
      rootEl.querySelector('#mm-hint').textContent = '连不上本机服务，稍后再试。';
    }
  }

  const profileOptionLabel = (p) => `${p.model || (p.protocol === 'cli' ? '本机默认' : '未设置')} — ${p.name}`;

  function render() {
    const footBtn = rootEl.querySelector('#mm-save-all');
    if (footBtn) footBtn.hidden = !!editing;
    const body = rootEl.querySelector('#mm-body');
    if (editing) { renderForm(body); return; }
    body.innerHTML =
      '<section class="mm-route">' +
        '<label>精绘主回答（首页提问、边讲边画）<select id="mm-main">' + cfg.profiles.map((p) => `<option value="${esc(p.id)}"${p.id === cfg.activeMain ? ' selected' : ''}>${esc(profileOptionLabel(p))}</option>`).join('') + '</select></label>' +
        '<label>快速模型（开题写底稿、加速追问）<select id="mm-fast">' + cfg.profiles.map((p) => `<option value="${esc(p.id)}"${p.id === cfg.activeFast ? ' selected' : ''}>${esc(profileOptionLabel(p))}</option>`).join('') + '</select></label>' +
        '<label>并发任务上限<select id="mm-conc">' + [1, 2, 3, 4, 6].map((n) => `<option value="${n}"${n === cfg.maxConcurrent ? ' selected' : ''}>${n} 个同时跑</option>`).join('') + '</select></label>' +
        '<label class="mm-check mm-route-sub"><input type="checkbox" id="mm-autofast"' + (cfg.autoFastNotes ? ' checked' : '') + '> 备注卡片追问优先用快速模型</label>' +
      '</section>' +
      '<div class="mm-list-head"><h3>已配置的模型接口</h3><button type="button" class="mm-btn" id="mm-add">+ 添加模型 API</button></div>' +
      '<div class="mm-cards">' + cfg.profiles.map((p) => {
        const protoLabel = p.protocol === 'cli' ? '本机 Claude Code 通道' : p.protocol === 'openai' ? 'OpenAI 兼容 HTTP' : 'Anthropic 兼容 HTTP';
        return `<div class="mm-card"><div class="mm-card-top"><b>${esc(p.name)}</b><span class="mm-tag">${protoLabel}</span></div>` +
          `<div class="mm-model-id">${esc(p.model || '未填型号')}</div>` +
          `<div class="mm-meta">${p.baseUrl ? esc(p.baseUrl) : ''}</div>` +
          `<div class="mm-meta">${p.protocol === 'cli' ? '使用本机登录额度与工具' : p.hasKey ? 'API Key：' + esc(p.apiKey) : '<span class="mm-warn">还没填 API Key</span>'}${p.effort ? ' · 思考 ' + esc(p.effort) : ''}</div>` +
          `<div class="mm-card-ops"><button type="button" class="mm-btn mm-sm" data-test="${esc(p.id)}">测试连接</button><button type="button" class="mm-btn mm-sm" data-edit="${esc(p.id)}">编辑</button>` +
          (p.builtin ? '' : `<button type="button" class="mm-btn mm-sm mm-danger" data-del="${esc(p.id)}">删除</button>`) + `</div><div class="mm-test-out" data-out="${esc(p.id)}"></div></div>`;
      }).join('') + '</div>' +
      '<p class="mm-note">提示：纯 HTTP 接口模式直接调用云端 API，不读本机文件；想联网查资料、读写本机项目资料时，把精绘主回答选成「本机 Kimi Code 登录」通道。主/快速下拉框和卡片里的修改会在保存后立即生效。</p>';

    body.querySelector('#mm-main').addEventListener('change', (e) => { cfg.activeMain = e.target.value; saveAll(); });
    body.querySelector('#mm-fast').addEventListener('change', (e) => { cfg.activeFast = e.target.value; saveAll(); });
    body.querySelector('#mm-conc').addEventListener('change', (e) => { cfg.maxConcurrent = +e.target.value; saveAll(); });
    body.querySelector('#mm-autofast').addEventListener('change', (e) => { cfg.autoFastNotes = e.target.checked; saveAll(); });
    body.querySelector('#mm-add').addEventListener('click', () => {
      editing = { id: '', name: 'DeepSeek', protocol: 'openai', baseUrl: PRESETS[4].baseUrl, apiKey: '', model: PRESETS[4].model, effort: '', maxTokens: '', temperature: '', preset: 'deepseek', isNew: true };
      onlineModels = null;
      render();
    });
    body.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
      const p = cfg.profiles.find((x) => x.id === b.dataset.edit);
      editing = { ...p, preset: guessPreset(p) };
      onlineModels = null;
      render();
    }));
    body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.del;
      if (!confirm('确定删掉这个模型接口配置？（已保存的对话记录不受影响）')) return;
      cfg.profiles = cfg.profiles.filter((x) => x.id !== id);
      if (cfg.activeMain === id) cfg.activeMain = 'local-kimi';
      if (cfg.activeFast === id) cfg.activeFast = cfg.activeMain;
      saveAll();
    }));
    body.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => {
      const p = cfg.profiles.find((x) => x.id === b.dataset.test);
      runTest(p, body.querySelector(`[data-out="${CSS.escape(p.id)}"]`), b);
    }));
  }

  function guessPreset(p) {
    if (p.protocol === 'cli') return 'local-cli';
    const f = PRESETS.find((x) => x.baseUrl && x.baseUrl === p.baseUrl);
    return f ? f.key : (p.protocol === 'anthropic' ? 'custom-anthropic' : 'custom-openai');
  }

  function renderForm(box) {
    const p = editing;
    const preset = PRESETS.find((x) => x.key === p.preset) || PRESETS[9];
    const isCli = p.protocol === 'cli';
    box.innerHTML =
      '<div class="mm-form">' +
      `<label class="mm-full">服务商预设<select id="mm-preset">` + PRESETS.map((x) => `<option value="${x.key}"${x.key === p.preset ? ' selected' : ''}>${esc(x.label)}</option>`).join('') + `</select></label>` +
      `<label>接口显示名称（备注用）<input id="mm-name" value="${esc(p.name)}" placeholder="例如：DeepSeek 专用通道"></label>` +
      `<label>思考力度（可选${isCli ? '' : '，接口不支持就留空'}）<select id="mm-effort">${isCli ? `<option value="high"${p.effort === 'high' ? ' selected' : ''}>high（推荐，图不容易画坏）</option><option value="medium"${p.effort === 'medium' ? ' selected' : ''}>medium</option><option value="low"${p.effort === 'low' ? ' selected' : ''}>low</option>` : `<option value=""${!p.effort ? ' selected' : ''}>不发送该参数</option><option value="low"${p.effort === 'low' ? ' selected' : ''}>low</option><option value="medium"${p.effort === 'medium' ? ' selected' : ''}>medium</option><option value="high"${p.effort === 'high' ? ' selected' : ''}>high</option>`}</select></label>` +
      '<div class="mm-full mm-model-block">' +
        '<div class="mm-model-lbl"><span>选择具体模型型号（完整显示名称与版本号）</span>' +
        `<button type="button" class="mm-btn mm-sm" id="mm-fetch-models">${onlineModels ? '重新拉取在线型号' : '获取在线模型列表'}</button></div>` +
        '<div class="mm-combo">' +
          `<input id="mm-model" value="${esc(p.model)}" placeholder="点右侧箭头选择型号，或直接输入完整型号，如 Deepseek-v4.1-flash-1214" autocomplete="off" spellcheck="false">` +
          '<button type="button" class="mm-combo-btn" id="mm-pick-toggle" aria-label="展开型号列表">▾</button>' +
        '</div>' +
        '<div class="mm-pick-list" id="mm-pick-list" hidden></div>' +
        '<div class="mm-pick-hint" id="mm-pick-hint">可从下方列表挑选常用型号，点「获取在线模型列表」拉取你这个 Key 下全部可用型号，也可以直接输入完整型号字符串。</div>' +
      '</div>' +
      (isCli ? '' : `<label class="mm-full">接口 Base URL<input id="mm-url" value="${esc(p.baseUrl)}" placeholder="例如 https://api.example.com/v1"></label>` +
      `<label class="mm-full">API Key<input id="mm-key" type="password" autocomplete="off" value="" placeholder="${p.hasKey ? '已保存（' + esc(p.apiKey) + '），不改请留空' : '粘贴你的 API Key'}"><span class="mm-key-hint"><label><input type="checkbox" id="mm-showkey"> 显示输入</label>${p.hasKey ? '<button type="button" class="mm-link" id="mm-clearkey">清除已存 Key</button>' : ''}</span></label>`) +
      `<label>最大输出 Token（可选）<input id="mm-maxtok" type="number" min="0" value="${esc(p.maxTokens || '')}" placeholder="默认自动，长图建议 16000+"></label>` +
      `<label>温度 temperature（可选）<input id="mm-temp" type="number" step="0.1" min="0" max="2" value="${esc(p.temperature)}" placeholder="默认，如 0.7"></label>` +
      '<div class="mm-form-ops mm-full"><button type="button" class="mm-btn" id="mm-back">← 返回列表</button><button type="button" class="mm-btn" id="mm-test-form">测试连接</button><button type="button" class="mm-btn mm-primary" id="mm-apply">保存这个接口</button></div>' +
      '<div class="mm-test-out mm-full" id="mm-form-out"></div>' +
      '</div>';

    const listEl = box.querySelector('#mm-pick-list');
    const inputEl = box.querySelector('#mm-model');
    const hintEl = box.querySelector('#mm-pick-hint');

    const candidates = () => {
      if (onlineModels && onlineModels.length) return onlineModels;
      return (preset.models || [p.model]).filter(Boolean).map((id) => ({ id, label: id }));
    };
    const renderList = (showAll) => {
      const q = showAll ? '' : inputEl.value.trim().toLowerCase();
      const all = candidates();
      const filtered = q ? all.filter((m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q)) : all;
      if (!filtered.length) {
        listEl.innerHTML = `<div class="mm-pick-empty">列表里没有匹配「${esc(inputEl.value)}」的型号。可以直接点「保存这个接口」使用你输入的这个型号，或点「获取在线模型列表」。</div>`;
      } else {
        listEl.innerHTML = `<div class="mm-pick-count">共 ${filtered.length} 个型号${q ? '（输入文字可继续筛选）' : ''}，点击即可选中：</div>` +
          filtered.slice(0, 500).map((m) => `<button type="button" class="mm-pick-item${m.id === inputEl.value.trim() ? ' on' : ''}" data-mid="${esc(m.id)}"><span class="mm-pick-id">${esc(m.label)}</span></button>`).join('');
        listEl.querySelectorAll('[data-mid]').forEach((b) => b.addEventListener('click', () => {
          inputEl.value = b.dataset.mid; // 完整型号字符串原样写入，不改名不截断
          listEl.hidden = true;
          updateHint();
        }));
      }
      listEl.hidden = false;
    };
    const updateHint = () => {
      if (onlineModels) hintEl.textContent = `已从服务商拉取到 ${onlineModels.length} 个可用型号，当前选中：${inputEl.value.trim() || '（未选）'}`;
      else hintEl.textContent = `当前型号：${inputEl.value.trim() || '（未填）'}。点输入框右侧「▾」展开选择，或点「获取在线模型列表」拉取全部型号。`;
    };
    updateHint();

    inputEl.addEventListener('input', () => { renderList(false); updateHint(); });
    inputEl.addEventListener('focus', () => { if (!listEl.hidden) return; });
    box.querySelector('#mm-pick-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      if (listEl.hidden) renderList(true); else listEl.hidden = true;
    });
    document.addEventListener('click', function closePick(ev) {
      if (!document.body.contains(listEl)) { document.removeEventListener('click', closePick); return; }
      if (!listEl.contains(ev.target) && ev.target !== inputEl) listEl.hidden = true;
    });

    box.querySelector('#mm-fetch-models').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const formData = readForm();
      btn.disabled = true; btn.textContent = '正在拉取…';
      hintEl.textContent = '正在向服务商请求可用模型型号列表…';
      try {
        const r = await fetch('/api/models/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { ...formData, clearKey: editing._clearKey } }) });
        const j = await r.json();
        if (j.ok && Array.isArray(j.models)) {
          onlineModels = j.models;
          hintEl.textContent = j.models.length ? `拉取成功！共 ${j.models.length} 个可用型号（耗时 ${j.ms}ms），点开「▾」或直接在上方输入筛选挑选。` : '接口连通了，但没有返回型号列表（部分中转网关不开放 /models），可直接手动输入完整型号。';
          renderList(true);
        } else {
          hintEl.textContent = '拉取失败：' + (j.message || '未知错误');
        }
      } catch {
        hintEl.textContent = '拉取失败：连不上本机服务。';
      } finally { btn.disabled = false; btn.textContent = onlineModels ? '重新拉取在线型号' : '获取在线模型列表'; }
    });

    function readForm() {
      return {
        ...p,
        preset: box.querySelector('#mm-preset').value,
        name: box.querySelector('#mm-name').value,
        model: inputEl.value.trim(),
        protocol: isCli ? 'cli' : p.protocol,
        baseUrl: box.querySelector('#mm-url') ? box.querySelector('#mm-url').value.trim() : '',
        apiKey: box.querySelector('#mm-key') ? box.querySelector('#mm-key').value.trim() : '',
        effort: box.querySelector('#mm-effort').value,
        maxTokens: box.querySelector('#mm-maxtok').value,
        temperature: box.querySelector('#mm-temp').value,
      };
    }

    box.querySelector('#mm-preset').addEventListener('change', (e) => {
      const pr = PRESETS.find((x) => x.key === e.target.value);
      const cur = readForm();
      onlineModels = null;
      editing = {
        ...cur, preset: pr.key, protocol: pr.protocol, baseUrl: pr.baseUrl, model: pr.model || '',
        name: pr.key === 'custom-openai' || pr.key === 'custom-anthropic' ? cur.name : pr.label.split('（')[0],
        effort: pr.effort !== undefined ? pr.effort : '',
      };
      render();
    });
    if (box.querySelector('#mm-showkey')) box.querySelector('#mm-showkey').addEventListener('change', (e) => {
      box.querySelector('#mm-key').type = e.target.checked ? 'text' : 'password';
    });
    if (box.querySelector('#mm-clearkey')) box.querySelector('#mm-clearkey').addEventListener('click', () => {
      editing._clearKey = true;
      box.querySelector('#mm-key').value = '';
      box.querySelector('#mm-key').placeholder = '已清除，保存后不再带 Key';
    });
    box.querySelector('#mm-back').addEventListener('click', () => { editing = null; render(); });
    box.querySelector('#mm-test-form').addEventListener('click', () => {
      const data = readForm();
      if (editing._clearKey) { delete data.apiKey; data.clearKey = true; }
      runTest(data, box.querySelector('#mm-form-out'), box.querySelector('#mm-test-form'));
    });
    box.querySelector('#mm-apply').addEventListener('click', () => {
      const data = readForm();
      if (!isCli && !data.baseUrl) { box.querySelector('#mm-form-out').textContent = '请填写接口 Base URL。'; return; }
      if (!data.model) { box.querySelector('#mm-form-out').textContent = '请填写或选择具体模型型号。'; return; }
      data.clearKey = !!editing._clearKey;
      data.hasKey = data.apiKey ? true : (data.clearKey ? false : p.hasKey);
      data.apiKey = data.apiKey || (p.hasKey ? p.apiKey : '');
      if (data.isNew || !data.id) {
        data.id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
        data.apiKey = readForm().apiKey;
      }
      data.onlineModels = onlineModels || p.onlineModels || [];
      delete data.isNew; delete data._clearKey;
      const idx = cfg.profiles.findIndex((x) => x.id === data.id);
      if (idx >= 0) cfg.profiles[idx] = data; else cfg.profiles.push(data);
      editing = null;
      render();
      saveAll();
    });
  }

  async function runTest(p, outEl, btn) {
    outEl.textContent = '正在连接测试…';
    outEl.className = 'mm-test-out';
    btn.disabled = true;
    try {
      const r = await fetch('/api/models/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: p }) });
      const j = await r.json();
      if (j.ok) { outEl.classList.add('ok'); outEl.textContent = `✓ 连接成功（${j.ms}ms）${j.reply ? '：' + j.reply : ''}`; }
      else { outEl.classList.add('bad'); outEl.textContent = '✕ 连接失败：' + (j.message || '未知错误'); }
    } catch {
      outEl.classList.add('bad'); outEl.textContent = '✕ 请求失败：连不上本机服务。';
    } finally { btn.disabled = false; }
  }

  async function saveAll() {
    const hint = rootEl.querySelector('#mm-hint');
    const btn = rootEl.querySelector('#mm-save-all');
    hint.textContent = '正在保存…';
    btn.disabled = true;
    try {
      const r = await fetch('/api/models', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '保存失败');
      cfg = j;
      hint.textContent = '✓ 已保存并立即生效';
      window.dispatchEvent(new CustomEvent('vl-models-updated', { detail: cfg }));
      if (!editing) render();
    } catch (e) {
      hint.textContent = '保存失败：' + (e.message || e);
    } finally { btn.disabled = false; }
  }

  window.VLModelsModal = { open };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && rootEl && !rootEl.hidden) close(); });
})();
