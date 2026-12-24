# SpecKit-规格驱动 · 工作流包使用说明

> 文件：`docs/SpecKit-规格驱动.wflite.zip`（6.2 KB）
> 这是 [@xiaoso/dsh-workflow-lite] 的**工作流包**（`.wflite.zip`）：把「规格驱动」的 7 步流程
> （写规格 → 写计划 → 拆任务 → 逐条实现 → 一致性分析 → 收敛 / 交付）画成一张可直接执行的工作流。
> 导出于 2026-12-24 06:34 UTC · 当前版本 **v7** · 18 个节点 / 30 条边。

---

## 1. 需要 DSH 装什么插件

| 插件 | 要不要 | 说明 |
|---|---|---|
| **`@xiaoso/dsh-workflow-lite`**（≥ **0.13.2**，本机 0.13.2） | **必须** | 提供「工作流」标签页、画布 / 执行 / 导入导出、`workflow_lite` 工具。包 `manifest.json` 写的是 `plugin: "0.13.2"`。 |
| `@deepseek-ai/dsh-timeline` | 建议（desktop profile 官方 bundle 已带） | 包内「时间线同步约定」会用到 `timeline_*` 工具。没装：这条约定跑不了，其它步骤照常。 |
| 其它 | 不需要 | 包里 `skills: []` `memories: []` `assets: []` `external: []`，**没有触发卡片** → 不会装任何 skill / 记忆 |

### 装 workflow-lite（桌面端）

1. 侧边栏「**插件**」→「**添加插件**」→「**安装第三方插件**」
2. 填 `@xiaoso/dsh-workflow-lite` → 点「**安装**」
3. 重启 DSH → 会话页顶部出现「**工作流**」标签页

网页端（照 workflow-lite README）：

```bash
dsh plugin --profile web add @xiaoso/dsh-workflow-lite
dsh web
```

> 本机核对：`C:\Users\mxche\.dsh\profiles\desktop` 的 `package.json` → dependencies 有 `@xiaoso/dsh-workflow-lite: 0.13.2`，并在 `dsh.profile.bundles` 里。

---

## 2. 导入这个包

### 界面（推荐）

1. 会话页顶部「**工作流**」标签页 → 左上角「**工作流中心**」→「**工作流**」页
2. 左栏顶部「**导入**」（提示「导入一个工作流包（.wflite.zip）」）→ 选 `docs/SpecKit-规格驱动.wflite.zip`（也可以直接拖进去）
3. 先出「**导入工作流**」的清单预览（「先看清单，确认之后才写入」）：版本、节点、资源、外部引用
4. 确认 →「**导入**」→ 完成（同名可「另存为新名字」，或「并入」已有）

### 让 AI 用工具导入

`workflow_lite` 工具：`action: "import_workflow"`，`path: "docs/SpecKit-规格驱动.wflite.zip"`。
不带 `import.apply` 只预览包里有什么；`import: { apply: true, as: "new" }` 才真正导入。

---

## 3. 导入后、第一次跑之前要改的

- ⚠ **「跨轮待办台账 gap-backlog」资源是作者机器的绝对路径**：
  `C:\Users\mxche\Workspace\Projects\日常\dsh-ym-mindmap\.dsh\gap-backlog.md`
  → 换机器 / 换工作区要改成你自己的路径（文件不存在会新建）。注意：`.dsh/` 不在 git 里，clone 后要自己建这份台账。
- 工作流设置里 **`runState: true`**（「记录运行状态」）→ 画布实时显示进度；需要 workflow-lite 的该功能。
- 执行前会弹**输入节点** `ask-goal`：「这次要实现什么功能？」（必填，textarea）→ 回答随计划交给模型。
- 7 份产出文件（`spec.md` / `plan.md` / `tasks.md` / `implementation.md` / `analyze.md` / `fix-notes.md` / `delivery.md`）
  写到工作流产出根目录（本仓库是 `.workflow-lite/runs/<实例>/out/`）；导入后按你本机 workflow-lite 的设置。
- 另两条文本约定（「项目约定」「时间线同步约定」）没有外部依赖。

---

## 4. 工作流长什么样

- **输入**：`ask-goal`
- **7 步**：`specify 写规格` → `plan 写实现计划` → `tasks 拆任务清单` → `implement 逐条实现任务` → `analyze 规格与实现一致性分析`
  - `analyze` 判 **pass** → `deliver 交付摘要`
  - `analyze` 判 **fail** → `converge 收敛差距` → 回到 `analyze`（循环）
- **7 个产出资源**：spec / plan / tasks / implementation / analyze / fix-notes / delivery
- **3 个共享资源**：项目约定 · 时间线同步约定 · 跨轮待办台账 gap-backlog

---

## 5. 怎么跑

1. 工作流页选「**SpecKit-规格驱动**」→ 右上角「**执行**」
2. 先答 `ask-goal` 的输入（这次要实现什么功能）
3. 按上面的流程走；`runState` 开着，画布能看每一步的状态和产出
4. 进度按「运行状态」段用 `workflow_lite` 的 `state` 记（各步产出在 `out/`）

---

## 6. 包内容

```
SpecKit-规格驱动.wflite.zip
├── manifest.json     format 1 · kind dsh-workflow-lite.workflow · plugin 0.13.2 · current 7 · exportedAt 2026-12-24T06:34:59.418Z
└── versions/7.json   document：18 nodes / 30 edges / settings: { runState: true }
```

本仓库的 3 次执行记录见 `.workflow-lite/runs/`（`20261223-224324-d067`、`20261223-231808-32e2`、`20261224-000224-6cf0`）。
