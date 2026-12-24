# 交付摘要：dsh-ym-mindmap 功能缺口收敛

实例 20261223-231808-32e2 · 输入 `docs/审查-功能缺口-2612232313.md`

## 做成了什么（对应 spec.md 的 21 条 FR）

- P0 画布编辑（FR-1..5）：右键菜单 ＋子节点/＋同级/✎改名/🗑删除/折叠 真生效；键盘 Tab/Enter/Ctrl+Enter/F2/Delete/Ctrl+Z；拖拽换父级（防环）；撤销/重做 ≥20 步；改树防抖写回 POST /save。
- P1 导航与会话（FR-6..17）：子导图点击前往（GET /map）+ 多级面包屑可点回退；会话卡片 → uiWorkspace.openSession；「正在做什么」/session-activity；会话 4 态；5s 轮询自动更新；挂文档/绑会话/解绑；拖 .md；POST /bind-session。
- P2 边界 + 清理（FR-18..21）：客户端 URL 只 http(s)；本地文档丢失提示；折叠 −/＋ 控件；「从对话生成」有响应；删死代码 21 文件 + maps.js 3 个未用函数。

## 改动

- 新增 `src/client/lib/treeOps.js` / `history.js` / `shortcuts.js` / `sessionState.js`
- 改 `src/client/components/MindMapView.jsx`（编辑/导航/会话/绑定）、`src/client/index.js`（传 ctx.uiWorkspace）、`src/client/lib/mindmapModel.js`（pending→waiting）
- 改 host：`routes.js`（+POST /bind-session）、`workspace.js`（memberSessions 补 pending/lastAgentError）、`markdown.js`（parse 稳定 node id）、`maps.js`（删 3 个未用函数）
- 删 21 个死代码文件；新增 `tests/editing.test.cjs`，重写 `tests/client.test.cjs`，删 `tests/actions.test.cjs`，`tests/routes.test.cjs`/`wiring.test.cjs` 补用例
- `lib/client.js` 重新构建（276150 → 249318 bytes）

## 验证

- `node tests/run-all.cjs` → 9/9 测试文件全绿（含新增 editing.test.cjs）
- `node --check` 改动文件全过；`node build.mjs` 成功
- `out/analyze.md` → VERDICT: pass（21/21 FR 覆盖）

## 遗留 / 待确认

- 未做（spec「不做的事」）：G-18 /open?path=、G-22 .xmind 解析、G-24 格式面板/主题、G-25 多选、G-26 i18n 全量搬迁
- 待确认 2 条见 spec.md；未做浏览器实机点验（仅源码断言 + 单测）

## 建议的提交信息

`chore(dsh-ym-mindmap): close gap review 2612232313 — canvas editing, child-map nav, session state/activity, bind panels, /bind-session, dead-code cleanup`
