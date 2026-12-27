# dsh-ym-mindmap 1.0.3

这一版：**兼容 DSH 0.4.0-rc.1** —— 修「升级 DSH 后思维导图读不到工作区」。

---

## 根因

DSH 0.4.0-rc.1（upgrade-guide `v0.4.0-alpha.1 / workspace-environment`）把 `workspace` 存储域升到 v3：

- 工作区不再记一个目录（**`Workspace.path` 被删除**），改为拥有一个环境 `defaultEnvironmentId`；
- 目录到 `ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)` 去取。

1.0.2 的 host 侧到处读 `workspace.path`（undefined）→ `path.join(undefined, …)` 抛
`TypeError: The "path" argument must be of type string. Received undefined` →
`/workspace` 路由 500 → 前端「读取导图失败」，看起来就是「识别不了工作区」。

## 本版更新

### 1. `src/host/workspace.js` 加 0.3 / 0.4 双路取目录

- 新增 `workspaceDir(ctx, workspace)`：`workspace.path` 是字符串 → 直接用（0.3.x）；
  否则 `ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`（0.4+）。
- 新增 `withWorkspacePath(ctx, workspace)`：给 0.4 的 Workspace 实体包一层 Proxy，读 `path` 就是主目录；
  其它字段（getter 的 `title` / `sessionIds`、方法 `getSessionHeaders()`）原样透传。
- `getWorkspace(ctx, id)` 返回带 path 的视图；`listWorkspaces(ctx)` 的 `path` 也改由环境主目录给出。
  下游 `docs.js / maps.js / routes.js / exportHtml.js` 不用改（仍读 `workspace.path`）。

### 2. `src/host/tools.js` 的 `resolveWorkspace`

- `workspaceId` 省略时按会话 cwd 反查：原来 `samePath(w.path, cwd)` 失配（w.path undefined）
  → 改用 `workspaceDir(ctx, w)`。
- 显式传 `workspaceId` 的返回也走 `getWorkspace(ctx, id)`（带 path 的视图）。

### 3. 测试

- 新增 `tests/dsh04-compat.test.cjs`：0.4 形状（无 path、`defaultEnvironmentId` + `environments.mainDirectory`）
  的 `workspaceDir / listWorkspaces / getWorkspace`、路由全链路（new/save/docraw/list/thumb）、
  `resolveWorkspace` 按 cwd 反查、导出 zip；0.3 老形状仍通过。**17 个测试文件全过**。

---

## 兼容性

- DSH 0.3.x（`Workspace.path` 还在）：原样可用，行为不变。
- DSH 0.4.0-rc.1：可用；取目录走 `environments.mainDirectory(defaultEnvironmentId)`。
- 未改 `lib/client.js`（本次只有 host 侧改动；client 的 `WorkspaceView.path` wire 字段 0.4 仍保留）。

## 安装

```
plugin_manager  action=install_bundle  target=<tgz 或仓库根绝对路径>
```

**重载**（改了源码之后）：

```
plugin_manager  action=set_plugin  target=include:dsh-ym-mindmap  enabled=true
```

**验证**：client `conversation.view` 的 occupants 里要有 `{ id: "mindmap", order: 5, active: true }`；
`GET /dsh-ym-mindmap/workspaces` 的每条都应带 `path`。
