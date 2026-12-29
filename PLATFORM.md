# 个人跨设备平台扩展（第一阶段）说明

本仓库基于 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning) 二次开发，包含多模型 API、跨平台适配与「个人跨设备学习平台」功能。用户向说明见 `README.md`，维护约定见 `AGENTS.md`，本文记录扩展模块、接口与数据格式。

## 新增模块
- `db.mjs`：基于 Node 24 内置 `node:sqlite` 的平台数据层（文件 `<数据目录>/platform.db`，WAL 模式）。
  - 问答正文仍以 `<slug>/data/qa/*.json` 与 `<slug>/topic.json` 为权威存储；服务写入时实时同步索引，启动时全量对账（`reconcileAll`）。
  - `project_meta`：标签 `tags`、置顶 `pinned`、分类 `category`、系列归属 `course_id`。
  - `courses`：系列课程定义（`id`、`name`、`description`、`teacher`、`cover`）。归入系列写入 `topic.json` 的 **`series`** 字段（`{id,name,teacher,no}`），**不要写 `topic.course`**——后者留给上游视频笔记课，否则学习页会进入预置笔记模式。
  - `qa_index`：问答全文索引（中文任意长度子串搜索 + 多关键词空格 AND + 摘要片段）。
  - `review_items` / `review_logs`：间隔重复复习计划（again 30 分钟后、hard ×1.3、good 2/4/2.5 倍递增）与打卡日志。复述完成的问答会自动以「明天到期」进入复习池（`INSERT OR IGNORE`，不覆盖已有计划）。
- `models.mjs`：多模型配置与 HTTP 流式调用（文件 `<数据目录>/models.json`）。
  - 支持三种 protocol：`cli`（本机 `claude.exe` + Kimi OAuth，支持联网/文件工具）、`openai`（OpenAI 兼容 `/chat/completions` SSE/JSON）、`anthropic`（Anthropic 兼容 `/v1/messages` SSE/JSON）。
  - `activeMain` 管主回答精绘，`activeFast` 管开题（`prepareTopic`）和快速追问（`body.fast` 或备注追问且 `autoFastNotes`）。`maxConcurrent` 控制全局并发队列（`serve.mjs` 的 `TASK_QUEUE`）。
  - 安全：`publicConfig()` 只返回掩码 Key；`updateConfig()` 识别掩码或空值以保留旧 Key；`/api/models/test` 支持测试未保存的 Key（掩码则回填服务端旧 Key）。
- `cover.mjs`：按 id 哈希生成 8 套高级配色 × 6 种几何母题的 16:9 SVG 课程插画封面，路由 `GET /api/cover/<id>.svg`。用户也可上传封面（`/api/course-cover` 存到 `<数据目录>/_covers/`，由 `/covers/<file>` 提供，需登录）。
- `exporter.mjs`：Markdown 直接序列化（含文字、图标题/步骤、内嵌 SVG）；PDF 和 1.5 倍高清长图 PNG 通过本机 Chrome/Edge CDP（无头、临时 profile 放在数据目录 `tmp`）渲染 `/<slug>/?export=1` 生成。页面在 export 模式下自动把 `steps` 翻到最后一页并设置 `window.__VL_EXPORT_READY`。
- `static/models-modal.js|.css`：共享「模型 API 设置」弹窗（`window.VLModelsModal.open()`），服务商预设、主/快速路由、并发数、连接测试。
- `static/topic-tools.js|.css`：学习页「工具」菜单（导出三种格式、当前页加入复习、模型设置）、输入框上方快速模式开关与模型胶囊、复述页掌握度评分条（联动 `sessionStorage.vl:reviewQueue` 自动刷下一题）、PWA 注册。
- `home.html`：全新暖纸色极简平台首页（保留 `#new`、`#q`、`#go`、`#list` 兼容 `e2e.mjs`），封面课程网格、复习日历（打卡热力图+7天预报+一键排队复习）、全文搜索高亮、标签/置顶筛选、项目整理弹窗、课程详情页（新建这一课、归入已有项目、封面编辑上传）。

## 新增接口（均受远程密码会话保护）
- `GET /api/home`：额外返回 `meta`、`courses`、`review`。
- `GET /api/search?q=&tag=` -> `{ slugs, matches:[{slug,qaId,q,snippet,at}] }`。
- `POST /api/topic-meta` `{slug,tags?,pinned?,category?,courseId?,courseNo?}`。
- `POST /api/courses`（新建/更新）、`POST /api/course-cover`（上传 dataURL，≤3MB）、`GET /api/cover/<id>.svg`。
- `POST /api/review-add` `{slug,qaIds?|all?}`、`POST /api/review-grade` `{key,grade}`（key = `<slug>:<qaId>`）。
- `GET /api/models`、`PUT /api/models`、`POST /api/models/test`。
- `GET /<slug>/api/export?format=md|pdf|png`。
- PWA：`/manifest.webmanifest`、`/sw.js`、`/icons/*`、`/static/*`。

## 复习跳转格式
`/<slug>/#review=<源问答id>`：打开后自动调用 `openRetell` 进入复述页，评分后自动跳队列下一题或完成回首页。

## 测试要求
改动后跑：
1. `node check.mjs <项目目录>`（建议在临时项目副本上运行；可用 `CHROME` 环境变量指定浏览器路径）。
2. 真实端到端：`node e2e.mjs http://127.0.0.1:4181 "问题" <截图目录> 220`（用开发副本和独立端口/数据目录，不动正式数据）。

## 型号选择更新
- `POST /api/models/list`：按 `profile.protocol` 拉取服务商真实模型列表（OpenAI 系请求 `GET <base>/models`，Anthropic 系请求 `GET <base>/v1/models`）。只传 `{id}` 时后端会合并已存接口的字段并用已存 Key。返回 `{ok, ms, models:[{id,label}]}`。
- 模型弹窗型号栏改为可手输 + 可拉取在线列表 + 可展开筛选的组合框（`.mm-combo`），完整显示型号字符串（含版本号与空格）。
- 学习页输入框上方有型号下拉框 `#vl-model-sel`（存 `localStorage` 的 `vl:<slug>:modelSel`，`template.html` `ask` 读取后把 `profileId` 传给 `api/ask`），后端 `pickProfile({profileId})` 优先按指定 profile 调用。

## 学习轨迹节点轴与课程思维导图
- `db.mjs` 新增 `roundsMap()`（首页卡片节点轴用的精简问答轨迹，含问题原文/回答要点/序号）与 `qaBriefs()`。
- `home.html` 项目卡片底部有 `.traj-axis` 节点线性轴；悬停/触摸点按弹出 `.traj-tip` 显示第几轮、时间、完整问题与回答要点，点击跳 `/<slug>/#q=<qaId>`。
- 顶栏「思维模型」进入 `#models-view` 专页（即使收藏为 0 也可正常打开）：展示每个系列课程的思维导图卡片（默认用 `buildLocalTree` 即时本地成图，点「AI 总结提炼」调用模型生成概念脑图，存到 `<数据目录>/_mindmaps/<courseId>.json`），下方保留「我收藏的模型图」。
- 接口：`POST /api/mindmap-generate {courseId}`（后台任务异步生成，经全局队列），`GET /api/mindmap-status?courseId=` 查状态；`GET /api/home` 附带 `mindmaps` 和 `t.rounds`。
- `static/mindmap.js` / `mindmap.css`（`window.VLMindMap`）：左根右枝布局、分支配色、节点折叠展开、全屏拖拽平移/滚轮缩放、下载独立 SVG。

## AI 术语每日考试（第一阶段已上线）
- 入口：首页右上角原「新建课程」位置改为「AI 术语考试」（`#btn-term-exam`），支持 `#term-exam` 直达；系列课程栏位内的「+ 新建课程」（`#btn-new-course-2`）保持不变。
- 文件：基础解析与评分 `term-import.mjs`，富格式解析 `term-rich.mjs`，Windows 本机 OCR 脚本 `scripts/win-ocr.ps1`（纯 ASCII，支持单图 `-ImagePath` 与批量清单 `-ImageListFile`），前端模块 `static/term-exam.js`、`static/term-exam.css`，接口在 `serve.mjs` 的 `handleTermApi()`，持久化在 `db.mjs`。首次部署或拉取更新后需运行 `npm install`（依赖已锁在 `package-lock.json`）。
- 免费开源解析栈（本地离线，不上传第三方云服务）：
  - `.xlsx`：原生 ZIP/XML 解析（sharedStrings、inlineStr、`workbook.xml` 与 rels 还原真实工作表名和顺序）。前 20 行模糊识别表头（兼容 `专有名词/表中标记`、`通俗解释` 等非标准表头），优先选名称含「术语/专有名词/glossary」且表头明确的 sheet；自动去交叉引用星号 `*`、从括号英文或解释开头提取英文展开。
  - 老表格 `.xls`、`.xlsb`、`.ods`：SheetJS 官方社区版 `xlsx@0.20.3`（Apache-2.0，官方 CDN tarball，npm audit 0 漏洞）。`.csv`、`.tsv`、`.txt`、`.md`、`.json` 沿用原生解析。
  - PDF：`pdfjs-dist`（Mozilla，Apache-2.0）按文本坐标聚合成行、按列间距拆单元格；文字很少的页面视为扫描页，用 `@napi-rs/canvas` 渲染成高清 PNG（最多前 20 个扫描页），多页在一个 PowerShell 进程里批量走 Windows 离线 OCR。
  - Word：`.docx` 用 `mammoth` 转 HTML 后按真实 `<table><tr><td>` 单元格提取并与段落分开解析；老版二进制 `.doc` 用 `word-extractor` 提取正文与制表符表格，非标准 `.doc`（HTML/RTF 内容）按内容兼容。
  - 其他：`jszip` 解析 `.pptx` 表格与幻灯片文字，支持 `.odt`、`.odp`、`.html`、`.rtf`。
- 图片与扫描 OCR 后处理：PNG/JPG/JPEG/WebP 和扫描版 PDF 都用本机 `Windows.Media.Ocr`（`zh-Hans-CN`，退回用户语言或 `en-US`）取字，再把 OCR 行交给模型纠错整理（修正 `0/O`、`l/I`、`Q4 K M`→`Q4_K_M`、`Lo RA`→`LoRA` 等噪声，清理中文字符间空格）。模型整理失败时本地保底提取代号，不丢上传内容。
- 只有代号与 AI 兜底：纯代号行/列同样入库，凡是 `fullName` 或 `meaning` 为空的词条自动进入后台补全队列（`runAgent` fast 通道，只填空字段，已有释义不覆盖，重启服务 2 秒后自动恢复队列）。常规表头或排版解析不出词条时，把真实表格预览/OCR 文本交给模型做整表智能识别兜底。
- 大小限制与请求体：服务 `MAX_BODY` 为 32MB；base64 解码后图片 ≤8MB，PDF/Word/PPT/老表格等富文档 ≤20MB，其余文档 ≤4MB。PDF 数字文字页最多读 120 页、扫描 OCR 最多前 20 页（超出的扫描页在说明里提示拆分后补传）。所有上传都走 JSON base64，兼容本机和远程 Cookie 会话。
- 存储：原始文件归档在 `<数据目录>/_term-uploads/`；`term_files`、`term_items`、`term_file_items`、`term_exams`、`term_settings` 五张表存词库、来源关联、当日试卷快照、跨设备草稿和成绩（详见 `schema.md`）。
- 每日规则与 AI 语义判卷：从当前词库已就绪词条随机抽最多 10 个（词库不足 10 个时抽现有数量）。一天一份试卷快照，未交卷可显式重抽；未交卷只向页面返回代号，草稿防抖保存到服务端。提交后 `aiGradeTermPaper()` 用 `runAgent({ fast: true })` 做**语义判卷**：同义改写、大白话、常见等价英文展开均判对（不要求关键词字面重合），释义语义得分 ≥60 且全称通过记为 `ok`；提示词明确防止考生答案内的提示注入，结果经 `normalizeAiTermGrades()` 按 `index` 对位校验。AI 调用失败时自动退回本地规则 `gradeTermAnswer` 兜底，成绩标注 `gradingMode: 'local-fallback'` 并在页面明示。同一日期并发提交由 `termSubmitInFlight` 合并只判一次，前端判卷期间锁定表单并暂停重绘。默认考试时间 `20:00`，可在界面修改并开关提醒。
- 历史考试记录（第三个栏位）：`static/term-exam.js` 第三个 tab `history`（`#te-history-pane`）展示月历考勤，区分 `done`（已交卷，显示分数）、`open`（有试卷未交）、`missed`（未考）、`inactive`（词库启用前）、`future`（未到期），今天高亮；顶部显示已考/应考天数、未考或未交天数、出勤率与已考平均分，可切换上/下月。点击有记录的日期查看当天试卷详情与 AI 点评（未交卷历史详情仍只给 `code` 和草稿，不泄露参考答案）。
- 复习试卷栏位（`review` tab，`#te-review-pane`）：位于「每日考试」与「词库上传与管理」之间，支持答案列表与闪卡自测（遮答案翻面）、未开考前换一套、以及词库关键词搜索复习。未开考时复习试卷词条 ID 持久化在 `term_settings` 的 `review_pick:<day>`（跨刷新、跨设备一致），点「开始今日考试」优先按这组 ID 开考同一套题；已开考或已交卷时展示当日试卷快照答案。切换复习栏自动先保存未交卷草稿。复习卡片和词库搜索卡片支持「修改答案」：改错后保存并并入服务端词库（不在词库的自动关联到 `format='manual'` 的「复习修正补充词库」记录，参与后续抽考且无原文件下载链接）；今日未交卷试卷的 `term_exams.questions` 快照同步更新，交卷后 AI 判卷按新参考答案评；已交卷不改历史分数和快照，只在复习栏显示最新修正答案。
- 接口：`GET /api/term-bank`、`POST /api/term-files/upload|delete`、`GET /api/term-file-download?id=...`、`POST /api/term-items/update|delete`、`POST /api/term-fill`、`GET /api/term-exam`、`GET /api/term-exam/history?month=YYYY-MM`（或 `?day=YYYY-MM-DD`）、`GET /api/term-exam/review?all=1&q=...`、`POST /api/term-exam/review-shuffle`、`POST /api/term-exam/review-item-update`、`POST /api/term-exam/start|redraw|draft|submit|settings`。
- 公司/远程访问：所有数据写在家用电脑服务端数据库，不走 localStorage。远程域名访问必须持有密码登录得到的 `vl_session` Cookie；非 GET 请求仍需 `Origin.host === req.headers.host`，上传使用 JSON（base64）以通过本机和远程一致校验。浏览器保持打开时按时间弹页面提醒并支持可选桌面 Notification；浏览器完全关闭时下次打开网站补提醒。

