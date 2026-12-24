# dsh-ym-mindmap 项目目录规范（v5 · 已实现）

> 配套 [SOP-dsh-ym-mindmap.md](./SOP-dsh-ym-mindmap.md)（最终版 v5）。**2026-12-24 已按此实现**，§2 是仓库里的实际骨架。
> 依据：DSH 官方 `dsh-doc`（插件入口硬性要求）+ `ds-plugin-structure`（React 风格分层）。

## 1. 总则（三条）

1. **官方入口留根，业务代码全进 `src/`。** `index.js` / `client.js` 是薄入口，不做业务。
2. **一文件一职责。** tool / slot / service / 常量 各自独立文件。
3. **分类标准不混用。** `src/client/components/` 只放纯展示组件；tool 定义放 `src/host/tools.js`；共享的进 `src/shared/`。

## 2. 目录骨架（实际 · 2026-12-24）

```
dsh-ym-mindmap/
├── package.json
├── cordis.patch.yml
├── index.js                     # 薄入口 (Host) → src/host/index.js
├── client.js                    # 薄入口 (Web UI) → lib/client.js
├── build.mjs                    # 构建：src/client + src/shared + locale + css + mind-elixir → lib/client.js
├── icon.svg · LICENSE · README.md
├── src/
│   ├── host/
│   │   ├── index.js             # apply：webServer 路由 + tools 注册
│   │   ├── routes.js            # prefix /dsh-ym-mindmap（18 条）
│   │   ├── markdown.js          # md ⇄ tree
│   │   ├── workspace.js         # workspaceRegistry 读写（workspaces / workspace / sessions）
│   │   ├── docs.js              # docraw 读/写、thumb、list
│   │   ├── docSummary.js        # 文档 / URL 的 AI 缩略图（模型不可用 → 本地兜底）
│   │   ├── sessionActivity.js   # activityOf → 「正在做什么」一句摘要
│   │   ├── sessionTranscript.js # 会话消息转录（GET /session-messages）
│   │   ├── maps.js              # 子导图：.dsh/mindmaps/<mapId>.md、模型总结
│   │   ├── officePreview.js     # Excel / Word → JSON（python）
│   │   ├── exportHtml.js        # 导出只读 HTML 工程（zip）
│   │   ├── exportViewer.js      # 导出 viewer 的 js / css（内联 escapeHtml / mdRender / layout）
│   │   ├── zip.js               # store zip writer
│   │   ├── tools.js             # 15 个 mindmap_* 工具
│   │   ├── confine.js
│   │   └── state/config.js
│   ├── client/
│   │   ├── index.js             # slots / locale / styles 装配
│   │   ├── slots/conversationView.js     # conversation.view tab（id mindmap, order 5）
│   │   ├── components/MindMapView.jsx    # 主组件（Canvas + 所有 Modal / ContextMenu）
│   │   ├── lib/{mindmapModel,layout,treeOps,history,shortcuts,sessionState,mdRender,escapeHtml}.js
│   │   └── styles/{mindmap.css,preview-port.css}
│   └── shared/{constants,types,filekinds}.js
├── locale/{en,zh}.json
├── lib/client.js                # 构建产物（内联 mind-elixir）
├── tests/                       # 12 个 *.test.cjs + run-all.cjs
├── docs/                        # 见 docs/README.md（含 示例文件/）
└── preview/                     # HTML mock + 截图
```

### 2.1 与设计稿的差别（实现落地时合并/新增的）

- 设计稿里列的 `DocThumb / SessionCard / MapCard / CrumbBar / EmptyState / ContextMenu / DocEditorModal / DocPicker / StatusBadgeOverlay` 等组件，**实现里并进了 `MindMapView.jsx`**（`ContextMenuView` / `BindDocPanel` / `BindSessionPanel` / `DocModalView` / `SessionModalView` / `FilePreviewModal`）；文档卡/会话卡/子图卡是 `mindmapModel.nodeHtml` 生成的 HTML，不是单独 JSX 文件。
- 没有 `hooks/` 与 `features/` 目录：状态都在 `MindMapView` 里（`useState` / `useEffect` / `useLayoutEffect`），纯函数在 `src/client/lib/`。
- 新增（设计稿之后）：`layout.js`（纯函数布局 + `issues` 间距检测）、`treeOps.js`（节点级原子操作，UI 与 `mindmap_node` 工具共用）、`history.js`（撤销栈）、`shortcuts.js`、`sessionState.js`、`filekinds.js`；host 侧 `officePreview.js`、`exportHtml.js`、`exportViewer.js`、`zip.js`、`docSummary.js`、`sessionTranscript.js`。
- 样式实际叫 `mindmap.css` + `preview-port.css`（没有 `thumb.css`）。
- 没有 `mindElixirLoader` / `docThumb` / `activity` 这些 client lib 文件（缩略图走 `/thumb`，活动走 `/session-activity`）。

## 3. 硬性规则（不可破）

| 规则 | 说明 |
|---|---|
| 官方必需位置 | `package.json` / `cordis.patch.yml` / `locale/` / `docs/` / `icon.svg` 在**包根**，不能挪 |
| exports 必须保留 | `"."`、`"./client"`、`"./locale/*.json"`、`"./icon"` |
| files 必须覆盖 | 入口 JS、`src/**`、`cordis.patch.yml`、`locale/*.json`、`docs`、`icon`（+ `lib/`） |
| `cordis.patch.yml` | 只写 `insert: [{id, name}]` 一行，不写业务 |
| Host 导出形态 | `export function apply(ctx, config){}` |
| Client 导出形态 | `window.__ModuleLoader__.load({id, factory(require){…}})` —— 只在打包产物 |
| 资源注册 | 全部走 `ctx.effect` / `ctx.on`，并返回 cleanup |
| locale | `en.json` 必写 `meta.title` / `meta.description`（英文句首大写），zh 同 |
| 不手写 profile | 用 `plugin_manager` `install_bundle` / `set_plugin` |
| 不在包根散落临时文件 | 临时物放 `src/` 对应目录 / `_legacy/` |

## 4. 命名约定

| 类别 | 约定 | 示例 |
|---|---|---|
| 组件文件 | PascalCase | `MindMapView.jsx` |
| lib 纯函数 | camelCase | `mindmapModel.js`, `treeOps.js` |
| tool/service/slot | camelCase | `docs.js`, `conversationView.js` |
| 目录 | 小写 | `src/client/components/` |

## 5. 与「模板做法」的差异说明

- 官方模板把 `client.js` 写成 `window.__ModuleLoader__.load(...)`。本设计**保留**这一点，但把**源码**放到 `src/client/`，`build.mjs` 生成 `lib/client.js`，根 `client.js` 做薄转发（`exports["./client"]` 指向 `lib/client.js`）。
- `build.mjs` 负责把 `mind-elixir`（ESM）`export {…}` 改 `module.exports` 后内联（参考 mindmap-live 的 `build.mjs`）。
- 组件是手写 `React.createElement`（`h`）而不是 JSX 编译链；`tests/helpers-load-jsx.cjs` 用简单转译给测试加载 `MindMapView.jsx`。

## 6. 每层的「放哪儿」决策表

| 你想放的东西 | 放哪 |
|---|---|
| 工具定义（defineTool） | `src/host/tools.js` |
| 路由处理 | `src/host/routes.js` + `docs.js` / `workspace.js` / `maps.js` |
| 共享常量、文件类型 | `src/shared/constants.js`、`src/shared/filekinds.js` |
| 纯展示组件 / 弹窗 / 菜单 | `src/client/components/MindMapView.jsx`（导出 `ContextMenuView` 等） |
| slot 注册 | `src/client/slots/conversationView.js` |
| 布局 | `src/client/lib/layout.js`（`computeLayout` / `gapOf` / `issues`） |
| 节点级操作 | `src/client/lib/treeOps.js`（UI 和 `mindmap_node` 共用） |
| 导出 HTML 工程 | `src/host/exportHtml.js` + `exportViewer.js` + `zip.js` |
| 测试 | `tests/`（`.test.cjs`，`node tests/run-all.cjs` 跑 12 个） |
