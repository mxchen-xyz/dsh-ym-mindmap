# 规格与实现一致性分析（analyze）· 第 2 轮

## 原始需求核对表（用户输入原文）

| 编号 | 原文要点 | 是否进 spec | 是否覆盖 | 证据 |
|---|---|---|---|---|
| U1 | 按照 docs/草图/分享-草图.html 执行（§1-§6） | 是（FR-1~FR-15） | 是 | MindMapView.jsx:937-961；tencentDocsShare.js:31-260；routes.js:218,226；vendor/aipage_pack.cjs |
| U2 | 根据运维文档自己去验收效果 | 是（FR-16） | 是 | cordis_inspect client conversation.view occupants 含 mindmap order 5 active；host mindmap_* 16 个；路由 23 条 |
| U3 | 没验收成功就自己修，直到成功，或修复轮次达 10 次 | 是（FR-16） | 是 | 第1轮 fail→converge→第2轮 pass（Q-03：≤10 轮） |

## 需求覆盖表

| FR | 对应任务 | 状态 | 证据 |
|---|---|---|---|
| FR-1 分享▾+下拉菜单 | T007/T008 | 覆盖 | MindMapView.jsx:937-961 |
| FR-2 导出 HTML 保留 startExport | T008 | 覆盖 | MindMapView.jsx:947-948 |
| FR-3 点外/Esc 关菜单 | T008 | 覆盖 | MindMapView.jsx:278-289 |
| FR-4 点上传→关菜单→弹窗 | T011 | 覆盖 | MindMapView.jsx:775-782 |
| FR-5 未装→disabled+tooltip | T009 | 覆盖 | mcpManager 分支 tencentDocsShare.js:117-133,228-233（spec 是「或」）；MindMapView.jsx:949-955 |
| FR-6 已装未授权→提示授权 | T010 | 覆盖 | MindMapView.jsx:777-780, 1443-1447 |
| FR-7 状态机+pct/text | T011 | 覆盖 | MindMapView.jsx:784-806, 1398-1460 |
| FR-8 真实上传链路 | T001-T004 | 覆盖 | vendor/aipage_pack.cjs 已 vendor；packAipage 真打 .aipage 过（size 614/md5/title）；shareToTencentDocs e2e mock 过 |
| FR-9 完成态 file_url+复制+打开 | T012 | 覆盖 | MindMapView.jsx:1430-1438,1456-1459 |
| FR-10 失败态 上传失败+重试 | T013 | 覆盖 | MindMapView.jsx:1438-1441,801-805 |
| FR-11 关闭→中止轮询 | T013 | 覆盖 | MindMapView.jsx:783-784 |
| FR-12 路由 /share-tencent-docs | T006 | 覆盖 | routes.js:226-236 |
| FR-13 tencentDocsShare.js | T001-T004 | 覆盖 | src/host/tencentDocsShare.js 260 行 |
| FR-14 样式 | T014 | 覆盖 | preview-port.css 追加 50 行 |
| FR-15 新测试 | T015/T016 | 覆盖 | node tests/run-all.cjs → 17 个测试文件全过（含 share.test.cjs 新增 vendor 打包断言） |
| FR-16 运维文档验收 | T017/T018 | 覆盖 | build 323794 chars；set_plugin applied；occupant mindmap order 5 active |

## 差距清单

- G-01（FR-5 connectors 分支）已判为「或」的 mcpManager 分支已满足，无硬缺口。
- G-02（FR-8）已收敛：vendor/aipage_pack.cjs 加入（tencent-docs skill 官方脚本），packAipage 默认用它，parseAipageOutput 兼容 AIPAGE_* 输出 → 真打包 .aipage 验证通过。
- G-03 无影响。
- 无超出 spec 的改动；无遗漏任务；17 个测试文件全过。

结论：一致（可交付）。

VERDICT: pass
