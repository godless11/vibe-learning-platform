// 学习页增强：导出菜单（MD/PDF/长图）、加入复习、快速模型开关、模型配置入口、复述复习评分条、PWA
(() => {
  'use strict';
  const slug = location.pathname.split('/').filter(Boolean)[0] || '';
  let topicSlug = slug;
  try { topicSlug = JSON.parse(document.getElementById('topic-data').textContent).slug || slug; } catch { /* fallback */ }
  const base = '/' + encodeURIComponent(topicSlug) + '/';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isExport = new URLSearchParams(location.search).has('export');
  const $ = (id) => document.getElementById(id);
  const KEY_FAST = 'vl:' + topicSlug + ':fastMode';
  const getFast = () => { try { return JSON.parse(localStorage.getItem(KEY_FAST) || 'false'); } catch { return false; } };
  const setFast = (v) => { try { localStorage.setItem(KEY_FAST, JSON.stringify(!!v)); } catch { /* ignore */ } };

  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  if (isExport) {
    document.documentElement.classList.add('vl-export');
    // 把分步的图翻到最后一页，保证导出的图是完整的
    setTimeout(() => {
      document.querySelectorAll('.st').forEach((st) => {
        const dots = st.querySelectorAll('[data-stgo]');
        if (dots.length) dots[dots.length - 1].click();
      });
    }, 1200);
    setTimeout(() => { window.__VL_EXPORT_READY = true; }, 2600);
  } else {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (document.querySelector('#stream .qa, #stream .empty') || Date.now() - t0 > 9000) {
        clearInterval(timer);
        setTimeout(() => { window.__VL_EXPORT_READY = true; }, 700);
      }
    }, 300);
  }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // 顶栏「工具」菜单（放在 #btn-map 后面，不动原有按钮结构）
  function mountHeaderTools() {
    if ($('btn-vl-tools') || !$('btn-map')) return;
    const wrap = document.createElement('div');
    wrap.className = 'vl-wrap';
    wrap.innerHTML = '<button type="button" class="btn" id="btn-vl-tools" title="导出、加入复习、模型设置" aria-label="工具菜单"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="display:block"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>' +
      '<div class="vl-menu" id="vl-menu" hidden>' +
      '<button type="button" data-act="md">导出 Markdown <span class="sub">.md</span></button>' +
      '<button type="button" data-act="pdf">导出 PDF <span class="sub">矢量文档</span></button>' +
      '<button type="button" data-act="png">导出高清长图 <span class="sub">.png</span></button>' +
      '<div class="sep"></div>' +
      '<button type="button" data-act="review-add">把这一页的问答加入复习</button>' +
      '<button type="button" data-act="style">界面与风格设置 <span class="sub">主题皮肤</span></button>' +
      '<button type="button" data-act="models">模型 API 设置 <span class="sub">多云端接口</span></button>' +
      '</div>';
    $('btn-map').insertAdjacentElement('afterend', wrap);

    const menu = $('vl-menu');
    $('btn-vl-tools').addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) menu.hidden = true; });
    menu.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      menu.hidden = true;
      const act = b.dataset.act;
      if (act === 'style') { window.VLSettingsModal && window.VLSettingsModal.open('style'); return; }
      if (act === 'models') { window.VLModelsModal && window.VLModelsModal.open(); return; }
      if (act === 'review-add') {
        const ids = [...document.querySelectorAll('#main .qa[data-qa]')].filter((el) => !el.classList.contains('lesson')).map((el) => el.dataset.qa);
        if (!ids.length) { toast('这一页还没有已完成的问答可加入复习。'); return; }
        try {
          const r = await fetch('/api/review-add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: topicSlug, qaIds: ids }) });
          const j = await r.json();
          toast(j.added ? `已把 ${j.added} 条问答加入复习计划，回首页复习日历可见` : '这些问答已经在复习计划里了');
        } catch { toast('加入复习失败，请重试。'); }
        return;
      }
      toast(act === 'md' ? '正在生成 Markdown…' : '正在用浏览器排版生成' + (act === 'pdf' ? ' PDF' : '高清长图') + '，长文档可能要十几秒…');
      b.disabled = true;
      try {
        const r = await fetch(base + 'api/export?format=' + encodeURIComponent(act));
        if (!r.ok) {
          let msg = '导出失败';
          try { msg = (await r.json()).message || msg; } catch { /* ignore */ }
          throw new Error(msg);
        }
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const cd = r.headers.get('content-disposition') || '';
        const m = cd.match(/filename\*=UTF-8''([^;]+)/i);
        a.download = m ? decodeURIComponent(m[1]) : `学习导出.${act}`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        toast('已开始下载');
      } catch (e2) {
        toast('导出失败：' + (e2.message || '请重试'));
      } finally { b.disabled = false; }
    });
  }

  // 输入框上方：快速模式开关 + 当前模型胶囊
  function mountComposerTools() {
    const row = document.querySelector('.composer-in .ask-row');
    if (!row) return;
    document.querySelectorAll('.vl-model-bar, .vl-inbox-bar').forEach((el) => el.remove());
    const KEY_SEL = 'vl:' + topicSlug + ':modelSel';
    const getSel = () => { try { return JSON.parse(localStorage.getItem(KEY_SEL) || 'null'); } catch { return null; } };
    const setSel = (v) => { try { localStorage.setItem(KEY_SEL, JSON.stringify(v)); } catch { /* ignore */ } };

    const bar = document.createElement('div');
    bar.className = 'vl-inbox-bar';
    bar.innerHTML =
      '<div class="vl-in-left"><button type="button" class="vl-gear-btn" id="vl-model-cfg-btn" title="模型 API 与在线型号设置" aria-label="模型设置"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button></div>' +
      '<div class="vl-in-right"><select class="vl-model-sel" id="vl-model-sel" title="选择本次回答模型" aria-label="选择本次回答模型"></select></div>';
    row.appendChild(bar);
    const rightGroup = bar.querySelector('.vl-in-right');
    const selEl = $('vl-model-sel');
    if ($('btn-stop')) rightGroup.appendChild($('btn-stop'));
    if ($('btn-send')) rightGroup.appendChild($('btn-send'));

    let measureCtx = null;
    function fitSelectWidth() {
      if (!measureCtx) { const c = document.createElement('canvas'); measureCtx = c.getContext('2d'); }
      const st = getComputedStyle(selEl);
      measureCtx.font = (st.fontWeight || '600') + ' ' + st.fontSize + ' ' + st.fontFamily;
      const txt = selEl.options[selEl.selectedIndex]?.textContent || '';
      const maxW = Math.round(window.innerWidth * 0.62);
      selEl.style.width = Math.min(maxW, Math.ceil(measureCtx.measureText(txt).width) + 36) + 'px';
    }
    selEl.addEventListener('change', () => { setSel(selEl.value); fitSelectWidth(); });
    $('vl-model-cfg-btn').addEventListener('click', () => window.VLModelsModal && window.VLModelsModal.open());

    const shortName = (label, id) => {
      const s = String(label || '');
      const m = s.match(/（([^（）]+)）/) || s.match(/\(([^()]+)\)\s*$/);
      return (m && m[1] ? m[1].trim() : '') || String(id || s).trim();
    };
    function rebuildOptions(j) {
      const cur = getSel();
      const opts = [];
      for (const p of (j.profiles || [])) {
        const om = Array.isArray(p.onlineModels) ? p.onlineModels.filter((m) => m && m.id) : [];
        if (om.length) {
          for (const m of om) {
            const val = p.id + '::' + m.id;
            opts.push(`<option value="${esc(val)}" title="${esc(p.name)} · ${esc(m.label)}">${esc(shortName(m.label, m.id))}</option>`);
          }
        } else {
          const mLabel = p.model || (p.protocol === 'cli' ? 'k3' : '未设型号');
          opts.push(`<option value="${esc(p.id)}" title="${esc(p.name)} · ${esc(mLabel)}">${esc(mLabel)}</option>`);
        }
      }
      opts.push('<option value="auto">自动分流</option>');
      selEl.innerHTML = opts.join('');
      const values = new Set(opts.length ? [...selEl.options].map((o) => o.value) : []);
      if (cur && values.has(cur)) selEl.value = cur;
      else {
        // 默认选精绘主模型对应的当前型号选项，显示文字与在线列表 label 完全一致
        const mainP = (j.profiles || []).find((p) => p.name === j.activeMainName) || (j.profiles || [])[0];
        const target = mainP && Array.isArray(mainP.onlineModels) && mainP.onlineModels.some((m) => m.id === mainP.model)
          ? mainP.id + '::' + mainP.model
          : (mainP ? mainP.id : 'auto');
        selEl.value = values.has(target) ? target : 'auto';
        setSel(selEl.value);
      }
      fitSelectWidth();
    }

    fetch('/api/models', { cache: 'no-store' }).then((r) => r.json()).then(rebuildOptions).catch(() => {});
    window.addEventListener('vl-models-updated', (e) => rebuildOptions(e.detail));
  }

  // 复述页复习评分条
  function mountReviewDock() {
    const head = document.querySelector('#main .rt-head[data-source-qa]');
    if (!head) return;
    const srcQa = head.dataset.sourceQa;
    if (document.querySelector('.vl-review-dock[data-for="' + CSS.escape(srcQa) + '"]')) return;
    document.querySelectorAll('.vl-review-dock').forEach((el) => el.remove());
    let queueLen = 0;
    try { queueLen = (JSON.parse(sessionStorage.getItem('vl:reviewQueue') || '[]') || []).length; } catch { /* ignore */ }

    const dock = document.createElement('div');
    dock.className = 'vl-review-dock';
    dock.dataset.for = srcQa;
    dock.innerHTML = '<div class="vl-rev-top"><span>看完这页复述后，给自己的掌握程度打个分：</span>' + (queueLen ? `<span>队列里还有 ${queueLen} 题</span>` : '') + '</div>' +
      '<div class="ops"><button type="button" data-grade="again">没记住</button><button type="button" data-grade="hard">有点模糊</button><button type="button" data-grade="good">记住了</button></div>';
    head.insertAdjacentElement('afterend', dock);

    dock.querySelectorAll('button[data-grade]').forEach((btn) => btn.addEventListener('click', async () => {
      dock.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const r = await fetch('/api/review-grade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: topicSlug + ':' + srcQa, grade: btn.dataset.grade }) });
        const j = await r.json();
        const label = btn.textContent;
        dock.innerHTML = `<div class="done-msg">✓ 已标记「${label}」，系统会按遗忘曲线自动安排下次复习。</div><div class="ops" style="margin-top:8px"></div>`;
        const nextBtn = document.createElement('button');
        let next = null;
        try { const q = JSON.parse(sessionStorage.getItem('vl:reviewQueue') || '[]'); next = q.shift(); sessionStorage.setItem('vl:reviewQueue', JSON.stringify(q)); } catch { /* ignore */ }
        if (next) {
          nextBtn.textContent = '下一道复习题 →';
          nextBtn.addEventListener('click', () => { location.href = '/' + encodeURIComponent(next.slug) + '/#review=' + encodeURIComponent(next.qa); });
          dock.querySelector('.ops').appendChild(nextBtn);
          setTimeout(() => { location.href = '/' + encodeURIComponent(next.slug) + '/#review=' + encodeURIComponent(next.qa); }, 1100);
        } else {
          try { sessionStorage.removeItem('vl:reviewQueue'); } catch { /* ignore */ }
          const homeBtn = document.createElement('button');
          homeBtn.textContent = '复习完成，返回复习日历';
          homeBtn.addEventListener('click', () => { location.href = '/#review'; });
          dock.querySelector('.ops').appendChild(homeBtn);
          toast('本轮复习完成！');
        }
      } catch {
        toast('评分保存失败，请再点一次。');
        dock.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      }
    }));
  }

  mountHeaderTools();
  mountComposerTools();
  mountReviewDock();
  let debounce = 0;
  const mo = new MutationObserver(() => {
    clearTimeout(debounce);
    debounce = setTimeout(mountReviewDock, 200);
  });
  const stream = $('stream');
  if (stream) mo.observe(stream, { childList: true, subtree: true });
})();
