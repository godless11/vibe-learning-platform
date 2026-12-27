// 思维导图渲染与交互引擎：左根右枝布局、分支配色、点击展开/收起、全屏拖拽缩放、SVG 下载
window.VLMindMap = (() => {
  const COLORS = ['#2B4BD8', '#0F8A6A', '#C0631B', '#7B4BB7', '#C63C55', '#1C7C8C', '#5A6B2B', '#B0447C'];
  const FONT = '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let mctx = null;

  function measure(text, bold) {
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = (bold ? '700 ' : '600 ') + '13px ' + FONT;
    return mctx.measureText(text).width;
  }

  function wrapLines(name, maxUnits, maxLines = 3) {
    const s = String(name || '').trim();
    const out = [];
    let cur = '', units = 0;
    for (const ch of s) {
      const u = ch.charCodeAt(0) > 255 ? 1 : 0.56;
      if (units + u > maxUnits && cur) {
        out.push(cur); cur = ch; units = u;
        if (out.length >= maxLines) break;
      } else { cur += ch; units += u; }
    }
    if (out.length < maxLines && cur) out.push(cur);
    const used = out.join('').length;
    if (used < s.length && out.length) out[out.length - 1] = out[out.length - 1].replace(/[，、。；,;.\s]+$/, '') + '…';
    return out.length ? out : [s.slice(0, 18)];
  }

  function layout(root, collapsed) {
    let counter = 0;
    function prepare(n, depth, branchIdx, key) {
      const lines = wrapLines(n.name, depth === 0 ? 14 : 19, depth === 0 ? 3 : 2);
      const maxW = Math.max(...lines.map((l) => measure(l, depth <= 1)));
      const w = Math.max(depth === 0 ? 120 : 88, Math.min(330, maxW + 30));
      const h = lines.length * 19 + (depth === 0 ? 18 : 14);
      const color = depth === 0 ? '#1B1E26' : COLORS[branchIdx % COLORS.length];
      const kids = (Array.isArray(n.children) ? n.children : []).map((c, i) => prepare(c, depth + 1, depth === 0 ? i : branchIdx, key + '-' + i)).filter(Boolean);
      const isCol = collapsed.has(key);
      const visKids = isCol ? [] : kids;
      const gap = depth === 0 ? 22 : 14;
      const kidsH = visKids.reduce((a, c) => a + c.sh, 0) + (visKids.length ? (visKids.length - 1) * gap : 0);
      const sh = Math.max(h, kidsH);
      return { key, name: n.name, lines, w, h, sh, depth, color, allKids: kids, kids: visKids, collapsed: isCol && kids.length > 0 };
    }
    const rootNode = prepare(root, 0, 0, 'r');

    const colW = [];
    (function collect(n) { colW[n.depth] = Math.max(colW[n.depth] || 0, n.w); n.kids.forEach(collect); })(rootNode);
    const colX = [];
    let acc = 0;
    for (let d = 0; d < colW.length; d++) { colX[d] = acc; acc += (colW[d] || 120) + 56; }

    const nodes = [], links = [];
    (function place(n, top) {
      const x = colX[n.depth];
      const y = n.depth === 0 ? top + n.sh / 2 : n.cy ?? 0;
      let cy;
      if (!n.kids.length) cy = top + n.sh / 2;
      else {
        cy = top + n.kids.reduce((a, c) => a + c.sh, 0) / 2 + ((n.kids.length - 1) * 0) / 2;
        // 严格按子树中心均值居中父节点：取首尾子节点中心的中点更稳
        const firstTop = top;
        const lastBottom = top + n.kids.reduce((a, c) => a + c.sh, 0) + (n.kids.length - 1) * (n.depth === 0 ? 22 : 14);
        cy = (firstTop + lastBottom) / 2;
      }
      n.cy = cy;
      nodes.push({ ...n, x, y: cy });
      let curTop = top;
      const gap = n.depth === 0 ? 22 : 14;
      for (const c of n.kids) {
        place(c, curTop);
        links.push({ x1: x + n.w, y1: cy, x2: colX[c.depth], y2: c.cy, color: c.color, depth: c.depth });
        curTop += c.sh + gap;
      }
    })(rootNode, 0);

    // 重新精确计算子树中心：递归已用首尾边界中点，确保框在连线中间
    const minX = 0;
    let maxX = 0, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) { maxX = Math.max(maxX, n.x + n.w + 12); minY = Math.min(minY, n.y - n.h / 2); maxY = Math.max(maxY, n.y + n.h / 2); }
    return { nodes, links, bounds: { minX: minX - 20, minY: minY - 20, w: maxX - minX + 40, h: maxY - minY + 40 } };
  }

  function linkPath(l) {
    const hx = Math.max(26, (l.x2 - l.x1) * 0.46);
    return `M ${l.x1} ${l.y1} C ${l.x1 + hx} ${l.y1}, ${l.x2 - hx} ${l.y2}, ${l.x2} ${l.y2}`;
  }

  function renderInner(lay, interactive) {
    let s = '<g class="mm-links">';
    for (const l of lay.links) s += `<path d="${linkPath(l)}" fill="none" stroke="${l.color}" stroke-opacity=".62" stroke-width="${l.depth <= 1 ? 2.2 : 1.5}" stroke-linecap="round"/>`;
    s += '</g><g class="mm-nodes">';
    for (const n of lay.nodes) {
      const isRoot = n.depth === 0;
      const fill = isRoot ? '#1B1E26' : n.depth === 1 ? n.color + '14' : '#FFFFFF';
      const stroke = isRoot ? '#1B1E26' : n.depth === 1 ? n.color : n.color + '66';
      const txtColor = isRoot ? '#FFFFFF' : '#202635';
      const ty0 = -((n.lines.length - 1) * 9.5) + 4.5;
      const hasKids = n.allKids.length > 0;
      s += `<g class="${interactive && hasKids ? 'mm-node clickable' : 'mm-node'}" data-mk="${esc(n.key)}" transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})">` +
        `<rect x="0" y="${(-n.h / 2).toFixed(1)}" width="${n.w}" height="${n.h}" rx="${isRoot ? 14 : 10}" fill="${fill}" stroke="${stroke}" stroke-width="${isRoot ? 1.5 : n.depth === 1 ? 1.6 : 1.2}"/>` +
        n.lines.map((ln, i) => `<text x="15" y="${(ty0 + i * 19).toFixed(1)}" fill="${txtColor}" font-family="${FONT}" font-size="${isRoot ? 14.5 : 13}" font-weight="${n.depth <= 1 ? 600 : 500}">${esc(ln)}</text>`).join('') +
        (interactive && hasKids ? `<g class="mm-toggle"><circle cx="${n.w}" cy="0" r="8.5" fill="#FFFFFF" stroke="${n.color}" stroke-width="1.4"/><text x="${n.w}" y="4" text-anchor="middle" fill="${n.color}" font-size="12" font-weight="700" font-family="sans-serif">${n.collapsed ? '+' : '−'}</text></g>` : '') +
        `</g>`;
    }
    return s + '</g>';
  }

  // 卡片静态预览：完整缩放视图
  function renderPreview(container, tree) {
    if (!container) return;
    const lay = layout(tree, new Set());
    const b = lay.bounds;
    container.innerHTML = `<svg class="mm-prev-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${b.minX} ${b.minY} ${b.w} ${b.h}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%">${renderInner(lay, false)}</svg>`;
  }

  function downloadSvg(title, tree) {
    const lay = layout(tree, new Set());
    const b = lay.bounds;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(b.w)}" height="${Math.round(b.h)}" viewBox="${b.minX} ${b.minY} ${b.w} ${b.h}"><rect x="${b.minX}" y="${b.minY}" width="${b.w}" height="${b.h}" fill="#FFFFFF"/>${renderInner(lay, false)}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (title || '思维导图').replace(/[\\/:*?"<>|\r\n]+/g, ' ').slice(0, 50) + '.svg';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // 全屏交互查看器：展开/收起、拖拽平移、滚轮缩放、下载 SVG
  function openViewer(title, tree, badgeText) {
    const overlay = document.createElement('div');
    overlay.className = 'mmv-overlay';
    overlay.innerHTML =
      `<div class="mmv-card"><div class="mmv-head"><div class="mmv-title"><b>${esc(title)}</b>${badgeText ? `<span class="mmv-badge">${esc(badgeText)}</span>` : ''}</div>` +
      `<div class="mmv-ops"><button type="button" data-op="expand">全部展开</button><button type="button" data-op="collapse">收起细节</button>` +
      `<span class="mmv-sep"></span><button type="button" data-op="zin">＋</button><button type="button" data-op="zout">－</button><button type="button" data-op="fit">适应屏幕</button>` +
      `<button type="button" data-op="dl">下载 SVG</button><button type="button" data-op="close" class="mmv-close">关闭 ✕</button></div></div>` +
      `<div class="mmv-body"><div class="mmv-tip">点击节点上的 ⊕ / ⊖ 或节点本身展开收起分支 · 拖动空白处平移 · 滚轮缩放</div><svg class="mmv-svg" xmlns="http://www.w3.org/2000/svg"><g class="mmv-stage"></g></svg></div></div>`;
    document.body.appendChild(overlay);
    const svgEl = overlay.querySelector('.mmv-svg');
    const stage = overlay.querySelector('.mmv-stage');
    const body = overlay.querySelector('.mmv-body');
    const collapsed = new Set();
    let view = { x: 20, y: 20, k: 1 };

    function applyView() { stage.setAttribute('transform', `translate(${view.x.toFixed(1)},${view.y.toFixed(1)}) scale(${view.k.toFixed(3)})`); }

    function draw() {
      const lay = layout(tree, collapsed);
      stage.innerHTML = renderInner(lay, true);
      svgEl.dataset.bounds = JSON.stringify(lay.bounds);
      return lay.bounds;
    }

    function fit() {
      const b = draw();
      const w = body.clientWidth || 1000, h = body.clientHeight - 36 || 700;
      const k = Math.min(w / b.w, h / b.h, 1.25) * 0.94;
      view = { x: (w - b.w * k) / 2 - b.minX * k, y: 36 + (h - b.h * k) / 2 - b.minY * k, k: Math.max(0.12, k) };
      applyView();
    }

    function zoomAt(factor, cx, cy) {
      const r = body.getBoundingClientRect();
      const px = (cx ?? (r.left + r.width / 2)) - r.left;
      const py = (cy ?? (r.top + r.height / 2)) - r.top;
      const nk = Math.max(0.15, Math.min(3.2, view.k * factor));
      const ratio = nk / view.k;
      view = { x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio, k: nk };
      applyView();
    }

    overlay.addEventListener('click', (e) => {
      const opBtn = e.target.closest('[data-op]');
      if (opBtn) {
        const op = opBtn.dataset.op;
        if (op === 'close') { cleanup(); return; }
        if (op === 'expand') { collapsed.clear(); fit(); }
        if (op === 'collapse') { collapsed.clear(); tree.children && tree.children.forEach((_, i) => collapsed.add('r-' + i)); draw(); fit(); }
        if (op === 'zin') zoomAt(1.2);
        if (op === 'zout') zoomAt(1 / 1.2);
        if (op === 'fit') fit();
        if (op === 'dl') downloadSvg(title, tree);
        return;
      }
      const nodeEl = e.target.closest('.mm-node');
      if (nodeEl && !dragMoved) {
        const k = nodeEl.dataset.mk;
        if (collapsed.has(k)) collapsed.delete(k); else collapsed.add(k);
        draw(); applyView();
      }
    });

    svgEl.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); }, { passive: false });

    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, dragMoved = false;
    body.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('[data-op]')) return;
      dragging = true; dragMoved = false; sx = e.clientX; sy = e.clientY; ox = view.x; oy = view.y;
      body.setPointerCapture(e.pointerId);
    });
    body.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 5) { dragMoved = true; body.classList.add('dragging'); }
      if (dragMoved) { view.x = ox + dx; view.y = oy + dy; applyView(); }
    });
    const endDrag = () => { dragging = false; setTimeout(() => { dragMoved = false; }, 50); body.classList.remove('dragging'); };
    body.addEventListener('pointerup', endDrag);
    body.addEventListener('pointercancel', endDrag);

    function onKey(e) { if (e.key === 'Escape') cleanup(); }
    document.addEventListener('keydown', onKey);
    function cleanup() { document.removeEventListener('keydown', onKey); overlay.remove(); }

    requestAnimationFrame(fit);
  }

  return { renderPreview, openViewer, downloadSvg, layout };
})();
