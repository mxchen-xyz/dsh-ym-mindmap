# dsh-ym-mindmap UI 验收缺陷修复 · 实现说明（implementation）

完成任务数：12 / 12

## 逐条任务状态与验证

| 任务 | 状态 | 验证结果 |
|---|---|---|
| T001 D-01 改名框贴节点 | ✅ | `renameBoxStyle` 用 getBoundingClientRect，不再 top:80；CUA：F2 弹框 bounds 在节点旁（835,378），不压 tab 栏 |
| T002 D-02 全选 | ✅ | ref 回调 + onFocus `select()`；CUA：F2 后 selection=[0,3] selectedText=「准确率」 |
| T003 D-03 裸文字 | ✅ | 新增 `bareRenameText`（剥「N. 」「N、」），F2 输入框值为「准确率」无「1. 」 |
| T004 D-04 折叠按钮 | ✅ | 根因=DSH 全局 CSS `.collapse` 冲突 → 类名改 `mmd-collapse`；CUA 后 a11y 出现 28 个 −；点 − 收起、点 ＋ 展开成功 |
| T005 D-05 右键菜单 | ✅ | CUA 右键节点弹出菜单（＋子节点/✎改名/🗑删除/折叠）; 补 Esc/点外关闭 |
| T006 host /save mapId | ✅ | `writeChildMap` 写在 maps.js；POST /save {mapId} 写 .dsh/mindmaps/<mapId>.md，无 mapId 原行为 |
| T007 client 子图保存 | ✅ | `saveMap(ws,tree,mapId)`; scheduleSave 不再 pathStack.length 早退；CUA：子图 F2 改名 → retr.md 289→290 字节 |
| T008 回归测试 | ✅ | 新增 tests/ui-acceptance.test.cjs；`node tests/run-all.cjs` 10/10 全绿 |
| T009 待补测 | ⚠️ | 见下「待补测结果」 |
| T010 运维安装验收 | ✅ | build → tests → set_plugin enabled:true → 三验通过 |
| T011 build | ✅ | `node build.mjs` → lib/client.js 252247 字符；bundle 含 mmd-collapse |
| T012 结论汇总 | ✅ | 本文件 |

## 待补测结果（T009）

- **EDIT-08 Ctrl+Enter 加父节点**：PASS（选中「准确率」→ Ctrl+Enter → 新节点包一层 + 弹改名框 → Esc → Ctrl+Z 还原，文件回到 810 字节）
- **EDIT-12 拖拽换父级**：未验（CUA drag 不能触发 HTML5 dragstart）→ reparent 纯函数单测（editing.test.cjs）过
- **EDIT-14 改后写回主图**：PASS（F2 改名 → mindmap.md 内容变 → Ctrl+Z 还原 810 字节）
- **DOC-01 文档弹窗预览**：PASS（点文档卡 → 弹窗标题「项目背景.md docs/项目背景.md」+ md 渲染 68 字）
- **DOC-02 预览/编辑分段**：PASS（点「编辑」→ textarea 显示原文 markdown）
- **SESS-01 会话卡「正在做什么」**：不满足（绑定的 session-6e7b8cbe 属于另一个工作区「日常」，非本工作区成员 → memberSessions 拿不到 → 卡片 archived 灰态，无 activity 文本；数据前提不满足）
- **MAP-06 面包屑回退**：PASS（点「前往 →」进 检索详图 → 点面包屑 dsh-ym-mindmap → 回主图，`.dsh/mindmap.md`）

## 运维安装验收（T010，按 docs/运维-安装与排障.md）

- `node build.mjs` → lib/client.js；`node tests/run-all.cjs` → 10 文件全绿
- plugin_manager set_plugin target=include:dsh-ym-mindmap enabled=true → application: applied
- cordis_inspect client Slots listSubTree conversation.view → occupants 含 `{registrant:"Nv", id:"mindmap", order:5, active:true}` ✅
- host Tool listTools → 7 个 mindmap_* 工具 ✅
- GET /dsh-ym-mindmap/health → 401（有鉴权，属正常，路由存在）✅
- list_plugins：include:dsh-ym-mindmap enabled:true fiberPhase:active ✅

## 发现的问题是否回写 spec.md

- 无需求变更。D-04 根因（DSH 全局 `.collapse` CSS 冲突）与新发现（`.collapse` → `mmd-collapse` 改名、折叠 .in 不再右移以免挡 plus）属实现细节，未改 spec 需求。
- 实现中发现的既有不足（context menu 无 Esc/点外关闭）已按 D-05 一并补（属菜单行为）。
- 测试中误触发的改动（fold 写 %%fold%%、改名）均已 Ctrl+Z 还原；retr.md 已回 289 字节。
