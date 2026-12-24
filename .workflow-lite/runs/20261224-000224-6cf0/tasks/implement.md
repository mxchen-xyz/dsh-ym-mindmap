# 逐条实现任务（implement）

工作流 `SpecKit-规格驱动` 里的一个步骤。前置：`tasks`。之后：`analyze`。

按 tasks.md 逐条执行实现，对应 GitHub Spec Kit 的 /speckit.implement。

要求：
- 严格按 tasks.md 的顺序做，每做完一条就把 tasks.md 里的 `[ ]` 改成 `[x]`。
- 每做一条都同步任务时间线（硬要求）：开始 Txxx 前把对应的时间线子任务设 active，做完这一条立刻设 done（note 写一句验证结果），再开始下一条。一次 timeline_tasks 可以同时写上一条 done + 下一条 active。不许攒到阶段末尾，也不许全部做完才一次改。
- 遇到实现中发现 spec.md 需要改的地方，先记下来，不要擅自改需求。
- 每完成一条任务，跑一遍相关测试并贴出关键结果。
- 全部完成后写实现说明：完成哪些任务、改了哪些文件、验证结果、遗留问题。

产出 implementation.md。

---

## 通用约定
下面的内容交给所有步骤，每一步都适用。

### `res-时间线同步约定`

> 任务时间线同步（DSH timeline，全程）：
> 1. 只有主 agent 记时间线；子代理、队员只汇报，不调用 timeline_* 工具。
> 2. 开始前先有本工作流的任务树：标题「SpecKit-规格驱动 工作流执行」；每个步骤各一个叶子，id 用节点 id（specify / plan / tasks / implement / analyze / converge / deliver），title 用步骤名。已存在就复用，别新建第二棵。
> 3. 状态要当场改，不要攒着：轮到某步就把它设 active，做完立刻设 done（和 workflow_lite 的 state 同步），note 写一句结论。别等好几个步骤跑完才一次补记。
> 4. tasks 步骤写完 tasks.md 后：`## 阶段 …` 每个小节建一个组（id 按顺序 stage-A、stage-B…，parent 填 implement），每条任务建成叶子（id 用任务编号 T001…，parent 用所在阶段组，title 用任务编号后面的任务简述，≤ 30 字）。一批 timeline_tasks 提交。建完用 timeline_read 核对叶子条数 = tasks.md 开头的总任务数。
> 5. 挂上子任务后 implement 就是组：不要再给 implement 设 status / done，它的状态和进度由子任务自动算。
> 6. implement 逐条更新：开始做一条前把它设 active；每做完一条就立刻把它设 done（note 必填，写一句验证结果），再把下一条设 active。一次 timeline_tasks 可以同时写「上一条 done + 下一条 active」；不许攒到阶段末尾，也不许等全部做完才一次改。用 timeline_pull 看还剩哪些。任务数一律以 tasks.md 开头的总任务数为准，不要写死数字。

### `res-项目约定`

> - 文档和说明用中文写
> - 每份产出都写明验收标准怎么验证
> - 不改公共接口；非改不可时在 plan.md 里写明原因
> - 一次只做 spec.md 范围内的事

## 这一步的资源
路径已拼好，原样使用；每项的说明就是读写它的规格。

- **产出**：这一次的结果——这次做了什么、证据、结论都写在这里。每次执行整份重写，不保留上一次的内容，不写「比上次改了什么」。

### 产出 `res-implementation`

文件：`.workflow-lite/runs/20261224-000224-6cf0/out/implementation.md`。说明：本次的实现说明，整份重写。≤ 80 行。结构：完成任务数/总数 + 每条任务的状态与验证结果 + 发现的问题是否回写 spec.md。

### 读取 `res-plan`

文件：`.workflow-lite/runs/20261224-000224-6cf0/out/plan.md`。说明：本次的技术计划，整份重写。≤ 80 行。结构：技术选型与理由 / 改动模块与文件 / 接口与数据变化 / 验证方式。

### 读取 `res-tasks`

文件：`.workflow-lite/runs/20261224-000224-6cf0/out/tasks.md`。说明：本次的任务清单，整份重写。≤ 80 行。每条一行：`- [ ] T001 [P] 任务描述 — 文件 — 验收标准`。开头一行写总任务数。
