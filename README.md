<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/icons/icon-512.png" width="92" alt="Vibe Learning Logo" />
  <h1>Vibe Learning · 个人跨设备学习平台</h1>
  <p><strong>问一句，AI 边讲边给你画一张图。学得越久，它越懂你的课程脉络。</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2022.13-339933?logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/License-MIT-2B4BD8" alt="License MIT" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-334155" alt="Platform" />
    <img src="https://img.shields.io/badge/Themes-25%20Presets-7C3AED" alt="Themes" />
  </p>
</div>

| <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/compass.svg" width="18" height="18" alt=""> [快速上手](#-快速上手) | <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/cpu.svg" width="18" height="18" alt=""> [配置模型](#-怎么配置模型) | <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/globe.svg" width="18" height="18" alt=""> [跨设备访问](#-跨设备与公网访问) | <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/help.svg" width="18" height="18" alt=""> [常见问题](#-常见问题) |
| :-: | :-: | :-: | :-: |

这是一个**跑在你自己电脑上的学习小平台**。你在网页里写一句想学的东西，AI 会一边用文字讲清楚，一边自己画出配图；有先后顺序的知识，图还会分成几页，像翻卡片一样一步步画给你看。

它最初来自 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)（MIT 开源协议）。原项目很棒，但只支持 macOS 和 Claude Code，功能也比较克制。这个仓库在它的基础上做了**跨平台适配**和**平台化扩展**：支持 Windows 与 macOS，可以自由接入各种云端模型 API，新增了系列课程封面、课程思维导图、复习日历、全文搜索、内容导出、主题换肤和 **AI 术语每日考试**。学习记录始终保存在你自己的电脑上。

<details open>
<summary><img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/book.svg" width="18" height="18" alt=""> <b>阅读目录（点击展开 / 收起）</b></summary>

- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/sparkles.svg" width="15" height="15" alt=""> [界面与核心功能](#-界面与核心功能)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/compass.svg" width="15" height="15" alt=""> [快速上手](#-快速上手)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/key.svg" width="15" height="15" alt=""> [怎么配置模型](#-怎么配置模型)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/globe.svg" width="15" height="15" alt=""> [跨设备与公网访问](#-跨设备与公网访问)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/shield.svg" width="15" height="15" alt=""> [数据存放与隐私安全](#-数据存放与隐私安全)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/folder.svg" width="15" height="15" alt=""> [项目结构与开发测试](#-项目结构与开发测试)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/help.svg" width="15" height="15" alt=""> [常见问题](#-常见问题)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/heart.svg" width="15" height="15" alt=""> [开源与致谢](#-开源与致谢)
- <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/earth.svg" width="15" height="15" alt=""> [English Summary](#-english-summary)

</details>

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/sparkles.svg" width="22" height="22" alt=""> 界面与核心功能

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/home.svg" width="19" height="19" alt=""> 1. 首页：课程封面、标签搜索与学习轨迹

首页按「学习输入框 → 系列课程 → 学习项目 → 复习日历」的顺序排列，干净直观：

- **系列课程用封面卡片展示**：每门课自带一张精美的几何插画封面，也可以上传自己的图片。同一主题的内容收进一门课，按集数顺序学习。
- **全文搜索与标签筛选**：搜索框能搜所有项目的问题、讲解正文，甚至图里的文字（支持空格分词），命中的词会高亮，点摘要就能直达那条问答。
- **节点线性轴**：有提问的项目卡片底部有一条「学习轨迹」线，每个圆点代表一轮提问。鼠标指到节点，就能弹出这一轮的问题原文和回答要点；点一下直接跳到那一轮。

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/images/home.png" width="88%" alt="首页总览" />
  <br />
  <sub>图 1 · 首页全景：系列课程封面、标签筛选、学习轨迹节点轴与底部复习日历</sub>
</p>

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/images/timeline.png" width="82%" alt="节点轨迹悬停详情" />
  <br />
  <sub>图 2 · 鼠标指到轨迹节点，弹出这一轮的问题原文与回答要点</sub>
</p>

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/chat.svg" width="19" height="19" alt=""> 2. 边讲边画图的学习页

学习页是这个小产品最核心、也最特别的地方：

- **一问一答配一张图**：回答不是干巴巴的长文章，而是文字块和可视化（流程图、对比表、因果链、分层图、代码块、公式等）穿插在一起。
- **一步步翻的图**：讲有先后顺序的知识时，一张 SVG 图分多页亮出来，话也画在图里，点「下一步」跟着思路走。
- **哪里不懂点哪里**：用鼠标选中一段文字，就能在旁边挂一张备注卡片继续追问，备注还能展开成独立的一页。
- **复述检验**：光看懂了不算真懂。点回答右上角的复述图标，用自己的话讲一遍，AI 会把你讲的画出来，帮你对比改对。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/mindmap.svg" width="19" height="19" alt=""> 3. 课程思维导图：自动梳理每门课的知识脉络

顶栏点「**思维模型**」，会进入一个专门的思维导图页面，**每个系列课程对应一张思维导图**（即使你一张收藏图都没存过，这里也照样有内容）：

- **打开就有图**：不用等 AI，页面会根据这门课真实的章节和提问记录，立即画出「结构导图」。
- **AI 总结提炼**：点「AI 总结提炼」，模型会把课程内容归纳成「主干模块 → 核心概念 → 关键要点」的概念脑图，并永久保存。所有课程的图还能一键批量生成。
- **可交互、可下载**：支持点击节点展开/收起分支、拖动平移、滚轮缩放，也可以下载成高清矢量 SVG 文件。页面下方仍保留你在复述页手动收藏的模型图。

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/images/mindmap.png" width="88%" alt="课程思维导图" />
  <br />
  <sub>图 3 · AI 总结后的课程思维导图：彩色主干分支，支持折叠展开与平移缩放</sub>
</p>

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/cpu.svg" width="19" height="19" alt=""> 4. 多模型 API 自由配置，快慢分工

顶栏点「**模型 API**」，可以管理多个模型接口，内置了常见服务商的预设：

- **内置通道**：本机 Kimi Code 登录（免填 API Key，用本机登录额度，支持联网查资料）。
- **OpenAI 兼容接口**：OpenAI、Kimi 开放平台、DeepSeek、通义千问、智谱 GLM、OpenRouter 或任何自建网关。
- **Anthropic 兼容接口**：Kimi Code 编程接口、Anthropic Claude API 等。

**分工设计，兼顾质量与速度：**

| 分工角色 | 负责什么 | 建议搭配 |
| --- | --- | --- |
| **精绘主回答** | 主问题讲解、画复杂 SVG 配图 | 思考更深、画图更稳的模型 |
| **快速模型** | 后台开题写底稿、侧边备注追问 | 响应快的模型（Flash / 高速版） |
| **对话框内点名型号** | 输入框内部右侧的下拉框，可临时指定本次用哪个具体型号 | 直接在输入框上方切换，即时生效 |

此外还有这些贴心细节：

- **在线拉取列表**：选好服务商、填好 API Key，点「获取在线模型列表」，它会从服务商拉取你账号可用的真实型号供你挑选。
- **密钥安全**：API Key 只保存在服务器端的配置文件里，网页上只显示掩码（例如 `••••••••abcd`），不会写进前端代码。

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/images/model-api.png" width="88%" alt="模型 API 与在线型号选择" />
  <br />
  <sub>图 4 · 从服务商在线拉取真实型号列表，完整名称一键点选</sub>
</p>

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/calendar.svg" width="19" height="19" alt=""> 5. 复习日历、导出与多端同步

- **间隔重复复习**：复述过的问答会自动进入复习计划，也可以在学习页右上角 `⋯` 菜单手动加入。首页底部的复习日历有近 5 周打卡热力图和未来 7 天预报；点「开始今日复习」会按顺序刷题，打完分（没记住 / 有点模糊 / 记住了）自动跳下一题。
- **一键导出**：学习页 `⋯` 菜单支持导出 **Markdown**（含内嵌图和步骤文字）、**PDF**（矢量文字，方便打印）和 **高清长图 PNG**（自动把分步图展开完整）。
- **安装到设备（PWA）**：支持把网页安装成桌面应用（电脑 Chrome/Edge 点地址栏的安装图标，或手机浏览器「添加到主屏幕」）。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/palette.svg" width="19" height="19" alt=""> 6. 风格设置：一键换肤，全设备统一

首页右上角点「**设置** → **风格设置**」，一共 **25 款主题**任你挑：

- **Claude Code 全部 6 套系统风格**（色值取自官方调色板）：Light、Dark、Light-daltonized、Dark-daltonized、Light ANSI、Dark ANSI。
- **Hermes 全部 11 个官方主题预设**（含明暗配色共 17 款）：Nous、Nous Alt、GitHub、Catppuccin、Everforest、Solarized、Midnight、Ember、Mono、Cyberpunk、Slate。
- **默认与跟随系统**：Vibe 经典暖纸色，或跟随系统自动切换明暗。

点一下卡片立刻全站换肤（首页、学习页、弹窗都生效），并保存在服务端，换台设备打开也是你喜欢的样子。

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/images/themes.png" width="88%" alt="风格设置" />
  <br />
  <sub>图 5 · 风格设置：迷你配色预览卡片，点击即换肤并同步所有设备</sub>
</p>

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/book.svg" width="19" height="19" alt=""> 7. AI 术语每日考试：多格式词库、语义判卷与出勤月历

首页右上角原「新建课程」位置改为「**AI 术语考试**」（系列课程栏位里的「+ 新建课程」仍然保留）。里面分三个栏位：**每日考试**、**词库上传与管理**、**历史考试记录**。

- **多格式词库上传**：支持 Excel（`.xlsx/.xls/.xlsb`）、CSV/TSV/TXT/MD/JSON、PDF（含扫描版）、Word（`.docx/.doc`）、PPT（`.pptx`）、HTML/RTF 以及图片（`.png/.jpg/.webp`）。非标准表头或多工作表会自动识别术语表，排版特别乱的文档会交给 AI 智能识别兜底。同名文件重传自动替换旧版本，原始文件归档在服务端可随时下载。
- **只有代号也能用**：材料里只写英文缩写或模型代号时，系统自动调用模型补出标准英文全称和中文释义（只补空缺字段，已有释义不覆盖），后台队列补全完成后即可抽考。
- **本机离线 OCR**：图片和扫描版 PDF 先用 Windows 本机 `Windows.Media.Ocr` 语言包离线识别成文字，再由模型纠错、合并 OCR 拆散的字母、提取词条，文字不发给第三方识别服务。

  *注：OCR 依赖 Windows 系统语言包（推荐安装中文 `zh-Hans-CN` 与英文 `en-US`）；macOS / Linux 上数字版 PDF、Office 和文本词库可正常使用，纯图片与扫描页 OCR 仅支持 Windows。*
- **每天随机 10 题，AI 语义判卷**：按代号填写英文全称和中文释义，交卷后由 AI 按语义评分——同义改写、大白话也算对，并给出逐题点评。模型暂不可用时自动用本地规则兜底，页面上会明确标注。未交卷草稿实时保存在服务端，换设备可接着答。
- **先复习试卷答案再考试**：「复习试卷」栏位提前给出今天要考的 10 道题和标准答案（未开考前跨刷新、换设备都是同一套题），支持答案列表和遮答案的「闪卡自测」，也能按关键词复习整个词库；复习完点「开始今日考试」，考的正是刚复习过的那套题。复习栏与考试页来回切换时草稿自动保存在服务端。如果复习时发现参考答案本身写错了，点卡片上的「修改答案」就能直接改正并保存进词库：今天还没交卷的试卷会同步用新答案判卷（已交卷的历史成绩不变），词库里没有的新代号也会自动并入词库参与以后的抽考。
- **历史考试记录月历**：以日历展示每个月每天的出勤情况（绿色已考、黄色有卷未交、浅红未考、灰色启用前不计入），顶部统计已考天数、出勤率和平均分，点任意一天可回看当天答卷详情与点评。
- **远程同步与隐私**：词库、草稿、成绩和考试记录都存在服务端 `data/platform.db` 与 `data/_term-uploads/`。在公司或手机上通过公网地址输入访问密码登录后，可以直接上传词库和参加考试。

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/compass.svg" width="22" height="22" alt=""> 快速上手

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/box.svg" width="19" height="19" alt=""> 你需要准备什么

1. **Node.js 版本 ≥ 22.13**（推荐 Node 24 或更新版本）。本项目使用 Node 自带的 `node:sqlite` 模块做数据索引，旧版本 Node 没有这个内置模块。
2. **一种模型来源**（二选一即可）：
   - **用本机 Kimi Code 登录额度**：电脑上要装好 [Claude Code](https://docs.anthropic.com/en/docs/claude-code/overview) 并登录好 Kimi Code。这种模式下免填 API Key，还能联网查资料。
   - **用云端 API Key**：不用装 Claude Code，准备一个服务商（如 Kimi 开放平台、DeepSeek、OpenAI 等）的 API Key，安装后在网页「模型 API」里填上就行。

> [!TIP]
> **Windows 用户图省事**：直接用下面的「一键安装」脚本即可。它会自动检测并补齐 Node 和 Claude Code 运行环境，不需要管理员权限。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/sparkles.svg" width="19" height="19" alt=""> 方式一：Windows 一键安装（最省事）

1. 把本仓库下载或克隆到电脑上的一个文件夹（建议纯英文路径）。
2. 双击根目录的 `安装并启动.cmd`：
   - 如果电脑没有 Node.js 或 `claude.exe`，脚本会自动下载免安装版到当前目录的 `runtime` 文件夹里，**不需要管理员权限**。
   - 首次安装会自动通过 `npm ci` 安装 PDF/Word/Excel 等本地词库解析组件（需要联网下载一次）。
   - 首次运行会自动生成局域网/公网访问密码，保存在 `data/remote-access.json`。
   - 装好后桌面会有「Vibe Learning」快捷方式，浏览器自动打开 `http://127.0.0.1:4178/`。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/folder.svg" width="19" height="19" alt=""> 方式二：手动运行（所有系统通用）

```bash
git clone https://github.com/godless11/vibe-learning-platform.git
cd vibe-learning-platform

# 首次运行先安装本地文档解析依赖（严格按 package-lock.json 安装）
npm ci

# 启动（后台启动并自动打开浏览器）
npm start
# 或者直接：
node serve.mjs
```

打开浏览器访问 `http://127.0.0.1:4178/` 就能开始用了。常用命令：

```bash
node serve.mjs          # 启动服务并打开首页（代码有更新会自动重启旧服务）
node serve.mjs stop     # 关闭后台服务
node serve.mjs run      # 在前台运行（方便看日志排查问题）
npm run setup           # 重新做桌面快捷方式等初始化设置
```

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/key.svg" width="22" height="22" alt=""> 怎么配置模型

首次打开默认走「本机 Kimi Code 登录」通道。如果你想加自己的云端 API Key，点首页「**模型 API**」→「**+ 添加模型 API**」，按下面三步填：

1. **选服务商预设**：选好后会自动填好接口类型（OpenAI 兼容 / Anthropic 兼容）和 Base URL。公司或自己的中转网关就选「自定义 OpenAI 兼容接口」。
2. **填 API Key 和型号**：
   - 点「**获取在线模型列表**」，直接列出你这个 Key 能用的全部真实型号，从下拉列表点选即可（完整显示名称与版本号，也能手动输入）。
   - 点「**测试连接**」先验证一下通不通，不用先保存就能测。
3. **保存并分配用途**：
   - 在窗口上方指定「精绘主回答」用哪个、「快速模型」用哪个，并可调并发任务上限（默认 2 个任务同时跑，超出的自动排队）。

两种调用方式的区别：

| 对比项 | 本机 Kimi Code 登录（`cli` 通道） | OpenAI / Anthropic 兼容 HTTP 接口 |
| --- | --- | --- |
| 需要 API Key 吗 | 不需要，走本机登录凭证 | 需要填写 API Key |
| 联网查资料 / 读本地文件 | 支持（内置工具） | 纯对话生成，不直接读本机文件 |
| 适合什么场景 | 主讲解画图、需要查最新资料时 | 直连各家云端模型、快速追问、多模型切换 |

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/globe.svg" width="22" height="22" alt=""> 跨设备与公网访问

服务默认同时监听本机回环地址和局域网地址，非本机访问会要求输入访问密码。三种场景这样选：

| 使用场景 | 打开什么地址 | 需要密码吗 | 特点 |
| --- | --- | --- | --- |
| **就在这台电脑上** | `http://127.0.0.1:4178/` | 不需要 | 最快（毫秒级），断外网也能开页面 |
| **手机/平板连着同一个 Wi-Fi** | `http://<这台电脑的局域网IP>:4178/`（例如 `http://192.168.1.10:4178`） | 需要 | 纯内网直连，不走公网，很快 |
| **公司电脑、外地、手机流量（不同网络）** | 穿透工具给的公网 `https://` 地址 | 需要 | 不受地理位置限制，但家里电脑必须开机联网 |

> [!IMPORTANT]
> **跨设备使用的前提**：运行服务的这台电脑必须保持**开机、联网、不睡眠**（屏幕熄灭不影响）。Windows 可以在电源设置里把「接通电源时睡眠」设为「从不」。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/shield.svg" width="19" height="19" alt=""> 设置访问密码

首次启动时，服务会自动生成一个随机密码，写进 `<数据目录>/remote-access.json`，并打印在启动日志里。想换成好记的密码，直接编辑这个文件里的 `password` 保存即可（立即生效，不用重启服务）。如果你用一键脚本安装，数据目录就是程序目录下的 `data/` 文件夹。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/globe.svg" width="19" height="19" alt=""> 局域网打不开怎么办？

Windows 防火墙第一次可能拦住局域网访问。仓库根目录准备了一键放行脚本 `局域网直连-防火墙放行.cmd`，请在它上面右键，选择「**以管理员身份运行**」一次即可。

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/earth.svg" width="19" height="19" alt=""> 外网访问：内网穿透怎么配

仓库已经内置了两个穿透守护脚本（放在 `scripts/` 目录下）：

- **cpolar 中国节点（国内访问更快，推荐）**
  1. 在 [cpolar 官网](https://www.cpolar.com/) 注册并完成实名认证，在后台「验证」页拿到 `authtoken`。
  2. 双击根目录的 `开启国内公网穿透.cmd`，粘贴 Token 回车。脚本会自动检测并下载 `cpolar` 客户端到 `runtime/cpolar/`（不用手动下载），固定连接中国节点（`region=cn`），并关闭抓包缓存开销。
  3. 连接成功后，公网网址会自动写入桌面上的 `Vibe-Learning-国内公网地址.txt` 并打开给你看。
  - 免费版 cpolar 的随机域名可能定期变化，守护进程发现新域名会自动更新这个文件。
- **Cloudflare Tunnel（海外免费节点，备用）**
  - 准备好 `cloudflared` 可执行文件（放入 `runtime/cloudflared/` 或通过环境变量 `CLOUDFLARED_EXE` 指定路径），运行 `node scripts/remote-tunnel.mjs --bg`。
  - 同样会把公网地址写到桌面说明文件。国内不挂代理直连海外节点往往较慢，只建议作备用。

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/shield.svg" width="22" height="22" alt=""> 数据存放与隐私安全

所有学习数据都留在你自己机器上，默认存放在**程序目录下的 `data/` 文件夹**（已被 `.gitignore` 忽略，不会被 git 提交）。也可以通过环境变量 `VIBE_LEARNING_HOME` 或 `local-config.json` 里的 `dataDir` 指定到其他磁盘。

| 文件 / 目录 | 作用 |
| --- | --- |
| `<项目>/topic.json`、`<项目>/data/qa/*.json` | **问答正文的权威存储**。即使索引坏了，重开服务也会从这些文件自动重建索引 |
| `platform.db` | Node 内置 SQLite 索引库：存全文检索索引、标签、置顶、课程归属和复习记录 |
| `models.json` | 模型接口配置与 API Key（只在服务端读写，网页只拿掩码） |
| `settings.json` | 全局设置（如当前主题 ID、是否允许读全盘文件 `readAnywhere`） |
| `profile.json` | 你的学习者画像（「设置 → 学习偏好」里修改） |
| `remote-access.json` | 局域网/公网访问密码 |
| `_mindmaps/`、`_covers/` | AI 生成的课程思维导图、你上传的课程封面图 |
| `_term-uploads/` | 术语词库原始文件归档（支持后台补全失败时随时重新识别） |
| `_deleted/` | 删除的项目和备注不会立刻物理清除，会挪到这里备份，误删可以手动找回 |

> [!WARNING]
> **二次发布提醒**：如果你打算修改后发布到公开仓库，提交前请检查 `git status`，确认 `data/`、`local-config.json`、`models.json` 没有被加入版本控制（仓库的 `.gitignore` 已经默认排除了它们）。

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/folder.svg" width="22" height="22" alt=""> 项目结构与开发测试

服务主体是无框架、无构建步骤的纯 Node 原生 HTTP 服务；为支持在本地解析 PDF/Word/老表格等词库文件，引入了少量开源 npm 解析库（锁在 `package-lock.json`，`npm ci` 一次装好）：

| 文件 / 目录 | 负责什么 |
| --- | --- |
| `serve.mjs` | 本机 HTTP 服务主入口：路由、NDJSON 流式转发、远程密码登录、全局并发队列、AI 语义判卷接口 |
| `db.mjs` | SQLite 数据层：索引同步、全文搜索、标签置顶、课程归类、间隔重复复习算法、词库与试卷持久化 |
| `models.mjs` | 模型配置与调用路由：本机 CLI 通道、OpenAI/Anthropic HTTP 流式接口、拉取在线型号、测速 |
| `term-import.mjs` | `.xlsx` 原生解析、模糊表头/多工作表识别、纯文本/JSON 解析、本地兜底评分与 AI 判卷结果校验 |
| `term-rich.mjs` | PDF（文字坐标 + 扫描页渲染）、Word（`.docx/.doc`）、PPT、老表格与 HTML/RTF 解析（按需加载依赖） |
| `scripts/win-ocr.ps1` | 调 Windows 本机离线 OCR 识别图片和扫描 PDF 渲染页（支持单图与批量清单） |
| `static/term-exam.js` / `term-exam.css` | 考试页前端：每日考试、词库上传与管理、历史考试记录月历 |
| `PLATFORM.md` | 平台扩展模块、接口与约定详细说明 |
| `db.mjs` | SQLite 数据层：索引同步、全文搜索、标签置顶、课程归类、间隔重复复习算法 |
| `models.mjs` | 模型配置与调用路由：本机 CLI 通道、OpenAI/Anthropic HTTP 流式接口、拉取在线型号、测速 |
| `home.html` | 平台首页：课程封面卡片、节点线性轴、搜索标签、复习日历、思维模型专页 |
| `template.html` + `render.mjs` | 学习页模板与渲染（一问一答、分步 SVG 图、备注侧栏、地图、复述） |
| `exporter.mjs` | Markdown 导出，以及调用本机 Chrome/Edge 无头模式生成 PDF 与高清长图 |
| `cover.mjs` | 按课程 ID 生成几何插画封面 SVG |
| `static/` | 前端共享模块：模型设置弹窗、学习页工具栏、思维导图布局引擎、25 款主题库与设置窗口 |
| `check.mjs` | 项目自带的排版与交互检查脚本（会启动无头 Chrome 点一遍所有交互） |
| `e2e.mjs` | 端到端测试：模拟首页输入问题 → 等回答画完 → 截图 |

### <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/flask.svg" width="19" height="19" alt=""> 跑测试与检查

```bash
# 1. 排版与交互检查（需要用 Chrome，找不到时用环境变量 CHROME 指定路径）
node check.mjs data/<某个项目目录名>

# 2. 真实端到端测试（会真的调一次模型，消耗一次回答额度）
node e2e.mjs http://127.0.0.1:4178 "什么是递归？" ./tmp-shots 220
```

> **拉取更新提示**：如果某次更新改动了 `package-lock.json`，重新运行一次 `npm ci` 再启动即可。词库解析库按需加载，即使尚未安装解析依赖，普通问答学习功能也能正常打开。

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/help.svg" width="22" height="22" alt=""> 常见问题

<details>
<summary><b>Q1：一运行就报 No such built-in module: node:sqlite？</b></summary>

你的 Node 版本低于 22.13 了。升级到 Node 24 或最新 LTS 版本再运行即可。也可以直接用 Windows 一键脚本 `安装并启动.cmd`，它会自动下载免安装版新版 Node 启动。
</details>

<details>
<summary><b>Q2：页面提示「找不到 Claude Code」或「登录已过期」？</b></summary>

如果用的是默认「本机 Kimi Code 登录」通道，它需要电脑里装有 Claude Code 程序，并且 Kimi Code 处于登录状态。打开 Kimi Code 登录一下即可恢复。不想装 Claude Code 的话，直接在「模型 API」里配置一个云端 API Key 最省事。
</details>

<details>
<summary><b>Q3：为什么每次回答要等一两分钟？</b></summary>

画一张完整的多步骤 SVG 图比纯文字长得多，模型默认开启较高的思考力度（`high`）来保证图不容易画错格式。如果想快一点，可以在「模型 API」里把「快速模型」配成 Flash 类型号，或在输入框右侧下拉里直接选快速型号。
</details>

<details>
<summary><b>Q4：换了主题后页面还是原来的颜色？</b></summary>

按 `Ctrl + F5` 强制刷新一次浏览器。项目本身已经为静态脚本加上了自动版本号，一般普通刷新就会生效；极个别情况下旧标签页里残留了旧的脚本上下文，强刷一次即可。
</details>

<details>
<summary><b>Q5：在别的电脑上外网访问时突然打不开了？</b></summary>

按顺序检查三件事：

1. 家里这台电脑是不是关机或断网了；
2. 如果是穿透访问，看桌面地址文件里的域名是不是变了；
3. 本机服务有没有被关掉（重新运行 `node serve.mjs` 或双击桌面快捷方式启动）。
</details>

<details>
<summary><b>Q6：想换电脑接着学，怎么迁移学习记录？</b></summary>

把整个 `data/` 文件夹拷到新电脑的仓库目录里，再启动服务即可。问答、课程、思维导图、复习记录和访问密码都会一起带过去。
</details>

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/heart.svg" width="22" height="22" alt=""> 开源与致谢

- 本项目基于 **[Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)** 二次开发，遵循 **MIT 开源许可证**（原版权声明保留在 `LICENSE` 中）。原版提出的「AI 边讲边画图、分步翻页、复述检验」设计理念是整个产品的灵魂。
- 主题配色参考了 Claude Code 官方终端主题和 Hermes Agent 的开源主题预设。Claude Code、Hermes 及相关商标归各自所有者所有，本项目仅为学习与个人使用提供相近的视觉风格。

---

## <img src="https://cdn.jsdelivr.net/gh/godless11/vibe-learning-platform@0faa35c/docs/icons/earth.svg" width="22" height="22" alt=""> English Summary

**Vibe Learning** is a self-hosted, cross-device personal learning platform forked from [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning) (MIT).

Ask anything and the AI explains with illustrated SVG diagrams that unfold step by step. This fork extends the original macOS + Claude Code app to **Windows and macOS**, adds **multiple cloud model providers** (OpenAI-compatible / Anthropic-compatible HTTP APIs plus local Kimi Code login) with fast/deep model routing, **series courses with covers**, **interactive course mind maps** (AI-summarized or instant local trees, exportable as SVG), **spaced-repetition review calendar**, **full-text search & tags**, **Markdown / PDF / long-image export**, **PWA support**, and **25 switchable themes** (Claude Code's 6 system themes + Hermes presets).

Requirements: **Node.js ≥ 22.13** (for built-in `node:sqlite`). Start with `node serve.mjs` (or run `安装并启动.cmd` on Windows for automatic setup), then open `http://127.0.0.1:4178/`. All learning records, API keys and access passwords stay on your own machine.
