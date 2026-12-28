// 富格式词库解析：PDF（含扫描件 OCR）、Word、PPT、老版 Excel、ODF、HTML、RTF。
// 全部调用本地开源库和本机 Windows OCR；解析出的词条统一复用 term-import.mjs 的规则。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parseTermRows, parseTermSheets, parseTermPlainText } from './term-import.mjs';

// 依赖按需动态加载：没装 npm 依赖时服务仍能正常启动，只有上传富格式词库时提示安装。
const modCache = new Map();
function loadMod(spec) {
  if (!modCache.has(spec)) {
    modCache.set(spec, import(spec).catch(() => {
      modCache.delete(spec);
      throw new Error(`本地解析组件未安装（${spec}），请先在项目目录运行 npm ci（或 npm install）后重启服务`);
    }));
  }
  return modCache.get(spec);
}

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PDFJS_DIR = path.join(HERE, 'node_modules', 'pdfjs-dist');
const MAX_RICH_BYTES = 20 * 1024 * 1024;
const MAX_PDF_TEXT_PAGES = 120;
const MAX_PDF_OCR_PAGES = 20;

export const RICH_TERM_EXTS = new Set(['pdf', 'docx', 'doc', 'pptx', 'xls', 'xlsb', 'ods', 'odt', 'odp', 'html', 'htm', 'rtf']);
export const richTermMaxBytes = () => MAX_RICH_BYTES;

const cleanCell = (s) => String(s ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, 1500);
function htmlDecode(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p\s*>/gi, ' ').replace(/<\/div\s*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, '&');
}

// 合并多个候选解析结果：优先保留前面的高质量来源，后面的来源只补缺字段和新代号。
function mergeCandidates(candidates) {
  const map = new Map();
  for (const c of candidates) {
    for (const it of (c?.items || [])) {
      const key = String(it.code || '').toUpperCase();
      if (!key) continue;
      const prev = map.get(key);
      if (!prev) map.set(key, { code: it.code, fullName: it.fullName || '', meaning: it.meaning || '' });
      else {
        if (!prev.fullName && it.fullName) prev.fullName = it.fullName;
        if (!prev.meaning && it.meaning) prev.meaning = it.meaning;
      }
    }
  }
  return [...map.values()];
}

function extractHtmlTables(html) {
  const tables = [];
  for (const tm of (html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) || [])) {
    const rows = [];
    for (const tr of (tm.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [])) {
      const cells = [];
      for (const cm of (tr.match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/gi) || [])) {
        cells.push(cleanCell(htmlDecode(cm)));
      }
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  return tables;
}

function zipText(xml, tagPattern) {
  const out = [];
  const re = new RegExp(`<${tagPattern}\\b[^>]*>([\\s\\S]*?)<\\/${tagPattern}>`, 'gi');
  for (const m of xml.matchAll(re)) out.push(htmlDecode(m[1]).trim());
  return out;
}

async function extractPdfContent(buf, ocrBatch, tidyOcr) {
  let pdfjs;
  try { pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); } catch { throw new Error('PDF 解析组件未安装，请先在项目目录运行 npm ci（或 npm install）后重启服务'); }
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buf),
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
    cMapUrl: path.join(PDFJS_DIR, 'cmaps').replace(/\\/g, '/') + '/',
    cMapPacked: true,
    standardFontDataUrl: path.join(PDFJS_DIR, 'standard_fonts').replace(/\\/g, '/') + '/',
  });
  const doc = await loadingTask.promise;
  let canvasPkg;
  try { canvasPkg = require('@napi-rs/canvas'); } catch { try { await loadingTask.destroy(); } catch {} throw new Error('PDF 渲染组件未安装，请先在项目目录运行 npm ci（或 npm install）后重启服务'); }
  const totalPages = doc.numPages;
  const allRows = [], plainLines = [], sparseImages = [];
  let textPages = 0, ocrPages = 0, truncatedPages = 0;
  try {
    for (let p = 1; p <= totalPages; p++) {
      const page = await doc.getPage(p);
      try {
        const tc = await page.getTextContent();
        const items = (tc.items || []).filter((it) => it && typeof it.str === 'string' && it.str.trim()).map((it) => ({
          s: it.str.trim(), x: Number(it.transform?.[4] || 0), y: Number(it.transform?.[5] || 0),
          w: Number(it.width || 0), h: Math.abs(Number(it.transform?.[3] || it.height || 10)) || 10,
        })).filter((it) => Number.isFinite(it.x) && Number.isFinite(it.y));
        const charCount = items.reduce((s, it) => s + it.s.replace(/\s/g, '').length, 0);
        if (charCount < 40) {
          if (sparseImages.length < MAX_PDF_OCR_PAGES) {
            const baseVp = page.getViewport({ scale: 1 });
            const scale = Math.max(0.8, Math.min(2.2, 4200 / Math.max(baseVp.width, baseVp.height)));
            const vp = page.getViewport({ scale });
            const canvas = canvasPkg.createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
            await page.render({ canvas, viewport: vp, background: '#ffffff' }).promise;
            sparseImages.push({ page: p, png: canvas.toBuffer('image/png') });
          } else truncatedPages++;
          continue;
        }
        textPages++;
        items.sort((a, b) => (Math.abs(b.y - a.y) > 2.8 ? b.y - a.y : a.x - b.x));
        const lines = [];
        for (const it of items) {
          const last = lines[lines.length - 1];
          if (last && Math.abs(last.y - it.y) <= 2.8) last.items.push(it);
          else lines.push({ y: it.y, items: [it] });
        }
        for (const line of lines) {
          line.items.sort((a, b) => a.x - b.x);
          const cells = [];
          let prevEnd = 0, prevH = 10;
          for (const it of line.items) {
            const gap = cells.length ? it.x - prevEnd : 0;
            if (!cells.length || gap > Math.max(14, Math.min(it.h, prevH) * 1.45)) cells.push(it.s);
            else cells[cells.length - 1] += (/[A-Za-z0-9]$/.test(cells[cells.length - 1]) && /^[A-Za-z0-9]/.test(it.s) ? ' ' : '') + it.s;
            prevEnd = Math.max(prevEnd, it.x + (it.w || it.s.length * prevH * 0.5));
            prevH = it.h;
          }
          allRows.push(cells);
          plainLines.push(cells.join('  '));
        }
      } finally {
        try { page.cleanup(); } catch {}
      }
    }
  } finally {
    try { await loadingTask.destroy(); } catch {}
  }

  const ocrLines = [];
  const cleanOcrLine = (s) => {
    let t = String(s || '').replace(/　/g, ' ');
    for (let i = 0; i < 4; i++) t = t.replace(/([一-鿿])\s+(?=[一-鿿])/g, '$1');
    return cleanCell(t.replace(/\s+([，,：:；;])/g, '$1'));
  };
  let ocrEngine = '';
  let ocrAiOk = false, ocrAiTried = false;
  let tidyOcrItems = [];
  if (sparseImages.length) {
    if (typeof ocrBatch !== 'function') throw new Error('扫描版 PDF 需要本机 OCR 支持');
    const results = await ocrBatch(sparseImages.map((x) => x.png));
    for (const r of results || []) {
      if (r?.engine) ocrEngine = r.engine;
      for (const l of (r?.lines || [])) {
        const t = cleanOcrLine(l);
        if (t) ocrLines.push(t);
      }
    }
    ocrPages = sparseImages.length;
    if (ocrLines.length && typeof tidyOcr === 'function') {
      ocrAiTried = true;
      try {
        const tidy = await tidyOcr(ocrLines, 'PDF 扫描页');
        ocrAiOk = !!tidy?.aiOk;
        tidyOcrItems = tidy?.items || [];
      } catch { ocrAiOk = false; }
    }
  }

  // 表格行解析优先，OCR AI 整理结果与纯文本解析补齐遗漏字段与条目。
  const tableRes = parseTermRows(allRows, true);
  const textRes = parseTermPlainText(plainLines.join('\n'));
  const ocrRes = tidyOcrItems.length ? { items: tidyOcrItems } : parseTermPlainText(ocrLines.join('\n'));
  const items = mergeCandidates([tableRes, ocrRes, textRes]);
  const noteParts = [`PDF 共 ${totalPages} 页`];
  if (textPages) noteParts.push(`${textPages} 页直接提取文字`);
  if (ocrPages) {
    let s = `${ocrPages} 页扫描内容经本机离线 OCR（${ocrEngine || 'Windows OCR'}）识别`;
    if (ocrAiOk) s += '，AI 已纠错整理词条并补全代号释义';
    else if (ocrAiTried) s += '，AI 整理暂不可用，已先本地提取代号并交后台补全';
    noteParts.push(s);
  }
  if (truncatedPages) noteParts.push(`另有 ${truncatedPages} 页扫描页超过单次 ${MAX_PDF_OCR_PAGES} 页识别上限，可拆分后补充上传`);
  const previewText = [
    plainLines.length ? '【PDF 文字层内容】\n' + plainLines.join('\n') : '',
    ocrLines.length ? '【PDF 扫描页 OCR 文字】\n' + ocrLines.join('\n') : '',
  ].filter(Boolean).join('\n\n');
  return { items, skipped: tableRes.skipped || 0, noteParts, preview: { kind: 'text', content: previewText.slice(0, 110000) } };
}

async function extractDocxContent(buf) {
  const mammoth = (await loadMod('mammoth')).default;
  const r = await mammoth.convertToHtml({ buffer: buf });
  const tables = extractHtmlTables(r.value || '');
  const outside = String(r.value || '').replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, '\n');
  const paragraphs = htmlDecode(outside).split(/\n+/).map((s) => cleanCell(s)).filter(Boolean);
  const tableSheets = tables.map((rows, i) => ({ name: `Word 表格 ${i + 1}`, rows }));
  const sheetRes = tableSheets.length ? parseTermSheets(tableSheets) : { items: [], skipped: 0 };
  const rowRes = tables.flatMap((rows) => { const x = parseTermRows(rows, true); return [{ ...x, weight: x.headerFound ? 1 : 0 }]; }).sort((a, b) => b.weight - a.weight || b.items.length - a.items.length);
  const textRes = parseTermPlainText(paragraphs.join('\n'));
  const items = mergeCandidates([...rowRes, sheetRes, textRes]);
  const tableText = tables.map((t, i) => `【Word 表格 ${i + 1}】\n` + t.map((row) => row.join(' | ')).join('\n')).join('\n\n');
  const previewText = [paragraphs.length ? '【Word 段落】\n' + paragraphs.join('\n') : '', tableText].filter(Boolean).join('\n\n');
  return { items, skipped: sheetRes.skipped || 0, noteParts: ['Word（docx）按段落与表格单元格结构解析'], preview: { kind: 'text', content: previewText.slice(0, 110000) } };
}

async function extractDocContent(buf) {
  const head = buf.subarray(0, 300).toString('utf8').trim();
  if (/^(?:<|\{\rtf)/i.test(head)) {
    const decoded = new TextDecoder('utf-8').decode(buf);
    return { format: 'doc', ...extractMarkupContent(decoded, decoded.includes('{\\rtf') ? 'rtf' : 'html'), noteParts: ['扩展名为 .doc 的文本/网页型文档已按内容解析'] };
  }
  let raw = '';
  const WordExtractor = (await loadMod('word-extractor')).default;
  try {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buf);
    raw = [doc.getBody(), doc.getFootnotes(), doc.getEndnotes()].filter(Boolean).join('\n');
  } catch (e) {
    throw new Error('旧版 Word（.doc）解析失败，文件可能已损坏或不是标准 Word 文档（' + String(e.message || e).slice(0, 80) + '）');
  }
  // word-extractor 输出表格单元格用制表符分隔，表格行和普通段落分开处理。
  const text = raw.replace(/\x07{2,}/g, '\n').replace(/\x07/g, '\t').replace(/\r\n?/g, '\n');
  const tableRows = [], paraLines = [];
  for (const l of text.split('\n')) {
    const cells = l.split('\t').map((s) => cleanCell(s));
    const nonEmpty = cells.filter(Boolean).length;
    if (nonEmpty >= 2 || (l.includes('\t') && cells.length >= 3)) tableRows.push(cells);
    else if (nonEmpty) paraLines.push(cells.find(Boolean) || l.trim());
  }
  const r = tableRows.length ? parseTermRows(tableRows, true) : { items: [], skipped: 0 };
  const textR = parseTermPlainText(paraLines.join('\n'));
  const items = mergeCandidates([r, textR]);
  return { items, skipped: r.skipped || 0, noteParts: ['Word（.doc）经二进制文本与表格提取解析'], preview: { kind: 'text', content: text.slice(0, 110000) } };
}

async function extractLegacySheetContent(buf, ext) {
  const XLSX = (await loadMod('xlsx')).default || (await loadMod('xlsx'));
  const wb = XLSX.read(buf, { type: 'buffer', cellText: true, cellFormula: false, cellNF: false, cellDates: true, sheetStubs: false });
  const sheets = (wb.SheetNames || []).map((name) => ({
    name: String(name),
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '', blankrows: false }),
  })).filter((s) => s.rows.length);
  if (!sheets.length) return { items: [], skipped: 0, noteParts: [], preview: { kind: 'text', content: '' } };
  const r = parseTermSheets(sheets);
  const preview = { kind: 'sheets', sheets: sheets.map((s) => ({ name: s.name, rows: s.rows.slice(0, 160).map((row) => row.slice(0, 20).map((v) => cleanCell(v))) })) };
  return { items: r.items, skipped: r.skipped || 0, noteParts: [`从「${r.sheets.join('」「')}」识别`], preview, sheets: r.sheets };
}

async function extractPptxContent(buf, odf = false) {
  const JSZip = (await loadMod('jszip')).default;
  const zip = await JSZip.loadAsync(buf);
  let totalSize = 0;
  for (const f of Object.values(zip.files)) totalSize += Number(f?._data?.uncompressedSize || 0);
  if (totalSize > 128 * 1024 * 1024) throw new Error('演示文稿解压后体积过大');
  const tables = [], paragraphs = [];
  if (odf) {
    const f = zip.file('content.xml');
    if (f) {
      const xml = await f.async('string');
      for (const tm of xml.matchAll(/<table:table\b[^>]*>[\s\S]*?<\/table:table>/gi)) {
        const rows = [];
        for (const tr of tm[0].matchAll(/<table:table-row\b[^>]*>[\s\S]*?<\/table:table-row>/gi)) {
          const cells = [...tr[0].matchAll(/<table:table-cell\b[^>]*>[\s\S]*?<\/table:table-cell>/gi)].map((c) => cleanCell(htmlDecode(c[0])));
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length) tables.push(rows);
      }
      const txt = xml.replace(/<\/text:p>/gi, '\n');
      paragraphs.push(...txt.replace(/<[^>]+>/g, '').split('\n').map((s) => cleanCell(s)).filter(Boolean));
    }
  } else {
    const slideFiles = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    for (const name of slideFiles.slice(0, 300)) {
      const xml = await zip.file(name).async('string');
      for (const tm of xml.matchAll(/<a:tbl\b[^>]*>[\s\S]*?<\/a:tbl>/gi)) {
        const rows = [];
        for (const tr of tm[0].matchAll(/<a:tr\b[^>]*>[\s\S]*?<\/a:tr>/gi)) {
          const cells = [...tr[0].matchAll(/<a:tc\b[^>]*>[\s\S]*?<\/a:tc>/gi)].map((c) => cleanCell(zipText(c[0], 'a:t').join(' ')));
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length) tables.push(rows);
      }
      paragraphs.push(...zipText(xml, 'a:p').map((s) => cleanCell(s)).filter(Boolean));
    }
  }
  const rowCands = tables.map((rows) => parseTermRows(rows, true)).sort((a, b) => (b.headerFound - a.headerFound) || b.items.length - a.items.length);
  const textRes = parseTermPlainText(paragraphs.join('\n'));
  const items = mergeCandidates([...rowCands, textRes]);
  const previewText = [
    tables.length ? '【幻灯片/表格】\n' + tables.flatMap((t) => t.map((r) => r.join(' | '))).join('\n') : '',
    paragraphs.length ? '【幻灯片文字】\n' + paragraphs.join('\n') : '',
  ].filter(Boolean).join('\n\n');
  return { items, skipped: 0, noteParts: ['演示文稿已按表格与幻灯片文字解析'], preview: { kind: 'text', content: previewText.slice(0, 110000) } };
}

function extractMarkupContent(text, ext) {
  let out = text;
  if (ext === 'html' || ext === 'htm') {
    const tables = extractHtmlTables(text);
    const cleanBody = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<\/tr>/gi, '\n').replace(/<\/t[dh]>/gi, '\t').replace(/<\/(p|li|h[1-6]|div)>/gi, '\n');
    out = htmlDecode(cleanBody);
    const rows = out.split('\n').map((l) => l.split(/\t/).map((s) => cleanCell(s))).filter((r) => r.some(Boolean));
    const r = parseTermRows(rows, true);
    const tr = parseTermPlainText(out);
    const tableR = parseTermPlainText(tables.flatMap((t) => t.map((row) => row.join(' | '))).join('\n'));
    return { items: mergeCandidates([r, tableR, tr]), skipped: r.skipped || 0, noteParts: ['网页/富文本已提取表格与段落文字'], preview: { kind: 'text', content: out.slice(0, 110000) } };
  }
  // 轻量 RTF 控制字清理，常见中英文词条行可继续解析。
  out = out.replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\par[d]?/gi, '\n').replace(/\\cell/gi, '\t').replace(/\\row/gi, '\n').replace(/\\[a-z]+-?\d* ?|[{}]/gi, ' ');
  out = out.split('\n').map((s) => cleanCell(s)).filter(Boolean).join('\n');
  const r = parseTermPlainText(out);
  return { items: r.items, skipped: r.skipped || 0, noteParts: ['RTF 文本已清理控制字后解析'], preview: { kind: 'text', content: out.slice(0, 110000) } };
}

export async function extractRichTermContent(fileName, buffer, options = {}) {
  const name = String(fileName || 'terms').replace(/^.*[\\/]/, '').slice(0, 120) || 'terms';
  const ext = (name.match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (!RICH_TERM_EXTS.has(ext)) throw new Error('不支持该富文档格式');
  if (!buf.length) throw new Error('文件是空的');
  if (buf.length > MAX_RICH_BYTES) throw new Error('文档大小不能超过 20MB');
  if (ext === 'pdf') return { name, format: ext, ...(await extractPdfContent(buf, options.ocrBatch, options.tidyOcr)) };
  if (ext === 'docx') return { name, format: ext, ...(await extractDocxContent(buf)) };
  if (ext === 'doc') return { name, format: ext, ...(await extractDocContent(buf)) };
  if (['xls', 'xlsb', 'ods'].includes(ext)) return { name, format: ext, ...(await extractLegacySheetContent(buf, ext)) };
  if (ext === 'pptx' || ext === 'odp') return { name, format: ext, ...(await extractPptxContent(buf, ext === 'odp')) };
  if (ext === 'odt') return { name, format: ext, ...(await extractPptxContent(buf, true)) };
  const decoded = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : new TextDecoder('utf-8').decode(buf);
  return { name, format: ext, ...extractMarkupContent(decoded, ext) };
}

export function richContentToParsed(fileName, content) {
  const items = (content.items || []).slice(0, 5000);
  if (!items.length) throw new Error('没有从文档中识别到有效词条，将尝试 AI 智能解析');
  const pending = items.filter((x) => !x.fullName || !x.meaning).length;
  const notes = [...(content.noteParts || [])];
  if (content.skipped) notes.push(`${content.skipped} 行非词条或干扰内容已忽略`);
  if (pending) notes.push(`${pending} 个词条待补英文全称/释义，已交由 AI 在后台补全`);
  return { name: content.name || fileName, format: content.format, items, skipped: content.skipped || 0, pending, note: notes.join('；'), sheets: content.sheets || [] };
}
