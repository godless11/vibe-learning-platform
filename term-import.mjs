// AI 术语考试：词库文件解析、代号校验与本地自动评分（无第三方依赖）。
import zlib from 'node:zlib';

const MAX_ITEMS = 5000;
const MAX_XLSX_ENTRY = 32 * 1024 * 1024;
const MAX_XLSX_TOTAL = 64 * 1024 * 1024;
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_.+\-/&#() ]{0,59}$/;
const TERM_SHEET_RE = /专有名词|术语|名词|词汇|词条|缩写|glossary|terms?|abbr|vocab/i;

const clean = (v, max) => String(v ?? '').replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim().slice(0, max);
const keyName = (v) => String(v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const CODE_ALIASES = ['code', 'abbr', 'abbreviation', 'acronym', 'symbol', 'term', 'shortname', '代号', '英文代号', '缩写', '英文缩写', '简称', '术语代号', '术语', '术语名称', '专有名词', '词条', '标记'];
const FULL_ALIASES = ['fullname', 'full', 'english', 'englishname', '英文全称', '全称', '完整名称', '英文名称', '英文全名', '扩写', '展开'];
const MEANING_ALIASES = ['meaning', 'definition', 'desc', 'description', 'cn', 'chinese', 'zh', '释义', '中文释义', '含义', '解释', '定义', '中文含义', '说明', '通俗解释'];

function matchAlias(header, aliases) {
  const k = keyName(header);
  return !!k && aliases.some((a) => keyName(a) === k);
}

// 清理文档里的交叉引用星号、Markdown 包裹符和说明性前缀，但保留模型名里的正常空格。
function cleanCode(v) {
  let c = clean(v, 100).replace(/\*+/g, '').replace(/^[`'“”"]+|[`'“”"]+$/g, '').replace(/[–—]/g, '-').trim();
  if (c.includes(':') || c.includes('：')) {
    const parts = c.split(/[:：]/);
    const tail = (parts.length === 2 ? parts[1] : '').trim();
    if (tail.length >= 2 && tail.length <= 60 && /^[A-Za-z0-9]/.test(tail) && /[A-Za-z]/.test(tail)) c = tail;
  }
  return clean(c, 60);
}

export function isValidTermCode(code) {
  const c = cleanCode(code);
  if (!CODE_RE.test(c) || !/[A-Za-z]/.test(c)) return false;
  if (/^(code|abbr|term|name|full|meaning|全称|代号|缩写|英文代号|专有名词|序号|类别)$/i.test(c)) return false;
  if (/https?:\/\//i.test(c)) return false;
  return true;
}

function xmlDecode(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function decodeText(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* 尝试 Windows 中文编码 */ }
  try { return new TextDecoder('gb18030').decode(b); } catch { return b.toString('utf8'); }
}

function unzipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('这不是有效的 xlsx 文件');
  const count = buf.readUInt16LE(eocd + 10);
  const dirOffset = buf.readUInt32LE(eocd + 16);
  if (!count || dirOffset >= buf.length) throw new Error('xlsx 内没有工作表文件');

  const metas = [];
  let p = dirOffset, total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), compSize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32), localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    total += size;
    if (size > MAX_XLSX_ENTRY || total > MAX_XLSX_TOTAL) throw new Error('xlsx 解压后体积过大，请拆分文件后再上传');
    metas.push({ name, method, compSize, size, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }

  const out = new Map();
  for (const m of metas) {
    if (!m.name.startsWith('xl/') || (!m.name.endsWith('.xml') && !m.name.endsWith('.rels'))) continue;
    const o = m.localOffset;
    if (o + 30 > buf.length || buf.readUInt32LE(o) !== 0x04034b50) continue;
    const dataStart = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
    const raw = buf.subarray(dataStart, dataStart + m.compSize);
    let data;
    if (m.method === 0) data = raw;
    else if (m.method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: MAX_XLSX_ENTRY });
    else continue;
    out.set(m.name, data.toString('utf8'));
  }
  return out;
}

function colIndexFromRef(ref) {
  const m = /^([A-Z]+)/i.exec(String(ref || ''));
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function xmlAttr(tag, attr) {
  const m = String(tag || '').match(new RegExp('(?:^|\\s)' + attr.replace(':', '\\:') + '=(?:"([^"]*)"|\\\'([^\\\']*)\\\')'));
  return m ? (m[1] ?? m[2] ?? '') : '';
}

function normalizeZipTarget(baseDir, target) {
  let t = String(target || '').replace(/\\/g, '/');
  const parts = [];
  const raw = t.startsWith('/') ? t.slice(1).split('/') : (baseDir + '/' + t).split('/');
  for (const p of raw) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop(); else parts.push(p);
  }
  return parts.join('/');
}

function parseSheetXmlRows(xml, shared) {
  const out = [];
  for (const rowMatch of (xml.match(/<(?:[\w]+:)?row\b[\s\S]*?<\/(?:[\w]+:)?row>/g) || [])) {
    const row = [];
    let maxCi = -1;
    for (const cm of (rowMatch.match(/<(?:[\w]+:)?c\b[\s\S]*?<\/(?:[\w]+:)?c>|<(?:[\w]+:)?c\b[^>]*\/>/g) || [])) {
      const open = cm.match(/^<(?:[\w]+:)?c\b([^>]*)>/)?.[1] || cm.replace(/^<(?:[\w]+:)?c\b/, '').replace(/\/>$/, '');
      const ref = open.match(/\br=(?:"([^"]+)"|'([^']+)')/)?.slice(1).find(Boolean) || '';
      const type = open.match(/\bt=(?:"([^"]+)"|'([^']+)')/)?.slice(1).find(Boolean) || '';
      const ci = ref ? colIndexFromRef(ref) : (maxCi + 1);
      if (ci < 0 || ci > 120) continue;
      let val = '';
      const v = cm.match(/<(?:[\w]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?v>/)?.[1];
      if (type === 's') val = shared[Number(v || 0)] ?? '';
      else if (type === 'inlineStr') val = [...cm.matchAll(/<(?:[\w]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?t>/g)].map((m) => xmlDecode(m[1])).join('');
      else if (v !== undefined) val = xmlDecode(v);
      row[ci] = String(val).trim();
      if (ci > maxCi) maxCi = ci;
    }
    if (maxCi >= 0) {
      const cleanRow = Array.from({ length: maxCi + 1 }, (_, i) => String(row[i] ?? ''));
      if (cleanRow.some((x) => x.trim())) out.push(cleanRow);
    }
  }
  return out;
}

function parseXlsxSheets(buf) {
  const files = unzipEntries(buf);
  const shared = [];
  const ssXml = files.get('xl/sharedStrings.xml') || '';
  for (const si of (ssXml.match(/<(?:[\w]+:)?si\b[\s\S]*?<\/(?:[\w]+:)?si>/g) || [])) {
    const texts = [...si.matchAll(/<(?:[\w]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w]+:)?t>/g)].map((m) => xmlDecode(m[1]));
    shared.push(texts.join(''));
  }
  let sheetSpecs = [];
  const wbXml = files.get('xl/workbook.xml') || '', relXml = files.get('xl/_rels/workbook.xml.rels') || '';
  if (wbXml && relXml) {
    const rels = new Map();
    for (const rm of (relXml.match(/<(?:[\w]+:)?Relationship\b[^>]*>/g) || [])) rels.set(xmlAttr(rm, 'Id'), xmlAttr(rm, 'Target'));
    for (const sm of (wbXml.match(/<(?:[\w]+:)?sheet\b[^>]*>/g) || [])) {
      const name = xmlDecode(xmlAttr(sm, 'name')) || ('工作表' + (sheetSpecs.length + 1));
      const rid = xmlAttr(sm, 'r:id');
      const target = normalizeZipTarget('xl', rels.get(rid) || '');
      if (target && files.has(target)) sheetSpecs.push({ name, path: target });
    }
  }
  if (!sheetSpecs.length) {
    sheetSpecs = [...files.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort().map((p, i) => ({ name: '工作表' + (i + 1), path: p }));
  }
  if (!sheetSpecs.length) throw new Error('xlsx 中没有找到工作表');
  return sheetSpecs.map((s) => ({ name: s.name, rows: parseSheetXmlRows(files.get(s.path) || '', shared) }));
}

function parseDelimitedLine(line, delim) {
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === delim && !quoted) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseDelimited(text, delim) {
  const rows = [];
  let row = [], cur = '', quoted = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === delim && !quoted) { row.push(cur.trim()); cur = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur.trim()); cur = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur.trim());
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

function detectTextRows(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sample = lines.slice(0, 8);
  const candidates = ['\t', ',', '|', ';', '，', '；'];
  let best = '', bestScore = 0;
  for (const d of candidates) {
    const counts = sample.map((l) => parseDelimitedLine(l, d).length - 1);
    const positives = counts.filter((n) => n > 0).length;
    if (positives >= Math.min(2, sample.length)) {
      const minCount = Math.min(...counts.filter((n) => n > 0));
      const score = positives * 100 + minCount;
      if (score > bestScore) { bestScore = score; best = d; }
    }
  }
  if (best === '|') return lines.map((l) => parseDelimitedLine(l.replace(/^\|/, '').replace(/\|$/, ''), '|').map((s) => s.trim()));
  if (best) return parseDelimited(text, best);
  return null;
}

function fieldKind(header) {
  const k = keyName(header);
  if (!k) return null;
  if (matchAlias(k, FULL_ALIASES) || /全称|英文名称|扩写|展开/.test(k)) return { kind: 'full', score: matchAlias(k, FULL_ALIASES) ? 10 : 7 };
  if (matchAlias(k, MEANING_ALIASES)) return { kind: 'meaning', score: 10 };
  if (/通俗解释|中文释义/.test(k)) return { kind: 'meaning', score: 9 };
  if (/含义|解释|定义|说明|描述|备注/.test(k)) return { kind: 'meaning', score: 5 };
  if (matchAlias(k, CODE_ALIASES)) return { kind: 'code', score: 10 };
  if (/专有名词|术语|代号|缩写|简称|标记|关键词|词条|编号名称/.test(k) && !/序号/.test(k)) return { kind: 'code', score: 7 };
  return null;
}

function headerMap(row) {
  const best = { code: -1, full: -1, meaning: -1 };
  const scores = { code: 0, full: 0, meaning: 0 };
  (Array.isArray(row) ? row : []).forEach((h, i) => {
    const f = fieldKind(h);
    if (f && f.score > scores[f.kind]) { best[f.kind] = i; scores[f.kind] = f.score; }
  });
  return best.code >= 0 && (best.meaning >= 0 || best.full >= 0) ? { ...best, isHeader: true, score: scores.code + scores.full + scores.meaning } : null;
}

function isSeparatorRow(row) {
  return row.length > 0 && row.every((c) => /^:?-{2,}:?$/.test(String(c || '').trim()));
}

function inferFullNameFromMeaning(code, meaning) {
  const m = String(meaning || '');
  const c = String(code || '');
  const candidates = [];
  // “（Key-Value Cache）”这类括号里的英文展开。
  for (const x of m.matchAll(/[（(]\s*([A-Za-z][A-Za-z0-9.+/#&\- ]{1,80}?)\s*[）)]/g)) candidates.push(x[1]);
  // “bpw 是 bits per weight（…”里的英文全称。
  for (const x of m.matchAll(/(?:^|\s)(?:是|为)\s*([A-Za-z][A-Za-z0-9.+/#&\- ]{2,60}?)(?=\s*[（(，,；;])/g)) candidates.push(x[1]);
  for (const x of m.matchAll(/原名\s*([A-Za-z][A-Za-z0-9.+/#&\- ]{2,60}?)(?=\s*[）)]|[，,；;])/g)) candidates.push(x[1]);
  // “Non-Volatile Memory Express，…”这种直接以英文开头写解释。
  const direct = m.match(/^\s*([A-Za-z][A-Za-z0-9.+/#&\- ]{2,75}?)\s*(?=[（(，,；;：:。])/);
  if (direct) candidates.push(direct[1]);
  const valid = candidates.map((s) => clean(s, 200)).filter((s) => {
    if (s.length < 3 || s.toUpperCase() === c.toUpperCase()) return false;
    if (/^(the|a|an)$/i.test(s)) return false;
    if (c.includes(' ') && s.length <= c.length) return false;
    if (s.split(' ').filter(Boolean).length >= 2) return true;
    return s.length >= 5 && s.length > c.length && !/billion|million|chinese/i.test(s);
  });
  valid.sort((a, b) => b.length - a.length);
  return valid[0] || '';
}

function mergeItem(dedup, code, fullName, meaning) {
  const key = code.toUpperCase(), prev = dedup.get(key) || { code, fullName: '', meaning: '' };
  if (fullName) prev.fullName = fullName;
  if (meaning) prev.meaning = meaning;
  prev.code = code;
  dedup.set(key, prev);
}

function rowsWithMap(nonEmpty, map, start) {
  const dedup = new Map();
  let skipped = 0;
  for (let i = start; i < nonEmpty.length; i++) {
    const r = nonEmpty[i];
    if (isSeparatorRow(r)) continue;
    const repeatedHeader = map.isHeader && headerMap(r) && r[map.code] === r[map.code] && fieldKind(r[map.code])?.kind === 'code';
    if (repeatedHeader) continue;
    const code = cleanCode(map.code >= 0 ? r[map.code] : '');
    let fullName = clean(map.full >= 0 ? r[map.full] : '', 240);
    let meaning = clean(map.meaning >= 0 ? r[map.meaning] : '', 1000);
    if (!fullName && meaning) fullName = inferFullNameFromMeaning(code, meaning);
    if (!isValidTermCode(code)) {
      if (r.filter((x) => String(x || '').trim()).length > 1) skipped++;
      continue;
    }
    mergeItem(dedup, code, fullName, meaning);
  }
  return { items: [...dedup.values()].slice(0, MAX_ITEMS), skipped };
}

function headerlessMap(nonEmpty, termHint) {
  const sample = nonEmpty.slice(0, 30);
  const maxCols = Math.min(30, Math.max(...sample.map((r) => r.length)));
  let code = -1, codeScore = 0;
  for (let c = 0; c < maxCols; c++) {
    const vals = sample.map((r) => cleanCode(r[c] ?? '')).filter(Boolean);
    const valid = vals.filter(isValidTermCode).length;
    const hasAsciiWord = vals.filter((v) => /[A-Za-z]/.test(v)).length;
    const score = valid * 3 + hasAsciiWord;
    if (valid >= (termHint ? 2 : 3) && score > codeScore) { code = c; codeScore = score; }
  }
  if (code < 0) return null;
  let meaning = -1, meaningScore = 0, full = -1, fullScore = 0;
  for (let c = 0; c < maxCols; c++) {
    if (c === code) continue;
    const vals = sample.map((r) => clean(r[c] ?? '', 400)).filter(Boolean);
    const cnChars = vals.reduce((s, v) => s + (v.match(/[一-鿿]/g) || []).length, 0);
    const enLong = vals.filter((v) => !/[一-鿿]/.test(v) && v.length >= 8 && v.length <= 80 && !/https?:/.test(v)).length;
    if (cnChars > meaningScore && cnChars >= 20) { meaningScore = cnChars; meaning = c; }
    if (enLong >= 3 && enLong * 20 > fullScore) { fullScore = enLong * 20; full = c; }
  }
  if (meaning < 0 && full < 0) return null;
  return { code, full, meaning, isHeader: false, score: 1 };
}

function rowsToItemsDetailed(rows, termHint = false) {
  const nonEmpty = rows.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim()));
  if (!nonEmpty.length) return { items: [], skipped: 0, headerFound: false, score: 0 };
  let bestHeader = null, headerIndex = 0;
  for (let i = 0; i < Math.min(20, nonEmpty.length); i++) {
    if (isSeparatorRow(nonEmpty[i])) continue;
    const hm = headerMap(nonEmpty[i]);
    if (hm && (!bestHeader || hm.score > bestHeader.score)) { bestHeader = hm; headerIndex = i; }
  }
  if (bestHeader) {
    const r = rowsWithMap(nonEmpty, bestHeader, headerIndex + 1);
    return { ...r, headerFound: true, score: bestHeader.score };
  }
  const fm = headerlessMap(nonEmpty, termHint);
  if (fm) {
    // 无表头时第一行本身也可能是词条，不能跳过。
    const r = rowsWithMap(nonEmpty, fm, 0);
    return { ...r, headerFound: false, score: 1 };
  }
  // 兼容标准无表头三列文本。
  const firstCode = cleanCode(nonEmpty[0][0] ?? '');
  if (isValidTermCode(firstCode) && nonEmpty[0].length >= 2) {
    const r = rowsWithMap(nonEmpty, { code: 0, full: nonEmpty[0].length > 2 ? 1 : -1, meaning: nonEmpty[0].length > 2 ? 2 : 1, isHeader: false }, 0);
    return { ...r, headerFound: false, score: 0 };
  }
  return { items: [], skipped: 0, headerFound: false, score: 0 };
}

function workbookItems(sheets) {
  const parsed = sheets.map((s) => ({ name: s.name, termHint: TERM_SHEET_RE.test(s.name), ...rowsToItemsDetailed(s.rows, TERM_SHEET_RE.test(s.name)) }));
  const explicit = parsed.filter((p) => p.headerFound && p.items.length);
  const termExplicit = explicit.filter((p) => p.termHint);
  let chosen = termExplicit.length ? termExplicit : explicit;
  if (!chosen.length) {
    const fallback = parsed.filter((p) => p.items.length).sort((a, b) => (b.termHint - a.termHint) || (b.score - a.score) || (b.items.length - a.items.length));
    const topTerm = fallback.filter((p) => p.termHint);
    chosen = topTerm.length ? topTerm : fallback.slice(0, 2);
  }
  const dedup = new Map();
  let skipped = 0;
  for (const sheet of chosen) {
    skipped += sheet.skipped;
    for (const item of sheet.items) mergeItem(dedup, item.code, item.fullName, item.meaning);
  }
  return { items: [...dedup.values()].slice(0, MAX_ITEMS), skipped, sheets: chosen.map((s) => s.name) };
}

function jsonItems(json) {
  let list = json;
  if (!Array.isArray(list) && list && typeof list === 'object') list = list.items || list.terms || list.data || list.rows || list.words;
  if (!Array.isArray(list)) throw new Error('JSON 顶层需要是数组，或包含 items / terms 数组');
  if (list.length && list[0] && !Array.isArray(list[0]) && typeof list[0] === 'object') {
    const dedup = new Map();
    let skipped = 0;
    for (const x of list) {
      const keys = Object.keys(x || {});
      const pickKind = (kind, aliases) => {
        const k = keys.find((key) => matchAlias(key, aliases) || fieldKind(key)?.kind === kind);
        return k !== undefined ? x[k] : '';
      };
      const code = cleanCode(pickKind('code', CODE_ALIASES));
      let fullName = clean(pickKind('full', FULL_ALIASES), 240);
      const meaning = clean(pickKind('meaning', MEANING_ALIASES), 1000);
      if (!fullName && meaning) fullName = inferFullNameFromMeaning(code, meaning);
      if (!isValidTermCode(code)) { skipped++; continue; }
      mergeItem(dedup, code, fullName, meaning);
    }
    return { items: [...dedup.values()].slice(0, MAX_ITEMS), skipped };
  }
  return rowsToItemsDetailed(list);
}

function plainTextItems(text) {
  const direct = detectTextRows(text);
  if (direct) {
    const r = rowsToItemsDetailed(direct);
    if (r.items.length) return { ...r, sheets: [] };
  }
  const dedup = new Map();
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^[-*•]\s+/, '').replace(/^\d+[.、)]\s*/, '').trim();
    if (!line || isSeparatorRow([line])) continue;
    let cells = null;
    for (const sep of ['\t', '|', '→', '=>', '=', '｜']) {
      if (line.includes(sep)) { cells = line.split(sep).map((s) => s.trim()); break; }
    }
    if (!cells) {
      for (const sep of ['，', '；']) {
        const parts = line.split(sep).map((s) => s.trim());
        if (parts.length >= 3) { cells = parts; break; }
      }
    }
    if (!cells) {
      const m = line.match(/^([A-Za-z0-9][A-Za-z0-9_.+\-/]{0,59})\s*(?:[:：,，])\s*(.+)$/);
      if (m) cells = [m[1], '', m[2]];
      else {
        // PDF 文字层和 OCR 常输出「代号  中文解释」，没有逗号或制表符。
        const ms = line.match(/^([A-Za-z0-9][A-Za-z0-9_.+\-/]{1,30})\s{1,}(.+)$/);
        if (ms && isValidTermCode(ms[1]) && /[一-龥]/.test(ms[2]) && ms[2].length >= 4) cells = [ms[1], '', ms[2]];
        else if (line.includes(' ') && !/^[A-Z0-9][A-Z0-9 \-./]{1,30}$/.test(line)) continue; // 避免把普通英文长句当词条
        else cells = [line];
      }
    }
    const code = cleanCode(cells[0]);
    if (!isValidTermCode(code)) continue;
    let fullName = '', meaning = '';
    if (cells.length >= 3) { fullName = clean(cells[1], 240); meaning = clean(cells.slice(2).join('，'), 1000); }
    else if (cells.length === 2) {
      const second = clean(cells[1], 1000);
      if (/[一-龥]/.test(second) && second.length > 12) meaning = second;
      else fullName = second;
    }
    if (!fullName && meaning) fullName = inferFullNameFromMeaning(code, meaning);
    if (fullName || meaning) mergeItem(dedup, code, fullName, meaning);
    else mergeItem(dedup, code, '', '');
  }
  return { items: [...dedup.values()].slice(0, MAX_ITEMS), skipped: 0, sheets: [] };
}

function readSupported(fileName, buffer) {
  const name = String(fileName || 'terms').replace(/^.*[\\/]/, '').slice(0, 120) || 'terms';
  const ext = (name.match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (!buf.length) throw new Error('文件是空的');
  if (buf.length > 4 * 1024 * 1024) throw new Error('单个文件不能超过 4MB');
  if (ext === 'xlsx') return { name, ext, format: 'xlsx', sheets: parseXlsxSheets(buf) };
  if (ext === 'json') {
    let j; try { j = JSON.parse(decodeText(buf)); } catch { throw new Error('JSON 格式不正确'); }
    return { name, ext, format: 'json', json: j };
  }
  if (['csv', 'tsv', 'txt', 'md'].includes(ext)) return { name, ext, format: ext, text: decodeText(buf) };
  throw new Error('支持上传 xlsx、csv、tsv、txt、md、json 格式的词库文件');
}

export function extractTermFilePreview(fileName, buffer) {
  const src = readSupported(fileName, buffer);
  if (src.ext === 'xlsx') {
    return {
      kind: 'sheets',
      sheets: src.sheets.map((s) => ({
        name: s.name,
        rows: s.rows.slice(0, 160).map((r) => r.slice(0, 20).map((v) => clean(v, 180))),
      })),
    };
  }
  if (src.ext === 'json') return { kind: 'json', content: clean(JSON.stringify(src.json), 80000) };
  return { kind: 'text', content: src.text.slice(0, 80000) };
}

export function parseTermFile(fileName, buffer) {
  const src = readSupported(fileName, buffer);
  let result;
  if (src.ext === 'xlsx') result = workbookItems(src.sheets);
  else if (src.ext === 'json') result = jsonItems(src.json);
  else if (src.ext === 'csv') {
    result = rowsToItemsDetailed(parseDelimited(src.text, ','));
    if (!result.items.length) result = plainTextItems(src.text);
    result = { ...result, sheets: [] };
  } else if (src.ext === 'tsv') result = { ...rowsToItemsDetailed(parseDelimited(src.text, '\t')), sheets: [] };
  else result = plainTextItems(src.text);

  if (!result.items.length) throw new Error('没有识别到有效词条，将尝试智能辅助解析');
  const pending = result.items.filter((x) => !x.fullName || !x.meaning).length;
  const notes = [];
  if (result.sheets?.length) notes.push(`从「${result.sheets.join('」「')}」识别`);
  if (result.skipped) notes.push(`${result.skipped} 行非词条或字段不完整，已忽略`);
  if (pending) notes.push(`${pending} 个词条待补英文全称/释义，已交由 AI 在后台补全`);
  return { name: src.name, format: src.format, items: result.items, skipped: result.skipped, pending, note: notes.join('；'), sheets: result.sheets || [] };
}

const normFull = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// 供 term-rich.mjs 复用同一套表头、代号和全称推断规则。
export function parseTermRows(rows, termHint = false) {
  const r = rowsToItemsDetailed(rows, termHint);
  return { items: r.items, skipped: r.skipped || 0, headerFound: !!r.headerFound, score: r.score || 0 };
}
export function parseTermSheets(sheets) { return workbookItems(sheets); }
export function parseTermPlainText(text) { return plainTextItems(text); }

// 校验并规范化 AI 语义判卷结果：按 index 对位，缺题/重题直接判为无效并触发本地兜底。
export function normalizeAiTermGrades(list, questions, answers) {
  if (!Array.isArray(list) || list.length !== questions.length) throw new Error('AI 判卷返回的题目数量不正确');
  const byIndex = new Map();
  list.forEach((item, i) => {
    const idx = item && item.index != null && item.index !== '' ? Number(item.index) : i + 1;
    if (!Number.isInteger(idx) || idx < 1 || idx > questions.length || byIndex.has(idx)) throw new Error('AI 判卷题目序号不完整');
    byIndex.set(idx, item);
  });
  return questions.map((q, i) => {
    const raw = byIndex.get(i + 1) || {};
    const a = answers[i] || {};
    const fullInput = clean(a.full ?? a.fullName ?? '', 240);
    const meaningInput = String(a.meaning ?? '').trim().slice(0, 1000);
    const fullOk = !!fullInput && (raw.fullOk === true || raw.fullOk === 'true');
    let meaningRatio = Number.isFinite(Number(raw.meaningScore)) ? Math.round(Number(raw.meaningScore)) : 0;
    meaningRatio = Math.max(0, Math.min(100, meaningRatio));
    if (!meaningInput) meaningRatio = 0;
    const meaningOk = meaningRatio >= 60;
    const itemScore = Math.round((fullOk ? 50 : 0) + meaningRatio * 0.5);
    return {
      code: q.code, fullInput, meaningInput,
      fullName: String(q.fullName || ''), meaning: String(q.meaning || ''),
      fullOk, meaningRatio, meaningOk, ok: fullOk && meaningOk, itemScore,
      comment: clean(raw.comment, 120),
    };
  });
}

export function gradeTermAnswer(question, answer) {
  const fullInput = clean(answer?.full ?? answer?.fullName ?? '', 240);
  const meaningInput = String(answer?.meaning ?? '').trim().slice(0, 1000);
  const refFull = String(question.fullName || '');
  const aliases = refFull.split(/\s*(?:\/|；|;|\bor\b)\s*/i).map(normFull).filter((s) => s.length >= 2);
  const userNorm = normFull(fullInput);
  const fullOk = !!userNorm && (userNorm === normFull(refFull) || aliases.includes(userNorm));

  const ref = String(question.meaning || '').toLowerCase();
  const user = meaningInput.toLowerCase();
  const tokens = new Set();
  for (const m of (ref.match(/[a-z][a-z0-9.+#-]{2,}/g) || [])) tokens.add(m);
  for (const seg of (ref.match(/[一-鿿]{2,}/g) || [])) {
    if (seg.length <= 5) tokens.add(seg);
    for (let i = 0; i < seg.length - 1; i++) tokens.add(seg.slice(i, i + 2));
  }
  const stop = new Set(['的', '了', '和', '与', '是', '在', '或', '及', '一种', '一个', '可以', '用于', '通过', '进行', '能够', '以及', '把', '被', '它', '其']);
  const wanted = [...tokens].filter((t) => !stop.has(t) && t.length > 1);
  let hit = 0;
  for (const t of wanted) if (user.includes(t)) hit++;
  let ratio = wanted.length ? hit / wanted.length : (user.length >= 4 ? 0.7 : 0);
  if (normFull(user).length > 12 && ref && user.includes(ref.slice(0, Math.min(12, ref.length)))) ratio = 1;
  ratio = Math.max(0, Math.min(1, ratio >= 0.68 ? 1 : ratio / 0.68));
  const meaningOk = ratio >= 0.72;
  const itemScore = Math.round((fullOk ? 50 : 0) + ratio * 50);
  return {
    code: question.code,
    fullInput, meaningInput,
    fullName: refFull, meaning: question.meaning,
    fullOk, meaningRatio: Math.round(ratio * 100), meaningOk,
    ok: fullOk && meaningOk, itemScore,
  };
}
