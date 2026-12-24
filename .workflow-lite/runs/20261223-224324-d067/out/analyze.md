# 一致性分析：spec.md ↔ tasks.md ↔ implementation.md

第 2 轮（converge 之后复核）。对照 spec 18 条 FR 逐条看覆盖与越界。

## 需求覆盖表

| FR | 对应任务 | 状态 |
|---|---|---|
| FR-1 入口 conversation.view | T024 | ✅ 注册参数 id mindmap / order 5 / label 函数（假 ctx 验过） |
| FR-2 工作区级唯一 | T010,T014 | ✅ .dsh/mindmap.md，workspaceRegistry |
| FR-3 空状态→新建 | T014,T033 | ✅ /new + EmptyState |
| FR-4 Markdown 唯一真相 | T009,T017 | ✅ 往返单测过 |
| FR-5 mind-elixir 画布 | T026 | ✅ 本轮回补 theme/direction + bindCanvasEvents |
| FR-6 本地文档缩略卡片 | T028 | ✅ docThumbHtml |
| FR-7 在线文档 window.open | T028→actions | ✅ 本轮：isHttpUrl + openUrl（_blank noopener） |
| FR-8 本地文档弹窗 | T034 | ✅ 本轮：openDocModal/saveDocModal → docraw/save |
| FR-9 会话 openSession | T029→actions | ✅ 本轮：actions.openSession → uiWorkspace.openSession |
| FR-10 会话状态映射 | T037 | ✅ stateOf 4 态 + archived |
| FR-11 子导图 + 面包屑 | T030,T032 | ✅ 本轮：clickAction gotoMap + loadChildMap + mapMissingNotice |
| FR-12 唯一右键菜单 | T031 | ✅ 本轮：runMenuItem 分发 11 项 |
| FR-13 XMind 逻辑图视觉 | — | ✅ 本轮：xmindTheme.js（根蓝块 / palette / 细线 / 全向右） |
| FR-14 Host 路由 | T014,T019 | ✅ routes.test 9 条 + 404 |
| FR-15 模型工具 | T015 | ✅ tools.test |
| FR-16 绑定/解绑 | T015 | ✅ bind/unbind + 互斥（stripRefMarkers） |
| FR-17 目录结构 | T001–T007 | ✅ 与目录规范一致 |
| FR-18 安全 confine/url/escapeHtml | T008,T018 | ✅ 本轮：客户端 isHttpUrl 补上 |

## 差距清单

第 1 轮的 7 条差距（G1–G7）全部已在 converge 第 1 轮关闭（见 fix-notes.md）：
- G1/G2/G3/G4/G5/G6/G7 → 均已修并在 `tests/actions.test.cjs` 验证。

本轮复核未发现新的 spec 未覆盖项、未发现超出 spec 的改动。
遗留（不算差距，spec/sop 已注明）：真机 install_bundle 待用户确认；浏览器里跑 mind-elixir 手动验证未做。

VERDICT: pass
