# dsh-ym-mindmap UI 验收缺陷修复 · 实现计划（plan）

> 依据 `out/spec.md`（FR-1~FR-8）· 第 1 轮

## 技术选型与理由

- 继续用 React `createElement` + 既有自绘画布（不改框架，不引新依赖）。改动全在现有文件内最小 diff。
- 改名框定位：改用画布内绝对定位（用 `pos[renaming.id]` + world 坐标），不依赖 `getBoundingClientRect`；
  退路：rect 定位到节点旁。取舍：坐标定位跟随缩放/平移天然一致；rect 更精确但要监听 resize。
- 全选：`ref` + `useEffect` 里 `el.focus(); el.select()`（不用 `autoFocus` 的回调，保证每次弹出都选中）。
- 子图保存：沿用 `/save` 的语义扩一个可选 `mapId` 参数（`POST /save` body 带 mapId → 写 `.dsh/mindmaps/<mapId>.md`），
  **不改既有调用**（没 mapId 时行为不变）。原因：新增路由会让 host 路由表 + 前端 fetch 都要改两处；加可选字段兼容面最小。
- D-04/D-05：先读代码定位根因（见下），修好后再 CUA 复验。
- 测试：沿用 `node tests/run-all.cjs`（node:assert 单测，无框架）。

## 根因假设（implement 时以实际验证为准）

- D-04 折叠：`hasKids = isFolded(node) || (node.children ?? []).length > 0` 取的是 `flat` 里的 node，理论有 kids → 应出 − span。
  待验：`.md-node` 的 `overflow`/`position` 是否裁掉 `left:-20px` 的圆钮；或 `data-fold` 被 dangerouslySetInnerHTML 的流程吃掉。
  修法方向：让 − 钮默认可见（opacity 规则与 `.plus` 一样 hover 时显示）、确认点击分流走 `closest('[data-fold]')`。
- D-05 右键：`onContextMenu` 挂在 `.canvas` 上，`e.target.closest('.md-node')` 正常应命中。
  待验：`window.innerHeight - 380` 可能为负 → 菜单渲染但跑到屏外（a11y 树看不到）。
  修法方向：`Math.max(0, Math.min(...))` 夹住；或改用鼠标点坐标（clientX/clientY）+ clamp。
- D-03/F2：`doRename` 用的是 `n.text`（parse 后是裸文字），但显示层 `nodeHtml` 加序号 → 需确认是否 `n.text` 已含「1. 」。
  implement 时回归确认。

## 改动模块与文件

| 文件 | 改动 | 对应 FR |
|---|---|---|
| `src/client/components/MindMapView.jsx` | 改名框定位（D-01）/ 全选（D-02）/ F2 裸文本（D-03）/ 折叠按钮（D-04）/ 右键菜单（D-05）/ 子图保存调用（D-06） | FR-1~FR-6 |
| `src/client/styles/preview-port.css` | `collapse` 可见性（若有）、`ctxmenu` 定位兜底 | FR-4/5 |
| `src/host/routes.js` | `/save` 支持可选 `mapId`（写 `.dsh/mindmaps/<mapId>.md`） | FR-6 |
| `src/host/maps.js` | 新增 `writeChildMap(workspace, mapId, markdown)` 之类 | FR-6 |
| `tests/*.test.cjs` | 新增/扩充回归断言（改名、折叠、右键、子图保存） | NFR-2 |

## 接口与数据变化

- 无破坏性公共接口变更。`mindmap_*` 7 个 host 工具、既有路由路径与返回不变。
- `POST /dsh-ym-mindmap/save` body 新增可选 `mapId`：有 → 写 `<ws>/.dsh/mindmaps/<mapId>.md`（safeMapId 校验，防穿越）；无 → 原行为写 `.dsh/mindmap.md`。
- 数据模型不变（node id/text/markers/children/docRef/sessionRef/mapRef）。
- 现有单测契约保持：treeOps 纯函数不可变；wiring 断言不含 `ctx.uiWorkspace` 等。

## 验证方式

1. `node build.mjs` → `lib/client.js` 生成；`node tests/run-all.cjs` 9 个测试文件全绿。
2. 新增覆盖 D-01~D-06 的回归断言（含 `/save?mapId` 写子图文件）。
3. CUA 复验：D-01 改名框不遮 tab、D-02 全选、D-03 F2 裸文本、D-04 折叠可点、D-05 右键出菜单、D-06 子图改动写回 retr.md。
4. 待补测：EDIT-08/12/14、DOC-01/02、SESS-01、MAP-06 逐项给 PASS/FAIL。
5. 按 `docs/运维-安装与排障.md`：build → tests → `plugin_manager set_plugin enabled:true` → cordis_inspect client Slots
   `conversation.view` occupant 含 `{id:"mindmap", order:5, active:true}`；host 7 工具在。
