# dsh-ym-mindmap 1.0.5

> 1.0.4 的替身版：内容同 1.0.4（修 DSH 0.4 文档浮窗 file 地址），只把包里的 BOM 去掉。

## 为什么发 1.0.5 而不是 1.0.4

1.0.4 发版时用 PowerShell `Set-Content -Encoding UTF8` 改了 `package.json` / `src/host/routes.js` /
`src/host/state/config.js`，.NET 的 UTF8 编码器会写 **UTF-8 BOM（EF BB BF）**。
DSH 装包时校验 package.json：`SyntaxError: Unexpected token '﻿'` → 拒绝安装。
npm 上 1.0.4 已存在（不可重发）→ 去 BOM 后发 1.0.5。

## 本版内容（同 1.0.4）

- `src/client/lib/fileAddress.js`：`sessionFileAddress(sessionId, workspaceRoot, path)` —— 把工作区
  相对 path 用工作区根（由 `map.path` = `<root>/.dsh/mindmap.md` 反推）拼成绝对路径，再按
  `dsh-resource://file/session/<sid>/<encoded path>` 编码。
- `src/client/components/MindMapView.jsx` 的 `openFileFloat` 改用该 helper。
- `tests/dsh04-compat.test.cjs` §9 覆盖。
- `lib/client.js` 已重 build。
- 三个被 BOM 污染的文件已去 BOM。
