# 交付摘要 · 分享（导出 HTML / 上传腾讯文档）

## 做成了什么（对应 spec.md）

按 `docs/草图/分享-草图.html` 实现「分享 ▾」：
- 右上角原「导出 HTML」按钮 → 「分享 ▾」下拉菜单：导出 HTML（原 startExport 原样保留）/ 上传腾讯文档。
- 腾讯文档 connector 未安装 → 「上传腾讯文档」置灰 + ⚠ 小提示 tooltip「连接器未安装」；已装未授权 → 可点，弹窗提示去授权。
- 「上传腾讯文档」弹窗：进度条 + 三步（① 打包 .aipage ② 上传 COS ③ 导入腾讯文档）→ 成功给 file_url + 复制链接 + 打开链接；失败「上传失败：原因」+ 重试；关闭中止轮询。
- 服务端：`POST /share-tencent-docs`（buildExportZip → 解压 → aipage → manage.pre_import → PUT → manage.async_import → import_progress 轮询 → file_url）；`GET /share-capability`。

## 改了哪些文件

- `src/host/tencentDocsShare.js`（新）
- `src/host/routes.js`（+2 路由）
- `src/client/components/MindMapView.jsx`（分享▾ 菜单 + shareModal + ShareModalView）
- `src/client/styles/preview-port.css`（sharemenu / shmodal / prog 等）
- `tests/share.test.cjs`（新）
- `vendor/aipage_pack.cjs`（新，官方 aipage_pack.js vendor）
- `lib/client.js`（build 产物）

## 怎么验证的 / 结果

- `node tests/run-all.cjs` → 17 个测试文件全过（含新增 share.test.cjs）。
- `node build.mjs` → lib/client.js；`plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → applied。
- `cordis_inspect` client conversation.view occupants 含 mindmap order 5 active；host `mindmap_*` 16 个；路由 23 条。
- 第 1 轮 analyze fail（G-02）→ converge 补 vendor aipage_pack → 第 2 轮 analyze pass。

## 遗留 / 待确认

- 真实 MCP 上传要本机腾讯文档 connector 已授权（且 aipage 工具在 tools/list）才能端到端跑通；本轮用 mock 验链 + vendor 真打包验证。
- npm 装 mind-elixir（node_modules 之前缺）才能 build。

## 建议的提交信息

`feat(share): 右上角分享▾菜单 + 上传腾讯文档弹窗（aipage 上传链路）`
