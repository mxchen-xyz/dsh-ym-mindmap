# 设计：节点新增 drawio 节点（挂载 / 新建 / 右侧编辑）

> 状态：**设计稿（待确认）** · 2026-12-30
> 涉及：`dsh-ym-mindmap`（我们） + `dsh-drawio-chat@0.4.0`（已装）+ `dsh-better-sidebar@0.36.0`（已装）
> 一句话：**不新增第五种节点类型**，沿用现有「文档节点（docRef）」当 drawio 的载体，补上 `.drawio` 的文件类型识别、新建、右侧打开走 draw.io 画布、编辑/预览；再由 AI 工具补齐读写。

---

## 1. 现状（事实，先对齐）

| 事实 | 依据 |
|---|---|
| 节点只有 3 种引用：`docRef`（文档）、`sessionRef`（会话）、`mapRef`（子导图），**互斥** | `src/host/markdown.js` `refsFromMarkers` |
| `docRef.kind` 只有 `local`（工作区相对路径）/ `url` | 同上 |
| 文件类型由**扩展名**推：`fileKindOf(path)` → `md / text / image / excel / pdf / word`，**不含 .drawio** | `src/shared/filekinds.js` |
| 本地文件节点目前点开分两路：`md` → 自家 `DocModalView`（预览/编辑）；其它（image/excel/pdf/word/txt）→ 先 `openFileFloat(path)` = `sidebarRight.openResource('dsh-resource://file/session/<sid>/<abs>')`，失败回落自家 `FilePreviewModal` | `MindMapView.jsx` `onCanvasClick` / `openNonMdPreview` |
| 已装的 `dsh-drawio-chat@0.4.0`：提供 `drawio_create / drawio_read / drawio_apply / drawio_undo / drawio_template / drawio_reference` 六个**模型工具**；它在 `sidebar.right.pane.tab` 注册了原生 tab `dsh-drawio-chat/viewer`（kind `drawio-chat-diagram`，patterns `dsh-resource://file/**/*.drawio` + `*.drawio`），并在 `betterSidebar` 里注册了 `.drawio` 的文件 viewer。**右侧 tab 目前是只读查看（viewer-static iframe）+ 下载 + 导出 SVG/PNG + 在浏览器打开 draw.io**，没有内嵌编辑器 | `node_modules/dsh-drawio-chat/lib/{index.js,client.js}` |
| 已装 `dsh-better-sidebar@0.36.0`：右侧栏 + 底部工作台；`ctx.betterSidebar.registerFileViewer(descriptor)`（`id/title/exts/priority/fetchStrategy/component`，`fsRead` 会把文件文本作 `content` 传给组件）；`registerFileAction` 等 7 个钩子；有 `.drawio` 的「另一个原生 tab 抢走」说明 | `node_modules/dsh-better-sidebar/lib/client.js` |
| **外网 draw.io 都能用**：`viewer.diagrams.net`（只读渲染，`js/viewer-static.min.js` + `mxgraph`）、`app.diagrams.net`（完整编辑器，可 `embed=1` iframe 或 `#R<压缩xml>` 传内容） | `dsh-drawio-chat` 的 `VIEWER_ORIGIN`/`EDITOR_ORIGIN`/`editorUrl()` |

> 结论：所谓「drawio 节点」= **文档节点里 `fileKindOf(path) === 'drawio'` 的那种**。数据层几乎零改动（还是 `%%doc:file:diagrams/xx.drawio%%`），主要工作在文件类型识别 + 打开策略 + 新建入口 + 右侧编辑器。

---

## 2. 方案总览（推荐 = 方案 A「复用文档节点 + 自定义文件类型」）

```
思维导图节点（docRef = {kind:'local', path:'diagrams/xxx.drawio'})
        │  fileKindOf → 'drawio'
        ├─ 卡片：🧭 图标 + 文件名/自定义标题 + 「DRAWIO · 本地」徽标 + 自定义预览或「点击编辑」
        ├─ 单击 / 右键「打开」→ 右侧
        │     ① 若装了 dsh-drawio-chat：开它注册的原生 tab（只读看图，能导出/在浏览器打开）
        │     ② 点「编辑」→ 右侧编辑器（见 §3）
        └─ 右键「更换文档…」/「解绑文档」（沿用上一轮的 docRef 元数据能力）
```

### 2.1 文件类型（最小改动）

- `src/shared/filekinds.js`：加 `DRAWIO_EXT = /\.drawio$/i`，`fileKindOf()` 返回 `'drawio'`，`FILE_KIND_LABEL.drawio='Drawio'`（徽标建议 `DRAWIO`）、`FILE_KIND_ICON.drawio='🧭'`（或 📐）。
- 服务端文件白名单：`src/host/docs.js` 的 `isListableFile`、`NEW_DOC_EXT`、`KIND_EXT`、`KIND_LABEL`、`kindOfExt` 加 `drawio`；`/docraw/new` 新建 kind `'drawio'` → 写入一份最小合法 `.drawio`（`<mxfile><diagram><mxGraphModel><root>…</root></mxGraphModel></diagram></mxfile>`，带一个空白页）。
- 挂文件面板 `NEW_KINDS` 加 `{ id:'drawio', ico:'🧭', name:'Draw.io 图表', desc:'建空图并可编辑', ext:'.drawio' }`。
- `mindmap_doc_bind` / AI 工具：不用改 —— 它按 path 识别，`.drawio` 自然进 `docRef`。

### 2.2 节点卡片表现

用 `nodeHtml` 的 doc 分支：`isMedia`（非 md 本地文件）都能用 `docRef.preview`（上一轮已做）。默认预览文案：`Drawio · 点击编辑`（像 Excel/PDF 那样）。

### 2.3 新建入口（两种）

1. **右键普通节点 → 挂载组「新建子导图」旁边加「新建 Drawio」**（或放「挂文件…」面板里的「＋ 新建文件」菜单，加 Drawio 类型）：选 `drawio` → 弹一个路径输入（默认 `diagrams/<节点名>.drawio`，可改）→ `POST /docraw/new {kind:'drawio'}` → 自动 `bindDocLocal` 到该节点 → 立即在右侧打开编辑器。
2. 面板里的通用路径：`挂文件…` → `＋ 新建文件 ▾` → 选「Draw.io 图表」→ 路径 → 创建并挂上（已有入口，只需加类型）。

### 2.4 打开 / 编辑（右侧）

- **点卡片**（或右键「打开」）：
  - 优先让 `dsh-drawio-chat` 的原生 tab 接手：`sidebarRight.openResource('dsh-resource://file/session/<sid>/<abs>')`（它已有 `*.drawio` pattern 抢了这个地址）。这是只读看图 + 导出。
  - **「编辑」入口**（必须新增）：
    - 方案 A1（推荐，内嵌）：右侧打开一个**可编辑的 draw.io 嵌入页**：`iframe src="https://app.diagrams.net/?embed=1&ui=min&spin=0&proto=json"`，用 postMessage 协议（`init` → `load` 传 xml；监听 `autosave`/`save` 事件拿回 xml → `POST /docraw/save` 写回工作区文件）。
      - 注意：`app.diagrams.net` 需要联网；内网/断网时降级：本地文本编辑器（see B）或提示。
    - 方案 A2（最简、零依赖）：像 `.txt` 那样走 `betterSidebar` 的文本编辑器（原始 XML 可改，保存由 better-sidebar 负责）——但现在 better-sidebar 的 `.drawio` 默认是 `drawio-chat` 的 canvas viewer（只读），要切回文本得用户手动在 header 下拉切「代码」。
  - 无外网/不想用 embed：给一个「用系统 draw.io 打开」按钮（下载 / 用 `file://` 或系统关联）。
- **编辑回写**：`POST /docraw/save` 目前只允许 `.md/.markdown`（`confine.isDocPath`）。要放宽一条：新增 `isEditableTextPath`（`.md/.markdown/.drawio`）或专门 `/docraw/save?kind=drawio` 允许 `.drawio`（纯文本类型），并保留大小上限 `MAX_SAVE_BYTES`。
- **刷新**：`print` 回写后，画布上 node 卡片不受影响（文件内容变了但 title/preview 用自定义值）；用户可点⟳或自动 `reloadCurrent()`。

### 2.5 数据模型（无需新字段）

```md
### 架构图
%%doc:file:diagrams/架构图.drawio%%
%%doc-title:"系统架构图"%%      ← 复用上一轮可改标题
%%doc-preview:"Login → API → DB"%% ← 复用上一轮可改缩略预览
```

不做 `%%drawio:…%%` 新记号（会破坏互斥、老代码不认、工具 15 个全要改）。如果将来要「图内嵌预览强于文件路径」，加 `preview` 字段即可；不新开类型。

---

## 3. 细设计：右侧编辑器

```
右侧栏（sidebar.right）
┌──────────────────────────────────────────────────────────┐
│ 架构图.drawio  [只读·drawio-chat]   [编辑] [导出▾] [✕]    │
├──────────────────────────────────────────────────────────┤
│ [draw.io embed editor: app.diagrams.net/?embed=1&proto=json] │
│                                                            │
│   （postMessage 协议，load/save，自动写回）                 │
└──────────────────────────────────────────────────────────┘
```

- **互操作协议**（draw.io iframe embed，公开文档）：
  - 父 → 子：`{action:'load', xml:..., autosave:1}`（或 `init` 后按需 `load`）；
  - 子 → 父：`{event:'autosave', xml}` / `{event:'save', xml}` / `{event:'exit'}`；
  - 父侧 `window.addEventListener('message')`，校验 `e.origin === 'https://app.diagrams.net'` 再接受消息（不信任任意来源）。
- **落盘**：收到 `save`/`autosave` 后 300ms 防抖 → `POST /docraw/save {path:'diagrams/x.drawio', content:xml}`（或加 `kind`）。失败要 `notice` 提示并保留内存副本，能重试。
- **加载**：`GET /docraw?path=...` 现在只读 md → 扩一条 `GET /file-text?path=...`（或放宽 `readDocRaw` 支持 drawio，返回 `{ok:true,path,text,mtimeMs,size}`；`readDocRaw` 内部 `isDocPath` 改成 `isDocPath || isDrawioPath`）。读失败给空图模板并提示。
- **离线降级**：`app.diagrams.net` 不可达时 iframe 白屏 → `onerror`/超时 3s 检测 → 显示「无法加载 draw.io 编辑器」+「用文本编辑器改 XML」「下载文件」。
- **权限**：只允许工作区内 `.drawio` 路径（`confine`），保存大小上限沿用 2MB。

---

## 4. 工作量 & 改动清单

| 文件 | 改动 | 量 |
|---|---|---|
| `src/shared/filekinds.js` | 加 drawio 类型 | 3 行 |
| `src/host/docs.js` | 白名单 + `kindOfExt` + `newDoc` 生成最小 drawio | ~15 行 |
| `src/host/confine.js` | 放宽可读写文本到 `.drawio`（或新 `isEditableTextPath`） | ~6 行 |
| `src/host/routes.js` | `docraw/new` 放行 drawio；`docraw`/`docraw/save` 支持 drawio 文本；可选 `/file-text` | ~10 行 |
| `src/client/components/MindMapView.jsx` | ① `openNonMdPreview` 对 `drawio` 走「右侧：先 drawio-chat 再看，编辑进 embed」；② `FilePreviewModal` 加 drawio 分支（纯文本回退）；③ 面板 `NEW_KINDS` + 右键「新建 Drawio…」或菜单里快捷建；④ 编辑 iframe 组件（新组件 `DrawioEditorModal.jsx` 或右侧栏 tab） | ~120 行 |
| 新增 `src/client/components/DrawioEmbedEditor.jsx` | iframe + postMessage 协议 + 防抖保存 + 降级 | ~130 行 |
| `tests/` | filekinds drawio；newDoc drawio 合法；读写 drawio 往返；菜单/面板有入口；embed 协议 message 校验单测 | ~60 行 |

**可选择（推荐做）**：注册 `ctx.sidebarRightTabs.register({id:'dsh-ym-mindmap/drawio-editor', kind:'...', patterns:['dsh-resource://file/**/*.drawio']})` 或 `betterSidebar.registerFileAction`（“在 draw.io 中编辑”按钮），避免和 `dsh-drawio-chat` 的 tab 冲突 —— 也可以直接用 **drawio-chat 自己的 tab**，点「编辑」时切到 embed 编辑器 tab。两条路都可行，见 §5。

---

## 5. 两个关键取舍（需你拍板）

### Q1. 「编辑」放哪
- **① 在 drawio-chat 的只读 tab 上加一个「编辑」按钮** → 打开我们的 embed 编辑器 tab（或 modal）。（侵入最少：不改 drawio-chat 源码，只在我们插件里开新 tab？但按钮加在别人组件里做不到 —— 除非我们自己在右侧注册一个**自己的** drawio tab，取代/并存。）
- **② 我们自己注册一个右侧 tab（`sidebar.right.pane.tab` 或 `ctx.sidebarRightTabs`）`dsh-ym-mindmap/drawio-editor`**：点击节点 → `openResource`，这个 tab 里放「查看（viewer-static）+ 编辑（embed）」两态；**不依赖** drawio-chat 抢地址（pattern 优先级要处理：它已经是 `.drawio` 的 extension 级 claims；我们需要更高 priority 或只拿 `dsh-ym-mindmap` 自己的地址方案）。
- **③ 不加右侧 tab**，点节点 → 弹「编辑弹窗」里放 embed iframe（和 FilePreviewModal 一样）；右侧只做只读。

### Q2. 重启/刷新时怎么找回「正在编辑的图」
- 简单：每次点卡片 → `openResource` 打开（同地址去重已有）。
- 进阶：记住「上次编辑的节点」、编辑器未保存草稿提醒（离开前 autosave 已经写回，则无需）。

### Q3. 没有网络 / draw.io 不可达
- 建议默认「编辑器失败 → 提示 + 纯文本 XML 改 + 下载」。

---

## 6. 备选方案 B（不推荐，轻量但弱）

把 `.drawio` 当 `.txt` 一样的文本文件：`fileKindOf → 'drawio'`，点开走 better-sidebar 文本编辑器改 XML；不内嵌 draw.io。**不满足「在右侧编辑（图形化）」**，只当兜底。

## 7. 备选方案 C（最重）

新增第 4 种引用 `drawioRef` / 新记号 `%%drawio:<path>%%` + 自己的 viewer/editor 全套。**不建议**：破坏互斥模型、15 工具全要改、和 drawio-chat 重复造轮子。

---

## 8. 建议先做的 MVP（1 次迭代可交）

1. filekinds + docs 白名单 + `/docraw` `/docraw/save` 支持 `.drawio`（+ 复用一个 `newDoc` 最小模板）。
2. `挂文件…` 面板 `＋ 新建文件` 加 Drawio；右键「挂载」组加「新建 Drawio…」快捷入口（用 `POST /docraw/new` + `bindDocLocal`）。
3. 点 drawio 卡片 → 走 `openResource`（drawio-chat 的只读 viewer）**就能看图**；另给一个「编辑」入口 → 打开 **embed 编辑器**（新组件）。
4. `tests/`：文件类型、新建、读写、嵌入组件 message 校验。
