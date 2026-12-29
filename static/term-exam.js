// AI 术语考试前端模块：考试、跨设备草稿、词库上传、定时提醒。数据全部读写服务端。
(() => {
  'use strict';
  if (window.VLTermExam) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dateText = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };

  let openFlag = false;
  let tab = 'exam';
  let state = null;
  let bank = null;
  let termQuery = '';
  let mistakesOnly = false;
  let examDirty = false;
  let submitting = false;
  let editRev = 0;
  let draftTimer = 0;
  let pollBusy = false;
  let stateLoadSeq = 0, stateRev = 0;
  let searchTimer = 0;
  let redrawArm = false, redrawTimer = 0;
  let historyMonth = '', historyData = null, historyDetail = null, selectedHistoryDay = '';
  let historySeq = 0;
  let reviewData = null, reviewMode = 'list', reviewShowAll = false;
  const revealedCards = new Set();
  const reviewEditing = new Map();
  let reviewEditSaving = false;
  let reviewQuery = '', reviewSearch = '', reviewSearchTimer = 0, reviewSeq = 0;
  const armedDeletes = new Map();
  let dueBar = null;

  function toast(msg, isErr = false) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('te-toast-error', !!isErr);
    t.hidden = false;
    clearTimeout(toast._teTimer);
    toast._teTimer = setTimeout(() => { t.hidden = true; t.classList.remove('te-toast-error'); }, isErr ? 4200 : 2800);
  }

  async function api(url, body, method = 'POST') {
    const opt = body === undefined && method === 'GET'
      ? { method: 'GET', credentials: 'same-origin', cache: 'no-store' }
      : { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) };
    let r;
    try { r = await fetch(url, opt); } catch { throw new Error('网络连接中断，请检查网络后重试'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const known = { too_large: '文件过大（请压缩图片或文档后重试）', origin: '页面已过期，请刷新页面后重试', auth_required: '登录状态已失效，请刷新页面重新输入访问密码', type: '上传格式不正确' };
      throw new Error(j.error && known[j.error] ? known[j.error] : (j.message || j.error || ('请求失败（HTTP ' + r.status + '）')));
    }
    return j;
  }

  function showDom() {
    $('hero').hidden = true;
    $('main-view').hidden = true;
    $('course-view').hidden = true;
    $('models-view').hidden = true;
    $('term-exam-view').hidden = false;
    openFlag = true;
    document.title = 'AI 术语考试 · Vibe Learning';
  }

  function notifyClosed() {
    if (openFlag && examDirty) saveDraftNow();
    openFlag = false;
    clearTimeout(draftTimer);
    if ($('term-exam-view')) $('term-exam-view').hidden = true;
  }

  async function open(pushHash = true) {
    showDom();
    window.scrollTo({ top: 0 });
    if (pushHash && location.hash !== '#term-exam') {
      try { history.pushState(history.state, '', '/#term-exam'); } catch { /* ignore */ }
    }
    await Promise.allSettled([loadState(true), loadBank(true)]);
    updateBar();
  }

  function switchTab(next) {
    const target = ['bank', 'history', 'review'].includes(next) ? next : 'exam';
    if (tab === 'exam' && target !== 'exam' && !submitting && state?.exam && !state.exam.submitted) {
      const currentDraft = readDraftAnswers();
      saveDraftNow();
      state.exam.draft = currentDraft;
    }
    tab = target;
    document.querySelectorAll('[data-te-tab]').forEach((b) => b.classList.toggle('on', b.dataset.teTab === tab));
    $('te-exam-pane').hidden = tab !== 'exam';
    $('te-bank-pane').hidden = tab !== 'bank';
    const rp = $('te-review-pane');
    if (rp) rp.hidden = tab !== 'review';
    const hp = $('te-history-pane');
    if (hp) hp.hidden = tab !== 'history';
    if (tab === 'bank') loadBank(true);
    else if (tab === 'history') loadHistory(historyMonth || undefined).catch((e) => toast(e.message, true));
    else if (tab === 'review') loadReview().catch((e) => toast(e.message, true));
    else renderExam();
  }

  function renderSummary() {
    if (!state) return;
    const box = $('te-stats');
    if (!box) return;
    const ex = state.exam;
    const examText = ex?.submitted ? `${ex.score} 分` : ex ? '答题中' : state.readyCount ? '可开始' : '待上传词库';
    const timeText = `${state.settings.time}${state.settings.reminderEnabled ? '' : '（关）'}`;
    box.innerHTML =
      `<div class="te-stat"><b>${esc(examText)}</b><span>今日考试状态${ex ? ' · ' + ex.count + ' 题' : ''}</span></div>` +
      `<div class="te-stat"><b>${state.readyCount}</b><span>可抽考词条${state.pendingCount ? ` · ${state.pendingCount} 个待补全` : ''}</span></div>` +
      `<div class="te-stat"><b>${state.fileCount}</b><span>已归档词库文件</span></div>` +
      `<div class="te-stat"><b>${esc(timeText)}</b><span>每日考试时间（服务器时间）</span></div>`;
    const sub = $('te-head-sub');
    if (sub) sub.textContent = `每天从你上传的词库随机抽查最多 10 个英文代号，写出英文全称和释义。当前服务器时间 ${state.serverTime}，词库、成绩和答题草稿保存在服务端，公司登录同一网站即可同步使用。`;
  }

  function settingsCardHtml() {
    const s = state?.settings || { time: '20:00', reminderEnabled: true };
    return `<div class="te-card"><h3>每天定时考试与提醒</h3>` +
      `<p class="te-muted">到点且当天考试未交卷时，网站会给你提醒；提前交卷也可以。浏览器完全关闭时无法弹窗，但下次打开网站会立即提示今天还没考。</p>` +
      `<div class="te-settings-row"><label>每天考试时间<input class="te-setting-input" type="time" id="te-schedule-time" value="${esc(s.time)}"></label>` +
      `<label style="display:flex;align-items:center;gap:7px;padding-bottom:11px"><input type="checkbox" id="te-remind-enabled" style="width:auto;margin:0" ${s.reminderEnabled ? 'checked' : ''}> 启用每日提醒</label>` +
      `<button type="button" class="btn-primary te-btn" data-te-action="save-settings">保存时间</button>` +
      `<button type="button" class="btn-ghost te-btn" data-te-action="enable-notify">开启桌面通知</button></div></div>`;
  }

  function revEditFormHtml(item) {
    const key = String(item.code || '').toUpperCase();
    const d = reviewEditing.get(key) || { fullName: item.fullName || '', meaning: item.meaning || '' };
    return `<div class="te-rev-edit"><label>英文全称（改正后）<input type="text" data-te-rev-edit="full" data-code="${esc(item.code)}" maxlength="240" value="${esc(d.fullName)}" ${reviewEditSaving ? 'disabled' : ''}></label>` +
      `<label>中文释义（改正后）<textarea data-te-rev-edit="mean" data-code="${esc(item.code)}" maxlength="1000" ${reviewEditSaving ? 'disabled' : ''}>${esc(d.meaning)}</textarea></label>` +
      `<div class="te-rev-edit-ops"><button type="button" class="btn-primary te-btn" data-te-action="save-rev-item" data-code="${esc(item.code)}" ${reviewEditSaving ? 'disabled' : ''}>${reviewEditSaving ? '保存中…' : '保存并并入词库'}</button>` +
      `<button type="button" class="btn-ghost te-btn" data-te-action="cancel-rev-item" data-code="${esc(item.code)}" ${reviewEditSaving ? 'disabled' : ''}>取消</button></div>` +
      `<p class="te-muted" style="margin:0">写进服务端词库；今天未交卷的试卷会同步用新答案判卷，已交卷的历史成绩不变。</p></div>`;
  }

  function revCardHtml(item, idx, keyPrefix) {
    const eKey = String(item.code || '').toUpperCase();
    const editBtn = `<button type="button" class="te-small-btn" data-te-action="edit-rev-item" data-code="${esc(item.code)}">修改答案</button>`;
    const head = (pill) => `<div class="te-rev-head"><div><span class="te-qno">#${String(idx + 1).padStart(2, '0')}</span><span class="te-rev-code">${esc(item.code)}</span></div><div class="te-rev-head-ops">${editBtn}${pill}</div></div>`;
    if (reviewEditing.has(eKey)) return `<div class="te-rev-card answered">${head('<span class="te-status-pill warn">修改中</span>')}${revEditFormHtml(item)}</div>`;
    const show = reviewShowAll || reviewMode === 'list' || revealedCards.has(keyPrefix + idx);
    const body = show
      ? `<div class="te-rev-ans"><div class="te-rev-full">${esc(item.fullName)}</div><div class="te-rev-mean">${esc(item.meaning)}</div></div>` +
        (reviewMode === 'flash' && !reviewShowAll ? `<div><button type="button" class="te-small-btn" data-te-action="hide-card" data-idx="${idx}" data-prefix="${keyPrefix}">遮住答案</button></div>` : '')
      : `<button type="button" class="te-rev-masked" data-te-action="reveal-card" data-idx="${idx}" data-prefix="${keyPrefix}">点击显示英文全称与释义</button>`;
    return `<div class="te-rev-card${show ? ' answered' : ''}">${head(`<span class="te-status-pill ${show ? 'ok' : ''}">${show ? '已显示答案' : '先默想再翻答案'}</span>`)}${body}</div>`;
  }

  function renderReviewResults() {
    const box = $('te-review-results');
    if (!box || !reviewData) return;
    const all = reviewData.terms || [];
    const q = reviewQuery.toLowerCase();
    const matched = q ? all.filter((t) => t.code.toLowerCase().includes(q) || t.fullName.toLowerCase().includes(q) || t.meaning.toLowerCase().includes(q)) : all.slice(0, 30);
    const note = $('te-review-count');
    if (note) note.textContent = reviewQuery ? `找到 ${matched.length} 个匹配词条（最多显示 200 个）` : `词库可考词条共 ${all.length} 个，默认显示前 ${Math.min(30, all.length)} 个，可在上方输入关键词搜索`;
    box.innerHTML = matched.length
      ? matched.map((t) => {
        const eKey = String(t.code || '').toUpperCase();
        const editBtn = `<button type="button" class="te-small-btn" data-te-action="edit-rev-item" data-code="${esc(t.code)}">修改答案</button>`;
        if (reviewEditing.has(eKey)) return `<div class="te-rev-card answered"><div class="te-rev-head"><span class="te-rev-code" style="font-size:19px">${esc(t.code)}</span><span class="te-status-pill warn">修改中</span></div>${revEditFormHtml(t)}</div>`;
        return `<div class="te-rev-card answered" style="gap:8px;padding:15px 17px"><div class="te-rev-head"><span class="te-rev-code" style="font-size:19px">${esc(t.code)}</span><div class="te-rev-head-ops">${editBtn}</div></div><div class="te-rev-ans" style="border-top:0;padding-top:0"><div class="te-rev-full">${esc(t.fullName)}</div><div class="te-rev-mean">${esc(t.meaning)}</div></div></div>`;
      }).join('')
      : '<div class="te-card" style="margin-bottom:0">没有匹配的词条。</div>';
  }

  function renderReview() {
    const pane = $('te-review-pane');
    if (!pane) return;
    if (!reviewData) { pane.innerHTML = '<div class="te-card">正在读取复习试卷…</div>'; return; }
    const paper = reviewData.paper;
    const badge = !paper.started ? '<span class="te-status-pill warn">今日未开考 · 复习预览</span>'
      : paper.submitted ? '<span class="te-status-pill ok">今日已交卷 · 答案巩固</span>' : '<span class="te-status-pill warn">今日试卷进行中</span>';
    const desc = !paper.started
      ? `下面这 ${paper.count} 个词就是开考后会抽到的今日试卷。先看熟英文全称和释义，再点开始考试——正式考的就是这套题。`
      : paper.submitted
        ? `今日试卷已交卷，下面是这 ${paper.count} 道题的参考答案与释义，方便对照巩固。`
        : `这是你今天正在进行中的试卷（共 ${paper.count} 题）。可以先看这里的标准答案复习，再回去作答，已填写的草稿都会保留。`;
    const mainBtn = !paper.started
      ? '<button type="button" class="btn-primary te-btn" data-te-action="review-start" data-id="primary">复习好了，开始今日考试（考这套题）</button>'
      : '<button type="button" class="btn-primary te-btn" data-te-action="go-exam">返回每日考试</button>';

    pane.innerHTML = `<div class="te-card"><div class="te-review-bar"><div>${badge}<h2 style="margin:12px 0 6px">今日试卷复习栏</h2><p style="margin:0">${desc}</p></div>` +
      `<div class="te-ops" style="margin-top:0"><div class="seg"><button type="button" data-te-action="review-mode" data-mode="list" class="${reviewMode === 'list' ? 'on' : ''}">答案列表</button><button type="button" data-te-action="review-mode" data-mode="flash" class="${reviewMode === 'flash' ? 'on' : ''}">闪卡自测</button></div>` +
      (!paper.started ? '<button type="button" class="btn-ghost te-btn" data-te-action="review-shuffle">换一套复习题</button>' : '') + '</div></div>' +
      (reviewMode === 'flash' ? `<div class="te-ops" style="margin:0 0 14px"><button type="button" class="te-small-btn" data-te-action="review-reveal-all">${reviewShowAll ? '全部遮住答案' : '全部显示答案'}</button><span class="te-muted">已翻开 ${paper.items.filter((_, i) => reviewShowAll || revealedCards.has('p' + i)).length} / ${paper.count} 张</span></div>` : '') +
      `<div class="te-review-grid">${paper.items.map((t, i) => revCardHtml(t, i, 'p')).join('') || '<p class="te-muted">暂无可复习词条。</p>'}</div>` +
      `<div class="te-ops" style="margin-top:18px">${mainBtn}<button type="button" class="btn-ghost te-btn" data-te-action="go-bank">管理 / 上传词库</button></div></div>` +
      `<div class="te-card"><h2>词库自由复习</h2><div class="te-rev-search"><input type="search" id="te-review-q" placeholder="搜索代号、英文全称或中文释义…" value="${esc(reviewSearch)}" autocomplete="off"></div><p class="te-muted" id="te-review-count" style="margin:10px 0 12px"></p><div class="te-review-grid" id="te-review-results"></div></div>`;
    renderReviewResults();
  }

  async function loadReview() {
    const seq = ++reviewSeq;
    const j = await api('/api/term-exam/review?all=1', undefined, 'GET');
    if (seq !== reviewSeq) return j;
    reviewData = j;
    if (openFlag && tab === 'review') renderReview();
    return j;
  }

  function renderExam() {
    const pane = $('te-exam-pane');
    if (!pane) return;
    if (!state) { pane.innerHTML = '<div class="te-card">正在读取今日考试…</div>'; return; }
    const ex = state.exam;
    let html = '';
    if (!ex) {
      const enough = state.readyCount > 0;
      html += `<div class="te-card"><span class="te-status-pill ${state.due ? 'warn' : ''}">${state.due ? '已到今日考试时间' : '今日未开考'}</span>` +
        `<h2 style="margin-top:12px">每日 AI 专有名词抽查</h2>` +
        `<p>题目只给英文代号，你填写英文全称和中文释义。词库满 10 个后每次随机抽 10 个；不足 10 个时先按现有可用词条开考。每天同一套题，家里和公司看到的是同一份。</p>` +
        (state.pendingCount ? `<p class="te-status-pill warn">另有 ${state.pendingCount} 个词条正在等待补全全称/释义，暂不计入本次抽题</p>` : '') +
        `<p class="te-muted">建议先去「复习试卷」看一遍今天要考的代号和标准答案，复习完再开考，考的就是刚复习过的那套题。</p>` +
        `<div class="te-ops"><button type="button" class="btn-primary te-btn" data-te-action="go-review" ${enough ? '' : 'disabled'}>先复习试卷答案</button>` +
        `<button type="button" class="btn-ghost te-btn" data-te-action="start-exam" ${enough ? '' : 'disabled'}>直接开始考试</button>` +
        `<button type="button" class="btn-ghost te-btn" data-te-action="go-bank">${enough ? '管理词库 / 上传' : '先上传词库'}</button></div></div>`;
    } else if (!ex.submitted) {
      const draft = ex.draft || [];
      html += `<div class="te-card"><span class="te-status-pill warn">今日考试进行中</span><h2 style="margin-top:12px">根据代号写全称与释义</h2>` +
        `<p class="te-muted">${esc(ex.day)} 试卷 · 共 ${ex.count} 题 · 输入内容会自动保存到服务器草稿，换设备可继续作答。提交后由 AI 语义判卷，同义改写也算对。</p>` +
        `<div class="te-ops" style="margin:0 0 16px"><button type="button" class="btn-ghost te-btn" data-te-action="go-review">去「复习试卷」看本题答案</button></div>` +
        `<form id="te-paper"><div>` +
        ex.questions.map((q, i) => `<div class="te-qcard"><div class="te-qcard-head"><div><span class="te-qno">#${String(i + 1).padStart(2, '0')}</span><span class="te-qcode">${esc(q.code)}</span></div><span class="te-muted">写出英文全称 + 释义</span></div>` +
          `<div class="te-ans-grid"><div class="te-field"><label for="te-full-${i}">英文全称</label><input id="te-full-${i}" data-te-ans="${i}" data-te-field="full" maxlength="240" autocomplete="off" placeholder="例如：Large Language Model" value="${esc(draft[i]?.full || '')}" ${submitting ? 'disabled' : ''}></div>` +
          `<div class="te-field"><label for="te-mean-${i}">释义</label><textarea id="te-mean-${i}" data-te-ans="${i}" data-te-field="meaning" maxlength="1000" placeholder="用中文说明它是什么、解决什么问题…" ${submitting ? 'disabled' : ''}>${esc(draft[i]?.meaning || '')}</textarea></div></div></div>`).join('') +
        `</div><div class="te-card" style="margin-top:16px"><div class="te-ops" style="margin-top:0"><button type="submit" class="btn-primary te-btn" ${submitting ? 'disabled' : ''}>${submitting ? 'AI 语义判卷中…' : '提交今日试卷'}</button>` +
        `<button type="button" class="btn-ghost te-btn" data-te-action="redraw-exam" ${submitting ? 'disabled' : ''}>${redrawArm ? '再点一次确认换题' : '未交卷前重新随机抽题'}</button>` +
        `<span class="te-muted" id="te-draft-status">${submitting ? 'AI 正在按意思逐题判卷，通常需要十几秒，请勿关闭或重复提交…' : '草稿自动保存在服务端'}</span></div></div></form></div>`;
    } else {
      const qs = mistakesOnly ? ex.questions.filter((q) => !q.ok) : ex.questions;
      const okCount = ex.questions.filter((q) => q.ok).length;
      const isAiGrading = ex.gradingMode === 'ai';
      const gradingBanner = isAiGrading
        ? `<div class="te-muted" style="margin-top:8px">本次由 <b>AI 语义判卷</b>：同义改写、大白话和常见等价全称均已按意思核对。</div>`
        : `<div class="te-status-pill warn" style="margin-top:12px">${esc(ex.gradingMode === 'local-fallback' ? (ex.gradingMessage || 'AI 暂不可用，本次按本地要点规则兜底评分') : '本次按本地要点规则评分')}</div>`;
      html += `<div class="te-card"><span class="te-status-pill ok">今日已交卷</span><div class="te-score-box" style="margin-top:16px"><div class="te-score-num">${esc(ex.score)}</div><div><h2 style="margin:0 0 4px">今日得分 · 完全答对 ${okCount}/${ex.count} 题</h2><p class="te-muted" style="margin:0">交卷时间 ${esc(dateText(ex.submittedAt))} · 明天到设定时间后再随机抽新一轮</p>${gradingBanner}</div></div>` +
        `<div class="te-ops"><button type="button" class="btn-ghost te-btn" data-te-action="toggle-mistakes">${mistakesOnly ? '显示全部题目' : '只看需巩固题目'}</button><button type="button" class="btn-ghost te-btn" data-te-action="go-bank">查看词库</button></div></div>`;
      html += qs.map((q) => {
        const i = ex.questions.indexOf(q);
        const meaningLabel = isAiGrading ? `你的释义（AI 语义得分 ${q.meaningRatio}%）` : `你的释义（要点覆盖参考值 ${q.meaningRatio}%）`;
        const commentHtml = q.comment ? `<div style="margin-top:7px"><b>AI 点评：</b>${esc(q.comment)}</div>` : '';
        const tipText = isAiGrading
          ? '判分说明：AI 按语义核对，同义表达算对。释义语义得分达到 60% 且英文全称判断通过，本题记为回答正确。'
          : '判分说明：本次为本地兜底评分，英文全称忽略大小写与空格/连字符，中文释义按参考要点覆盖程度评分。';
        return `<div class="te-qcard"><div class="te-qcard-head"><div><span class="te-qno">#${String(i + 1).padStart(2, '0')}</span><span class="te-qcode">${esc(q.code)}</span></div><span class="${q.ok ? 'te-right' : 'te-wrong'}">${q.ok ? '回答正确' : '需要巩固'} · ${q.itemScore} 分</span></div>` +
          `<div class="te-ans-grid"><div class="te-field"><label>你的英文全称 ${q.fullOk ? '✓' : '✕'}</label><input readonly value="${esc(q.fullInput || '（未作答）')}"></div>` +
          `<div class="te-field"><label>${meaningLabel}</label><textarea readonly>${esc(q.meaningInput || '（未作答）')}</textarea></div></div>` +
          `<div class="te-ref"><div><b>参考全称：</b>${esc(q.fullName)}</div><div><b>参考释义：</b>${esc(q.meaning)}</div>${commentHtml}<div class="te-muted" style="margin-top:5px">${tipText}</div></div></div>`;
      }).join('') || '<div class="te-card">没有错题，全部答对！</div>';
    }
    pane.innerHTML = html + settingsCardHtml();
  }

  function ensureBankLayout() {
    const pane = $('te-bank-pane');
    if (!pane || pane.dataset.ready === '1') return;
    pane.dataset.ready = '1';
    pane.innerHTML = `<div class="te-grid-2"><div class="te-card" style="margin-bottom:0"><h2>上传专有名词词库</h2>` +
      `<p>支持 PDF（含扫描版 OCR）、Word（<b>docx、doc</b>）、PPT（<b>pptx</b>）、Excel（<b>xlsx、xls、xlsb</b>）、<b>ods、odt、csv、tsv、txt、md、html、rtf、json</b> 和图片 <b>png、jpg、webp</b>。表头或排版不标准也会智能识别；只有代号时自动补全全称和释义。</p>` +
      `<div class="te-drop" id="te-drop" tabindex="0" role="button" aria-label="选择或拖入词库文件"><b>点击选择文件，或把文件/图片拖到这里</b><span>可多选 · PDF/Office 文档≤20MB · 其他文档≤4MB · 图片≤8MB · 同名文件会替换旧版本</span></div>` +
      `<input type="file" id="te-file-input" accept=".pdf,.doc,.docx,.pptx,.xlsx,.xls,.xlsb,.ods,.odt,.odp,.csv,.tsv,.txt,.md,.html,.htm,.rtf,.json,.png,.jpg,.jpeg,.webp" multiple hidden>` +
      `<div class="te-ops"><button type="button" class="btn-ghost te-btn" data-te-action="template">下载 CSV 导入模板</button><button type="button" class="btn-ghost te-btn" data-te-action="fill-all">补全缺失释义</button></div>` +
      `<p class="te-muted" id="te-upload-note" style="margin-top:12px;margin-bottom:0">文件本体和词条都会保存到服务端，你在公司上传后，家里的电脑也会立即看到。</p></div>` +
      `<div class="te-card" style="margin-bottom:0"><h3>上传格式示例</h3><p>第一行可以是表头「代号、英文全称、释义」，也可以不写表头直接按三列填写：</p><pre style="font:12px/1.7 var(--f-mono);white-space:pre-wrap;background:var(--surface-2);padding:12px;border-radius:10px">LLM, Large Language Model, 大语言模型，根据上下文生成文本\nRAG, Retrieval-Augmented Generation, 检索增强生成，先查资料再生成答案\nGPU, Graphics Processing Unit, 图形处理器，擅长并行计算</pre>` +
      `<p class="te-muted">只有代号时每行写一个即可（例如 LLM）。若文件带有全称或释义，会优先使用文件内容；只补缺失的部分。</p></div></div>` +
      `<div class="te-card"><h2>已上传的词库文件</h2><p class="te-muted">删除文件只会把只属于该文件的词条移出词库；其他文件也包含的词条和已生成试卷不受影响。</p><div class="te-file-list" id="te-file-list"></div></div>` +
      `<div class="te-card"><div class="te-term-tools"><h2 style="margin:0">当前词库词条</h2><input type="search" id="te-term-q" placeholder="搜索代号、全称或释义…"></div><p class="te-muted" id="te-term-count-note"></p><div class="te-table-wrap"><table class="te-table"><thead><tr><th>代号</th><th>英文全称</th><th>释义</th><th>操作</th></tr></thead><tbody id="te-term-list"></tbody></table></div></div>`;
    $('te-term-q').value = termQuery;
  }

  function renderBank() {
    if (!bank) return;
    ensureBankLayout();
    renderSummary();
    const note = $('te-upload-note');
    if (note && !note.dataset.busy) {
      const f = bank.fill || {};
      note.textContent = f.running ? (f.message || 'AI 正在后台补全词条释义…') : (f.error ? ('上次补全提示：' + f.error) : '文件本体和词条都会保存到服务端，你在公司上传后，家里的电脑也会立即看到。');
      note.classList.toggle('te-toast-error', !f.running && !!f.error);
    }
    const files = bank.files || [];
    $('te-file-list').innerHTML = files.map((f) => {
      const filling = bank.fill?.running && bank.fill.current === f.id;
      return `<div class="te-file-item"><div class="te-file-main"><b>${esc(f.name)}</b><span>${f.total} 个词条 · ${f.ready} 个可考${f.pending ? ' · ' + f.pending + ' 个待补全' : ''}${f.skipped ? ' · ' + f.skipped + ' 行跳过' : ''} · 上传于 ${esc(dateText(f.createdAt))}</span>${f.message ? `<div class="te-muted" style="margin-top:3px">${esc(f.message)}</div>` : ''}</div>` +
        `<div class="te-file-ops">${filling ? '<span class="te-status-pill warn">AI 补全中</span>' : f.pending ? `<button type="button" class="te-small-btn" data-te-action="fill-file" data-id="${esc(f.id)}">补全 ${f.pending} 个</button>` : '<span class="te-status-pill ok">已就绪</span>'}` +
        `<a class="te-small-btn" href="${esc(f.downloadUrl)}" style="${f.downloadUrl ? '' : 'display:none'}" ${f.downloadUrl ? '' : 'aria-hidden="true" tabindex="-1"'}>下载原文件</a><button type="button" class="te-small-btn ${isArmed('f:' + f.id) ? 'arm' : 'danger'}" data-te-action="del-file" data-id="${esc(f.id)}">${isArmed('f:' + f.id) ? '再点一次确认' : '删除'}</button></div></div>`;
    }).join('') || '<div class="te-muted">还没有上传词库文件。可以先下载模板，填好后上传。</div>';

    const terms = bank.terms || [];
    $('te-term-count-note').textContent = `显示 ${terms.length} 个词条（词库可考 ${bank.readyCount} 个，待补全 ${bank.pendingCount} 个）${bank.pendingCount ? ' · 缺少内容的词条可直接在右侧填写保存' : ''}`;
    $('te-term-list').innerHTML = terms.map((t) => {
      const key = 't:' + t.id;
      const mainCols = t.ready
        ? `<td>${esc(t.fullName)}</td><td>${esc(t.meaning)}${t.source ? `<div class="te-muted" style="margin-top:3px">来源：${esc(t.source)}</div>` : ''}</td>`
        : `<td><input class="te-mini-input" data-te-edit="full" placeholder="补写英文全称" value="${esc(t.fullName)}" aria-label="${esc(t.code)} 英文全称"></td><td><input class="te-mini-input" data-te-edit="meaning" placeholder="补写中文释义" value="${esc(t.meaning)}" aria-label="${esc(t.code)} 释义"></td>`;
      return `<tr data-te-term-row="${t.id}"><td>${esc(t.code)}</td>${mainCols}<td><div class="te-file-ops">${t.ready ? '' : `<button type="button" class="te-small-btn" data-te-action="save-term" data-id="${t.id}">保存</button>`}<button type="button" class="te-small-btn ${isArmed(key) ? 'arm' : 'danger'}" data-te-action="del-term" data-id="${t.id}">${isArmed(key) ? '确认删除' : '移除'}</button></div></td></tr>`;
    }).join('') || '<tr><td colspan="4" class="te-muted">没有匹配的词条。</td></tr>';
  }

  function isArmed(key) { return (armedDeletes.get(key) || 0) > Date.now(); }
  function arm(key) { armedDeletes.set(key, Date.now() + 5000); }

  async function loadState(render = true) {
    const seq = ++stateLoadSeq, rev = stateRev;
    const j = await api('/api/term-exam', undefined, 'GET');
    if (seq !== stateLoadSeq || rev !== stateRev) return state || j;
    const remoteSubmittedChanged = state?.exam && j.exam?.submitted !== state.exam.submitted;
    state = j;
    renderSummary();
    updateBar();
    if (openFlag && render && tab === 'exam' && !examDirty && !submitting) renderExam();
    else if (openFlag && remoteSubmittedChanged && !examDirty && !submitting) renderExam();
    return j;
  }

  async function loadBank(render = true) {
    const q = termQuery ? ('&q=' + encodeURIComponent(termQuery)) : '';
    const j = await api('/api/term-bank?limit=300' + q, undefined, 'GET');
    bank = j;
    renderSummary();
    if (openFlag && render && tab === 'bank') renderBank();
    return j;
  }

  async function loadHistory(month, preserve = false) {
    const seq = ++historySeq;
    const query = month ? '?month=' + encodeURIComponent(month) : (historyMonth ? '?month=' + encodeURIComponent(historyMonth) : '');
    const j = await api('/api/term-exam/history' + query, undefined, 'GET');
    if (seq !== historySeq) return j;
    historyData = j; historyMonth = j.month;
    if (!preserve) { selectedHistoryDay = ''; historyDetail = null; }
    renderHistory();
    return j;
  }

  function shiftHistoryMonth(step) {
    if (!historyData) return;
    if (String(step) === '0') { loadHistory(historyData.currentMonth).catch((e) => toast(e.message, true)); return; }
    const [y, m] = historyData.month.split('-').map(Number);
    const dt = new Date(y, m - 1 + Number(step), 1);
    const target = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (target > historyData.currentMonth) return;
    loadHistory(target).catch((e) => toast(e.message, true));
  }

  function selectHistoryDay(day) {
    if (!historyData) return;
    const info = historyData.days.find((d) => d.day === day);
    if (!info || info.status === 'future' || info.status === 'inactive') return;
    selectedHistoryDay = day; historyDetail = null;
    renderHistory();
    if (info.hasRecord) {
      api('/api/term-exam/history?day=' + encodeURIComponent(day), undefined, 'GET').then((j) => {
        if (tab !== 'history' || selectedHistoryDay !== day) return;
        historyDetail = j.exam || null;
        renderHistory();
      }).catch((e) => toast(e.message, true));
    }
  }

  function historyDetailHtml() {
    if (!selectedHistoryDay) return '<div class="te-card" style="margin-bottom:0"><h3>当天试卷详情</h3><p class="te-muted" style="margin-bottom:0">点击日历中的「已考」「未交」或「未考」格子，查看当天的考试结果与答题详情。</p></div>';
    const info = historyData?.days.find((d) => d.day === selectedHistoryDay);
    if (!info) return '';
    if (!info.hasRecord) {
      return `<div class="te-card" style="margin-bottom:0"><h3>${esc(info.day)} · 未考</h3><p class="te-muted" style="margin-bottom:0">当天没有开考或交卷记录，出勤按未考计入。</p></div>`;
    }
    const ex = historyDetail;
    if (!ex) return `<div class="te-card" style="margin-bottom:0"><p class="te-muted" style="margin:0">正在读取 ${esc(selectedHistoryDay)} 的试卷详情…</p></div>`;
    if (!ex.submitted) {
      const draftCount = (ex.draft || []).filter((d) => (d.full || '').trim() || (d.meaning || '').trim()).length;
      return `<div class="te-card" style="margin-bottom:0"><span class="te-status-pill warn">有试卷 · 未交卷</span><h3 style="margin-top:12px">${esc(ex.day)} 考试记录</h3>` +
        `<p>这套试卷共 ${ex.count} 题，已填写 ${draftCount} 题，但当天没有交卷。按未考计入出勤，交卷后才记录分数。</p>` +
        (ex.day === historyData?.currentMonth ? '<p class="te-muted">如果是今天的试卷，回到「每日考试」继续作答即可交卷。</p>' : '') + `</div>`;
    }
    const okCount = ex.questions.filter((q) => q.ok).length;
    const modeText = ex.gradingMode === 'ai' ? 'AI 语义判卷' : (ex.gradingMode === 'local-fallback' ? '本地兜底评分' : '本地规则评分');
    return `<div class="te-card" style="margin-bottom:0"><span class="te-status-pill ok">已交卷</span><h3 style="margin:14px 0 6px">${esc(ex.day)} · ${esc(ex.score)} 分 · 完全答对 ${okCount}/${ex.count} 题</h3>` +
      `<p class="te-muted">${modeText} · 交卷时间 ${esc(dateText(ex.submittedAt))}</p>` +
      ex.questions.map((q, i) => `<div class="te-qcard" style="padding:14px 16px;margin-top:10px"><div class="te-qcard-head" style="margin-bottom:8px"><div><span class="te-qno">#${i + 1}</span><span class="te-qcode" style="font-size:19px">${esc(q.code)}</span></div><span class="${q.ok ? 'te-right' : 'te-wrong'}">${q.ok ? '正确' : '需巩固'} · ${q.itemScore} 分</span></div>` +
        `<div class="te-muted">你填的全称：${esc(q.fullInput || '（空）')} ${q.fullOk ? '✓' : '✕'}<br>你填的释义：${esc(q.meaningInput || '（空）')}（${q.meaningRatio}%）</div>` +
        `<div class="te-ref" style="margin-top:8px"><b>参考：</b>${esc(q.fullName)} — ${esc(q.meaning)}${q.comment ? `<div style="margin-top:4px"><b>点评：</b>${esc(q.comment)}</div>` : ''}</div></div>`).join('') + `</div>`;
  }

  function renderHistory() {
    const pane = $('te-history-pane');
    if (!pane) return;
    if (!historyData) { pane.innerHTML = '<div class="te-card">正在读取历史考试日历…</div>'; return; }
    const h = historyData, s = h.summary;
    const [yy, mm] = h.month.split('-');
    const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
    const blanks = Array.from({ length: h.firstWeekday }, () => '<div class="te-cal-cell blank" aria-hidden="true"></div>').join('');
    const cells = h.days.map((d) => {
      const label = d.status === 'done' ? `${d.score}分` : d.statusLabel;
      const dis = d.status === 'future' || d.status === 'inactive' ? 'disabled' : '';
      return `<button type="button" class="te-cal-cell st-${d.status}${d.isToday ? ' today' : ''}${selectedHistoryDay === d.day ? ' selected' : ''}" data-te-day="${d.day}" title="${d.day} · ${d.statusLabel}" ${dis}><b>${d.num}</b><span>${esc(label)}</span></button>`;
    }).join('');
    const recs = h.records.length ? h.records.map((r) => `<button type="button" class="te-history-rec" data-te-day="${r.day}"><span><b>${esc(r.day)}</b> · ${esc(r.statusLabel)}</span><span>${r.status === 'done' ? `<b>${r.score} 分</b> · 答对 ${r.correctCount}/${r.count}` : `${r.count} 题未交`} · ${esc(dateText(r.submittedAt).split(' ')[1] || '进行中')}</span></button>`).join('') : '<p class="te-muted" style="margin:0">这个月还没有产生考试记录。</p>';

    pane.innerHTML = `<div class="te-card"><div class="te-cal-top"><div class="te-ops" style="margin-top:0"><button type="button" class="btn-ghost te-btn" data-te-cal="-1">← 上月</button><h2 style="margin:0">${esc(yy)} 年 ${esc(mm)} 月</h2><button type="button" class="btn-ghost te-btn" data-te-cal="1" ${h.month >= h.currentMonth ? 'disabled' : ''}>下月 →</button><button type="button" class="btn-ghost te-btn" data-te-cal="0">回到本月</button></div>` +
      `<div class="te-legend"><span class="lg done">已考</span><span class="lg open">有卷未交</span><span class="lg missed">未考</span><span class="lg inactive">词库启用前</span></div></div>` +
      `<div class="te-stats" style="margin:14px 0"><div class="te-stat"><b>${s.doneDays} / ${s.shouldDays}</b><span>${h.month === h.currentMonth ? '本月截至今天已考 / 应考天数' : '本月已考 / 应考天数'}</span></div>` +
      `<div class="te-stat"><b>${s.notDoneDays}</b><span>未考或未交天数</span></div><div class="te-stat"><b>${s.rate}%</b><span>出勤率</span></div><div class="te-stat"><b>${s.avgScore === null ? '—' : s.avgScore}</b><span>已考平均分</span></div></div>` +
      `<div class="te-cal-head">${weekdays.map((w) => `<div>${w}</div>`).join('')}</div><div class="te-cal-grid">${blanks}${cells}</div>` +
      `<p class="te-muted" style="margin:12px 0 0">统计从 ${esc(h.startDay)}（首个词库或考试日期）起算；今天未交卷显示「未考」并计入未考天数，交卷后自动变为「已考」。</p></div>` +
      `<div class="te-grid-2" style="align-items:start"><div class="te-card" style="margin-bottom:0"><h3>本月考试记录</h3><div class="te-history-list">${recs}</div></div>${historyDetailHtml()}</div>`;
  }

  function readDraftAnswers() {
    if (!state?.exam) return [];
    const out = state.exam.questions.map(() => ({ full: '', meaning: '' }));
    document.querySelectorAll('[data-te-ans]').forEach((el) => {
      const i = Number(el.dataset.teAns), kind = el.dataset.teField;
      if (out[i] && (kind === 'full' || kind === 'meaning')) out[i][kind] = el.value;
    });
    return out;
  }

  function scheduleDraftSave() {
    examDirty = true; editRev++;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, 850);
    const label = $('te-draft-status');
    if (label) label.textContent = '正在同步草稿…';
  }

  async function saveDraftNow() {
    clearTimeout(draftTimer);
    if (!state?.exam || state.exam.submitted || !examDirty) return;
    const rev = editRev, answers = readDraftAnswers();
    try {
      await api('/api/term-exam/draft', { answers });
      if (rev === editRev) {
        examDirty = false;
        if (state.exam) state.exam.draft = answers;
        const label = $('te-draft-status');
        if (label) label.textContent = '草稿已保存到服务端';
      }
    } catch (e) {
      const label = $('te-draft-status');
      if (label) label.textContent = '草稿同步失败：' + e.message;
    }
  }

  function bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x8000)));
    return btoa(binary);
  }

  async function uploadFiles(fileList) {
    const files = [...(fileList || [])].slice(0, 20);
    if (!files.length) return;
    const note = $('te-upload-note');
    let okCount = 0, pendingTotal = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImage = /\.(png|jpe?g|webp)$/i.test(file.name);
      const isRichDoc = /\.(pdf|docx?|pptx|xls|xlsb|ods|odt|odp|html?|rtf)$/i.test(file.name);
      const maxSize = isImage ? 8 * 1024 * 1024 : (isRichDoc ? 20 * 1024 * 1024 : 4 * 1024 * 1024);
      if (file.size > maxSize) { toast(`${file.name} 超过 ${isImage ? '8MB' : (isRichDoc ? '20MB' : '4MB')}，已跳过`, true); continue; }
      if (note) {
        note.dataset.busy = '1';
        note.textContent = isImage ? `正在对 ${i + 1}/${files.length} 图片 OCR 识别并整理词条：${file.name}…`
          : (/\.pdf$/i.test(file.name) ? `正在解析 PDF（扫描页会自动离线 OCR，页数较多时请稍候）：${file.name}…` : `正在解析并上传 ${i + 1}/${files.length}：${file.name}…`);
        note.classList.remove('te-toast-error');
      }
      try {
        const dataBase64 = bufToBase64(await file.arrayBuffer());
        const r = await api('/api/term-files/upload', { name: file.name, dataBase64 });
        okCount++; pendingTotal += r.pending || 0;
        toast(`${file.name}：识别 ${r.recognized} 个词条` + (r.pending ? `，其中 ${r.pending} 个交由 AI 补全` : ''));
      } catch (e) { toast(`${file.name}：${e.message}`, true); }
    }
    if (note) delete note.dataset.busy;
    termQuery = '';
    await Promise.allSettled([loadBank(true), loadState(false)]);
    if (okCount && pendingTotal) toast(`上传完成，正在后台补全 ${pendingTotal} 个词条的全称和释义…`);
  }

  function downloadTemplate() {
    const rows = [
      '代号,英文全称,释义',
      'LLM,Large Language Model,大语言模型，根据上下文预测并生成文本',
      'RAG,Retrieval-Augmented Generation,检索增强生成，先检索外部资料再生成回答',
      'Transformer,Transformer,基于自注意力机制的神经网络架构',
      'SFT,Supervised Fine-Tuning,监督微调，用标注示例调整预训练模型',
      'RLHF,Reinforcement Learning from Human Feedback,基于人类反馈的强化学习，使模型对齐人类偏好',
    ].join('\r\n');
    const blob = new Blob(['\uFEFF' + rows], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AI术语词库导入模板.csv';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function handleAction(action, btn) {
    if (action === 'go-bank') { switchTab('bank'); return; }
    if (action === 'go-review') { switchTab('review'); return; }
    if (action === 'go-exam') { switchTab('exam'); return; }
    if (action === 'review-mode') { reviewMode = btn.dataset.mode === 'flash' ? 'flash' : 'list'; renderReview(); return; }
    if (action === 'reveal-card' || action === 'hide-card') {
      const key = (btn.dataset.prefix || 'p') + Number(btn.dataset.idx);
      if (action === 'reveal-card') revealedCards.add(key); else revealedCards.delete(key);
      renderReview(); return;
    }
    if (action === 'review-reveal-all') { reviewShowAll = !reviewShowAll; revealedCards.clear(); renderReview(); return; }
    if (action === 'edit-rev-item') {
      const code = String(btn.dataset.code || '');
      const key = code.toUpperCase();
      if (!reviewEditing.has(key)) {
        const src = (reviewData?.paper?.items || []).find((t) => String(t.code).toUpperCase() === key) || (reviewData?.terms || []).find((t) => String(t.code).toUpperCase() === key);
        reviewEditing.set(key, { fullName: src?.fullName || '', meaning: src?.meaning || '' });
      }
      renderReview();
      setTimeout(() => { const inp = document.querySelector(`[data-te-rev-edit="full"][data-code="${CSS.escape(code)}"]`); if (inp) inp.focus(); }, 0);
      return;
    }
    if (action === 'cancel-rev-item') {
      if (!reviewEditSaving) { reviewEditing.delete(String(btn.dataset.code || '').toUpperCase()); renderReview(); }
      return;
    }
    if (action === 'save-rev-item') {
      if (reviewEditSaving) return;
      const code = String(btn.dataset.code || '');
      const key = code.toUpperCase();
      const card = btn.closest('.te-rev-card');
      const fullName = (card?.querySelector(`[data-te-rev-edit="full"]`)?.value || '').trim();
      const meaning = (card?.querySelector(`[data-te-rev-edit="mean"]`)?.value || '').trim();
      if (!fullName || !meaning) { toast('英文全称和释义都要填写完整', true); return; }
      reviewEditSaving = true;
      reviewEditing.set(key, { fullName, meaning });
      renderReview();
      try {
        const r = await api('/api/term-exam/review-item-update', { code, fullName, meaning });
        reviewEditing.delete(key);
        reviewData = r;
        reviewEditSaving = false;
        renderReview();
        loadBank(false).catch(() => {});
        toast(r.updatedExamQuestions > 0 ? '已保存并并入词库，今日试卷的参考答案和判卷依据已同步更新' : '已保存并并入词库，之后的复习和抽考都会用新答案');
      } catch (e) {
        reviewEditSaving = false;
        renderReview();
        toast('保存失败：' + e.message, true);
      }
      return;
    }
    if (action === 'review-shuffle') {
      btn.disabled = true;
      try {
        const j = await api('/api/term-exam/review-shuffle', {});
        reviewData = j; revealedCards.clear(); reviewShowAll = false; reviewEditing.clear(); renderReview();
      } catch (e) { toast(e.message, true); btn.disabled = false; }
      return;
    }
    if (action === 'review-start') {
      await handleAction('start-exam', btn);
      if (state?.exam) switchTab('exam');
      return;
    }
    if (action === 'start-exam') {
      btn.disabled = true;
      try {
        const r = await api('/api/term-exam/start', {});
        stateRev++; state.exam = r.exam; Object.assign(state, r.examState); examDirty = false; renderExam(); updateBar();
      } catch (e) { toast(e.message, true); btn.disabled = false; }
      return;
    }
    if (action === 'redraw-exam') {
      if (!redrawArm) { redrawArm = true; clearTimeout(redrawTimer); redrawTimer = setTimeout(() => { redrawArm = false; renderExam(); }, 5000); renderExam(); return; }
      redrawArm = false;
      try { const r = await api('/api/term-exam/redraw', {}); stateRev++; state.exam = r.exam; Object.assign(state, r.examState); examDirty = false; renderExam(); toast('已重新随机抽取今日题目'); }
      catch (e) { toast(e.message, true); }
      return;
    }
    if (action === 'toggle-mistakes') { mistakesOnly = !mistakesOnly; renderExam(); return; }
    if (action === 'save-settings') {
      try {
        const time = $('te-schedule-time')?.value, enabled = $('te-remind-enabled')?.checked !== false;
        state = await api('/api/term-exam/settings', { time, reminderEnabled: enabled });
        renderSummary(); updateBar(); toast('每日考试时间已保存：' + time);
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (action === 'enable-notify') {
      if (!('Notification' in window)) { toast('当前浏览器不支持桌面通知，但页面内仍会提醒', true); return; }
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? '桌面通知已开启（请保持网站页面打开）' : '通知权限未开启，仍会使用页面内提醒', p !== 'granted');
      return;
    }
    if (action === 'template') { downloadTemplate(); return; }
    if (action === 'choose-files') { $('te-file-input')?.click(); return; }
    if (action === 'fill-all' || action === 'fill-file') {
      try { await api('/api/term-fill', { fileId: action === 'fill-file' ? btn.dataset.id : '' }); await loadBank(true); toast('已加入 AI 补全队列'); }
      catch (e) { toast(e.message, true); }
      return;
    }
    if (action === 'del-file') {
      const key = 'f:' + btn.dataset.id;
      if (!isArmed(key)) { arm(key); renderBank(); return; }
      armedDeletes.delete(key);
      try { await api('/api/term-files/delete', { id: btn.dataset.id }); await Promise.allSettled([loadBank(true), loadState(false)]); toast('已删除词库文件及对应独有词条'); }
      catch (e) { toast(e.message, true); renderBank(); }
      return;
    }
    if (action === 'save-term') {
      const tr = document.querySelector(`[data-te-term-row="${Number(btn.dataset.id)}"]`);
      if (!tr) return;
      try {
        await api('/api/term-items/update', { id: Number(btn.dataset.id), fullName: tr.querySelector('[data-te-edit="full"]')?.value || '', meaning: tr.querySelector('[data-te-edit="meaning"]')?.value || '' });
        await Promise.allSettled([loadBank(true), loadState(false)]); toast('词条已保存');
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (action === 'del-term') {
      const key = 't:' + btn.dataset.id;
      if (!isArmed(key)) { arm(key); renderBank(); return; }
      armedDeletes.delete(key);
      try { await api('/api/term-items/delete', { id: Number(btn.dataset.id) }); await Promise.allSettled([loadBank(true), loadState(false)]); toast('词条已移出词库'); }
      catch (e) { toast(e.message, true); renderBank(); }
    }
  }

  function updateBar() {
    if (!dueBar) return;
    let snoozeUntil = 0;
    try { snoozeUntil = Number(sessionStorage.getItem('vl:termExamSnooze') || 0); } catch {}
    const isDue = !!state?.due && !state?.exam?.submitted;
    const show = isDue && Date.now() > snoozeUntil && !openFlag;
    dueBar.hidden = !show;
    const badge = $('exam-badge');
    if (badge) badge.textContent = isDue ? '待考' : '';
    if (isDue && openFlag && tab === 'exam' && state.exam && !state.exam.submitted) { /* 已进入考试不弹通知 */ }
    else if (isDue && Date.now() > snoozeUntil && !document.hidden) {
      try {
        const k = 'vl:termExamNotice:' + state.today;
        if (localStorage.getItem(k) !== '1') {
          localStorage.setItem(k, '1');
          if ('Notification' in window && Notification.permission === 'granted') {
            const n = new Notification('AI 术语每日考试到时间了', { body: `今天有 ${state.exam?.count || Math.min(10, state.readyCount)} 个 AI 专有名词等你作答，点击前往考试。`, icon: '/icons/icon-192.png' });
            n.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent('vl:term-exam-open')); n.close(); };
          }
        }
      } catch { /* 浏览器不支持通知时忽略 */ }
    }
  }

  function init() {
    if (!$('term-exam-view')) return;
    dueBar = document.createElement('div');
    dueBar.className = 'te-due-bar'; dueBar.id = 'te-due-bar'; dueBar.hidden = true;
    dueBar.innerHTML = '<div><b>AI 术语每日考试待完成</b><span>今天的 10 个专有名词抽查还没有交卷</span></div><div class="te-ops" style="margin:0"><button type="button" class="later" data-te-later="1">30 分钟后再提醒</button><button type="button" class="go" data-te-go="1">立即去考试</button></div>';
    document.body.appendChild(dueBar);

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-te-go]')) { window.dispatchEvent(new CustomEvent('vl:term-exam-open')); return; }
      if (e.target.closest('[data-te-later]')) { try { sessionStorage.setItem('vl:termExamSnooze', String(Date.now() + 30 * 60 * 1000)); } catch {} dueBar.hidden = true; return; }
      const tabBtn = e.target.closest('[data-te-tab]');
      if (tabBtn) { switchTab(tabBtn.dataset.teTab); return; }
      const actionBtn = e.target.closest('[data-te-action]');
      const calBtn = e.target.closest('[data-te-cal]');
      if (calBtn && !calBtn.disabled) { shiftHistoryMonth(calBtn.dataset.teCal); return; }
      const dayBtn = e.target.closest('[data-te-day]');
      if (dayBtn && !dayBtn.disabled) { selectHistoryDay(dayBtn.dataset.teDay); return; }
      if (actionBtn && !actionBtn.disabled) handleAction(actionBtn.dataset.teAction, actionBtn);
    });

    document.addEventListener('input', (e) => {
      if (e.target.matches('[data-te-ans]')) scheduleDraftSave();
      if (e.target.matches('[data-te-rev-edit]')) {
        const key = String(e.target.dataset.code || '').toUpperCase();
        const cur = reviewEditing.get(key) || { fullName: '', meaning: '' };
        cur[e.target.dataset.teRevEdit === 'full' ? 'fullName' : 'meaning'] = e.target.value;
        reviewEditing.set(key, cur);
      }
      if (e.target.id === 'te-review-q') {
        reviewSearch = e.target.value;
        reviewQuery = reviewSearch.trim();
        renderReviewResults();
      }
      if (e.target.id === 'te-term-q') {
        termQuery = e.target.value.trim(); clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadBank(true).catch(() => {}), 250);
      }
    });
    document.addEventListener('change', (e) => { if (e.target.id === 'te-file-input') { const fs = [...(e.target.files || [])]; e.target.value = ''; uploadFiles(fs); } });
    document.addEventListener('submit', (e) => {
      if (e.target.id !== 'te-paper' || submitting) return;
      e.preventDefault();
      submitting = true;
      const form = e.target;
      const btn = form.querySelector('button[type="submit"]');
      form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      if (btn) btn.textContent = 'AI 语义判卷中…';
      clearTimeout(draftTimer);
      const answers = readDraftAnswers();
      const st = $('te-draft-status');
      if (st) st.textContent = 'AI 正在按意思逐题判卷，通常需要十几秒，请勿关闭或重复提交…';
      api('/api/term-exam/submit', { answers }).then(async (r) => {
        submitting = false;
        examDirty = false; stateRev++; state.exam = r.exam; Object.assign(state, r.examState); $('exam-badge').textContent = ''; renderExam(); updateBar();
        if (r.exam?.gradingMode === 'ai') toast('AI 语义判卷完成，成绩已保存到服务端');
        else toast('AI 判卷暂不可用，本次已按本地规则兜底评分', true);
        loadState(false).catch(() => {});
      }).catch((err) => {
        submitting = false;
        toast(err.message, true);
        if (document.body.contains(form)) {
          form.querySelectorAll('button').forEach((b) => { b.disabled = false; });
          if (btn) btn.textContent = '提交今日试卷';
          if (st) st.textContent = '交卷未完成，你的输入还在，可再次提交';
        }
      });
    });

    document.addEventListener('dragover', (e) => { const d = e.target.closest('#te-drop'); if (d) { e.preventDefault(); d.classList.add('drag'); } });
    document.addEventListener('dragleave', (e) => { const d = e.target.closest('#te-drop'); if (d) d.classList.remove('drag'); });
    document.addEventListener('drop', (e) => { const d = e.target.closest('#te-drop'); if (!d) return; e.preventDefault(); d.classList.remove('drag'); uploadFiles(e.dataTransfer?.files); });
    $('te-drop')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('te-file-input')?.click(); } });
    document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'te-drop') { e.preventDefault(); $('te-file-input')?.click(); } });
    document.addEventListener('click', (e) => { if (e.target.closest('#te-drop') && !e.target.closest('button')) $('te-file-input')?.click(); });

    $('te-back').addEventListener('click', (e) => { e.preventDefault(); saveDraftNow(); window.dispatchEvent(new CustomEvent('vl:term-exam-close')); });
    $('te-quick-upload').addEventListener('click', () => switchTab('bank'));
    $('te-quick-start').addEventListener('click', () => { switchTab('exam'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openFlag) window.dispatchEvent(new CustomEvent('vl:term-exam-close')); });
    window.addEventListener('vl:term-exam-closed', saveDraftNow);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        if (openFlag && !examDirty) loadState(true).catch(() => {});
        else loadState(false).catch(() => {});
      }
    });
    setInterval(async () => {
      if (pollBusy) return;
      pollBusy = true;
      try {
        const oldFill = bank?.fill?.running;
        await loadState(false);
        const needBank = openFlag && tab === 'bank' && (oldFill || state.fill?.running);
        if (needBank && !document.activeElement?.matches('[data-te-edit]')) await loadBank(true);
        else if (oldFill && !state.fill?.running) {
          await loadBank(true);
          if (openFlag && tab === 'review') await loadReview().catch(() => {});
        }
        if (openFlag && tab === 'history' && !selectedHistoryDay) await loadHistory(historyMonth || undefined, true).catch(() => {});
        if (openFlag && tab === 'review' && reviewData && reviewData.paper.started !== !!state.exam) await loadReview().catch(() => {});
      } catch { /* 断网时下次再试 */ } finally { pollBusy = false; }
    }, 5000);

    loadState(false).catch(() => {});
  }

  window.VLTermExam = {
    open, notifyClosed,
    isOpen: () => openFlag,
    refresh: () => Promise.all([loadState(false), openFlag && tab === 'history' ? loadHistory(historyMonth || undefined, true) : Promise.resolve(), openFlag && tab === 'review' ? loadReview() : Promise.resolve()]).catch(() => {}),
  };
  init();
})();
