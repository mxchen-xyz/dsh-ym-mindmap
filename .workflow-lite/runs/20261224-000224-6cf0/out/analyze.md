# dsh-ym-mindmap UI 验收缺陷修复 · 一致性分析（analyze）

> 对照 `/docs/审查-UI验收-2612232355.md` 原文 + `out/spec.md` + `out/tasks.md` + 实际代码/命令输出

## 原始需求核对表

| 原编号 | 是否进 spec | 是否覆盖 | 证据 |
|---|---|---|---|
| D-01 改名框遮 tab | FR-1 | 是 | MindMapView.jsx:489 renameBoxStyle；CUA F2 框 bounds [835,378] 不压 tab |
| D-02 改名框不全选 | FR-2 | 是 | MindMapView.jsx:576 ref 回调 el.select() + onFocus select；CUA selection=[0,3] |
| D-03 F2 填带序号文本 | FR-3 | 是 | mindmapModel.js:99 bareRenameText；MindMapView.jsx:219；CUA F2 值「准确率」 |
| D-04 折叠 − 点不到 | FR-4 | 是 | CSS `.md-node .mmd-collapse`（改类名，避 DSH 全局 .collapse 冲突）；CUA 28 个 −；点 − 收起 |
| D-05 右键菜单不弹 | FR-5 | 是 | CUA 右键 → 出「＋子节点/✎改名/🗑删除」；补 Esc/点外关闭（MindMapView.jsx:608） |
| D-06 子图编辑不落盘 | FR-6 | 是 | routes.js:101 mapId 分支 → maps.js:40 writeChildMap；CUA 子图 F2 → retr.md 289→290 |
| 待补测：EDIT-08/12/14、DOC-01/02、SESS-01、MAP-06 | FR-7 | 是 | implementation.md T009 记录；见下 |
| 按运维文档安装验收 | FR-8 | 是 | 见下 运维验证 |

## 需求覆盖表

| FR | 对应任务 | 状态 | 证据 |
|---|---|---|---|
| FR-1 | T001 | ✅ | MindMapView.jsx:489-507, 569；CUA 实测 |
| FR-2 | T002 | ✅ | MindMapView.jsx:576-577；CUA selection=[0,3] |
| FR-3 | T003 | ✅ | mindmapModel.js:99 bareRenameText()；CUA F2 输入值「准确率」 |
| FR-4 | T004 | ✅ | preview-port.css:24-27 mmd-collapse；CUA − 28→18→28 收起/展开 |
| FR-5 | T005 | ✅ | MindMapView.jsx:600-623 ContextMenuView + 608 mousedown/Esc；CUA 右键出菜单 |
| FR-6 | T006,T007 | ✅ | routes.js:101-106；maps.js:40 writeChildMap；MindMapView.jsx:30-34, 181；CUA 写回 |
| FR-7 | T009 | ⚠️部分 | 见差距 G-1/G-2 |
| FR-8 | T010,T011,T012 | ✅ | build→tests 10/10→set_plugin applied→occupant mindmap order5 active；7 工具；health 401 |

## 差距清单

- G-1（未验证，非代码缺陷）**EDIT-12 拖拽换父级**：CUA 的 drag 不能触发 HTML5 dragstart → CUA 未验；reparent 纯函数单测（editing.test.cjs）通过。属 CUA 手段限制。
- G-2（数据前提不满足）**SESS-01「正在做什么」**：节点绑定的 session-6e7b8cbe 属于别的 workspace（日常），不是本 workspace 成员 → liveSessions 找不到 → 卡片 archived 灰态，无 activity 文本；卡片本身（◉ 标题 + session id）在。
- G-3 实现范围备注（不属差距）：extra 改动 = context menu 补 Esc/点外关（属 D-05 行为）、折叠 .in 不再右移（防与 plus 重叠）、bareRenameText（属 D-03）。

## 其他检查

- 无超出 spec 范围的需求改动；「不做的事」无用户确认项（本轮未写「不做」）。
- 无遗漏任务：tasks.md 12 条全 [x]，timeline 12 叶子全 done。
- 测试：`node tests/run-all.cjs` → 10/10 全绿（含新增 ui-acceptance.test.cjs）。
- gap-backlog：§A 空、§B 3 条用户确认（Q-01~Q-03）。
- 复核：CUA 验收后 mindmap.md 810 字节、retr.md 289 字节（原样还原）。

结论：一致（可交付）。G-1/G-2 是验收手段/数据前提限制，不影响交付判定。

VERDICT: pass
