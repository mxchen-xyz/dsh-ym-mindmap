# 实现说明：dsh-ym-mindmap

完成任务：**42 / 42**（`out/tasks.md` 全部 `[x]`）。

## 分阶段完成情况与验证

| 阶段 | 任务 | 状态 | 验证 |
|---|---|---|---|
| 骨架 | T001–T007 | ✅ | package.json（exports 4 项、files 含 src/lib/docs）、cordis.patch.yml 仅 insert、薄入口、locale 双语 meta、icon.svg、docs/DETAIL.md、README、shared 常量/类型 |
| Host | T008–T016 | ✅ | confine / markdown / workspace / docs / sessionActivity / maps / routes / tools / state-config / index 全部写完，`node --check` 0 失败 |
| Host 测试 | T017–T020 | ✅ | `node tests/markdown.test.cjs` OK（往返、记号、doc/session/map 解析、declaresMindmap）；`confine.test.cjs` OK；`routes.test.cjs` OK（health/workspace/new/save/activity/list/thumb/docraw/越界/404） |
| Client | T021–T037 | ✅ | build.mjs → `lib/client.js` 199,924 B（`node --check` OK）；11 个 .jsx（纯 JS，无 JSX 语法）；hooks 5 个；styles 2 个；client.test.cjs OK |
| 收尾 | T038–T042 | ✅ | regression.test.cjs OK（%%fold%%/%%left%%/%%red%%/%%#hex%%/%%callout%% 往返无损 + i18n）；tools.test.cjs OK（绑定/解绑/互斥）；全量 `node --check` 通过 |

## 测试结果（`node tests/run-all.cjs`）

```
client.test.cjs OK
confine.test.cjs OK
markdown.test.cjs OK
regression.test.cjs OK
routes.test.cjs OK
tools.test.cjs OK
全部 6 个测试文件通过
```

- `node --check`：全部 .js/.cjs/.mjs 0 失败；.jsx 复制成 .mjs 后 11/11 通过。
- `lib/client.js` 在假 window 里 load 成功：`id: dsh-ym-mindmap`，exports `apply/inject/NS`，
  apply 注册 `conversation.view` 的 `{name, id:'mindmap', order:5}`，`label()` 返回「思维导图」，`window.__DSH_MINDE_MINDELIXIR__` 为 function。

## 产出文件（新增）

- 根：`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`build.mjs`、`icon.svg`、`LICENSE`、`README.md`（更新状态）
- `src/host/`：index.js routes.js markdown.js workspace.js docs.js sessionActivity.js maps.js tools.js confine.js state/config.js
- `src/client/`：index.js slots/conversationView.js components/(11 个) hooks/(5) lib/(5) styles/(2)
- `src/shared/`：constants.js types.js；`locale/{en,zh}.json`；`docs/{DETAIL.md,preview.svg}`；`lib/client.js`（构建产物）；`tests/`（6 个测试 + run-all）
- 运行目录：`.workflow-lite/runs/20261223-224324-d067/out/{spec,plan,tasks,implementation}.md`

## 发现的问题 / 是否回写 spec.md

- 未改 spec.md。实现严格在 spec 范围内（未加新需求）。
- 说明：`tests/*.jsx` 导入需先复制成 `.mjs`（node 不认 .jsx 扩展）→ `tests/helpers-load-jsx.cjs` 处理，不是需求变更。
- 说明：`confine` 的相对路径按 workspace 根解析（spec FR-18 的预期），已按此实现。
- 说明：`node_modules/mind-elixir` 为构建 devDependency（未写入 package.json devDependencies，仅本地 npm install --no-save 用于 build）。

## 遗留问题（不在本步修）

- 真机安装验证（`plugin_manager install_bundle`）未做：等用户确认后才做（SOP 说「等用户说做」）。
- 组件多为纯数据/HTML 生成函数 + MindMapView 的 React.createElement 骨架，未接真实 mind-elixir DOM 绑定（boot 逻辑已写但未在浏览器里跑）。
- 3 条「待确认」见 spec.md（路径/正在做什么的取法/会话多选）— SOP 已定稿取默认。

## converge 第 1 轮后追加

- 新增 `src/client/lib/actions.js`（openUrl/openSession/saveDocRaw/clickAction/runMenuItem/attachNodeClick）、`src/client/lib/xmindTheme.js`（XMIND_THEME）、`tests/actions.test.cjs`。
- DocEditorModal 接 `openDocModal`/`saveDocModal`；useMapNav 加 `loadChildMap`/`mapMissingNotice`；MindElixirCanvas 接 theme 与 bindCanvasEvents。
- `node tests/run-all.cjs`：7/7 通过；lib/client.js 重建 208,070 B。
