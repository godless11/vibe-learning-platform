// 平台数据层：SQLite 存标签/收藏、课程定义、全文检索索引、复习计划与复习记录。
// 问答正文仍以 <数据目录>/<slug>/ 下的 JSON 文件为权威存储（兼容学习页原有写入），本模块实时同步索引。
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { gradeTermAnswer } from './term-import.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const str = (v, max = 10000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const arr = (v) => (Array.isArray(v) ? v : []);

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

export function blockPlain(b) {
  if (!b || typeof b !== 'object') return '';
  if (b.t === 'text') return str(b.md);
  if (b.t === 'fold') return str(b.title) + ' ' + str(b.md);
  if (b.t === 'img') return arr(b.items).map((x) => str(x?.caption)).join(' ');
  if (b.t !== 'view') return '';
  const parts = [str(b.title), str(b.alt)];
  for (const k of ['svg']) if (b[k] && typeof b[k] !== 'string') parts.push(JSON.stringify(b[k]));
  if (typeof b.say === 'string') parts.push(b.say);
  if (Array.isArray(b.steps)) for (const s of b.steps) {
    if (typeof s === 'string') parts.push(s);
    else if (s && typeof s === 'object') parts.push(str(s.title), str(s.md), str(s.say));
  }
  if (b.root) parts.push(str(b.root.name));
  if (b.center) parts.push(str(b.center.name));
  if (Array.isArray(b.links)) for (const l of b.links) parts.push(str(l.name || l.label || l.to));
  if (Array.isArray(b.items)) for (const it of b.items) {
    if (typeof it === 'string') parts.push(it);
    else if (it && typeof it === 'object') parts.push(str(it.name), str(it.label), str(it.title), str(it.caption), JSON.stringify(it.values || ''));
  }
  if (Array.isArray(b.rows)) for (const r of b.rows) parts.push(str(r?.aspect), JSON.stringify(r?.values || []));
  if (Array.isArray(b.chain)) parts.push(b.chain.map((x) => str(x?.text || x?.name || x)).join(' '));
  if (Array.isArray(b.events)) for (const e of b.events) parts.push(str(e?.title || e?.label || e?.text), str(e?.year || e?.time));
  if (Array.isArray(b.layers)) for (const l of b.layers) parts.push(str(l?.name || l?.title), str(l?.desc || l?.md));
  if (Array.isArray(b.pairs)) for (const p of b.pairs) parts.push(JSON.stringify(p));
  if (typeof b.code === 'string') parts.push(b.code);
  if (typeof b.tex === 'string') parts.push(b.tex);
  if (typeof b.breaks === 'string') parts.push(b.breaks);
  return parts.filter(Boolean).join(' ');
}

export function qaPlain(qa) {
  return arr(qa?.blocks).map(blockPlain).join(' ').replace(/\s+/g, ' ').trim().slice(0, 30000);
}

function cleanTags(v) {
  return [...new Set(arr(v).map((t) => String(t).replace(/^#/, '').trim().slice(0, 20)).filter(Boolean))].slice(0, 20);
}

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const escapeLike = (s) => s.replace(/[\\%_]/g, (m) => '\\' + m);

export function createPlatform(root) {
  fs.mkdirSync(root, { recursive: true });
  const db = new DatabaseSync(path.join(root, 'platform.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS project_meta (
      slug TEXT PRIMARY KEY,
      tags TEXT NOT NULL DEFAULT '[]',
      pinned INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT '',
      course_id TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      teacher TEXT NOT NULL DEFAULT '',
      cover TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS qa_index (
      slug TEXT NOT NULL,
      id TEXT NOT NULL,
      at TEXT NOT NULL DEFAULT '',
      q TEXT NOT NULL DEFAULT '',
      plain TEXT NOT NULL DEFAULT '',
      retell INTEGER NOT NULL DEFAULT 0,
      lesson INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (slug, id)
    );
    CREATE INDEX IF NOT EXISTS idx_qa_slug ON qa_index(slug);
    CREATE INDEX IF NOT EXISTS idx_qa_q ON qa_index(q);
    CREATE TABLE IF NOT EXISTS review_items (
      key TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      qa TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      due_at TEXT NOT NULL,
      interval_days INTEGER NOT NULL DEFAULT 0,
      reps INTEGER NOT NULL DEFAULT 0,
      last_grade TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_review_due ON review_items(due_at);
    CREATE TABLE IF NOT EXISTS review_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL,
      slug TEXT NOT NULL,
      qa TEXT NOT NULL,
      grade TEXT NOT NULL,
      at TEXT NOT NULL,
      day TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_review_day ON review_logs(day);
    CREATE TABLE IF NOT EXISTS term_files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT '',
      stored_name TEXT NOT NULL DEFAULT '',
      imported INTEGER NOT NULL DEFAULT 0,
      skipped INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS term_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code_key TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT '',
      meaning TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS term_file_items (
      file_id TEXT NOT NULL,
      term_id INTEGER NOT NULL,
      PRIMARY KEY (file_id, term_id)
    );
    CREATE INDEX IF NOT EXISTS idx_term_link_term ON term_file_items(term_id);
    CREATE TABLE IF NOT EXISTS term_exams (
      day TEXT PRIMARY KEY,
      questions TEXT NOT NULL,
      draft TEXT NOT NULL DEFAULT '[]',
      result TEXT NOT NULL DEFAULT '',
      score REAL NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS term_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const stmtGetMeta = db.prepare('SELECT * FROM project_meta WHERE slug = ?');
  const stmtAllMeta = db.prepare('SELECT * FROM project_meta');
  const stmtUpsertMeta = db.prepare(`
    INSERT INTO project_meta (slug, tags, pinned, category, course_id) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET tags=excluded.tags, pinned=excluded.pinned, category=excluded.category, course_id=excluded.course_id
  `);
  const stmtUpsertQA = db.prepare(`
    INSERT INTO qa_index (slug, id, at, q, plain, retell, lesson) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug, id) DO UPDATE SET at=excluded.at, q=excluded.q, plain=excluded.plain, retell=excluded.retell, lesson=excluded.lesson
  `);
  const stmtDelQA = db.prepare('DELETE FROM qa_index WHERE slug = ? AND id = ?');
  const stmtDelProjQA = db.prepare('DELETE FROM qa_index WHERE slug = ?');
  const stmtUpsertReviewSeed = db.prepare(`
    INSERT OR IGNORE INTO review_items (key, slug, qa, title, due_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
  `);

  function upsertQA(slug, qa) {
    if (!SLUG_RE.test(slug) || !qa || !/^[A-Za-z0-9_-]{1,80}$/.test(String(qa.id || ''))) return;
    stmtUpsertQA.run(slug, qa.id, str(qa.at, 40), str(qa.q, 2000), qaPlain(qa), qa.retell ? 1 : 0, qa.lesson ? 1 : 0);
    // 复述过的主回答自动排入复习（只补没排过的，不覆盖已有计划）
    if (qa.retell && qa.thread && qa.retell.qa) {
      const due = new Date(Date.now() + 86400 * 1000).toISOString();
      stmtUpsertReviewSeed.run(slug + ':' + qa.retell.qa, slug, qa.retell.qa, '', due, new Date().toISOString());
    }
  }

  function syncProject(slug) {
    if (!SLUG_RE.test(slug)) return;
    const dir = path.join(root, slug);
    if (!fs.existsSync(path.join(dir, 'topic.json'))) { stmtDelProjQA.run(slug); return; }
    const topic = readJson(path.join(dir, 'topic.json')) || {};
    const grp = topic.series?.id ? topic.series : (topic.course?.id && topic.course?.video ? topic.course : null);
    if (grp) {
      const cid = str(grp.id, 80);
      const exists = db.prepare('SELECT id FROM courses WHERE id = ?').get(cid);
      if (!exists && str(grp.name)) {
        const now = new Date().toISOString();
        db.prepare('INSERT OR IGNORE INTO courses (id, name, teacher, description, cover, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(cid, str(grp.name, 80), str(grp.teacher, 80), '', '/api/cover/' + encodeURIComponent(cid) + '.svg', now, now);
      }
    }
    const qaDir = path.join(dir, 'data', 'qa');
    let files = [];
    try { files = fs.readdirSync(qaDir).filter((n) => n.endsWith('.json')); } catch { /* none */ }
    const ids = new Set();
    db.exec('BEGIN');
    try {
      for (const n of files) {
        const qa = readJson(path.join(qaDir, n));
        if (qa && qa.id) { upsertQA(slug, qa); ids.add(qa.id); }
      }
      const rows = db.prepare('SELECT id FROM qa_index WHERE slug = ?').all(slug);
      for (const r of rows) if (!ids.has(r.id)) stmtDelQA.run(slug, r.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function reconcileAll() {
    let dirs = [];
    try { dirs = fs.readdirSync(root).filter((d) => SLUG_RE.test(d) && fs.existsSync(path.join(root, d, 'topic.json'))); } catch { /* none */ }
    const keep = new Set(dirs);
    for (const r of db.prepare('SELECT DISTINCT slug FROM qa_index').all()) if (!keep.has(r.slug)) stmtDelProjQA.run(r.slug);
    for (const slug of dirs) { try { syncProject(slug); } catch (e) { console.error('索引同步失败', slug, e.message); } }
  }

  function metaRow(slug) {
    const r = stmtGetMeta.get(slug);
    if (!r) return { tags: [], pinned: false, category: '', courseId: '' };
    return { tags: JSON.parse(r.tags || '[]'), pinned: !!r.pinned, category: r.category || '', courseId: r.course_id || '' };
  }

  function getMetaMap() {
    const out = {};
    for (const r of stmtAllMeta.all()) {
      out[r.slug] = { tags: JSON.parse(r.tags || '[]'), pinned: !!r.pinned, category: r.category || '', courseId: r.course_id || '' };
    }
    return out;
  }

  function setTopicMeta(slug, patch) {
    if (!SLUG_RE.test(slug)) return metaRow(slug);
    const cur = metaRow(slug);
    const next = {
      tags: patch.tags !== undefined ? cleanTags(patch.tags) : cur.tags,
      pinned: patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : (cur.pinned ? 1 : 0),
      category: patch.category !== undefined ? str(patch.category, 30) : cur.category,
      course_id: patch.courseId !== undefined ? str(patch.courseId, 80) : cur.courseId,
    };
    stmtUpsertMeta.run(slug, JSON.stringify(next.tags), next.pinned, next.category, next.course_id);
    return metaRow(slug);
  }

  function listCourses() {
    const rows = db.prepare('SELECT * FROM courses ORDER BY updated_at DESC, created_at DESC').all();
    const out = rows.map((r) => ({ id: r.id, name: r.name, description: r.description, teacher: r.teacher, cover: r.cover || defaultCoverUrl(r.id), createdAt: r.created_at }));
    // 如果某个 topic 里写了 course 但还没建 course 行，补出来
    const seen = new Set(out.map((c) => c.id));
    for (const r of db.prepare("SELECT DISTINCT course_id FROM project_meta WHERE course_id != ''").all()) {
      if (!seen.has(r.course_id)) { out.push({ id: r.course_id, name: r.course_id, description: '', teacher: '', cover: defaultCoverUrl(r.course_id), createdAt: '' }); seen.add(r.course_id); }
    }
    return out;
  }

  function defaultCoverUrl(id) { return '/api/cover/' + encodeURIComponent(id) + '.svg'; }

  function saveCourse(input) {
    const name = str(input.name, 80);
    if (!name) throw new Error('课程名称不能为空');
    const now = new Date().toISOString();
    let id = str(input.id, 80) || '';
    if (id && !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error('课程 id 格式不正确');
    if (!id) { do { id = 'c' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); } while (db.prepare('SELECT id FROM courses WHERE id = ?').get(id)); }
    const old = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
    const cover = str(input.cover, 500) || old?.cover || defaultCoverUrl(id);
    db.prepare(`INSERT INTO courses (id, name, description, teacher, cover, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, teacher=excluded.teacher, cover=excluded.cover, updated_at=excluded.updated_at`)
      .run(id, name, str(input.description, 300), str(input.teacher, 80), cover, old?.created_at || now, now);
    return listCourses().find((c) => c.id === id);
  }

  // 把项目归入/移出某个课程（同时写 topic.json 的 course 字段，让原有课程页直接可用）
  function assignCourse(slug, courseId, courseNo) {
    if (!SLUG_RE.test(slug)) throw new Error('bad slug');
    const tf = path.join(root, slug, 'topic.json');
    const topic = readJson(tf);
    if (!topic) throw new Error('项目不存在');
    courseId = str(courseId, 80);
    if (!courseId) {
      delete topic.series;
      setTopicMeta(slug, { courseId: '' });
    } else {
      let course = listCourses().find((c) => c.id === courseId);
      if (!course) course = saveCourse({ id: courseId, name: courseId });
      const prev = topic.series || {};
      topic.series = {
        id: course.id, name: course.name, teacher: course.teacher || prev.teacher || '',
        no: Number.isFinite(+courseNo) && +courseNo > 0 ? +courseNo : prev.no || (listCoursesCount(courseId) + 1),
      };
      setTopicMeta(slug, { courseId: course.id });
    }
    const tmp = `${tf}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(topic, null, 2) + '\n');
    fs.renameSync(tmp, tf);
    return topic.course || null;
  }

  const listCoursesCount = (courseId) => {
    try { return fs.readdirSync(root).filter((d) => SLUG_RE.test(d)).filter((d) => { const t = readJson(path.join(root, d, 'topic.json')); return (t?.series?.id || t?.course?.id) === courseId; }).length; } catch { return 0; }
  };

  function search({ q = '', tag = '' } = {}) {
    const words = String(q || '').split(/\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
    const metas = getMetaMap();
    const passTag = (slug) => {
      if (!tag) return true;
      const m = metas[slug];
      return !!(m && m.tags.includes(tag));
    };
    const allSlugs = db.prepare('SELECT DISTINCT slug FROM qa_index').all().map((r) => r.slug);
    const metaSlugs = new Set([...allSlugs, ...Object.keys(metas)]);

    if (!words.length) {
      return { slugs: [...metaSlugs].filter(passTag), matches: [] };
    }

    const cond = words.map(() => "(q LIKE ? ESCAPE '\\' OR plain LIKE ? ESCAPE '\\')").join(' AND ');
    const params = words.flatMap((w) => { const k = '%' + escapeLike(w) + '%'; return [k, k]; });
    const rows = db.prepare(`SELECT slug, id, at, q, plain FROM qa_index WHERE ${cond} ORDER BY at DESC LIMIT 3000`).all(...params);
    const byProj = new Map();
    const strict = new Set();
    const matches = [];
    const pickedPerProj = new Map();
    for (const r of rows) {
      if (!passTag(r.slug)) continue;
      byProj.set(r.slug, (byProj.get(r.slug) || 0) + 1);
    }
    const sortedRows = [...rows].sort((a, b) => (byProj.get(b.slug) || 0) - (byProj.get(a.slug) || 0) || String(b.at).localeCompare(String(a.at)));
    for (const r of sortedRows) {
      if (!passTag(r.slug)) continue;
      strict.add(r.slug);
      const n = pickedPerProj.get(r.slug) || 0;
      if (n >= 2 || matches.length >= 80) continue;
      pickedPerProj.set(r.slug, n + 1);
      const text = r.plain || r.q || '';
      const firstIdx = words.map((w) => text.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
      const start = Math.max(0, firstIdx - 30);
      const snippet = (start > 0 ? '…' : '') + text.slice(start, start + 120) + (text.length > start + 120 ? '…' : '');
      matches.push({ slug: r.slug, qaId: r.id, q: r.q, snippet, at: r.at });
    }
    // 标题或 scope 里直接命中所有关键词的项目也算匹配
    for (const s of metaSlugs) {
      if (strict.has(s) || !passTag(s)) continue;
      const t = readJson(path.join(root, s, 'topic.json'));
      const tText = String(t?.title || '') + ' ' + String(t?.scope || '');
      if (words.every((w) => tText.includes(w))) strict.add(s);
    }
    const orderedSlugs = [...new Set([...matches.map((m) => m.slug), ...[...strict].sort()])];
    return { slugs: orderedSlugs, matches: matches.slice(0, 80) };
  }

  function addReview({ slug, qaIds, all }) {
    if (!SLUG_RE.test(slug)) throw new Error('bad slug');
    const now = new Date().toISOString();
    let rows = [];
    if (all) rows = db.prepare("SELECT id, q FROM qa_index WHERE slug = ? AND lesson = 0 AND retell = 0").all(slug);
    else if (Array.isArray(qaIds)) {
      const st = db.prepare('SELECT id, q FROM qa_index WHERE slug = ? AND id = ?');
      for (const id of qaIds.slice(0, 200)) { const r = st.get(slug, String(id)); if (r) rows.push(r); }
    }
    const st = db.prepare(`
      INSERT INTO review_items (key, slug, qa, title, due_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO NOTHING
    `);
    let added = 0;
    for (const r of rows) {
      const info = st.run(slug + ':' + r.id, slug, r.id, r.q, now, now);
      if (Number(info.changes)) added++;
    }
    return { added };
  }

  function reviewSummary() {
    const now = new Date();
    const nowIso = now.toISOString();
    const dueRows = db.prepare('SELECT * FROM review_items WHERE due_at <= ? ORDER BY due_at ASC LIMIT 100').all(nowIso);
    const titles = new Map();
    const titleOf = (slug) => {
      if (!titles.has(slug)) titles.set(slug, str(readJson(path.join(root, slug, 'topic.json'))?.title, 80) || slug);
      return titles.get(slug);
    };
    const due = dueRows.map((r) => {
      const item = r.title ? r : db.prepare('SELECT q FROM qa_index WHERE slug = ? AND id = ?').get(r.slug, r.qa);
      const title = r.title || item?.q || '';
      if (!r.title && title) db.prepare('UPDATE review_items SET title = ? WHERE key = ?').run(title, r.key);
      return { key: r.key, slug: r.slug, qa: r.qa, title, project: titleOf(r.slug), interval: r.interval_days, reps: r.reps, dueAt: r.due_at };
    });

    // 近 35 天复习打卡记录 + 未来 7 天到期预报
    const logs = new Map(db.prepare('SELECT day, COUNT(*) AS c FROM review_logs GROUP BY day').all().map((r) => [r.day, r.c]));
    const history = [];
    for (let i = 34; i >= 0; i--) {
      const d = new Date(now); d.setDate(d.getDate() - i);
      const k = dayKey(d);
      history.push({ day: k, count: logs.get(k) || 0 });
    }
    const dueDates = db.prepare('SELECT due_at FROM review_items WHERE due_at > ?').all(nowIso);
    const forecast = [];
    for (let i = 0; i <= 7; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i);
      const k = dayKey(d);
      const c = i === 0 ? due.length : dueDates.filter((r) => dayKey(new Date(r.due_at)) === k).length;
      forecast.push({ day: k, label: i === 0 ? '今天' : i === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()}`, count: c });
    }
    const total = db.prepare('SELECT COUNT(*) AS c FROM review_items').get().c;
    return { dueCount: due.length, due: due.slice(0, 30), history, forecast, total };
  }

  function gradeReview(key, grade) {
    const item = db.prepare('SELECT * FROM review_items WHERE key = ?').get(String(key || ''));
    if (!item) return null;
    grade = ['again', 'hard', 'good'].includes(grade) ? grade : 'good';
    const now = new Date();
    let interval = item.interval_days || 0;
    let reps = item.reps || 0;
    let dueAt;
    if (grade === 'again') {
      interval = 0; reps = 0;
      dueAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString(); // 30 分钟后再来一次
    } else if (grade === 'hard') {
      interval = Math.max(1, Math.round((interval || 1) * 1.3));
      dueAt = new Date(now.getTime() + interval * 86400000).toISOString();
    } else {
      interval = reps === 0 ? 2 : reps === 1 ? 4 : Math.max(2, Math.round(interval * 2.5));
      reps++;
      dueAt = new Date(now.getTime() + interval * 86400000).toISOString();
    }
    const nowIso = now.toISOString();
    db.prepare('UPDATE review_items SET due_at = ?, interval_days = ?, reps = ?, last_grade = ?, updated_at = ? WHERE key = ?')
      .run(dueAt, interval, reps, grade, nowIso, key);
    db.prepare('INSERT INTO review_logs (key, slug, qa, grade, at, day) VALUES (?, ?, ?, ?, ?, ?)')
      .run(key, item.slug, item.qa, grade, nowIso, dayKey(now));
    return { nextDue: dueAt, intervalDays: interval };
  }

  // ---------- AI 术语词库与每日考试 ----------
  const ACTIVE_TERM_SQL = "EXISTS (SELECT 1 FROM term_file_items fi WHERE fi.term_id = t.id)";
  const READY_TERM_SQL = "t.full_name != '' AND t.meaning != ''";

  function termStats() {
    const active = db.prepare(`SELECT COUNT(*) AS c FROM term_items t WHERE ${ACTIVE_TERM_SQL}`).get().c;
    const ready = db.prepare(`SELECT COUNT(*) AS c FROM term_items t WHERE ${READY_TERM_SQL} AND ${ACTIVE_TERM_SQL}`).get().c;
    const files = db.prepare('SELECT COUNT(*) AS c FROM term_files').get().c;
    return { readyCount: ready, pendingCount: active - ready, totalCount: active, fileCount: files };
  }

  function importTermFile({ id, name, format = '', storedName = '', items = [], skipped = 0, message = '' }) {
    const now = new Date().toISOString();
    const fileName = str(name, 120) || 'terms';
    const prevFile = db.prepare('SELECT id, stored_name FROM term_files WHERE name = ? COLLATE NOCASE').get(fileName);
    const fid = prevFile ? prevFile.id : (/^[A-Za-z0-9_-]{1,40}$/.test(String(id || '')) ? id : ('tf' + randomInt(0x10000000, 0xffffffff).toString(36)));
    const sel = db.prepare('SELECT id, full_name, meaning FROM term_items WHERE code_key = ?');
    const ins = db.prepare('INSERT INTO term_items (code_key, code, full_name, meaning, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
    const upd = db.prepare('UPDATE term_items SET code = ?, full_name = ?, meaning = ?, updated_at = ? WHERE id = ?');
    const link = db.prepare('INSERT OR IGNORE INTO term_file_items (file_id, term_id) VALUES (?, ?)');
    let termCount = 0;
    db.exec('BEGIN');
    try {
      if (prevFile) {
        db.prepare('DELETE FROM term_file_items WHERE file_id = ?').run(fid);
        db.prepare('DELETE FROM term_files WHERE id = ?').run(fid);
        db.prepare('DELETE FROM term_items WHERE NOT EXISTS (SELECT 1 FROM term_file_items fi WHERE fi.term_id = term_items.id)').run();
      }
      db.prepare('INSERT INTO term_files (id, name, format, stored_name, imported, skipped, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(fid, fileName, str(format, 20), str(storedName, 180), items.length, Number(skipped) || 0, str(message, 300), now);
      for (const item of items.slice(0, 5000)) {
        const code = str(item.code, 40), key = code.toUpperCase();
        if (!code) continue;
        const fullName = str(item.fullName, 240), meaning = str(item.meaning, 1000);
        const old = sel.get(key);
        let tid;
        if (old) {
          tid = old.id;
          upd.run(code, fullName || old.full_name, meaning || old.meaning, now, tid);
        } else {
          tid = Number(ins.run(key, code, fullName, meaning, now, now).lastInsertRowid);
        }
        link.run(fid, tid);
        termCount++;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { id: fid, termCount, replacedStoredName: prevFile?.stored_name || '' };
  }

  function termBank({ query = '', limit = 400 } = {}) {
    const files = db.prepare(`SELECT f.*,
      (SELECT COUNT(*) FROM term_file_items fi WHERE fi.file_id = f.id) AS total,
      (SELECT COUNT(*) FROM term_file_items fi JOIN term_items t ON t.id = fi.term_id WHERE fi.file_id = f.id AND (t.full_name = '' OR t.meaning = '')) AS pending
      FROM term_files f ORDER BY f.created_at DESC, f.rowid DESC`).all().map((f) => ({
      id: f.id, name: f.name, format: f.format, total: f.total, pending: f.pending, ready: f.total - f.pending,
      skipped: f.skipped, message: f.message || '', createdAt: f.created_at,
      downloadUrl: f.stored_name ? '/api/term-file-download?id=' + encodeURIComponent(f.id) : '',
    }));
    const q = '%' + str(query, 80).replace(/[%_]/g, '') + '%';
    const lim = Math.max(1, Math.min(1000, Number(limit) || 400));
    const terms = db.prepare(`SELECT t.*,
      (SELECT GROUP_CONCAT(f.name, '、') FROM term_files f JOIN term_file_items fi ON f.id = fi.file_id WHERE fi.term_id = t.id) AS source_names
      FROM term_items t WHERE ${ACTIVE_TERM_SQL}
      AND (? = '%%' OR t.code LIKE ? OR t.full_name LIKE ? OR t.meaning LIKE ?)
      ORDER BY CASE WHEN t.full_name = '' OR t.meaning = '' THEN 0 ELSE 1 END, t.code COLLATE NOCASE ASC LIMIT ?`).all(q, q, q, q, lim).map((t) => ({
      id: t.id, code: t.code, fullName: t.full_name, meaning: t.meaning, ready: !!(t.full_name && t.meaning),
      source: t.source_names || '', updatedAt: t.updated_at,
    }));
    return { files, terms, ...termStats() };
  }

  function termFileRecord(id) {
    const r = db.prepare('SELECT id, name, stored_name FROM term_files WHERE id = ?').get(String(id || ''));
    return r ? { id: r.id, name: r.name, storedName: r.stored_name } : null;
  }

  function deleteTermFile(id) {
    const row = db.prepare('SELECT stored_name FROM term_files WHERE id = ?').get(String(id || ''));
    if (!row) return null;
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM term_file_items WHERE file_id = ?').run(String(id));
      db.prepare('DELETE FROM term_files WHERE id = ?').run(String(id));
      db.prepare('DELETE FROM term_items WHERE NOT EXISTS (SELECT 1 FROM term_file_items fi WHERE fi.term_id = term_items.id)').run();
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return row.stored_name || '';
  }

  function deleteTermItem(id) {
    const tid = Number(id);
    if (!Number.isInteger(tid) || tid <= 0) return false;
    db.prepare('DELETE FROM term_file_items WHERE term_id = ?').run(tid);
    db.prepare('DELETE FROM term_items WHERE id = ? AND NOT EXISTS (SELECT 1 FROM term_file_items fi WHERE fi.term_id = term_items.id)').run(tid);
    return true;
  }

  function updateTermItem(id, input) {
    const tid = Number(id);
    const fullName = str(input?.fullName, 240), meaning = str(input?.meaning, 1000);
    if (!fullName || !meaning) throw new Error('英文全称和释义都要填写完整');
    const info = db.prepare('UPDATE term_items SET full_name = ?, meaning = ?, updated_at = ? WHERE id = ?').run(fullName, meaning, new Date().toISOString(), tid);
    if (!Number(info.changes)) throw new Error('词条不存在');
    return true;
  }

  function pendingTermItems(fileId = '', limit = 80) {
    const lim = Math.max(1, Math.min(200, Number(limit) || 80));
    const base = `SELECT DISTINCT t.id, t.code, t.full_name AS fullName, t.meaning FROM term_items t
      JOIN term_file_items fi ON fi.term_id = t.id JOIN term_files f ON f.id = fi.file_id
      WHERE (t.full_name = '' OR t.meaning = '')`;
    if (fileId) return db.prepare(base + ' AND f.id = ? ORDER BY t.id LIMIT ?').all(String(fileId), lim).map((r) => ({ ...r }));
    return db.prepare(base + ' ORDER BY t.id LIMIT ?').all(lim).map((r) => ({ ...r }));
  }

  function pendingTermFileIds() {
    return db.prepare(`SELECT DISTINCT f.id FROM term_files f JOIN term_file_items fi ON fi.file_id = f.id
      JOIN term_items t ON t.id = fi.term_id WHERE t.full_name = '' OR t.meaning = '' ORDER BY f.created_at ASC`).all().map((r) => r.id);
  }

  function applyTermFill(updates = []) {
    const sel = db.prepare('SELECT full_name, meaning FROM term_items WHERE id = ?');
    const upd = db.prepare('UPDATE term_items SET full_name = ?, meaning = ?, updated_at = ? WHERE id = ?');
    const now = new Date().toISOString();
    let completed = 0;
    db.exec('BEGIN');
    try {
      for (const u of updates.slice(0, 200)) {
        const old = sel.get(Number(u.id));
        if (!old) continue;
        const full = str(u.fullName, 240) || old.full_name, meaning = str(u.meaning, 1000) || old.meaning;
        upd.run(full, meaning, now, Number(u.id));
        if (full && meaning) completed++;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { completed, remaining: termStats().pendingCount };
  }

  function getTermSetting(key, fallback) {
    return db.prepare('SELECT value FROM term_settings WHERE key = ?').get(key)?.value ?? fallback;
  }
  function putTermSetting(key, value) {
    db.prepare('INSERT INTO term_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
  }
  function termSettings() {
    const time = getTermSetting('schedule_time', '20:00');
    return { time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '20:00', reminderEnabled: getTermSetting('reminder_enabled', '1') !== '0', examSize: 10 };
  }
  function setTermSettings(input = {}) {
    if (input.time !== undefined) {
      const time = String(input.time || '');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('考试时间需使用 HH:MM 格式');
      putTermSetting('schedule_time', time);
    }
    if (input.reminderEnabled !== undefined) putTermSetting('reminder_enabled', input.reminderEnabled ? '1' : '0');
    return termSettings();
  }

  const parseArr = (s, fallback = []) => { try { const v = JSON.parse(s || ''); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
  function termExamRow(day = dayKey()) { return db.prepare('SELECT * FROM term_exams WHERE day = ?').get(day); }

  function termExamView(row) {
    if (!row) return null;
    const qs = parseArr(row.questions);
    const base = { day: row.day, count: qs.length, createdAt: row.created_at, updatedAt: row.updated_at, submitted: !!row.submitted_at, score: row.score || 0, submittedAt: row.submitted_at || '' };
    if (row.submitted_at) {
      const result = parseArr(row.result);
      return { ...base, gradingMode: result[0]?.gradingMode || 'local', gradingMessage: result[0]?.gradingMessage || '', questions: result };
    }
    const draft = parseArr(row.draft);
    return { ...base, questions: qs.map((q) => ({ code: q.code })), draft: qs.map((_, i) => ({ full: draft[i]?.full || '', meaning: draft[i]?.meaning || '' })) };
  }

  function cleanDraftAnswers(qs, answers) {
    const arrA = Array.isArray(answers) ? answers : [];
    return qs.map((_, i) => ({ full: str(arrA[i]?.full ?? arrA[i]?.fullName, 240), meaning: str(arrA[i]?.meaning, 1000) }));
  }

  function readyTermPool() {
    return db.prepare(`SELECT t.id, t.code, t.full_name AS fullName, t.meaning FROM term_items t WHERE ${READY_TERM_SQL} AND ${ACTIVE_TERM_SQL}`).all();
  }
  function shuffleList(list) {
    const arrL = list.slice();
    for (let i = arrL.length - 1; i > 0; i--) { const j = randomInt(i + 1); const t = arrL[i]; arrL[i] = arrL[j]; arrL[j] = t; }
    return arrL;
  }
  function drawRandomTerms(excludeIds = [], count = 10) {
    const ex = new Set(excludeIds.map(Number));
    const pool = shuffleList(readyTermPool()).filter((x) => !ex.has(x.id));
    return pool.slice(0, count).map((x) => ({ id: x.id, code: x.code, fullName: x.fullName, meaning: x.meaning }));
  }
  const reviewPickKey = (day) => 'review_pick:' + day;

  // 今日试卷复习：未开考时先在服务端确定并保存这套复习题（带答案），开考时优先用同一套题。
  function termExamReview({ query = '', day = dayKey(), all = false } = {}) {
    const row = termExamRow(day);
    let items = [], started = false, submitted = false;
    if (row) {
      started = true; submitted = !!row.submitted_at;
      const snap = parseArr(row.questions);
      const liveByKey = submitted ? new Map(db.prepare(`SELECT code_key, full_name, meaning FROM term_items t WHERE ${ACTIVE_TERM_SQL}`).all().map((t) => [t.code_key, t])) : null;
      items = snap.map((q) => {
        const live = liveByKey ? liveByKey.get(String(q.code || '').toUpperCase()) : null;
        return { code: q.code, fullName: live ? live.full_name : (q.fullName || ''), meaning: live ? live.meaning : (q.meaning || '') };
      });
    } else {
      const pool = readyTermPool();
      const targetCount = Math.min(10, pool.length);
      const savedIds = parseArr(getTermSetting(reviewPickKey(day), '[]')).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const byId = new Map(pool.map((x) => [x.id, x]));
      const chosen = savedIds.map((id) => byId.get(id)).filter(Boolean);
      const chosenIds = chosen.map((x) => x.id);
      if (chosen.length < targetCount) chosen.push(...drawRandomTerms(chosenIds, targetCount - chosen.length));
      putTermSetting(reviewPickKey(day), JSON.stringify(chosen.map((x) => x.id)));
      items = chosen.map((x) => ({ code: x.code, fullName: x.fullName, meaning: x.meaning }));
    }
    const q = str(query, 80);
    const terms = (all || q) ? termBank({ query: q, limit: 200 }).terms.filter((t) => t.ready).map((t) => ({ code: t.code, fullName: t.fullName, meaning: t.meaning })) : [];
    return { ok: true, day, paper: { day, started, submitted, count: items.length, items }, terms, ...termStats() };
  }

  // 复习时修改错误答案：写进词库（不在词库或缺关联时自动并入「复习修正词库」文件并关联），未交卷试卷快照同步更新判卷依据；已交卷历史成绩不动。
  function updateTermReviewItem({ code, fullName, meaning } = {}, day = dayKey()) {
    const c = str(code, 40), full = str(fullName, 240), mean = str(meaning, 1000);
    if (!c) throw new Error('缺少词条代号');
    if (!full || !mean) throw new Error('英文全称和释义都要填写完整');
    const key = c.toUpperCase(), now = new Date().toISOString();
    let updatedExamQuestions = 0;
    db.exec('BEGIN');
    try {
      const old = db.prepare('SELECT id FROM term_items WHERE code_key = ?').get(key);
      let tid;
      if (old) {
        tid = old.id;
        db.prepare('UPDATE term_items SET code = ?, full_name = ?, meaning = ?, updated_at = ? WHERE id = ?').run(c, full, mean, now, tid);
      } else {
        tid = Number(db.prepare('INSERT INTO term_items (code_key, code, full_name, meaning, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(key, c, full, mean, now, now).lastInsertRowid);
      }
      const linked = db.prepare('SELECT 1 AS x FROM term_file_items WHERE term_id = ? LIMIT 1').get(tid);
      if (!linked) {
        let mf = db.prepare("SELECT id FROM term_files WHERE format = 'manual' ORDER BY created_at ASC LIMIT 1").get();
        if (!mf) {
          const fid = 'tfm' + randomInt(0x10000000, 0x3fffffff).toString(36);
          db.prepare("INSERT INTO term_files (id, name, format, stored_name, imported, skipped, message, created_at) VALUES (?, ?, 'manual', '', 0, 0, ?, ?)")
            .run(fid, '复习修正补充词库', '在复习试卷时手动修改或补充的词条，保存在服务端词库中并参与抽考', now);
          mf = { id: fid };
        }
        db.prepare('INSERT OR IGNORE INTO term_file_items (file_id, term_id) VALUES (?, ?)').run(mf.id, tid);
      }
      const row = termExamRow(day);
      if (row && !row.submitted_at) {
        const qs = parseArr(row.questions);
        for (const q of qs) {
          if (String(q.code || '').toUpperCase() === key || Number(q.id) === Number(tid)) {
            q.code = c; q.fullName = full; q.meaning = mean; updatedExamQuestions++;
          }
        }
        if (updatedExamQuestions) db.prepare('UPDATE term_exams SET questions = ?, updated_at = ? WHERE day = ?').run(JSON.stringify(qs), now, day);
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    const rev = termExamReview({ day, all: true });
    return { ...rev, updatedExamQuestions, savedCode: c };
  }

  function shuffleTermReview(day = dayKey()) {
    if (termExamRow(day)) throw new Error('今日考试已开考，复习试卷已与今日考题保持一致');
    const picked = drawRandomTerms([], 10);
    if (!picked.length) throw new Error('词库还没有可考词条，请先上传词库或等待 AI 补全释义');
    putTermSetting(reviewPickKey(day), JSON.stringify(picked.map((x) => x.id)));
    return termExamReview({ day });
  }

  function startTermExam({ redraw = false, day = dayKey() } = {}) {
    const old = termExamRow(day);
    if (old && !redraw) return termExamView(old);
    if (old?.submitted_at) throw new Error('今天的考试已经交卷，明天再参加新一场吧');
    const pool = readyTermPool();
    if (!pool.length) throw new Error('词库还没有可考词条，请先上传词库或等待 AI 补全释义');
    let picked = [];
    if (!redraw) {
      const key = reviewPickKey(day);
      const savedIds = parseArr(getTermSetting(key, '[]')).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const byId = new Map(pool.map((x) => [x.id, x]));
      const chosen = savedIds.map((id) => byId.get(id)).filter(Boolean);
      const targetCount = Math.min(10, pool.length);
      if (chosen.length < targetCount) chosen.push(...drawRandomTerms(chosen.map((x) => x.id), targetCount - chosen.length));
      picked = chosen.map((x) => ({ id: x.id, code: x.code, fullName: x.fullName, meaning: x.meaning }));
      db.prepare('DELETE FROM term_settings WHERE key = ?').run(key);
    } else {
      picked = shuffleList(pool).slice(0, Math.min(10, pool.length)).map((x) => ({ id: x.id, code: x.code, fullName: x.fullName, meaning: x.meaning }));
      db.prepare('DELETE FROM term_settings WHERE key = ?').run(reviewPickKey(day));
    }
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO term_exams (day, questions, draft, created_at, updated_at) VALUES (?, ?, '[]', ?, ?)
      ON CONFLICT(day) DO UPDATE SET questions=excluded.questions, draft='[]', result='', score=0, submitted_at='', updated_at=excluded.updated_at`)
      .run(day, JSON.stringify(picked), now, now);
    return termExamView(termExamRow(day));
  }

  function saveTermDraft(answers, day = dayKey()) {
    const row = termExamRow(day);
    if (!row) throw new Error('今日考试尚未开始');
    if (row.submitted_at) return termExamView(row);
    const qs = parseArr(row.questions);
    const now = new Date().toISOString();
    db.prepare('UPDATE term_exams SET draft = ?, updated_at = ? WHERE day = ?').run(JSON.stringify(cleanDraftAnswers(qs, answers)), now, day);
    return termExamView(termExamRow(day));
  }

  async function submitTermExam(answers, options = {}, day = dayKey()) {
    if (typeof options === 'string') { day = options; options = {}; }
    const row = termExamRow(day);
    if (!row) throw new Error('今日考试尚未开始');
    if (row.submitted_at) return termExamView(row);
    const qs = parseArr(row.questions);
    const cleanAnswers = cleanDraftAnswers(qs, answers);
    let result = null, gradingMode = 'local', gradingMessage = '';
    if (typeof options.grader === 'function') {
      try {
        const g = await options.grader(qs, cleanAnswers);
        if (!g || !Array.isArray(g.results) || g.results.length !== qs.length) throw new Error('AI 判卷结果不完整');
        result = g.results;
        gradingMode = g.gradingMode || 'ai';
        gradingMessage = String(g.message || '').slice(0, 200);
      } catch (e) {
        gradingMode = 'local-fallback';
        gradingMessage = 'AI 语义判卷暂时不可用（' + String(e?.message || e).slice(0, 80) + '），本次已自动改用本地要点规则兜底评分';
      }
    }
    if (!result) result = qs.map((q, i) => gradeTermAnswer(q, cleanAnswers[i]));
    result = result.map((r) => ({ ...r, gradingMode, gradingMessage }));
    // AI 判卷是异步的，写回前再查一次，避免重复提交覆盖已保存成绩。
    const latest = termExamRow(day);
    if (latest?.submitted_at) return termExamView(latest);
    const score = result.length ? Math.round(result.reduce((s, x) => s + x.itemScore, 0) / result.length * 10) / 10 : 0;
    const now = new Date().toISOString();
    db.prepare('UPDATE term_exams SET draft = ?, result = ?, score = ?, submitted_at = ?, updated_at = ? WHERE day = ?')
      .run(JSON.stringify(cleanAnswers), JSON.stringify(result), score, now, now, day);
    return termExamView(termExamRow(day));
  }

  function getTermExamState() {
    const now = new Date();
    const nowHm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const settings = termSettings();
    const stats = termStats();
    const today = termExamView(termExamRow(dayKey(now)));
    const timeReached = nowHm >= settings.time;
    const due = settings.reminderEnabled && !today?.submitted && timeReached && (!!today || stats.readyCount > 0);
    const recent = db.prepare("SELECT day, score, submitted_at, questions FROM term_exams WHERE submitted_at != '' ORDER BY day DESC LIMIT 10").all()
      .map((r) => ({ day: r.day, score: r.score, count: parseArr(r.questions).length, submittedAt: r.submitted_at }));
    return { ok: true, today: dayKey(now), serverTime: nowHm, timeReached, due, settings, ...stats, exam: today, recent };
  }

  // 月度出勤日历：统计起点取首个词库文件/首张试卷日期，避免把启用功能前的旧日期全算成缺考。
  function termExamHistoryMonth(month = '') {
    const todayStr = dayKey();
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? String(month) : todayStr.slice(0, 7);
    const [yy, mm] = m.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const firstWeekday = (new Date(yy, mm - 1, 1).getDay() + 6) % 7; // 周一为 0
    const isoLocalDay = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '' : dayKey(d); };
    const fRow = db.prepare('SELECT created_at FROM term_files ORDER BY created_at ASC LIMIT 1').get();
    const eRow = db.prepare('SELECT day FROM term_exams ORDER BY day ASC LIMIT 1').get();
    const startDay = [fRow ? isoLocalDay(fRow.created_at) : '', eRow?.day || ''].filter(Boolean).sort()[0] || todayStr;

    const rows = db.prepare('SELECT day, score, submitted_at, questions, result FROM term_exams WHERE day >= ? AND day <= ? ORDER BY day ASC')
      .all(`${m}-01`, `${m}-${String(daysInMonth).padStart(2, '0')}`);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const day = `${m}-${String(d).padStart(2, '0')}`;
      const row = byDay.get(day);
      const isToday = day === todayStr;
      const future = day > todayStr;
      let status = 'missed', statusLabel = '未考';
      if (future) { status = 'future'; statusLabel = '未到期'; }
      else if (row?.submitted_at) { status = 'done'; statusLabel = '已考'; }
      else if (row) { status = 'open'; statusLabel = '未交'; }
      else if (day < startDay) { status = 'inactive'; statusLabel = '未启用'; }

      const qs = row ? parseArr(row.questions) : [];
      const result = row?.submitted_at ? parseArr(row.result) : [];
      days.push({
        day, num: d, status, statusLabel, isToday, hasRecord: !!row,
        score: row?.submitted_at ? row.score : null,
        count: qs.length, correctCount: result.filter((x) => x.ok).length,
        submittedAt: row?.submitted_at || '',
        gradingMode: row?.submitted_at ? (result[0]?.gradingMode || 'local') : '',
      });
    }
    const should = days.filter((x) => ['done', 'open', 'missed'].includes(x.status));
    const done = days.filter((x) => x.status === 'done');
    const notDoneDays = should.length - done.length;
    const avgScore = done.length ? Math.round(done.reduce((s, x) => s + x.score, 0) / done.length * 10) / 10 : null;
    const records = days.filter((x) => x.hasRecord).sort((a, b) => b.day.localeCompare(a.day));
    return {
      ok: true, month: m, currentMonth: todayStr.slice(0, 7), startDay,
      daysInMonth, firstWeekday, days, records,
      summary: { shouldDays: should.length, doneDays: done.length, notDoneDays, rate: should.length ? Math.round(done.length / should.length * 100) : 0, avgScore },
    };
  }

  function termExamHistoryDetail(day = '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) throw new Error('日期格式不正确');
    const row = termExamRow(day);
    return { day, exam: row ? termExamView(row) : null };
  }

  function removeProject(slug) {
    stmtDelProjQA.run(slug);
    db.prepare('DELETE FROM review_items WHERE slug = ?').run(slug);
  }

  reconcileAll();

  const stripMd = (s) => String(s || '').replace(/[#>*`~]/g, '').replace(/\s+/g, ' ').trim();

  // 给首页项目卡片的节点线性轴：每个项目最近 24 轮主问答的精简信息
  function roundsMap(maxPerTopic = 24) {
    const out = {};
    const rows = db.prepare('SELECT slug, id, q, plain, at FROM qa_index WHERE lesson = 0 AND retell = 0 ORDER BY at ASC').all();
    for (const r of rows) {
      if (!out[r.slug]) out[r.slug] = [];
      out[r.slug].push({ id: r.id, q: String(r.q || '').slice(0, 600), at: r.at, preview: stripMd(r.plain).slice(0, 220) });
    }
    for (const k of Object.keys(out)) {
      const total = out[k].length;
      if (total > maxPerTopic) out[k] = out[k].slice(-maxPerTopic).map((x) => ({ ...x, total }));
      else out[k] = out[k].map((x) => ({ ...x, total }));
    }
    return out;
  }

  // 给 AI 总结课程思维导图准备真实问答材料
  function qaBriefs(slug, limit = 24) {
    const rows = db.prepare('SELECT q, plain, at FROM qa_index WHERE slug = ? AND lesson = 0 AND retell = 0 ORDER BY at ASC LIMIT ?').all(slug, limit);
    return rows.map((r) => ({ q: String(r.q || '').slice(0, 300), preview: stripMd(r.plain).slice(0, 180) }));
  }

  return {
    upsertQA, syncProject, reconcileAll, metaRow, getMetaMap, setTopicMeta,
    listCourses, saveCourse, assignCourse, search, addReview, reviewSummary, gradeReview, removeProject, roundsMap, qaBriefs,
    termBank, importTermFile, deleteTermFile, termFileRecord, deleteTermItem, updateTermItem, pendingTermItems, pendingTermFileIds, applyTermFill,
    termSettings, setTermSettings, startTermExam, saveTermDraft, submitTermExam, getTermExamState, termExamHistoryMonth, termExamHistoryDetail,
    termExamReview, shuffleTermReview, updateTermReviewItem,
    close: () => { try { db.close(); } catch { /* ignore */ } },
  };
}
