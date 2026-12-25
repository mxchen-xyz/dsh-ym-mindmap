# 任务清单 · 分享（导出 HTML / 上传腾讯文档）

总任务数：18

## 阶段 A · 服务端上传链路（host）

- [x] T001 新建 `src/host/tencentDocsShare.js`：解压导出 zip 到临时目录（store zip 用 node:zlib inflateRaw） — 文件 src/host/tencentDocsShare.js — 验收：单测调用解压后含 index.html
- [x] T002 同文件：`packAipage(dir, title)` 调 `aipage_pack.js --dir` 解析 AIPAGE_PATH/SIZE/MD5 — 文件 src/host/tencentDocsShare.js — 验收：有函数 + 单测能 mock 返回
- [x] T003 同文件：MCP 4 步封装 manage.pre_import → PUT upload_url → manage.async_import → import_progress 轮询到 100 → file_id/file_url — 文件 src/host/tencentDocsShare.js — 验收：单测 mock 通链
- [x] T004 同文件：`shareToTencentDocs(ctx, workspaceId, opts)` 串起 buildExportZip→解压→aipage→MCP — 文件 src/host/tencentDocsShare.js — 验收：可注入假依赖单测
- [x] T005 routes.js 加 `GET /share-capability`：ctx.get('mcpManager').list() 找 tencent-docs → installed/authorized — 文件 src/host/routes.js — 验收：返回 {ok,installed}
- [x] T006 routes.js 加 `POST /share-tencent-docs`：调 shareToTencentDocs → {ok,file_id,file_url} 或 {ok:false,error} — 文件 src/host/routes.js — 验收：路由命中 200/错误 4xx

## 阶段 B · 客户端「分享 ▾」菜单

- [x] T007 MindMapView.jsx：`shareMenu` 状态 + exportdock 改「分享 ▾」按钮 — 文件 src/client/components/MindMapView.jsx — 验收：静态断言含 '分享 ▾'
- [x] T008 菜单两项：导出 HTML（原 startExport）/ 上传腾讯文档；点外/Esc 关 — 文件 src/client/components/MindMapView.jsx — 验收：静态断言含两项文案
- [x] T009 shareCap 状态：挂载时 fetch /share-capability；未装→disabled + tooltip「连接器未安装」 — 文件 src/client/components/MindMapView.jsx — 验收：静态断言 tooltip 文案
- [x] T010 已装未授权 → 可点，弹窗提示去授权（连接腾讯文档） — 文件 src/client/components/MindMapView.jsx — 验收：静态断言含「连接腾讯文档」

## 阶段 C · 上传弹窗

- [x] T011 shareModal 状态机 idle→packing→uploading→importing→done|error + 进度条 pct/text — 文件 src/client/components/MindMapView.jsx — 验收：静态断言 .prog / .steps
- [x] T012 完成态：file_url 链接 + 复制链接（clipboard，退回 execCommand）+ 打开链接（window.open） — 文件 src/client/components/MindMapView.jsx — 验收：静态断言含 复制链接 / 打开链接
- [x] T013 失败态：「上传失败：原因」+ 重试；关闭后中止轮询 — 文件 src/client/components/MindMapView.jsx — 验收：静态断言「上传失败」+ 重试
- [x] T014 styles/preview-port.css：.sharemenu/.shmodal/.prog/.steps/.linkbox 等 — 文件 src/client/styles/preview-port.css — 验收：样式类存在

## 阶段 D · 测试与验收

- [x] T015 新 tests/share.test.cjs：share 路由 + sharemenu 静态断言 — 文件 tests/share.test.cjs — 验收：新测试通过
- [x] T016 node tests/run-all.cjs 全绿（新增 share 测试入 run-all） — 文件 tests/run-all.cjs — 验收：全绿
- [x] T017 node build.mjs → lib/client.js；plugin_manager set_plugin enabled:true 重载 — 验收：occupant mindmap order 5 active
- [x] T018 按运维文档验收：cordis_inspect client conversation.view occupants 含 mindmap → host 工具/路由在 → 不过自己修（≤10 轮） — 验收：全通过
