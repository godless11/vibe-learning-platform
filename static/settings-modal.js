// 首页「设置」窗口：风格设置（Claude Code 全部 6 套 + Hermes 全部预设 + 默认/跟随）、学习偏好、关于与设备
window.VLSettingsModal = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let overlay = null;
  let tab = 'style';
  let familyFilter = 'all';
  let settingsCache = { learner: '' };
  let saveHintTimer = 0;

  function ensureDom() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'stm-overlay';
    overlay.hidden = true;
    overlay.innerHTML = '<div class="stm-dialog" role="dialog" aria-modal="true" aria-label="设置">' +
      '<aside class="stm-side"><div class="stm-brand">设置</div>' +
        '<button type="button" class="stm-tab" data-tab="style">风格设置</button>' +
        '<button type="button" class="stm-tab" data-tab="learner">学习偏好</button>' +
        '<button type="button" class="stm-tab" data-tab="about">关于与设备</button>' +
      '</aside>' +
      '<div class="stm-main"><div class="stm-top"><div><h2 id="stm-title">风格设置</h2><p id="stm-sub"></p></div><button type="button" class="stm-close" aria-label="关闭">✕</button></div>' +
      '<div class="stm-body" id="stm-body"></div></div></div>';
    document.body.appendChild(overlay);
    overlay.querySelector('.stm-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
    return overlay;
  }

  function close() { if (overlay) overlay.hidden = true; }

  async function open(which = 'style') {
    ensureDom();
    tab = which;
    overlay.hidden = false;
    render();
    try {
      const r = await fetch('/api/app-settings', { cache: 'no-store' });
      if (r.ok) { settingsCache = await r.json(); if (tab === 'learner') render(); }
    } catch { /* 离线时仍可改本地风格 */ }
  }

  function render() {
    ensureDom();
    overlay.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const title = overlay.querySelector('#stm-title');
    const sub = overlay.querySelector('#stm-sub');
    const body = overlay.querySelector('#stm-body');
    if (tab === 'style') {
      title.textContent = '风格设置';
      sub.textContent = '参考 Hermes 全部官方预设与 Claude Code 全部 6 套系统主题。点击卡片立即预览并保存，所有设备同步。';
      renderStyle(body);
    } else if (tab === 'learner') {
      title.textContent = '学习偏好';
      sub.textContent = '告诉 AI 你是谁、基础如何、喜欢怎么讲，之后新开的学习项目都会按这个偏好讲解。';
      body.innerHTML =
        '<div class="stm-field"><label>我的学习者画像</label><textarea id="stm-learner" rows="5" maxlength="2000" placeholder="例如：我是做产品出身的程序员，Python 刚入门，喜欢先给生活类比再讲术语，代码例子要短。">' + esc(settingsCache.learner || '') + '</textarea></div>' +
        '<div class="stm-row" style="border:0;padding-top:0"><span>留空则使用默认画像：从零学起，讲真概念、真术语，紧跟大白话解释。</span><button type="button" class="stm-btn primary" id="stm-save-learner">保存学习偏好</button></div>';
      body.querySelector('#stm-save-learner').addEventListener('click', async () => {
        const learner = body.querySelector('#stm-learner').value.trim();
        try {
          const r = await fetch('/api/app-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ learner }) });
          const j = await r.json();
          settingsCache.learner = j.learner || learner;
          settingsCache && (settingsCache._saved = '✓ 学习偏好已保存');
          body.querySelector('#stm-save-learner').textContent = '已保存 ✓';
          setTimeout(() => { const b = body.querySelector('#stm-save-learner'); if (b) b.textContent = '保存学习偏好'; }, 2000);
        } catch { /* ignore */ }
      });
    } else {
      title.textContent = '关于与设备';
      sub.textContent = '查看当前生效风格、当前访问方式，以及把学习台安装到当前设备。';
      const curTheme = window.VLThemes ? window.VLThemes.find(window.VLThemes.getCurrentId()) : { name: '默认' };
      const host = location.host || '本机文件';
      const isLan = /^(127\.|localhost|192\.168\.)/.test(location.hostname || '');
      body.innerHTML =
        `<div class="stm-row"><div><b>当前风格</b><span>${esc(curTheme.name)}（系统 ID：${esc(curTheme.id)}）</span></div><button type="button" class="stm-btn" data-go-tab="style">去切换</button></div>` +
        `<div class="stm-row"><div><b>当前访问地址</b><span>${esc(host)}（${isLan ? '本机或局域网直连，速度快' : '公网穿透访问'}）</span></div></div>` +
        `<div class="stm-row"><div><b>模型 API 与型号配置</b><span>管理不同云端模型接口、API Key 与默认分工</span></div><button type="button" class="stm-btn" id="stm-open-models">打开模型设置</button></div>` +
        `<div class="stm-row" style="border:0"><div><b>安装到当前设备桌面 / 主屏幕</b><span>电脑 Chrome/Edge：地址栏右侧安装图标；iPhone/iPad：Safari 分享 → 添加到主屏幕；安卓：浏览器菜单 → 添加到主屏幕。</span></div></div>`;
      body.querySelector('[data-go-tab]').addEventListener('click', () => { tab = 'style'; render(); });
      body.querySelector('#stm-open-models').addEventListener('click', () => {
        close();
        if (window.VLModelsModal) window.VLModelsModal.open();
      });
    }
  }

  function cardHTML(t, curId) {
    const sw = t.swatch || ['#fff', '#fff', '#2B4BD8', '#111'];
    const on = t.id === curId;
    return `<button type="button" class="stm-card${on ? ' on' : ''}" data-theme="${esc(t.id)}" title="${esc(t.desc || t.name)}">` +
      `<div class="stm-prev" style="background:${esc(sw[0])}"><div class="stm-win" style="background:${esc(sw[1])};border-color:${esc(sw[2])}55"><i style="background:${esc(sw[2])}"></i><span style="background:${esc(sw[3])};opacity:.22"></span><span class="short" style="background:${esc(sw[3])};opacity:.16"></span></div></div>` +
      `<div class="stm-name">${esc(t.name)}</div>` +
      `<div class="stm-meta"><span>${t.group === '默认' ? '系统' : esc(t.id)}</span><span class="stm-fam">${esc(t.group)}</span></div>` +
      (on ? '<span class="stm-check">使用中</span>' : '') +
      `</button>`;
  }

  function renderStyle(body) {
    const all = window.VLThemes ? window.VLThemes.THEMES : [];
    const curId = window.VLThemes ? window.VLThemes.getCurrentId() : 'default';
    const counts = { all: all.length, default: all.filter((t) => t.group === '默认').length, 'Claude Code': all.filter((t) => t.group === 'Claude Code').length, Hermes: all.filter((t) => t.group === 'Hermes').length };
    const list = familyFilter === 'all' ? all : all.filter((t) => t.group === familyFilter);

    body.innerHTML =
      '<div class="stm-filters">' +
        `<button type="button" class="stm-chip${familyFilter === 'all' ? ' on' : ''}" data-f="all">全部 ${counts.all}</button>` +
        `<button type="button" class="stm-chip${familyFilter === 'Claude Code' ? ' on' : ''}" data-f="Claude Code">Claude Code ${counts['Claude Code']}</button>` +
        `<button type="button" class="stm-chip${familyFilter === 'Hermes' ? ' on' : ''}" data-f="Hermes">Hermes ${counts.Hermes}</button>` +
        `<button type="button" class="stm-chip${familyFilter === 'default' ? ' on' : ''}" data-f="default">默认/跟随 ${counts.default}</button>` +
        '<span class="stm-cur-hint" id="stm-save-hint">✓ 当前：' + esc((all.find((t) => t.id === curId) || all[0] || {}).name || '') + '</span>' +
      '</div>' +
      '<div class="stm-grid">' + list.map((t) => cardHTML(t, curId)).join('') + '</div>';

    body.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { familyFilter = b.dataset.f; renderStyle(body); }));
    body.querySelectorAll('[data-theme]').forEach((card) => card.addEventListener('click', async () => {
      const id = card.dataset.theme;
      const hint = body.querySelector('#stm-save-hint');
      if (window.VLThemes) await window.VLThemes.save(id);
      body.querySelectorAll('.stm-card').forEach((c) => { c.classList.toggle('on', c.dataset.theme === id); const badge = c.querySelector('.stm-check'); if (badge) badge.remove(); });
      card.insertAdjacentHTML('beforeend', '<span class="stm-check">使用中</span>');
      const t = window.VLThemes.find(id);
      if (hint) hint.textContent = '✓ 已应用并同步所有设备：' + (t ? t.name : id);
      clearTimeout(saveHintTimer);
      saveHintTimer = setTimeout(() => { const h = body.querySelector('#stm-save-hint'); if (h) h.textContent = '点击任意风格卡片即可换肤'; }, 3200);
    }));
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && overlay && !overlay.hidden) close(); });
  return { open };
})();
