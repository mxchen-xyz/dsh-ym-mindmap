# 实现计划：dsh-ym-mindmap

依据 `out/spec.md`（57 行）与 `docs/SOP-dsh-ym-mindmap.md`（最终 v5）、`docs/目录规范-dsh-ym-mindmap.md`。

## 技术选型与理由

- **DSH 插件（Web）**：包根薄入口 `index.js`（Host `export function apply(ctx, config){}`）+ `client.js`（`window.__ModuleLoader__.load({id, factory})`，只在 `lib/client.js` 构建产物里）。
- **Markdown 为唯一真相**（继承 TheycallmeXH）：`parseMarkdown`/`renderMarkdown`/`declaresMindmap` + `%%…%%` 记号，一个工作区一张 `<workspace.path>/.dsh/mindmap.md`。
- **mind-elixir 作画布内核**（继承 mindmap-live）：`build.mjs` 把 `mind-elixir` dist ESM 改 CJS 内联进 `lib/client.js`（DSH client bundle 不能运行期 import npm）；不传 `overflowHidden`。
- **入口 `conversation.view` slot**：id `mindmap`、order 5、label 函数 → 对话右边第一个。
- **自写菜单/面包屑/空状态**：只留右键上下文菜单（不含浮动条）；`CrumbBar` 可点；`EmptyState`。
- **不做 projection / 会话扫描 / 在线抓取**（SOP §12）。
- 取舍：React 组件用 `React.createElement` 手写（不引 JSX 构建链）；`ctx.effect`/`ctx.on` 都返回 cleanup。

## 改动模块与文件

- `package.json`（name `dsh-ym-mindmap`、exports 四项、files 含 src/lib、dsh.bundle.patch、dsh.client）
- `cordis.patch.yml`（仅 `insert: [{id: dsh-ym-mindmap, name: dsh-ym-mindmap}]`）
- `index.js`、`client.js`（薄入口）、`build.mjs`
- `src/host/`: `index.js` `routes.js` `markdown.js` `workspace.js` `docs.js` `sessionActivity.js` `maps.js` `tools.js` `confine.js` `state/config.js`
- `src/client/`: `index.js` `slots/conversationView.js` `components/{MindElixirCanvas,MindMapView,DocThumb,SessionCard,MapCard,ContextMenu,CrumbBar,EmptyState,DocEditorModal,DocPicker,StatusBadgeOverlay}.jsx` `hooks/*` `lib/*` `styles/*`
- `src/shared/{types,constants}.js`、`locale/{en,zh}.json`、`docs/DETAIL.md`、`icon.svg`、`lib/client.js`、`tests/*.test.cjs`、`README.md`

## 接口与数据变化（均为新增，不改既有公共接口）

- 路由前缀 `/dsh-ym-mindmap`：`health` `workspaces` `workspace` `save` `sessions` `session-activity` `docraw` `docraw/save` `list` `thumb`（GET/POST 按 SOP §6）。
- 工具：`mindmap_doc_list` `mindmap_doc_bind` `mindmap_doc_unbind` `mindmap_session_bind` `mindmap_session_unbind`（`ctx.tools.register(defineTool)`）。
- 数据：`MMNode{id,text,note,markers,children,docRef?,sessionRef?,mapRef?}`；`%%doc:file:` / `%%doc:url:` / `%%session:` / `%%map:` / `%%map-summary:"…"%%` 记号。
- 无破坏性公共接口改动（全部新建文件，不改上游任何文件）。

## 验证方式

- `node --check` 全文件；`node tests/*.test.cjs`（markdown 往返、confine、escapeHtml、状态映射、路由 handler、工具注册）。
- 关键单测：parse↔render 往返保留 `%%…%%`；`%%doc:`/`%%session:`/`%%map:` 解析；越界/非 http(s)/`<script>` 拒绝。
- 手动对照 `preview/shot-*.png` 的 9 个状态；`plugin_manager install_bundle` 属用户确认后步骤（本计划不执行安装）。
- 验收标准：见 spec.md 每条 FR 的「验收标准怎么验证」。

## 约定（constitution）

- 文档与说明用中文；每份产出写明验收标准怎么验证。
- 一次只做 spec.md 范围内的事；不改公共接口，非改不可须在此写明原因（本次无）。
- 测试：`tests/*.test.cjs`，`node tests/x.test.cjs`；代码风格按目录规范（PascalCase 组件、use 前缀 hook、camelCase service）。
