# 分享（导出 HTML / 上传腾讯文档）· 实现计划

## 1. 技术选型与关键决策

- **前端**：沿用 MindMapView 的 `h(...)` 手写 React（无 JSX 编译），`exportState` 旁边新增 `shareMenu`（bool）、`shareModal` 状态；样式加在 `preview-port.css`。
- **菜单交互**：点「分享 ▾」开菜单；文档级 click / Esc 关（useEffect 绑定，卸载清理）；点菜单外关闭。选中项后关菜单。
- **connector 判定：走 host 路由**（client 不直接访问 host service）。新增 `GET /share-capability` → `{ ok, installed, authorized }`：
  - host 侧 `ctx.get('mcpManager')`（try/catch，不存在即未装）`.list()` 里找 `name === 'tencent-docs'` 的服务器 → installed。
  - 「已装未授权」：`mcpManager.list()` 的 view 带授权/连接态字段 → 取 energized/authorized 布尔；拿不到就当已授权（点了进弹窗再报）。
  - 取舍：不引入客户端 remote 依赖，保持「client 只和自家宿主路由说话」的现状（同现有 fetch 模式）。
- **真实上传链路**（`src/host/tencentDocsShare.js`，新文件）：
  1. 复用 `buildExportZip` → `out.buffer`（zip）
  2. 用 `node:zlib` inflate 把 store zip 解到临时目录（zip.js 是 store 模式，可直接读）
  3. `aipage_pack.js --dir <dir> --title <title>` → 读 stdout 的 AIPAGE_PATH/SIZE/MD5
  4. MCP 4 步：`manage.pre_import` → HTTP PUT upload_url → `manage.async_import` → 轮询 `manage.import_progress` 到 `progress=100` → `file_id/file_url`
  5. 调 MCP：经 `ctx.get('mcpManager')` 的已连 MCP 客户端（拿不到则返回可读错误，走 error 态），不自己拼 token。
- **轮询进度**：`POST /share-tencent-docs` 同步走完（或 `GET /share-progress?task=` 轮询）→ 弹窗 `packing→uploading→importing` 假进度用 setInterval（同 startExport 做法），真实结果到达后置 done。
- **失败**：返回 `{ok:false,error}` → 弹窗 `error` 态：红字「上传失败：原因」+「重试」。
- **取消**：弹窗可关；关闭时 clearInterval + AbortController.abort 并设 unmounted 标志，避免 setState。
- **不改公共接口**：现有 `/export-zip`、`buildExportZip` 原样复用；只新增路由与文件。

## 2. 改动模块与文件

| 文件 | 改动 |
|---|---|
| `src/client/components/MindMapView.jsx` | exportdock 改「分享 ▾」+ 下拉菜单（含未安装置灰 + tooltip）；`shareModal` 状态机与上传弹窗（进度条/步骤/完成链接+复制/失败重试/关闭）；`startShare()`；`shareCap` 状态（挂载时 fetch /share-capability） |
| `src/client/styles/preview-port.css` | `.sharemenu` `.sm-h/.sm-row/.sm-icon/.sm-tip/.sm-sep`、`.shmodal/.sh-hdr/.sh-body/.sh-foot`、`.prog/.steps/.linkbox/.okdot/.errtxt` 等 |
| `src/host/routes.js` | 新增 `POST /share-tencent-docs`、`GET /share-capability`（可选 `GET /share-progress`） |
| `src/host/tencentDocsShare.js`（新） | aipage 打包 + pre_import/PUT/async_import/import_progress 封装 + 解压临时目录 |
| `tests/share.test.cjs`（新） | share 路由 + sharemenu 静态断言 |
| `src/host/exportHtml.js` | 不变（复用 buildExportZip） |

## 3. 接口与数据变化

- `GET /dsh-ym-mindmap/share-capability?workspaceId=` → `{ ok:true, installed:boolean, authorized:boolean, reason?:string }`
- `POST /dsh-ym-mindmap/share-tencent-docs` body `{ workspaceId, chatSnapshots?, title? }` → 成功 `{ ok:true, file_id, file_url }`；失败 `{ ok:false, error }`（HTTP 4xx/5xx）。
- 新增 node 模块导出：`shareToTencentDocs(ctx, workspaceId, opts)`、`packAipage(dir, title)`、`makeShareJob(...)`。
- 客户端状态：`shareMenu:boolean`、`shareCap:{installed,authorized}|null`、`shareModal:null|{seeded,phase,pct,text,file_url,error}`。

## 4. 验证方式

- `node tests/run-all.cjs` → 全绿（原有 18 个 + 新增 share 测试）。
- `node build.mjs` → `lib/client.js` 更新；`plugin_manager set_plugin include:dsh-ym-mindmap enabled:true`。
- `cordis_inspect` client `Slots.listSubTree root=conversation.view` → occupants 含 `mindmap order 5 active`。
- 路由：`cordis_inspect host` Tool 16 个 + 路由含新路由（静态断言 tests/routes 或新测试）。
- 验收标准：spec.md FR-1~FR-16 逐条对应测试或静态断言；build/test 全绿；重载后 occupant 在。
