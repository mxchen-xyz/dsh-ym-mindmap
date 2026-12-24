# dsh-ym-mindmap UI 验收缺陷修复 · 交付摘要（delivery）

## 做成了什么（对应 spec）

- FR-1 D-01：改名框改为贴节点定位（节点旁），不再压 tab 栏
- FR-2 D-02：改名框自动聚焦后全选文字，直接打字是替换
- FR-3 D-03：F2 改名输入框只填裸文字（剥「N. 」显示序号）
- FR-4 D-04：折叠 −/＋ 恢复可见可点（根因：DSH 全局 CSS `.collapse` 冲突 → 改类名 `mmd-collapse`）
- FR-5 D-05：右键节点弹上下文菜单（另补 Esc/点外关闭）
- FR-6 D-06：子导图编辑写回 `.dsh/mindmaps/<mapId>.md`（`/save` 支持可选 mapId）
- FR-7 待补测：EDIT-08/14、DOC-01/02、MAP-06 PASS；EDIT-12 未验（CUA drag 限）；SESS-01 数据前提不满足
- FR-8 按运维手册 build → tests → set_plugin → cordis_inspect 验收通过

## 改了哪些文件

- `src/client/components/MindMapView.jsx`（D-01~D-06 客户端）
- `src/client/lib/mindmapModel.js`（新增 `bareRenameText`）
- `src/client/styles/preview-port.css`（`.mmd-collapse` 类名 + 去 .in 右移）
- `src/host/routes.js`（/save 可选 mapId）、`src/host/maps.js`（writeChildMap）
- `tests/ui-acceptance.test.cjs`（新增 D-01~D-06 回归）、`lib/client.js`（build 产物）

## 怎么验证的、结果如何

- `node build.mjs` → lib/client.js 252247 字符；`node tests/run-all.cjs` → 10/10 全绿
- CUA 复验：D-01 框不压 tab / D-02 全选 / D-03 裸文字 / D-04 点 − 收起（28→18）再展开 / D-05 右键菜单 / D-06 retr.md 289→290 写回
- 运维：set_plugin applied → occupant mindmap(order 5, active)✅、host 7 工具 ✅、health 401（有鉴权，正常）✅、fiberPhase active ✅
- 测试后已把 mindmap.md 810 / retr.md 289 恢复原样

## 遗留 / 待确认

- EDIT-12 拖拽换父级：CUA 无法触发 HTML5 dragstart，未 CUA 验证（reparent 单测通过）
- SESS-01「正在做什么」：绑定 session 属别的工作区，非本工作区成员→archived 灰态、无 activity 文本（数据前提不满足）
- 用户尚未说提交 → 仅给建议提交信息，等确认

## 建议的提交信息

fix(ui): 修 D-01~D-06 UI 验收缺陷（改名框定位/全选/裸文字、折叠按钮、右键菜单、子图落盘）
