# dsh-ym-mindmap UI 验收缺陷修复 · 任务清单（tasks）

总任务数：12

## 阶段 A · 改名框三连（D-01 / D-02 / D-03）

- [x] T001 D-01 改名框改到节点旁（不着 tab 栏） — `src/client/components/MindMapView.jsx` — Tab/Enter/F2 后 tab 栏完整可见
- [x] T002 D-02 改名框自动聚焦后全选文本 — `src/client/components/MindMapView.jsx` — 紧接着打字为替换而非追加
- [x] T003 D-03 F2 改名框填裸文字（不带序号） — `src/client/components/MindMapView.jsx` — 输入框为「召回」不是「1. 召回」

## 阶段 B · 折叠 / 右键（D-04 / D-05）

- [x] T004 D-04 折叠 −/＋ 按钮可见可点 — `src/client/components/MindMapView.jsx` + `src/client/styles/preview-port.css` — hover 出 −，点后收起（＋），再点回来
- [x] T005 D-05 右键节点弹上下文菜单 — `src/client/components/MindMapView.jsx` — 右键出菜单含「＋ 子节点」「✎ 改名」「🗑 删除」

## 阶段 C · 子导图落盘（D-06）

- [x] T006 host：`/save` 支持可选 mapId + writeChildMap — `src/host/routes.js` + `src/host/maps.js` — POST /save {mapId} 写 `.dsh/mindmaps/<mapId>.md`，无 mapId 原行为不变
- [x] T007 client：scheduleSave 传 mapId，去掉 pathStack.length 早退 — `src/client/components/MindMapView.jsx` — 子图 Tab 加节点 → retr.md 字节数变
- [x] T008 回归测试：D-01~D-06 断言 — `tests/*.test.cjs` — `node tests/run-all.cjs` 全绿且含新断言

## 阶段 D · 待补测与安装验收

- [x] T009 待补测：EDIT-08/12/14、DOC-01/02、SESS-01、MAP-06 — `tests/*` + 验收记录 — 逐项 PASS/FAIL 有证据
- [x] T010 运维：build → tests → set_plugin enabled:true → cordis_inspect 验证 — `docs/运维-安装与排障.md` — occupant 含 mindmap order 5 active
- [x] T011 build 并重源 `lib/client.js` 最新 — `build.mjs` — `node build.mjs` 成功、bundle 含新代码
- [x] T012 安装验收结论汇总写入 implementation.md — `.workflow-lite/.../out/implementation.md` — 有验收标准如何验证
