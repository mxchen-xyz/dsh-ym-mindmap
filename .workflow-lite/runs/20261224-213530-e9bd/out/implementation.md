# 实现说明（implementation）· 文件类型（txt 节点 + 新建 Word/Excel/txt + DSH 浮窗预览）

> 工作流实例 20261224-213530-e9bd · 第 1 轮 · 依据 `spec.md` / `plan.md` / `tasks.md`

## 完成任务数

14 / 14 条（阶段 A–E）。全部按 tasks.md 顺序逐条做，每做完一条即设时间线 done。

| 任务 | 状态 | 验证结果 |
|---|---|---|
| T001 filekinds text kind | ✅ | `fileKindOf('a.txt')==='text'`，LABEL 文本、ICON 📃 |
| T002 isListableFile 加 txt | ✅ | listTree 返回 a.txt |
| T003 /file-preview text 分支 | ✅ | 200 `{ok,kind:'text',text,bytes,truncated}`；250KB → 截 204800 |
| T004 newBlankOffice | ✅ | docx 带「新建文档」、xlsx Sheet1「新建表格」；Python 缺 → 抛错 |
| T005 newDoc 白名单+分派 | ✅ | 4 后缀新建成功；notes/周报→.xlsx；选 Word 给 .md 报错；已存在不覆盖 |
| T006 新建文件 + 4 类型 popover | ✅ | `＋ 新建文件 ▾` + 4 行类型（.md/.docx/.xlsx/.txt） |
| T007 输入行带类型 + 自动补后缀 | ✅ | 「新建Excel 表格 · 相对路径」+「自动补 .xlsx」 |
| T008 新建后自动选中可挂；不可编辑源码 | ✅ | pickLocal 自动选中，doc-summary 给「文本 · 点击预览」 |
| T009 FilePreviewModal text 分支 | ✅ | `<pre class="mmd-file-text">` + 截断提示 + 底部字数 |
| T010 点 Word/Excel/txt → DSH 浮窗 | ✅ | openResource(destination:'float') → float(tab.id, 860×640 居中)；sessionId 传入 canvas |
| T011 openResource 失败回落 | ✅ | openNonMdPreview：openFileFloat 返 false → openFilePreview |
| T012 丢失提示条 ＋新建此文件 按后缀建 | ✅ | 无 kind 的 .xlsx/.txt POST 200 |
| T013 测试 | ✅ | 新增 tests/filetypes.test.cjs；`node tests/run-all.cjs` → 15 个测试文件全过 |
| T014 build + 重载 + 验收 | ✅ | build 311448 字符；set_plugin applied；occupant mindmap order5 active；16 个 mindmap_* 工具 |

## 改了哪些文件

- `src/shared/filekinds.js`：TEXT_EXT + text kind + LABEL/ICON
- `src/host/docs.js`：isListableFile 加 txt；newDoc 扩白名单 + 按后缀分派（newBlankOffice）；KIND_EXT 等
- `src/host/officePreview.js`：`newBlankOffice` + `pythonAvailable`
- `src/host/routes.js`：/file-preview text 分支；/docraw/new 传 `body.kind`
- `src/client/components/MindMapView.jsx`：4 类型 popover、kind 输入行、openFileFloat/openNonMdPreview、FilePreviewModal text 分支、createMissingDoc 按后缀、sessionId 传入 canvas
- `src/client/styles/preview-port.css`：`.mmd-file-text`、`.bp-typemenu` 等
- `src/client/lib/mindmapModel.js`：text 节点徽标/预览文案用 TXT（converge G-01）
- `tests/binddoc-tree.test.cjs`：静态断言「＋ 新建 md 文件」→「＋ 新建文件」
- `tests/filetypes.test.cjs`：新增（filekinds / preview / newDoc / 静态断言）

## 验证结果（运维 §4）

- `node build.mjs` → lib/client.js 311448 字符（311448 输出）→ 后续 → 322271 字节
- `node tests/run-all.cjs` → 15 个测试文件全过
- `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → applied
- `cordis_inspect` client Slots conversation.view occupants 含 `{registrant:'Nv', id:'mindmap', order:5, active:true}`
- host Tool listTools → 16 个 `mindmap_*` 工具
- plugin_manager list_plugins → include:dsh-ym-mindmap enabled:true fiberPhase:active patchId:dsh-ym-mindmap

## 发现的问题是否回写 spec.md

- 无（spec 未改）。备注：草图说「徽标 TXT · 本地」而 filekinds 的 LABEL 是「文本」→ 按 spec FR-1 的验收文本为准（徽标走 LABEL「文本 · 本地」）；未改 spec。
- 遗留：float 的 tab 查找用 `active().address === addr` 匹配；若 DSH 的 tab 记录字段名不同，会退化到按位置找 tabsIn 最后一个——未实际点 UI 验证（本轮以运维三步验证为准）。
