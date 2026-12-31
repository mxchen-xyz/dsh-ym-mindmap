# dev 分支开发规范（dsh-ym-mindmap-dev）

> 目的：在同一个 DSH profile 里，**dev 包和 npm 正式包并存**，互不顶掉。
> dev = 一套独立的“身份”（包名 / 路由 / slot / 工具名），功能代码与 main 共享。

## 零、交流口令（用户说一句，AI 就按对应流程做）

| 用户说 | AI 的动作 |
|---|---|
| **“开发模式” / “开工”** | 切到 `dev` 分支 → 改功能代码 → `node build.mjs` → `node tests/run-all.cjs` → 让用户在插件页停用/启用 `dsh-ym-mindmap-dev` 看效果。**不动 main、不发布。** |
| **“预览 dev” / “看 dev 效果”** | 只重载 dev：`plugin_manager` 停用再启用 `dsh-ym-mindmap-dev`，确认槽位/工具已注册，让用户刷新页面看。 |
| **“同步回 main”** | 把 dev 上**可同步**的改动（非 `[无需同步]` 的 commit）挑到 main，保留正式身份；不发布。 |
| **“发布正式版” / “发版”** | 走完整发布流程（见第六节）：搬功能 → 改版本号 → 构建 → 测试 → `npm pack --dry-run` → `npm publish`（发布前先给用户确认）。 |
| **“回滚 dev” / “卸掉 dev”** | 停用并从 profile 去掉 `dsh-ym-mindmap-dev`（保留仓库分支）。 |

**约定：**

- 每次开工先说 **“开发模式”**（默认当前可能停在 dev 或 main，AI 不主动切分支/动 profile，以免误改正式环境）。
- 发布前要明确**版本号**（如 `1.1.0`）；版本号唯一来源是 `package.json` 的 `version`。
- 更省事的说法：**“按 dev-branch.md 的流程发 1.1.0”** —— AI 直接读本文档照做。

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

## 六、发布正式版（开发 → 上线完整流程）

> 铁律：**`main` 必须是纯正式身份；`dev` 身份（`-dev` 包名 / 路由 / slot / 工具前缀 / 文案）永远不进 main、不进 npm。**

发布永远在 `main` 上做。步骤：

### 1. 把功能从 dev 搬到 main（只搬功能，不搬身份）

dev 上身份相关 commit 已标 `[无需同步]`（01d6d00 / ae26edb / c83952d），**不要合它们**。

**做法 A（推荐）**：在 main 上开个发布分支，按目录挑功能代码过来：
```powershell
git checkout main
git checkout -b release/1.1.0
git checkout dev -- src/host src/client/components
```
然后逐文件核对身份没被带进来（关键几处）：
- `package.json`：`name` 仍 `dsh-ym-mindmap`，`version` 是正式号
- `cordis.patch.yml`：`id`/`name` = `dsh-ym-mindmap`
- `src/shared/constants.js`：`BASE` / `PLUGIN_ID` / `VIEW_SLOT` / `NS` 回正式值；`TOOL_PREFIX` **不导出**（空）
- `build.mjs`：`PLUGIN_ID` 回正式
- `locale/*.json`：`meta.*` / `view.tab` 回正式文案
- `src/client/index.js` / `MindMapView.jsx` / `tests/*` 里对 `TOOL_PREFIX`、`PLUGIN_BASE` 的引用是**兼容写法**，main 上自动走原名，无需改

**做法 B**：在 main 上 `git cherry-pick <功能commit>`（跳过身份 commit）。若功能 commit 也碰了 `constants.js` / `package.json`，合并冲突时**保留 main 的身份值、只取功能部分**。

> 不要把 `docs/dev-branch.md` 带进 main（`package.json` 的 `files` 含 `"docs"`，会随 npm 包发出去）。

### 2. main 上构建 + 验证

```powershell
node build.mjs             # 用正式身份重生成 lib/client.js
node tests/run-all.cjs     # 17 个测试文件全过
git grep -n -- '-dev' -- package.json cordis.patch.yml src/shared/constants.js build.mjs locale lib/client.js
# 应无匹配（或只剩说明文字）
```

### 3. 版本号 → 提交 → tag → 发布

- 版本号**唯一来源是 `package.json` 的 `version`**：`routes.js` 的 `VERSION` 与 `config.js` 的 `version` 都通过 `src/host/version.js` 读它，发布只需改 `package.json`。
- 改 `package.json` 的 `version`（如 `1.1.0`）→ 提交 → 打 tag → 发布：

```powershell
# 改 package.json version = 1.1.0
git add -A
git commit -m "chore(release): 1.1.0 —— 功能摘要"
git tag v1.1.0
npm pack --dry-run        # 先看包内容：无 -dev 文件、无 docs/dev-branch.md
npm publish
```

### 4. 发布后

- profile 里正式包是 npm 装的那份；装/更新正式包即可拿到新版。
- dev 包不受影响（仍是 `dsh-ym-mindmap-dev`，link 仓库），继续开发再重复第 1 步。

## 七、回滚 / 卸载 dev

- profile：`plugin_manager set_bundle` 把 `dsh-ym-mindmap-dev` 设为 `enabled:false`，或从 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 删掉并删除 junction。
- 仓库：`git checkout main` 即回正式状态，dev 分支保留。
