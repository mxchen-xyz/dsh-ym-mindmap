# 规格：dsh-ym-mindmap 功能缺口收敛（审查 2612232313）

依据 `docs/审查-功能缺口-2612232313.md`（下称「审查」）与 `docs/SOP-dsh-ym-mindmap.md`（v5）整理。本规格只收敛审查里列出的缺口，不新增功能。

## 用户场景

- S1 用户右键节点 → 菜单点「＋子节点 / ＋同级 / ✎改名 / 🗑删除 / 折叠」→ 画布立刻变，并自动存回 `.dsh/mindmap.md`。
- S2 用户用键盘：Tab 加子节点、Enter 加同级、Ctrl+Enter 加父节点、F2 改名、Delete 删除、Ctrl+Z 撤销、Ctrl+Shift+Z 重做。
- S3 用户把节点拖到另一个节点上 → 换父级（不能拖进自己或自己的后代）。
- S4 用户改错了 → Ctrl+Z 能撤销，重做能恢复。
- S5 用户点「子导图」节点 → 进入该子导图；面包屑 `日常 › rag › 检索详图` 跟着变，每级可点回退。
- S6 用户点会话卡片 → 切到该会话；卡片显示状态点和一句「正在做什么」，状态变化时自动跟着变。
- S7 用户右键「📄 挂文档…」选工作区 .md 或输 URL、「👤 绑会话…」选一个会话 → 节点变缩略卡片；「解绑」→ 回普通节点。
- S8 用户把 .md 文件拖到节点上 → 该节点绑成这份本地文档。
- S9 用户点在线文档 → 浏览器新开（只 http(s)）；本地文档文件不在了 → 提示「文件丢失，是否解除绑定」。
- S10 在空状态点「从对话生成」→ 有响应。

## 功能需求

- FR-1（G-01）右键菜单的 ＋子节点 / ＋同级 / ✎改名 / 🗑删除 / 折叠-展开 真生效，不再只是 onClose。
- FR-2（G-02）画布键盘：Tab 子节点 / Enter 同级 / Ctrl+Enter 父节点 / F2 改名 / Delete 删除 / Ctrl+Z 撤销；编辑输入中与弹窗内不抢键。
- FR-3（G-03）拖拽换父级：拖节点到另一节点 → 成为其子节点；不能拖到自己或自己的孩子。
- FR-4（G-04）撤销 / 重做（Ctrl+Z；Ctrl+Shift+Z 或 Ctrl+Y），至少 20 步。
- FR-5（G-05）任何画布改树都 POST /dsh-ym-mindmap/save 写回 `<workspace>/.dsh/mindmap.md`，重读一致。
- FR-6（G-07）子导图点击前往：调 GET /dsh-ym-mindmap/map 读子图并显示；子图不存在 → 「子导图不存在」。
- FR-7（G-08）面包屑多级（工作区 › 根图 › 子图…）随导航变，每级可点回退；路径判重防循环。
- FR-8（G-09）点会话卡片 → 调 uiWorkspace.openSession(sessionId) 真的切到该会话。
- FR-9（G-10）会话卡片「正在做什么」：调 GET /session-activity 拿摘要并显示，空则留空。
- FR-10（G-11）会话状态 4 态：🟢运行中 / 🟡等你确认 / ⚪空闲 / 🔴出错；不在 sessionIds → 虚化「已归档」。
- FR-11（G-12）会话状态变化 → 画布状态点自动更新，无需刷新。
- FR-12（G-13）右键「📄 挂文档…」：从 GET /list 选工作区 .md 或输 URL → 写 docRef。
- FR-13（G-14）右键「👤 绑会话…」：从 workspace.sessionIds 选一个 → 写 `%%session:…%%`。
- FR-14（G-15）解绑入口：解绑文档 / 解绑会话 → 节点回普通节点。
- FR-15（G-16）拖 .md 文件到节点 → docRef=local。
- FR-16（G-17）POST /dsh-ym-mindmap/bind-session 路由存在且可用。
- FR-17（G-19）空状态「从对话生成」按钮有响应。
- FR-18（G-20）客户端 URL 只允许 http(s)，`javascript:` / `file:` 拒绝。
- FR-19（G-21）本地文档文件丢失 → 友好提示「文件丢失，是否解除绑定」。
- FR-20（G-23）折叠/展开有可见控制（−/＋）。
- FR-21（审查 §三）清理死代码：未被 import 的旧组件 / hooks / lib 文件，以及 host `maps.js` 里没被用到的函数。

## 非功能需求

- NFR-1 只动 `src/` 与 `tests/`（及必要的构建产物 `lib/`）；不改 DSH 公共接口。
- NFR-2 所有说明用中文；每份产出写明验收标准怎么验证。
- NFR-3 改完 `node tests/run-all.cjs` 全绿；`node --check` 通过；`node build.mjs` 能出新 `lib/client.js`。
- NFR-4 不引入新依赖、不改构建链（仍 build.mjs 内联）。
- NFR-5 一次只做本 spec 范围内的事，不做范围外的重构。

## 不做的事

- 不做 G-24 格式面板 / 主题深浅切换（SOP 没强求）。
- 不做 G-25 多选、拖拽排序等其他细节。
- 不做 G-22 `.xmind` 解析（沿用只读）。
- 不做 G-18 `/open?path=`（SOP 标「可选」，本轮不做）。
- 不做 G-26 i18n 全量搬迁（仅保留既有 t() 用法）。
- 不改数据模型（`%%doc:%%` / `%%session:%%` / `%%map:%%` 记号与 `.dsh/mindmap.md` 路径）。

## 待确认

- 待确认：G-18 `/open?path=`（SOP 标可选）是否要做——本规格暂列「不做」。
- 待确认：G-24 格式面板 / 主题深浅、G-25 多选、G-26 i18n 是否纳入——本规格暂列「不做」。

## 验收标准怎么验证

- FR-1..5：`tests/` 新增 editing 单测（纯函数：addChild/addSibling/rename/remove/toggle/undo/redo/reparent）+ `node --check`。
- FR-6..8、FR-12..15：新增纯函数单测（面包屑链 / clickAction 分流 / 绑文档绑会话写回）+ 路由级测试。
- FR-16：`tests/routes.test.cjs` 加 `/bind-session` 的调用用例。
- FR-18/19：URL 校验、缺文件分流的拒绝/提示用例。
- FR-21：确认被删文件无任何 import（`grep` 无引用），测试仍全绿。
- 全量：`node tests/run-all.cjs` 全过。
