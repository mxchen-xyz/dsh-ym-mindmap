# 交付摘要：dsh-ym-mindmap（工作区级思维导图）

## 做成了什么（对应 spec.md 的 FR）

按 `docs/SOP-dsh-ym-mindmap.md`（v5）把 dsh-ym-mindmap 实现了：
- **FR-1** conversation.view 入口（id mindmap / order 5 / label 跟 locale） → 「对话」右边第一个 tab
- **FR-2/3** 一个工作区一张图 `<workspace.path>/.dsh/mindmap.md`；空状态 → 新建 → 只有「新主题」
- **FR-4** Markdown 唯一真相（heading/list 树 + %%…%% 记号读写无损）
- **FR-5..13** mind-elixir 画布 / 文档缩略卡片（本地+在线）/ 文档弹窗（预览·编辑）/ 会话节点+状态 / 子导图+面包屑 / 唯一右键菜单 / XMind 逻辑图风
- **FR-14/15** Host 路由前缀 `/dsh-ym-mindmap` + 模型工具 mindmap_doc_*/session_*
- **FR-16..18** 绑定/解绑、目录规范、安全（confine、只 http(s)、escapeHtml）

## 改了哪些文件（全部新增）

根：`package.json` `cordis.patch.yml` `index.js` `client.js` `build.mjs` `icon.svg` `LICENSE` `README.md`
`src/host/` 10 文件（index/routes/markdown/workspace/docs/sessionActivity/maps/tools/confine/state/config）
`src/client/` index + slots/conversationView + components(11) + hooks(5) + lib(6) + styles(2)
`src/shared/` 2；`locale/{en,zh}.json`；`docs/{DETAIL.md,preview.svg}`；`lib/client.js`（build 产物，208KB 内联 mind-elixir）；`tests/` 7 个测试 + run-all

## 怎么验证的、结果

- `node tests/run-all.cjs` → 7/7 测试文件通过（markdown/confine/routes/client/regression/tools/actions）
- `node --check` 全部 JS 0 失败（.jsx 11 个复制 .mjs 后通过）
- `node build.mjs` → lib/client.js；假 window load 成功，apply 注册 conversation.view {id:mindmap, order:5}，label()=「思维导图」
- analyze 第 1 轮 fail（7 条差距）→ converge 修完 → analyze 第 2 轮 pass

## 还有什么没做 / 待确认

- **未安装**：`plugin_manager install_bundle` 未执行（SOP 说等用户说做）
- 未在真实浏览器里跑 mind-elixir（DOM 绑定未手测）
- spec 的 3 条待确认（路径/正在做什么取法/会话多选）沿用 SOP 定稿默认

## 建议的提交信息

```
feat: implement dsh-ym-mindmap — workspace-level mind map plugin
- Host: /dsh-ym-mindmap routes + mindmap_* tools + markdown<->tree
- Client: conversation.view tab (id mindmap, order 5) + mind-elixir canvas
- doc/session/map nodes, context menu, breadcrumb, empty state
- tests: 7 files (markdown, confine, routes, client, regression, tools, actions)
```
