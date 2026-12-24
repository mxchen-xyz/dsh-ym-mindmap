# 一致性分析：dsh-ym-mindmap 功能缺口收敛

对照 spec.md（21 条 FR）+ tasks.md（24 条，全 [x]）+ implementation.md。

## 需求覆盖表

| FR | 需求要点 | 任务 | 状态 |
|---|---|---|---|
| FR-1 | 右键菜单 5 项（child/sib/rename/del/fold）真生效 | T007 | 覆盖 |
| FR-2 | 键盘 Tab/Enter/Ctrl+Enter/F2/Delete/Ctrl+Z | T008 | 覆盖 |
| FR-3 | 拖拽换父级 + 防拖到后代 | T009 | 覆盖 |
| FR-4 | 撤销/重做 ≥20 步 | T002,T010 | 覆盖 |
| FR-5 | 改树 → POST /save 写回 mindmap.md | T006 | 覆盖 |
| FR-6 | 子导图点击前往（GET /map） | T013 | 覆盖 |
| FR-7 | 多级面包屑可点回退+判重 | T014 | 覆盖 |
| FR-8 | 会话卡片 → uiWorkspace.openSession | T015 | 覆盖 |
| FR-9 | 「正在做什么」→ /session-activity | T016 | 覆盖 |
| FR-10 | 会话 4 态判定 | T004,T017 | 覆盖 |
| FR-11 | 状态变化自动更新（5s 轮询） | T018 | 覆盖 |
| FR-12 | 挂文档（/list 或 URL） | T019 | 覆盖 |
| FR-13 | 绑会话（sessionIds 选） | T019 | 覆盖 |
| FR-14 | 解绑 → 回普通节点 | T019 | 覆盖 |
| FR-15 | 拖 .md 进节点 → docRef=local | T020 | 覆盖 |
| FR-16 | POST /bind-session 路由 | T021 | 覆盖 |
| FR-17 | 空状态「从对话生成」有响应 | T012 | 覆盖 |
| FR-18 | 客户端 URL 只 http(s) | T012/T013(代码) | 覆盖 |
| FR-19 | 本地文档丢失 → 友好提示 | T012 | 覆盖 |
| FR-20 | 折叠/展开可见控制（−/＋） | T011 | 覆盖 |
| FR-21 | 清理死代码 21 文件 + maps 未用函数 | T022 | 覆盖 |

## 差距清单

- 无阻塞差距：21/21 FR 有对应任务与实现；tasks 24/24 [x]；`node tests/run-all.cjs` 9/9 通过；node --check 全过；node build.mjs 成功。
- 非阻塞：UI 接线用 wiring.test 源码断言 + 纯函数单测证明，未做浏览器实机点验（本环境无浏览器自动化）。
- 支撑改动（都在 spec 范围内，非加需求）：markdown.js parseMarkdown 稳定 node id（FR-16 按 nodeId 定位需要）；workspace.js memberSessions 补 pending/lastAgentError（FR-10 4 态需要）；index.js 把 ctx.uiWorkspace 传进 view（FR-8 需要）。
- 未发现超出 spec 的改动；未改 spec 需求。

VERDICT: pass
