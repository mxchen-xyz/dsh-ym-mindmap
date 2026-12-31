# dsh-ym-mindmap

> DSH（DeepSeek Harness）Web 插件：**工作区级思维导图** —— 一个工作区一张图，节点可挂**文档**（本地 md / 在线 URL，缩略图）、**会话**（状态点，点击打开）、**子思维导图**（缩略图 + 模型总结，点击前往）。
>
> **版本 1.1.0（2026-12-31）**：右键菜单 v2（分组横排 + **AI 处理此分支** + **子导图重新拼接**）、**Draw.io 节点**、节点卡元信息可改、若干修复。详见 [docs/RELEASE-1.1.0.md](docs/RELEASE-1.1.0.md)。

## 界面预览

> 以下均为**真机运行截图**（DSH 0.3.0-rc.4 · desktop profile），非 mock。

### 主画布 · XMind 逻辑图风（全部向右）

![主画布：中心节点「思维导图示例」，一级分支彩色编号，二三级为纯文字节点，文档/会话/子导图以卡片形态呈现](docs/界面预览/a2a08396-4c39-48a7-85c8-b54a6c2c821c.png)

- 中心节点蓝底白字；一级分支**彩色文字 + 序号**（`1. 节点类型` / `2. 节点操作` / `3. 核心任务` …）；二三级为**纯文字无边框**。
- 细肘形连线，根→L1 用分支色，其余浅灰；画布可拖拽平移、滚轮缩放、右下 `+ / −` 缩放按钮。
- 底部提示条常驻：`Enter 同级 · Tab 子节点 · Ctrl+Enter 父节点 · F2 改名 · Delete 删除 · 拖拽换父级 · Ctrl+Z 撤销 · 右键节点 → 菜单`。
- 三种**卡片节点**：文档卡（`图片 / Excel / PDF / Word` 徽标 + 正文前几行）、会话卡（状态色条 + 状态胶囊）、子导图卡（AI 总结摘要 + `子导图` 徽标）。

### 子思维导图 · 面包屑导航

![子导图「子导图示例·检索流程」，面包屑 `思维导图示例 › 子导图示例·检索流程`，底部提示「布局检测：1 处节点间距偏小」](docs/界面预览/3cd41074-d68f-4c19-90e2-7435f97d8a13.png)

- 点击子导图节点即**前往**该子图，**面包屑跟着变**，可点任意一级回退。
- **布局检测**在重排后自动跑：相邻节点间距过小会 toast「布局检测：N 处节点间距偏小」。
- 子图内同样支持挂文档（右下 `示例入门指南.md` 卡片）。

### 文档弹窗 · 预览 / 编辑 双模式

![文档弹窗「示例-入门指南.md」，右上角「预览 | 编辑」分段控件，正文渲染为 markdown，底部显示路径与字数](docs/界面预览/17aab06e-e0aa-44fc-a032-39bc487093be.png)

- 头部标题 + 相对路径；**预览**（md 渲染：标题 / 列表 / 粗体 / 行内代码 / 代码块 / 引用 / 链接）↔ **编辑**（textarea 源码）一键切换。
- 编辑保存 → 写回 `docraw/save` → **缩略图与画布同步刷新**。

### 会话弹窗 · 点节点直接看对话

![会话弹窗「示例对话问候」，显示用户消息气泡、助手回复、用时统计与底部输入框](docs/界面预览/9468f2a3-5c33-4898-81ec-5b1dbbf7e1aa.png)

- 点会话节点 → 弹窗展示该会话消息；**不用离开导图**就能看进度。
- 会话卡实时显示状态：在跑 / 等你验收 / 空闲 / 出错 + 正在做什么 + 工作目录（**不显示 sessionId**）。

### 同一张图的另一种视口

![同一工作区导图在更宽视口下的排布，右侧为「9. 操作与文档」分支的完整节点列表](docs/界面预览/b152a013-2d1d-4a73-87a0-fa985cfc1e92.png)

## 功能一览

| 能力 | 说明 |
|---|---|
| 工作区级唯一导图 | 一个工作区一张图：`<workspace.path>/.dsh/mindmap.md`；新建会话初始为空态 →「新建」后只有中心节点「新主题」 |
| Markdown 唯一真相 | 导图内容即 `.md` 文件，`%%…%%` 记号往返（`%%doc:file:…%%` / `%%doc:url:…%%` / `%%session:<id>%%` / `%%map:<mapId>%%` / `%%map-summary:"…"%%` / `%%color:#hex%%` / `%%fold%%` / `%%left%%` / `%%red%%` / `%%callout "…"%%`） |
| 节点类型 | **文本** · **文档**（本地 md / 在线 URL，缩略卡片，弹窗预览/编辑写回）· **会话**（状态胶囊 + 正在做什么）· **子导图**（缩略图 + 当前会话模型总结，点击前往）· **Draw.io**（`.drawio` 卡片，右侧栏编辑） |
| 画布交互 | 拖拽平移 / 滚轮缩放 / 拖拽换父级 / 折叠展开 / Ctrl+Z 撤销 / 布局切换（逻辑图 ↔ 左右两翼，按工作区记 localStorage） |
| 键盘编辑 | `Tab` 子节点 · `Enter` 同级 · `Ctrl+Enter` 父节点 · `F2` 改名 · `Delete` 删除 · `Ctrl+Z` 撤销 · 双击改名 |
| 右键菜单 v2 | 分组横排小按钮：**编辑**（改名 F2 / 子节点 Tab / 同级 Enter / 父节点 Ctrl+Enter / 折叠）→ **挂载**（挂文件 / 绑会话 / 新建子导图）→ **交给 AI**（AI 处理此分支…）→ **节点**（主题色）→ **删除**。主题色点开在菜单内下方展开 10 色色板 + 清除；已绑定时互斥项置灰并标「已绑定 / 互斥」；打开时按菜单高度 + 展开色板预算预判位置（底部放不下向上翻）。 |
| AI 处理此分支 | 普通文本节点（非根）右键 → **✦ AI 处理此分支…** → 弹窗只问「你想让 AI 做什么？」→ 自动组提示词（只含节点身份/要求/约束，**不塞分支内容**）→ 新建会话发出；AI 自己用 `mindmap_read` 读该节点及后代。**默认禁止 AI 自动新增节点/分支**（除非你在要求里明确说）。 |
| 子导图重新拼接 | 子图根节点或子导图节点右键 → **⤵ 重新拼接到原导图** → 选合并方式（子图根挂成子节点 / 替换挂载节点）→ 写回主图，该节点变回普通节点内容展开；子图文件保留不删。 |
| 节点卡元信息 | 文档节点的**标题 / 缩略图预览**可人工改（也可 AI 改，工具 `mindmap_doc_update_meta`）；在线/非 md 文档可「更换文档…」。 |
| 文件预览 | `fileKindOf` → `md / image / excel / pdf / word`；图片与 PDF 直接内嵌，Excel / Word 服务端解析后预览 |
| Draw.io 节点 | `.drawio` 文件以卡片挂在导图上，点击节点在**右侧栏**打开 draw.io 编辑器（有 `dsh-better-sidebar` 走其文件查看器，没有则降级 DSH 原生侧栏 tab）。编辑器完整 UI、默认中文；工具栏含新建/保存/另存为/重新加载/冲突条。编辑器运行时（draw.io v33.0.2）**首次使用时自动下载**（约 52MB，SHA256 校验，多源：Gitee 自托管 → GitHub → ghproxy），落盘 `~/.dsh/storages/dsh-ym-mindmap/`，之后完全离线、不访问 diagrams.net。编辑后防抖自动保存回工作区 `.drawio`；`baseVersion` 乐观锁防止覆盖外部修改。第三方声明见 `docs/drawio-第三方声明.md`。 |
| 挂文件面板 | 本地文件 = **可折叠目录树** + 搜索（命中自动展开祖先）；「＋ 新建 md 文件」「＋ 新建文件夹」；文件丢失提示条加「＋ 新建此文件」 |
| 布局检测 | 重排后算同父相邻子节点 bbox 间隙，过小则 toast「布局检测：N 处节点间距偏小」 |
| 导出 | 右上角「导出 HTML」→ 只读 HTML 工程 zip（`index.html` + `maps/` + `sessions/` + `data/` + `files/` + `assets/` + `manifest.json`），带进度，默认落到系统下载目录 |
| 从对话生成 | 空状态按钮 → 自动新建会话 + 写好提示词 → AI 用 `mindmap_*` 工具建图 |
| AI 工具 | **17 个** host 工具，`workspaceId` 可省略（按 cwd 反查）：`mindmap_read / save / doc_list / doc_bind / doc_update_meta / doc_unbind / session_list / session_bind / session_unbind / map_read / map_save / map_bind / map_create / map_unbind / doc_read / doc_save / node` |

## 状态一览

| 项 | 状态 |
|---|---|
| 版本 | **1.1.0**（2026-12-31 发布）→ [docs/RELEASE-1.1.0.md](docs/RELEASE-1.1.0.md) |
| 插件名 | **`dsh-ym-mindmap`**（2026-12-23 用户选定；前缀沿用 `dsh-ym-voice-assistant` 的命名习惯） |
| 设计稿 | ✅ **已定稿（v5 最终版）** |
| 实现 | ✅ 代码已写（`src/host` / `src/client` / `lib/client.js` / `tests`） |
| 安装 | ✅ desktop profile · `include:dsh-ym-mindmap` · link → 仓库根 · `fiberPhase: active` |
| 验证 | ✅ `node build.mjs`；`node tests/run-all.cjs` **22 个测试文件全过**；host 工具 17 个 / 路由 22 条 |
| 文档 | [docs/README.md](./docs/README.md)（索引）· [docs/RELEASE-1.1.0.md](./docs/RELEASE-1.1.0.md)（本版）· [docs/dev-branch.md](./docs/dev-branch.md)（开发流程） |
| 目标 DSH | `0.3.0-rc.4`（本机运行版本） |

## 开发

- `node build.mjs` 生成 `lib/client.js`（自研画布，已不再内联 mind-elixir）
- `node tests/run-all.cjs` 跑全部测试（22 个文件）
- `node --check` 检查全部 JS
- **开发分支 / 预览**：见 [docs/dev-branch.md](./docs/dev-branch.md)（dev 分支用 `dsh-ym-mindmap-dev` 身份 + `link:` 装进 profile，与 npm 正式包共存）

## 目录

```
dsh-ym-mindmap/
├── README.md                              ← 本文件
├── package.json · cordis.patch.yml · index.js · client.js · build.mjs · icon.svg · LICENSE
├── src/
│   ├── host/
│   │   ├── index.js                       ← apply：webServer 路由 + tools 注册
│   │   ├── routes.js                      ← /dsh-ym-mindmap（22 条路由）
│   │   ├── markdown.js                    ← md ⇄ tree
│   │   ├── workspace.js · docs.js · docSummary.js · confine.js · state/config.js · version.js
│   │   ├── sessionActivity.js · sessionTranscript.js
│   │   ├── maps.js · officePreview.js
│   │   ├── exportHtml.js · exportViewer.js · zip.js   ← 导出只读 HTML 工程
│   │   ├── drawioRuntime.js · webappInstall.js          ← Draw.io 运行时（首次使用下载/校验）
│   │   └── tools.js                       ← 17 个 mindmap_* 工具
│   ├── client/
│   │   ├── index.js                       ← slots / locale / styles 装配
│   │   ├── slots/conversationView.js      ← conversation.view tab（id mindmap, order 5）
│   │   ├── components/MindMapView.jsx     ← 主组件（Canvas / ContextMenu / DocModal / AiBranchDialog / MergeChildMapDialog / …）
│   │   ├── components/Drawio*.jsx        ← Draw.io 节点卡片 / 右侧栏文件查看器 / 原生 tab
│   │   ├── lib/{mindmapModel,layout,treeOps,history,shortcuts,sessionState,mdRender,escapeHtml}.js
│   │   ├── lib/{branchPrompt,mapMerge,drawioModel,drawioAddress}.js
│   │   └── styles/{mindmap.css,preview-port.css}
│   └── shared/{constants,types,filekinds}.js
├── locale/{zh,en}.json
├── lib/client.js                          ← 构建产物（node build.mjs）
├── tests/                                 ← 22 个 *.test.cjs + run-all.cjs
├── docs/
│   ├── README.md（文档索引）· 00-上下文总览.md · SOP-dsh-ym-mindmap.md
│   ├── RELEASE-1.1.0.md（本版发布说明）· dev-branch.md（开发/发布流程）
│   ├── 设计-drawio-节点.md · drawio-第三方声明.md
│   ├── 现状-261224.md（历史快照）· 草图/（设计草图）
│   ├── 运维-安装与排障.md · 复盘-从对话生成-261224.md · 目录规范-dsh-ym-mindmap.md
│   ├── 调研笔记… · 工具链与脚手架调研… · UI-设计参考… · 设计修订-v2…（存档）
│   ├── 审查-功能缺口-2612232313.md · 测试用例-UI验收-2612232355.md · 审查-UI验收-2612232355.md（历史快照）
│   ├── 界面预览/                            ← 真机运行截图（README 开头引用）
│   └── 示例文件/{示例-图片.png,示例-表格.xlsx,示例-报告.pdf,示例-文档.docx}
└── preview/
    ├── dsh-ym-mindmap-preview.html         ← 界面效果预览（HTML mock）
    └── shot-*.png                          ← 截图
```

## 一句话结论

以 [TheycallmeXH/dsh-mindmap](https://github.com/TheycallmeXH/dsh-mindmap) 的「**Markdown 为唯一真相**」为数据模型（`%%…%%` 记号、heading/list 树），**画布换 mind-elixir 内核**（XMind 逻辑图风），并新增：

- **文档节点**：`%%doc:file:…%%` / `%%doc:url:…%%` → 画布显示**文档缩略卡片**；本地 → 点击弹窗（**预览/编辑**）写回；在线 → 点击浏览器直接打开。
- **会话节点**：`%%session:<sessionId>%%` → 显示**会话状态**（🟢运行中 / 🟡等你确认 / ⚪空闲 / 🔴出错）+「正在做什么」摘要；点击 → 弹窗看该会话的消息（弹窗内「↪ 打开会话」/ 右键「↪ 打开会话」= `uiWorkspace.openSession(id)` 切到该会话）。
- **子思维导图节点**：`%%map:<mapId>%%` → 缩略图 + **当前会话模型总结** → 点击前往；**面包屑**跟着变 `日常 › rag › 检索详图`（可点回退）。
- **工作区级唯一**：一个工作区一张图，文件在 `<workspace.path>/.dsh/mindmap.md`。新建会话初始是**空状态** → 点「新建」→ 只有中心节点「新主题」。
- **唯一菜单**：右键节点 → 上下文菜单（含 挂文件… / 绑会话… / 新建子导图）。
- **访问入口**：对话 tab 的右边（第一个）→ 注册 `conversation.view`，id `mindmap`，order 5。

### 12-24 新增（摘要）

- **会话状态实时**：`useSessionStatus` 根 hook（`running` / `pendingInteraction` / `completionFailed` / `completionUnread`）；会话卡重设计（状态胶囊 /「在问你」引用块 / 正在做什么 / cwd，**不显示 sessionId**）。
- **文件预览**：`fileKindOf` → md / image / excel / pdf / word；`GET /raw`、`GET /file-preview`（python 解析 Excel/Word）；节点卡徽标；「挂文档」→「挂文件」；示例在 `docs/示例文件/`。
- **导出只读 HTML 工程（zip）**：右上角「导出 HTML」→ `GET|POST /export-zip` → `index.html` + `maps/` + `sessions/` + `data/` + `files/` + `assets/` + `manifest.json`。
- **从对话生成**：空状态按钮 → `genPrompt(workspaceId)` → `uiWorkspace.connectWorkspace` → 新会话发送提示词 → AI 用 mindmap 工具建图。
- **工具 16 个**（`mindmap_read/save/doc_list/doc_bind/doc_unbind/session_list/session_bind/session_unbind/map_read/map_save/map_bind/map_create/map_unbind/doc_read/doc_save/node`）；`workspaceId` 可省略（按 cwd 反查）。
- **布局检测**：`computeLayout` 返回 `issues` → toast「布局检测：N 处节点间距偏小」。

## 阅读顺序

1. **[docs/RELEASE-1.1.0.md](./docs/RELEASE-1.1.0.md)** —— **本版（1.1.0）发布说明**：新功能 / 修复 / 升级注意
2. [docs/README.md](./docs/README.md) —— 文档索引（全部 docs 一览）
3. [00-上下文总览.md](./docs/00-上下文总览.md) —— 需求演变 + 结论速览
4. [SOP-dsh-ym-mindmap.md](./docs/SOP-dsh-ym-mindmap.md) —— **主 SOP（最终版 v5）**
5. **[docs/dev-branch.md](./docs/dev-branch.md)** —— **开发流程**：dev 分支 / 交流口令 / 发布步骤
6. [设计-drawio-节点.md](./docs/设计-drawio-节点.md) —— Draw.io 节点设计
7. [目录规范-dsh-ym-mindmap.md](./docs/目录规范-dsh-ym-mindmap.md) —— 目录规范
8. [调研笔记-两个上游插件对比.md](./docs/调研笔记-两个上游插件对比.md) —— 来源依据
9. [工具链与脚手架调研.md](./docs/工具链与脚手架调研.md) —— 脚手架/模板/热重载
10. [设计修订-v2-工作区级导图与会话节点.md](./docs/设计修订-v2-工作区级导图与会话节点.md) —— v2 修订原文（存档；已并入 SOP）
11. [UI-设计参考-其他思维导图产品.md](./docs/UI-设计参考-其他思维导图产品.md) —— XMind 风 UI 对照
12. **[运维-安装与排障.md](./docs/运维-安装与排障.md)** —— **说「安装」就照这个做**（构建 → 安装/重载 → 验证 → 坑）
13. [复盘-从对话生成-261224.md](./docs/复盘-从对话生成-261224.md) —— 从对话生成复盘与优化
14. [SpecKit-规格驱动-使用说明.md](./docs/SpecKit-规格驱动-使用说明.md) —— SpecKit 工作流包怎么用（要装 `@xiaoso/dsh-workflow-lite`）

**界面效果预览** → [preview/dsh-ym-mindmap-preview.html](./preview/dsh-ym-mindmap-preview.html)（HTML mock，双击浏览器打开）· 说明 [preview/README.md](./preview/README.md)

> `preview/` 是**设计阶段的静态 mock**（无 mind-elixir 内核、数据内嵌）；**真机运行截图**在 [`docs/界面预览/`](./docs/界面预览/)（见本文开头「界面预览」）。

## 仓库（git）

- `.gitignore`：忽略 `.dsh/`（工作区导图数据，运行时生成）、`node_modules/`、`dist/`、`*.log`
- `.workflow-lite/runs/` 的运行记录**随仓库提交**（`.workflow-lite/.gitignore` 原本是 `*`，已改为不忽略）
- 提交按功能拆（`git log --oneline`）：`chore` 骨架 → `feat(host)` → `feat(client)` → `feat(editing)` → `feat(session)` → `feat(map)` → `feat(file)` → `feat(export)` → `feat(tools)` → `docs` → `feat(workflow)` → `chore(build)`

## 上级目录

- `../_mindmap_research/` — 两个上游仓的本地克隆（调研用）
