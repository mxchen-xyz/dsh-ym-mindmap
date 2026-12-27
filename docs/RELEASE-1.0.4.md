# dsh-ym-mindmap 1.0.4

这一版：**修 DSH 0.4 文档浮窗** —— 点 Excel / Word / txt 节点时提示「读取失败：path must be an absolute path」。

---

## 根因

DSH 0.4 的 documentpreview 通过 `workspaceFiles.read(sessionId, WorkspaceLocation, …)` 读文件，
Host 侧 `assertAbsolutePath(location.path, 'path')` 拒绝相对路径 →
`RemoteError: gateway/bad-request: path must be an absolute path`。

1.0.3 的 `openFileFloat(path)` 是用**相对工作区的 path** 拼的
`dsh-resource://file/session/<sessionId>/<path>`；DSH 0.4 的 documentpreview
(hostFileOf → parsed.path) 直接把它当绝对路径喂给 workspaceFiles.read → 报错。

DSH 自家的写法是 `sessionFileAddress(sessionId, resolveWorkspacePath(cwd, path), hostId)`
——先把相对 path 用工作区根拼成绝对路径，再建地址。

## 本版更新

### 1. `src/client/lib/fileAddress.js`（新）

- 纯函数 `sessionFileAddress(sessionId, workspaceRoot, path)`：
  把 workspace 相对 path 用工作区根拼成绝对路径，再按 `dsh-resource://file/session/<sid>/<encoded path>` 编码
  （`:` 保持原样；Windows 用 `\` 连接，POSIX 用 `/`）。

### 2. `src/client/components/MindMapView.jsx` 的 `openFileFloat`

- workspace 根从 `map.path`（= `<root>/.dsh/mindmap.md`）反推（同 `cwdText` 的算法）。
- 地址改由 `sessionFileAddress(sessionId, workspaceRoot, path)` 生成。

### 3. 测试

- `tests/dsh04-compat.test.cjs` 加 §9：`sessionFileAddress` 的 Windows / 绝对 / POSIX / 空根 4 个分支。
- `lib/client.js` 用 `node build.mjs` 重出（含新 fileAddress 模块）。
