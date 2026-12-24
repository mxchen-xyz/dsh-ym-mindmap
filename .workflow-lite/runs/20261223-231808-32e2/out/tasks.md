总任务数：24

## 阶段 A：纯函数基础（新增 lib + 单测）

- [x] T001 [P] 树操作纯函数 addChild/addSibling/addParent/renameNode/removeNode/toggleFold/reparent/findNode/isDescendant — src/client/lib/treeOps.js — 单测：增删改名/换父级/防环/折叠
- [x] T002 [P] 撤销重做快照栈 createHistory(max=50) push/undo/redo/canUndo/canRedo — src/client/lib/history.js — 单测：≥20 步撤销+重做
- [x] T003 [P] 键盘映射 shortcutOf(event)→动作名（输入中/弹窗内返回 null） — src/client/lib/shortcuts.js — 单测：Tab/Enter/Ctrl+Enter/F2/Delete/Ctrl+Z
- [x] T004 [P] 会话状态判定 stateOf(session)+label（5 态） — src/client/lib/sessionState.js — 单测：running/pending/idle/error/archived
- [x] T005 写 editing 单测文件覆盖 T001–T004 — tests/editing.test.cjs — node tests/editing.test.cjs 通过

## 阶段 B：画布编辑接线（P0）

- [x] T006 MindMapView：可编辑 tree 状态 + commit(next)→防抖 300ms POST /save — src/client/components/MindMapView.jsx — 改树后 GET /workspace 读回一致
- [x] T007 右键菜单 5 项 handler：＋子节点/＋同级/✎改名/🗑删除/折叠-展开 — src/client/components/MindMapView.jsx — 点击后树真的变
- [x] T008 画布 keydown 接 shortcutOf：Tab/Enter/Ctrl+Enter/F2/Delete/Ctrl+Z — src/client/components/MindMapView.jsx — 键盘能改树
- [x] T009 拖拽换父级（dragover/drop，防拖到自己后代） — src/client/components/MindMapView.jsx — reparent 成功
- [x] T010 撤销/重做接入（Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y） — src/client/components/MindMapView.jsx — 撤销后树回上一步
- [x] T011 折叠展开可见控制（−/＋ 按钮） — src/client/components/MindMapView.jsx — 点后子节点收起/展开
- [x] T012 本地文档丢失提示 + 空状态「从对话生成」有响应 — src/client/components/MindMapView.jsx — 提示文案出现

## 阶段 C：导航与会话（P1）

- [x] T013 子导图点击前往：GET /map 读子图、换 tree、不存在提示 — src/client/components/MindMapView.jsx — 点 map 节点进入子图
- [x] T014 面包屑多级 pathStack + 可点回退 + 判重 — src/client/components/MindMapView.jsx — 面包屑文案随导航变
- [x] T015 会话卡片点击 → uiWorkspace.openSession(sessionId) — src/client/components/MindMapView.jsx — 点卡片切会话
- [x] T016 会话「正在做什么」：GET /session-activity → 卡片 desc — src/client/components/MindMapView.jsx — desc 显示摘要
- [x] T017 会话 4 态判定接入 nodeHtml/class — src/client/lib/mindmapModel.js — 4 态各自样式
- [x] T018 会话状态 5s 轮询自动更新 — src/client/components/MindMapView.jsx — 状态点自己变
- [x] T019 挂文档 / 绑会话 / 解绑 面板与写回 — src/client/components/MindMapView.jsx — 菜单选完节点变缩略卡
- [x] T020 拖 .md 进节点 → docRef=local — src/client/components/MindMapView.jsx — drop 后变本地文档卡
- [x] T021 POST /dsh-ym-mindmap/bind-session 路由 — src/host/routes.js — 路由测试 200 并写回 %%session:…%%

## 阶段 D：清理与收尾

- [x] T022 删 21 个死代码文件 + maps.js 未用函数 — src/client/**、src/host/maps.js — grep 0 引用、测试全绿
- [x] T023 改测试：重写 client.test.cjs、删 actions.test.cjs、routes.test.cjs 补 /bind-session — tests/** — node tests/run-all.cjs 全绿
- [x] T024 全量验证 node tests/run-all.cjs + node --check + node build.mjs — — 全部通过
