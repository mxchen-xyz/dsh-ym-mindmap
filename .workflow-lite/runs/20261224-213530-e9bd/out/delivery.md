# 交付摘要（delivery）· 实例 20261224-213530-e9bd

## 做成了什么（对应 spec 的 FR）

按 `docs/草图/文件类型-草图.html` 落地：txt 文件节点（text kind / 📃 / TXT 徽标 / 文本预览）、
「＋ 新建文件」4 类型（Markdown / Word / Excel / 纯文本 txt）、Word/Excel 用 python 生成最小空文档、
「文件丢失」的「＋ 新建此文件」按后缀建、Word/Excel/txt 点击走 DSH 文档浮窗（860×640 居中），浮窗不可用回落自家 FilePreviewModal。
覆盖 FR-1…FR-12、NFR-1…NFR-5。不做：Word/Excel 预览乱码修复（用户确认，已选 B 浮窗）。

## 改了哪些文件

- `src/shared/filekinds.js`：TEXT_EXT + text kind + LABEL/ICON
- `src/host/docs.js`：isListableFile 加 txt；newDoc 按后缀分派（md/txt/docx/xlsx）
- `src/host/officePreview.js`：newBlankOffice（python-docx / openpyxl）
- `src/host/routes.js`：/file-preview text 分支（200KB 截断）；/docraw/new 收 kind
- `src/client/components/MindMapView.jsx`：4 类型 popover、类型输入行、openFileFloat / openNonMdPreview、FilePreviewModal text 分支
- `src/client/lib/mindmapModel.js`：text 节点徽标/预览文案 TXT（G-01 收敛）
- `src/client/styles/preview-port.css`：.mmd-file-text / .bp-typemenu
- `tests/binddoc-tree.test.cjs`（改断言）、`tests/filetypes.test.cjs`（新增）
- `lib/client.js`（build 产物）

## 怎么验证的、结果如何

- `node build.mjs` → lib/client.js 311546 字符（322412 字节）
- `node tests/run-all.cjs` → 15 个测试文件全过
- `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → applied
- `cordis_inspect` client Slots conversation.view → occupants 含 {id:"mindmap", order:5, active:true}；host 16 个 mindmap_* 工具
- analyze 第 1 轮发现 G-01（徽标应是 TXT）→ converge 修复 → 第 2 轮 analyze VERDICT: pass

## 还有什么没做 / 待确认

- 待确认：无（3 个问题已 ask_user_question 确认并记 gap-backlog §B）。
- 未做：Word/Excel 乱码修复（用户确认不做）；未做实机点击浮窗的 UI 级验证（以运维三步为准）。
- 未提交：本轮未 git commit/tag/push（用户没说提交）。

## 建议的提交信息

`feat(filetypes): txt 文件节点 + 新建 Word/Excel/txt + 预览走 DSH 浮窗`

## 交付后修复（用户反馈：浮窗位置/大小不对）

- 现象：浮窗 380×300 在左上角（DSH 浮窗默认），没放大到 860×640 居中。
- 根因 1：`TabRecord` 是 `{id, kind, contentId, title}`，没有 `address` —— 按 address 找 tab 永远找不到 → `float()` 没调用。
- 根因 2：`sidebarRight.float(tabId, rect)` 只对停靠 tab（host==='dock'）生效；之前 `destination:'float'` 已是浮窗 → float() 空操作。
- 修法：`openResource(addr)`（停靠开）→ 按 `contentId === addr` 取 tab → `float(tab.id, {x,y,width,height})`（860×640 居中）→ wasExpanded===false 时 toggleExpanded 收回。
- 验证：build 311422 字节；15 测试全绿；set_plugin applied。
