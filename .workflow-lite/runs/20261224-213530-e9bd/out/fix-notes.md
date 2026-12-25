# 收敛记录（fix-notes）· 第 1 轮 · 实例 20261224-213530-e9bd

对应 analyze.md 的差距清单（第 1 轮，VERDICT: fail）：

| 编号 | 状态 | 改法 | 验证 |
|---|---|---|---|
| G-01 | 已修 | `src/client/lib/mindmapModel.js` nodeHtml：text kind 的徽标/预览文案改用 `TXT`（kindText = fk==='text' ? 'TXT' : FILE_KIND_LABEL[fk]），FILE_KIND_LABEL.text 仍为「文本」 | nodeHtml 输出含「TXT · 本地」「TXT · 点击预览」；tests/filetypes 新增断言通过 |

## 复验

- `node build.mjs` → lib/client.js 311546 字符
- `node tests/run-all.cjs` → 全部 15 个测试文件通过
- `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true` → applied
- `cordis_inspect` client Slots conversation.view occupant 仍含 mindmap order 5 active

剩余差距：无（G-01 已收敛）。
