---
name: vibe-learning
description: 打开 Vibe Learning 学习页：一个本地运行的学习小应用，问一句，AI 边讲边画图。用户说「/vibe-learning」「打开 Vibe Learning」「我想学 X」「用 Vibe Learning 学 X」「Vibe Learning 怎么用」时使用。
---

# Vibe Learning

`$VL` 指本 skill 所在的文件夹（即整个应用代码目录）。默认数据目录为 `$VL/data`（可用环境变量 `VIBE_LEARNING_HOME` 指定到空间更充足的磁盘），默认端口 `4178`（可用 `VIBE_LEARNING_PORT` 修改）。跟用户说话用中文、讲大白话。

## 打开学习页
在 bash 中运行：

```bash
node "$VL/serve.mjs"
```

服务未启动时会先在后台启动，然后打开系统默认浏览器访问 `http://127.0.0.1:4178/`。若服务代码有更新，再运行一次会自动重启旧进程。告诉用户首页已打开。

## 打开后给用户讲的用法
- 在首页输入想学的内容回车，AI 边讲边画 SVG 图；分步骤的图点「下一步」翻页。
- 选中某段文字可以挂侧边备注继续追问；点复述图标可以用自己的话讲一遍，让 AI 帮你改对。
- 顶栏「思维模型」查看每个系列课程的思维导图；「模型 API」配置其他云端模型；「设置」换皮肤风格。
- 顶栏「AI 术语考试」提供每日随机 10 题（写英文全称和释义，AI 语义判卷）、词库文件/图片上传（自动补全代号全称释义，图片与扫描 PDF 用 Windows 本机 OCR）和「历史考试记录」月历考勤。词库解析依赖在首次安装时通过 `npm ci` 安装；未安装依赖时学习页与普通问答不受影响。

## 我想学 X
先照「打开」确认 `curl -s --noproxy '*' http://127.0.0.1:4178/__vl` 有响应，再调用本机接口创建项目（Origin 头需要与服务地址一致）：

```bash
curl -s --noproxy '*' -X POST -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:4178' -d '{"q":"<用户原话>"}' http://127.0.0.1:4178/api/new
```

拿到 `slug` 后，用系统默认浏览器打开 `http://127.0.0.1:4178/<slug>/?ask=<URL 编码后的问题>`（macOS 用 `open`，Windows 用 `rundll32 url.dll,FileProtocolHandler "<URL>"`，Linux 用 `xdg-open`）。

## 出问题排查
- 首页打不开：前台运行 `node "$VL/serve.mjs" run` 看报错；关闭服务用 `node "$VL/serve.mjs" stop`；日志在数据目录 `server.log`。
- 页面上提示找不到 Claude Code：内置「本机 Kimi 登录」通道需要本机安装 Claude Code（`claude.exe` 或 `claude` 命令）并登录 Kimi Code；也可以在「模型 API」里直接配置任意 OpenAI/Anthropic 兼容的云端 API Key，不依赖本机 CLI。
- 登录过期：打开 Kimi Code 确认已登录，或在模型 API 设置里填一个 API Key。
