# 任务清单（tasks）· 文件类型（txt 节点 + 新建 Word/Excel/txt + DSH 浮窗预览）

总任务数：14 条（阶段 A–E）

## 阶段 A · 共享类型（filekinds）

- [x] T001 [P] filekinds 加 text kind：TEXT_EXT、fileKindOf 返回 'text'、LABEL/ICON 加 text — `src/shared/filekinds.js` — `fileKindOf('a.txt')==='text'`；`FILE_KIND_LABEL.text==='文本'`；`FILE_KIND_ICON.text==='📃'`
- [x] T002 [P] isListableFile 扩展名集合加 txt（树里能看到 .txt） — `src/host/docs.js` L49 — 工作区里的 a.txt 出现在 GET /list 的 entries/dirs

## 阶段 B · 服务端：txt 预览 + 新建按后缀分派

- [x] T003 GET /file-preview 加 text 分支：读 UTF-8、200KB 截断、返回 {ok,kind:'text',text,bytes} — `src/host/routes.js` — 请求 .txt 返回 kind:'text'；超限截断并提示
- [x] T004 officePreview 新增 newBlankOffice(abs, ext)：python-docx 带占位「新建文档」/ openpyxl Sheet1 带占位文字；Python 不可用抛「本机 Python 不可用，暂时建不了 Word/Excel」 — `src/host/officePreview.js` — 能生成可读的 docx/xlsx；失败不写文件
- [x] T005 newDoc 扩到白名单 .md/.markdown/.docx/.xlsx/.txt：按后缀分派（md 预填 `# 标题`、txt 一行空文本、docx/xlsx 走 newBlankOffice）；不匹配后缀报错；已存在不覆盖 — `src/host/docs.js`、`src/host/routes.js` — 四种后缀新建成功；`notes/周报`+Excel→notes/周报.xlsx；选 Word 给 .md 报错

## 阶段 C · 客户端：新建文件 4 类型 + 文本预览

- [x] T006 BindDocPanel：「＋ 新建 md 文件」→「＋ 新建文件」+ 4 类类型选择 popover（Markdown/Word/Excel/txt，带图标与后缀） — `src/client/components/MindMapView.jsx`、`src/client/styles/preview-port.css` — 点开出现 4 个选项
- [x] T007 选类型后输入行标题带类型 +「会自动补 .xlsx」提示；按选中类型自动补后缀（可不写）；不匹配后缀报错 — `src/client/components/MindMapView.jsx` — 选 Excel 输入 notes/周报 → 建出 notes/周报.xlsx
- [x] T008 新建成功后自动选中新文件并可「保存并挂到节点」；Word/Excel/txt 新建后不能编辑源码，只可预览 — `src/client/components/MindMapView.jsx` — 新建 Excel → 树里出现并选中 → 保存后节点绑定
- [x] T009 FilePreviewModal 加 kind==='text' 分支（等宽 `<pre>`、只读可滚、底部路径+字数） — `src/client/components/MindMapView.jsx` + css `mmd-file-text` — text 弹窗渲染等宽纯文本

## 阶段 D · 客户端：DSH 浮窗预览（已定 B）+ 丢失提示条

- [x] T010 点 Word/Excel/txt 节点 → openResource('dsh-resource://file/session/<sessionId>/<path>', {destination:'float'}) → float(tab.id, rect) 860×640 居中；sessionId 传入 MindMapCanvas — `src/client/components/MindMapView.jsx` — 点节点出现浮窗，尺寸 ≤92vw/88vh 居中
- [x] T011 openResource 抛错/不可用 → 回落自家 FilePreviewModal — `src/client/components/MindMapView.jsx` — sidebarRight 不可用时仍能看文本预览弹窗
- [x] T012 「文件丢失」提示条「＋ 新建此文件」按之后缀建对应类型（.xlsx→Excel 空表、.txt→文本），不再选类型 — `src/client/components/MindMapView.jsx` — 丢失 notes/周报.xlsx → 点「＋ 新建此文件」→ 生成可用 xlsx

## 阶段 E · 测试 + 构建 + 运维验收

- [x] T013 新增/更新测试：filekinds text、newDoc 各后缀、txt 预览、文本截断、浮窗静态断言；同步改 binddoc-tree 断言「＋ 新建 md 文件」→「＋ 新建文件」 — `tests/` — `node tests/run-all.cjs` 全绿
- [x] T014 `node build.mjs` → `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → cordis_inspect client Slots conversation.view occupant 含 mindmap order 5 active — `lib/client.js` — 运维文档 §4 三步验证通过（不过就自修，≤10 轮）
