# AGENTS.md（维护说明）

本仓库是 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning) 的二次开发版本（MIT 协议），扩展为多模型、跨平台、个人跨设备学习平台。

## 架构与约定
- `serve.mjs`：原生 Node HTTP 服务，负责页面渲染、接口、远程密码登录、并发队列、模型分发。核心学习流程无第三方 npm 依赖；词库富格式解析通过 `term-rich.mjs` 按需动态加载 `pdfjs-dist`、`@napi-rs/canvas`、`mammoth`、`word-extractor`、`jszip`、`xlsx`（依赖锁在 `package-lock.json`，拉代码后先 `npm ci`）。依赖缺失不影响服务启动，只在上传对应格式时提示安装。
- AI 术语每日考试：`term-import.mjs`（xlsx/文本解析、代号补全规则、本地兜底评分与 AI 判卷结果校验）、`term-rich.mjs`（PDF/扫描页 OCR/Word/PPT/老表格）、`scripts/win-ocr.ps1`（Windows 本机离线 OCR，纯 ASCII，单图或批量清单）、`static/term-exam.js|.css`（每日考试、词库上传、历史考试月历三栏）。交卷走 AI 语义判卷并在失败时本地兜底；历史出勤由 `term_exams` 派生。详细约定见 `PLATFORM.md`、`schema.md` 与 `docs/design.md`。
- 问答正文仍以 `<数据目录>/<slug>/data/qa/*.json` 和 `<slug>/topic.json` 为权威存储；`db.mjs` 用 Node 内置 `node:sqlite` 建实时同步索引（`platform.db`），用于全文搜索、标签置顶、课程归类与复习计划。
- 系列课程归类写 `topic.series`，不要写 `topic.course`（后者是上游带预置 `lesson` 笔记的视频课模式）。
- 模型调用集中在 `models.mjs`：`cli` 走本机 `claude.exe`（支持工具），`openai`/`anthropic` 走纯 HTTP 流式接口。`pickProfile` 优先响应 `profileId`（对话框点名），再按 `activeMain` / `activeFast` 分流。API Key 只写服务端 `models.json`，接口返回掩码。
- 思维导图由 `static/mindmap.js` 用本地 JSON 树布局渲染；AI 只输出结构化 JSON 树，由服务端清洗保存到 `<数据目录>/_mindmaps/`。
- 主题由 `static/themes.js` 集中管理，运行时内联 CSS 变量应用；默认主题（`default`）不内联任何覆盖变量。

## 改代码后必测
1. 用独立数据目录与临时端口起测试服务：`VIBE_LEARNING_HOME=/tmp/vl-test VIBE_LEARNING_PORT=4188 node serve.mjs run`（Windows PowerShell 用 `$env:` 设置环境变量）。
2. 跑 `node check.mjs <项目目录>`（需本机有 Chrome/Edge，可用 `CHROME` 指定路径），四种尺寸必须全过。
3. 跑 `node e2e.mjs http://127.0.0.1:4188 "问题" ./tmp-shots 220` 做真实端到端测试（消耗一次模型额度），测完删临时目录。
4. 提交前确认没有把 `data/`、`models.json`、`local-config.json`、任何 Token/密码或本机绝对路径写进仓库。首次安装依赖请运行 `npm ci`（Windows 一键脚本会自动执行），`node_modules/` 不提交。
