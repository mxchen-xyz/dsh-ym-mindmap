# 实现说明：dsh-ym-mindmap 功能缺口收敛

完成任务数：24 / 24（tasks.md 全部 [x]）。验证：`node tests/run-all.cjs` → 9 个测试文件全绿；改动 .js 逐个 `node --check` 通过（.jsx 复制为 .mjs 检查通过）；`node build.mjs` → lib/client.js 249318 bytes。

## 新增模块（T001–T005）
- T001 `src/client/lib/treeOps.js`：addChild/addSibling/addParent/renameNode/removeNode/toggleFold/reparent/findNode/isDescendant/cloneTree/countNodes — 通过。
- T002 `src/client/lib/history.js`：createHistory(max=50) push/undo/redo — 25 步撤销重做通过。
- T003 `src/client/lib/shortcuts.js`：shortcutOf(event) → addChild|addSibling|addParent|rename|remove|undo|redo|null — 通过。
- T004 `src/client/lib/sessionState.js`：stateOf/stateLabel/stateDot（5 态）— 通过。
- T005 `tests/editing.test.cjs`：上述 4 个模块单测 — OK。

## 画布编辑（T006–T012，src/client/components/MindMapView.jsx）
- T006 tree 可编辑（useState）+ commit(next) 推 history + 防抖 300ms POST /save。
- T007 右键菜单 5 项 handler：＋子节点/＋同级/✎改名/🗑删除/折叠-展开。
- T008 window keydown → shortcutOf（输入框/textarea/弹窗不抢键）。
- T009 draggable + onDrop → reparent（isDescendant 防环）。
- T010 撤销/重做（Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y）。
- T011 节点上 collapse/plus 按钮（data-fold / data-plus）→ toggleFold。
- T012 loadDocRaw 失败 → missing 提示「文件丢失，是否解除绑定」；空状态「从对话生成」→ notice。

## 导航与会话（T013–T021）
- T013 gotoMap → loadChildMap(GET /map)，不存在 → notice「子导图不存在」。
- T014 pathStack 多级面包屑 + goCrumb 可点回退 + 判重。
- T015 会话卡片点击 → uiWorkspace.openSession（index.js 把 ctx.uiWorkspace 传进 view）。
- T016 loadSessionActivity(GET /session-activity) → nodeHtml desc。
- T017 sessionState.stateOf 接入 nodeHtml/nodeClassOf（pending → waiting 样式）。
- T018 5s setInterval 刷 sessions + activity（自动更新）。
- T019 BindDocPanel（GET /list + URL）/ BindSessionPanel（liveSessions）+ 解绑菜单项。
- T020 onDrop 文件（.md）→ bindDocLocal(file.name)。
- T021 `src/host/routes.js` 加 POST /bind-session；`workspace.js` memberSessions 补 pending/lastAgentError 字段；`markdown.js` parseMarkdown 用局部序号 id（同文本同 id，bind-session 可定位）— routes.test 通过。

## 清理与验证（T022–T024）
- T022 删 21 个死代码文件（components 10 / hooks 5 / lib 6）；maps.js 删 writeChildMap/buildBreadcrumb/wouldLoop；bundle 276150 → 249318 bytes；grep 0 引用。
- T023 重写 tests/client.test.cjs；删 tests/actions.test.cjs；routes.test.cjs 加 /bind-session（200 写回 + 404）；wiring.test.cjs 加编辑接线断言。
- T024 `node tests/run-all.cjs` 9/9 全绿；`node --check` 全过；`node build.mjs` 成功。

## 发现的问题 / spec 是否回写
- 「节点 id 跨 parse 不稳定」（newId 全局递增）→ 在 markdown.js 改为每次 parse 局部序号（n1、n2…），未改 spec。
- 未改 spec.md 的方案；按 spec 的「不做的事」跳过 G-18/G-22/G-24/G-25/G-26。
