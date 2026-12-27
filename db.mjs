// 平台数据层：SQLite 存标签/收藏、课程定义、全文检索索引、复习计划与复习记录。
// 问答正文仍以 <数据目录>/<slug>/ 下的 JSON 文件为权威存储（兼容学习页原有写入），本模块实时同步索引。
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
    close: () => { try { db.close(); } catch { /* ignore */ } },
  };
}
