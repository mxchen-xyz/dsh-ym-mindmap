# 文件类型（txt 节点 + 新建 Word/Excel/txt + DSH 浮窗预览）· 实现计划（plan）

> 依据 `.workflow-lite/runs/20261224-213530-e9bd/out/spec.md`（FR-1…FR-12）· 第 1 轮

## 技术选型与理由

- **文件类型统一收口在 `src/shared/filekinds.js`**：新增 `TEXT_EXT=/\.txt$/i` → `fileKindOf` 返回 `'text'`；
  `FILE_KIND_LABEL.text='文本'`、`FILE_KIND_ICON.text='📃'`。前后端同一函数、同一张表，不新增接口。
- **txt 预览走 `GET /file-preview` 的 `text` 分支**：服务端 `readFile(abs,'utf8')`，上限 200KB（`TEXT_PREVIEW_MAX = 200*1024`），
  超限截断并带 `truncated:true`，返回 `{ok:true,kind:'text',text,bytes}`。与 excel/word 分支并列，无新路由。
- **Word / Excel 新建走 Python 模板**：新增 `newBlankOffice(abs, ext)` 放 `src/host/officePreview.js`（复用其 `pythonCommand()` 找解释器），
  docx 用 python-docx（一个段落「新建文档」），xlsx 用 openpyxl（1 个 Sheet「Sheet1」+ 占位文字）。
  跑不起来 → 抛 `本机 Python 不可用，暂时建不了 Word/Excel`，不写 0 字节坏文件（FR-7）。
- **新建主入口 `newDoc(workspace, path, content)` 按后缀分派**：扩展名白名单 `.md/.markdown/.docx/.xlsx/.txt`；
  给了不匹配后缀 → 报错（「选了 Word，但路径是 .md」）；不给后缀 → 按前端传来的 kind 自动补（由前端拼好后缀，接口不新增 kind 字段，仍收 path）。
  md 行为不变（预填 `# 标题`）；txt 写一行空文本；docx/xlsx 走 `newBlankOffice`。
- **预览走 DSH 浮窗（已定 B）**：`openFileFloat(path)`：`sidebarRight.openResource('dsh-resource://file/session/${sessionId}/${path}', {destination:'float'})`
  → 找到刚开的 tab → `sidebarRight.float(tab.id, rect)`，rect: `w=min(860,round(vw*0.92))`、`h=min(640,round(vh*0.88))`、居中。
  抛错/不可用 → 回落 `openFilePreview(path)`（自家 FilePreviewModal）。`sessionId` 需由 `createMindMapView` 传入 `MindMapCanvas`（新增 prop）。
  参照现有 `openSessionFloat` 的写法（wasExpanded 回收、tabsIn 找 tab）。
- **FilePreviewModal 加 `kind==='text'` 分支**：`<pre>` 等宽只读可滚（加 `mmd-file-text` 样式），底部显示 路径 + 字数。
- **`isListableFile` 加 txt**：`src/host/docs.js` 的扩展名正则加 `txt`。

## 改动模块与文件

| 文件 | 改动 |
|---|---|
| `src/shared/filekinds.js` | 新增 `TEXT_EXT`；`fileKindOf` 返回 `'text'`；LABEL/ICON 加 `text` |
| `src/host/docs.js` | `isListableFile` 加 `txt`；`newDoc` 白名单放宽到 4 类后缀并按后缀分派；`newBlankOffice` 调用处 |
| `src/host/officePreview.js` | 新增 `newBlankOffice(abs, ext)`（python-docx / openpyxl 生成最小空文档） |
| `src/host/routes.js` | `GET /file-preview` 加 `text` 分支；`POST /docraw/new` 按后缀分派（沿用 newDoc） |
| `src/client/components/MindMapView.jsx` | 「＋ 新建 md 文件」→「＋ 新建文件」+ 4 类型 popover；输入行标题带类型；按类型补后缀；`openFileFloat`/fallback；FilePreviewModal text 分支；sessionId 传入 canvas |
| `src/client/styles/preview-port.css` | `.bp-typemenu` 类型选择 + `.mmd-file-text` 文本预览样式 |
| `tests/` | 新增/更新断言（见下） |

## 接口与数据变化

- 无新增路由、无改公共接口（`GET /file-preview` 多一个 kind 分支；`POST /docraw/new` 多收 4 种后缀）。
- **测试注意**：`tests/binddoc-tree.test.cjs` 有静态断言 `view.includes('＋ 新建 md 文件')` —— 按钮改名 → 同步改为断言 `＋ 新建文件`（不算改约定）。
- `tests/binddoc-tree.test.cjs` 的 `bad.exe` 用例需复核：新白名单下 `bad.exe` 不再被补成 md，应报错（非白名单后缀）。

## 验证方式

- `node build.mjs` → `lib/client.js` 重新生成；`node tests/run-all.cjs` 全绿（现有 14 个测试文件 + 新增）。
- 新增断言：`fileKindOf('a.txt')==='text'`；`newDoc` 各后缀（md/txt/docx/xlsx）；`GET /file-preview?path=x.txt` 返回 `kind:'text'`；
  超 200KB 截断；Python 不可用路径报错（可注入 `/nonexistent-python` 或 mock）；
  `MindMapView.jsx` 含 `openResource`、`destination:'float'`、`float(` 等静态断言；`＋ 新建文件`、4 类型文案。
- 按 `docs/运维-安装与排障.md`：build → tests → `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true`
  → `cordis_inspect` client Slots `conversation.view` occupant 含 `{id:'mindmap', order:5, active:true}`。
- 逐条 FR 验收（spec 每条给了验收办法）。
