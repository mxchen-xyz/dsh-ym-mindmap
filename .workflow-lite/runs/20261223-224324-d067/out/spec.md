# 规格：dsh-ym-mindmap —— 工作区级思维导图 DSH 插件

依据 `docs/SOP-dsh-ym-mindmap.md`（最终 v5）、`docs/目录规范-dsh-ym-mindmap.md`、`docs/00-上下文总览.md` 与 `preview/` 效果预览整理。

## 用户场景

- S1 用户在会话标题下的 tab 行点「思维导图」（在「对话」右边第一个），中央面板显示**该工作区的思维导图**。
- S2 一个工作区只有一张导图（`<workspace.path>/.dsh/mindmap.md`）；同工作区的多个会话看到同一张；换工作区换一张。
- S3 第一次进入且还没有导图 → 空状态「这个工作区还没有思维导图」→ 点「＋ 新建思维导图」→ 只有一个中心节点「新主题」。
- S4 用户用画布做增删改名、拖拽换父级、缩放平移、撤销、快捷键操作（mind-elixir 手感）。
- S5 节点挂**本地 md** → 显示文档缩略卡片 → 点击弹窗（预览/编辑）→ 保存写回原文件。
- S6 节点挂**在线文档** → 缩略卡片 → 点击浏览器新窗口打开（仅 http(s)）。
- S7 节点挂**会话** → 会话卡片（标题 + 状态点 + 「正在做什么」）→ 点击打开该会话。
- S8 节点挂**子思维导图** → 缩略图节点（缩略图 + 标题 + 模型总结 + `子导图`）→ 点击前往；顶部面包屑跟着变、可点回退。
- S9 用户右键任意节点 → 上下文菜单（唯一菜单）完成 ＋子节点/＋同级/改名/删除/折叠/挂文档…/绑会话… 以及按 kind 的专项项。

## 功能需求

- FR-1 入口：注册 `conversation.view` slot，id `mindmap`、order 5、label 随 locale 切换；排在「对话」右边第一个；无 NEW 角标。
- FR-2 工作区级唯一：导图固定在 `<workspace.path>/.dsh/mindmap.md`（经 workspaceRegistry 取 canonical path）；文件不存在 → 空状态（非报错）。
- FR-3 空状态 → 新建：点「＋ 新建思维导图」新建文件，画布只有中心节点「新主题」。
- FR-4 Markdown 为唯一真相：`#` 标题 + 列表缩进 ⇄ 树；`%%fold%%`/`%%left%%`/`%%red%%`/`%%#hex%%`/`%%callout%%` 记号读写无损；文件头 `---\nmindmap: true\n---`。
- FR-5 画布：mind-elixir 内核（拖拽换父级、滚轮缩放、平移、双击改名、Tab/Enter 增删、撤销、右键菜单）；初始自动 fit。
- FR-6 文档节点（本地）：`%%doc:file:<path>%%` → 缩略卡片（标题 + 正文前几行 + `MD·本地` 角标）。
- FR-7 文档节点（在线）：`%%doc:url:<url>%%` → 缩略卡片（`↗在线`）；点击 `window.open(url,'_blank','noopener')`，只允许 http(s)。
- FR-8 本地文档点击 → 模态弹窗，**默认预览**（md 渲染：标题/列表/粗体/行内代码/代码块/引用/链接），点「编辑」切 textarea；保存 → `POST /dsh-ym-mindmap/docraw/save` 写回原 md → 缩略图更新。
- FR-9 会话节点：`%%session:<sessionId>%%` → 会话卡片（标题 + 状态点 + 一句「正在做什么」）；点击 `uiWorkspace.openSession(sessionId)`。
- FR-10 会话状态：🟢运行中 / 🟡等你确认 / ⚪空闲 / 🔴出错；不在 `workspace.sessionIds` → 虚化「已归档/不存在」；状态变化自动更新（不整图刷新）。
- FR-11 子思维导图节点：`%%map:<mapId>%%` → 缩略图 + 标题 + 模型总结（`%%map-summary:"…"%%` 可缓存）+ `子导图` → 点击前往；面包屑可点回退。
- FR-12 唯一菜单 = 右键上下文菜单：＋子节点/＋同级/✎改名/🗑删除/折叠展开/📄挂文档…/👤绑会话…；按 kind 追加 打开（预览/编辑）、↗在浏览器打开、↪打开会话、🧭前往该思维导图；无选中浮动条；画布顶部无挂文档/绑会话按钮，只留面包屑。
- FR-13 视觉 XMind 逻辑图风：根蓝块 / L1 彩色文字+序号 / 子级纯文字无框 / 细肘形线 / 全向右。
- FR-14 Host 路由前缀 `/dsh-ym-mindmap`：health、workspaces、workspace、save、sessions、session-activity、docraw、docraw/save、list、thumb 等按 SOP §6。
- FR-15 模型侧工具：`mindmap_doc_list` / `mindmap_doc_bind` / `mindmap_doc_unbind` / `mindmap_session_bind` / `mindmap_session_unbind` 等（`ctx.tools.register(defineTool)`）。
- FR-16 绑定/解绑：右键挂文档（选工作区 md / 输 URL）、绑会话（从 `workspace.sessionIds` 选）写回 md 的记号；解绑回普通节点；拖 .md 进节点 → local。
- FR-17 项目结构与命名按 `docs/目录规范-dsh-ym-mindmap.md`：薄入口 `index.js` / `client.js`，业务在 `src/host`、`src/client`、`src/shared`；`cordis.patch.yml` 只写 insert；locale 含 `meta.title`/`meta.description`；icon.svg。
- FR-18 安全：`confine(workspace.path, path)` 越界拒；只 http(s)；md 正文 escapeHtml 防 XSS；≤2MB；只 `.md/.markdown`；本地文件丢失 → 友好提示不崩。

## 非功能需求

- NFR-1 目标 DSH `0.3.0-rc.4`；插件可通过 `plugin_manager install_bundle` 安装（不自动改 profile）。
- NFR-2 文档、说明用中文；每份产出写明验收标准怎么验证。
- NFR-3 不改公共接口；非改不可需在 plan.md 写明原因。
- NFR-4 测试：`tests/*.test.cjs`，`node tests/xxx.test.cjs` 可跑通；`node --check` 全通过。
- NFR-5 遵循 ds-plugin-structure（React 风格分层）与 dsh-doc 硬性规则。
- NFR-6 不引入额外构建链：React 组件用 `React.createElement` 手写；`build.mjs` 内联 mind-elixir 到 `lib/client.js`。
- NFR-7 只做 spec 范围内的事，不做超出范围的改动。

## 不做的事

- 不做多文档节点（1 节点 1 文档 / 1 会话 / 1 子导图，互斥）。
- 不做在线 md 抓取/渲染（只当链接）。
- 不做 sessionProjections、不做会话扫描（v1 的三种来源）。
- 不做 XMind 写、不做协同多光标、不存凭据。
- 不自动装 profile；不执行安装。
- 不做 v1 的 `sidebar.right.pane.tab` 入口 / `conversation.chat.turnTail` / 浮动条 / 顶部挂文档按钮。

## 待确认

- 待确认：`.dsh/mindmap.md` 路径是否 OK（SOP 已定稿并采用）。
- 待确认：「正在做什么」用事件尾摘要（`tool/call.name` 等）还是模型生成的一句话（SOP 取事件尾摘要）。
- 待确认：会话节点是否允许多选 / 多个会话挂一个节点（SOP 默认 1）。

## 验收标准怎么验证

- FR-1：`cordis_inspect` Slots.listSubTree 看 `conversation.view` 含 `mindmap`（order 5）。
- FR-2/3：对无 `.dsh/mindmap.md` 的工作区读接口返回空 → 空状态；新建后只有「新主题」。
- FR-4/16：markdown 往返单测（parseMarkdown → renderMarkdown 一致，`%%…%%` 记号保留）。
- FR-5..13：tests 单测 + `node --check` + 预览截图对照。
- FR-14/15：路由与工具注册的单元测试（handler 级）。
- FR-18：confine 越界 / 非 http(s) / `<script>` 的拒绝用例。
