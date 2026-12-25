# 实现说明（implement）

完成任务数 / 总数：18 / 18（tasks.md 全部勾选）

## 逐条状态与验证

| 任务 | 状态 | 验证结果 |
|---|---|---|
| T001 tencentDocsShare 解压 zip | done | readZipEntries/extractZipToDir；烟测 buildZip→readZipEntries 得 index.html:11,assets/app.js:1 |
| T002 packAipage | done | parseAipageOutput 烟测返回 path/size/md5 正确；spawnSync 调 aipage_pack.js |
| T003 MCP 4 步封装 | done | mock 链 manage.pre_import→put→async_import→import_progress=100→file_url 通过 |
| T004 shareToTencentDocs | done | mock 端到端 await 返回 {ok:true,file_id,f1,file_url} |
| T005 GET /share-capability | done | 假 mcpManager 测 installed:true,authorized:true；无 ctx 时 false |
| T006 POST /share-tencent-docs | done | 未知工作区 404；无依赖时 502 {ok:false,error} |
| T007 shareMenu+分享▾ | done | MindMapView 静态断言含「分享 ▾」；build 通过 |
| T008 菜单两项+点外/Esc关 | done | 静态断言有「导出 HTML」「上传腾讯文档」；doc mousedown + Esc effect |
| T009 shareCap 未装置灰 tooltip | done | fetch /share-capability；installed===false → sm-row disabled + sm-tip「连接器未安装」 |
| T010 已装未授权提示 | done | phase 'unauthorized' → 弹窗文案含「连接腾讯文档」 |
| T011 shareModal 状态机+进度条 | done | packing/uploading/importing/done/error + .prog 进度条 + .steps |
| T012 完成态复制/打开链接 | done | clipboard.writeText → execCommand 兜底；window.open 打开链接 |
| T013 失败态重试+关闭中止 | done | 「上传失败：原因」+ 重试；closeShareModal clearInterval |
| T014 preview-port.css 分享样式 | done | .sharemenu/.shmodal/.prog/.steps/.linkbox 已加 |
| T015 tests/share.test.cjs | done | 新测试：zip/parse/capability/mock 链/路由/静态断言 → OK |
| T016 run-all 全绿 | done | node tests/run-all.cjs → 17 个测试文件全过（原 16 + share） |
| T017 build + reload | done | node build.mjs → lib/client.js 323794 chars；set_plugin → application:applied |
| T018 运维文档验收 | done | cordis_inspect client conversation.view occupants 含 mindmap order 5 active；host mindmap_* 16 个；路由 23 条 |

## 改动文件

- `src/host/tencentDocsShare.js`（新）：zip 解压、aipage_pack、MCP 4 步、shareCapability、shareToTencentDocs
- `src/host/routes.js`：+2 路由（/share-capability、/share-tencent-docs）
- `src/client/components/MindMapView.jsx`：分享 ▾ 菜单 + shareModal 状态机 + ShareModalView
- `src/client/styles/preview-port.css`：sharemenu / shmodal / prog / steps / linkbox 样式
- `tests/share.test.cjs`（新）；`lib/client.js`（build 产物）；`.workflow-lite/runs/.../out/tasks.md` 勾选
- `vendor/aipage_pack.cjs`（新，converge 第 1 轮加）：官方 tencent-docs skill 的 aipage_pack.js 原样 vendor（.cjs 因 package type:module）；packAipage 默认用它

## 发现的问题 / 是否回写 spec.md

- 环境缺 `node_modules/mind-elixir`（gitignore 已忽略），`node build.mjs` 报 missing input；`npm install mind-elixir --no-save` 后 build 通过。
  属环境依赖，不改 spec 需求（「按运维文档验收」的运维手册已写 npm install）。
- 未改 spec.md 的需求（无需求变更）。
- converge 修复：vendor aipage_pack.cjs 补上 aipage 打包（G-02）；parseAipageOutput 兼容官方 AIPAGE_* 输出格式。
- 仍属外部前置：真实 MCP 上传需本机腾讯文档 connector 已授权、aipage 工具在 tools/list 中。
