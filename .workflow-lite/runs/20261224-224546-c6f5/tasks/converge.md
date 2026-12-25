# 收敛差距（converge）

工作流 `SpecKit-规格驱动` 里的一个步骤。前置：`analyze`（`VERDICT: fail` 时）。之后：`analyze`（回到循环开头）。

按 analyze.md 的差距清单修复，完成差异收敛（converge）。

- 每条差距都要处理：改代码 / 改测试 / 改任务状态。
- 如果差距说明是 spec.md 本身要改，先别改需求，写进回复里让用户决定。
- 修完重跑测试，更新实现说明和 analyze.md 的状态。
- 产出 fix-notes.md 记下这轮改了什么。

回复里说明改了哪些、还剩哪些差距。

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

### 产出 `res-fix-notes`

文件：`.workflow-lite/runs/20261224-224546-c6f5/out/fix-notes.md`。说明：本次的收敛记录，整份重写。≤ 40 行。逐条对应 analyze.md 的差距：编号 / 状态 / 改法 / 验证。

### 读取 `res-spec`

文件：`.workflow-lite/runs/20261224-224546-c6f5/out/spec.md`。说明：本次的规格，整份重写。≤ 100 行。四节：用户场景 / 功能需求（编号 FR-1、FR-2…，每条可验收）/ 非功能需求 / 不做的事。待确认项用「待确认：」开头单独列出。

### 读取 `res-analyze`

文件：`.workflow-lite/runs/20261224-224546-c6f5/out/analyze.md`。说明：本次的一致性分析，整份重写。≤ 80 行。结构：原始需求核对表（原编号 / 是否进 spec / 是否覆盖 / 证据：文件:行或命令输出）+ 需求覆盖表（FR 编号 / 对应任务 / 状态 / 证据）+ 差距清单 + 最后一行 VERDICT。
