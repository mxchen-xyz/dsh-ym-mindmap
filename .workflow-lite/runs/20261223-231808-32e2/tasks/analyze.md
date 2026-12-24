# 规格与实现一致性分析（analyze）

工作流 `SpecKit-规格驱动` 里的一个步骤。前置：`implement`、`converge`（循环回来时）。之后：`converge`（`VERDICT: fail` 时）、`deliver`（`VERDICT: pass` 时）。

对照 spec.md 和 tasks.md 做一次一致性分析（analyze）：实现和规格有没有对不上。

检查：
- spec.md 里的每条需求，tasks.md 和 implemented 有没有覆盖？
- 有没有超出 spec 范围的改动？
- 有没有遗漏的任务或没通过的测试？

给出结论：一致（可交付）还是不一致（列出需要改什么）。
把发现写进 analyze.md。最后一行写 `VERDICT: pass` 或 `VERDICT: fail`。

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
> 6. implement 逐条更新：开始做一条前把它设 active；每做完一条就立刻把它设 done（note 必填，写一句验证结果），不准等所有任务做完才一次改。一次 timeline_tasks 可以同时写「上一条 done + 下一条 active」；每完成一条就改，用 timeline_pull 看还剩哪些。任务数一律以 tasks.md 开头的总任务数为准，不要写死数字。

### `res-项目约定`

> - 文档和说明用中文写
> - 每份产出都写明验收标准怎么验证
> - 不改公共接口；非改不可时在 plan.md 里写明原因
> - 一次只做 spec.md 范围内的事

## 这一步的资源
路径已拼好，原样使用；每项的说明就是读写它的规格。

- **产出**：这一次的结果——这次做了什么、证据、结论都写在这里。每次执行整份重写，不保留上一次的内容，不写「比上次改了什么」。

### 产出 `res-analyze`

文件：`.workflow-lite/runs/20261223-231808-32e2/out/analyze.md`。说明：本次的一致性分析，整份重写。≤ 60 行。结构：需求覆盖表（FR 编号 / 对应任务 / 状态）+ 差距清单 + 最后一行 VERDICT。

### 读取 `res-spec`

文件：`.workflow-lite/runs/20261223-231808-32e2/out/spec.md`。说明：本次的规格，整份重写。≤ 100 行。四节：用户场景 / 功能需求（编号 FR-1、FR-2…，每条可验收）/ 非功能需求 / 不做的事。待确认项用「待确认：」开头单独列出。

### 读取 `res-tasks`

文件：`.workflow-lite/runs/20261223-231808-32e2/out/tasks.md`。说明：本次的任务清单，整份重写。≤ 80 行。每条一行：`- [ ] T001 [P] 任务描述 — 文件 — 验收标准`。开头一行写总任务数。

### 读取 `res-implementation`

文件：`.workflow-lite/runs/20261223-231808-32e2/out/implementation.md`。说明：本次的实现说明，整份重写。≤ 80 行。结构：完成任务数/总数 + 每条任务的状态与验证结果 + 发现的问题是否回写 spec.md。

### 读取 `res-fix-notes`

写它的 `converge` 在循环里排在这一步之后：第一轮读到这里时它可能还不存在，不存在就跳过；从第二轮起读到的是上一轮写的。

文件：`.workflow-lite/runs/20261223-231808-32e2/out/fix-notes.md`。说明：本次的收敛记录，整份重写。≤ 40 行。逐条对应 analyze.md 的差距：编号 / 状态 / 改法 / 验证。

## 回复
回复的最后一行写 `VERDICT: fail` 或 `VERDICT: pass`。
