# 收敛记录（converge · 第 1 轮）

对照 analyze.md 的差距清单 G1–G7，逐条处理：

| 编号 | 状态 | 改法 | 验证 |
|---|---|---|---|
| G1 FR-7 window.open | ✅ 已修 | 新增 `src/client/lib/actions.js` 的 `isHttpUrl` / `openUrl`（window.open(url,'_blank','noopener')，只 http(s)） | `tests/actions.test.cjs` 断言参数与拒绝 javascript: |
| G2 FR-9 openSession | ✅ 已修 | `actions.openSession(sessionId, uiWorkspace)` → `uiWorkspace.openSession` | actions.test.cjs 断言传参 |
| G3 FR-8 docraw/save | ✅ 已修 | DocEditorModal 增 `openDocModal`/`saveDocModal`，接 `saveDocRaw`（POST docraw/save） | actions.test.cjs 断言 URL + body |
| G4 FR-12 菜单动作 | ✅ 已修 | `actions.runMenuItem(menuId, ctx)` 分发 addChild/rename/docBind/sessionBind/gotoMap/openDoc/openSession 等 | actions.test.cjs |
| G5 FR-11 子导图前往 | ✅ 已修 | `actions.clickAction` → gotoMap；useMapNav 增 `loadChildMap` + `mapMissingNotice` | actions.test.cjs + useMapNav |
| G6 FR-5/13 视觉主题 | ✅ 已修 | 新增 `src/client/lib/xmindTheme.js`（XMIND_THEME: 根蓝块 #3b6fe0 / 完整 palette / 细线 1.6px / 全向右）；MindElixirCanvas 接 theme + bindCanvasEvents | actions.test.cjs 断言 themeUsable |
| G7 FR-18 客户端 URL 校验 | ✅ 已修 | actions.isHttpUrl 供点击分流前校验 | actions.test.cjs |

## 回归

- 重跑 `node tests/run-all.cjs`：7/7 个测试文件通过（新增 actions.test.cjs）。
- `node build.mjs` → lib/client.js 208,070 B，`node --check` OK；假 window load + apply → 注册 conversation.view（id mindmap，order 5），label()='思维导图'。
- 未改 spec.md（差距都不是需求改动）。

## 还剩

无未清差距。可进入下一轮 analyze 复核。
