# 任务清单：dsh-ym-mindmap

总任务数：42

## 阶段 A · 骨架与清单

- [x] T001 建 package.json（name dsh-ym-mindmap、exports 四项、files 含 src/lib、dsh.bundle.patch、dsh.client 注入 conversation） — package.json — `node -e require` 可读，字段齐全
- [x] T002 写 cordis.patch.yml（仅 insert: id/name dsh-ym-mindmap） — cordis.patch.yml — 仅一行 insert
- [x] T003 写薄入口 index.js（export {apply,inject} from './src/host/index.js'）与 client.js — index.js, client.js — `node --check` 通过
- [x] T004 写 locale/en.json、locale/zh.json（meta.title / meta.description + 视图 tab 名） — locale/ — 两文件 JSON 合法、en 首字母大写
- [x] T005 画 icon.svg 与 docs/DETAIL.md（插件详情） — icon.svg, docs/DETAIL.md — 文件存在且非空
- [x] T006 [P] 写 src/shared/constants.js（BASE='/dsh-ym-mindmap'、MAX_SAVE_BYTES=2MB、MARKER 等）与 types.js（MMNode/DocRef/SessionRef/MapRef） — src/shared/ — 可被 host 引用
- [x] T007 写 README.md（安装/功能/验收方式） — README.md — 存在

## 阶段 B · Host 纯逻辑（可单测）

- [x] T008 [P] 写 src/host/confine.js（confine(root,path)：越界拒、.md/.markdown 限、2MB 限） — src/host/confine.js — 越界用例返回 null
- [x] T009 [P] 写 src/host/markdown.js（parseMarkdown/renderMarkdown/declaresMindmap/looksLikeMindmap/countNodes/treeDepth + `%%doc:` `%%session:` `%%map:` 记号） — src/host/markdown.js — 往返单测通过
- [x] T010 [P] 写 src/host/workspace.js（用 ctx.workspaceRegistry：workspaces / workspace 读 .dsh/mindmap.md + 成员会话 / sessions） — src/host/workspace.js — 返回形状符合 SOP §6
- [x] T011 [P] 写 src/host/docs.js（docraw 读/写、thumb、list；workspaceRegistry 定位） — src/host/docs.js — 读写单测通过
- [x] T012 [P] 写 src/host/sessionActivity.js（activityOf：读事件尾 → 一句「正在做什么」，try/catch 降级） — src/host/sessionActivity.js — 异常返回空摘要
- [x] T013 [P] 写 src/host/maps.js（mapRef/%%map:%% 读、.dsh/mindmaps/<id>.md、summary 缓存） — src/host/maps.js — mapId 不存在 → 只读提示
- [x] T014 写 src/host/routes.js（/dsh-ym-mindmap 前缀：health/workspaces/workspace/save/sessions/session-activity/docraw/docraw/save/list/thumb） — src/host/routes.js — 每条路由 handler 有单测
- [x] T015 写 src/host/tools.js（mindmap_doc_list/doc_bind/doc_unbind/session_bind/session_unbind + map 相关） — src/host/tools.js — 注册表可列名
- [x] T016 写 src/host/state/config.js + src/host/index.js（apply：注册路由+工具，ctx.effect cleanup） — src/host/ — apply 返回 cleanup

## 阶段 C · Host 测试

- [x] T017 写 tests/markdown.test.cjs（往返、记号保真、doc/session/map 解析） — tests/markdown.test.cjs — `node tests/markdown.test.cjs` 通过
- [x] T018 写 tests/confine.test.cjs（越界拒 / http(s) 校验 / escapeHtml） — tests/confine.test.cjs — 通过
- [x] T019 写 tests/routes.test.cjs（用假 ctx 调 handler） — tests/routes.test.cjs — 通过
- [x] T020 跑 `node --check` 全文件 + 三段测试，贴关键结果 — — 全绿

## 阶段 D · Client（组件与渲染）

- [x] T021 写 build.mjs（内联 mind-elixir → lib/client.js，`window.__ModuleLoader__.load`） — build.mjs — `node build.mjs` 产出 lib/client.js
- [x] T022 [P] 写 src/client/lib/escapeHtml.js、docThumb.js、activity.js、mdRender.js — src/client/lib/ — escapeHtml 单测在 tests 里通过
- [x] T023 [P] 写 src/client/lib/mindElixirLoader.js（拿 window 上的 MindElixir） — src/client/lib/mindElixirLoader.js — 可 require
- [x] T024 写 src/client/slots/conversationView.js（conversation.view: id 'mindmap', order 5, label 函数） — src/client/slots/conversationView.js — 注册参数断言通过
- [x] T025 写 src/client/index.js（装配 slots / locale / styles） — src/client/index.js — `node --check` 通过
- [x] T026 写 src/client/components/MindElixirCanvas.jsx（boot/bind/adopt、scaleFit、不传 overflowHidden、usableTheme） — src/client/components/MindElixirCanvas.jsx — node --check 通过
- [x] T027 写 MindMapView.jsx（读 workspace 导图、空状态、重读、面包屑） — src/client/components/MindMapView.jsx — 同上
- [x] T028 [P] 写 DocThumb.jsx（文档缩略卡片：标题+前几行+MD·本地/↗在线，dangerouslySetInnerHTML+escapeHtml） — src/client/components/DocThumb.jsx — 同上
- [x] T029 [P] 写 SessionCard.jsx（标题+状态点+正在做什么） — src/client/components/SessionCard.jsx — 同上
- [x] T030 [P] 写 MapCard.jsx（缩略图+标题+模型总结+子导图徽标） — src/client/components/MapCard.jsx — 同上
- [x] T031 写 ContextMenu.jsx（唯一右键菜单：＋子节点/＋同级/改名/删除/折叠/挂文档…/绑会话… + kind 专项） — src/client/components/ContextMenu.jsx — 同上
- [x] T032 写 CrumbBar.jsx（面包屑：可点回退） — src/client/components/CrumbBar.jsx — 同上
- [x] T033 写 EmptyState.jsx（空状态 + ＋新建思维导图 → 新主题） — src/client/components/EmptyState.jsx — 同上
- [x] T034 写 DocEditorModal.jsx（预览/编辑 分段、默认预览、保存写回 docraw/save） — src/client/components/DocEditorModal.jsx — 同上
- [x] T035 写 DocPicker.jsx 与 StatusBadgeOverlay.jsx — src/client/components/ — 同上
- [x] T036 写 hooks（useMindElixir/useDocRefs/useDocEditor/useSessionStatus/useMapNav）与 styles/{mindmap,thumb}.css — src/client/hooks, styles — 文件齐、node --check 通过
- [x] T037 写 tests/client.test.cjs（escapeHtml、状态映射、mdRender 关键分支） — tests/client.test.cjs — 通过

## 阶段 E · 收尾

- [x] T038 写 docs/DETAIL.md 补充 + 复核 locale 两语 — docs/DETAIL.md — 存在、字段齐全
- [x] T039 写 tests/regression.test.cjs（%%fold%%/%%left%%/%%red%%/%%#hex%%/%%callout%% 读写无损 + i18n） — tests/regression.test.cjs — 通过
- [x] T040 跑全量 `node --check` + 所有 tests，记录结果 — — 全绿
- [x] T041 对照 spec.md 每条 FR 勾状态，写 implementation.md — out/implementation.md — ≤80 行
- [x] T042 复查：无超出 spec 的改动，遗留问题登记 — — 通过
