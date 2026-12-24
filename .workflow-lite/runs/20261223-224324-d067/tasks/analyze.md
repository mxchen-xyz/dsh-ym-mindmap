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

### `res-项目约定`

> - 文档和说明用中文写
> - 每份产出都写明验收标准怎么验证
> - 不改公共接口；非改不可时在 plan.md 里写明原因
> - 一次只做 spec.md 范围内的事

## 这一步的资源
路径已拼好，原样使用；每项的说明就是读写它的规格。

- **产出**：这一次的结果——这次做了什么、证据、结论都写在这里。每次执行整份重写，不保留上一次的内容，不写「比上次改了什么」。

### 产出 `res-analyze`

文件：`.workflow-lite/runs/20261223-224324-d067/out/analyze.md`。说明：本次的一致性分析，整份重写。≤ 60 行。结构：需求覆盖表（FR 编号 / 对应任务 / 状态）+ 差距清单 + 最后一行 VERDICT。

### 读取 `res-spec`

文件：`.workflow-lite/runs/20261223-224324-d067/out/spec.md`。说明：本次的规格，整份重写。≤ 100 行。四节：用户场景 / 功能需求（编号 FR-1、FR-2…，每条可验收）/ 非功能需求 / 不做的事。待确认项用「待确认：」开头单独列出。

### 读取 `res-tasks`

文件：`.workflow-lite/runs/20261223-224324-d067/out/tasks.md`。说明：本次的任务清单，整份重写。≤ 80 行。每条一行：`- [ ] T001 [P] 任务描述 — 文件 — 验收标准`。开头一行写总任务数。

### 读取 `res-implementation`

文件：`.workflow-lite/runs/20261223-224324-d067/out/implementation.md`。说明：本次的实现说明，整份重写。≤ 80 行。结构：完成任务数/总数 + 每条任务的状态与验证结果 + 发现的问题是否回写 spec.md。

### 读取 `res-fix-notes`

写它的 `converge` 在循环里排在这一步之后：第一轮读到这里时它可能还不存在，不存在就跳过；从第二轮起读到的是上一轮写的。

文件：`.workflow-lite/runs/20261223-224324-d067/out/fix-notes.md`。说明：本次的收敛记录，整份重写。≤ 40 行。逐条对应 analyze.md 的差距：编号 / 状态 / 改法 / 验证。

## 回复
回复的最后一行写 `VERDICT: fail` 或 `VERDICT: pass`。
