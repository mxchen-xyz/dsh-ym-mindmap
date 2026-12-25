# 规格与实现一致性分析（analyze）· 第 2 轮 · 实例 20261224-213530-e9bd

## 原始需求核对表

原始需求 = `docs/草图/文件类型-草图.html`（384 行，逐节 §1–§7 读完）＋ user 输入（按草图执行；按运维文档自验收，失败自修≤10 轮）。

| 原编号 | 原文要点 | 是否进 spec | 是否覆盖 | 证据 |
|---|---|---|---|---|
| 草图 §1 | txt 文件节点：text kind、📃 图标、徽标 TXT·本地、FilePreviewModal 文本预览、/file-preview text 分支（~200KB 截断） | FR-1/2/3/12 | ✓（G-01 已修） | filekinds.js:6,12,20,21；routes.js:186-191；MindMapView 1291-1292；mindmapModel kindText→TXT 徽标实测 |
| 草图 §2 | 新建文件 4 类型 popover；可不写后缀自动补；错后缀报错；Word/Excel python 最小空文档；Python 不可用报错不写坏文件 | FR-4/5/6/7 | ✓ | MindMapView 1030-1034,1125-1129；docs.js 100-175；officePreview newBlankOffice |
| 草图 §3 | 输入行标题带类型+提示；建完重新拉树→自动选中→保存并挂到节点；Word/Excel 不可编辑源码 | FR-5/8 | ✓ | MindMapView 1125-1140；doc-summary 对非 md 返回「…·点击预览」 |
| 草图 §4 | 乱码修复（已选 B → 不做） | 不做的事 | ✓ | 未改 excelPreview/wordPreview（无 PYTHONIOENCODING） |
| 草图 §5 | 丢失提示条「＋ 新建此文件」按后缀建（不用选类型） | FR-9 | ✓ | MindMapView 601-616 |
| 草图 §6 | 已定 B：openResource(file addr,{destination:'float'}) → float(tab.id,rect) 860×640 居中；自家弹窗兜底 | FR-10/11 | ✓ | MindMapView 426-462,598 |
| 草图 §6.1 | 窗口大小 w=min(860,vw*.92) h=min(640,vh*.88) 居中 | FR-10 | ✓ | MindMapView 448-453 |
| 草图 §7 | 改动清单（filekinds/docs/routes/officePreview/MindMapView/tests） | 隐含 NFR-4/5 | ✓ | git diff --stat 8 改+1 新测试 |
| 用户输入 | 按运维文档自验收，失败自修≤10 轮 | NFR-5 | ✓ | build→tests 15 全绿→set_plugin applied→occupant mindmap order5 active；16 mindmap_* 工具 |

## 需求覆盖表（FR → 任务 → 状态 → 证据）

| FR | 任务 | 状态 | 证据 |
|---|---|---|---|
| FR-1 | T001 (+G-01) | ✓ | filekinds.js:6,12,20,21 + mindmapModel kindText（text→TXT）：nodeHtml 输出含「TXT · 本地」「TXT · 点击预览」📃 |
| FR-2 | T003 | ✓ | routes.js:186-191（LIMIT=200KB, truncated）；filetypes 实测 text 11 bytes / 204800 截断 |
| FR-3 | T009 | ✓ | MindMapView 1291-1292 `<pre class="mmd-file-text">` + 字数 footer |
| FR-4 | T006 | ✓ | MindMapView 1030-1034 NEW_KINDS、1125-1129 bp-typemenu 4 行 |
| FR-5 | T007 | ✓ | 输入行 kindInfo.name + 自动补 hint；API 实测 200 notes/周报.xlsx；Word→.md 报 400 「选了 Word，但路径是 .md」 |
| FR-6 | T005 | ✓ | docs.js 100-175（KIND_EXT/newBlankOffice/kindOfExt）；openpyxl 读 Sheet1「新建表格」、docx「新建文档」 |
| FR-7 | T004 | ✓ | officePreview pythonAvailable()→false 抛「本机 Python 不可用，暂时建不了 Word/Excel」 |
| FR-8 | T008 | ✓ | MindMapView createNew→pickLocal；doc-summary 对 non-md 返回「Excel · 点击预览」 |
| FR-9 | T012 | ✓ | MindMapView 601-616 按 fileKindOf 分派；无 kind 的 .xlsx/.txt POST 200 |
| FR-10 | T010 | ✓ | MindMapView 426-462 openFileFloat；sessionId 传 canvas (191/211) |
| FR-11 | T011 | ✓ | MindMapView 598 openNonMdPreview → 返回 false 时 openFilePreview |
| FR-12 | T002 | ✓ | docs.js:50 isListableFile 含 txt；listTree 返回 a.txt |
| NFR-4/5 | T013/T014 | ✓ | `node tests/run-all.cjs` → 全部 15 个测试文件通过；build 311546 字符；occupant active |

## 差距清单

- 无。第 1 轮的 G-01 已在 converge 修复并复验（mindmapModel nodeHtml text→TXT；filetypes 新断言；build 311546 后重载，occupant 仍 active）。
- 未发现超 spec 范围改动 / 遗漏任务 / 失败测试。

VERDICT: pass
