# dev 分支开发规范（dsh-ym-mindmap-dev）

> 目的：在同一个 DSH profile 里，**dev 包和 npm 正式包并存**，互不顶掉。
> dev = 一套独立的“身份”（包名 / 路由 / slot / 工具名），功能代码与 main 共享。

## 一、身份映射（dev 分支独有，**不回 main**）

| 位置 | 正式 (main) | 开发 (dev) |
|---|---|---|
| `package.json` `name` | `dsh-ym-mindmap` | `dsh-ym-mindmap-dev` |
| `package.json` `version` | `1.0.7` | `1.0.7-dev.0` |
| `cordis.patch.yml` `id`/`name` | `dsh-ym-mindmap` | `dsh-ym-mindmap-dev` |
| `src/shared/constants.js` `BASE` | `/dsh-ym-mindmap` | `/dsh-ym-mindmap-dev` |
| `src/shared/constants.js` `PLUGIN_ID` | `dsh-ym-mindmap` | `dsh-ym-mindmap-dev` |
| `src/shared/constants.js` `VIEW_SLOT.id` | `mindmap` | `mindmap-dev` |
| `src/shared/constants.js` `VIEW_SLOT.order` | `5` | `6`（排在正式「思维导图」右边） |
| `src/shared/constants.js` `NS` | `mindmap.docs` | `mindmap.docs.dev` |
| `src/shared/constants.js` `TOOL_PREFIX` | （无） | `mindmap_dev_` |
| `build.mjs` `PLUGIN_ID` | `dsh-ym-mindmap` | `dsh-ym-mindmap-dev` |
| `locale/*.json` `meta.*` / `view.tab` | 正式文案 | 带 `· 开发版` / `· Dev` |

**为什么这些必须是 dev 独有**：

- DSH 的 `client-modules` 按 **package.json 的 name** 判“同名双源”，两个同名会抛错（`package resolves from multiple active Loader sources`）。
- `conversation.view` 是 `list` 槽：**同 id 同 priority 再注册会 throw**（`already has an entry with id "mindmap"`）。所以 dev 的 slot id 必须不同，靠 `order` 排在正式右边。
- DSH 工具按 **name** 全局注册：`tool "mindmap_doc_list" is already registered`。所以 dev 工具名统一加 `TOOL_PREFIX` 前缀（`mindmap_dev_*`）。
- 客户端样式 `<style data-plugin>` / `data-plugin-css`、i18n `NS` 也用了包名，跟着 `PLUGIN_ID`/`NS` 走。

## 二、日常开发流程（dev 分支）

```powershell
cd C:\Users\mxche\Workspace\Projects\日常\dsh-ym-mindmap
git checkout dev
# ... 改 src/ ...
node build.mjs          # 生成 lib/client.js（dev 身份）
node tests/run-all.cjs  # 17 个测试文件
```

- 测试里用 `BASE`/`T` 常量（由 `tests/run-all.cjs` 注入 `PLUGIN_BASE`）而非写死 `/dsh-ym-mindmap`。
- 工具名测试用 `const T = TOOL_PREFIX || 'mindmap_'`。
- 改完在 DSH 插件页里**停用再启用** `dsh-ym-mindmap-dev`（或改文件后重载），页面即出现「思维导图 · 开发版」tab。

## 三、profile 安装（一次性）

`C:\Users\mxche\.dsh\profiles\desktop\package.json`：

- `dependencies` 加 `"dsh-ym-mindmap-dev": "link:C:/Users/mxche/Workspace/Projects/日常/dsh-ym-mindmap"`
- `dsh.profile.bundles` 加 `"dsh-ym-mindmap-dev"`
- `node_modules\dsh-ym-mindmap-dev` 是指向仓库的 junction（pnpm link 效果，手工建也可）

> profile 改动不是仓库文件。README 提到该 link 曾在 12-24 被覆盖回注册表版本，若 dev 突然消失，先检查这两处是否还在。

## 四、新依赖怎么同步

- **构建期/内联类**：`devDependencies`（如 `mind-elixir` 由 `build.mjs` 内联）→ 主/dev 相同，正常 commit。
- **运行时依赖**：写进 `package.json` 的 `dependencies`（不是 devDependencies），lockfile 一并提交；main 发布后 pnpm 按 dependencies 自动装。`node_modules` 不进 git。
- 合回 main 时 `dependencies` 跟功能 commit 走；**只有 `name` / `version` 是 dev 身份**。

## 五、合回 main 的正确姿势

dev 的两个身份 commit 已在 message 里标 `[无需同步]`：

```
ae26edb chore(dev): [无需同步] 工具名加 dev 前缀 mindmap_dev_*，与正式包共存不冲突
01d6d00 chore(dev): [无需同步] 开发身份 dsh-ym-mindmap-dev（包名/路由/slot id:mindmap-dev order 6/文案）
```

**只搬功能 commit，不要合并这两个**：

```powershell
# 在 main 上
git checkout main
git cherry-pick <功能commit>
```

或合并后 revert 掉这两个身份 commit。合并后跑 `node build.mjs` + `node tests/run-all.cjs`（tests 里 `TOOL_PREFIX` 在 main 上导出为空 → 走原名，已兼容）。

## 六、回滚 / 卸载 dev

- profile：`plugin_manager set_bundle` 把 `dsh-ym-mindmap-dev` 设为 `enabled:false`，或从 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 删掉并删除 junction。
- 仓库：`git checkout main` 即回正式状态，dev 分支保留。
