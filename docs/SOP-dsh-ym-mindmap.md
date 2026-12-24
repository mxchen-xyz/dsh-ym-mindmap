# dsh-ym-mindmap 插件设计与实施 SOP

> **最终版 v5**（2026-12-23）—— 已把 v1 主 SOP + v2 修订 + UI 迭代(v2~v5) **合成一份**，**以本文件为最终设计**。
> 交付物：一份可直接照着做的 **DSH 插件设计 SOP**；**已照此实现（2026-12-24）**。
> 状态：**已实现 · 已安装（desktop profile，link）· 已重载生效** —— 现状见 [现状-261224.md](./现状-261224.md)。
> （下文 §8「步骤化 SOP」与 §10「验收清单」是设计阶段原文，留作存档；12-24 之后新增的能力见 `现状-261224.md` §2.2。）
> 目标 DSH 版本：`0.3.0-rc.4`（本机运行版本）｜ 插件名：**`dsh-ym-mindmap`**
> 预览：`../preview/dsh-ym-mindmap-preview.html`

---

## 0. 一句话结论

**`dsh-ym-mindmap`** —— 一个 DSH Web 插件：**工作区级思维导图**。

- 数据真相：**Markdown 文件**，每个工作区**一张**：`<workspace.path>/.dsh/mindmap.md`。
- 画布：**mind-elixir 内核**（拖拽换父级、缩放、撤销、快捷键）。
- 节点可挂：
  - **文档**（`%%doc:file:…%%` 本地 md / `%%doc:url:…%%` 在线 URL）→ 画布显示 **文档缩略卡片**；本地 → 点击弹窗（**预览/编辑**）→ 写回；在线 → 点击浏览器直接打开。
  - **会话**（`%%session:<sessionId>%%`）→ 显示 **会话状态**（🟢运行中 / 🟡等你确认 / ⚪空闲 / 🔴出错）+「正在做什么」；点击 → 打开该会话。
  - **子思维导图**（`%%map:<mapId>%%`）→ 缩略图节点（缩略图 + 标题 + **当前会话模型总结** + `子导图`）→ 点击**前往**该导图；**面包屑**跟着变（`日常 › rag › 检索详图`，可点回退）。
- 菜单：**只留一个——右键节点 → 上下文菜单**（＋子节点 / ＋同级 / 改名 / 删除 / 折叠 / **📄挂文档… / 👤绑会话…** / 按 kind 的专项项）。
- 视觉（XMind 逻辑图风）：根=蓝色填充圆角块；L1=彩色文字+序号；子级=纯文字无框；细肘形线；全向右展开。
- 访问入口：**对话 tab 的右边（第一个）** → 注册 `conversation.view`，id `mindmap`，order 5，label「思维导图」。
- 路由前缀 `/dsh-ym-mindmap`；cordis 行 id `dsh-ym-mindmap`。

---

## 1. 需求（用户原话 → 可验收条目）

| # | 需求 | 验收口径 |
|---|---|---|
| R1 | 以 `TheycallmeXH/dsh-mindmap` 为主 | 用其 **Markdown 为唯一真相** 的树格式与 `%%…%%` 记号 |
| R2 | 要 `mindmap-live` 的画布手感 | `mind-elixir-core` 内核：拖拽换父级 / 滚轮缩放 / 平移 / 双击改名 / Tab·Enter 增删 / 撤销 |
| R3 | 节点可以放置 md 文档 | 节点有 `docRef`（`kind ∈ {local, url}`） |
| R4 | 节点是文档缩略图 | 渲染成缩略卡片：标题 + 正文前几行 + 类型角标（`MD·本地` / `↗在线`） |
| R5 | 本地 / 在线都可 | 两套交互路径 |
| R6 | 本地 → 点击弹窗修改 | 模态编辑器（textarea）→ 保存 → 写回原 `.md` |
| R7 | 在线 → 浏览器直接打开 | `window.open(url,'_blank','noopener')`，不经弹窗 |
| R8 | **一个工作区只有一张导图** | 文件固定 `<workspace.path>/.dsh/mindmap.md`；同工作区多个会话看到同一张 |
| R9 | 节点可关联会话，点击打开会话 | `sessionRef`；`uiWorkspace.openSession(sessionId)` |
| R10 | 节点上有会话状态（正在做什么） | 状态点 + 「正在做什么」一句摘要 |
| R11 | 访问入口放「对话的右边」 | `conversation.view` slot；id `mindmap`、order 5 |
| R12 | 插件名以 `dsh-ym` 开头 | `dsh-ym-mindmap`（已选） |
| R13 | 先设计不实现；目录规范也要设计 | 只出文档；不写 `.js`；不改 profile |
| R14 | 视觉按 XMind 逻辑图风 | 根蓝块 / L1 彩色文字+序号 / 子级纯文字 / 细肘形线 / 全向右 |
| R15 | 文档弹窗要 预览/编辑 切换 | 默认预览（md 渲染）；点「编辑」切 textarea |
| R16 | 只留右键上下文菜单 | 删掉选中浮动条；菜单含 挂文档… / 绑会话… |
| R17 | 面包屑支持子思维导图 | `日常 › rag › 检索详图` 可点；节点可挂思维导图（缩略图 + 当前会话模型总结）→ 点击前往，面包屑跟着变 |

---

## 2. 现状调研（事实依据）

### 2.1 上游 A — TheycallmeXH/dsh-mindmap（主干，MIT）

- **Host(`index.js`) + Client(`client.js`)**：`window.__ModuleLoader__.load({id, factory})` 形态；Host 用 `ctx.webServer.register({kind:'prefix'})` 路由 `/dsh-mindmap`。
- **Markdown 唯一真相**：`#` 标题 + 列表缩进 ↔ 树；`%%fold%%` `%%left%%` `%%red%%` `%%#hex%%` `%%callout "…"%%` 记号；节点段落 → note。
- 三种来源：`assistant/message` 的 ```mindmap fence / `deliverables/presented` 的 .md/.xmind / `write`·`edit` 工具写出的 .md（需 `declaresMindmap`）。
- 树节点 `{id,text,note,markers[],children[]}`；`parseMarkdown` / `renderMarkdown` / `confine(root,path)`。
- 入口：`sidebar.right.pane.tab`（`dsh-mindmap/map`）、`conversation.chat.turnTail`、`conversation.session.header.utilities`。
- package.json：`exports` `.`/`./client`/`./locale/*.json`/`./icon`；`dsh.bundle.patch` → `./cordis.patch.yml`；`dsh.client.{platform:'web',immediately:true,inject:[…]}`；`engines.node>=20`。
- 短板：自研布局引擎（无撤销、无动画、drag drop 手写）、无 session 级实时共编、右栏 tab 形态。

### 2.2 上游 B — SSShooter/dsh-mindmap-live（画布手感，MIT）

- **mind-elixir 内联**：`build.mjs` 把 `node_modules/mind-elixir/dist/MindElixir.js` 的 ESM 改 CJS **塞进 `lib/client.js`**（DSH client bundle 预编译的 lazy-CJS factory，运行期不能共享 npm import）。
- **实时同步**：`ctx.sessionProjections.register({key:'mindmap', …})` + `connection.rpc.handle('/mindmap')` + `session.append('mindmap/update',{tree})`；工具 `mindmap_get` / `mindmap_set`。
- **双视图**：`sidebar.footer.action` 按钮 → `shell.overlay` 里的 dock（`position:fixed;right:0`）+ full（全屏）；**同一时刻只渲染一个 canvas**。
- 防御：`repairTree` / `sanitizeTree`（children 必带、id 唯一、`theme.palette` 完整、arrows/summaries 引用要存在）。
- 细节坑：**别传 `overflowHidden`**（v6 会跳过 initMouseEvent）；`init()` async；听 `operation` + `expandNode`；包 `expandNodeAll`；`lastPushedRef` 防回环；`scaleFit()`。
- dock 布局桥：`body[data-dsh-mindmap-dock] [class*="_centerCol"] { padding-right: var(--dsh-mindmap-dock-w) }`；`DockResizer` 直改 CSS 变量。
- 自动唤起：projection absent→present 边沿（仅创建）。
- i18n：`ctx.locale.register(NS,{zh,en})` / `ctx.locale.bind(NS)`。

### 2.3 DSH 运行时（已核实 · 2026-12-23 · 本机）

- 版本 **0.3.0-rc.4**；`DSH_PROFILE=desktop`；`DSH_PROFILE_DIR=…\.dsh\profiles\desktop`；**未装任何 mindmap 插件**。
- **`conversation.view`**（list, session，**本次入口**）：purpose "Registered Conversation target Views, rendered one at a time."；**当前 occupants**：`chat(0) / trajectory(10) / workflow-lite(20) / context(20) / fleet(30) / stats(40)`；注册字段 `{id, order?, label?: string|()=>string}`；standardProps 含 `useSessionStatus / useSession / useProjection / useWorkspaces / useSessionAccess` 等；注意 "the active tab bar extends 1px into the View's top edge … sets `isolation: isolate` on its root"。
- 其他 slot：`conversation.session.header.utilities`、`conversation.chat.turnTail`、`sidebar.footer.action`、`shell.overlay`、`sidebar.right.pane.tab`（keyed, session）都在。
- **工作区**：`ctx.workspaceRegistry`（`list()/get(id)/resolveByPath(path)/create(path,title?)`）；`Workspace{id:WorkspaceId, path(canonical), title, createdAt, updatedAt, sessionIds[], getSessionHeaders(), status()}`；成员资格 = `SessionHeader.cwd == Workspace.path`。
- **client service**：`ctx.uiWorkspace.openSession(sessionId)` / `openWorkspace(workspaceId)`；`ctx.sessions`；`ctx.workspaces`。
- **状态**：`useSessionStatus`（slot standardProps）；`SessionSnapshot.running / openState / lastAgentError`；`session/list` 返回 `{sessionId,updatedAt,running,blank,projections}`。
- Host 能力：`ctx.sessionProjections.register(...)`、`ctx.tools.register(defineTool)`、`ctx.webServer.register({kind:'prefix'})`。
- Theme tokens：`--dsw-alias-bg-base` / `--dsw-alias-label-primary` / `--dsw-alias-state-success-primary` / `--dsw-alias-state-warn-primary` / `--dsw-alias-state-error-primary` / `--dsw-alias-state-idle-primary` 等。
- **mind-elixir v6 NodeData 字段**：`topic/id/style/children/tags/icons/hyperLink/expanded/direction/root/image{url,width,height}/branchColor/dangerouslySetInnerHTML`。

### 2.4 工具链（详见 `工具链与脚手架调研.md`）

- 无官方独立脚手架；官方给 `dsh-doc` 的 `templates/decoration/`、`templates/mcp/` + 「第一个插件」教程。
- 社区 `create-dsh-plugin` 系列（npm 最热、kun2-5code 的 `dsh-plugin-template` 6 形态+14 UI 面等）——**参考，不当骨架**。
- 官方「创造模式」；`@deepseek-ai/dsh-hmr` 热重载；`dsh web --patch` 本地调试；`plugin_manager install_bundle` 安装。

---

## 3. 选型决策（为什么这样组合）

| 维度 | 取 TheycallmeXH | 取 mindmap-live | 新设计 |
|---|---|---|---|
| 真相来源 | ✅ Markdown 文件 | ❌ 只有 session 树 | — |
| 画布内核 | ❌ 自研布局 | ✅ mind-elixir | — |
| 实时共编 | ❌ | ✅ 投影+RPC | v2：**不再用**（改读文件） |
| 视角 | 右栏 tab | dock + full | **`conversation.view` tab**（主）+ 可选 dock |
| 文档节点 | ❌ | ❌ | ✅ docRef |
| 会话节点 | ❌ | ❌ | ✅ sessionRef + 状态 |

**关键裁决（v2）**

1. **Markdown 是唯一真相**（不是 session log）。
2. **一个工作区只有一张导图** → 文件 `<workspace.path>/.dsh/mindmap.md`。**不再按会话**。
3. **入口 = `conversation.view` 的「思维导图」tab**（用户截图位置；order 5，紧随「对话」= 对话右边第一个）。
4. v1 的「会话扫描三种来源」**去掉**（一工作区一张，不能每次对话扫出十几张）。
5. v1 的 `sessionProjections`（`mindmapdocs`）**砍掉**——工作区一张图 → 直接读文件；多端同步可选（`workspaceFiles.changes` 文件 watcher）。
6. 一个节点至多挂 1 份文档 / 1 个会话（`docRef` 与 `sessionRef` 互斥）。

**v3→v5 追加裁决（最终稿）**

7. **视觉 = XMind 逻辑图风**（不按「每节点一个描边卡片」）：根=蓝色填充圆角块；L1=彩色文字+序号（`1. 项目背景`）；子级=纯文字无框；细肘形线；**全向右**展开。文档/会话/子导图节点仍是缩略卡片（需求）。
8. **文档弹窗有「预览 / 编辑」**：默认预览（md→html 渲染），点「编辑」切 textarea 源码。
9. **只留右键上下文菜单**（删掉选中后浮出的浮动条）；**挂文档… / 绑会话…** 从画布顶部按钮**挪进菜单**。
10. **子思维导图节点**（`mapRef` / `%%map:<mapId>%%`）：缩略图 + 标题 + **当前会话模型总结** + `子导图` → 点击**前往**；**面包屑**（`日常 › rag › 检索详图`）跟着变、可点回退。
11. docs 的 tab 不加 `NEW` 角标（就「思维导图」四个字）。

---

## 4. 数据模型

### 4.1 节点

```ts
type DocRef =
  | { kind: 'local'; path: string;             // 相对 workspace.path
      title?: string; preview?: string;        // 缓存：标题 / 正文前 N 行
      mtimeMs?: number; size?: number }
  | { kind: 'url'; url: string;
      title?: string; fetchedAt?: number };

type SessionRef = {
  sessionId: string;      // ★ 必在 workspace.sessionIds 里（成员校验）
  title?: string;         // 缓存：session list 的 projections.values.title
  // NOT: running —— 必须实时读
};

type MapRef = {              // ★ 子思维导图节点（v5）
  mapId: string;             // 指向另一张 mindmap（如 .dsh/mindmaps/retr.md 或 MAPS[mapId]）
  title?: string;            // 子导图标题
  summary?: string;          // ★ 由**当前会话的模型**总结的一句话摘要（缩略图上显示）
  nodes?: number;            // 可选：节点数（缩略图角标）
};

type MMNode = {
  id: string; text: string; note: string; markers: string[]; children: MMNode[];
  docRef?: DocRef | null;       // ★ 文档节点
  sessionRef?: SessionRef | null; // ★ 会话节点
  mapRef?: MapRef | null;         // ★ 子思维导图节点（v5）
};
```

- 单值：一个节点 1 份文档 / 1 个会话 / 1 张子导图；**docRef / sessionRef / mapRef 互斥**（UI 只画一种卡片）。
- 一个会话可以被多个节点引用（不强制唯一）。
- 多份文档 = 多个子节点（中心节点 `N` 的子节点各挂一份 doc）。
- **子思维导图**：节点挂一张「思维导图」→ 节点是**缩略图**（缩略图 + 标题 + AI 摘要 + `子导图` 徽标）→ **点击 → 前往那张导图**，
  顶部**面包屑**跟着变（`日常 › rag › 检索详图`），面包屑可点回上一级。
- 缩略图的 `summary` = **当前会话的模型**对该子导图的总结（一句话，≤ ~60 字）；模型总结后可缓存进 `%%map:…%%` 的注释/缓存。

### 4.2 Markdown 里的记号（沿用 markers 机制，不新解析器）

| 类型 | 记号 | 例 |
|---|---|---|
| 本地文档 | `%%doc:file:<path>%%` | `%%doc:file:docs/design.md%%` |
| 在线文档 | `%%doc:url:<url>%%` | `%%doc:url:https://example.com/a.md%%` |
| 会话 | `%%session:<sessionId>%%` | `%%session:session-6e7b8cbe-…%%` |
| 子思维导图 | `%%map:<mapId>%%` | `%%map:retr%%`（可带 `%%map-summary:"…"%%` 缓存模型总结） |

写回：附着到该行的 markers（TheycallmeXH 的 `splitMarkers / MARKER_TAIL`）。
文件头：`---\nmindmap: true\n---`（它 `declaresMindmap` 的判据）。

### 4.3 文件位置

```
<workspace.path>/.dsh/mindmap.md
```
- 工作区路径来自 `ctx.workspaceRegistry`（`Workspace.path` 是 fs.realpath 规范化的）。
- **不要**用会话 cwd 去猜工作区。
- 空工作区 → 文件 ENOENT → 显示「这个工作区还没有思维导图」（不是报错）。
- 不建「workspace→导图」映射表：文件在那就行，查导图 = 读文件。
- 工作区被删 → 导图文件仍在磁盘（官方 delete 不动目录）。

---

## 5. 交互设计

### 5.1 文档节点（本地 md → 弹窗编辑）

```
点击带 docRef(kind=local) 的节点
  → 模态层 <div role="dialog">
       标题行：📄 文件名（相对路径）  [预览｜编辑 分段控件] [保存] [取消] [×]
       正文：**默认「预览」**——渲染后的 markdown（h1/h2/h3、列表、粗体、行内代码、代码块、引用、链接）
              点「编辑」→ 切 <textarea> 源码（内容 = 原 md 全文 GET /dsh-ym-mindmap/docraw?path=…）
       底部：字数 / 修改时间
  → 保存：POST /dsh-ym-mindmap/docraw/save {workspaceId, path, content}
       → confine(workspace.path, path) → 写文件 → ok
  → 关闭 → 重读 → 更新缩略图（preview/title）
```

- **弹窗要有「预览 / 编辑」切换**（用户反馈）：默认预览（渲染后的 md），点「编辑」切 textarea 源码；
  改完可切回预览看效果。→ 组件：`DocEditorModal` 内加 `mode: 'preview'|'edit'` 分段控件 + 一个 md→html 渲染（小 ren​derer）。
- 弹窗内 `keydown.stopPropagation`（别跟 mind-elixir 抢键）；未保存离开 → confirm。
- 只读场景（.xmind / 越界）→ 弹窗只读。
- 本地文件丢失 → 「文件丢失，是否解除绑定」。

### 5.2 在线文档（→ 浏览器直接打开）

```
点击 docRef(kind=url) → window.open(url,'_blank','noopener')
```
- 安全：只 `http(s)`；`javascript:` / `file:` 拒（`new URL().protocol`）。

### 5.3 会话节点（→ 打开会话 + 状态）

**点击**：`ctx.uiWorkspace.openSession(sessionId)`（官方 service；别自己写 goTo）。
**状态点**（DSH token 上色）：

| 状态 | 判定 | 节点显示 |
|---|---|---|
| 🟢 运行中 | `running === true` | 绿点 + 运行中 |
| 🟡 等你确认 | `useSessionStatus` 的 pending 交互 > 0 | 黄点「等你确认」 |
| ⚪ 空闲 | running=false 且无待交互 | 灰点 |
| 🔴 出错 | `lastAgentError !== null` | 红点「出错」 |
| ◻︎ 已归档/已删 | 不在 `workspace.sessionIds` | 虚化 |

- 数据源：`useSessionStatus`、`SessionSnapshot.running/openState/lastAgentError`、`session/list`。
- 「正在做什么」：读**会话事件流尾部** — `tool/call.name`（如「运行 bash」）/ `assistant/message` 文本前 40 字 → `activityOf(sessionId)` helper。**不要**调模型总结。
- **不用全量 `refresh()` 更新状态**（会重排、抖、破 undo）→ 用**画布外悬浮层 overlay badge**按 `nodeEl.getBoundingClientRect()` 定位。✅
- 刷新：`useSessionStatus` / `SessionSnapshot` 是 ObservableSnapshot，自动转；摘要按事件到更新（500ms 防抖 / 只在 settled 事件）。

### 5.4 怎么给节点挂文档 / 挂会话 / 挂子导图（v5：都在右键菜单里）

**右键节点 → 上下文菜单**（唯一菜单：不要选中浮动条）：

- 通用：`＋子节点` `＋同级` `✎改名` `🗑删除` `−折叠/展开`
- `📄 挂文档…` → 选工作区 .md（`GET …/list`）/ 输 URL → 绑
- `👤 绑会话…` → 从 `workspace.sessionIds` 选一个 → 绑
- `🧭 前往该思维导图`（map 节点）→ `enterChildMap(mapId)`
- 按节点 kind 动态追加：doc 有「📄 打开（预览/编辑）」、sess 有「↪ 打开会话」

| 方式 | 交互 |
|---|---|
| **右键节点 → 菜单**（挂文档… / 绑会话…） | 选节点 → 选工作区 .md（`GET …/list`）/ 输 URL / 选会话 → 绑 |
| 拖 .md 进节点 | `docRef=local` |
| 对话里说 | 模型调 `mindmap_doc_bind` / `mindmap_session_bind` 工具 |
| Markdown 里已有记号 | 打开导图直接识别 |
| 解绑 | → 回普通节点 |

**画布顶部**不再放「＋挂文档」「＋绑会话」按钮（已收进右键菜单）；顶部只留 **面包屑** + 重读。

### 5.4b 子思维导图 + 面包屑（v5）

- **节点挂思维导图**：`mapRef = {mapId, title, summary}` → 渲染为**缩略图节点**（mini 缩略图 + 标题 + AI 摘要 + `子导图`）→ **点击前往**该导图
- **面包屑**：`日常 › rag › 检索详图` —— 分段可点；点上一级回退；层级随进入的 mapId 变
- `summary` 由**当前会话的模型**总结（不是静态写的）
- 文件组织（设计）：主图 `.dsh/mindmap.md`；子图可放 `.dsh/mindmaps/<id>.md`（或 `MAPS[id]`）

### 5.4c 新建会话初始态（空状态 → 新主题）

**新建会话、第一次进「思维导图」tab**：
- 该工作区还没有 `.dsh/mindmap.md` → **空状态**：🧭 + 「这个工作区还没有思维导图」+「＋ 新建思维导图」/「从对话生成」
- 点「＋ 新建思维导图」→ 新建 `.dsh/mindmap.md` → 画布上**只有一个中心节点「新主题」**（root；F2 改名 / Tab 加子节点）
- 不会「进去就自带一个『新主题』节点」—— 先空状态，点了才建
- 预览：控制条「新建会话初始态」按钮；`shot-empty.png` / `shot-newmap.png`

### 5.5 节点缩略卡片

```
文档（本地）            会话
┌────────────────┐   ┌────────────────────┐
│ 📄 design.md    │   │ ◉ 需求评审会议   🟢 │
│ 正文前几行…      │   │ 正在运行 bash · 第3步 │
│ MD · 本地       │   │ session-6e7b8cbe…  │
└────────────────┘   └────────────────────┘
```

- 渲染：mind-elixir 的 `dangerouslySetInnerHTML`（**不用 `image`** —— 要 URL+宽高、放不了文字）。
- ⚠️ 必须先 `escapeHtml`（md 正文可能含 HTML → XSS）。
- CSS 走 `injectStyle()`（`<style data-plugin="dsh-ym-mindmap">`）。
- **点击冲突**：mind-elixir 单击=选中、双击=改名 → 裁决：**点缩略卡片主体（`mmd-doc` 内）**才分流；单击卡片外的节点本体 = 只选中。
- 点击用**事件委托**（`root` 容器 `click` → `target.closest('[data-mmd-node]')` → 查 nodeRef → 分流）。别在 innerHTML 里挂 onclick。

---

## 6. Host 侧接口

路由前缀 `/dsh-ym-mindmap`（`ctx.webServer.register({kind:'prefix'})`）。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/dsh-ym-mindmap/health` | 存活探针 `{ok,version}` |
| GET | `/dsh-ym-mindmap/workspaces` | 列所有工作区（id/title/path） |
| GET | `/dsh-ym-mindmap/workspace?workspaceId=` | 该工作区导图（读 `<workspace>/.dsh/mindmap.md`）+ 成员会话 |
| POST | `/dsh-ym-mindmap/save` | 写回 `<workspace>/.dsh/mindmap.md`（唯一目标） |
| GET | `/dsh-ym-mindmap/sessions?workspaceId=` | 成员会话 `{sessionId,title,running,blank,updatedAt}` |
| GET | `/dsh-ym-mindmap/session-activity?sessionId=` | 「正在做什么」一句摘要（读事件尾） |
| GET | `/dsh-ym-mindmap/docraw?path=` | 读本地 md 原文（弹窗要全文） |
| POST | `/dsh-ym-mindmap/docraw/save` | 写本地 md 全文（弹窗保存） |
| GET | `/dsh-ym-mindmap/list?dir=` | 列工作区 .md（可选 .xmind） |
| GET | `/dsh-ym-mindmap/thumb?path=` | 本地 md 缩略 `{title,preview}` |
| GET | `/dsh-ym-mindmap/open?path=` | 校验路径（POST `/open` 系统默认程序打开 —— 可选） |
| POST | `/dsh-ym-mindmap/bind-session` | 给节点绑 session（写 `%%session:…%%`） |

**模型侧工具（`ctx.tools.register(defineTool(...))`）**

- `mindmap_doc_list` / `mindmap_doc_bind` / `mindmap_doc_unbind`
- `mindmap_session_list`（列成员会话 + archived 标记，给「只绑未归档会话」用）/ `mindmap_session_bind` / `mindmap_session_unbind`
- `mindmap_read` / `mindmap_save`（读/写导图 —— 可选，视需要）
- **workspaceId 可省略**（261224 修订）：不传时按调用会话的 `exec.agent.session.header.cwd` 对 `workspaceRegistry.list()` 的 path 自动解析；显式传时原样生效。
- **空态合法**（261224 修订）：`mindmap_read` / `mindmap_map_read` 的 `tree` schema 为 `oneOf: [{type:'object'},{type:'null'}]`，没有导图时 `exists:false, tree:null` 不再报 tool 输出违约。
- **`mindmap_doc_list` 只列 .md**（261224 修订）：render 逐行输出 path（最多 200 行），根目录文档在前。
- **原则**（dsh-doc `user-actions.md`）：同一操作只实现一份（Host 一个方法；UI 走 RPC，agent 走 defineTool）。

`confine(workspace.path, path)`；大小上限 2MB；只允许 `.md/.markdown`。

---

## 7. Client 侧

### 7.1 入口（★ 用户截图定的）

```js
ctx.slots.inject('conversation.view', () =>
  ctx.slots.register(
    { name: 'conversation.view', id: 'mindmap', order: 5, label: () => t('view.tab') },
    MindMapView
  )
)
```
- `order: 5` → 在 chat(0) 之后、workflow-lite(20) 之前 → 对话右边第一个；`id: 'mindmap'`（别撞 chat/trajectory/workflow-lite/context/fleet/stats）；`label` 传**函数**，跟语言切。
- 这个 View **占满中央面板**（不是右栏/dock）。
- **同工作区 → 同一张图**：View 的 slot scope 是 session，但导图是 workspace 级 → 由 session → `useWorkspaces()` / cwd → workspace → 读那个 `.dsh/mindmap.md`。
- 同工作区切会话 → 内容不变；跨工作区 → 换图。
- 无 session 不显示该 tab（slot 语义）。
- 可选：`sidebar.footer.action` 按钮 / `shell.overlay` dock（边聊边看）——**不要**默认开（会 2 个 mind-elixir 实例）。
- **去掉** `sidebar.right.pane.tab` 入口；`conversation.chat.turnTail` 可去（v1 的每轮胶囊）。

### 7.2 画布手感（mind-elixir 默认 + 少量定制）

| 动作 | 由谁提供 |
|---|---|
| 拖拽换父级 / 滚轮缩放 / 平移 / 双击改名 / Tab·Enter 增删 / 撤销 / 右键菜单 / toolbar | mind-elixir 默认（`editable, contextMenu, toolBar, keypress, allowUndo`） |
| 主题 | `--dsw-*` token；必改（默认深色对不上） |
| 自动 fit | `mind.scaleFit()` after init |

**右键节点 → 上下文菜单（用户要求）**：`contextMenu:true` 是 mind-elixir 默认的，但我们**自己做的菜单要补上我们的动作**：
- `＋子节点` / `＋同级`（= Tab / Enter） / `✎改名`（F2） / `🗑删除`（Delete） / `折叠·展开`
- **`📄 挂文档…`、`👤 绑会话…`**（v5：从画布顶上的按钮挪进菜单 —— 菜单是唯一入口）
- doc 节点：再加 `📄 打开（预览/编辑）`；url 节点 `↗ 在浏览器打开`
- sess 节点：`↪ 打开会话`；**map（子导图）节点：`🧭 前往该思维导图`**
- 实现：在原生的 `contextMenu` 上叠加（或收到 `showContextMenu` 事件后用我们的菜单，`e.preventDefault()`）；菜单项按节点 kind 动态生成
- **只保留这一个菜单**：选中后浮出的浮动条（floattb）删掉（用户不要两个菜单）
- 预览里有 → `shot-ctxmenu.png`（右键 1. 项目背景）、`shot-mapmenu.png`（右键子导图节点）

**坑（必看）**
- ❌ 别传 `overflowHidden`（v6 会跳 `initMouseEvent` → 点击失效）
- `theme.palette` 不完整 → `linkDiv` 炸 → `usableTheme()`
- `init()` async → `.then(scaleFit).catch(destroy+重建 defaultTree)`
- 监听 `operation` + `expandNode`；包 `expandNodeAll`（不发 bus）
- `lastPushedRef` 防回环（v2 改读文件，仍可用“回读、去抖”）
- `conversation.view` 有 sticky header → root 设 `isolation: isolate`（tab bar 会伸进顶部 1px）

### 7.3 界面效果预览（HTML mock）

设计稿配套一份**静态 HTML 效果预览** → [`../preview/dsh-ym-mindmap-preview.html`](../preview/dsh-ym-mindmap-preview.html)（双击浏览器打开）。
- 可点：tab 切换、点本地文档卡 → 弹窗（预览/编辑）、点在线 → 模拟浏览器、点会话卡 → 模拟 openSession、右键节点→菜单、点子导图→前往、面包屑回退、拖/滚轮缩放、深浅色切换
- 截图：`preview/shot-*.png`（default / dark / docmodal / docedit / ctxmenu / submap / mapmenu / empty / newmap）
- 说明：`preview/README.md` —— **只是 mock**（无 mind-elixir 内核，数据内嵌），不是实现
- 预览控制条有「**新建会话初始态**」按钮（`?state=empty` 空状态 / `?state=newmap` 新主题）
- **v2 视觉按 XMind 风格重做**（用户给的截图）：根=蓝色填充圆角块；L1=彩色文字+序号（「1. 项目背景」…）；子级=纯文字无框；细肘形线；全部向右。文档/会话/子导图节点仍为缩略卡片。参考 → [UI-设计参考-其他思维导图产品.md](./UI-设计参考-其他思维导图产品.md)

---

## 8. 步骤化 SOP（落地执行顺序）

> 「照做就能做出这个插件」；已在 2026-12-24 之前照此执行（**现已实现并安装**，现状见 `现状-261224.md`）。

### Phase 0 — 准备（0.5 h）
1. `git clone https://github.com/TheycallmeXH/dsh-mindmap`、`git clone https://github.com/SSShooter/dsh-mindmap-live`（→ `_mindmap_research/`）
2. 确认本机 DSH `0.3.0-rc.4`、`DSH_PROFILE=desktop`、`$DSH_PROFILE_DIR`
3. 建目录（§9 的树）
4. 读 [工具链与脚手架调研.md](./工具链与脚手架调研.md)：官方 `templates/decoration` 起手；社区 `create-dsh-plugin` 只当参考；`dsh-hmr` 调试

### Phase 1 — 骨架（1 h）
1. 从 `dsh-doc` 的 `templates/decoration/` 复制 → 改 package.json `name/description/version`
2. 建 `src/host` / `src/client` / `src/shared`
3. `cordis.patch.yml`：`insert: [{id: dsh-ym-mindmap, name: dsh-ym-mindmap}]`
4. `locale/en.json` + `zh.json` 写 `meta.title` / `meta.description`
5. `docs/DETAIL.md`、`icon.svg`（原创 ≤256 KiB）
6. `files` 覆盖 `src/**`、`cordis.patch.yml`、`locale/*.json`、`docs`、`icon`、`lib/`

### Phase 2 — Host（1–1.5 d）
1. 拆 TheycallmeXH 的 `index.js` 到 `src/host/`：
   - `routes.js`（prefix `/dsh-ym-mindmap`）
   - `markdown.js`（parseMarkdown / renderMarkdown / declaresMindmap / looksLikeMindmap / countNodes / treeDepth）
   - `workspace.js`（workspaceRegistry 读写：workspaces / workspace / sessions）
   - `docs.js`（docraw 读/写、thumb、list）
   - `sessionActivity.js`（activityOf：读事件尾一句摘要）
   - `maps.js`（★v5：子导图 — `mapRef`/`%%map:%%` 读、`.dsh/mindmaps/<id>.md`、模型总结）
   - `tools.js`（mindmap_doc_* / mindmap_session_* / mindmap_map_*）
   - `confine.js`
   - **~~sessionScan.js~~ 删**；**~~projection.js~~ 删（v2 不做 projection）**
2. 安全检查：`confine(workspace.path, …)`；2MB 上限；只 `.md/.markdown`
3. `index.js` 只 `export {apply, inject} from './src/host/index.js'`

### Phase 3 — Client（2 d）
1. 抄 mindmap-live `build.mjs`：内联 mind-elixir → `lib/client.js`
2. `src/client/index.js` 装配（slots / locale）
3. **`conversation.view` tab**（id `mindmap`, order 5）→ `MindMapView`
4. `MindElixirCanvas`（抄 mindmap-live 的 boot/bind/adopt）
5. 文档/会话缩略卡片（`dangerouslySetInnerHTML` + escapeHtml）；**MapCard**（★v5 子导图缩略图 + 模型总结）
6. `DocEditorModal`（本地 md 弹窗，**预览/编辑** 两态）、`url` 点击、`openSession` 点击
7. 状态悬浮层（overlay badge，`getBoundingClientRect`）
8. **ContextMenu**（★v5 唯一菜单：含 挂文档…/绑会话…）、**CrumbBar**（★v5 面包屑，可点）、**EmptyState**（★v6 新建会话初始态）
9. i18n：`mindmap.docs` 命名空间

### Phase 4 — 装配与自检（0.5 d）
1. `node --check`；`package.json` manifest 检查
2. `plugin_manager install_bundle <绝对路径>` → 看 `application` / `warnings`
3. `cordis_inspect` → `Slots.listSubTree` 看 `conversation.view` 出现 `mindmap`
4. 手测：§10

### Phase 5 — 文档与交付
1. `docs/DETAIL.md`、`README.md`、locale
2. 记录失败与边界（§11）
3. 按 `dsh-doc` checklist 复核展示元数据

---

## 9. 项目目录规范（按 ds-plugin-structure）

### 9.1 硬性（DSH 官方）

- 必需入口留包根：`package.json`、`cordis.patch.yml`、`locale/`、`docs/`、`icon.svg`、`index.js`、`client.js`
- `exports` 保留 `"."`、`"./client"`、`"./locale/*.json"`、`"./icon"`
- `files` 覆盖：入口 JS、`src/**`、`cordis.patch.yml`、`locale/*.json`、`docs`、`icon`（+`lib/`）
- 薄入口：`index.js` / `client.js` 只转 export；Host `export function apply(ctx, config){}`；Client `window.__ModuleLoader__.load({id, factory(require){…}})`
- `ctx.effect`/`ctx.on` 要 cleanup；`locale/en.json` 必须有 `meta.title` / `meta.description`

### 9.2 目录骨架（最终 v5）

```
dsh-ym-mindmap/
├── package.json
├── cordis.patch.yml
├── index.js                      # 薄入口(Host)
├── client.js                     # 薄入口(Web UI)
├── src/
│   ├── host/
│   │   ├── index.js
│   │   ├── routes.js
│   │   ├── markdown.js
│   │   ├── workspace.js          # ★ v2：workspaceRegistry 读写
│   │   ├── docs.js
│   │   ├── sessionActivity.js    # ★ v2：activityOf
│   │   ├── maps.js               # ★ v5：子导图（mapRef/%%map:%%）读、.dsh/mindmaps/<id>.md、模型总结
│   │   ├── tools.js              # mindmap_doc_* / mindmap_session_* / mindmap_map_*
│   │   ├── confine.js
│   │   └── state/config.js
│   ├── client/
│   │   ├── index.js
│   │   ├── slots/
│   │   │   └── conversationView.js   # ★ 主入口：conversation.view tab
│   │   ├── components/
│   │   │   ├── MindElixirCanvas.jsx
│   │   │   ├── MindMapView.jsx
│   │   │   ├── DocThumb.jsx
│   │   │   ├── SessionCard.jsx
│   │   │   ├── MapCard.jsx           # ★ v5：子导图缩略图节点
│   │   │   ├── ContextMenu.jsx       # ★ v5：唯一菜单（含 挂文档…/绑会话…）
│   │   │   ├── CrumbBar.jsx          # ★ v5：面包屑（可点）
│   │   │   ├── EmptyState.jsx        # ★ v6：新建会话初始态
│   │   │   ├── DocEditorModal.jsx    # 弹窗：预览/编辑 分段
│   │   │   ├── DocPicker.jsx
│   │   │   └── StatusBadgeOverlay.jsx
│   │   ├── hooks/{useMindElixir,useDocRefs,useDocEditor,useSessionStatus,useMapNav}.js
│   │   ├── lib/{mindElixirLoader,docThumb,escapeHtml,activity,mdRender}.js
│   │   └── styles/{mindmap.css,thumb.css}
│   ├── shared/{types,constants}.js
│   └── features/                 # 可选
├── locale/{en,zh}.json
├── docs/{DETAIL.md,preview.svg}
├── icon.svg
├── lib/client.js                 # 构建产物（内联 mind-elixir）
├── build.mjs
├── tests/
├── README.md
└── LICENSE
```
（v1 里列的 `sidebarFooter.js` / `overlay.js` / `rightTab.js` / `turnTail.js` / `headerUtility.js` 在 v2 **不做主**；只留 `conversationView.js`。）

### 9.3 命名约定

| 类别 | 约定 | 例 |
|---|---|---|
| 组件 | PascalCase | `DocThumb.jsx` |
| hook | use 前缀 | `useDocRefs.js` |
| tool/service/slot | camelCase | `docs.js`, `conversationView.js` |
| 共享类型 | 领域语义 | `types.js`, `constants.js` |

### 9.4 与模板的差异

- `ds-plugin-structure` 的 `client.js` 薄入口 ↔ `window.__ModuleLoader__.load(...)` 只有打包产物能写 → 根 client.js 薄转发；源码 `src/client/`；`build.mjs` 内联 mind-elixir（抄 mindmap-live）。
- `files` 含 `lib/`；`build.mjs` 放根（工程脚本）。

---

## 10. 验收清单

> 12-23 已按此清单做过一轮 CUA UI 验收（见 `审查-UI验收-2612232355.md`）→ 缺陷已修；12-24 状态见 `现状-261224.md`。

**入口**
- [ ] 会话标题下 tab 行出现「思维导图」（在「对话」右边第一个；`conversation.view` id `mindmap` order 5）
- [ ] 点它 → 中央面板变该工作区导图
- [ ] 同工作区换会话 → 同一张导图；换工作区 → 换图
- [ ] label 跟 locale 切

**工作区级唯一**
- [ ] `<workspace.path>/.dsh/mindmap.md` 存在 → 读到；没有→「这个工作区还没有思维导图」
- [ ] 同一工作区两个会话看到同一张

**文档节点**
- [ ] `%%doc:file:…%%` → 缩略卡片（标题 + 正文前几行 + MD·本地 角标）
- [ ] 本地节点点击 → 弹窗 → 改 → 保存 → 原文件真的改
- [ ] `%%doc:url:…%%` → 点击浏览器新开
- [ ] 挂文档：选工作区 md / 输 URL → 变缩略卡片；解绑 → 回普通节点
- [ ] 「给 X 节点挂 docs/a.md」→ agent 调工具成功

**会话节点 / 状态**
- [ ] `%%session:<id>%%` → 会话卡片：标题 + 状态点 + 一句「正在做什么」
- [ ] 点卡片 → `uiWorkspace.openSession(id)` 真的切到会话
- [ ] running → 🟢；等交互 → 🟡；空闲 → ⚪；出错 → 🔴
- [ ] 状态变化 → 画布状态点跟着变（无需刷新）
- [ ] sessionId 不在 `workspace.sessionIds` → 虚化 + 「已归档/不存在」
- [ ] 绑会话 → `%%session:…%%` 写进 md → 重读在；解绑 → 回普通

**v5 最终版追加**
- [ ] 视觉：根蓝块 / L1 彩色文字+序号 / 子级纯文字 / 细肘形线 / 全向右（XMind 逻辑图风）
- [ ] 文档弹窗有「预览｜编辑」；默认预览（md 渲染）；点编辑切 textarea
- [ ] **只有右键菜单**（无选中浮动条）：＋子节点/＋同级/改名/删除/折叠/挂文档…/绑会话…
- [ ] 画布顶部无「挂文档/绑会话」按钮（已入菜单），只剩面包屑
- [ ] 子导图节点：缩略图＋标题＋模型总结＋`子导图`；点击→前往；面包屑 `日常 › rag › 检索详图` 跟着变，可点回退
- [ ] tab 上没有 NEW 角标

**v6 新建会话初始态**
- [ ] 工作区还没 `.dsh/mindmap.md` → 空状态（「这个工作区还没有思维导图」+ 新建按钮）
- [ ] 点「＋ 新建思维导图」→ 只有中心节点「新主题」（root）

**安全 / 边界**
- [ ] `path` 越出 workspace → 拒（confine）
- [ ] 只 http(s)；`javascript:` 拒
- [ ] md 含 `<script>` 不注入（escapeHtml）
- [ ] 本地文件丢了 → 友好提示不崩
- [ ] >2MB 拒；`.xmind` 只读

**回归**
- [ ] 原有 `%%…%%` 记号（fold/left/red/#hex/callout）读写无损
- [ ] i18n 切英文界面跟切

---

## 11. 风险 & 边界

| 风险 | 说明 | 缓解 |
|---|---|---|
| 状态过期 | running 快照可能滞后 | 用 ObservableSnapshot 订阅；别 poll 除非没招 |
| 事件流读尾崩 | activityOf 读 tail 可能异常 | try/catch 降级为空摘要 |
| sessionId 不存在 | 不在 workspace.sessionIds | 只读虚化「已归档」 |
| mind-elixir 主题不合 | 默认深色 vs DSH token | `--dsw-*` 变量 / changeTheme |
| `overflowHidden` 坑 | 点击失效 | 不传 |
| `theme.palette` 炸 | linkDiv 读 length | `usableTheme()` |
| 点击冲突 | 单击选中 vs 要开弹窗 | 点缩略卡片主体才分流 |
| XSS | md 正文 HTML | escapeHtml |
| 在线 URL | 任意协议 | 只 http(s) |
| 大文档 | 2MB+ | `MAX_SAVE_BYTES`；缩略取前 N 行 |
| `.xmind` | 只读 | 沿用 TheycallmeXH |
| 整篇重写 | 排版不保留 | 沿用其已知边界写明 |
| 两个 mind-elixir | dock+full | 同一时刻只渲一个 |
| 与 `/dsh-mindmap` 并存 | 两个插件前缀/ slot id 撞 | 前缀独立；slot id `mindmap` 不撞人（chat/trajectory/… 不叫 mindmap） |
| 子导图循环 | mapRef 指向自己/祖先 → 面包屑死循环 | 导航时判重（MAP_PATH 不进已含 id） |
| 子导图丢了 | mapId 指向的图不存在 | 卡片只读 + 「子导图不存在」 |
| 模型总结贵/慢 | 每个子导图调一次模型 | 摘要缓存（`summary` 存进 mapRef）；按需刷新 |
| 面包屑层级过深 | 多个子导图 | 面包屑可折叠、只显示后几级 |

---

## 12. 范围外 / 不做

- 不做多文档节点（1 节点 1 文档；多份=多子节点）
- 不做在线 md 抓取/渲染（只当链接）
- 不做 `sessionProjections`（v2 主动砍）
- 不做会话扫描（v1 的三种来源）
- 不做 XMind 写；不做协同多光标；不存凭据
- 不自动装 profile

---

## 13. 参考资料

- [TheycallmeXH/dsh-mindmap](https://github.com/TheycallmeXH/dsh-mindmap) · [SSShooter/dsh-mindmap-live](https://github.com/SSShooter/dsh-mindmap-live)
- [mind-elixir NodeData](https://docs.mind-elixir.com/docs/guides/node-data) · [mind-elixir-core](https://github.com/SSShooter/mind-elixir-core)
- [DSH Workspaces 文档](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/workspace.md)
- DSH 内嵌 skill：`dsh-doc`、`ds-plugin-structure`
- 本机 `cordis_inspect`：Runtime.getVersion=0.3.0-rc.4；Slots.listSubTree（conversation.view 等）；Theme.listTokens
- 本地克隆：`_mindmap_research/TheycallmeXH-dsh-mindmap`、`_mindmap_research/SSShooter-dsh-mindmap-live`
- 同目录：`设计修订-v2-工作区级导图与会话节点.md`（v2 原文）、`工具链与脚手架调研.md`、`调研笔记-两个上游插件对比.md`、`目录规范-dsh-ym-mindmap.md`

---

## 附录 A：三种「保存」语义（别混）

| 操作 | 写哪 | 走哪条路 |
|---|---|---|
| 画布改树（增删改名换父级） | 写回 `<workspace>/.dsh/mindmap.md` | `POST /dsh-ym-mindmap/save`（renderMarkdown 整篇） |
| 给节点绑文档/绑会话（写 `%%doc:%%` / `%%session:%%`） | 写回 `<workspace>/.dsh/mindmap.md` | `POST /dsh-ym-mindmap/save`（或 bind 路由） |
| 弹窗里编辑本地 md 正文 | 写回 **那份本地 md** | `POST /dsh-ym-mindmap/docraw/save` |
| 点在线节点 | **不写** | `window.open(url)` |
| 点会话节点 | **不写** | `uiWorkspace.openSession(id)` |
| 点子导图节点 `mapRef` | 不写主图 | 切到该子导图（面包屑变）；子导图自己的文件 |
| 新建（空状态→新主题） | 新建 `.dsh/mindmap.md` | 只有根节点「新主题」 |

## 附录 B：新增 vs 沿用 速查

**沿用 TheycallmeXH**：parse/renderMarkdown、`%%…%%` 记号、`confine`、`/save` `/list` `/open`、i18n 模式。
**沿用 mindmap-live**：mind-elixir 内联、`build.mjs`、`MindElixirCanvas` 的 boot/bind/adopt、scaleFit、repairTree。
**新写（v2）**：`workspaceRegistry` 寻址、`conversation.view` tab、`docRef`/`sessionRef`、`%%doc:…%%`/`%%session:…%%`、`sessionActivity` 摘要、状态悬浮层、`DocEditorModal`、`DocPicker`。
**新写（v5）**：`mapRef`/`%%map:…%%` 子导图节点、`ContextMenu`（唯一菜单，含 挂文档…/绑会话…）、`CrumbBar` 面包屑、`MapCard`、doc 弹窗「预览/编辑」、`EmptyState`（新建会话初始态）、XMind 逻辑图视觉。
**已弃（v1→v2）**：session 级寻址、session 扫描、`mindmapdocs` projection、`sidebar.right.pane.tab` 入口。
**已弃（v5）**：选中浮动条 `floattb`、画布顶部「＋挂文档/＋绑会话」按钮、tab 的 `NEW` 角标。
