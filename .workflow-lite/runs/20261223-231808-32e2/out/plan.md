# 实现计划：dsh-ym-mindmap 功能缺口收敛

## 技术选型与理由

- 画布是 preview 移植的**自绘 DOM**（无 mind-elixir 内核）→ 编辑能力自己写：纯函数树操作 + React 状态 + 历史栈；不改现有渲染管线。
- 树操作放 `src/client/lib/treeOps.js`（纯函数、不可变返回新树）→ 好单测、不依赖 DOM。
- 撤销/重做 `src/client/lib/history.js` 快照栈（上限 50，≥20 步）；每次改树 push 一步。
- 键盘 `src/client/lib/shortcuts.js`：`shortcutOf(e)` 只做「按键→动作名」映射；输入框/textarea/弹窗内返回 null 不抢键。
- 改树统一 `commit(next)`：setTree → push history → 防抖 300ms POST /save。
- 会话 4 态 `src/client/lib/sessionState.js`：running→running / pending→pending / lastAgentError→error / 不在 sessionIds→archived / 否则 idle。
- 「正在做什么」调 GET /session-activity；状态 5s 轮询（无订阅 API，定时器；卸载清）。
- 子导图导航：`pathStack=[{mapId,title}]`，GET /map 读子图 → 用它换当前 tree；面包屑按 pathStack 渲染可点回退；判重。
- 挂文档/绑会话：菜单 → 小面板（/list 列 .md + 输 URL；map.sessions 选会话）→ 改 node 的 docRef/sessionRef → save；解绑清 ref。
- 拖 .md：HTML5 dragover/drop；读 file 名 → docRef local → save。
- 死代码：删未被 import 的文件 + maps.js 未用函数；相关老测试一起删 / 改写。

## 改动模块与文件

- 新增 `src/client/lib/treeOps.js`：addChild/addSibling/addParent/renameNode/removeNode/toggleFold/reparent/findNode/findParent/isDescendant/cloneTree。
- 新增 `src/client/lib/history.js`：createHistory(max=50) → {push,undo,redo,canUndo,canRedo,current}。
- 新增 `src/client/lib/shortcuts.js`：shortcutOf(event) → addChild|addSibling|addParent|rename|remove|undo|redo|null。
- 新增 `src/client/lib/sessionState.js`：stateOf(session) → running|pending|idle|error|archived；label。
- 改 `src/client/components/MindMapView.jsx`：tree 可编辑 + history + commit→save；keydown；菜单 5 个 handler；拖拽换父级；面包屑 pathStack；会话 activity/状态轮询；挂文档/绑会话/解绑面板；拖 .md；缺文件提示；从对话生成。
- 改 `src/host/routes.js`：加 POST `/bind-session`。
- 改 `src/host/maps.js`：删 writeChildMap / buildBreadcrumb / wouldLoop。
- 删死代码 21 个文件：components 10（ContextMenu/CrumbBar/DocEditorModal/DocPicker/DocThumb/EmptyState/MapCard/MindElixirCanvas/SessionCard/StatusBadgeOverlay）、hooks 5（useDocEditor/useDocRefs/useMapNav/useMindElixir/useSessionStatus）、lib 6（actions/activity/docThumb/mindElixirLoader/toMindElixir/xmindTheme）。
- 改测试：重写 client.test.cjs（去掉已删模块）；删 actions.test.cjs；新增 editing.test.cjs；routes.test.cjs 加 /bind-session。

## 接口与数据变化

- 数据模型不变：仍 `<workspace>/.dsh/mindmap.md`，记号 `%%doc:file:%%` / `%%doc:url:%%` / `%%session:%%` / `%%map:%%`。
- 新增 host 路由 POST `/dsh-ym-mindmap/bind-session`：body `{workspaceId,nodeId,sessionId}` → 改节点 sessionRef 并写回 → `{ok:true}`。
- 复用既有路由：/save、/map、/list、/session-activity、/docraw、/docraw/save、/thumb。
- 不改 DSH 公共接口，不改 locale 结构。

## 验证方式

- `node tests/run-all.cjs` 全绿；改动 .js 逐个 `node --check`；`node build.mjs` 产出 lib/client.js。
- 新单测：treeOps 增删改名/换父级（含防环）/折叠，history 20+ 步撤销重做，shortcutOf 映射，sessionState 5 态。
- routes.test.cjs：POST /bind-session 写回 `%%session:…%%` 的用例。
- grep 确认删除的模块 0 引用；`node --check` 全过。
