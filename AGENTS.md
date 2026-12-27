# AGENTS.md — 后续 AI 制作更新必读

反重力、Codex、Claude 等所有 AI 工具，动手前先读完这一页。

本仓库是《三国杀十周年定制版》的界面部分（大厅、牌桌、按钮、武将图鉴、特效），fork 自 zziyoo/decadeUI。游戏本体在 [hyd070218/noname](https://github.com/hyd070218/noname)，那边 `apps/core/extension/十周年UI/` 是本仓库的副本。

## 改完必须做的事

**只改这里，用户玩到的游戏不会变。** 顺序是：

1. 在本仓库改好，合并到 `main`。
2. 到 noname 仓库根目录（两个仓库放在同一个父目录下）运行：

   ```bash
   node scripts/custom/sync-decadeui.mjs ../decadeUI --dry-run   # 先看会改哪些文件
   node scripts/custom/sync-decadeui.mjs ../decadeUI
   ```

3. 在 noname 里 `pnpm build` 通过后提交，合并到它的 `main`。GitHub 会自动把网页版发布到 https://hyd070218.github.io/noname/ 。
4. 到 https://github.com/hyd070218/noname/actions 看「发布网页版」是不是绿勾，红叉要接着修好。

如果现在只打开了本仓库、碰不到 noname，要明确告诉用户“还没有同步到 noname，网页上看不到这次改动”。

## 约定

- 定制只写在 `src/plus/`、`src/styles/plus*.css`、`docs/plus-customization.md`。尽量不改原作者的文件，否则以后拉不了更新；唯一的挂载点是 `extension.js` 里 `import "./src/plus/index.js";` 这一行。
- 动手前先读 `docs/plus-customization.md`，再读 noname 仓库的 `CLAUDE.md`（完整约定、接入点清单、自检清单都在那里）。
- 样式按 1280×720 的画布写，`src/plus/fit.js` 会整屏放大缩小。改界面后按手机横屏（约 844×390，触屏）、iPad 横屏、电脑三种尺寸各看一遍。
- 游戏界面上不许出现“新杀”两个字；尽量不增加设置项。
- 本仓库没有自己的 prettier 配置：`../noname/node_modules/.bin/prettier --config ../noname/prettier.config.js --write <文件>`，只格式化自己改过的文件。
- 用户不懂技术：用平实的中文说明做了什么，需要用户操作时写清楚点哪里。
