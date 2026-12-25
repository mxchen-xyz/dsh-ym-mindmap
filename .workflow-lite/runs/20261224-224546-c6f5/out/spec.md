# 分享（导出 HTML / 上传腾讯文档 → 分享链接）· 规格

依据：`docs/草图/分享-草图.html`（用户指定）· 运维文档 `docs/运维-安装与排障.md`

## 用户场景

- 用户在导图画布右上角 `.exportdock` 看到「分享 ▾」按钮，点开后是下拉菜单，两种分享方式：① 导出 HTML（原行为，保留）；② 上传腾讯文档（新）。
- 用户点「导出 HTML」→ 与现在完全一致：进度文字 → 下载 `dsh-ym-mindmap-export-YYYY-MM-DD.zip`。
- 用户点「上传腾讯文档」→ 弹「上传腾讯文档」弹窗，看到进度（打包 .aipage → 上传 → 导入中）；成功后显示 `file_url` 分享链接 + 复制链接 + 打开链接。
- 腾讯文档 connector 未安装时：「上传腾讯文档」置灰不可点，旁边小图标悬停 tooltip「连接器未安装」。
- 装了但没授权 → 可点，进弹窗后提示去授权（连接腾讯文档）。

## 功能需求

- FR-1 画布右上角 `.exportdock` 的原「导出 HTML」按钮改为「分享 ▾」按钮；点开下拉菜单，菜单含「导出 HTML」与「上传腾讯文档」两项（含各自的副标题说明与图标）。
- FR-2 菜单中「导出 HTML」保留原有 startExport 行为（XHR POST `/export-zip`、进度文字、下载 zip），不改变原逻辑。
- FR-3 点「分享 ▾」展开菜单；点菜单外或按 Esc 关闭菜单；点「导出 HTML」与现在完全一样。
- FR-4 点「上传腾讯文档」→ 关菜单 → 打开「上传腾讯文档」弹窗（标题头含 ☁️ 图标、标题、关闭按钮）。
- FR-5 connector 未安装判定：`connectors` 列表里有 `tencent-docs`，或 `mcpManager` 里有 `tencent-docs` 服务器 → 视为已装；否则「上传腾讯文档」项 disabled（置灰不可点），旁边有小提示图标，悬停 tooltip 显示「连接器未安装」。
- FR-6 已装但未授权：该项可点，进弹窗后提示去授权（连接腾讯文档）。
- FR-7 上传弹窗状态机：`idle → packing → uploading → importing → done | error`，有进度条 `shareState.pct`（0–100）与 `text`（「打包中…」「上传中…」「导入中…」），按阶段推进。
- FR-8 真实上传链路（优先）：前端 POST 拿 zip → 服务端解压临时目录 → `aipage_pack.js --dir` 打包 .aipage → `manage.pre_import` → HTTP PUT upload_url → `manage.async_import` → 轮询 `manage.import_progress` 到 `progress=100` → 得 `file_id` / `file_url`。
- FR-9 完成态显示 `file_url` 链接 + 「复制链接」按钮（clipboard.writeText，失败退回 execCommand('copy') 或让用户手选）；「打开链接」（window.open）。
- FR-10 失败态显示「上传失败：原因」+「重试」按钮（回到上一步）；不静默吞掉。
- FR-11 弹窗可关闭；关闭后中止轮询（不再 setState）。
- FR-12 新增服务端路由 `POST /share-tencent-docs`：buildExportZip → 解压 → aipage → MCP 4 步 → 返回 `{file_url}`。
- FR-13 新增 `src/host/tencentDocsShare.js`：aipage 打包 + pre_import/PUT/async_import/import_progress 的封装。
- FR-14 新增 `.sharemenu` / `.shmodal` / `.prog` 等样式（`src/client/styles/preview-port.css`）。
- FR-15 `tests/` 新增 share 路由、sharemenu 静态断言测试，且 `node tests/run-all.cjs` 全绿。
- FR-16 按运维文档验收：`node build.mjs` → 测试全绿 → `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → cordis_inspect client `conversation.view` occupants 含 mindmap order 5 active → host 工具在。验收不过自己修，`analyze→converge` 循环最多 10 轮。

## 非功能需求

- NFR-1 纯静态草图是设计依据，不是可直接用的代码；按草图实现，文案/文案级样式对齐草图。
- NFR-2 中文文案；`lib/client.js` 是构建产物，改 src 后必须 `node build.mjs`。
- NFR-3 不改公共接口；若必须改，在 plan.md 写明原因。
- NFR-4 上传失败不得静默；报错要可见（弹窗内 + 重试）。
- NFR-5 不破坏现有 18 个测试文件与 21 条路由的行为。

## 不做的事

- 不做「导出 zip 原样直接上传」（草图结论：必须解压后 aipage_pack.js --dir 重打包）。
- 不做 openapi files:import 转在线 doc 的兜底路径（草图判为不适合）。
- 用户未同意的「不做」：无（本次未另划不做项）。

## 待确认

- 待确认：无（本轮关键疑点已问用户并确认：真实上传优先/失败也要能验收；未安装判定=connectors 或 mcpManager 列表有 tencent-docs；修复轮次=analyze→converge 最多 10 轮）。
